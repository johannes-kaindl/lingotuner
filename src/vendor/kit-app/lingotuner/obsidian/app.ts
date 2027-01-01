// vendored from obsidian-kit@0.178.0, src/apps/lingotuner/obsidian/app.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// LingoTuner — der Ablauf (Welle 41, gehoben aus lingotuner@0.18.0 `src/main.ts`): Einstellungen, Verbindung, Panel, Befehle, Einstellungs-Tab und der EINE Ausführungspfad (`tune`) für Panel und Anbieter-API.
// Unterschiede zum Träger, mit Grund: die Mitschrift der Auswahl ist der Kit-Baustein `watchSelection`; die Hilfe-Zeile trägt die Kit-Texte; der Name der Quellnotiz kommt aus code-kit `splitFileName`.
import { splitFileName } from "../../../kit/rel-path";
import { errorMessage } from "../../../kit/error-message";
import { Notice, type Plugin, type WorkspaceLeaf } from "obsidian";
import { getLang, t } from "../../../kit/i18n";
import { openNote } from "../../../kit-obsidian/open-note";
import { openPluginSettings } from "../../../kit-obsidian/plugin-settings";
import { addOpenSidebarCommand, openSidebarView } from "../../../kit-obsidian/sidebar-view";
import { watchSelection } from "../../../kit-obsidian/watch-selection";
import { localFileStamp } from "../../../kit/local-stamp";
import { onEndpointManagerChanged } from "../../../kit-obsidian/endpoint-source";
import { createLlmConnection, type LlmConnection } from "../../../kit-obsidian/llm-connection";
import type { EndpointSourceResult } from "../../../kit/endpoint-source";
import { managerErrorText, resolveLlmConnectionStrings, transportMissingText } from "../../../kit-obsidian/llm-connection-strings";
import { onLevelFor, thinkingFor, withThinkingLevel } from "../../../kit/sampling-profiles";
import { DEFAULT_SETTINGS, allPresets, loadSettingsChecked, removeUserPreset, upsertUserPreset, type LingoTunerSettings, type UserPreset } from "../core/settings";
import { type Dials } from "../core/dials";
import { buildMessages, withSystemSetting, type ChatMessage } from "../core/prompt";
import { loadOverrides } from "../core/examples/overrides";
import { readiness as readinessOf, readinessKey, type SourceKind } from "../core/source";
import { splitFrontmatter } from "../../../kit/frontmatter";
import { freshSession, type TuneSession } from "../core/session";
import { targetFor } from "../core/target";
import { createTuneRun, type TuneRunDeps } from "../core/panel-run";
import { sameTarget, type Target } from "../../../kit/panel-session";
import { readNoteText } from "../../../kit/note-edit";
import { machineReadText } from "../../../kit/machine-read";
import { obsidianWritePorts } from "../../../kit-obsidian/write-ports";
import { createPromptPanelHost } from "../../../kit-obsidian/prompt-panel-host";
import { statusBarEnabled } from "../../../kit-obsidian/status-bar-item";
import { toTuneResult, MODE, type TuneResult } from "../core/llm/client";
import { classifyNetworkFailure, classifyShortcutFailure } from "../core/llm/errors";
import { createLingoTunerApi, type LingoTunerApi } from "../core/api";
import { registerLingotunerCli } from "./cli";
import type { CliRegistration } from "../../../kit-obsidian/cli-actions";
import { createShortcutsBridge, type ShortcutsBridge } from "../../../kit-obsidian/shortcuts-bridge";
import { createShortcutsChatTransport } from "../../../kit-obsidian/chat-transport";
import { redactExchange } from "../../../kit-obsidian/chat-client";
import { logToLab } from "../../../kit-obsidian/lab-client";
import { SelectionTracker } from "./editor-io";
import { mainMarkdownView } from "../../../kit-obsidian/main-markdown-view";
import { acceptStrings, tuneWays } from "./accept";
import { createLingoHistory } from "./history";
import { vaultOverrideReader } from "./overrides-io";
import { appendLogEntry } from "./logbook-io";
import { LingoTunerSettingTab } from "./settings-tab";
import { LingoTunerView, PANEL_ICON, VIEW_TYPE_LINGOTUNER, type LingoPanelHost } from "./view";
import { createInNoteReview } from "../../../kit-obsidian/in-note-review";
import { registerCriticReview } from "../../../kit-obsidian/critic-review-view";
import { followSnapshotRenames } from "../../../kit-obsidian/file-snapshot";

