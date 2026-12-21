# AGENTS.md

Orientierung für KI-Agenten (Claude Code, Codex, …) und Mitwirkende an diesem Repository. Workspace-weite Standards: [`../../../workspace/_docs/CONVENTIONS.md`](../../../workspace/_docs/CONVENTIONS.md).

Für neue Vorhaben gilt: erst Kit-first-Sondierung (`../../AGENTS.md` + `../../REGISTRY.md`), dann `superpowers:brainstorming` → Spec → Plan → TDD. Stand: CHANGELOG.

## Project character

**Projekt:** `lingotuner` (manifest-`id`) — Obsidian-Plugin, das einen Text zwischen

**Kommunikationsstilen dolmetscht**: dieselbe Information, anderer Stil. Vier Regler spannen das Spektrum zwischen neurodivergenten und neurotypischen Sprachmustern auf (Direktheit, Kontext, soziale Rahmung, Semantik), eine Anmerkung steuert das Konkrete. Die Verarbeitung läuft über ein **lokales, OpenAI-kompatibles Modell**; nichts verlässt den Rechner, sofern nicht selbst ein gehosteter Endpunkt mit Schlüssel eingetragen wird. Autor: Johannes Kaindl.

**Das Produkt ist nicht „LLM schreibt um", sondern die steuerbare, wiederholbare Übersetzung.** Neun Punkte tragen 0.1 — wer hier kürzt, kürzt das Produkt weg:

