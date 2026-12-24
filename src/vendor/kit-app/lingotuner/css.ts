// vendored from obsidian-kit@0.164.6, src/apps/lingotuner/css.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
// LingoTuner — das CSS des Plugins (Welle 41): die Kit-Konstanten der Bausteine, die das Panel und der Einstellungs-Tab zeichnen, danach die eigenen Regeln (Station 3 und Vorschau). Das Kit injiziert kein CSS: das Plugin
// kopiert `LINGOTUNER_CSS` mit Kopf in seine `styles.css`; der Verdrahtungstest des Plugins vergleicht beide und prüft, dass jede `*_CSS`-Konstante der vendorten Bausteine darin steht. Nur Theme-Variablen (UI-STANDARD §3).
import { MODAL_TITLE_CSS } from "../../kit-obsidian/confirm";
import { HUB_CSS } from "../../kit-obsidian/hub";
import { KODA_HANDOFF_CSS } from "../../kit-obsidian/koda-handoff";
import { CHAT_HOST_CSS } from "../../kit-obsidian/chat-host";
import { COLLAPSIBLE_CSS } from "../../kit-obsidian/collapsible";
import { COPY_BUTTON_CSS } from "../../kit-obsidian/copy-button";
import { ENDPOINT_LIST_CSS } from "../../kit-obsidian/endpoint-list";
import { MODEL_BAR_CSS } from "../../kit-obsidian/model-bar";
import { NAMED_LIST_SETTINGS_CSS } from "../../kit-obsidian/named-list-settings";
import { PROMPT_PANEL_CSS } from "../../kit-obsidian/prompt-panel";
import { CHAT_ARCHIVE_CSS } from "../../kit-obsidian/chat-archive-css";
import { PROMPT_HISTORY_CSS } from "../../kit-obsidian/prompt-history";
import { SETTING_STATUS_CSS } from "../../kit-obsidian/setting-status";
import { PROMPT_TEXT_CSS } from "../../kit-obsidian/prompt-text";
import { REQUEST_SECTION_CSS } from "../../kit-obsidian/request-section";
import { SEGMENTED_CONTROL_CSS } from "../../kit-obsidian/segmented-control";
import { SETTINGS_OVERVIEW_CSS } from "../../kit-obsidian/settings-overview";
import { STATUS_INDICATOR_CSS } from "../../kit-obsidian/status-indicator";
import { STREAM_AREA_CSS } from "../../kit-obsidian/stream-area";
import { SYSTEM_PROMPT_SETTING_CSS } from "../../kit-obsidian/system-prompt-setting";
import { THINKING_CONTROL_CSS } from "../../kit-obsidian/thinking-control";
import { VERSION_LIST_CSS } from "../../kit-obsidian/version-list";
import { CHANGE_REVIEW_CSS } from "../../kit-obsidian/change-review";
import { REDLINE_CSS } from "../../kit-obsidian/redline";
import { REVIEW_LIST_CSS } from "../../kit-obsidian/review-list";
import { SETTING_BODY_HOST_CSS } from "../../kit-obsidian/setting-body-host";
import { SNAPSHOT_BROWSER_CSS } from "../../kit-obsidian/snapshot-browser";
import { CRITIC_EDITOR_CSS } from "../../kit-obsidian/critic-editor";
import { CRITIC_REVIEW_CSS } from "../../kit-obsidian/critic-review-panel";