/** Name fuer eine neue Notiz ohne Quellnotiz (Textfeld-Lauf) — Spec 4.7 „Datum bei Textfeld".
 *  Doppelpunkte gehen in Dateinamen nicht, deshalb `HH-mm`. Gebraucht vom Weg „Neue Notiz“. */
export function noteStamp(d: Date): string {
  return `LingoTuner ${localFileStamp(d)}`;
}

export class LingotunerApp {
  settings: LingoTunerSettings = DEFAULT_SETTINGS;
  api!: LingoTunerApi;
  private tracker!: SelectionTracker;
  /** Die ganze LLM-Anbindung: Endpunkt-Quelle, Modellliste, Anfrage-Parameter, Client, Settings-Abschnitte. */
  llm!: LlmConnection;
  private unsubscribeManager: () => void = () => {};
  /** Zuletzt gemeldete Override-Probleme, als ein Schluessel. Ohne das meldet JEDER Lauf
   *  dieselbe kaputte Datei erneut — bei zehn Laeufen zehn Notices fuer denselben Befund. */
  private lastOverrideProblems = "";
  private labMismatchWarned = false;
  /** Bruecke zu Apples on-device-Modell (Kurzbefehl) — im Konsumenten gebaut, der Manager-Vertrag exponiert keine. */
  private shortcutsBridge!: ShortcutsBridge;
  /** Der Halter des Panels (Kit `createPromptPanelHost`): Lauf, Sitzung und Anmerkung leben hier, nicht in der Ansicht, und ueberstehen ihr Schliessen. */
  host!: LingoPanelHost;
  /** Quelle und eingefuegter Text des Panels: wie der Halter ueber das Schliessen der Ansicht hinaus. */
  private panelState: { source: SourceKind; freeText: string } = { source: "selection", freeText: "" };

  /** Ausgang der letzten Auflösung (Statusbefehl am CLI, der selbst keinen Server fragt). */
  endpointState: "unknown" | "resolved" | "none" = "unknown";
  /** Letzte gemeldete Auflösung der Verbindung (`onResolved`), `null` vor der ersten; die Einstellungsseite liest daraus, ob Endpunkt oder Modell fehlt. */
  resolution: EndpointSourceResult | null = null;
  /** Was die Anmeldung am Obsidian-CLI ergab. */
  cli: CliRegistration | null = null;

  private settingTab: LingoTunerSettingTab | null = null;

  constructor(private readonly plugin: Plugin) {}

  get app() { return this.plugin.app; }
  get manifest() { return this.plugin.manifest; }

