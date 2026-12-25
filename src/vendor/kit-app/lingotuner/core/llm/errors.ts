// vendored from obsidian-kit@0.168.0, src/apps/lingotuner/core/llm/errors.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
import { chatErrorText } from "../../../../kit-obsidian/chat-error-text";
import { resolveChatWindowStrings } from "../../../../kit-obsidian/chat-window-strings";
import { classifyShortcutFailure as classifyKitShortcutFailure, type ShortcutFailure } from "../../../../kit/shortcut-failure";

export type TuneError =
  | { kind: "http"; status: number; detail: string }
  | { kind: "network"; detail?: string }
  | { kind: "transport-missing"; text: string }
  | { kind: "cors-suspected" }
  | { kind: "thought-only" }
  | { kind: "empty" }
  | { kind: "aborted" }
  | { kind: "timeout"; seconds: number }
  | { kind: "shortcut"; reason: ShortcutFailure; detail: string };

/** Der Satz für den Nutzer. Netz, Antwortstatus und Frist sagt das Kit (`chatErrorText`, W47 E9: ein Wortlaut für alle Chat-Träger, die Server-Begründung geschwärzt und
 *  gekürzt); die Fehler, die nur LingoTuner kennt (CORS-Verdacht, nur Gedanken, leere Antwort, Transport, Kurzbefehl), tragen eigene Sprachtexte. */
export function tuneErrorText(e: TuneError, lang: "de" | "en", t: (key: string, ...args: string[]) => string): string {
  switch (e.kind) {
    case "http": return chatErrorText({ kind: "http", status: e.status, detail: e.detail }, resolveChatWindowStrings({ lang }));
    case "network": return chatErrorText({ kind: "network", ...(e.detail !== undefined ? { detail: e.detail } : {}) }, resolveChatWindowStrings({ lang }));
    case "timeout": return chatErrorText({ kind: "timeout", timeoutSeconds: e.seconds }, resolveChatWindowStrings({ lang }));
    case "aborted": return chatErrorText({ kind: "aborted" }, resolveChatWindowStrings({ lang }));
    case "transport-missing": return t("error.transportMissing", e.text);
    case "cors-suspected": return t("error.corsSuspected");
    case "thought-only": return t("error.thoughtOnly");
    case "empty": return t("error.empty");
    case "shortcut": return t(`error.shortcut.${e.reason}`, e.detail);
  }
}

/** „Probe gruen, Chat rot": requestUrl (Main-Prozess, ohne Origin) kommt durch, XHR aus dem
 *  Renderer (Origin app://obsidian.md) nicht — ein lokaler Server ohne CORS-Header.
 *  Muster: koda-agent/src/core/llm/failover.ts (onRefusedDespiteProbe). */
export function classifyNetworkFailure(probeReachable: boolean): TuneError {
  return probeReachable ? { kind: "cors-suspected" } : { kind: "network" };
}

/** Fehlerbild des Kurzbefehl-Transports (Kit `createShortcutsChatTransport`): die Klassifizierung
 *  (Grund im Koerper vor dem Status, sonst Status, sonst „error") kommt aus dem Kit; hier wird
 *  daraus der `TuneError` gebaut. */
export function classifyShortcutFailure(status: number, errorText: string | undefined): TuneError & { kind: "shortcut" } {
  return { kind: "shortcut", ...classifyKitShortcutFailure(status, errorText) };
}
