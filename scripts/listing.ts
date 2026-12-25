/**
 * Aufnahmen fuer die Store-Bilder und den README-Clip: dunkel, am Desktop und in der Mobil-Emulation. Die README-Bilder bleiben bei `shots.ts`.
 * Vertrag: `docs/images/README.md` § Store listing. Gemeinsame Schritte (dunkel, Fenstermass, Herkunft, Bild samt JSON, Sequenz,
 * CORS-Durchreicher): `tools/obsidian-cdp/` im Dach.
 *
 * ## Die Antworten sind echt
 *
 * Kein Stub: ein Modell in LM Studio, Adresse nur aus `LISTING_LLM_ZIEL`. Obsidian spricht mit dem CORS-Durchreicher des Dachs, der auf einen
 * eigenen TCP-Durchreicher zeigt (beide auf 127.0.0.1, beide werden am Ende geschlossen). Der Name des Modellrechners steht in keinem Bild,
 * keiner Datei und keinem Log. Der Treiber laedt und entlaedt kein Modell: ist es nicht geladen, bricht er ab.
 *
 * ```bash
 * npm run build && npm run shots -- --setup
 * # Zweitinstanz mit eigenem Profil und Port, Lock holen, Arbeitsbaum committet (Dach: tools/obsidian-cdp/messlauf.sh mit RUNNER=listing)
 * export LISTING_LLM_ZIEL=http://<rechner>:<port>
 * npm run listing -- --probe                              # dieselbe Anfrage dreimal, Antwort und Dauer; ohne Obsidian
 * npm run listing -- --port <port> [--only klartext,regler]
 * ```
 *
 * Ohne `--only` laeuft alles, das Riskanteste zuerst; mobil zuletzt (die Emulation wird erst beim Aufraeumen zurueckgenommen).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { argv, cwd, env, exit } from "node:process";

import { type Cdp, attachTo, bereiteInstanzVor, clickReal, closeExtraLeaves, installiereAbbruch, mitAufraeumen, pollUntil, requireVisible } from "../../../tools/obsidian-cdp/cdp.js";
import { mobilAus, mobilEin } from "../../../tools/obsidian-cdp/chat-layout.js";
import { corsDurchreicher, type CorsDurchreicher } from "../../../tools/obsidian-cdp/cors-durchreicher.js";
import { bereichSetzen, dunkelBereit, herkunftAus, nimmMotiv, sequenzSchrift, type Herkunft, type Motiv } from "../../../tools/obsidian-cdp/listing.js";
import type { Schritt } from "../../../tools/obsidian-cdp/sequenz.js";
import { aufnehmen, ergebnisSchreiben } from "../../../tools/obsidian-cdp/sequenz-aufnahme.js";
import { setWindowSize, type Rect } from "../../../tools/obsidian-cdp/shot.js";
import { buildVault, requireEigenerBuild, stagingVaultDir } from "../../../tools/obsidian-cdp/vault.js";
import { MODELL, antwortFehler, durchreicher, frage, modellGeladen, saeubern, zielAus, type Durchreicher, type Ziel } from "./listing-kern.js";

const PLUGIN_ID = "lingotuner";
const VAULT_NAME = "lingotuner-shots";
const VIEW_TYPE = "lingotuner-panel";
const NOTE = "Draft reply to Sam.md";
const FIXTURE = "docs/images/fixture/listing/notes";
const OUT_DIR = "out/listing";
/** iPhone mit Anzeigezoom „Groesserer Text“ (320 × 693 Punkte), schmaler als bei den Schwester-Plugins: Panelschrift hat hier 15 px, und in den Hochbildern sind davon hoechstens 250 CSS-Pixel Breite lesbar. */
const TELEFON: Rect = { x: 0, y: 0, width: 320, height: 693 };
const LEISTE = 340;
/** Notiz und Seitenleiste zusammen, CSS-Pixel. Hoeher als 317 fiele 13-px-Schrift im Clip unter 26 px (clipwerk, Referenz Plugin-Stuecke). */
const SEQUENZ = { name: "klartext", breite: 830, hoehe: 316, dichte: 3 };
/** Standbilder mit Leiste: hoch genug, dass Panel von den Reglern bis zur Vorschau hineinpasst. */
const FENSTER_PANEL = { breite: 760, hoehe: 760 };
const BLATT_NOTIZ = [340, 320] as const;
const DICHTE = 3;
const DICHTE_MOBIL = 4;
const ANLAEUFE = 3;

const PLUGIN = `app.plugins.plugins[${JSON.stringify(PLUGIN_ID)}]`;
const SEND = `document.querySelector(".lt-panel .okit-prompt-panel-send")`;
const STATUS = `document.querySelector(".lt-panel .okit-prompt-panel-status")`;
/** Das Element, das das Panel rollt (wie in `shots.ts`). */
const ROLLBEREICH = `(() => { let el = document.querySelector(".lt-panel .okit-prompt-panel"); while (el && el !== document.body) { const o = getComputedStyle(el).overflowY; if ((o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight) return el; el = el.parentElement; } return null; })()`;
const q = (w: unknown): string => JSON.stringify(w);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const flag = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const preset = (name: string): string => `[...document.querySelectorAll(".lt-panel .lt-preset-chip")].find((e) => e.textContent.trim() === ${q(name)})`;

/** Nur ueber diese Funktion wird ausgegeben. */
let geheim: string[] = [];
const sag = (text: string): void => console.log(saeubern(text, geheim));
let letzterSchritt = "";
function spur(text: string): void {
  letzterSchritt = text;
  sag(`    · ${new Date().toISOString().slice(11, 23)} ${text}`);
}