  async load(): Promise<void> {
    const raw: unknown = await this.plugin.loadData();
    const { settings, dropped } = loadSettingsChecked(raw);
    this.settings = settings;
    if (dropped.length > 0) {
      new Notice(t("settings.dropped", String(dropped.length)));
      console.warn("LingoTuner: stored settings dropped", dropped);
    }
    // Das globale Modell ist in die Zeilen gewandert (loadSettingsChecked): einmal speichern, damit der Altschluessel
    // aus der data.json verschwindet.
    if (typeof raw === "object" && raw !== null && "model" in raw) await this.saveSettings();
    this.tracker = new SelectionTracker(this.app, () => (getLang() === "de" ? "de" : "en"));
    this.shortcutsBridge = createShortcutsBridge(this.plugin, { protocolAction: "lingotuner-shortcut" });
    this.llm = createLlmConnection({
      app: this.app,
      pluginId: this.manifest.id,
      caller: "lingotuner",
      capability: "chat",
      // Zusage: Text geht nur an den gewählten Endpunkt. Fällt er aus (abgeschaltet, gelöscht, ohne Schlüssel), springt keiner ein (`strictChoice`).
      strictChoice: true,
      mode: MODE,
      lang: () => getLang(),
      // Apple Intelligence (Kurzbefehl): one-shot ueber die Bruecke; die Frist mindestens Kurzbefehl + 10 s setzt das Kit.
      // Claude (Anthropic API) ueber den LLM Endpoint Manager: Opt-in, ohne ihn sieht die Verbindung diese Endpunkte nie (Kit 0.62.0).
      transports: { anthropic: true, shortcuts: (shortcut) => createShortcutsChatTransport({ bridge: this.shortcutsBridge, shortcut }) },
      getSettings: () => ({
        endpoints: this.settings.endpoints,
        choice: this.settings.choice,
        request: this.settings.request,
      }),
      // Die Verbindung meldet eine geaenderte Aufloesung (Endpunkt, Backend, Familie) — auch die aus den Einstellungen: das offene Panel zeichnet seine Modellzeile neu.
      // Ohne den Rueckruf fehlte die Stufenwahl nach einem Wechsel in den Einstellungen, bis irgendein `refresh()` kam (Smoke ML6). Der Rueckruf loest nicht auf (Kit-Vertrag).
      onResolved: (r) => { this.resolution = r; this.endpointState = r.config !== null ? "resolved" : "none"; this.onLlmResolved(); },
      // Erst in die Settings schreiben, dann speichern: die Endpunkt-Liste liest ihre Zeilen danach zurueck.
      persist: (patch) => {
        Object.assign(this.settings, patch);
        return this.saveSettings();
      },
    });
    // Nicht awaiten: onload darf nicht auf einer Netz-Probe haengen. Die Verbindung merkt die Aufloesung,
    // damit die Einstellungen die aktive Zeile schon VOR dem ersten Lauf kennen.
    void this.llm.resolve().catch(() => undefined);
    // Der Manager kann jederzeit installiert, aktiviert, deaktiviert oder umkonfiguriert werden —
    // bei jeder solchen Aenderung frisch aufloesen.
    // Die Ansicht, in der die Marken von „In der Notiz prüfen“ entschieden werden.
    registerCriticReview(this.plugin, { strings: () => ({ lang: getLang() === "de" ? "de" : "en" }) });
    this.unsubscribeManager = onEndpointManagerChanged(this.app, () => { this.llm.invalidate(); void this.llm.resolve().then(() => { this.panel()?.refreshModelBar(); this.panel()?.reloadModels(); }).catch(() => undefined); });

    // Sofort setzen: sobald das Plugin-Objekt in app.plugins.plugins auftaucht, soll `api` da sein.
    this.api = this.createApi(true);

    const runDeps: TuneRunDeps = {
      dials: () => this.settings.lastDials,
      sourceOf: (target) => this.sourceOf(target),
      tune: (c) => this.tune(c),
    };
    const history = createLingoHistory({ app: this.app, pluginId: this.manifest.id, folder: () => this.settings.historyFolder, keep: () => this.settings.historyKeep });
    this.host = createPromptPanelHost<TuneSession>({
      plugin: this.plugin,
      name: t("plugin.name"),
      open: () => { void this.activatePanel(); },
      statusBar: () => statusBarEnabled(this.settings.showStatusBar),
      lang: getLang(),
      fresh: freshSession,
      run: history.wrapRun<TuneSession>(createTuneRun(runDeps)),
      model: () => this.llm.source().model,
    });
    this.plugin.register(() => { this.host.destroy(); });
    // Auch „Neu aus der Quelle stimmen“ ist ein gelungener Lauf: es geht als eigene Anfrage am `run` des Halters vorbei, also selbst umhüllt.
    const runFromSource = history.wrapRun<TuneSession>(createTuneRun(runDeps, { fromSource: true }));

    this.plugin.registerView(VIEW_TYPE_LINGOTUNER, (leaf: WorkspaceLeaf) => new LingoTunerView(leaf, {
      host: this.host,
      // Die Modellzeile (Kit model-bar) spricht die Verbindung direkt an. Die Wahl gehoert der Verbindung: mit Manager
      // `choice.model`, ohne Manager das Modell der aktiven Zeile; „Automatisch“ ist `setModel("")`.
      llm: this.llm,
      history: history.step,
      thinking: {
        family: () => this.llm.source().family,
        backend: () => this.llm.source().backend,
        current: () => thinkingFor(this.settings.request, MODE, this.llm.thinkingContext()),
        onLevel: () => onLevelFor(this.settings.request, MODE),
        // Die Modellzeile zeigt die Stufen seit Kit 0.73.0 immer als Auswahl; die Einstellung „Stufenwahl im Chat“ gibt es nicht mehr, der gespeicherte Wert bleibt in den Daten.
        levelPicker: () => false,
        setLevel: (l) => {
          this.settings.request = withThinkingLevel(this.settings.request, MODE, l, this.llm.thinkingContext());
          return this.saveSettings();
        },
      },
      readTargetText: (target) => this.readTargetText(target),
      openSettings: () => { this.openSettings(); },
      pluginId: this.manifest.id,
      changeReview: {
        mode: () => this.settings.changeReview,
        inNote: (request) => createInNoteReview({ strings: () => ({ lang: getLang() === "de" ? "de" : "en" }) })(request),
      },
      accept: {
        app: this.app,
        ports: obsidianWritePorts(this.app),
        lastEditor: () => mainMarkdownView(this.app)?.view ?? null,
        strings: acceptStrings(getLang() === "de" ? "de" : "en"),
        readingMode: "refuse",
      },
      ways: (s) => tuneWays(s, () => this.host.session(), {
        folder: () => this.settings.newNoteFolder,
        stamp: () => noteStamp(new Date()),
        open: async (path) => {
          await openNote(this.app, path, { where: "tab" });
        },
      }),
      controls: () => ({
        source: this.panelState.source,
        readiness: readinessOf(this.panelState.source, this.tracker.get(), this.panelState.freeText),
        freeText: this.panelState.freeText,
        dials: this.settings.lastDials,
        presets: allPresets(this.settings),
      }),
      onSource: (k) => { this.panelState.source = k; this.offerTarget(); this.panel()?.refreshControls(); },
      onFreeText: (v) => { this.panelState.freeText = v; },
      onDial: (dim, level) => { this.settings.lastDials = { ...this.settings.lastDials, [dim]: level }; void this.saveSettings(); },
      onPreset: (id) => {
        const p = allPresets(this.settings).find((x) => x.id === id);
        if (p === undefined) return;
        this.settings.lastDials = { ...p.dials };
        void this.saveSettings();
        // Die Regler stehen in den Einstellungen, nicht in der Sitzung: Station 3 selbst neu zeichnen. Eine Sitzungskopie gleichen Inhalts zeichnete nichts (der Rahmen
        // vergleicht feldweise, `sameKey`): Chip und Regler sprangen erst beim naechsten Lauf (Smoke B6b, Nachlauf Welle 37).
        this.panel()?.refreshControls();
      },
      savePreset: (name) => {
        const { replaced } = this.savePreset(name, this.settings.lastDials);
        new Notice(replaced ? t("preset.exists") : t("preset.saved", name));
      },
      runFromSource,
    }));

    // Mitschrift der Auswahl: ein Klick ins Panel nimmt dem Editor den Fokus — dann ist es zu spaet. Die Mitschrift gilt dem EDITOR: Cursorbewegungen in Textfeld oder Anmerkung zaehlen nicht
    // (`ignoreInside`; ein `refresh()` darauf zog das Feld unter dem Cursor weg, Fehler 1a).
    watchSelection(this.plugin, () => { this.captureAndOffer(); }, { ignoreInside: ".lt-panel" });
    followSnapshotRenames(this.plugin);
    this.plugin.registerEvent(this.app.workspace.on("active-leaf-change", () => { this.captureAndOffer(); }));

    this.plugin.addRibbonIcon(PANEL_ICON, t("ribbon"), () => { void this.activatePanel(); });
    addOpenSidebarCommand(this.plugin, { id: "open-panel", lang: getLang(), open: () => { void this.activatePanel(); } });
    this.plugin.addCommand({
      id: "tune-selection",
      name: t("cmd.tuneSelection"),
      // `checkCallback` statt `editorCheckCallback`: mit dem Fokus in der eigenen Seitenleiste gibt es keinen aktiven Editor, gemeint ist die zuletzt genutzte Notiz.
      checkCallback: (checking) => {
        const editor = mainMarkdownView(this.app)?.editor;
        if (!editor || editor.getSelection().trim() === "") return false;
        if (!checking) { this.panelState.source = "selection"; this.captureAndOffer(); void this.activatePanel(); }
        return true;
      },
    });
    // „Tunen“ startet einen Lauf und hat deshalb einen Befehl (UI-STANDARD, Befehle 3): dasselbe wie der Knopf der Fussleiste, mit der Quelle, die jetzt gilt.
    this.plugin.addCommand({
      id: "start-tuning",
      name: t("cmd.startTuning"),
      checkCallback: (checking) => {
        if (this.host.busy()) return false;
        if (!checking) void this.startTuning();
        return true;
      },
    });
    this.plugin.addCommand({
      id: "history",
      name: t("cmd.history"),
      checkCallback: (checking) => {
        if (this.settings.historyKeep === 0) return false;
        if (!checking) void this.activatePanel().then(() => { this.panel()?.openHistory(); });
        return true;
      },
    });
    // Je Schreibweg des Panels ein Befehl (Rahmen `ways` und `accept`): derselbe Pfad wie der Knopf, verfügbar nur, wenn das Panel offen und der Knopf drückbar ist.
    for (const [id, name] of [["replace-note", t("out.replaceNote")], ["replace-selection", t("out.replaceSelection")], ["new-note", t("out.newNote")]] as const) {
      this.plugin.addCommand({
        id,
        name,
        checkCallback: (checking) => {
          const panel = this.panel();
          if (panel?.ways().find((w) => w.id === id)?.open !== true) return false;
          if (!checking) void panel.accept(id);
          return true;
        },
      });
    }
    this.settingTab = new LingoTunerSettingTab(this.app, this.plugin, this);
    this.plugin.addSettingTab(this.settingTab);
    this.cli = registerLingotunerCli(this.plugin, this);
  }

