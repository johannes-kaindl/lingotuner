// vendored from obsidian-kit@0.131.0, src/apps/lingotuner/obsidian/cli.ts — do not hand-edit; re-vendor via tools/sync-kit.sh
/** Die Befehle von LingoTuner am Obsidian-CLI (Vertrag: code-kit `cli-contract`, Anmeldung: obsidian-kit `cli-actions`). Jede Aktion übersetzt nur: Getunt wird
 *  über die Anbieter-API (`createLingoTunerApi`, derselbe Ablauf wie das Panel), gespeichert und gelöscht wird über dieselben Methoden wie aus Panel und
 *  Einstellungen. Die Texte sind Englisch und laufen nicht über die Sprachtexte des Plugins. Eine Antwort trägt nie Adresse oder Schlüssel eines Endpunkts und
 *  keinen Fehlertext des Servers (er kann den Prompt zurückspiegeln). In eine Notiz schreibt kein Befehl: das Übernehmen eines Ergebnisses bleibt im Panel,
 *  und das Logbuch lässt ein Lauf vom CLI aus. */
import type { Plugin } from "obsidian";
import { registerCliActions, type CliAction, type CliCall, type CliRegistration } from "../../../kit-obsidian/cli-actions";
import { realClock } from "../../../kit-obsidian/clock";
import type { LlmConnection } from "../../../kit-obsidian/llm-connection";
import type { EndpointSourceResult } from "../../../kit/endpoint-source";
import { CliActionError, cliNumberParam, cliStateText, type CliOutcome, type CliParamSpec } from "../../../kit/cli-contract";
import { withTimeout } from "../../../kit/timeout";
import { findPreset, type LingoTunerApi } from "../core/api";
import { DIMENSIONS, NEUTRAL, isNoop, presetFor, type Dials, type Level, type Preset } from "../core/dials";
import type { TuneError } from "../core/llm/errors";
import { planPresetDelete, planPresetSave, type PresetDeletePlan, type PresetSavePlan } from "../core/preset-plan";
import { allPresets, type LingoTunerSettings } from "../core/settings";
import { LINGOTUNER_STRINGS_EN } from "../strings";

/** Frist eines Tuning-Laufs und der Verbindungsprüfung am CLI. Die Dauer am echten Dienst ist nicht gemessen; danach endet der Befehl als `failed`. */
export const TUNE_TIMEOUT_MS = 240_000;
export const CHECK_TIMEOUT_MS = 60_000;

const DEFAULT_LIMIT = 50;

/** Was das CLI vom Ablauf braucht (`LingotunerApp`). */
export interface LingotunerCliHost {
  settings: LingoTunerSettings;
  llm: Pick<LlmConnection, "resolve" | "models" | "source">;
  host: { busy(): boolean; session(): { rounds: { rounds: readonly unknown[] } } };
  /** Ausgang der letzten Auflösung; der Statusbefehl fragt selbst keinen Server. */
  endpointState: "unknown" | "resolved" | "none";
  /** Die Anbieter-API ohne Logbuch-Eintrag. */
  cliApi(): LingoTunerApi;
  /** Text einer Notiz ohne Frontmatter, `null` wenn sie sich nicht lesen lässt. */
  noteBody(path: string): Promise<string | null>;
  savePreset(name: string, dials: Dials): { replaced: boolean; saved: Promise<void> };
  deletePreset(name: string): Promise<void>;
}

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const dialText = (d: Dials): string => DIMENSIONS.map((k) => `${k} ${d[k]}`).join(", ");
const quoted = (s: string): string => `"${cliStateText(s).slice(0, 60)}"`;

const DIAL_ENDS: Record<keyof Dials, string> = {
  directness: "-2 direct to 2 indirect",
  context: "-2 low context (everything said) to 2 high context (much implied)",
  social: "-2 matter-of-fact to 2 attentive to social nuances",
  semantics: "-2 literal to 2 figurative",
};

const dialParams = (unset: string): CliParamSpec[] =>
  DIMENSIONS.map((d) => ({ name: d, value: "<-2..2>", description: `Dial ${d}: a whole number, ${DIAL_ENDS[d]}. ${unset}` }));

/** Die genannten Regler; die übrigen aus `base`. `null`, wenn keiner genannt ist. Außerhalb von -2..2 und leer ist `usage`. */
function dialsOf(values: CliCall["values"], base: Dials): Dials | null {
  const given = DIMENSIONS.filter((d) => values[d] !== undefined);
  if (given.length === 0) return null;
  const out: Dials = { ...base };
  for (const d of given) out[d] = cliNumberParam(values, d, { fallback: 0, min: -2, max: 2, whole: true }) as Level;
  return out;
}