/** Der Treiber erkennt den Zustand nicht (anderes DOM, andere Version): kein neuer Anlauf, der Lauf bricht ab. */
class ZustandUnbekannt extends Error {}
/** Das Modell lag daneben: neuer Anlauf. */
class ModellDaneben extends Error {}

async function diagnose(cdp: Cdp): Promise<string> {
  const ordner = env["LISTING_DIAGNOSE"] ?? join(cwd(), OUT_DIR);
  mkdirSync(ordner, { recursive: true });
  const pfad = join(ordner, "zustand-unbekannt.html");
  const html = await cdp.evaluate<string>("return document.body.outerHTML;").catch((e: unknown) => String(e));
  writeFileSync(pfad, saeubern(html, geheim));
  return pfad;
}

async function warte<T>(cdp: Cdp, ausdruck: string, was: string, ms = 20_000): Promise<T> {
  const wert = await pollUntil<T>(cdp, `const w = await (async () => (${ausdruck}))(); return w ? w : null;`, ms, 150);
  if (wert === null) throw new ZustandUnbekannt(`${was} (HTML: ${await diagnose(cdp)})`);
  return wert;
}

/** Der Name des Modellrechners steht nirgends im Fenster: weder im Markup (Text und Attribute) noch in einem Feldwert. */
async function ohneZiel(cdp: Cdp): Promise<void> {
  if (geheim.length === 0) return;
  const da = await cdp.evaluate<boolean>(`
    const alles = [document.title, document.documentElement.outerHTML, ...[...document.querySelectorAll("input, textarea, select")].map((e) => e.value)].join("\\n").toLowerCase();
    return ${q(geheim)}.some((g) => alles.includes(g));
  `);
  if (da) throw new ZustandUnbekannt("der Name oder die Adresse des Modellrechners steht im Fenster; kein Bild (keine Diagnose, damit er in keine Datei kommt)");
}

/** Echter Klick auf die Mitte von `finde`; liefert den Punkt. Rollt nicht selbst, das Ziel muss sichtbar und frei sein. */
async function klickAuf(cdp: Cdp, finde: string, was: string): Promise<{ x: number; y: number }> {
  const p = await warte<{ x: number; y: number }>(cdp, `(() => { const e = ${finde}; if (!e || e.disabled) return null; const r = e.getBoundingClientRect(); if (r.height < 2) return null; const p = { x: r.x + r.width / 2, y: r.y + r.height / 2 }; const o = document.elementFromPoint(p.x, p.y); return o && (e === o || e.contains(o)) ? p : null; })()`, `${was} fehlt, ist gesperrt oder verdeckt`);
  spur(`Klick: ${was} bei ${Math.round(p.x)},${Math.round(p.y)}`);
  const m = { x: p.x, y: p.y, button: "left", clickCount: 1 };
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mouseMoved", button: "none" });
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mousePressed" });
  await cdp.send("Input.dispatchMouseEvent", { ...m, type: "mouseReleased" });
  return p;
}

const zeigerWeg = (cdp: Cdp): Promise<unknown> => cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1, y: 1, buttons: 0 });

/** Jedes Element steht ganz im Ausschnitt und wird von nichts verdeckt (Mitte oben und unten geprueft). */
async function ganzIm(cdp: Cdp, box: Rect, finder: string[]): Promise<void> {
  for (const finde of finder) {
    const fehler = await cdp.evaluate<string>(`
      const e = ${finde};
      if (!e) return "fehlt";
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return "ohne Flaeche";
      if (r.left < ${box.x - 1} || r.right > ${box.x + box.width + 1} || r.top < ${box.y - 1} || r.bottom > ${box.y + box.height + 1}) return "ragt aus dem Ausschnitt";
      for (const y of [r.top + 3, r.bottom - 3]) { const o = document.elementFromPoint(r.left + r.width / 2, y); if (!o || !(e === o || e.contains(o))) return "verdeckt von " + (o ? o.tagName + "." + o.getAttribute("class") : "nichts"); }
      return "";
    `);
    if (fehler) throw new ZustandUnbekannt(`${finde}: ${fehler} (HTML: ${await diagnose(cdp)})`);
  }
}

/** Das Panel so rollen, dass die Oberkante von `finde` `rand` Pixel unter `oben` (oder unter der Oberkante des Rollbereichs, wenn die tiefer liegt) steht. */
async function rolle(cdp: Cdp, finde: string, oben: number, rand = 8): Promise<void> {
  await cdp.evaluate(`const r = ${ROLLBEREICH}; const e = ${finde}; if (r && e) r.scrollTop += e.getBoundingClientRect().top - Math.max(${oben}, r.getBoundingClientRect().top) - ${rand}; return true;`);
  await sleep(400);
}

// ---------------------------------------------------------------------------
// Vault, Plugin, Panel
// ---------------------------------------------------------------------------

let endpunkt = "";
const notizText = (): string => readFileSync(join(cwd(), FIXTURE, NOTE), "utf-8");
/** Die Bitte samt Anrede: von der ersten Zeile bis zur Zeile mit „Friday?“. */
function bitte(): { text: string; bisZeile: number } {
  const zeilen = notizText().split("\n");
  const bis = zeilen.findIndex((z) => z.includes("Friday"));
  if (bis < 0) throw new Error("die Beispielnotiz nennt Friday nicht");
  return { text: zeilen.slice(0, bis + 1).join("\n"), bisZeile: bis };
}