  /** Die Anbieter-API ueber den EINEN Ausfuehrungspfad `tune`. `logbook: false` ist der Weg des CLI: sein Lauf schreibt in keine Notiz. */
  private createApi(logbook: boolean): LingoTunerApi {
    return createLingoTunerApi({
      presets: () => allPresets(this.settings),
      run: (text, dials, note, signal) => this.tune({ text, dials, note, signal, quiet: true, logbook }),
    });
  }

  cliApi(): LingoTunerApi { return this.createApi(false); }

  /** Regler unter einem Namen speichern (Panel und CLI); `replaced`: es gab den Namen schon. */
  savePreset(name: string, dials: Dials): { replaced: boolean; saved: Promise<void> } {
    const { list, replaced } = upsertUserPreset(this.settings.userPresets, name, dials);
    this.settings.userPresets = list;
    const saved = this.saveSettings();
    this.panel()?.refreshControls();
    return { replaced, saved };
  }

  /** Der Verlauf-Knopf folgt der Aufbewahrung (der Rahmen zeichnet ihn mit den Bedienelementen). */
  refreshHistory(): void { this.panel()?.refreshAccept(); }

  /** Die ganze Liste der eigenen Voreinstellungen ersetzen (Einstellungen: Bearbeiten, Ordnen, Löschen). */
  async setUserPresets(list: UserPreset[]): Promise<void> {
    this.settings.userPresets = list;
    const saved = this.saveSettings();
    this.panel()?.refreshControls();
    await saved;
  }

