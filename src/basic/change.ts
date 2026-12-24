// A change of one part of a sentence, as a merge patch on the blueprint. Lists of named things are patched by name; starts have
// no names, so their list goes whole.
import type { Allow, Blueprint, Memory, Start } from "../blueprint/types.ts";
import type { Flow } from "../flows/types.ts";
import type { Made } from "./sentences.ts";
import type { Patch } from "./types.ts";

export interface Went { b: Blueprint; made: Made }
const under = (path: string[], value: unknown): Patch => path.reduceRight<unknown>((v, k) => ({ [k]: v }), value) as Patch;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export function join(a: Patch, b: Patch): Patch { const out: Patch = { ...a }; for (const [k, v] of Object.entries(b)) out[k] = isObject(out[k]) && isObject(v) ? join(out[k] as Patch, v) : v; return out; }

export function putStart(b: Blueprint, i: number, v: Partial<Start>, flow?: Flow): Patch { const list = (flow?.starts ?? b.starts).map((s, n) => n === i ? { ...s, ...v } : s); return flow ? { flows: { [flow.id]: { starts: list } } } : { starts: list }; }
/** What is remembered has no name either. */
export const putMemory = (b: Blueprint, m: Memory, v: Partial<Memory>): Patch => ({ memory: b.memory!.map((x) => x === m ? { ...x, ...v } : x) });
/** Fronts that stay keep what is set on them. */
export function putFronts(b: Blueprint, ids: string[]): Patch { return { fronts: [...b.fronts.filter((f) => ids.includes(f.id)), ...ids.filter((id) => !b.fronts.some((f) => f.id === id)).map((id) => ({ id }))] }; }
export const putAccess = (platform: string, at: string, v: string): Patch => under(["platforms", platform, "access", ...inPath(at)], v);
/** Ids of calls hold stops of their own, so they are one step. */
const inPath = (at: string) => at.startsWith("calls.") ? ["calls", at.slice(6)] : at.split(".");

/**
 * Whether it asks. Where the nearest setting is on the call, that one is changed, since it would win over any other; where the
 * whole kind is off, this call is turned on by name. Otherwise it is set on the action, so nothing else changes with it.
 */
export function putGo(all: Went[], v: Allow | "over" | { over: number; currency: string }): Patch {
  let out: Patch = {};
  for (const { b, made: m } of all) {
    const now = m.tool?.ask, over = isObject(now) && m.may.level === "tool" ? now as { over: number; currency?: string } : undefined;
    // As it is already: nothing to write.
    if (v === (over ? "over" : m.may.go)) continue;
    const go = v === "over" ? { over: over?.over ?? 100, currency: over?.currency ?? b.rules.spend?.currency ?? "GBP" } : v, call = m.may.level === "call" ? m.may.from.split(".access.calls.")[1] : undefined, was = call === undefined ? undefined : m.use?.access?.calls?.[call];
    const set = (allow: Allow | null) => { out = join(out, under(["platforms", m.name, "access", "calls", call ?? m.op.id], isObject(was) ? { allow } : allow)); };
    if (go === "no") { set("no"); continue; }
    if (call !== undefined && typeof go === "string") { set(go); continue; }
    if (m.may.go === "no") set(typeof go === "string" ? go : null);
    if (!m.tool) { if (m.may.go !== "no") set(typeof go === "string" ? go : "ask"); continue; }
    if (call !== undefined && isObject(go)) set(null);
    out = join(out, { tools: { [m.tool.name]: { ask: typeof go === "string" ? go === "yes" ? "never" : "always" : { over: go.over, field: "input.amount", currency: go.currency } } } });
  }
  return out;
}
