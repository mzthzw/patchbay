// What an agent may do in one platform, as the page changes it: the settings after a change, and what the table shows
// until the server has worked it out again. The nearest setting wins: call, kind of record, effect, the whole platform.
import type { Access, Allow, Blueprint, CallUse, PlatformUse, Step } from "../../../src/blueprint/types.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import { may } from "../../../src/runtime/access.ts";
import type { AccessTree, OneCall } from "../data/api.ts";
import { diff } from "./patch.ts";

/** One place in the table. Neither record nor call: every kind of record. */
export interface Cell { effect: Effect; record?: string | undefined; call?: string | undefined }
/** A call that has a setting of its own: the name it is written by, and what it is about. */
export interface Own { key: string; record: string; effect: Effect }
export type Is = Allow | "mixed" | "none";
export interface Count { calls: number; yes: number; ask: number; no: number }

type Of<T> = Partial<Record<Effect, T>>;
export const alike = (a: string, b: string) => plain(a) === plain(b);
const plain = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, ""), obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), full = (o: object) => Object.keys(o).length > 0;
export const isOf = (c: Count | undefined): Is => !c || !c.calls ? "none" : c.yes === c.calls ? "yes" : c.ask === c.calls ? "ask" : c.no === c.calls ? "no" : "mixed";
/** The next one round, for a press. Out of a mixture it asks first. */
export const after = (is: Is): Allow => is === "yes" ? "ask" : is === "ask" ? "no" : is === "no" ? "yes" : "ask";

/** What is set on a kind of record for one effect, by itself. */
export function setOn(a: Access | undefined, record: string, effect: Effect): Allow | undefined { const v = Object.entries(a?.records ?? {}).find(([k]) => alike(k, record))?.[1]; return obj(v) ? (v as Of<Allow>)[effect] : v as Allow | undefined; }

const tidy = (a: Access): Access => { const out: Access = { ...a }; for (const k of ["usual", "records", "calls"] as const) if (out[k] && !full(out[k])) delete out[k]; return out; };
const bare = (v: Allow | CallUse): CallUse | undefined => { if (!obj(v)) return undefined; const { allow: _, ...rest } = v as CallUse; return full(rest) ? rest : undefined; };

