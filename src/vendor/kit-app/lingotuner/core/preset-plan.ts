// vendored from obsidian-kit@0.136.0, src/apps/lingotuner/core/preset-plan.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Was Speichern und Löschen einer eigenen Voreinstellung täten, ohne es zu tun (Probelauf am CLI). Geschrieben wird danach über denselben Weg wie aus Panel und Einstellungen. */
import { BUILTIN_PRESETS, sameDials, userPresetId, type Dials } from "./dials";
import { upsertUserPreset, type UserPreset } from "./settings";

export interface PresetSavePlan {
  name: string;
  id: string;
  dials: Dials;
  /** Eine eigene Voreinstellung dieses Namens (ohne Groß/Klein) gibt es schon; sie wird ersetzt. */
  replaced: boolean;
  /** `false`: Name und Regler stehen schon genau so. */
  change: boolean;
}

export function planPresetSave(list: readonly UserPreset[], name: string, dials: Dials): PresetSavePlan {
  const clean = name.trim();
  const { list: next, replaced } = upsertUserPreset([...list], clean, dials);
  const change = next.length !== list.length || next.some((p, i) => p.name !== list[i]?.name || !sameDials(p.dials, list[i].dials));
  return { name: clean, id: userPresetId(clean), dials: { ...dials }, replaced, change };
}

export type PresetDeletePlan =
  | { kind: "delete"; name: string; id: string; dials: Dials; /** Einträge dieses Namens (`removeUserPreset` entfernt alle). */ entries: number }
  | { kind: "builtin"; id: string }
  | { kind: "ambiguous"; names: string[] }
  | { kind: "missing" };

const key = (s: string): string => s.trim().toLowerCase();

/** Die eigene Voreinstellung, die `wanted` meint: zuerst als Name (ohne Groß/Klein, wie `removeUserPreset`), sonst als Id. Zwei Namen können dieselbe Id ergeben. */
export function planPresetDelete(list: readonly UserPreset[], wanted: string): PresetDeletePlan {
  const byName = list.filter((p) => key(p.name) === key(wanted));
  const hits = byName.length > 0 ? byName : list.filter((p) => userPresetId(p.name) === wanted.trim());
  const names = [...new Map(hits.map((p) => [key(p.name), p.name])).values()];
  const first = hits[0];
  if (first === undefined) {
    return BUILTIN_PRESETS.some((p) => p.id === wanted.trim()) ? { kind: "builtin", id: wanted.trim() } : { kind: "missing" };
  }
  if (names.length > 1) return { kind: "ambiguous", names };
  return { kind: "delete", name: first.name, id: userPresetId(first.name), dials: { ...first.dials }, entries: hits.length };
}