/** Jedes Motiv beginnt mit neu geladenem Plugin (keine Runde, Quelle „Selection“, leeres Textfeld), ohne Panel, mit frischer Notiz und neutralen Reglern. */
async function frisch(cdp: Cdp): Promise<void> {
  spur("Zustand zuruecksetzen");
  await cdp.evaluate(`
    for (let i = 0; i < 3; i++) { const k = [...document.querySelectorAll(".modal-container .modal-close-button, .modal-container .modal-header-button")].at(-1); if (!k) break; k.click(); await new Promise((r) => setTimeout(r, 300)); }
    document.querySelectorAll(".notice").forEach((n) => n.remove());
    ${PLUGIN}?.host.discard();
    app.workspace.detachLeavesOfType(${q(VIEW_TYPE)});
    app.workspace.detachLeavesOfType("markdown");
    await app.plugins.disablePlugin(${q(PLUGIN_ID)});
    await app.plugins.enablePlugin(${q(PLUGIN_ID)});
    const p = ${PLUGIN};
    let f = app.vault.getAbstractFileByPath(${q(NOTE)});
    if (f) await app.vault.modify(f, ${q(notizText())}); else await app.vault.create(${q(NOTE)}, ${q(notizText())});
    Object.assign(p.settings, { endpoints: [{ url: ${q(endpunkt)}, model: ${q(MODELL)} }], lastDials: { directness: 0, context: 0, social: 0, semantics: 0 }, logbookEnabled: false, historyKeep: 0 });
    await p.saveSettings();
    p.llm.invalidate();
    await p.llm.resolve();
    return true;
  `);
  await warte(cdp, `(await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)}))) === ${q(notizText())}`, "die Beispielnotiz steht nicht im Vault");
  await sleep(600);
}

async function notizOeffnen(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`
    const leaf = app.workspace.getMostRecentLeaf(app.workspace.rootSplit);
    await leaf.openFile(app.vault.getAbstractFileByPath(${q(NOTE)}), { state: { mode: "source", source: false } });
    app.workspace.setActiveLeaf(leaf, { focus: true });
    return true;
  `);
  await closeExtraLeaves(cdp);
  await warte(cdp, `app.workspace.activeEditor?.editor?.getValue() === ${q(notizText())}`, "die Notiz ist nicht offen");
}

async function markieren(cdp: Cdp): Promise<void> {
  const { text, bisZeile } = bitte();
  await cdp.evaluate(`const ed = app.workspace.activeEditor.editor; ed.focus(); ed.setSelection({ line: 0, ch: 0 }, { line: ${bisZeile}, ch: ed.getLine(${bisZeile}).length }); return true;`);
  await warte(cdp, `app.workspace.activeEditor?.editor?.getSelection() === ${q(text)}`, "die Bitte ist nicht markiert");
}

async function panelDa(cdp: Cdp): Promise<void> {
  await warte(cdp, `document.querySelector(".lt-panel .lt-preset-chip")`, "das Panel erschien nicht");
  await warte(cdp, `document.querySelector(".lt-panel .okit-model-bar-select")?.value.includes(${q(MODELL)})`, "die Modellzeile nennt das Modell nicht");
  await sleep(500);
}

/**
 * Wie `bereichSetzen`; ist der Bildschirm zu niedrig (macOS macht kein Fenster hoeher als die freie Flaeche), gibt die Geraeteemulation die Flaeche
 * vor, ohne Mobil-Modus und mit der Dichte des Bildschirms.
 */
async function bereich(cdp: Cdp, breite: number, hoehe: number, o: { umfang?: "mit-leiste" } = {}): Promise<Rect> {
  await cdp.send("Emulation.clearDeviceMetricsOverride");
  try {
    return await bereichSetzen(cdp, breite, hoehe, o);
  } catch (e) {
    const zuFlach = /bereichSetzen: (\d+) × (\d+) statt/.exec((e as Error).message);
    if (!zuFlach || Math.abs(Number(zuFlach[1]) - breite) > 2 || Number(zuFlach[2]) >= hoehe) throw e;
    const f = await cdp.evaluate<{ w: number; h: number }>("return { w: window.innerWidth, h: window.innerHeight };");
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: f.w, height: f.h + hoehe - Number(zuFlach[2]), deviceScaleFactor: 0, mobile: false });
    await sleep(600);
    spur(`Flaeche ${breite} × ${hoehe} emuliert, der Bildschirm ist niedriger`);
    return bereichSetzen(cdp, breite, hoehe, o);
  }
}

