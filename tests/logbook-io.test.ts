import { describe, expect, it } from "vitest";
import { appendLogEntry } from "../src/obsidian/logbook-io";
import { NEUTRAL } from "../src/core/dials";

// Welle 39: der erste Eintrag des Tages legt die Logbuch-Datei an; zwei gleichzeitige Läufe dürfen sich nicht still überschreiben
// (Obsidians `vault.create` wirft dann nicht). Das Anlegen reserviert den Pfad (Kit `path-reservation`), der zweite wartet und hängt an.
function fakeApp() {
  const files = new Map<string, { path: string; text: string }>();
  const calls: string[] = [];
  const app = {
    vault: {
      adapter: { exists: async () => true, mkdir: async () => {} },
      getFileByPath: (p: string) => files.get(p) ?? null,
      create: async (p: string, text: string) => {
        calls.push("create");
        await new Promise((r) => setTimeout(r, 5));
        const f = { path: p, text };
        files.set(p, f);
        return f;
      },
      append: async (f: { text: string }, text: string) => { calls.push("append"); f.text += text; },
    },
  };
  return { app, calls, files };
}

describe("appendLogEntry", () => {
  it("zwei gleichzeitige erste Einträge: ein create, danach append (beide Einträge bleiben)", async () => {
    const { app, calls } = fakeApp();
    const entry = (output: string) => ({ at: new Date(2026, 11, 1, 12), model: "m", dials: NEUTRAL, note: "", input: "i", output });
    await Promise.all([appendLogEntry(app as never, "Log", entry("eins")), appendLogEntry(app as never, "Log", entry("zwei"))]);
    expect(calls).toEqual(["create", "append"]);
  });
});