/** The settings after these cells were set, or put back to what stands above them where `to` is null. What is nearer than a cell gives way to it. */
export function put(a: Access | undefined, cells: Cell[], to: Allow | null, own: Own[], effectsOf: (record: string) => Effect[], /** Every kind of record and call gives way too. */ all = false): Access {
  const out: Access = { ...a, usual: { ...a?.usual }, records: { ...a?.records }, calls: { ...a?.calls } }, usual = out.usual!, records = out.records as Record<string, Allow | Of<Allow>>, calls = out.calls!;
  const free = (hit: (o: Own) => boolean) => { for (const o of own) if (calls[o.key] !== undefined && hit(o)) { const rest = bare(calls[o.key]!); if (rest) calls[o.key] = rest; else delete calls[o.key]; } };
  const onRecord = (record: string, effect: Effect, is: Allow | null) => {
    const key = Object.keys(records).find((k) => alike(k, record)) ?? record, was = records[key], next: Of<Allow> = typeof was === "string" ? Object.fromEntries(effectsOf(record).map((e) => [e, was])) : { ...was };
    if (is) next[effect] = is; else delete next[effect]; if (full(next)) records[key] = next; else delete records[key];
  };
  for (const c of cells) {
    if (c.call) { const was = calls[c.call], rest = was === undefined ? undefined : bare(was); if (to) calls[c.call] = rest ? { ...rest, allow: to } : to; else if (rest) calls[c.call] = rest; else delete calls[c.call]; }
    else if (c.record !== undefined) { onRecord(c.record, c.effect, to); free((o) => o.effect === c.effect && alike(o.record, c.record!)); }
    else { if (to) usual[c.effect] = to; else delete usual[c.effect]; if (all) { for (const r of Object.keys(records)) if (setOn(out, r, c.effect)) onRecord(r, c.effect, null); free((o) => o.effect === c.effect); } }
  }
  return tidy(out);
}
/** The whole of a platform at once. "read" takes back whatever turned on more than reading. */
export function whole(a: Access | undefined, is: "read" | "write" | "none", own: Own[]): Access {
  if (is === "write") { const { all: _, ...rest } = a ?? {}; return tidy(rest); }
  if (is === "none") return tidy({ ...a, all: "none" });
  const out: Access = { ...a, all: "read", usual: { ...a?.usual }, records: { ...a?.records }, calls: { ...a?.calls } }, usual = out.usual!, records = out.records as Record<string, Allow | Of<Allow>>, calls = out.calls!;
  for (const [e, v] of Object.entries(usual)) if (e !== "read" && v !== "no") delete usual[e as Effect];
  for (const [r, v] of Object.entries(records)) { if (v === "no") continue; const next: Of<Allow> = typeof v === "string" ? { read: v } : Object.fromEntries(Object.entries(v).filter(([e, x]) => e === "read" || x === "no")); if (full(next)) records[r] = next; else delete records[r]; }
  for (const o of own) { const v = calls[o.key]; if (v === undefined || o.effect === "read") continue; const allow = obj(v) ? (v as CallUse).allow : v; if (!allow || allow === "no") continue; const rest = bare(v); if (rest) calls[o.key] = rest; else delete calls[o.key]; }
  return tidy(out);
}
/** One call's limits: when, how often, for whom, what it sees and sends. */
export function limit(a: Access | undefined, call: string, more: Partial<Record<keyof CallUse, unknown>>): Access {
  const was = a?.calls?.[call], next: Record<string, unknown> = { ...(obj(was) ? was : was ? { allow: was } : {}), ...more };
  for (const [k, v] of Object.entries(next)) { if (obj(v)) { const kept = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && !(Array.isArray(x) && !x.length) && !(obj(x) && !full(x)))); if (full(kept)) next[k] = kept; else delete next[k]; } else if (v === undefined || v === "" || (Array.isArray(v) && !v.length)) delete next[k]; }
  const calls = { ...a?.calls }, keys = Object.keys(next); if (!keys.length) delete calls[call]; else calls[call] = keys.length === 1 && next.allow ? next.allow as Allow : next as CallUse; return tidy({ ...a, calls });
}
/** The change to the agent that makes a platform's settings these. */
export const patchTo = (platform: string, from: Access | undefined, to: Access) => ({ platforms: { [platform]: { access: full(to) ? from ? diff(from, to) : to : null } } });

export interface Done { cells: Cell[]; to: Allow | null }
/** The table as it will be, from what was just set, for the moment until the server answers. */
export function guess(tree: AccessTree, access: Access | undefined, done: Done[]): AccessTree {
  if (!done.length) return tree; const effects = { ...tree.effects }, put = new Map<string, Of<Allow>>(), rest: Of<Allow> = {}; let any = false;
  for (const { cells, to } of done) if (to) for (const c of cells) if (!c.call) { any = true; if (c.record !== undefined) { const k = plain(c.record); put.set(k, { ...put.get(k), [c.effect]: to }); } else { rest[c.effect] = to; if (effects[c.effect]) effects[c.effect] = { ...effects[c.effect]!, may: to, set: true }; } }
  if (!any) return tree;
  return { ...tree, effects, records: tree.records.map((r) => { const mine = put.get(plain(r.record)); let next: Of<Count> | undefined; for (const e of Object.keys(r.effects) as Effect[]) { const to = mine?.[e] ?? (rest[e] && !setOn(access, r.record, e) ? rest[e] : undefined), n = r.effects[e]!.calls; if (to && isOf(r.effects[e]) !== to) (next ??= { ...r.effects })[e] = { calls: n, yes: 0, ask: 0, no: 0, [to]: n } as Count; } return next ? { ...r, effects: next as typeof r.effects } : r; }) };
}
/** The same for one call. */
export function guessCall(c: OneCall, record: string, access: Access | undefined, done: Done[]): Allow {
  let is = c.may.go; const own = typeof c.set === "string" || !!c.set?.allow;
  for (const { cells, to } of done) if (to) for (const x of cells) if (x.call ? x.call === c.id : x.effect === c.effect && (x.record !== undefined ? alike(x.record, record) : !own && !setOn(access, record, c.effect))) is = to; return is;
}

