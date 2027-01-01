// vendored from obsidian-kit@0.178.0, src/apps/lingotuner/index.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** LingoTuner als App im Kit (Welle 41): der Einstieg `mountLingotuner(plugin)`. Das Plugin trägt nur noch Manifest, `main.ts` (`extends Plugin`, ruft `mountLingotuner`), `styles.css` (Kopie von `LINGOTUNER_CSS` aus `./css`) und Doku;
 *  alles andere liegt hier und wird per `tools/kit-sync` nach `src/vendor/kit-app/lingotuner/` vendort. Kein Export über das Haupt-Barrel (eine App gehört einem Plugin).
 *
 *  `mountLingotuner` registriert Texte und Sprache, lädt die Einstellungen, baut Verbindung, Panel, Befehle, Ribbon und Einstellungs-Tab auf. Die Naht für Nachbar-Plugins und Treiber bleibt, wie sie am Plugin war:
 *  `plugin.api` (die öffentliche Anbieter-API, `apiVersion` 1), `plugin.settings`, `plugin.llm`, `plugin.host`, `plugin.saveSettings()`. */
import type { Plugin } from "obsidian";
import { initPluginLanguage } from "../../kit-obsidian/plugin-language";
import { LINGOTUNER_STRINGS, START_OVER } from "./strings";
import { LingotunerApp } from "./obsidian/app";
import { watchExternalSettings } from "../../kit-obsidian/external-settings";

// `LINGOTUNER_CSS` wird bewusst NICHT hier re-exportiert: ein Zusammensetzen aus Aufrufen schüttelt esbuild nicht weg, die 34 kB CSS stünden doppelt (main.js und styles.css). Es kommt aus `./css` (Build-Skript, Tests).
export { LINGOTUNER_STRINGS, LINGOTUNER_STRINGS_EN, LINGOTUNER_STRINGS_DE } from "./strings";
export { LingotunerApp, noteStamp } from "./obsidian/app";
export { LINGOTUNER_API_VERSION, type LingoTunerApi, type TuneApiResult } from "./core/api";

/** Aufrufort: `onload`. Die Abmeldung hängt an `plugin.register`. Rückgabe ist der Ablauf (Zustand) für Verdrahtungstest und GUI-Smoke. */
export async function mountLingotuner(plugin: Plugin): Promise<LingotunerApp> {
  // Die Sprache vor jedem sichtbaren Text: Obsidian liest Befehlsnamen nur beim Registrieren.
  initPluginLanguage({ strings: LINGOTUNER_STRINGS });
  const app = new LingotunerApp(plugin);
  Object.defineProperties(plugin, {
    settings: { get: () => app.settings, set: (v: LingotunerApp["settings"]) => { app.settings = v; }, configurable: true },
    llm: { get: () => app.llm, set: (v: LingotunerApp["llm"]) => { app.llm = v; }, configurable: true },
    host: { get: () => app.host, configurable: true },
    api: { get: () => app.api, configurable: true },
    saveSettings: { value: () => app.saveSettings(), configurable: true },
  });
  // Vor dem ersten loadData: Sync vom anderen Gerät neu einlesen (Kit `external-settings`).
  const external = watchExternalSettings(plugin, () => app.settings, (data) => app.reloadSettings(data), { startOver: START_OVER });
  external.onUnload(() => { app.unload(); });
  await external.start(() => app.load());
  return app;
}
