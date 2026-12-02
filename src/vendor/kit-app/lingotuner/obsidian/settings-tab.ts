// vendored from obsidian-kit@0.117.0, src/apps/lingotuner/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { errorMessage } from "../../../kit/error-message";
import { App, Notice, Plugin, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { t } from "../../../kit/i18n";
import { helpSettingDefinitionFor } from "../../../kit-obsidian/help-setting";
import { statusBarSettingDefinition } from "../../../kit-obsidian/status-bar-item";
import { systemPromptSettingDefinition } from "../../../kit-obsidian/system-prompt-setting";
import { SHIPPED_SYSTEM } from "../core/prompt-text";
import { settingBodyHost } from "../../../kit-obsidian/setting-body-host";
import { writeShippedTexts } from "../core/examples/overrides";
import { vaultOverrideWriter } from "./overrides-io";
import { removeUserPreset, type LingoTunerSettings } from "../core/settings";
import type { LlmConnection } from "../../../kit-obsidian/llm-connection";
import type { LingoPanelHost } from "./view";
import { getLang } from "../../../kit/i18n";

type ControlDef = { type: "text" | "toggle" | "number" | "folder"; key: string; placeholder?: string; min?: number };
type ItemDef = { name?: string; desc?: string | DocumentFragment; control?: ControlDef; render?: (setting: Setting, ...rest: never[]) => void | (() => void) };
type GroupDef = { type?: string; heading?: string; items?: ItemDef[] };

/** GitHub-Repo-Name der Hilfe-Zeile. */
export const LINGOTUNER_REPO = "lingotuner";

/** Das, was der Tab vom Besitzer des Zustands braucht. */
export interface LingoTunerSettingsHost {
  settings: LingoTunerSettings;
  saveSettings(): Promise<void>;
  host: LingoPanelHost;
  llm: LlmConnection;
}

export class LingoTunerSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin, private readonly owner: LingoTunerSettingsHost) {
    super(app, plugin);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const defs: GroupDef[] = [
      {
        type: "group",
        heading: t("set.groupConnection"),
        items: [
          // Eigener Host, weil die Verbindung ihren Container bei jedem Neuzeichnen leert (Quelle, Liste, Anfrage in einem Zug).
          { render: (s) => { this.renderConnection(s); } },
        ],
      },
      {
        type: "group",
        heading: t("set.groupStyle"),
        items: [
          // Kit-Baustein Systemprompt-Einstellung (UI-STANDARD § 8): gespeichert wird normalisiert, `""` heisst ausgeliefert; Vorrang vor system.md (`withSystemSetting`).
          systemPromptSettingDefinition({
            value: this.owner.settings.systemPrompt,
            shipped: SHIPPED_SYSTEM[getLang()],
            onChange: async (v) => {
              this.owner.settings.systemPrompt = v;
              await this.owner.saveSettings();
            },
            rows: 10,
            strings: { lang: getLang(), desc: t("set.systemPromptDesc") },
          }),
          { name: t("set.overrideFolder"), desc: t("set.overrideFolderDesc"), control: { type: "folder", key: "overrideFolder" } },
          { name: t("set.overrideWrite"), desc: t("set.overrideWriteDesc"), render: (s) => { this.renderOverrideWrite(s); } },
          { name: t("set.presets"), desc: t("set.presetsDesc"), render: (s) => { this.renderPresets(s); } },
        ],
      },
      {
        type: "group",
        heading: t("set.groupOutput"),
        items: [
          { name: t("set.logbook"), desc: t("set.logbookDesc"), control: { type: "toggle", key: "logbookEnabled" } },
          { name: t("set.logbookFolder"), desc: t("set.logbookFolderDesc"), control: { type: "folder", key: "logbookFolder" } },
          { name: t("set.newNoteFolder"), desc: t("set.newNoteFolderDesc"), control: { type: "folder", key: "newNoteFolder" } },
          // Kit-Baustein Statusleisten-Eintrag (UI-STANDARD § 8): Schalter fuer den Eintrag des Halters, solange ein Lauf ohne offenes Panel laeuft oder wartet.
          statusBarSettingDefinition({
            value: this.owner.settings.showStatusBar,
            onChange: async (v) => {
              this.owner.settings.showStatusBar = v;
              this.owner.host.setStatusBarVisible(v);
              await this.owner.saveSettings();
            },
            strings: { lang: getLang() },
          }),
        ],
      },
    ];
    // UI-STANDARD §8: die Hilfe-Zeile steht vor jeder Gruppe.
    const help = helpSettingDefinitionFor({ repo: LINGOTUNER_REPO, lang: getLang() });
    return [help, ...(defs as unknown as SettingDefinitionItem[])];
  }

  private renderConnection(setting: Setting): void {
    const host = settingBodyHost(setting);
    // Zwei Geschwister: die Verbindung leert ihren Container bei jedem Neuzeichnen, der Hinweis darf das nicht verlieren.
    const connectionEl = host.createDiv({ cls: "lt-connection" });
    const hintEl = host.createDiv({ cls: "lt-connection-hint" });
    this.owner.llm.renderSettings(connectionEl, { lang: getLang() });
    // Der Kurzbefehl-Hinweis haengt an der aufgeloesten Quelle (asynchron, die Verbindung merkt sie sich).
    void this.owner.llm.resolve().then((src) => {
      if (src.transport === "shortcuts" && hintEl.isConnected) new Setting(hintEl).setDesc(t("src.appleHint"));
    }).catch(() => undefined);
  }

  private renderOverrideWrite(setting: Setting): void {
    setting.addButton((b) => b.setButtonText(t("set.overrideWrite")).onClick(() => {
      const folder = this.owner.settings.overrideFolder.trim() || "LingoTuner";
      b.buttonEl.disabled = true;
      void writeShippedTexts(vaultOverrideWriter(this.app), folder, getLang())
        .then((n) => {
          new Notice(t("set.overrideWritten", String(n), folder));
          if (this.owner.settings.overrideFolder.trim() === "") {
            this.owner.settings.overrideFolder = folder;
            void this.owner.saveSettings().then(() => this.update());
          }
        })
        .catch((e: unknown) => {
          new Notice(t("set.overrideWriteFailed", errorMessage(e)));
        })
        .finally(() => { b.buttonEl.disabled = false; });
    }));
  }

  private renderPresets(setting: Setting): void {
    const host = settingBodyHost(setting);
    const list = this.owner.settings.userPresets;
    if (list.length === 0) {
      new Setting(host).setDesc(t("set.presetsNone"));
      return;
    }
    for (const p of list) {
      const row = new Setting(host).setName(p.name)
        .setDesc(`${p.dials.directness} · ${p.dials.context} · ${p.dials.social} · ${p.dials.semantics}`);
      row.addExtraButton((b) => b.setIcon("trash-2").setTooltip(t("preset.delete")).onClick(() => {
        this.owner.settings.userPresets = removeUserPreset(this.owner.settings.userPresets, p.name);
        void this.owner.saveSettings().then(() => this.update());
      }));
    }
  }

  // „Letzte Anfrage“ und die Preset-Liste stehen beim Oeffnen aktuell: der Host laesst die Hatch-Zeilen bei jedem Zeigen neu laufen.
  hide(): void { this.owner.llm.hideSettings(); }

  getControlValue(key: string): string | number | boolean | undefined {
    const s = this.owner.settings;
    switch (key) {
      case "overrideFolder": return s.overrideFolder;
      case "logbookEnabled": return s.logbookEnabled;
      case "logbookFolder": return s.logbookFolder;
      case "newNoteFolder": return s.newNoteFolder;
      default: return undefined;
    }
  }

  setControlValue(key: string, value: unknown): void {
    const s = this.owner.settings;
    switch (key) {
      case "overrideFolder": s.overrideFolder = String(value).trim(); break;
      case "logbookEnabled": s.logbookEnabled = Boolean(value); break;
      case "logbookFolder": s.logbookFolder = String(value).trim(); break;
      case "newNoteFolder": s.newNoteFolder = String(value).trim(); break;
      default: return;
    }
    void this.owner.saveSettings();
  }
}