/** Notiz mit markierter Bitte, Panel in der rechten Leiste; `box` ist der Ausschnitt ueber beide. */
async function notizMitPanel(cdp: Cdp, breite: number, hoehe: number): Promise<Rect> {
  await notizOeffnen(cdp);
  await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)}); return true;`);
  await panelDa(cdp);
  await cdp.evaluate(`app.workspace.rightSplit.setSize(${LEISTE}); await new Promise((r) => setTimeout(r, 500)); return true;`);
  const box = await bereich(cdp, breite, hoehe, { umfang: "mit-leiste" });
  await notizOeffnenBehalten(cdp);
  await markieren(cdp);
  await warte(cdp, `document.querySelector(".lt-panel .lt-source-line")?.textContent.includes("Draft reply to Sam") && !${SEND}?.disabled`, "das Panel hat die Markierung nicht");
  return box;
}

/** Nach dem Oeffnen der Leiste liegt der Fokus im Panel; die Notiz wieder zum aktiven Blatt machen, ohne neu zu laden. */
async function notizOeffnenBehalten(cdp: Cdp): Promise<void> {
  await cdp.evaluate(`app.workspace.setActiveLeaf(app.workspace.getMostRecentLeaf(app.workspace.rootSplit), { focus: true }); await new Promise((r) => setTimeout(r, 300)); return true;`);
}

/** Echter Klick auf ein Preset; wartet, bis der Chip aktiv ist und die Regler stehen. Die Rollposition bleibt. */
async function presetWaehlen(cdp: Cdp, name: "Maximum clarity" | "Collegial"): Promise<{ x: number; y: number }> {
  const oben = await cdp.evaluate<number>(`return ${ROLLBEREICH}?.scrollTop ?? 0;`);
  const p = await klickAuf(cdp, preset(name), `Preset „${name}“`);
  const soll = name === "Maximum clarity" ? "-2,-2,-2,-2" : "-1,0,1,0";
  await warte(cdp, `${preset(name)}?.classList.contains("is-active") && [...document.querySelectorAll(".lt-panel .lt-dial-input")].map((i) => i.value).join(",") === ${q(soll)}`, `Preset „${name}“ greift nicht`);
  await cdp.evaluate(`const r = ${ROLLBEREICH}; if (r) r.scrollTop = ${oben}; return true;`);
  await sleep(400);
  return p;
}

// ---------------------------------------------------------------------------
// Lauf
// ---------------------------------------------------------------------------

/** Ab dem Klick im Renderer mitstoppen: Ende = der Lauf lief und laeuft nicht mehr. */
const UHR = `
  window.__listing = { start: performance.now(), ende: null, lief: false };
  const uhr = setInterval(() => {
    const m = window.__listing;
    if (${PLUGIN}.host.busy()) m.lief = true;
    else if (m.lief || ${STATUS}?.classList.contains("is-error")) { m.ende = Math.round(performance.now() - m.start); clearInterval(uhr); }
    if (performance.now() - m.start > 245000) clearInterval(uhr);
  }, 50);
  return true;
`;

/** Klick auf „Tune“; vorher wird gelesen, ob das Modell noch geladen ist. */
async function senden(cdp: Cdp): Promise<{ x: number; y: number }> {
  await modellGeladen(endpunkt);
  await cdp.evaluate(UHR);
  return klickAuf(cdp, SEND, "Knopf „Tune“");
}

/** Auf das Ende warten, Antwort pruefen; liefert Text und Wartezeit. */
async function fertig(cdp: Cdp, original: string): Promise<{ text: string; ms: number }> {
  const ms = await warte<number>(cdp, `window.__listing?.ende`, "der Lauf kommt nicht zu Ende", 250_000);
  await sleep(800);
  const stand = await cdp.evaluate<{ fehler: string; text: string; abgeschnitten: boolean }>(`
    const s = ${STATUS};
    const runde = ${PLUGIN}.host.session().rounds.rounds.at(-1);
    return { fehler: s?.classList.contains("is-ok") ? "" : (s?.textContent ?? "kein Status"), text: runde?.output ?? "", abgeschnitten: !!runde?.truncated };
  `);
  if (stand.fehler) throw new ModellDaneben(`Lauf ohne Ergebnis: ${stand.fehler}`);
  sag(`      · Antwort nach ${ms} ms: ${q(stand.text)}`);
  const grund = antwortFehler(original, stand.text, stand.abgeschnitten);
  if (grund) throw new ModellDaneben(`Antwort passt nicht: ${grund}`);
  await warte(cdp, `document.querySelector(".lt-panel .lt-result")?.textContent.includes("Friday")`, "die Vorschau zeigt die Antwort nicht");
  return { text: stand.text, ms };
}

async function mitAnlaeufen<T>(name: string, lauf: () => Promise<T>, hoechstens = ANLAEUFE): Promise<T> {
  for (let n = 1; ; n++) {
    try {
      return await lauf();
    } catch (e) {
      if (!(e instanceof ModellDaneben) || n >= hoechstens) throw e;
      sag(`      · ${name}, Anlauf ${n}: ${e.message}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Standbilder
// ---------------------------------------------------------------------------

async function ergebnis(cdp: Cdp): Promise<Rect> {
  return mitAnlaeufen("ergebnis", async () => {
    await frisch(cdp);
    const box = await notizMitPanel(cdp, FENSTER_PANEL.breite, FENSTER_PANEL.hoehe);
    await presetWaehlen(cdp, "Maximum clarity");
    await rolle(cdp, `document.querySelector(".lt-panel .lt-presets")`, box.y);
    await senden(cdp);
    await fertig(cdp, bitte().text);
    await rolle(cdp, `document.querySelector(".lt-panel .lt-dials")`, box.y);
    await zeigerWeg(cdp);
    await sleep(600);
    await ganzIm(cdp, box, [`document.querySelector(".lt-panel .lt-result")`, `document.querySelector(".lt-panel .okit-prompt-panel-accept")`]);
    return box;
  });
}

