import { describe, it, expect, vi } from "vitest";
import { Setting } from "obsidian";
import type { App } from "obsidian";
import { LingoTunerSettingTab } from "../src/obsidian/settings-tab";
import { DEFAULT_SETTINGS } from "../src/core/settings";
import { makeFakeEl } from "./vendor/kit/obsidian-mock";
import "../src/i18n/strings";

/** Floor 1.15.1: der Host zeichnet aus `getSettingDefinitions()`, ruft `display()` nie und lässt die Hatch-Zeilen bei jedem Zeigen neu laufen.
 *  Neuzeichnen aus dem Tab ist `update()`. */

type Component = { iconName?: string; textValue?: string; clickCB?: () => void };
type Hatch = (s: Setting) => void;
type Def = { type?: string; items?: { name?: string; render?: Hatch }[] };
type FakeEl = { children?: FakeEl[]; __setting?: { components: Component[] } };

function components(root: unknown): Component[] {
  const out: Component[] = [];
  const walk = (node: FakeEl): void => {
    if (node.__setting) out.push(...node.__setting.components);
    for (const child of node.children ?? []) walk(child);
  };
  walk(root as FakeEl);
  return out;
}

function makeTab() {
  const plugin = {
    settings: { ...DEFAULT_SETTINGS, userPresets: [{ name: "Chef", dials: { directness: 1, context: 0, social: 2, semantics: 0 } }] },
    saveSettings: vi.fn(() => Promise.resolve()),
    llm: { resolve: vi.fn(() => Promise.resolve({ config: null })), hideSettings: vi.fn(), renderSettings: vi.fn() },
    app: {},
    manifest: { id: "lingotuner" },
  };
  const tab = new LingoTunerSettingTab({} as App, plugin as never);
  return { tab, plugin };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function presetHatch(tab: LingoTunerSettingTab): Hatch {
  const groups = (tab.getSettingDefinitions() as unknown as Def[]).filter((d) => d.type === "group");
  const render = groups[1]?.items?.at(-1)?.render;
  if (!render) throw new Error("keine Preset-Zeile");
  return render;
}

describe("Einstellungs-Tab ohne display()", () => {
  it("bringt weder display() noch einen eigenen Öffnen-Haken mit", () => {
    const proto = LingoTunerSettingTab.prototype;
    expect(Object.prototype.hasOwnProperty.call(proto, "display")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(proto, "dispose")).toBe(false);
  });

  it("zeichnet nach „Preset löschen“ über update() neu, nachdem gespeichert ist", async () => {
    const { tab, plugin } = makeTab();
    const update = vi.spyOn(tab, "update");
    const setting = new Setting(makeFakeEl() as never);
    presetHatch(tab)(setting);
    components((setting as unknown as { settingEl: unknown }).settingEl).find((c) => c.iconName === "trash-2")?.clickCB?.();
    await flush();
    expect(plugin.settings.userPresets).toHaveLength(0);
    expect(plugin.saveSettings).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("jedes Zeichnen liest die Preset-Liste neu", () => {
    const { tab, plugin } = makeTab();
    const draw = (): number => {
      const setting = new Setting(makeFakeEl() as never);
      presetHatch(tab)(setting);
      return components((setting as unknown as { settingEl: unknown }).settingEl).filter((c) => c.iconName === "trash-2").length;
    };
    expect(draw()).toBe(1);
    plugin.settings.userPresets = [...plugin.settings.userPresets, { name: "Zwei", dials: plugin.settings.userPresets[0]!.dials }];
    expect(draw()).toBe(2);
  });
});
