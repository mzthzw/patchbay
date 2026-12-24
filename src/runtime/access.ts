// What an agent may do with one call, and the setting that says so. Every part that needs the answer asks here: the running
// agent, the list of tools the model is given, the checker, the page and every output. The nearest setting wins: the call,
// the tool it is in, its kind of record, its effect, the platform, then the rules. Three things are above all of them and
// can only narrow: `rules.never`, what a company has fixed for all its agents, and the reach for calls it finds by itself.
import type { Access, Allow, Blueprint, CallUse, PlatformUse, Rules, Tool } from "../blueprint/types.ts";
import type { Effect, Operation, Shape } from "../catalogue/types.ts";
import { isObject } from "./calls.ts";
import type { Person } from "./ports.ts";
import { forbidden, inReach, matches } from "./rules.ts";
import { evaluate, type Scope } from "./values.ts";

export type Level = "call" | "tool" | "record" | "effect" | "platform" | "rules" | "never" | "reach" | "house" | "person";
export interface May {
  go: Allow;
  level: Level;
  /** Where in the blueprint: "platforms.xero.access.records.Invoice.create". Empty where nothing is said and the usual holds. */
  from: string;
  /** In plain words: "Xero is set to read only". */
  says: string;
  when?: string; most?: NonNullable<CallUse["most"]>; who?: string[]; see?: NonNullable<CallUse["see"]>; send?: NonNullable<CallUse["send"]>;
}
/** What a company has fixed for all its agents. It is held to beside the agent's own settings, and the stricter of the two stands. */
export interface Fixed { ask?: Rules["ask"]; never?: string[]; access?: Record<string, Access> }
export interface How {
  /** The name the platform goes by here, where one is connected twice. */
  platform?: string;
  /** The tool the call is part of. Absent: a call the agent found by itself, or a look at the setting alone. */
  tool?: Pick<Tool, "name" | "ask">;
  /** Values for a tool that asks over an amount. */
  scope?: Scope;
  /** The agent found the call by itself, so it must be within its reach. */
  found?: boolean;
  person?: Pick<Person, "groups"> | undefined;
  fixed?: Fixed;
}
export type Asked = Pick<Operation, "id" | "effect" | "record"> & { alias?: string; /** What it does is not known, as with a tool of somebody's MCP server. It asks, whatever its effect is taken to be. */ unsure?: boolean };
type Of = Pick<Blueprint, "platforms" | "rules"> & Partial<Pick<Blueprint, "reach">>;

const ORDER: Allow[] = ["yes", "ask", "no"];
export const stricter = (a: Allow, b: Allow): Allow => (ORDER.indexOf(a) >= ORDER.indexOf(b) ? a : b);
const DOING: Record<Effect, string> = { read: "reading", create: "creating", change: "changing", delete: "deleting", send: "sending", money: "moving money", access: "changing access" };
const IS: Record<Allow, string> = { yes: "goes ahead", ask: "asks first", no: "is off" };

/** The names a call may be written by: its id, the same with the platform's name here, and the vendor's own name for it. */
export function namesOf(op: Pick<Asked, "id" | "alias">, use?: Pick<PlatformUse, "id" | "alias">): string[] {
  const dot = op.id.indexOf("."), home = op.id.slice(0, dot), rest = op.id.slice(dot + 1);
  const heads = use?.alias && use.alias !== home ? [home, use.alias] : [home];
  return heads.flatMap((h) => [`${h}.${rest}`, ...(op.alias ? [`${h}.${op.alias}`] : [])]);
}
export function useOf(platforms: PlatformUse[], op: Pick<Asked, "id">, name?: string): PlatformUse | undefined {
  const home = op.id.slice(0, op.id.indexOf("."));
  return (name !== undefined ? platforms.find((p) => (p.alias ?? p.id) === name && p.id === home) : undefined) ?? (name === undefined || name === home ? platforms.find((p) => p.id === home) : undefined);
}

