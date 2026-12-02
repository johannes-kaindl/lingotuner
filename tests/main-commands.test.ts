import { describe, expect, it, vi } from "vitest";
import { makeFakeApp } from "./vendor/kit/obsidian-mock";
import LingoTunerPlugin from "../src/main";
import { setLang } from "../src/vendor/kit/i18n";

// Pflichtbefehl (UI-STANDARD, Befehle 3): „Tunen“ startet einen Lauf und hat deshalb einen Befehl. Er tut dasselbe wie der Knopf der Fußzeile.

interface Inner {
  commands: Array<{ id: string; name: string; checkCallback: (checking: boolean) => boolean }>;
  host: { busy: () => boolean; start: (i: string) => boolean };
  panelState: { source: "selection" | "note" | "text"; freeText: string };
  activatePanel: () => Promise<void>;
}

async function laden(): Promise<Inner> {
  vi.stubGlobal("activeDocument", { addEventListener: () => {}, removeEventListener: () => {}, activeElement: null });
  const app = makeFakeApp() as any;
  app.vault.configDir = ".obsidian";
  app.vault.adapter = { exists: async () => false, list: async () => ({ files: [], folders: [] }), read: async () => "" };
  const plugin = new LingoTunerPlugin(app as never, { id: "lingotuner", name: "LingoTuner", version: "0", minAppVersion: "1.15.1", description: "", author: "", authorUrl: "", isDesktopOnly: false, dir: "" } as never);
  (plugin as unknown as { loadData: () => Promise<unknown> }).loadData = () => Promise.resolve({});
  (plugin as unknown as { saveData: () => Promise<void> }).saveData = () => Promise.resolve();
  await plugin.onload();
  setLang("en");
  return plugin as unknown as Inner;
}

const wait = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

function vorbereiten(p: Inner) {
  const cmd = p.commands.find((c) => c.id === "start-tuning")!;
  const open = vi.spyOn(p, "activatePanel").mockResolvedValue(undefined);
  const start = vi.spyOn(p.host, "start").mockReturnValue(true);
  return { cmd, open, start };
}

describe("Befehl „Start tuning“", () => {
  it("öffnet das Panel und startet den Lauf mit der Quelle, die jetzt gilt", async () => {
    const p = await laden();
    p.panelState.source = "text";
    p.panelState.freeText = "Hallo";
    const { cmd, open, start } = vorbereiten(p);
    expect(cmd.name).toBe("Start tuning");
    expect(cmd.checkCallback(true)).toBe(true);
    expect(start).not.toHaveBeenCalled();
    cmd.checkCallback(false);
    await wait();
    expect(open).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith("");
  });

  it("ohne Markierung öffnet er nur das Panel (dort steht der Grund)", async () => {
    const p = await laden();
    const { cmd, open, start } = vorbereiten(p);
    cmd.checkCallback(false);
    await wait();
    expect(open).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
  });

  it("während eines Laufs nicht verfügbar", async () => {
    const p = await laden();
    const { cmd } = vorbereiten(p);
    vi.spyOn(p.host, "busy").mockReturnValue(true);
    expect(cmd.checkCallback(true)).toBe(false);
  });
});
