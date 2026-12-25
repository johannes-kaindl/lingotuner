/**
 * Die Obsidian-freie Haelfte von `listing.ts`: Ziel des Modellservers (nur aus `LISTING_LLM_ZIEL`), Durchreicher auf Loopback, Modellstand,
 * die Anfrage des Beispiels (mit den vendorten Bausteinen des Plugins gebaut) und die Pruefung der Antwort.
 *
 * Der Name des Modellrechners darf in keinem Bild, keiner Datei und keinem Log stehen: alles, was ausgegeben oder geschrieben wird,
 * laeuft durch `saeubern`.
 */
import { lookup } from "node:dns/promises";
import { connect, createServer, isIP, type Socket } from "node:net";

import { DEFAULT_REQUEST_SETTINGS, familyFromName, resolveRequestParams, thinkingFor } from "../src/vendor/kit/sampling-profiles";
import { BUILTIN_PRESETS } from "../src/vendor/kit-app/lingotuner/core/dials";
import { MODE } from "../src/vendor/kit-app/lingotuner/core/llm/client";
import { buildMessages } from "../src/vendor/kit-app/lingotuner/core/prompt";

export const MODELL = "qwen/qwen4-35b-a3b";

export interface Ziel { host: string; port: number; /** Kleingeschrieben; keiner davon darf im Fenster, in einer Datei oder im Log stehen. */ geheim: string[] }

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

export async function zielAus(wert: string | undefined): Promise<Ziel> {
  let u: URL | null = null;
  try { u = new URL(wert ?? ""); } catch { /* dieselbe Meldung */ }
  // Die Meldung nennt den Wert bewusst nicht.
  if (!u || u.protocol !== "http:" || u.username || u.password || u.pathname !== "/" || u.search) throw new Error("LISTING_LLM_ZIEL fehlt oder hat nicht die Form http://<rechner>:<port>");
  const host = u.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const geheim = new Set<string>();
  if (!LOOPBACK.has(host)) {
    geheim.add(host);
    if (!isIP(host)) {
      const kurz = host.split(".")[0] ?? "";
      if (kurz.length > 3) geheim.add(kurz);
      for (const a of await lookup(host, { all: true }).catch(() => [])) if (!LOOPBACK.has(a.address)) geheim.add(a.address.toLowerCase());
    }
  }
  return { host, port: Number(u.port || 80), geheim: [...geheim].sort((a, b) => b.length - a.length) };
}

