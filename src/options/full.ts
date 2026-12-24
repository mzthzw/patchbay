// An agent with every setting filled in, and what its model is told of them. Both go with an agent when it is written out,
// so this file and the ones it uses reach for nothing outside src/options but the small language in src/runtime/values.ts.
import type { Blueprint } from "../blueprint/types.ts";
import { evaluate } from "../runtime/values.ts";
import { options } from "./index.ts";
import { said } from "./kinds.ts";
import { parts, placed, spots } from "./paths.ts";
import type { House, Option, View } from "./types.ts";

/** Parts of agent.yaml that hold settings and nothing else. Everything else is the engine's own, with its own usual values. */
export const PLACES = ["answers", "people", "calls", "approvals", "limits", "work", "privacy", "records", "release", "testing"];
/** Kept in a part of its own, so that its usual value has to be filled in for whoever reads it. */
export const ownPlace = (o: Option) => PLACES.includes(parts(o.at)[0]!.key) || /^(fronts|host)\[.*\]\.options\./.test(o.at);

const OPEN = new Set(["whatsapp", "sms", "voice", "widget", "telegram"]), TALK_NOT = new Set(["schedule", "event", "webhook", "file", "nothing", "condition", "agent"]);
const cloud = (id = "") => (/^azure/.test(id) ? "azure" : /^aws/.test(id) ? "aws" : /^gcp/.test(id) ? "gcp" : id === "cloudflare" || id === "vercel" ? id : "own");
/** `does`: the effects of the calls it has, where they are known. Without it, those its rules speak of. */
export function viewOf(b: Blueprint, does?: string[]): View {
  const starts = (b.starts ?? []).map((s) => s.on), fronts = (b.fronts ?? []).map((f) => f.id);
  return {
    does: does ?? [...new Set(["read", ...Object.keys(b.rules?.ask ?? {}), ...(b.reach ?? []).flatMap((r) => r.effects ?? [])])],
    outside: (b as { people?: { from?: string } }).people?.from ? (b as { people?: { from?: string } }).people!.from === "both" : fronts.some((f) => OPEN.has(f)),
    cloud: cloud(b.host?.id), size: b.tools?.length ?? 0, alone: starts.some((s) => TALK_NOT.has(s)), talks: fronts.length > 0 && (!starts.length || starts.some((s) => !TALK_NOT.has(s))),
    has: [...fronts, ...(b.platforms ?? []).map((p) => p.id), ...starts],
  };
}
export const holds = (when: string | undefined, scope: object): boolean => { if (!when) return true; try { return evaluate(when, scope as Record<string, unknown>) === true; } catch { return false; } };
export function usualOf(o: Option, scope: object): { is: unknown; why: string } { return o.usual.or?.find((x) => holds(x.when, scope)) ?? o.usual; }

/** Choices stand inside a sentence, so they begin small. */
const words = (o: Option, v: unknown) => { const s = said(o.value, v); return o.value.is === "choice" ? s.charAt(0).toLowerCase() + s.slice(1) : s; };
const empty = (v: unknown) => v === null || v === undefined;
const KEPT = new WeakMap<object, { house: House | undefined; does: string; full: Blueprint }>();
/**
 * The agent with the company's values and the usual ones where it says nothing itself. What the company has fixed stands
 * over what the agent says. The same agent gives the same object back.
 */
export function full(b: Blueprint, house?: House, does?: string[]): Blueprint {
  const key = does?.join() ?? "-", kept = KEPT.get(b); if (kept && kept.house === house && kept.does === key) return kept.full;
  const view = { ...b, ...viewOf(b, does) }; let out: Blueprint = b;
  for (const o of options()) {
    const set = house?.set?.[o.id], fixed = house?.fixed?.includes(o.id), own = ownPlace(o); if (!own && set === undefined) continue;
    for (const s of spots(b, o.at)) {
      const value = fixed && set !== undefined ? set : s.value ?? set ?? (own ? usualOf(o, view).is : undefined);
      if (!empty(value) && value !== s.value) out = placed(out, s.path, value);
    }
  }
  KEPT.set(b, { house, does: key, full: out }); if (out !== b) KEPT.set(out, { house, does: key, full: out });
  return out;
}

/** What its settings say to the model, a sentence each. Nothing is said of what does not apply to this agent. */
export function told(b: Blueprint, house?: House, does?: string[]): string[] {
  const all = full(b, house, does), scope = { ...all, ...viewOf(b, does) }, out: string[] = [];
  for (const o of options()) if (o.tell && holds(o.when, scope)) {
    const v = spots(all, o.at)[0]?.value; if (empty(v) || Array.isArray(v) && !v.length) continue;
    const s = typeof o.tell === "string" ? o.tell.replace("{value}", () => words(o, v)) : o.tell[typeof v === "boolean" ? (v ? "yes" : "no") : String(v)];
    if (s) out.push(s);
  }
  return out;
}
