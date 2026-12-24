// vendored from obsidian-kit@0.164.6, src/apps/lingotuner/obsidian/history.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Der Auftrags-Verlauf von LingoTuner (Kit `prompt-history`): jeder gelungene Lauf des Panels liegt als `.json` im Vault, ein Knopf im Fenster holt Anmerkung oder Ergebnis zurück. Aufbewahrung 0 (Vorgabe) heißt aus.
// Zusatzdaten je Eintrag: Regler, Eingabetext und Quellname. Die Eingabe ist der Ausgangsstand, gegen den „Notiz“/„Markierung ersetzen“ prüft (`rootInput`): ein zurückgeholtes Ergebnis überschreibt nur den Text, aus dem es entstand.
import type { App } from "obsidian";
import { createPromptHistory, type PromptHistory, type PromptHistoryEntry } from "../../../kit-obsidian/prompt-history";
import { getLang } from "../../../kit/i18n";
import { normalizeDials } from "../core/dials";
import type { Round } from "../core/session";

export const DEFAULT_HISTORY_FOLDER = "LingoTuner/History";

/** `null`, wenn dem Eintrag die Zusatzdaten fehlen oder sie nicht stimmen (die Datei liegt im Vault und kann von Hand geändert sein). */
export function historyRound(entry: PromptHistoryEntry, now: number = Date.now()): Round | null {
  const data = entry.data;
  if (entry.text === "" || typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const { dials, input, sourceName, truncated } = data;
  if (typeof input !== "string") return null;
  // Der Quellname wird Teil des Namens einer neuen Notiz: kein Pfad.
  const name = typeof sourceName === "string" && !/[/\\]/.test(sourceName) ? sourceName : null;
  return {
    dials: normalizeDials(dials), note: entry.instruction, input, output: entry.text, model: entry.model ?? "", at: now,
    basedOn: null, sourceName: name, truncated: truncated === true,
  };
}

export function createLingoHistory(o: { app: App; pluginId: string; folder: () => string; keep: () => number }): PromptHistory<Round> {
  return createPromptHistory<Round>({
    app: o.app,
    pluginId: o.pluginId,
    lang: getLang() === "de" ? "de" : "en",
    folder: o.folder,
    defaultFolder: DEFAULT_HISTORY_FOLDER,
    keep: o.keep,
    roundText: (r) => r.output,
    roundData: (r) => ({ dials: { ...r.dials }, input: r.origin ?? r.input, sourceName: r.sourceName, truncated: r.truncated }),
    toRound: (entry) => historyRound(entry),
  });
}