export function saeubern(text: string, geheim: readonly string[]): string {
  return geheim.reduce((t, g) => t.replace(new RegExp(g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "<modellrechner>"), text);
}

export interface Durchreicher { url: string; close(): Promise<void> }

/** Reiner TCP-Durchreicher von einem freien Loopback-Port zum Ziel: Obsidian, `data.json` und die Diagnose sehen nur 127.0.0.1. */
export async function durchreicher(ziel: Pick<Ziel, "host" | "port">): Promise<Durchreicher> {
  const offen = new Set<Socket>();
  const server = createServer((ein) => {
    const aus = connect(ziel.port, ziel.host);
    for (const s of [ein, aus]) {
      offen.add(s);
      // Ein Fehler beendet beide Seiten; die Meldung von Node naennte den Rechner und bleibt deshalb ungeschrieben.
      s.on("error", () => { ein.destroy(); aus.destroy(); });
      s.on("close", () => { offen.delete(s); });
    }
    ein.pipe(aus);
    aus.pipe(ein);
  });
  await new Promise<void>((ok, nein) => { server.once("error", nein); server.listen(0, "127.0.0.1", ok); });
  return {
    url: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
    close: () => new Promise<void>((ok) => { for (const s of offen) s.destroy(); server.close(() => ok()); }),
  };
}

/** Bricht ab, wenn LM Studio das Modell nicht als geladen meldet. `GET /api/v0/models` laedt selbst nichts. */
export async function modellGeladen(basis: string, modell: string = MODELL): Promise<void> {
  let daten: { id: string; state?: string }[];
  try {
    const r = await fetch(`${basis}/api/v0/models`, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    daten = ((await r.json()) as { data: { id: string; state?: string }[] }).data;
  } catch (e) {
    throw new Error(`LM Studio antwortet nicht auf GET /api/v0/models (${(e as Error).message}); Ziel in LISTING_LLM_ZIEL pruefen`);
  }
  const eintrag = daten.find((m) => m.id === modell);
  if (eintrag?.state === "loaded") return;
  const andere = daten.filter((m) => m.state === "loaded").map((m) => m.id);
  throw new Error(`Das Modell ${modell} ist nicht geladen (${eintrag ? `Stand ${eintrag.state}` : "nicht in der Liste"}; geladen: ${andere.join(", ") || "keines"}). Kein Stub, kein Bild.`);
}

/** Der Koerper, den das Plugin fuer das Preset „Maximum clarity“ ohne Anmerkung und mit Werkseinstellungen sendet (englische Oberflaeche). */
export function anfrage(text: string, modell: string = MODELL): Record<string, unknown> {
  const preset = BUILTIN_PRESETS.find((p) => p.id === "clarity");
  if (!preset) throw new Error("Preset clarity fehlt");
  const { params } = resolveRequestParams({ family: familyFromName(modell), mode: MODE, backend: "lmstudio", thinking: thinkingFor(DEFAULT_REQUEST_SETTINGS, MODE), model: modell, stream: true });
  return { ...params, model: modell, messages: buildMessages(text, preset.dials, { lang: "en", note: "" }), stream: true };
}

export interface Antwort { text: string; ersteZeichenMs: number | null; dauerMs: number; abgeschnitten: boolean; denkZeichen: number }

export async function frage(basis: string, text: string): Promise<Antwort> {
  const start = performance.now();
  const r = await fetch(`${basis}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(anfrage(text)), signal: AbortSignal.timeout(240_000) });
  if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
  const aus: Antwort = { text: "", ersteZeichenMs: null, dauerMs: 0, abgeschnitten: false, denkZeichen: 0 };
  let rest = "";
  const dekoder = new TextDecoder();
  for await (const stueck of r.body as unknown as AsyncIterable<Uint8Array>) {
    rest += dekoder.decode(stueck, { stream: true });
    const zeilen = rest.split("\n");
    rest = zeilen.pop() ?? "";
    for (const z of zeilen) {
      if (!z.startsWith("data:") || z.includes("[DONE]")) continue;
      const c = (JSON.parse(z.slice(5)) as { choices?: { delta?: { content?: string; reasoning_content?: string }; finish_reason?: string }[] }).choices?.[0];
      if (c?.delta?.content) { aus.ersteZeichenMs ??= Math.round(performance.now() - start); aus.text += c.delta.content; }
      aus.denkZeichen += c?.delta?.reasoning_content?.length ?? 0;
      if (c?.finish_reason === "length") aus.abgeschnitten = true;
    }
  }
  aus.dauerMs = Math.round(performance.now() - start);
  return aus;
}

/** Was die Bilder behaupten: eine kuerzere, vollstaendige Fassung derselben Bitte. `null` = passt, sonst der Grund. */
export function antwortFehler(original: string, antwort: string, abgeschnitten: boolean): string | null {
  if (antwort.trim() === "") return "leer";
  if (abgeschnitten) return "abgeschnitten";
  const fehlt = ["Sam", "report", "Friday"].filter((w) => !antwort.toLowerCase().includes(w.toLowerCase()));
  if (fehlt.length > 0) return `es fehlt: ${fehlt.join(", ")}`;
  if (antwort.trim().length >= original.trim().length) return `nicht kuerzer (${antwort.trim().length} gegen ${original.trim().length} Zeichen)`;
  if (/was just wondering/i.test(antwort)) return "die Umschweife stehen noch da";
  return null;
}
