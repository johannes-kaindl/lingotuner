// vendored from obsidian-kit@0.116.0, src/apps/lingotuner/obsidian/logbook-io.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { normalizePath, type App } from "obsidian";
import { ensureDir } from "../../../kit/ensure-dir";
import { pathReserved, reservePath } from "../../../kit-obsidian/path-reservation";
import { LOGBOOK_FRONTMATTER, logbookPath, renderLogEntry, type LogEntry } from "../core/logbook";

export async function appendLogEntry(app: App, folder: string, entry: LogEntry): Promise<void> {
  const dir = normalizePath(folder.trim());
  await ensureDir(app.vault.adapter, dir);   // samt Eltern, Rennen ist kein Fehler (code-kit; "" und "/" tun nichts)
  const path = normalizePath(logbookPath(folder, entry.at));
  const text = renderLogEntry(entry);
  // Anhängen oder anlegen; das Anlegen reserviert den Pfad (Kit `path-reservation`): zwei Läufe, die gleichzeitig den ersten Eintrag des Tages schreiben,
  // legen die Datei einmal an, der zweite wartet und hängt an (sonst überschriebe sein `vault.create` den ersten Eintrag still).
  for (;;) {
    const existing = app.vault.getFileByPath(path);
    if (existing !== null) { await app.vault.append(existing, text); return; }
    const release = reservePath(app, path);
    if (release === null) { await pathReserved(app, path); continue; }
    try { await app.vault.create(path, LOGBOOK_FRONTMATTER + text); return; } finally { release(); }
  }
}