/** Die eigenen Regeln des Panels (Präfix lt-). */
export const LINGOTUNER_PANEL_CSS = `/* ── Eigene Regeln: Station 3 des Kit-Rahmens (Quelle, Voreinstellungen, Regler) und die Vorschau des Ergebnisses ── */
/* Den Rahmen, die Abstaende zwischen den Stationen und das Rollen traegt PROMPT_PANEL_CSS oben; das Panel rollt als Ganzes (view-content). */
.lt-controls { display: flex; flex-direction: column; gap: var(--size-4-2); }
/* Die Quelle ist der Segment-Schalter des Kits (SEGMENTED_CONTROL_CSS oben). Er fuellt die Zeile und teilt sie gleich auf; in einer schmalen Seitenleiste (230 px, Smoke R3) bricht die Beschriftung
   im Knopf um, statt den Schalter ueber den Rand zu schieben (der Kit-Schalter bricht nicht um; dieselbe Anordnung traegt die Kit-Karte okit-review-ways). */
.lt-controls .lt-sources.okit-segmented { display: flex; width: 100%; }
.lt-sources .okit-segmented-btn { flex: 1 1 0; min-width: 0; white-space: normal; overflow-wrap: anywhere; }
.lt-presets { display: flex; flex-wrap: wrap; gap: var(--size-2-2); align-items: center; }
/* Zustands-Knopf (UI-STANDARD § 8): aria-pressed traegt die Aussage, die Farbe ist der zweite Kanal, der Schriftschnitt der dritte. */
.lt-preset-chip { font-size: var(--font-ui-small); padding: var(--size-2-1) var(--size-4-2); border-radius: var(--radius-s); background: var(--background-secondary); color: var(--text-muted); height: auto; }
.lt-preset-chip.is-active { background: var(--interactive-accent); color: var(--text-on-accent); font-weight: var(--font-semibold); }
.lt-preset-chip:disabled, .lt-preset-save:disabled, .lt-retune:disabled { opacity: 0.4; cursor: not-allowed; }
.lt-preset-custom { color: var(--text-faint); font-size: var(--font-ui-smaller); }
.lt-preset-custom:empty { display: none; }
.lt-source-line { font-size: var(--font-ui-small); color: var(--text-muted); }
.lt-source-line.is-blocked { color: var(--text-error); }
.lt-freetext { width: 100%; font-size: var(--font-ui-small); resize: vertical; }
.lt-dials { display: flex; flex-direction: column; gap: var(--size-4-2); }
.lt-dial-head { display: flex; justify-content: space-between; gap: var(--size-4-2); font-size: var(--font-ui-small); }
.lt-dial-name { color: var(--text-normal); }
.lt-dial-level { color: var(--text-muted); font-size: var(--font-ui-smaller); text-align: end; }
.lt-dial-line { display: flex; align-items: center; gap: var(--size-4-2); }
/* Die Pole schrumpfen bei schmalem Blatt (366 px) und brechen um, statt den Regler aus dem Blatt zu druecken. */
.lt-dial-pole { color: var(--text-faint); font-size: var(--font-ui-smaller); flex: 0 1 5em; min-width: 0; overflow-wrap: anywhere; }
.lt-dial-pole:last-child { text-align: end; }
.lt-dial-input { flex: 1 1 auto; min-width: 4em; }
/* Tippflaechen am Telefon mindestens 44 px (UI-STANDARD, gleiches Mass wie die Kit-Mobilregeln): Voreinstellungs-Chips, Speichern-Knopf und die Regler (deren Spur bleibt duenn, der Griffbereich waechst).
   Drei Selektorteile mit Element, damit Obsidians Knopf- und Reglerregeln am Telefon nicht gewinnen. */
.is-mobile .lt-presets button.lt-preset-chip { min-height: calc(var(--size-4-10) + var(--size-4-1)); padding-inline: var(--size-4-3); }
.is-mobile .lt-presets button.lt-preset-save { min-height: calc(var(--size-4-10) + var(--size-4-1)); min-width: calc(var(--size-4-10) + var(--size-4-1)); }
/* Regler: die Tippflaeche waechst ueber Polster, die Spur bleibt so duenn wie vorher (Hintergrund und Schatten nur in der Inhaltsbox; mit min-height allein fuellte Obsidians Spur-Hintergrund die ganzen 44 px). */
.is-mobile .lt-dial-line input.lt-dial-input { box-sizing: content-box; padding-block: calc((var(--size-4-10) + var(--size-4-1) - var(--slider-track-height, 6px)) / 2); background-clip: content-box; box-shadow: none; }

/* Vorschau des Ergebnisses (Slot renderPreview): Kopierknopf rechts oben, Warnung bei abgeschnittener Antwort, das Ergebnis als gerendertes Markdown. */
.lt-result-bar { display: flex; justify-content: flex-end; }
.lt-warning { color: var(--text-warning); font-size: var(--font-ui-small); }
.lt-result { border: 1px solid var(--background-modifier-border); border-radius: var(--radius-m); padding: var(--size-4-2) var(--size-4-3); overflow-wrap: anywhere; }
`;