  /** Eine eigene Voreinstellung entfernen (CLI). */
  async deletePreset(name: string): Promise<void> {
    this.settings.userPresets = removeUserPreset(this.settings.userPresets, name);
    const saved = this.saveSettings();
    this.panel()?.refreshControls();
    await saved;
  }

  /** Text einer Notiz ohne Frontmatter (Quelle „Notiz“ im Panel, `path=` am CLI); `null`, wenn sie sich nicht lesen laesst. */
  async noteBody(path: string): Promise<string | null> {
    try {
      // Geht an das Modell (Quelle „Notiz“, `path=` am CLI): offene Änderungsmarken in abgelehnter Form. Kein Schreib- oder Vergleichsweg.
      return splitFrontmatter(machineReadText(await readNoteText(obsidianWritePorts(this.app), path))).body;
    } catch {
      return null;
    }
  }

  unload(): void {
    this.unsubscribeManager();
    /* Views raeumt Obsidian selbst ab */
  }

  /** data.json kam von außen (Sync): derselbe Prüfweg wie beim Start; abhängige Zustände und der Einstellungs-Tab ziehen nach. */
  reloadSettings(data: Record<string, unknown>): void {
    const { settings, dropped } = loadSettingsChecked(data);
    if (dropped.length > 0) console.warn("LingoTuner: stored settings dropped", dropped);
    Object.assign(this.settings, settings);
    this.llm.invalidate();
    void this.llm.resolve().then(() => { this.panel()?.refreshModelBar(); this.panel()?.reloadModels(); }).catch(() => undefined);
    this.panel()?.refreshControls();
    this.refreshHistory();
    this.settingTab?.update();
  }