/** Ein genannter, aber leerer Wert wird nicht still übergangen. */
function nonEmpty(values: CliCall["values"], name: string): string | undefined {
  const v = values[name];
  if (v !== undefined && v.trim() === "") throw new CliActionError("usage", `parameter "${name}" is empty`);
  return v;
}

const builtinName = (id: string): string => LINGOTUNER_STRINGS_EN[`preset.${id}`] ?? id;

function presetRow(p: Preset): { id: string; name: string; builtin: boolean; dials: Dials } {
  return { id: p.id, name: p.label ?? builtinName(p.id), builtin: p.label === null, dials: { ...p.dials } };
}

function listPresets(host: LingotunerCliHost, call: CliCall): CliOutcome {
  const limit = cliNumberParam(call.values, "limit", { fallback: DEFAULT_LIMIT, min: 1, whole: true });
  const all = allPresets(host.settings);
  const own = all.filter((p) => p.label !== null).length;
  const items = all.slice(0, limit).map(presetRow);
  return {
    summary: `${count(all.length - own, "built-in preset")} and ${count(own, "own preset")}.`,
    effect: "none",
    details: [
      ...items.map((i) => `${i.id} (${i.builtin ? "built-in" : "own"}, ${i.name}): ${dialText(i.dials)}`),
      ...(all.length > items.length ? [`${all.length - items.length} more not shown (limit=${limit})`] : []),
    ],
    data: { total: all.length, own, truncated: all.length > items.length, items },
  };
}

// ── Endpunkt ───────────────────────────────────────────────────────────────────────────────────────

/** Gründe des Managers, die eine Antwort nennen darf. Der Manager ist ein fremdes Plugin: Ein anderes Wort von dort wird nicht wiederholt. */
const REASONS: Readonly<Record<string, string>> = {
  "no-endpoint": "the LLM Endpoint Manager offers no endpoint for chat",
  "not-found": "the chosen endpoint does not exist any more",
  disabled: "the chosen endpoint is switched off",
  "secret-missing": "the key of the chosen endpoint is missing in the keychain",
  unreachable: "the LLM Endpoint Manager did not answer",
};

const reasonOf = (r: EndpointSourceResult): string | undefined =>
  r.reason !== undefined && Object.prototype.hasOwnProperty.call(REASONS, r.reason) ? r.reason : undefined;

/** Warum die Auflösung kein Ziel ergab, in eigenen Worten: ohne Adresse und ohne Schlüssel. */
function whyNoEndpoint(host: LingotunerCliHost, r: EndpointSourceResult): { code: string; text: string } {
  if (r.kind === "manager") {
    const code = reasonOf(r) ?? "no-endpoint";
    return { code, text: `${REASONS[code]} (${code})` };
  }
  return host.settings.endpoints.some((e) => e.url.trim() !== "")
    ? { code: "unreachable", text: "none of the endpoints in the settings of the plugin answers" }
    : { code: "no-endpoint", text: "no endpoint is set up in the settings of the plugin" };
}

const modelName = (model: string): string | undefined => (model === "" ? undefined : cliStateText(model));

/** `work` höchstens `ms` lang; danach `failed`. Fremde Fehlertexte gehen nicht in die Antwort (sie können die Adresse tragen). */
async function bounded<T>(what: string, ms: number, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let r: Awaited<ReturnType<typeof withTimeout<T>>>;
  try {
    r = await withTimeout(work(controller.signal), ms, realClock);
  } catch (e) {
    if (e instanceof CliActionError) throw e;
    console.warn(`LingoTuner: CLI ${what} failed`, e);
    throw new CliActionError("failed", `${what} failed with an unexpected error`, "The developer console of Obsidian has the details.");
  }
  if (r.timedOut) {
    controller.abort();
    throw new CliActionError("failed", `${what} did not finish within ${ms / 1000} s and was given up`, "Try lingotuner:connection-test, a shorter text or a faster model.");
  }
  return r.value;
}

