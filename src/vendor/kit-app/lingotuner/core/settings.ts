// vendored from obsidian-kit@0.178.0, src/apps/lingotuner/core/settings.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { mergeSettings } from "../../../kit/settings";
import type { EndpointConfig } from "../../../kit/endpoint_config";
import { loadLlmSettings } from "../../../kit/llm-settings";
import type { EndpointChoice } from "../../../kit/endpoint-source";
import {
  DEFAULT_REQUEST_SETTINGS, foldLegacyThinking,
  type LegacyRequestMigration, type RequestSettings,
} from "../../../kit/sampling-profiles";
import { MODE } from "./llm/client";
import { BUILTIN_PRESETS, NEUTRAL, normalizeDials, userPresetId, type Dials, type Preset } from "./dials";

export interface UserPreset { name: string; dials: Dials }

export interface LingoTunerSettings {
  endpoints: EndpointConfig[];
  overrideFolder: string;
  /** Eigener Systemteil (Kit `system-prompt-setting`); `""` heisst: `system.md` aus dem Override-Ordner, sonst der ausgelieferte Text. */
  systemPrompt: string;
  userPresets: UserPreset[];
  lastDials: Dials;
  logbookEnabled: boolean;
  logbookFolder: string;
  newNoteFolder: string;
  /** Wahl gegenüber dem LLM Endpoint Manager (optionales Nachbar-Plugin); leer = automatisch. */
  choice: EndpointChoice;
  /** Sampling-/Denk-Ueberschreibungen und Denkstufe je Modus (hier nur "transform"). */
  request: RequestSettings;
  /** Eintrag in der Statusleiste, solange ein Lauf ohne offenes Panel laeuft oder sein Ergebnis wartet (Kit `status-bar-item`, Standard an). */
  showStatusBar: boolean;
  /** Wie ein Vorschlag geprüft wird, bevor er etwas überschreibt (Kit `change-review`). */
  changeReview: "before-write" | "in-note";
  /** Auftrags-Verlauf (Kit `prompt-history`): Ordner im Vault (leer = Vorgabe) und Anzahl; 0 = aus, dann wird nichts geschrieben und nichts gelöscht. */
  historyFolder: string;
  historyKeep: number;
}

export const DEFAULT_SETTINGS: LingoTunerSettings = {
  endpoints: [{ url: "http://127.0.0.1:1234" }],
  overrideFolder: "",
  systemPrompt: "",
  userPresets: [],
  lastDials: { ...NEUTRAL },
  logbookEnabled: false,
  logbookFolder: "LingoTuner",
  newNoteFolder: "",
  choice: {},
  request: DEFAULT_REQUEST_SETTINGS,
  showStatusBar: true,
  changeReview: "before-write",
  historyFolder: "",
  historyKeep: 50,
};

function presetName(raw: unknown): string {
  return typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : "";
}

function sanitizePresets(raw: unknown): UserPreset[] {
  if (!Array.isArray(raw)) return [];
  const out: UserPreset[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object") continue;
    const name = presetName((item as { name?: unknown }).name).trim();
    if (name === "") continue;
    out.push({ name, dials: normalizeDials((item as { dials?: unknown }).dials) });
  }
  return out;
}

/** Endpunkt-Zeilen, Wahl und Anfrage-Block liest der Kit-Baustein `llm-settings`; was er verwirft, steht in `dropped` und wird in `main.ts` gemeldet.
 *  `suppressThinking` ist Legacy (wandert nach `request.thinking.transform`), `timeoutSec` entfällt seit dem Verbindungs-Tausch (die Fristen der Verbindung
 *  sind statisch), das globale Modell `model` geht einmal in die Zeilen ohne Modell (Welle 17). Alle drei Altschlüssel fallen aus dem Ergebnis, sonst
 *  persistierte `saveData()` sie weiter und die Modell-Migration füllte eine absichtlich geleerte Zeile beim nächsten Start wieder.
 *  Nicht `validateSettings` (code-kit): dessen geschlossene Welt kennt weder die Altschlüssel noch die Meldung der verworfenen Endpunkt-Werte (`dropped`). */
export function loadSettingsChecked(raw: unknown): { settings: LingoTunerSettings; dropped: string[] } {
  const merged = mergeSettings(DEFAULT_SETTINGS, raw) as LingoTunerSettings & { suppressThinking?: unknown; timeoutSec?: unknown; model?: unknown };
  const { suppressThinking: _legacySuppress, timeoutSec: _legacyTimeout, model: _legacyModel, ...clean } = merged;
  const { llm, dropped } = loadLlmSettings(raw, { legacyModel: "model" }, { requestMigrations: LEGACY_REQUEST_MIGRATIONS });
  return {
    settings: {
      ...clean,
      ...llm,
      lastDials: normalizeDials(merged.lastDials),
      userPresets: sanitizePresets(merged.userPresets),
      showStatusBar: merged.showStatusBar !== false,
      changeReview: merged.changeReview === "in-note" ? "in-note" : "before-write",
      // Alles außer einer ganzen Zahl von 0 bis 500 ist 0: ein kaputter Wert löscht nie einen Eintrag.
      historyFolder: typeof merged.historyFolder === "string" ? merged.historyFolder : "",
      historyKeep: Number.isInteger(merged.historyKeep) && merged.historyKeep >= 0 && merged.historyKeep <= 500 ? merged.historyKeep : 0,
    },
    dropped,
  };
}

export function loadSettings(raw: unknown): LingoTunerSettings {
  return loadSettingsChecked(raw).settings;
}

/** Das alte `suppressThinking` (vor den Profilen) wandert einmalig nach `request.thinking[MODE]`; die Regel
 *  steht im Kit (`foldLegacyThinking`), hier nur Feldname und Modus. Das Altfeld loescht `loadSettingsChecked`. */
export const LEGACY_REQUEST_MIGRATIONS: readonly LegacyRequestMigration[] = [(raw, request) => foldLegacyThinking(request, MODE, raw.suppressThinking)];

export function allPresets(s: Pick<LingoTunerSettings, "userPresets">): Preset[] {
  return [
    ...BUILTIN_PRESETS,
    ...s.userPresets.map((p) => ({ id: userPresetId(p.name), label: p.name, dials: p.dials })),
  ];
}

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export function upsertUserPreset(list: UserPreset[], name: string, dials: Dials): { list: UserPreset[]; replaced: boolean } {
  const clean = name.trim();
  const idx = list.findIndex((p) => same(p.name, clean));
  const entry = { name: clean, dials: { ...dials } };
  if (idx === -1) return { list: [...list, entry], replaced: false };
  const next = [...list];
  next[idx] = entry;
  return { list: next, replaced: true };
}

export function removeUserPreset(list: UserPreset[], name: string): UserPreset[] {
  return list.filter((p) => !same(p.name, name));
}