/** „Replace selection“, Dialog „Review changes“, „Apply all“; danach steht die neue Fassung in der Datei. */
async function nachher(cdp: Cdp, vault: string): Promise<Rect> {
  await mitAnlaeufen("nachher", async () => {
    await frisch(cdp);
    const box = await notizMitPanel(cdp, FENSTER_PANEL.breite, FENSTER_PANEL.hoehe);
    await presetWaehlen(cdp, "Maximum clarity");
    await rolle(cdp, `document.querySelector(".lt-panel .lt-presets")`, box.y);
    await senden(cdp);
    await fertig(cdp, bitte().text);
  });
  const knopf = `[...document.querySelectorAll(".lt-panel .okit-prompt-panel-accept")].find((e) => e.textContent.trim() === "Replace selection")`;
  if (!(await clickReal(cdp, knopf))) throw new ZustandUnbekannt(`Knopf „Replace selection“ fehlt (HTML: ${await diagnose(cdp)})`);
  const anwenden = `[...document.querySelectorAll(".okit-change-review-modal .modal-button-container button")].find((e) => e.textContent.trim() === "Apply all")`;
  await warte(cdp, anwenden, "der Dialog „Review changes“ mit „Apply all“ erschien nicht");
  await sleep(500);
  await ohneZiel(cdp);
  await klickAuf(cdp, anwenden, "Knopf „Apply all“");
  await warte(cdp, `!document.querySelector(".okit-change-review-modal") && !(await app.vault.read(app.vault.getAbstractFileByPath(${q(NOTE)}))).includes("was just wondering")`, "die Notiz wurde nicht geaendert");
  await sleep(2500); // Obsidian speichert den Editorstand verzoegert.
  const platte = readFileSync(join(vault, NOTE), "utf-8");
  if (platte.includes("was just wondering") || !platte.includes("Friday") || !platte.includes("Jo")) throw new ZustandUnbekannt("in der Datei steht nicht die neue Fassung samt Gruss");
  return nurNotiz(cdp, ["Friday", "Jo"]);
}

/** Die Notiz allein, ohne Leiste und ohne Schreibmarke. */
async function nurNotiz(cdp: Cdp, texte: string[]): Promise<Rect> {
  spur("nur die Notiz zeigen");
  await cdp.evaluate(`document.querySelectorAll(".notice").forEach((n) => n.remove()); app.workspace.detachLeavesOfType(${q(VIEW_TYPE)}); app.workspace.rightSplit.collapse(); return true;`);
  await sleep(500);
  const box = await bereich(cdp, ...BLATT_NOTIZ);
  await cdp.evaluate(`const ed = app.workspace.activeEditor?.editor; ed?.setCursor({ line: 0, ch: 0 }); document.activeElement?.blur?.(); return true;`);
  await zeigerWeg(cdp);
  await sleep(600);
  await ganzIm(cdp, box, texte.map((t) => `[...app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.contentEl.querySelectorAll(".cm-line")].find((e) => e.textContent.includes(${q(t)}))`));
  return box;
}

async function vorher(cdp: Cdp): Promise<Rect> {
  await frisch(cdp);
  await notizOeffnen(cdp);
  return nurNotiz(cdp, ["was just wondering", "Jo"]);
}

async function regler(cdp: Cdp): Promise<Rect> {
  await frisch(cdp);
  const box = await notizMitPanel(cdp, FENSTER_PANEL.breite, FENSTER_PANEL.hoehe);
  await presetWaehlen(cdp, "Collegial");
  await rolle(cdp, `document.querySelector(".lt-panel .lt-presets")`, box.y);
  await zeigerWeg(cdp);
  await sleep(600);
  await ganzIm(cdp, box, [`document.querySelector(".lt-panel .lt-presets")`, `document.querySelector(".lt-panel .lt-dials")`, SEND]);
  return box;
}

// --- Mobil -----------------------------------------------------------------

/** Derselbe Wortlaut, „No worries if not!“ auf eigener Zeile: sonst ist die Zeile davor breiter als der lesbare Ausschnitt. */
const bitteMobil = (): string => bitte().text.replace("? No", "?\nNo");

/** Panel am Telefon, Quelle „Text field“: kein Schreiben in eine Datei. */
async function panelMobil(cdp: Cdp, mitText: boolean): Promise<void> {
  await frisch(cdp);
  await cdp.evaluate(`app.commands.executeCommandById(${q(`${PLUGIN_ID}:open-panel`)}); return true;`);
  await panelDa(cdp);
  const quelle = `[...document.querySelectorAll(".lt-panel .lt-sources button, .lt-panel .lt-sources [role=radio]")].find((e) => e.textContent.trim() === "Text field")`;
  await klickAuf(cdp, quelle, "Quelle „Text field“");
  await warte(cdp, `document.querySelector(".lt-panel .lt-freetext")`, "das Textfeld erschien nicht");
  if (!mitText) return;
  await klickAuf(cdp, `document.querySelector(".lt-panel .lt-freetext")`, "Textfeld");
  await cdp.evaluate(`document.querySelector(".lt-panel .lt-freetext").select(); return true;`);
  await cdp.send("Input.insertText", { text: bitteMobil() });
  await warte(cdp, `document.querySelector(".lt-panel .lt-freetext")?.value === ${q(bitteMobil())} && !${SEND}?.disabled`, "der Text steht nicht im Feld");
  await cdp.evaluate(`document.activeElement?.blur?.(); return true;`);
  await sleep(500);
}

async function textMobil(cdp: Cdp): Promise<Rect> {
  await panelMobil(cdp, true);
  await cdp.evaluate(`const r = ${ROLLBEREICH}; if (r) r.scrollTop = 0; return true;`);
  await sleep(500);
  await ganzIm(cdp, TELEFON, [`document.querySelector(".lt-panel .lt-freetext")`]);
  return TELEFON;
}

