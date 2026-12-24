import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Ein mitgebautes CodeMirror neben dem von Obsidian lässt jeden Editor leer ("Unrecognized extension value in extension set", 2026-12-24).
describe("esbuild: CodeMirror kommt von Obsidian", () => {
  const config = readFileSync("esbuild.config.mjs", "utf8");
  it.each(["@codemirror/state", "@codemirror/view", "@codemirror/language", "@lezer/common"])("%s ist external", (name) => {
    const external = /external:\s*\[([^\]]*)\]/.exec(config)?.[1] ?? "";
    const eintraege = [...external.matchAll(/"([^"]+)"/g)].map((m) => m[1] ?? "");
    expect(eintraege.some((e) => e === name || (e.endsWith("*") && name.startsWith(e.slice(0, -1))))).toBe(true);
  });
});