1. Vier Regler mit fünf Stufen, **Mitte = unverändert** (erzeugt keine Anweisung).
2. Anmerkung als Freitext, **mit Vorrang vor den Reglern**; allein lauffähig.
3. Presets: vier ausgeliefert (`neutral`, `clarity`, `collegial`, `polite`) + eigene.
4. Runden-Verlauf mit Rückwahl; Nachschärfen baut auf der **aktiven** Runde auf.
5. Drei Quellen (Markierung · aktive Notiz · Textfeld), vier Ausgänge (Markierung ersetzen · Notiz ersetzen · Zwischenablage · neue Notiz).
6. Streamende Vorschau — nie blind schreiben.
7. Anbieter-API für Nachbarplugins, llm-lab-Meldung je Aufruf (beides defensiv).
8. Logbuch als Monatsnotiz (opt-in).
9. Prompts + 32 Beispielpaare im Code, Override-Ordner im Vault („leer = Auslieferungsstand").

**Modellagnostik ist Pflicht** (wie in allen Schwester-Plugins): kein hartkodierter Modellname, kein Feature, das nur ein Server kann. Das Modell kommt aus `GET /v1/models` des Endpunkts, leer heißt „Server entscheidet". Reasoning-Modelle sind mitgedacht (`think-splitter`, `suppressParams`).

## Architecture principles

**Das Plugin trägt keinen eigenen Fachcode (seit Welle 41).** LingoTuner ist die App `lingotuner` im obsidian-kit (`src/apps/lingotuner/`, Tests in `tests/apps/lingotuner/`), hier nach `src/vendor/kit-app/lingotuner/` vendort. Eigen sind `src/main.ts` (`mountLingotuner`), `manifest.json`, `styles.css` (erzeugt), Skripte und `tests/wiring.test.ts`. **Änderungen am Verhalten entstehen im Kit**, kommen per Tag und `tools/kit-sync` hierher.

```
src/main.ts                 extends Plugin, ruft mountLingotuner
src/vendor/kit-app/lingotuner/
  index · strings · css     Einstieg, EN/DE, LINGOTUNER_CSS (nicht über index re-exportieren: CSS stünde doppelt in main.js)
  core/                     pur, obsidian-frei (PROF-OBS-03/04, `npm run check:pure`): dials, prompt(-text), examples/, session, source, target, panel-run, api, logbook, settings, llm/
  obsidian/                 app (Ablauf), view, controls, accept, editor-io, logbook-io, overrides-io, settings-tab
src/vendor/kit/             obsidian-kit + code-kit, pur
src/vendor/kit-obsidian/    Kit-Module mit `obsidian`-Import
```

**`buildMessages` ist der Kern.** Systemteil (Invarianten) → je Dimension mit `Level ≠ 0` ein Anweisungsblock mit Stufenname **und genau einem Few-Shot-Paar dieser Stufe** → falls vorhanden der Anmerkungsblock mit ausdrücklichem Vorrang → Nutzer-Nachricht mit dem Text. Stufe 0 erzeugt **nichts**; `isNoop(dials, note)` ist deshalb kein Sonderfall, sondern die Konsequenz daraus. Die Anweisungssprache wird per `lang` benannt, nicht geraten.

**Panel und Anbieter-API gehen denselben Ausführungspfad** (`LingotunerApp.tune()` in `obsidian/app.ts`): dieselbe Endpunkt-Auflösung, derselbe Stream (eine Verbindung `llm`, Kit `createLlmConnection`), dieselben Fristen, dieselbe llm-lab-Meldung. Nur Panel-Zustand und Ausgänge hängen am Panel. Ein zweiter Weg daneben gehört **nicht** danebengebaut — genau daran ist in `obsidian-transmute` die Anzeige von der Ausführung abgedriftet.

**Das Panel ist der Kit-Rahmen** (`buildPromptPanel`, acht Stationen; Halter `createPromptPanelHost` in `obsidian/app.ts`, er hält Lauf, Sitzung und Anmerkung über das Schließen hinaus). Das Plugin setzt nur Slots ein: Regler und Quelle (`controls.ts`), Vorschau mit Kopierknopf, Rundentexte, Schreibwege (`accept.ts`). Neben dem Rahmen wird nichts nachgebaut; fehlt dem Rahmen etwas, geht eine Bestellung ans Kit.

**Befehle am Obsidian-CLI** (`obsidian/cli.ts` der App): `status`, `presets`, `preset-save`, `preset-delete`, `connection-test`, `tune`; gebaut und am echten CLI bewiesen (50/50), ungetaggt, Release liegt beim Dach. Ein Lauf vom CLI schreibt keine Notiz und kein Logbuch. Kein Parameter darf `text` oder `json` heißen: das CLI liest ihn ohne `format=` als Kurzform von `format=`.

### Kit-first-Befund

Tabelle der Übernahmen, Herkunftsstempel-Regel und die vier Spec-Abweichungen: `docs/internal/KIT-FIRST.md`. Auslöser: ein Baustein wird neu gebaut, ersetzt oder vendored.


## Commands

```bash
npm run dev / build / deploy      # esbuild watch · prod-Bundle (tsc + esbuild) · Copy nach $OBSIDIAN_PLUGIN_DIR
npm run lint                      # check-no-inline-disables + eslint src --max-warnings 0
npm test                          # Pfad-/NUL-Byte-Check + Verdrahtungstest (Fachtests laufen im Kit)
npm run styles                    # styles.css aus LINGOTUNER_CSS (nach jedem Neu-Vendoring)
npm run typecheck                 # tsc --noEmit (dazu: typecheck:test, typecheck:scripts)
npm run check:pure                # core/ der vendorten App darf `obsidian` nicht importieren
npm run gate                      # lint + alle Typechecks + test + check:pure + build
npm run lab:tune                  # Prompt-Lab gegen den lokalen Endpunkt (scripts/tune-lab.ts)
npm run smoke:gui                 # GUI-Smoke gegen ein laufendes Obsidian (scripts/gui-smoke.ts)
npm run shots -- --port <p> --only <hero|rounds|settings|dials>   # README-Bilder (Zweitinstanz, Vertrag: docs/images/README.md); npm run shots:check = readme_lint; --only pruef --bilder <ordner>: Prüfbilder hell/dunkel, 300 und 366 px
npm run release / version-bump / preflight   # delegieren ans zentrale ../../tools/release/ (Dach)
```

**Lab** (Prompt-Qualität messen, ein Lauf ist eine Anekdote): `npm run lab:tune -- --model <id> --lang de --runs 2`, Rezept in `docs/internal/LAB.md`.

**GUI-Smoke** läuft in einer **Zweitinstanz** (eigenes `--user-data-dir`, eigener Port), die reguläre Instanz auf `9222` wird nicht angefasst. Rezept, Lock (`obsidian-cdp-lock.py acquire`, unmittelbar nach dem Lauf `release`) und Staging-Vault: `docs/internal/SMOKE.md`.

## Conventions

- **TS strict + `noImplicitAny`** — keine `any`-Casts für neue Typen.
- **TDD** (`superpowers:test-driven-development`), im Kit-Repo: `tests/apps/lingotuner/`. Ein Test führt alle 32 Beispielpaare durch `buildMessages` — kein Paar darf still fehlen.
- **Tests:** vitest; Obsidian-Mock aus `obsidian-kit/testing` (Skill `obsidian-plugin-test-pattern`). `tsc --noEmit` läuft separat (vitest ≠ tsc).
- **UI:** [`../../UI-STANDARD.md`](../../UI-STANDARD.md) ist verbindlich — **vor** jeder View-/Modal-/ Settings-Arbeit lesen, auch wenn `ui_adoption_check` grün meldet (der Check sieht die Typografie nicht). Alle Metazeilen tragen `--font-ui-small`/`--font-ui-smaller`, nur Theme-Variablen.
- **i18n:** nutzersichtbare Strings via `t()`, Texte in `src/apps/lingotuner/strings.ts` (Kit), EN kanonisch, DE vollständig (PROF-OBS-07, UI-STANDARD §10). Kein Fachbegriff ohne Auflösung. **Frontmatter-Keys und Logbuch-Struktur bleiben englisch** — sie persistieren im Nutzer-Vault, eine Migration erreicht fremde Vaults nie.
- **Vendoring:** `src/vendor/**` und `styles.css` werden **nie von Hand** geändert — `tools/sync-kit.sh` schreibt aus einer festen Ref (CORE-META-22), danach `npm run styles`.
- **Commits:** Conventional Commits, deutsche Beschreibung erlaubt. **Nur berührte Dateien stagen**, nie `git add -A`. Trailer bei substanziellem AI-Beitrag.

## UI-Abweichungen

Deklaration nach `UI-STANDARD.md` §1a — von einem verbindlichen §8-Baustein abzuweichen ist erlaubt, stillschweigend abzuweichen nicht. Zurzeit keine: das Panel traegt seit Welle 37 den Kit-Rahmen (Auftrags-Fenster), die fruehere Abweichung „Status-Indikator bereit“ ist mit `view-render.ts` entfallen.

## Gotchas

- **CORS: Probe grün, Chat rot.** `requestUrl` läuft im Main-Prozess ohne Origin und kommt durch; der Stream läuft per XHR aus dem Renderer mit Origin `app://obsidian.md` und wird von einem lokalen Server ohne CORS-Header abgelehnt — **ohne Status, ohne Body**. Ein Netzwerkfehler ohne Status wird deshalb nicht als „Server nicht erreichbar" gemeldet, sondern über eine Nachprobe (`classifyNetworkFailure`) als `cors-suspected` mit dem konkreten Schalter.
- **Weitere Gotchas** in `docs/internal/GOTCHAS.md`: `lms server start` und CORS-Schalter (lokaler Server) · Restricted Mode und gebündelte Obsidian-Version (Zweitinstanz) · Fristen und leere Antwort (Zeitüberschreitung) · Endpoint-Manager-Auflösung · `textContent` im Smoke-Treiber (Settings-Fenster).
- **„Notiz ersetzen" ersetzt nur den Body — das Frontmatter bleibt.** Ersetzt wird über den Editor (also Cmd+Z-fähig), und der Bereich beginnt hinter dem Frontmatter-Block. Wer hier auf `vault.modify` mit dem ganzen Dateiinhalt umbaut, zerstört Frontmatter **und** den Undo-Stack.
- **Override „leer = Auslieferungsstand".** Der Default des Ordners ist `""`, und beim ersten Öffnen wird **nichts** in den Vault kopiert. Nur so erreichen spätere Prompt-Verbesserungen bestehende Nutzer. Der Knopf „Auslieferungsstand in den Ordner schreiben" ist eine explizite Nutzeraktion und überschreibt vorhandene Dateien nicht. Eine kaputte Override-Datei ist eine Meldung + Auslieferungsstand, kein Abbruch.
- **Ersetzen-Guards sind zwei Fragen, nicht eine:** *live* (dieselbe Editor-Instanz, derselbe `file.path`, `getMode() === "source"`) und *stale* (Text an der Stelle seit dem Einlesen unverändert). Beide verweigern nur die Ersetzen-Ausgänge; Kopieren und „Neue Notiz" bleiben.
- **Die Markierung wird proaktiv mitgeschrieben** (`SelectionTracker`), weil ein Klick ins Panel den Editor-Fokus nimmt — zum Zeitpunkt des Knopfdrucks gibt es keine Markierung mehr.
- **`main.js`** (Build) und **`data.json`** (Konfiguration) sind git-ignored.

## Memory

**Cockpit:** `$VAULT/25_Coding/obsidian-plugins/lingotuner/` (Stand, Tasks, Entscheidungen, SSOT). **SDD-Artefakte (Spec/Plan) liegen dort unter `_SDD/`, nicht im Repo** (CORE-META-14) — das Repo behält die verdichtete Design-Essenz hier und im CHANGELOG. **Nie absolute Pfade außerhalb des Repos in Repo-Dateien** — Platzhalter (`$VAULT/…`) verwenden.

Dieses Repo liegt unter dem Koordinations-Dach `obsidian-plugins/` und ist ein **eigenständiges Git-Repo** (PROF-OBS-09). **Vor dem Lösen eines Problems:** [`../../AGENTS.md`](../../AGENTS.md) (Kit-first-Regel) und [`../../REGISTRY.md`](../../REGISTRY.md) prüfen.

## Abweichungen von der Leitkonvention

- **GitHub und Store gelten wieder (seit 2026-09-24).** `github`-Remote steht, `npm run release` läuft ohne `--no-github`, kein Eintrag in `mirror_drift_check::AUSNAHMEN`. GitHub bekommt Branch und Tag nur über den Dual-Push von `release.mjs` (Dach-AGENTS § Store-Einreichung).
- **`origin` ist Forgejo**, die Quelle für den Alltag; GitHub trägt nur Releases.
- **Die README trägt Screenshots** (`docs/images/`, aufgenommen mit `scripts/shots.ts`, Vertrag in `docs/images/README.md`).
