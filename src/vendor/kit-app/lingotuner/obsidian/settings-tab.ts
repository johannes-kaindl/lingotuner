// vendored from obsidian-kit@0.136.0, src/apps/lingotuner/obsidian/settings-tab.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { errorMessage } from "../../../kit/error-message";
import { App, Notice, Plugin, PluginSettingTab, Setting, type SettingDefinitionItem } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { namedListSettingDefinition } from "../../../kit-obsidian/named-list-settings";
import { installSettingsOverviewRefresh, settingsOverviewDefinitions, type SettingsArea } from "../../../kit-obsidian/settings-overview";
import { refreshSettingsTab } from "../../../kit-obsidian/settings_walker";
import { statusBarSettingDefinition } from "../../../kit-obsidian/status-bar-item";
import { systemPromptSettingDefinition } from "../../../kit-obsidian/system-prompt-setting";
import { SHIPPED_SYSTEM } from "../core/prompt-text";
import { settingBodyHost } from "../../../kit-obsidian/setting-body-host";
import { writeShippedTexts } from "../core/examples/overrides";
import { vaultOverrideWriter } from "./overrides-io";
import type { LingoTunerSettings, UserPreset } from "../core/settings";
import { DIMENSIONS, levelKey, normalizeDials, userPresetId, type Dials, type Level } from "../core/dials";
import type { LlmConnection } from "../../../kit-obsidian/llm-connection";
import type { LingoPanelHost } from "./view";

/** Zeilen ohne Namen (Erklaerzeile, Hatch-Host) und Hatch-Zeilen mit Steuerung: der Host zeichnet sie, der strenge Typ verlangt mehr Felder. */
const raw = (def: object): SettingDefinitionItem => def as unknown as SettingDefinitionItem;

/** GitHub-Repo-Name der Hilfe-Zeile. */
export const LINGOTUNER_REPO = "lingotuner";

/** Das, was der Tab vom Besitzer des Zustands braucht. */
export interface LingoTunerSettingsHost {
  settings: LingoTunerSettings;
  saveSettings(): Promise<void>;
  /** Die ganze Liste der eigenen Voreinstellungen ersetzen (Einstellungen: Bearbeiten, Ordnen, Löschen); speichert und zieht das Panel nach. */
  setUserPresets(list: UserPreset[]): Promise<void>;
  host: LingoPanelHost;
  llm: LlmConnection;
}

export class LingoTunerSettingTab extends PluginSettingTab {
  constructor(app: App, plugin: Plugin, private readonly owner: LingoTunerSettingsHost) {
    super(app, plugin);
    installSettingsOverviewRefresh(this, () => this.areas());
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    // UI-STANDARD §8: die Hilfe-Zeile steht zuerst, die Seite kommt aus der Kit-Übersicht (Einstellungs-Angleichung Runde 2).
    return settingsOverviewDefinitions({ help: { repo: LINGOTUNER_REPO }, areas: this.areas(), lang: getLang() });
  }

  /** Dieselbe Funktion speist `getSettingDefinitions()` und die Auffrischung nach `setControlValue`. */
  private areas(): SettingsArea[] {
    return [
      {
        kind: "fach",
        name: t("set.groupStyle"),
        desc: t("set.areaStyleDesc"),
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
        ],
      },
      {
        kind: "fach",
        name: t("set.presets"),
        desc: t("set.areaPresetsDesc"),
        items: [raw({ desc: t("set.presetsDesc") }), this.presetList()],
      },
      {
        kind: "storage",
        items: [
          raw({ name: t("set.overrideFolder"), desc: t("set.overrideFolderDesc"), control: { type: "folder", key: "overrideFolder" } }),
          raw({ name: t("set.overrideWrite"), desc: t("set.overrideWriteDesc"), render: (s: Setting) => { this.renderOverrideWrite(s); } }),
          raw({ name: t("set.logbook"), desc: t("set.logbookDesc"), control: { type: "toggle", key: "logbookEnabled" } }),
          raw({ name: t("set.logbookFolder"), desc: t("set.logbookFolderDesc"), control: { type: "folder", key: "logbookFolder" } }),
          raw({ name: t("set.newNoteFolder"), desc: t("set.newNoteFolderDesc"), control: { type: "folder", key: "newNoteFolder" } }),
        ],
      },
      {
        kind: "appearance",
        items: [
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
      {
        // Eigener Host, weil die Verbindung ihren Container bei jedem Neuzeichnen leert (Quelle, Liste, Anfrage in einem Zug).
        kind: "connection",
        items: [raw({ render: (s: Setting) => { this.renderConnection(s); } })],
      },
    ];
  }

  /** Eigene Voreinstellungen (K6): eine Zeile je Eintrag, Bearbeiten im Fenster (Name und die vier Regler), Ordnen und Löschen. Neue entstehen im Panel (Speichern-Knopf), nicht hier. */
  private presetList(): SettingDefinitionItem {
    return namedListSettingDefinition<UserPreset>({
      app: this.app,
      items: () => this.owner.settings.userPresets,
      onChange: (list) => this.owner.setUserPresets(list.map((p) => ({ name: p.name.trim(), dials: normalizeDials(p.dials) }))),
      update: () => refreshSettingsTab(this),
      name: (p) => p.name,
      summary: (p) => DIMENSIONS.map((d) => p.dials[d]).join(" · "),
      // Der Name ist die Kennung (`userPresetId`).
      idOf: (p) => userPresetId(p.name),
      fields: [
        {
          type: "text", key: "name", label: t("set.presetName"), required: true,
          // Die Kennung ist `userPresetId(name)` (öffentlich: `tune(text, id)`, CLI): „Foo Bar“ und „foo-bar“ ergäben dieselbe, also gilt der Vergleich auf der Kennung.
          validate: (value, _draft, others) => (others.some((o) => userPresetId(o.name) === userPresetId(value)) ? t("set.presetNameTaken") : null),
        },
        { type: "render", wide: true, render: (setting, ctx) => { this.renderDials(setting, ctx.draft().dials, (dials) => { ctx.set({ dials }); }); } },
      ],
      lang: getLang(),
      texts: { empty: t("set.presetsNone") },
    });
  }

  /** Vier Regler im Fenster der Voreinstellung: Name und Pole der Dimension, die Stufe als Text darunter. */
  private renderDials(setting: Setting, start: Dials, onDials: (dials: Dials) => void): void {
    const host = settingBodyHost(setting);
    let dials: Dials = { ...start };
    for (const d of DIMENSIONS) {
      const poles = `${t(`dial.${d}.left`)} ↔ ${t(`dial.${d}.right`)}`;
      const row = new Setting(host).setName(t(`dial.${d}`));
      const describe = (): void => { row.setDesc(`${poles} · ${t(levelKey(d, dials[d]))}`); };
      describe();
      row.addSlider((sl) => sl.setLimits(-2, 2, 1).setValue(dials[d]).onChange((v) => {
        dials = { ...dials, [d]: v as Level };
        describe();
        onDials(dials);
      }));
    }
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

  // „Letzte Anfrage“ steht beim Oeffnen aktuell: der Host laesst die Hatch-Zeilen bei jedem Zeigen neu laufen.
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