interface Said { is: Allow | "on"; level: Level; at: string }
/** What one platform's access says of a call, nearest first, with the limits that go with it. */
function said(access: Access | undefined, op: Asked, names: string[], at: string): { allow: Said[]; limits: Pick<May, "when" | "most" | "who" | "see" | "send"> } {
  const allow: Said[] = [], limits: Pick<May, "when" | "most" | "who" | "see" | "send"> = {};
  if (!access) return { allow, limits };
  // The more of the id is written out, the nearer. Of two as near, the stricter comes first.
  const near = Object.entries(access.calls ?? {}).filter(([k]) => names.some((n) => matches(k.trim(), n)))
    .map(([key, v]) => ({ key, use: (isObject(v) ? v : { allow: v }) as CallUse, near: key.includes("*") ? key.replace(/\*/g, "").length : Infinity }))
    .sort((a, b) => (a.near === b.near ? 0 : b.near - a.near) || ORDER.indexOf(b.use.allow ?? "yes") - ORDER.indexOf(a.use.allow ?? "yes"));
  for (const { key, use } of near) {
    if (use.allow) allow.push({ is: use.allow, level: "call", at: `${at}.calls.${key}` });
    for (const k of ["when", "most", "who", "see", "send"] as const) if (use[k] !== undefined && limits[k] === undefined) limits[k] = use[k] as never;
  }
  const kind = op.record.toLowerCase().replace(/[^a-z\d]/g, "");
  for (const [name, v] of Object.entries(access.records ?? {})) {
    if (name.toLowerCase().replace(/[^a-z\d]/g, "") !== kind) continue;
    const is = isObject(v) ? (v as Partial<Record<Effect, Allow>>)[op.effect] : v;
    if (is) allow.push({ is: is as Allow, level: "record", at: `${at}.records.${name}${isObject(v) ? `.${op.effect}` : ""}` });
  }
  const usual = access.usual?.[op.effect];
  if (usual) allow.push({ is: usual, level: "effect", at: `${at}.usual.${op.effect}` });
  if (access.all) allow.push({ is: access.all === "none" || (access.all === "read" && op.effect !== "read") ? "no" : "on", level: "platform", at: `${at}.all` });
  return { allow, limits };
}