  async saveSettings(): Promise<void> { await this.plugin.saveData(this.settings); }

  /** Rueckruf der Verbindung (`onResolved`): das offene Panel zieht Modellzeile und Rest aus dem neuen Zustand nach. Loest nie auf. */
  private onLlmResolved(): void { this.panel()?.refreshModelBar(); }

  /** Editor-Stand mitschreiben und dem Halter das Ziel der gewaehlten Quelle anbieten; die Schreibwege bewerten ihre Sperrgruende neu. */
  private captureAndOffer(): void {
    this.tracker.capture();
    this.offerTarget();
    this.panel()?.refreshAccept();
    // Die Bereitschaftszeile nennt die Markierung. Hat ein Textfeld des Slots den Fokus, schiebt der Rahmen das Neuzeichnen auf, bis er den Slot verlaesst (Smoke B10).
    this.panel()?.refreshControls();
  }

  /** Bietet das Ziel der gewaehlten Quelle an, aber nur, wenn es ein anderes ist: jedes Angebot meldet `target` (und ohne Runde `session`) und zeichnet neu. */
  private offerTarget(): void {
    const target = targetFor(this.panelState.source, this.tracker.get(), {
      selection: (name) => t("target.selection", name),
      note: (name) => t("target.note", name),
      blocked: (r) => t(readinessKey(r)),
    });
    const offered = this.host.offered();
    if (offered !== null ? sameTarget(offered, target) : sameTarget(this.host.session().target, target)) return;
    this.host.offer(target);
  }

  /** Die Markierung VOR dem Oeffnen mitschreiben (das Panel nimmt dem Editor den Fokus), dann Panel zeigen und starten; ein nicht unterstuetztes Ziel startet nichts. */
  private async startTuning(): Promise<void> {
    this.captureAndOffer();
    await this.activatePanel();
    if (this.host.session().target.kind !== "other") this.host.start(this.host.live().draft.trim());
  }

  /** Text und Quellname des Ziels jetzt (Eingabe eines Laufs aus der Quelle). */
  private async sourceOf(target: Target): Promise<{ text: string; name: string | null; path?: string | null } | { problem: string }> {
    switch (target.kind) {
      case "new": {
        const text = this.panelState.freeText;
        return text.trim() === "" ? { problem: t("source.emptyText") } : { text, name: null, path: null };
      }
      case "selection":
        return { text: target.text, name: splitFileName(target.path).stem, path: target.path };
      case "block":
        return { text: target.body, name: splitFileName(target.path).stem, path: target.path };
      case "file": {
        const body = await this.noteBody(target.path);
        if (body === null) return { problem: t("source.noNote") };
        return body.trim() === "" ? { problem: t("source.emptyNote") } : { text: body, name: splitFileName(target.path).stem, path: target.path };
      }
      case "other":
        return { problem: target.label };
    }
  }

  private async readTargetText(target: Target): Promise<string | null> {
    if (target.kind === "selection") return target.text;
    if (target.kind === "block") return target.body;
    if (target.kind !== "file") return null;
    try {
      return await readNoteText(obsidianWritePorts(this.app), target.path);
    } catch {
      return null;
    }
  }

  private openSettings(): void {
    // Kit `openPluginSettings` (Formprüfung, wirft nie); ohne `app.setting` geschieht wie bisher nichts.
    openPluginSettings(this.app, this.manifest.id);
  }