/** Dieselbe Antwort kommt mal in einer Zeile, mal mit eigener Zeile fuer die Anrede wie in der Vorlage; nur die zweite Form steht im Hochbild ganz im Ausschnitt. Verlangt ist auch „please“, damit Hoch- und Querbilder dieselbe Bitte zeigen (Abnahme 2026-12-25). */
async function ergebnisMobil(cdp: Cdp): Promise<Rect> {
  return mitAnlaeufen("ergebnis-mobil", async () => {
    await panelMobil(cdp, true);
    await cdp.evaluate(`${preset("Maximum clarity")}?.scrollIntoView({ block: "center" }); return true;`);
    await sleep(400);
    await presetWaehlen(cdp, "Maximum clarity");
    await cdp.evaluate(`${SEND}?.scrollIntoView({ block: "center" }); return true;`);
    await sleep(400);
    await senden(cdp);
    const { text } = await fertig(cdp, bitteMobil());
    if (!/^(Hi |Hello )?Sam,\s*\n/.test(text)) throw new ModellDaneben("die Anrede steht nicht auf einer eigenen Zeile, die Antwort waere breiter als der lesbare Ausschnitt");
    if (!/\bplease\b/i.test(text)) throw new ModellDaneben("in der Antwort fehlt „please“, die Querbilder zeigen es");
    await cdp.evaluate(`document.querySelector(".lt-panel .okit-prompt-panel-preview")?.scrollIntoView({ block: "start" }); return true;`);
    await sleep(600);
    await ganzIm(cdp, TELEFON, [`document.querySelector(".lt-panel .lt-result")`]);
    return TELEFON;
  }, 10);
}

async function reglerMobil(cdp: Cdp): Promise<Rect> {
  await panelMobil(cdp, false);
  await cdp.evaluate(`${preset("Collegial")}?.scrollIntoView({ block: "center" }); return true;`);
  await sleep(400);
  await presetWaehlen(cdp, "Collegial");
  await cdp.evaluate(`document.querySelector(".lt-panel .lt-presets")?.scrollIntoView({ block: "start" }); return true;`);
  await sleep(600);
  await ganzIm(cdp, TELEFON, [`document.querySelector(".lt-panel .lt-presets")`, `document.querySelector(".lt-panel .lt-dials")`]);
  return TELEFON;
}

// ---------------------------------------------------------------------------
// Sequenz: Bitte markiert → „Maximum clarity“ → rollen → „Tune“ → Strom → Ergebnis
// ---------------------------------------------------------------------------

async function sequenz(cdp: Cdp, herkunft: Herkunft): Promise<string> {
  return mitAnlaeufen(SEQUENZ.name, async () => {
    await frisch(cdp);
    const box = await notizMitPanel(cdp, SEQUENZ.breite, SEQUENZ.hoehe);
    await rolle(cdp, `document.querySelector(".lt-panel .lt-presets")`, box.y);
    await zeigerWeg(cdp);
    await sleep(600);
    await ganzIm(cdp, box, [preset("Maximum clarity")]);
    await ohneZiel(cdp);
    const markierungSichtbar = await cdp.evaluate<boolean>(`const v = app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.contentEl; return !!v.querySelector(".cm-selectionBackground") || String(window.getSelection()).includes("wondering");`);
    spur(`Markierung in der Notiz beim ersten Bild sichtbar: ${markierungSichtbar ? "ja" : "nicht erkannt"}`);

    const klicks: { key: string; x: number; y: number }[] = [];
    const stellen: Record<string, number[]> = {};
    const herk: Record<string, unknown> = { ...herkunft, license: "AGPL-3.0-or-later", theme: "Standard dunkel (Obsidian)", inhalt: "erfundene Daten aus docs/images/fixture/listing", modell: MODELL, markierung_sichtbar: markierungSichtbar, klicks, stellen };
    const merken = (key: string, p: { x: number; y: number }): void => {
      const x = (p.x - box.x) / box.width;
      const y = (p.y - box.y) / box.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) throw new ZustandUnbekannt(`${key}: Klickziel ausserhalb des Ausschnitts`);
      klicks.push({ key, x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) });
    };
    /** Lage der sichtbaren Teile in Bildpixeln, daraus setzt clipwerk das Licht. */
    const stelle = async (key: string, finder: string[]): Promise<void> => {
      const r = await cdp.evaluate<number[] | null>(`
        const rs = [${finder.join(",")}].filter(Boolean).map((e) => e.getBoundingClientRect());
        if (rs.length === 0) return null;
        const l = Math.max(${box.x}, Math.min(...rs.map((r) => r.left))), o = Math.max(${box.y}, Math.min(...rs.map((r) => r.top)));
        const re = Math.min(${box.x + box.width}, Math.max(...rs.map((r) => r.right))), u = Math.min(${box.y + box.height}, Math.max(...rs.map((r) => r.bottom)));
        return [l - ${box.x}, o - ${box.y}, re - l, u - o];
      `);
      if (r) stellen[key] = r.map((n) => Math.round(n * SEQUENZ.dichte));
    };
    const zeile = (t: string): string => `[...app.workspace.getMostRecentLeaf(app.workspace.rootSplit).view.contentEl.querySelectorAll(".cm-line")].find((e) => e.textContent.includes(${q(t)}))`;
    await stelle("preset", [`document.querySelector(".lt-panel .lt-presets")`, `document.querySelector(".lt-panel .lt-dials")`]);

    const original = bitte().text;
    let lauf = { text: "", ms: 0 };
    const schritte: Schritt[] = [
      {
        key: "Preset", kind: "key", target: "clarity", halt: 0.6,
        aktion: async () => { merken("Preset", await presetWaehlen(cdp, "Maximum clarity")); await zeigerWeg(cdp); await ohneZiel(cdp); },
      },
      {
        key: "Scroll", kind: "key", target: "tune", halt: 0.4,
        aktion: async () => {
          await cdp.evaluate(`const r = ${ROLLBEREICH}; const k = ${SEND}; if (r && k) r.scrollTop += k.getBoundingClientRect().bottom - ${box.y + box.height - 70}; return true;`);
          await sleep(600);
          await ganzIm(cdp, box, [SEND]);
          await stelle("tune", [SEND]);
          await ohneZiel(cdp);
        },
      },
      {
        key: "Tune", kind: "key", target: "tune", halt: 0.1,
        aktion: async () => {
          merken("Tune", await senden(cdp));
          await zeigerWeg(cdp);
          await warte(cdp, `window.__listing?.ende || (document.querySelector(".lt-panel .okit-stream-tail")?.textContent ?? "").length > 0`, "nach „Tune“ beginnt kein Strom", 250_000);
          await ohneZiel(cdp);
        },
      },
      {
        key: "Strom", kind: "key", target: "antwort", halt: 0.1,
        aktion: async () => {
          await warte(cdp, `window.__listing?.ende || (document.querySelector(".lt-panel .okit-stream-tail")?.textContent ?? "").length > 30`, "der Strom steht", 250_000);
          await ohneZiel(cdp);
        },
      },
      {
        key: "Ergebnis", kind: "key", target: "vorschau", halt: 1,
        aktion: async () => {
          lauf = await fertig(cdp, original);
          await rolle(cdp, `document.querySelector(".lt-panel .okit-prompt-panel-preview")`, box.y, 4);
          await zeigerWeg(cdp);
          await sleep(500);
          await ganzIm(cdp, box, [`document.querySelector(".lt-panel .lt-result")`, zeile("wondering")]);
          await stelle("ergebnis", [`document.querySelector(".lt-panel .lt-result")`, zeile("wondering"), zeile("Hi Sam")]);
          await ohneZiel(cdp);
        },
      },
    ];
    const scale = SEQUENZ.dichte / (await cdp.evaluate<number>("return window.devicePixelRatio;"));
    const ziel = join(OUT_DIR, SEQUENZ.name);
    const aufnahme = await aufnehmen(cdp, SEQUENZ.name, schritte, { outDir: ziel, modus: "schritt", clip: box, scale, anschlag: 0.08, vorhalt: 0.8, herkunft: herk });
    herk.wartezeit_ms = lauf.ms;
    const schrift = await sequenzSchrift(cdp, ".lt-panel .lt-preset-chip", aufnahme.pixel_je_css);
    return ergebnisSchreiben(ziel, { ...aufnahme, ...schrift });
  });
}