/** Whether an agent may make a call, and which setting says so. */
export function may(b: Of, op: Asked, how: How = {}): May {
  const use = useOf(b.platforms, op, how.platform), here = use ? use.alias ?? use.id : how.platform ?? op.id.split(".")[0]!;
  const no = (level: Level, from: string, says: string): May => ({ go: "no", level, from, says });
  if (!use) return no("platform", "platforms", `${here} is not one of its platforms`);
  const names = namesOf(op, use), rules = b.rules ?? { ask: {} };
  const never = forbidden(rules, ...names);
  if (never) return no("never", "rules.never", `the rules say never: ${never}`);
  const shut = how.fixed?.never?.length ? forbidden({ ask: {}, never: how.fixed.never }, ...names) : undefined;
  if (shut) return no("house", "", `the company has turned this off for all its agents: ${shut}`);
  if (how.found && !inReach(b.reach, b.platforms, op)) return no("reach", "reach", `it is outside what the agent may find and do by itself; ${op.effect === "read" ? "a read" : `a call that ${{ create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes access" }[op.effect]}`} in ${here} would have to be added to its reach`);

  const own = said(use.access, op, names, `platforms.${here}.access`);
  const first = own.allow[0];
  if (first?.is === "no") return no(first.level, first.at, off(first.level, op, here));

  // On. Now whether a person is asked.
  const picks: Said[] = own.allow.filter((x) => x.is !== "on");
  const near = picks[0]?.level === "call" ? picks[0] : undefined;
  let out: May;
  const tool = how.tool?.ask;
  if (near) out = { go: near.is as Allow, level: "call", from: near.at, says: `this call ${IS[near.is as Allow]}` };
  else if (tool !== undefined) out = asking(tool, how);
  // A nearer setting that only turns something on does not say whether to ask, so the next one is looked at.
  else if (picks[0] && picks[0].is !== "no") out = { go: picks[0].is as Allow, level: picks[0].level, from: picks[0].at, says: `${DOING[op.effect]}${picks[0].level === "record" ? ` ${op.record}` : ""} in ${here} ${IS[picks[0].is as Allow]}` };
  else {
    const set = rules.ask?.[op.effect], go: Allow = (set ?? (op.effect === "read" ? "never" : "always")) === "never" ? "yes" : "ask";
    out = { go, level: "rules", from: set ? `rules.ask.${op.effect}` : "", says: set ? `the rules say ${DOING[op.effect]} ${IS[go]}` : go === "yes" ? "reads run on their own" : `${DOING[op.effect]} asks first unless something says otherwise` };
  }
  if (op.unsure && out.go === "yes" && !(near && names.includes(near.at.slice(near.at.indexOf(".calls.") + 7)))) out = { go: "ask", level: "rules", from: "", says: "what this call does is not known, so it asks first" };
  Object.assign(out, own.limits);

  const fixed = how.fixed;
  if (fixed) {
    const f = said(fixed.access?.[use.id], op, names, "");
    const is = f.allow[0]?.is, asks = f.allow.find((x) => x.is !== "on")?.is;
    if (is === "no") return no("house", "", `the company has turned this off for all its agents`);
    if (out.go === "yes" && (asks === "ask" || (asks === undefined && fixed.ask?.[op.effect] === "always"))) out = { ...out, go: "ask", level: "house", from: "", says: `the company has every agent ask before ${DOING[op.effect]}` };
    for (const [k, v] of Object.entries(f.limits)) out = narrowed(out, k as keyof typeof f.limits, v);
  }
  if (out.who && how.person && !out.who.some((g) => how.person!.groups?.includes(g))) return { ...out, go: "no", level: "person", says: `only for people in ${out.who.join(" or ")}` };
  return out;
}

function off(level: Level, op: Asked, here: string): string {
  if (level === "call") return "this call is off";
  if (level === "record") return `${DOING[op.effect]} ${op.record} is off in ${here}`;
  if (level === "effect") return `${DOING[op.effect]} is off in ${here}`;
  return op.effect === "read" ? `${here} is off but for what is turned on by name` : `${here} is set to ${op.effect ? "read only" : "nothing"}`;
}
function asking(ask: NonNullable<Tool["ask"]>, how: How): May {
  const from = `tools.${how.tool!.name}.ask`;
  if (!isObject(ask)) return { go: ask === "never" ? "yes" : "ask", level: "tool", from, says: `the tool ${how.tool!.name} ${ask === "never" ? "goes ahead" : "asks first"}` };
  const over = ask as { over: number; field: string; currency?: string }, says = `the tool ${how.tool!.name} asks over ${over.over}${over.currency ? ` ${over.currency}` : ""}`;
  if (!how.scope) return { go: "ask", level: "tool", from, says };
  // An amount that cannot be read is asked about, not waved through.
  let amount = NaN; try { const v = evaluate(over.field, how.scope); amount = v === "" || v === null || v === undefined ? NaN : Number(v); } catch { /* asked */ }
  return { go: Number.isFinite(amount) && Math.abs(amount) <= over.over ? "yes" : "ask", level: "tool", from, says };
}
/** A fixed limit beside the agent's own: both hold. */
function narrowed(m: May, k: "when" | "most" | "who" | "see" | "send", v: unknown): May {
  const was = m[k] as any, now = v as any;
  if (was === undefined) return { ...m, [k]: v };
  const both = (a?: string[], b?: string[]) => (a && b ? a.filter((x) => b.includes(x)) : a ?? b), any = (a?: string[], b?: string[]) => (a || b ? [...new Set([...(a ?? []), ...(b ?? [])])] : undefined);
  const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined));
  if (k === "when") return { ...m, when: `(${was}) and (${now})` };
  if (k === "who") return { ...m, who: both(was, now)! };
  if (k === "most") return { ...m, most: was.per === now.per ? { n: Math.min(was.n, now.n), per: now.per } : now };
  if (k === "see") return { ...m, see: clean({ only: both(was.only, now.only), never: any(was.never, now.never) }) };
  return { ...m, send: clean({ only: both(was.only, now.only), never: any(was.never, now.never), fixed: was.fixed || now.fixed ? { ...was.fixed, ...now.fixed } : undefined }) };
}

// ---- fields

const low = (s: string) => s.toLowerCase();
/** "AmountDue" is a field of that name at any depth; "Contact.EmailAddress" is counted from the top, lists passed over. */
const hits = (list: string[], path: string[]) => list.some((x) => (x.includes(".") ? low(x) === low(path.join(".")) : low(x) === low(path.at(-1) ?? "")));

/** An answer without the fields that may not be seen, and the names of those left out. */
export function seen<T>(got: T, see: CallUse["see"]): { got: T; hidden: string[] } {
  if (!see || (!see.only && !see.never)) return { got, hidden: [] };
  const hidden = new Set<string>();
  const walk = (v: unknown, path: string[], kept: boolean): unknown => {
    if (Array.isArray(v)) { const out = v.map((x) => walk(x, path, kept)); return kept || path.length === 0 ? out.filter((x) => x !== undefined) : out.some((x) => x !== undefined) ? out.filter((x) => x !== undefined) : undefined; }
    if (!isObject(v)) return kept ? v : undefined;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const at = [...path, k];
      if (see.never && hits(see.never, at)) { hidden.add(at.join(".")); continue; }
      const on = kept || hits(see.only ?? [], at), y = walk(x, at, on);
      if (y !== undefined) out[k] = y; else hidden.add(at.join("."));
    }
    return kept || path.length === 0 || Object.keys(out).length ? out : undefined;
  };
  return { got: (walk(got, [], !see.only) ?? null) as T, hidden: [...hidden] };
}