export type Stance = "nothing" | "read" | "ask" | "free";
const callsIn = (steps: Step[]): string[] => steps.flatMap((s) => "call" in s ? [s.call] : "do" in s ? callsIn(s.do) : []);
const EFFECTS: Effect[] = ["read", "create", "change", "delete", "send", "money", "access"], EVERY = () => true;
/** What holds for one effect in a platform as a whole, before any action, kind of record or call that is set by itself. */
export function general(b: Blueprint, use: PlatformUse, effect: Effect): Allow {
  const { records: _, calls: _c, ...outer } = use.access ?? {}; return may({ ...b, platforms: [{ ...use, access: outer }], rules: { ...b.rules, never: [] } }, { id: `${use.id}.any.any`, record: "", effect } as never, { platform: use.alias ?? use.id }).go;
}
/** Something in a platform that is ruled otherwise than the platform as a whole. */
export interface But { by: "action" | "record" | "call"; name: string; effect: Effect; is: Allow }
export interface Ruled { is: Stance; buts: But[] }
/** What a platform comes to. The board, the list of platforms and the grid of rules all read this one. Undefined until it is known what a call that is set by itself does. */
export function ruled(b: Blueprint, use: PlatformUse, of: (call: string) => { effect: Effect; record?: string } | null | undefined, /** Whether the platform has calls that do this. */ has: (e: Effect) => boolean = EVERY): Ruled | undefined {
  const here = use.alias ?? use.id, on = EFFECTS.filter(has), all = Object.fromEntries(on.map((e) => [e, general(b, use, e)])) as Of<Allow>, buts: But[] = [], { records, calls } = use.access ?? {};
  const but = (by: But["by"], name: string, effect: Effect, is: Allow) => { if (is !== (all[effect] ?? general(b, use, effect)) && !buts.some((x) => x.by === by && x.name === name && x.effect === effect)) buts.push({ by, name, effect, is }); };
  for (const [r, v] of Object.entries(records ?? {})) for (const [e, is] of typeof v === "string" ? on.map((e) => [e, v] as const) : Object.entries(v) as [Effect, Allow][]) but("record", r, e, is);
  for (const [k, v] of Object.entries(calls ?? {})) { const is = typeof v === "string" ? v : v.allow; if (!is) continue; const c = of(k); if (!c) { if (is === "no") continue; return undefined; } but("call", k, c.effect, is); }
  for (const t of b.tools) if (t.ask !== undefined) for (const k of callsIn(t.steps)) if (k.startsWith(here + ".") || k.startsWith(use.id + ".")) {
    const c = of(k); if (!c) { if (t.ask === "never") return undefined; continue; } const op = { id: k.startsWith(here + ".") ? use.id + k.slice(here.length) : k, record: c.record ?? "", effect: c.effect } as never, is = may(b, op, { platform: here, tool: t }).go; if (is !== may(b, op, { platform: here }).go) but("action", t.name, c.effect, is);
  }
  const runs = Object.entries(all).filter(([, is]) => is !== "no"), writes = runs.filter(([e]) => e !== "read");
  return { buts, is: writes.some(([, is]) => is === "yes") ? "free" : writes.length || buts.some((x) => x.effect !== "read" && x.is === "ask") ? "ask" : runs.length || buts.some((x) => x.effect === "read" && x.is !== "no") ? "read" : "nothing" };
}
/** The writes that go ahead by themselves where the platform as a whole asks: by name, each once. */
export const unasked = (r: Ruled): But[] => r.is === "free" ? [] : r.buts.filter((x, i, all) => x.is === "yes" && x.effect !== "read" && all.findIndex((y) => y.is === "yes" && y.effect !== "read" && y.by === x.by && y.name === x.name) === i);
