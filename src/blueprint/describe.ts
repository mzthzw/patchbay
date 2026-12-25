// The shape of agent.yaml, looked up one part at a time. Everything here is read out of src/blueprint/schema.ts as it stands,
// so that it cannot say anything the checker does not hold to. Nothing about a field is written down a second time.
import { frontSchema, hostSchema } from "../options/schema.ts";
import { PLACES } from "../options/full.ts";
import { BLUEPRINT, FRONTS, HOSTS, SPAN, TOOL_NAME, type Schema } from "./schema.ts";
import { distance, likeness } from "./words.ts";

/** One place in agent.yaml, by the names that lead to it: "starts.schedule.cron". Lists and names of one's own are passed straight through. */
export interface Part {
  path: string;
  /** What it is called where it stands. For one of several kinds, the word that tells it apart. */
  name: string;
  schema: Schema;
  /** What is inside its lists and maps. */
  core: Schema;
  /** How it is held: a list, a set of names each with one of these, or both, from the outside in. */
  held: ("list" | "map")[];
  needed: boolean;
  /** One of several kinds of the part above it, not a field of it. */
  kind?: true;
  /** The same shape is laid out here already, so it is not laid out again. */
  same?: string;
  parts: Part[];
  up?: Part;
}

const isMap = (s: Schema): s is Schema & { additionalProperties: Schema } => typeof s.additionalProperties === "object";
/** Has fields or kinds of its own. */
const deep = (s: Schema): boolean => !!s.properties || !!s.oneOf?.some((m) => m.type === "object");
function inside(schema: Schema): { core: Schema; held: Part["held"] } {
  const held: Part["held"] = []; let core = schema;
  while (!core.properties) { if (core.type === "array" && core.items) { held.push("list"); core = core.items; } else if (isMap(core)) { held.push("map"); core = core.additionalProperties; } else break; }
  return { core, held };
}
/** The fields that tell one kind from another, as the checker does it. */
export const tells = (of: Schema, member: Schema): string[] => (member.required ?? []).filter((r) => (of.tell ? of.tell.includes(r) : !["id", "when", "do", "with"].includes(r)));
const kindName = (of: Schema, m: Schema): string => (m.properties!.on?.enum ? String(m.properties!.on.enum[0]) : tells(of, m)[0]!);
/** The kinds a part can be, where there are several. */
export const kinds = (s: Schema): Schema[] => { const all = (s.oneOf ?? []).filter((m) => m.type === "object" && m.properties); return all.length > 1 ? all : []; };
export const fieldsOf = (s: Schema): Schema | undefined => (s.properties ? s : (s.oneOf ?? []).filter((m) => m.properties).length === 1 ? s.oneOf!.find((m) => m.properties) : undefined);

function lay(): { root: Part; all: Map<string, Part> } {
  const root: Part = { path: "", name: "agent.yaml", schema: BLUEPRINT, core: BLUEPRINT, held: [], needed: true, parts: [] }, all = new Map<string, Part>(), home = new Map<Schema, string>();
  // The nearest to the top is laid out in full, and the rest point to it.
  let row = [root];
  while (row.length) {
    const next: Part[] = [];
    for (const p of row) {
      if (deep(p.core) && p !== root) { const was = home.get(p.core); if (was !== undefined) { p.same = was; continue; } home.set(p.core, p.path); }
      const add = (name: string, schema: Schema, needed: boolean, kind?: true) => {
        const path = p.path ? `${p.path}.${name}` : name, one: Part = { path, name, schema, ...inside(schema), needed, ...(kind ? { kind } : {}), parts: [], up: p };
        p.parts.push(one); all.set(path, one); next.push(one);
      };
      for (const m of kinds(p.core)) add(kindName(p.core, m), m, false, true);
      const fields = fieldsOf(p.core); if (fields) for (const [k, s] of Object.entries(fields.properties!)) add(k, s, !!fields.required?.includes(k));
      // What a front end or a host may be set to hangs on which one it is.
      if (p.path === "fronts.options") for (const id of FRONTS) add(id, frontSchema(id), false, true);
      if (p.path === "host.options") for (const id of HOSTS) add(id, hostSchema(id), false, true);
    }
    row = next;
  }
  return { root, all };
}
let laid: ReturnType<typeof lay> | undefined;
export const shape = () => (laid ??= lay());
/** Every part, from the top down in the order it is written. */
export const everyPart = (): Part[] => { const out: Part[] = [], go = (p: Part) => { for (const c of p.parts) { out.push(c); go(c); } }; go(shape().root); return out; };
/** Where its own parts are laid out: itself, or the part with the same shape. */
export const homeOf = (p: Part): Part => (p.same === undefined ? p : shape().all.get(p.same)!);