async function connectionTest(host: LingotunerCliHost): Promise<CliOutcome> {
  return bounded("the connection test", CHECK_TIMEOUT_MS, async () => {
    const r = await host.llm.resolve({ force: true });
    const source = r.kind === "manager" ? "endpoint-manager" : "own-list";
    const from = r.kind === "manager" ? "from the LLM Endpoint Manager" : "from the list in the settings of the plugin";
    if (r.config === null) {
      const why = whyNoEndpoint(host, r);
      return { summary: `No endpoint answers: ${why.text}.`, effect: "none", data: { reachable: false, source, reason: why.code } };
    }
    const list = await host.llm.models({ force: true });
    const model = modelName(r.model);
    // Eine Wahl, die der Manager nicht liefern konnte, fällt auf „Automatisch“ zurück: das gehört in die Antwort.
    const skipped = reasonOf(r);
    return {
      summary: list.reachable
        ? `The endpoint ${from} answers and lists ${count(list.models.length, "model")}; the next run would use ${model ?? "the model the server picks"}.`
        : `The endpoint ${from} does not answer.`,
      effect: "none",
      details: skipped === undefined ? [] : [`the endpoint chosen in LingoTuner was skipped, the automatic one is used: ${REASONS[skipped]} (${skipped})`],
      data: {
        reachable: list.reachable, source, models: list.models.length,
        ...(model === undefined ? {} : { model }),
        ...(skipped === undefined ? {} : { chosen_skipped: skipped }),
      },
    };
  });
}

// ── tune ───────────────────────────────────────────────────────────────────────────────────────────

function failureText(e: TuneError): string {
  switch (e.kind) {
    case "http": return `the endpoint answered with HTTP status ${e.status}`;
    case "network": return "the endpoint could not be reached";
    case "cors-suspected": return "the endpoint answers the check but not the chat request (a local server without CORS headers does that)";
    case "transport-missing": return "the endpoint needs a transport LingoTuner does not provide";
    case "thought-only": return "the model returned only reasoning and no text";
    case "empty": return "the model returned no text";
    case "aborted": return "the run was aborted";
    case "timeout": return `the model did not answer within ${e.seconds} s`;
    case "shortcut": return `the Apple shortcut transport failed (${e.reason})`;
  }
}

interface TuneRequest {
  given: { text: string } | { path: string };
  dials: Dials;
  preset: Preset | undefined;
  note: string;
}

/** Alles, was ohne Server entscheidbar ist: genau eine Quelle, Voreinstellung oder Regler, und etwas zu tun. */
function tuneRequest(host: LingotunerCliHost, call: CliCall): TuneRequest {
  const text = nonEmpty(call.values, "input");
  const target = call.target;
  if ((text !== undefined) === (target !== null)) throw new CliActionError("usage", "give exactly one source: input=, path= or file=");
  const wanted = nonEmpty(call.values, "preset");
  const note = nonEmpty(call.values, "note") ?? "";
  const own = dialsOf(call.values, NEUTRAL);
  if (wanted !== undefined && own !== null) throw new CliActionError("usage", "give either preset= or dials, not both");
  let preset: Preset | undefined;
  if (wanted !== undefined) {
    preset = findPreset(allPresets(host.settings), wanted);
    if (preset === undefined) throw new CliActionError("not-found", `no preset ${quoted(wanted)}`, "lingotuner:presets lists the presets.");
  }
  const dials = preset?.dials ?? own ?? NEUTRAL;
  if (isNoop(dials, note)) {
    throw new CliActionError("usage", "nothing to do: all dials are neutral and there is no note", "Give preset=, a dial other than 0, or note=.");
  }
  if (target === null) return { given: { text: text ?? "" }, dials, preset, note };
  if (target.kind !== "file" || target.file.extension !== "md") throw new CliActionError("usage", "the source has to be a note (a Markdown file)");
  return { given: { path: target.file.path }, dials, preset, note };
}

async function sourceText(host: LingotunerCliHost, given: TuneRequest["given"]): Promise<string> {
  if ("text" in given) return given.text;
  const body = await host.noteBody(given.path);
  if (body === null) throw new CliActionError("failed", `the note ${given.path} could not be read`);
  if (body.trim() === "") throw new CliActionError("refused", `the note ${given.path} has no text below its properties`);
  return body;
}

