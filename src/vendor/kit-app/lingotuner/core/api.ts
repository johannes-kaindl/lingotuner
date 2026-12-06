// vendored from obsidian-kit@0.136.0, src/apps/lingotuner/core/api.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// Anbieter-Muster: vault-rag/src/plugin_api.ts (apiVersion, ok-diskriminierte Union, duenner Adapter ueber Deps)
import { isNoop, normalizeDials, type Dials, type Preset } from "./dials";
import type { TuneResult } from "./llm/client";
import type { TuneError } from "./llm/errors";

export const LINGOTUNER_API_VERSION = 1;

export type TuneApiResult =
  | { ok: true; text: string; truncated: boolean }
  | { ok: false; reason: "unknown-preset" | "noop" }
  | { ok: false; reason: "failed"; error: TuneError };

export interface LingoTunerApi {
  readonly apiVersion: number;
  presets(): { id: string; dials: Dials }[];
  tune(text: string, style: Dials | string, opts?: { note?: string; signal?: AbortSignal }): Promise<TuneApiResult>;
}

export interface ApiDeps {
  presets(): Preset[];
  run(text: string, dials: Dials, note: string, signal?: AbortSignal): Promise<TuneResult>;
}

/** Die Voreinstellung, die eine Angabe meint: ihre Id oder (eigene) ihr Name, wörtlich. Dieselbe Regel für die API und das CLI. */
export function findPreset(presets: readonly Preset[], style: string): Preset | undefined {
  return presets.find((x) => x.id === style || x.label === style);
}

export function createLingoTunerApi(deps: ApiDeps): LingoTunerApi {
  return {
    apiVersion: LINGOTUNER_API_VERSION,
    presets() { return deps.presets().map((p) => ({ id: p.id, dials: { ...p.dials } })); },
    async tune(text, style, opts) {
      let dials: Dials;
      if (typeof style === "string") {
        const p = findPreset(deps.presets(), style);
        if (p === undefined) return { ok: false, reason: "unknown-preset" };
        dials = p.dials;
      } else {
        dials = normalizeDials(style);
      }
      const note = opts?.note ?? "";
      if (isNoop(dials, note)) return { ok: false, reason: "noop" };
      const r = await deps.run(text, dials, note, opts?.signal);
      if (r.ok) return { ok: true, text: r.text, truncated: r.truncated };
      return { ok: false, reason: "failed", error: r.error };
    },
  };
}