// ---------------------------------------------------------------------------
// Lauf
// ---------------------------------------------------------------------------

interface Vorlage { name: string; mobil: boolean; modell: boolean; hauptstelle: string; run: (cdp: Cdp, vault: string) => Promise<Rect> }

const MOTIVE: Vorlage[] = [
  { name: "nachher", mobil: false, modell: true, hauptstelle: ".workspace-split.mod-root .cm-line", run: nachher },
  { name: "ergebnis", mobil: false, modell: true, hauptstelle: ".lt-panel .lt-preset-chip", run: ergebnis },
  { name: "regler", mobil: false, modell: false, hauptstelle: ".lt-panel .lt-dial-name", run: regler },
  { name: "vorher", mobil: false, modell: false, hauptstelle: ".workspace-split.mod-root .cm-line", run: vorher },
  { name: "ergebnis-mobil", mobil: true, modell: true, hauptstelle: ".lt-panel .lt-result p", run: ergebnisMobil },
  { name: "text-mobil", mobil: true, modell: false, hauptstelle: ".lt-panel .lt-freetext", run: textMobil },
  { name: "regler-mobil", mobil: true, modell: false, hauptstelle: ".lt-panel .lt-dial-name", run: reglerMobil },
];
const NAMEN = [SEQUENZ.name, ...MOTIVE.map((m) => m.name)];

async function probe(ziel: Ziel): Promise<void> {
  const fwd = await durchreicher(ziel);
  try {
    await modellGeladen(fwd.url);
    const original = bitte().text;
    sag(`Modell ${MODELL}, Anfrage des Beispiels (${original.length} Zeichen), dreimal hintereinander.`);
    let daneben = 0;
    for (let n = 1; n <= 3; n++) {
      const a = await frage(fwd.url, original);
      const grund = antwortFehler(original, a.text, a.abgeschnitten);
      if (grund) daneben++;
      sag(`${n}: ${a.dauerMs} ms (erstes Zeichen ${a.ersteZeichenMs ?? "-"} ms, Denken ${a.denkZeichen} Zeichen, ${a.text.length} Zeichen) ${grund ? `PASST NICHT: ${grund}` : "passt"}\n${q(a.text)}`);
    }
    if (daneben > 0) throw new Error(`${daneben} von 3 Antworten passen nicht`);
  } finally {
    await fwd.close();
  }
}