/** What is sent, with fixed values put in and anything it may not send named. */
export function sending(given: Record<string, unknown>, send: CallUse["send"]): { given: Record<string, unknown>; wrong: string[] } {
  if (!send) return { given, wrong: [] };
  const wrong: string[] = [], fixed = Object.keys(send.fixed ?? {});
  const look = (v: unknown, path: string[], fine: boolean) => {
    if (Array.isArray(v)) return v.forEach((x) => look(x, path, fine));
    if (!isObject(v)) { if (!fine) wrong.push(path.join(".")); return; }
    for (const [k, x] of Object.entries(v)) {
      const at = [...path, k];
      if (hits(fixed, at)) continue;
      if (send.never && hits(send.never, at)) { wrong.push(at.join(".")); continue; }
      look(x, at, fine || hits(send.only ?? [], at));
    }
  };
  look(given, [], !send.only);
  let out = given;
  for (const [path, value] of Object.entries(send.fixed ?? {})) out = put(out, path.split("."), value) as Record<string, unknown>;
  return { given: out, wrong: [...new Set(wrong)] };
}
function put(into: unknown, path: string[], value: unknown): unknown {
  if (Array.isArray(into)) return into.map((x) => put(x, path, value));
  const [head, ...rest] = path as [string, ...string[]], base = isObject(into) ? into : {};
  const key = Object.keys(base).find((k) => low(k) === low(head)) ?? head;
  return { ...base, [key]: rest.length ? put(base[key], rest, value) : value };
}

/** A call as the model is shown it: without what it may not send, what is fixed for it, and what it may not see. */
export function shown(op: Operation, m: Pick<May, "see" | "send">): Operation {
  if (!m.see && !m.send) return op;
  const drop = [...(m.send?.never ?? []), ...Object.keys(m.send?.fixed ?? {})];
  const out = { ...op };
  if (m.send) {
    out.params = op.params.filter((p) => !hits(drop, [p.name]) && (!m.send!.only || p.in === "path" || hits(m.send!.only, [p.name])));
    if (op.body) { const s = cut(op.body, m.send.only, drop, []); if (s) out.body = s; else delete out.body; }
  }
  if (op.result && m.see) { const s = cut(op.result, m.see.only, m.see.never, []); if (s) out.result = s; else delete out.result; }
  return out;
}
function cut(s: Shape, only: string[] | undefined, never: string[] | undefined, path: string[], kept = !only): Shape | undefined {
  if (s.items) { const i = cut(s.items, only, never, path, kept); return i && { ...s, items: i }; }
  if (!s.fields) return kept || path.length === 0 ? s : undefined;
  const fields: Record<string, Shape> = {};
  for (const [k, f] of Object.entries(s.fields)) {
    const at = [...path, k];
    if (never && hits(never, at)) continue;
    const x = cut(f, only, never, at, kept || hits(only ?? [], at));
    if (x) fields[k] = x;
  }
  if (!kept && path.length && !Object.keys(fields).length) return undefined;
  const required = s.required?.filter((r) => fields[r]);
  const { required: _, other, ...rest } = s;
  return { ...rest, fields, ...(required?.length ? { required } : {}), ...(other && kept ? { other } : {}) };
}