export type Found = { part: Part; /** What was asked for, where that is not its own path. */ as?: string } | { near: string[]; under: Part; missing: string };
/** Finds a part from how somebody writes it: "tools.steps", "tools[0].steps", "tools steps", "starts.cron". */
export function findPart(asked: string): Found {
  const names = asked.trim().replace(/^agent\.yaml\b/, "").replace(/\[[^\]]*\]/g, ".").split(/[.\s/]+/).filter((x) => x && x !== "*" && !/^\d+$/.test(x));
  let at = shape().root;
  for (const [i, n] of names.entries()) {
    const own = homeOf(at), next = own.parts.find((p) => p.name === n) ?? own.parts.find((p) => p.name.toLowerCase() === n.toLowerCase())
      // A field of one of its kinds, asked for without saying which.
      ?? own.parts.filter((p) => p.kind).flatMap((k) => k.parts.filter((p) => p.name === n))[0];
    if (!next) return { near: near(names.slice(i), own), under: own, missing: n };
    at = next;
  }
  return { part: at, ...(at.path === names.join(".") ? {} : { as: names.join(".") }) };
}
/** The nearest part with fields of its own to a place the checker names, such as tools.find_lamp.steps.lamps.with: tools.steps. */
export function partAt(place: string): string {
  let at = shape().root;
  for (const n of place.split(".")) { const own = homeOf(at), next = own.parts.find((p) => p.name === n) ?? own.parts.filter((p) => p.kind).flatMap((k) => k.parts.filter((p) => p.name === n && (p.parts.length || p.same)))[0]; if (next?.parts.length) at = next; }
  return at.path;
}
/** Words people try for a step, and the kinds that do it. */
const MEANT: Record<string, string[]> = {
  tell: ["do", "ask.late"], send: ["do"], message: ["do"], notify: ["do"], call: ["do"], tool: ["do"], if: ["choose"], when: ["choose"], branch: ["choose"], switch: ["choose"], approve: ["ask"], approval: ["ask"], yes: ["ask"],
  end: ["stop"], finish: ["stop"], done: ["stop"], loop: ["each"], for: ["each"], foreach: ["each"], parallel: ["together"], sleep: ["wait"], delay: ["wait"], agent: ["think"], model: ["think"], handover: ["hand"], flow: ["run"],
};
function near(names: string[], under: Part): string[] {
  const meant = (Object.hasOwn(MEANT, names[0]!.toLowerCase()) ? MEANT[names[0]!.toLowerCase()]! : []).map((x) => `${under.path}.${x}`).filter((x) => shape().all.has(x));
  if (meant.length) return meant;
  const n = names[0]!, all = [...shape().all.values()], last = names.at(-1)!, end = (p: Part) => p.path.split(".").length;
  // One or two letters wrong is a slip, whatever else the names have in common.
  const alike = (a: string, b: string) => Math.max(likeness(a, b), 1 - distance(a.toLowerCase(), b.toLowerCase()) / Math.max(a.length, b.length));
  const beside = [...under.parts, ...under.parts.filter((p) => p.kind).flatMap((p) => p.parts)], close = beside.map((p) => ({ p, l: alike(n, p.name) })).filter((x) => x.l >= 0.6).sort((a, b) => b.l - a.l).slice(0, 3).map((x) => x.p.path);
  const same = all.filter((p) => p.name.toLowerCase() === last.toLowerCase()).sort((a, b) => end(a) - end(b)).map((p) => p.path);
  const far = all.map((p) => ({ p, l: alike(last, p.name) })).filter((x) => x.l >= 0.7 && x.l < 1).sort((a, b) => b.l - a.l || end(a.p) - end(b.p)).map((x) => x.p.path);
  const some = [...new Set([...close, ...same, ...far])];
  if (some.length || last.length < 5) return some.slice(0, 6);
  // No name is like it: the parts whose words speak of it.
  const word = new RegExp(`\\b${last.replace(/[^\w]/g, ".").replace(/s$/i, "")}`, "i");
  return all.filter((p) => word.test(p.schema.description ?? p.core.description ?? "")).sort((a, b) => end(a) - end(b)).slice(0, 6).map((p) => p.path);
}

// ---- in words

