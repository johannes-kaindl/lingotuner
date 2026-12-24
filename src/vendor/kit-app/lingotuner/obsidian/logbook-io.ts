// vendored from obsidian-kit@0.164.6, src/apps/lingotuner/obsidian/logbook-io.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { normalizePath, type App } from "obsidian";
import { appendOrCreateNote } from "../../../kit-obsidian/append-or-create-note";
import { LOGBOOK_FRONTMATTER, logbookPath, renderLogEntry, type LogEntry } from "../core/logbook";

/** Hängt den Eintrag an die Tagesdatei an oder legt sie an (Kit `appendOrCreateNote`, gegen gleichzeitiges Anlegen reserviert). Wirft, wenn nichts geschrieben wurde. */
export async function appendLogEntry(app: App, folder: string, entry: LogEntry): Promise<void> {
  const written = await appendOrCreateNote(app, { path: normalizePath(logbookPath(folder, entry.at)), header: LOGBOOK_FRONTMATTER, text: renderLogEntry(entry) });
  if (!written.ok) throw new Error(written.message);
}