async function main(): Promise<void> {
  if (argv.includes("--list")) { console.log(NAMEN.join("\n")); return; }
  if (argv.includes("--probe")) {
    const ziel = await zielAus(env["LISTING_LLM_ZIEL"]);
    geheim = ziel.geheim;
    await probe(ziel);
    return;
  }
  const port = Number(flag("--port"));
  if (!Number.isInteger(port) || port < 1024 || port > 65535 || port === 9222) throw new Error("--port <1024-65535> ist Pflicht (Port der eigenen Zweitinstanz, nie 9222).");
  const nur = flag("--only")?.split(",");
  const unbekannt = (nur ?? []).filter((n) => !NAMEN.includes(n));
  if (unbekannt.length > 0) throw new Error(`Unbekanntes Motiv ${unbekannt.join(", ")}; bekannt: ${NAMEN.join(", ")}`);
  const dran = NAMEN.filter((n) => !nur || nur.includes(n));
  const ziel = await zielAus(env["LISTING_LLM_ZIEL"]);
  geheim = ziel.geheim;
  const vault = stagingVaultDir(VAULT_NAME);
  if (!existsSync(join(vault, ".obsidian"))) throw new Error("der Staging-Vault fehlt: erst npm run shots -- --setup");
  requireEigenerBuild(join(vault, ".obsidian", "plugins", PLUGIN_ID, "main.js"), join(cwd(), "main.js"));

  const haenge = async (): Promise<Cdp> => {
    const c = await attachTo("workspace", port, VAULT_NAME);
    if (!c) throw new Error(`Kein Obsidian-Fenster mit dem Vault "${VAULT_NAME}" auf Port ${port}.`);
    await requireVisible(c);
    await c.mitschnitt((zeile) => sag(`    ! ${new Date().toISOString().slice(11, 23)} ${zeile}`));
    sag(`Instanz: ${(await bereiteInstanzVor(c, { pluginIds: [PLUGIN_ID], nurVault: VAULT_NAME, sprache: "en" })).hinweis}`);
    return c;
  };

  installiereAbbruch();
  let tcp: Durchreicher | null = null;
  let cors: CorsDurchreicher | null = null;
  let cdp: Cdp | null = null;
  let mobil = false;
  let fehler = 0;

  await mitAufraeumen(async () => {
    tcp = await durchreicher(ziel);
    cors = await corsDurchreicher({ ziel: tcp.url });
    endpunkt = cors.url;
    // Vor dem ersten Motiv mit Modell, ehe irgendein Bild entsteht.
    if (dran.some((n) => n === SEQUENZ.name || MOTIVE.find((m) => m.name === n)?.modell)) await modellGeladen(endpunkt);
    cdp = await haenge();
    const herkunft = await herkunftAus(cdp, cwd(), PLUGIN_ID);
    const bereit = async (c: Cdp): Promise<void> => {
      await c.evaluate(`for (const [k, v] of [["showRibbon", false], ["readableLineLength", false], ["showInlineTitle", false]]) app.vault.setConfig(k, v); return true;`);
      await dunkelBereit(c, { zoom: 1 });
    };
    if (dran.some((n) => !n.endsWith("-mobil"))) {
      await bereit(cdp);
      await cdp.evaluate(`window.require("electron").remote.getCurrentWindow().setMinimumSize(200, 200); return true;`);
      await setWindowSize(cdp, 1100, 860);
    }
    for (const name of dran) {
      try {
        sag(`  … ${name}`);
        if (name === SEQUENZ.name) {
          sag(`  ✓ ${await sequenz(cdp, herkunft)}`);
          continue;
        }
        const v = MOTIVE.find((m) => m.name === name) as Vorlage;
        if (v.mobil && !mobil) {
          mobil = true;
          cdp = await mobilEin(cdp, haenge, { dichte: DICHTE_MOBIL, breite: TELEFON.width, hoehe: TELEFON.height });
          await bereit(cdp);
          await cdp.evaluate(`app.vault.setConfig("nativeMenus", false); return true;`);
        }
        const motiv: Motiv<Cdp> = {
          name, mobil: v.mobil, hauptstelle: v.hauptstelle,
          async run(c) {
            const box = await v.run(c, vault);
            await ohneZiel(c);
            spur("Bild aufnehmen");
            return box;
          },
        };
        sag(`  ✓ ${await nimmMotiv(cdp, motiv, { outDir: OUT_DIR, dichte: v.mobil ? DICHTE_MOBIL : DICHTE, herkunft })}`);
      } catch (e) {
        fehler++;
        sag(`  ✗ ${name}: ${(e as Error).message}\n    letzter Schritt: ${letzterSchritt}`);
        if (e instanceof ZustandUnbekannt) throw e;
      }
    }
  }, async () => {
    try {
      spur("Aufraeumen: Staging-Vault wiederherstellen");
      if (cdp) {
        if (mobil) { await mobilAus(cdp); cdp = await haenge(); }
        await cdp.evaluate(`
          document.querySelectorAll(".modal-container, .notice").forEach((n) => n.remove());
          ${PLUGIN}?.host.discard();
          app.workspace.detachLeavesOfType(${q(VIEW_TYPE)});
          app.workspace.detachLeavesOfType("markdown");
          await app.plugins.disablePlugin(${q(PLUGIN_ID)});
          return true;
        `);
        rmSync(join(vault, ".obsidian", "plugins", PLUGIN_ID, "snapshots"), { recursive: true, force: true });
        buildVault({ repoRoot: cwd(), vaultDir: vault, fixtureDir: join(cwd(), "docs/images/fixture"), pluginId: PLUGIN_ID });
      }
    } catch (e) {
      fehler++;
      sag(`  ✗ Vault steht nicht wieder wie vorher: ${(e as Error).message}`);
    }
    cdp?.close();
    await cors?.close();
    await tcp?.close();
  }, "Vault zurueckstellen");
  if (fehler > 0) throw new Error(`${fehler} Motiv(e) offen`);
  sag("\nJetzt die Bilder ANSEHEN.");
}

main().then(() => exit(0), (e: Error) => { console.error(saeubern(e.message, geheim)); exit(1); });
