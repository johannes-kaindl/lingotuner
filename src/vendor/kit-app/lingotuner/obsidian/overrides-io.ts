// vendored from obsidian-kit@0.168.0, src/apps/lingotuner/obsidian/overrides-io.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { normalizePath, type App } from "obsidian";
import type { OverrideReader, OverrideWriter } from "../core/examples/overrides";
import { ensureDir } from "../../../kit/ensure-dir";
import { createExclusive } from "../../../kit-obsidian/path-reservation";

export function vaultOverrideReader(app: App): OverrideReader {
  return {
    async read(path) {
      const file = app.vault.getFileByPath(normalizePath(path));
      if (file === null) return null;
      try { return await app.vault.cachedRead(file); } catch { return null; }
    },
  };
}

export function vaultOverrideWriter(app: App): OverrideWriter {
  return {
    // `getAbstractFileByPath`: Belegungsprobe, auch ein Ordner belegt den Namen (`getFileByPath` sähe ihn nicht).
    exists: (path) => Promise.resolve(app.vault.getAbstractFileByPath(normalizePath(path)) !== null),
    // Nie überschreiben (Kit `createExclusive`). Belegt heißt Fehler, wie ein vorhandenes `exists`.
    async write(path, content) {
      if ((await createExclusive(app, path, content)) === null) throw new Error(`${normalizePath(path)} already exists`);
    },
    // Ordner samt Eltern, ein paralleler Gewinner ist kein Fehler (code-kit `ensureDir`, wie Kit `createNote`; vorher `createFolder`: nicht rekursiv, warf beim Rennen).
    async ensureFolder(path) { await ensureDir(app.vault.adapter, normalizePath(path)); },
  };
}