  private panel(): LingoTunerView | null {
    const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_LINGOTUNER)[0];
    return leaf?.view instanceof LingoTunerView ? leaf.view : null;
  }

  private async activatePanel(): Promise<void> {
    // Kit `openSidebarView`: vorhandenes Blatt bleibt, sonst rechte Leiste (Rückfall Tab), dann `revealLeaf`.
    await openSidebarView(this.app.workspace, VIEW_TYPE_LINGOTUNER);
  }

  /** EIN Ausfuehrungspfad fuer Panel und API: Endpunkt aufloesen → Overrides → Prompt → Stream → Lab → Logbuch. */
  private async tune(p: { text: string; dials: Dials; note: string; signal?: AbortSignal; quiet?: boolean; logbook?: boolean; onToken?: (t: string) => void; onReasoning?: (t: string) => void; onContentReset?: () => void }): Promise<TuneResult> {
    const resolved = await this.llm.resolve();
    if (resolved.config === null) {
      // Im Manager-Fall nennt die Aufloesung einen `reason`-Code (`no-endpoint` | `not-found` | `disabled` |
      // `secret-missing` | `unreachable`); jeder hat im Kit einen eigenen Text, der die Stelle nennt, an der er behoben wird
      // (fehlender Schluessel und abgeschalteter Endpunkt liegen im Manager-Plugin, nicht in der lokalen Liste).
      // `no-endpoint` ist ohne Manager der lokale Fall und behaelt den eigenen Text.
      const reason = resolved.reason;
      const why = reason !== undefined && reason !== "no-endpoint" ? managerErrorText(resolveLlmConnectionStrings({ lang: getLang() }), reason) : t("run.noEndpoint");
      // Wie bei Override-Problem und Logbuch unten: ein Fremdaufruf (quiet) schiebt dem Nutzer keine Meldung ins Fenster.
      if (p.quiet === true) console.warn(`LingoTuner: ${why}`);
      else new Notice(why);
      return { ok: false, error: { kind: "network" }, partial: "" };
    }

    const loaded = await loadOverrides(vaultOverrideReader(this.app), this.settings.overrideFolder);
    const problems = loaded.problems;
    // Vorrang des Systemteils: Feld in den Einstellungen, dann system.md, dann der ausgelieferte Text. Dieselben `overrides` bauen Lauf, Logbuch und Lab-Meldung.
    const overrides = withSystemSetting(loaded.overrides, this.settings.systemPrompt, getLang());
    // Nur melden, wenn sich die Problemmenge geaendert hat — und ueber die API (quiet) gar nicht
    // per Notice: ein Fremdaufruf soll dem Nutzer keine Meldung ins Fenster schieben. Gemerkt wird deshalb
    // nur, was als Notice zu sehen war: sonst verschluckte ein stiller Lauf die Meldung des naechsten Panel-Laufs.
    const key = problems.join("\n");
    if (key !== this.lastOverrideProblems) {
      for (const f of problems) {
        if (p.quiet === true) console.warn(`LingoTuner: ${t("error.overrideFile", f)}`);
        else new Notice(t("error.overrideFile", f));
      }
    }
    if (p.quiet !== true) this.lastOverrideProblems = key;
    const opts = { note: p.note, lang: getLang(), overrides };
    const messages = buildMessages(p.text, p.dials, opts);

    const started = Date.now();
    // Ein Tunen = eine Nutzer-Handlung = eine turnId (apiVersion 4); das Lab klammert damit Aufrufe.
    const turnId = crypto.randomUUID();
    // Die gesendeten Sampling-Werte fuer das Lab: die Verbindung ruft `buildMessages` synchron, nachdem sie sie in der Sitzung vermerkt hat, ein paralleler Lauf kommt nicht dazwischen.
    let params: Record<string, unknown> | undefined;
    const r = await this.llm.complete({ buildMessages: () => { params = this.llm.session.lastRequest()?.params; return messages; } }, {
      notices: p.quiet !== true,
      // Die Antwort kann in die Notiz zurückgehen (Notiz oder Markierung ersetzen, neue Notiz): kein Tausch von U+2011/U+202F, sonst ändern sich Zeichen des Nutzers still.
      normalizeChars: false,
      ...(p.signal ? { signal: p.signal } : {}),
      ...(p.onToken ? { onToken: p.onToken } : {}),
      ...(p.onReasoning ? { onReasoning: p.onReasoning } : {}),
      ...(p.onContentReset ? { onContentReset: p.onContentReset } : {}),
    });
    const src = r.source;
    // Das Modell, wie es Nutzer und Liste kennen (Anzeige, Lab, Logbuch) — der Alias steht in `src.sentModel`.
    const model = src.model;
    const viaShortcut = src.transport === "shortcuts";
    let result: TuneResult;
    if (!r.ok && r.kind === "no-endpoint") {
      // Fehlt ein Transport, den der Endpunkt verlangt (nicht die Kurzbefehl-Bruecke), ist das eine eigene Meldung des Kits (seit 0.63.0).
      // Sonst ein Konfigurationsfehler des Kurzbefehl-Transports (Endpunkt ohne Kurzbefehl-Angabe): sichtbar melden, nicht still auf HTTP fallen.
      result = r.reason === "transport-missing" && r.transport !== undefined && r.transport !== "shortcuts"
        ? { ok: false, error: { kind: "transport-missing", text: transportMissingText(resolveLlmConnectionStrings({ lang: getLang() }), r.transport) }, partial: "" }
        : { ok: false, error: { kind: "shortcut", reason: "error", detail: r.detail }, partial: "" };
    } else {
      result = toTuneResult(r, src.shortcut);
    }
    if (viaShortcut && !result.ok && result.error.kind === "http") {
      result = { ...result, error: classifyShortcutFailure(result.status ?? result.error.status, result.errorText ?? result.error.detail) };
    }

    if (!result.ok && result.error.kind === "network" && !viaShortcut) {
      // „Probe gruen, Chat rot" — der Client hat Stream UND Anfrage ohne Stream versucht (Fallback
      // ueber requestUrl); scheitern beide, ist der Endpunkt entweder tot oder verweigert beides.
      const probe = await this.llm.models({ force: true });
      // Ohne CORS-Verdacht bleibt der Fehler samt Detail (etwa: Schlüssel nicht unverschlüsselt gesendet).
      if (probe.reachable) result = { ...result, error: classifyNetworkFailure(true) };
      if (!probe.reachable) this.llm.invalidate();
    }

    // Das Lab bekommt den GESENDETEN Text (Platzhalter), nicht die Originale: das Log soll dem Draht entsprechen.
    // Nachrichten, Antwort und Denkspur laufen durch EINE Schwaerzung, damit derselbe Wert ueberall denselben Platzhalter hat.
    const thought = result.ok ? result.reasoning : (result.reasoning ?? "");
    const sent = redactExchange<ChatMessage>({ messages, answer: result.ok ? result.text : result.partial, reasoning: thought !== "" ? thought : null });
    const sentMessages = sent.messages;
    const sentAnswer = sent.answer;
    const sentThought = sent.reasoning ?? "";
    const apiKey = src.config?.apiKey;
    const lab = logToLab(this.app, {
      plugin: "lingotuner", feature: "tune", model, endpointUrl: src.config?.url ?? "", messages: sentMessages,
      content: sentAnswer,
      ...(sentThought !== "" ? { reasoning: sentThought } : {}),
      ...(result.ok && result.truncated ? { finishReason: "length" } : {}),
      latencyMs: Date.now() - started,
      ...(result.ttftMs !== undefined ? { ttftMs: result.ttftMs } : {}),
      ...(apiKey ? { secrets: [apiKey] } : {}),
      promptTemplate: String(sentMessages.find((m) => m.role === "system")?.content ?? ""),
      turnId,
      // Ein Kurzbefehl bekommt keine Sampling-Werte: dann traegt die Aufzeichnung keine.
      ...(params && !viaShortcut ? { params: { ...params } } : {}),
      ...(result.ok ? {} : { error: result.error.kind }),
    });
    // Ein Lab, das da ist, aber nicht antwortet wie erwartet (andere apiVersion), sah bisher aus
    // wie „kein Lab“ — einmal je Sitzung melden.
    if (!lab.ok && lab.reason === "version-mismatch" && !this.labMismatchWarned) {
      this.labMismatchWarned = true;
      console.warn(`LingoTuner: ${lab.detail} — Aufzeichnung im Lab ist aus`);
    }

    if (result.ok && this.settings.logbookEnabled && p.logbook !== false) {
      try {
        await appendLogEntry(this.app, this.settings.logbookFolder, { at: new Date(), model: result.model || model, dials: p.dials, note: p.note, input: p.text, output: result.text });
      } catch (e) {
        // Wie beim Override-Problem oben: ein Fremdaufruf ueber die API (quiet)
        // schiebt dem Nutzer keine Meldung ins Fenster, die er nicht angestossen hat.
        const msg = errorMessage(e);
        if (p.quiet === true) console.warn(`LingoTuner: ${msg}`);
        else new Notice(msg);
      }
    }
    return result;
  }
}
