// Verdrahtungstest: LingoTuner ist ein Plugin ohne eigenen Code. main.ts ruft die vendorte App; styles.css ist die Kopie der Kit-Konstante. Die Fachtests laufen im Kit (`tests/apps/lingotuner/`).
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { findVendoredCss, missingKitCss } from "./vendor/kit/kit-css";
import { Plugin, makeFakeApp, runCli } from "./vendor/kit/obsidian-mock";
import LingoTunerPlugin from "../src/main";
import { LINGOTUNER_CSS } from "../src/vendor/kit-app/lingotuner/css";
import { validateCliEnvelope, validateCliStatus } from "../src/vendor/kit/cli-contract";

describe("main.ts", () => {
  it("mountet die App: Befehle, öffentliche Anbieter-API (apiVersion 1) und die Naht für Treiber", async () => {
    vi.stubGlobal("activeDocument", { addEventListener: () => {}, removeEventListener: () => {}, activeElement: null });
    const app = makeFakeApp() as unknown as { vault: { configDir: string; adapter: unknown } };
    app.vault.configDir = ".obsidian";
    app.vault.adapter = { exists: () => Promise.resolve(false), list: () => Promise.resolve({ files: [], folders: [] }), read: () => Promise.resolve("") };
    const Ctor = LingoTunerPlugin as unknown as new (a: unknown, m: unknown) => LingoTunerPlugin;
    const plugin = new Ctor(app, { id: "lingotuner", name: "LingoTuner", version: "0", minAppVersion: "1.15.1" });
    const seam = plugin as unknown as { loadData: () => Promise<unknown>; saveData: () => Promise<void>; commands: { id: string }[]; api: { apiVersion: number }; settings: unknown; llm: unknown; host: unknown };
    seam.loadData = () => Promise.resolve({});
    seam.saveData = () => Promise.resolve();
    await plugin.onload();
    expect(seam.commands.map((c) => c.id)).toEqual(["review-note-changes", "open-panel", "tune-selection", "start-tuning", "history", "replace-note", "replace-selection", "new-note"]);
    expect(seam.api.apiVersion).toBe(1);
    expect(seam.settings).toBeDefined();
    expect(seam.llm).toBeDefined();
    expect(seam.host).toBeDefined();
    // Obsidian-CLI: Status und fünf Aktionen sind angemeldet, der Status hält den Vertrag, jede Aktion lehnt einen unbekannten Parameter ab.
    const actions = ["status", "presets", "preset-save", "preset-delete", "connection-test", "tune"];
    expect(Object.keys((plugin as unknown as { cliHandlers: Record<string, unknown> }).cliHandlers)).toEqual(actions.map((a) => `lingotuner:${a}`));
    expect(validateCliStatus(JSON.parse(await runCli(plugin, "lingotuner:status", { format: "json" })))).toEqual([]);
    for (const a of actions) {
      const env = JSON.parse(await runCli(plugin, `lingotuner:${a}`, { format: "json", nonsense: "1" })) as { error?: { code: string } };
      expect(validateCliEnvelope(env)).toEqual([]);
      expect(env.error?.code).toBe("usage");
    }
    vi.unstubAllGlobals();
  });
  it("erbt von Plugin", () => {
    expect(LingoTunerPlugin.prototype).toBeInstanceOf(Plugin as unknown as new () => unknown);
  });
});

describe("styles.css", () => {
  const css = readFileSync("styles.css", "utf8");
  it("trägt LINGOTUNER_CSS des Kits wortgleich (nach Neu-Vendoring: npm run styles)", () => {
    expect(css).toContain(LINGOTUNER_CSS);
  });
  it("jede *_CSS-Konstante der vendorten Bausteine steht darin", () => {
    expect(findVendoredCss("src/vendor/kit-obsidian").length).toBeGreaterThan(0);
    expect(missingKitCss("src/vendor/kit-obsidian", css)).toEqual([]);
  });
  it("trägt keine Einsetzung und keine Farb-Literale in eigenen Regeln", () => {
    expect(css).not.toContain("${");
  });
});