export const LINGOTUNER_CSS: string = [
  MODAL_TITLE_CSS.trim(),
  "/* Nur Theme-CSS-Variablen (UI-STANDARD). Praefix lt-. Kein !important. */",
  "/* Kit: HUB_CSS (src/obsidian/hub.ts). */",
  HUB_CSS.trim(),
  "/* Kit: KODA_HANDOFF_CSS (src/obsidian/koda-handoff.ts). */",
  KODA_HANDOFF_CSS.trim(),
  "/* Kit: CHAT_HOST_CSS (src/obsidian/chat-host.ts). */",
  CHAT_HOST_CSS.trim(),
  "/* Kit: COLLAPSIBLE_CSS (src/obsidian/collapsible.ts). */",
  COLLAPSIBLE_CSS.trim(),
  "/* Kit: COPY_BUTTON_CSS (src/obsidian/copy-button.ts). */",
  COPY_BUTTON_CSS.trim(),
  "/* Kit: ENDPOINT_LIST_CSS (src/obsidian/endpoint-list.ts). */",
  ENDPOINT_LIST_CSS.trim(),
  "/* Kit: MODEL_BAR_CSS (src/obsidian/model-bar.ts). */",
  MODEL_BAR_CSS.trim(),
  "/* Kit: NAMED_LIST_SETTINGS_CSS (src/obsidian/named-list-settings.ts). */",
  NAMED_LIST_SETTINGS_CSS.trim(),
  "/* Kit: PROMPT_PANEL_CSS (src/obsidian/prompt-panel.ts). */",
  PROMPT_PANEL_CSS.trim(),
  "/* Kit: CHAT_ARCHIVE_CSS (src/obsidian/chat-archive-css.ts). */",
  CHAT_ARCHIVE_CSS.trim(),
  "/* Kit: PROMPT_HISTORY_CSS (src/obsidian/prompt-history.ts). */",
  PROMPT_HISTORY_CSS.trim(),
  "/* Kit: PROMPT_TEXT_CSS (src/obsidian/prompt-text.ts). */",
  PROMPT_TEXT_CSS.trim(),
  "/* Kit: REQUEST_SECTION_CSS (src/obsidian/request-section.ts). */",
  REQUEST_SECTION_CSS.trim(),
  "/* Kit: SEGMENTED_CONTROL_CSS (src/obsidian/segmented-control.ts). */",
  SEGMENTED_CONTROL_CSS.trim(),
  "/* Kit: SETTING_STATUS_CSS (src/obsidian/setting-status.ts). */",
  SETTING_STATUS_CSS.trim(),
  "/* Kit: SETTINGS_OVERVIEW_CSS (src/obsidian/settings-overview.ts). */",
  SETTINGS_OVERVIEW_CSS.trim(),
  "/* Kit: STATUS_INDICATOR_CSS (src/obsidian/status-indicator.ts). */",
  STATUS_INDICATOR_CSS.trim(),
  "/* Kit: STREAM_AREA_CSS (src/obsidian/stream-area.ts). */",
  STREAM_AREA_CSS.trim(),
  "/* Kit: SYSTEM_PROMPT_SETTING_CSS (src/obsidian/system-prompt-setting.ts). */",
  SYSTEM_PROMPT_SETTING_CSS.trim(),
  "/* Kit: THINKING_CONTROL_CSS (src/obsidian/thinking-control.ts). */",
  THINKING_CONTROL_CSS.trim(),
  "/* Kit: VERSION_LIST_CSS (src/obsidian/version-list.ts). */",
  VERSION_LIST_CSS.trim(),
  "/* Kit: CHANGE_REVIEW_CSS (src/obsidian/change-review.ts). */",
  CHANGE_REVIEW_CSS.trim(),
  "/* Kit: CRITIC_REVIEW_CSS (src/obsidian/critic-review-panel.ts). */",
  CRITIC_REVIEW_CSS.trim(),
  "/* Kit: CRITIC_EDITOR_CSS (src/obsidian/critic-editor.ts). */",
  CRITIC_EDITOR_CSS.trim(),
  "/* Kit: REDLINE_CSS (src/obsidian/redline.ts). */",
  REDLINE_CSS.trim(),
  "/* Kit: REVIEW_LIST_CSS (src/obsidian/review-list.ts). */",
  REVIEW_LIST_CSS.trim(),
  "/* Kit: SETTING_BODY_HOST_CSS (src/obsidian/setting-body-host.ts). */",
  SETTING_BODY_HOST_CSS.trim(),
  "/* Kit: SNAPSHOT_BROWSER_CSS (src/obsidian/snapshot-browser.ts). */",
  SNAPSHOT_BROWSER_CSS.trim(),
  LINGOTUNER_PANEL_CSS.trim(),
].join("\n") + "\n";