/** Patterns, as somebody would say them. A test sees that none is missing. */
export const PATTERNS: Record<string, string> = {
  [SPAN]: 'a length of time, such as "3 days" or "2 working days"', [TOOL_NAME]: "a name in lowercase, with _ between words",
  "^[a-z][a-z0-9]*(-[a-z0-9]+)*$": "a name in lowercase, with - between words", "^[A-Za-z][A-Za-z0-9_]*$": "a name of letters, digits and _", "^[a-z][a-z0-9_]*$": "a name in lowercase, with _ between words",
  "^\\d{4}-\\d\\d-\\d\\d$": 'a day, such as "2026-06-15"', "^/": "text that starts with /", "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$": "an email address", "^[A-Z]{3}$": "a currency in three capitals, such as GBP",
  "^([01]\\d|2[0-3]):[0-5]\\d$": 'a time, such as "09:30"', "^#[0-9a-fA-F]{6}$": 'a colour, such as "#1a5fb4"', "^\\d+ ?(minutes?|hours?|days?|working days?|weeks?|months?|years?)$": 'a length of time, such as "3 days"',
};
const or = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} or ${l.at(-1)}`);
/** What it takes, in a few words. */
export function takes(s: Schema, inList = false): string {
  if (s.oneOf) {
    const flat = s.oneOf.filter((m) => m.type !== "object" && m.type !== "array").map((m) => takes(m)), sets = s.oneOf.filter((m) => m.type === "object").length, lists = s.oneOf.filter((m) => m.type === "array");
    const says = [...flat, ...(sets > 1 ? [flat.length ? `one of ${sets} kinds of fields` : `one of ${sets} kinds`] : sets ? ["a set of fields"] : []), ...lists.map((m) => (m.items === s ? "a list of these" : takes(m)))];
    return or([...new Set(says)]);
  }
  if (s.enum) return s.enum.length === 1 ? `the word ${String(s.enum[0])}` : `${inList ? "any of" : "one of"} ${s.enum.join(", ")}`;
  if (s.type === "boolean") return "true or false";
  if (s.type === "integer" || s.type === "number") return `${s.type === "integer" ? "a whole number" : "a number"}${s.minimum !== undefined ? `, ${s.minimum} or more` : ""}`;
  if (s.type === "string") return s.pattern ? PATTERNS[s.pattern] ?? `text that fits ${s.pattern}` : "text";
  if (s.type === "array") return s.items && Object.keys(s.items).length ? `a list of ${s.items.type === "string" && !s.items.enum && !s.items.pattern ? "text" : s.items.type === "object" && !isMap(s.items) ? "sets of fields" : takes(s.items, true)}` : "a list";
  if (s.type === "object") return isMap(s) ? `names you choose, each with ${takes(s.additionalProperties)}` : s.properties ? "a set of fields" : "any names and values";
  return "any value";
}
export const says = (p: Part): string => p.schema.description ?? (p.held.length ? p.core.description ?? "" : "");

// ---- as JSON Schema

/** This part as JSON Schema that stands by itself. What holds itself, or stands in several places, is under $defs by its path. */
export function jsonOf(p: Part, example?: unknown): Record<string, unknown> {
  const homes = new Map<Schema, string>(); for (const x of shape().all.values()) if (x.same === undefined && deep(x.core)) homes.set(x.core, x.path);
  const seen = new Map<Schema, number>(), open = new Set<Schema>(), round = new Set<Schema>();
  const kidsOf = (s: Schema): Schema[] => [...Object.values(s.properties ?? {}), ...(s.items ? [s.items] : []), ...(isMap(s) ? [s.additionalProperties] : []), ...(s.oneOf ?? [])];
  const count = (s: Schema): void => { seen.set(s, (seen.get(s) ?? 0) + 1); if (open.has(s)) { round.add(s); return; } if (seen.get(s)! > 1) return; open.add(s); kidsOf(s).forEach(count); open.delete(s); };
  count(p.schema);
  const defs: Record<string, unknown> = {}, named = new Map<Schema, string>();
  for (const [s, path] of homes) if (s !== p.schema && (round.has(s) || (seen.get(s) ?? 0) > 1)) named.set(s, path);
  // A list of the same again has no fields, so no path of its own.
  for (const s of round) if (s !== p.schema && !named.has(s)) named.set(s, `again${named.size}`);
  const out = (s: Schema, top = false): Record<string, unknown> => {
    if (s === p.schema && !top) return { $ref: "#" };
    const name = named.get(s);
    if (name !== undefined && !top) { if (!(name in defs)) { defs[name] = {}; defs[name] = plain(s); } return { $ref: `#/$defs/${name}` }; }
    return plain(s);
  };
  const plain = (s: Schema): Record<string, unknown> => {
    const { tell: _, properties, items, additionalProperties, oneOf, ...rest } = s;
    return { ...rest, ...(properties ? { properties: Object.fromEntries(Object.entries(properties).map(([k, v]) => [k, out(v)])) } : {}), ...(items ? { items: out(items) } : {}), ...(additionalProperties === undefined ? {} : { additionalProperties: typeof additionalProperties === "object" ? out(additionalProperties) : additionalProperties }), ...(oneOf ? { oneOf: oneOf.map((m) => out(m)) } : {}) };
  };
  const body = out(p.schema, true);
  return { $schema: "https://json-schema.org/draft/2020-12/schema", title: p.path || "agent.yaml", ...body, ...(example === undefined ? {} : { examples: [example] }), ...(Object.keys(defs).length ? { $defs: defs } : {}) };
}

export const settingsGroup = (p: Part): boolean => PLACES.includes(p.path.split(".")[0]!) || /^(fronts|host)\.options\../.test(p.path);