// ---- what to ask for at sign-in

type Scoped = Pick<Operation, "id" | "effect" | "record" | "scopes">;
/** The fewest and narrowest scopes that let these calls through. `all`: every call of the platform, to know what else a scope opens. */
export function scopesFor(on: Scoped[], all: Scoped[] = on): string[] {
  const wants = new Set(on.map((o) => o.id)), extra = new Map<string, [writes: number, calls: number]>();
  for (const o of all) for (const s of o.scopes ?? []) { const e = extra.get(s) ?? [0, 0]; if (!wants.has(o.id)) { e[1]++; if (o.effect !== "read") e[0]++; } extra.set(s, e); }
  // Where nothing tells two apart, a read is better off with one that says so.
  const reads = (s: string) => /read(?!.?write)|readonly|\.r$/i.test(s);
  const chosen: string[] = [];
  const need = on.filter((o) => o.scopes?.length).sort((a, b) => (a.effect === "read" ? 0 : 1) - (b.effect === "read" ? 0 : 1) || a.scopes!.length - b.scopes!.length);
  for (const o of need) {
    if (o.scopes!.some((s) => chosen.includes(s))) continue;
    const by = (s: string) => extra.get(s) ?? [0, 0];
    chosen.push([...o.scopes!].sort((a, b) => by(a)[0] - by(b)[0] || Number(reads(b) === (o.effect === "read")) - Number(reads(a) === (o.effect === "read")) || by(a)[1] - by(b)[1])[0]!);
  }
  // One taken for a write may cover all the reads another was taken for before it.
  for (const s of [...chosen]) if (chosen.length > 1 && need.every((o) => !o.scopes!.includes(s) || o.scopes!.some((t) => t !== s && chosen.includes(t)))) chosen.splice(chosen.indexOf(s), 1);
  return chosen;
}

/** The scopes with what each opens, and where the platform has none as narrow as what is on. */
export function rights(platform: string, on: Scoped[], all: Scoped[]): { scopes: { id: string; calls: number }[]; wide: { scope: string; says: string }[] } {
  const wants = new Set(on.map((o) => o.id));
  const scopes = scopesFor(on, all), wide: { scope: string; says: string }[] = [];
  for (const s of scopes) {
    const over = all.filter((o) => !wants.has(o.id) && o.scopes?.includes(s)), writes = over.filter((o) => o.effect !== "read");
    if (!over.length) continue;
    const mine = on.filter((o) => o.scopes?.includes(s)), own = new Set(mine.map((o) => o.record));
    const some = (list: string[]) => { const u = [...new Set(list)]; return `${u.slice(0, 3).join(", ")}${u.length > 3 ? ` and ${u.length - 3} more` : ""}`; };
    if (writes.length && mine.every((o) => o.effect === "read")) wide.push({ scope: s, says: `${platform} has no right that only reads ${some([...own])}. This one would also let it write to ${some(writes.map((o) => o.record))}, and only the settings here stop that.` });
    else if (writes.length || over.some((o) => !own.has(o.record))) wide.push({ scope: s, says: `This right also covers ${some((writes.length ? writes : over).map((o) => `${DOING[o.effect]} ${o.record}`))}. ${platform} has none narrower, and only the settings here stop that.` });
  }
  return { scopes: scopes.map((id) => ({ id, calls: on.filter((o) => o.scopes?.includes(id)).length })), wide };
}