async function tune(host: LingotunerCliHost, call: CliCall): Promise<CliOutcome> {
  const req = tuneRequest(host, call);
  const text = await sourceText(host, req.given);
  const result = await bounded("the tuning run", TUNE_TIMEOUT_MS, async (signal) => {
    // Vorab auflösen: ohne Endpunkt zeigte der Lauf eine Meldung im Fenster und nennte keinen Grund.
    const r = await host.llm.resolve();
    if (r.config === null) {
      const why = whyNoEndpoint(host, r);
      throw new CliActionError(why.code === "unreachable" ? "failed" : "not-found", `no endpoint: ${why.text}`, "lingotuner:connection-test checks the endpoint.");
    }
    return host.cliApi().tune(text, req.dials, { note: req.note, signal });
  });
  if (!result.ok) {
    if (result.reason !== "failed") throw new CliActionError("failed", `the run was rejected (${result.reason})`);
    throw new CliActionError("failed", failureText(result.error), "lingotuner:connection-test checks the endpoint.");
  }
  const model = modelName(host.llm.source().model);
  const from = "path" in req.given ? req.given.path : "the given text";
  const how = req.preset !== undefined ? `preset ${req.preset.id}` : isNoop(req.dials, "") ? "the note only" : dialText(req.dials);
  const logbook = host.settings.logbookEnabled ? " The logbook is on, but a run at the command line adds no entry." : "";
  const cut = result.truncated ? " The answer was cut off at the token limit." : "";
  return {
    summary: `Tuned ${from} with ${how}${model === undefined ? "" : `, model ${model}`}: ${count(result.text.length, "character")}; no note was changed.${cut}${logbook}`,
    effect: "none",
    details: result.text.split("\n"),
    data: {
      source: "path" in req.given ? "note" : "text",
      ...("path" in req.given ? { path: req.given.path } : {}),
      ...(req.preset === undefined ? {} : { preset: req.preset.id }),
      dials: { ...req.dials },
      with_note: req.note !== "",
      ...(model === undefined ? {} : { model }),
      truncated: result.truncated,
      logbook_written: false,
      text: result.text,
    },
  };
}

// ── Voreinstellungen ───────────────────────────────────────────────────────────────────────────────

function savePlanOf(host: LingotunerCliHost, call: CliCall): PresetSavePlan {
  const name = call.values.name ?? "";
  if (name.trim() === "") throw new CliActionError("usage", `parameter "name" is empty`);
  // Das Namensfeld der Oberfläche ist einzeilig.
  if (/[\r\n\t]/.test(name)) throw new CliActionError("usage", "a preset name is one line of text");
  const current = host.settings.lastDials;
  return planPresetSave(host.settings.userPresets, name, dialsOf(call.values, current) ?? current);
}

function saveOutcome(plan: PresetSavePlan, dry: boolean): CliOutcome {
  const verb = plan.replaced ? (dry ? "Would replace" : "Replaced") : (dry ? "Would save" : "Saved");
  return {
    summary: plan.change ? `${verb} the preset ${quoted(plan.name)} (${plan.id}): ${dialText(plan.dials)}.` : `The preset ${quoted(plan.name)} is already saved with these dials.`,
    effect: plan.change ? "changed" : "unchanged",
    data: { id: plan.id, name: plan.name, dials: plan.dials, replaced: plan.replaced },
  };
}

async function savePreset(host: LingotunerCliHost, call: CliCall): Promise<CliOutcome> {
  const plan = savePlanOf(host, call);
  if (plan.change) await host.savePreset(plan.name, plan.dials).saved;
  return saveOutcome(plan, false);
}

type Deletion = Extract<PresetDeletePlan, { kind: "delete" }>;

function deletePlanOf(host: LingotunerCliHost, call: CliCall): Deletion {
  const wanted = call.values.id ?? "";
  if (wanted.trim() === "") throw new CliActionError("usage", `parameter "id" is empty`);
  const plan = planPresetDelete(host.settings.userPresets, wanted);
  if (plan.kind === "builtin") throw new CliActionError("refused", `${plan.id} is a built-in preset and cannot be deleted`);
  if (plan.kind === "ambiguous") {
    throw new CliActionError("usage", `${quoted(wanted)} fits ${plan.names.length} own presets`, `Give the name of one: ${plan.names.map(quoted).join(", ")}.`);
  }
  if (plan.kind === "missing") throw new CliActionError("not-found", `no own preset ${quoted(wanted)}`, "lingotuner:presets lists the presets.");
  return plan;
}

function deleteOutcome(plan: Deletion, dry: boolean): CliOutcome {
  return {
    summary: `${dry ? "Would delete" : "Deleted"} the own preset ${quoted(plan.name)} (${plan.id}): ${dialText(plan.dials)}.`,
    effect: "changed",
    data: { id: plan.id, name: plan.name, dials: plan.dials, entries: plan.entries },
  };
}

async function deletePreset(host: LingotunerCliHost, call: CliCall): Promise<CliOutcome> {
  const plan = deletePlanOf(host, call);
  await host.deletePreset(plan.name);
  return deleteOutcome(plan, false);
}

export function lingotunerCliActions(host: LingotunerCliHost): CliAction[] {
  return [
    {
      name: "presets",
      description: "List the built-in and own presets: id, name and the four dial values. Writes nothing.",
      writes: false,
      params: [{ name: "limit", value: "<n>", description: `At most this many presets (default ${DEFAULT_LIMIT}).` }],
      run: (call) => listPresets(host, call),
    },
    {
      name: "preset-save",
      description: "Save an own preset under a name, or replace the one of the same name (case does not count), like \"Save as preset\" in the panel. Dials not given are taken from the sliders of the panel as they stand. Writes the settings of the plugin; no note is touched.",
      writes: true,
      stateOnly: true,
      dryRun: true,
      params: [
        { name: "name", value: "<name>", description: "Name of the preset.", required: true },
        ...dialParams("Left out: the slider of the panel."),
      ],
      preview: (call) => saveOutcome(savePlanOf(host, call), true),
      run: (call) => savePreset(host, call),
    },
    {
      name: "preset-delete",
      description: "Delete an own preset, given by its name or id, like the delete button in the settings (which asks no question either). Built-in presets stay. Writes the settings of the plugin; no note is touched.",
      writes: true,
      stateOnly: true,
      dryRun: true,
      params: [{ name: "id", value: "<id|name>", description: "The own preset: its name (case does not count) or its id.", required: true }],
      preview: (call) => deleteOutcome(deletePlanOf(host, call), true),
      run: (call) => deletePreset(host, call),
    },
    {
      name: "connection-test",
      description: `Check the endpoint the next run would use, resolved the same way as a run: whether it answers, how many models it lists and which model would be used. Asks the model server (with its stored key); never prints an address or a key. Writes no file. Gives up after ${CHECK_TIMEOUT_MS / 1000} s.`,
      writes: false,
      run: () => connectionTest(host),
    },
    {
      name: "tune",
      description: `Rewrite a text (input=) or the body of a note (path= or file=) with a preset or dials through the language model, the same run as the panel, and answer with the result. No note is changed and no logbook entry is added; taking a result into a note stays in the panel. The text goes to the endpoint of the plugin, and the call is reported to LLM Lab if that plugin is installed. Waits up to ${TUNE_TIMEOUT_MS / 1000} s and then ends with an error.`,
      writes: false,
      scope: ["path", "file"],
      params: [
        // Nicht `text=`: Ohne `format=` liest das Obsidian-CLI einen Parameter namens `text` oder `json` als Kurzform von `format=` und verwirft ihn (gemessen 2026-12-04, Obsidian 1.16.0).
        { name: "input", value: "<text>", description: "The text to rewrite (instead of path= or file=)." },
        { name: "preset", value: "<id|name>", description: "A preset by id or name (instead of single dials)." },
        ...dialParams("Left out: 0 (neutral); the sliders of the panel are not read."),
        { name: "note", value: "<text>", description: "A free remark for this run, like the remark field of the panel." },
      ],
      run: (call) => tune(host, call),
    },
  ];
}

/** Was der Statusbefehl zeigt: Regler, Schalter, Zähler und Ordner. Nie Adresse oder Schlüssel eines Endpunkts, nie Systemprompt oder Texte. Er fragt keinen Server:
 *  `endpoint` ist der Ausgang der letzten Auflösung. */
export function lingotunerCliState(host: LingotunerCliHost): Record<string, unknown> {
  const s = host.settings;
  const model = host.endpointState === "resolved" ? modelName(host.llm.source().model) : undefined;
  return {
    endpoint: host.endpointState,
    ...(model === undefined ? {} : { model }),
    ...Object.fromEntries(DIMENSIONS.map((d) => [d, s.lastDials[d]])),
    preset: cliStateText(presetFor(s.lastDials, allPresets(s)) ?? "custom"),
    own_presets: s.userPresets.length,
    running: host.host.busy(),
    rounds: host.host.session().rounds.rounds.length,
    own_system_prompt: s.systemPrompt.trim() !== "",
    override_folder: cliStateText(s.overrideFolder),
    logbook: s.logbookEnabled,
    logbook_folder: cliStateText(s.logbookFolder),
    new_note_folder: cliStateText(s.newNoteFolder),
    status_bar: s.showStatusBar,
  };
}

export function registerLingotunerCli(plugin: Plugin, host: LingotunerCliHost): CliRegistration {
  return registerCliActions(plugin, lingotunerCliActions(host), { state: () => lingotunerCliState(host) });
}
