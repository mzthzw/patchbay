// A true example of every part of agent.yaml. None is written for its page: each is cut out of a whole agent that `check`
// accepts (test/describe holds them to that), so an example cannot show what the checker would refuse. A setting has so few
// words to it that its example is made from the setting itself.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Document, isCollection, isScalar, parse, visit } from "yaml";
import { ownPlace } from "../options/full.ts";
import { options } from "../options/index.ts";
import { parts } from "../options/paths.ts";
import { used } from "../options/shown.ts";
import type { Kind, Option } from "../options/types.ts";
import { fieldsOf, homeOf, kinds, settingsGroup, shape, tells, type Part } from "./describe.ts";
import type { Schema } from "./schema.ts";

/** Laid out as a repo is, with agents/, rules/ and knowledge/ in it. */
export const EXAMPLES = "src/blueprint/examples";
const REPO = join(import.meta.dirname, "../..");
type Key = string | number;
export interface Sample {
  /** As it would be written in agent.yaml, from the name of the part it is about. */
  yaml: string;
  value: unknown;
  /** The agent it was cut out of, and where in it. Absent: made from the setting itself. */
  from?: { file: string; at: Key[] };
  /** Taken from the same field of another part, by that part's path. */
  of?: string;
}
interface Seen { file: string; at: Key[]; value: unknown; /** The set of fields it stands in. */ round: unknown; size: number }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Short sets and lists on one line, the rest laid out. In a set on one line a comma ends a value, so what is worked out stands in quotes there. */
export function yamlOf(value: unknown): string {
  const doc = new Document(value, { aliasDuplicateObjects: false });
  visit(doc, { Collection(_, node) { if (isCollection(node) && JSON.stringify(node.toJS(doc)).length <= 96) { node.flow = true; visit(node, { Scalar(at, s) { if (at !== "key" && isScalar(s) && typeof s.value === "string" && s.value.startsWith("=")) s.type = "QUOTE_DOUBLE"; } }); return visit.SKIP; } return undefined; } });
  return doc.toString({ lineWidth: 0 }).trimEnd();
}

/** Which of several kinds a value is, as the checker tells. */
const memberOf = (s: Schema, v: Record<string, unknown>): Schema | undefined => kinds(s).find((m) => (m.properties!.on?.enum ? m.properties!.on.enum.includes(v.on as string) : tells(s, m).some((r) => Object.hasOwn(v, r))));

let seen: Map<string, Seen[]> | undefined;
function look(): Map<string, Seen[]> {
  if (seen) return seen;
  const all = new Map<string, Seen[]>();
  for (const agent of readdirSync(join(REPO, EXAMPLES, "agents")).sort()) {
    const file = `${EXAMPLES}/agents/${agent}/agent.yaml`; if (!existsSync(join(REPO, file))) continue;
    const keep = (path: string, at: Key[], value: unknown, round: unknown) => { const l = all.get(path) ?? []; l.push({ file, at, value, round, size: JSON.stringify(value).length }); all.set(path, l); };
    const go = (part: Part, value: unknown, at: Key[], round: unknown): void => {
      keep(part.path, at, value, round);
      let items: { v: unknown; at: Key[] }[] = [{ v: value, at }];
      for (const h of part.held) items = items.flatMap(({ v, at }) => (h === "list" ? (Array.isArray(v) ? v.map((x, i) => ({ v: x, at: [...at, i] })) : []) : isObject(v) ? Object.entries(v).map(([k, x]) => ({ v: x, at: [...at, k] })) : []));
      const home = homeOf(part), into = (x: unknown, at: Key[]): void => {
        // A list of the same again: somebody or any of several people.
        if (Array.isArray(x)) return x.forEach((y, i) => into(y, [...at, i]));
        if (!isObject(x)) return;
        const m = memberOf(part.core, x), kind = m && home.parts.find((p) => p.kind && p.schema === m); if (kind) keep(kind.path, at, x, x);
        const fields = m ?? fieldsOf(part.core), under = kind ?? home;
        for (const k of Object.keys(x)) { const p = fields?.properties?.[k] && homeOf(under).parts.find((c) => !c.kind && c.name === k); if (p) go(p, x[k], [...at, k], x); }
      };
      for (const i of items) into(i.v, i.at);
    };
    const whole = parse(readFileSync(join(REPO, file), "utf8")) as Record<string, unknown>;
    for (const p of shape().root.parts) if (whole[p.name] !== undefined) go(p, whole[p.name], [p.name], whole);
  }
  return (seen = all);
}

/** The setting a path sets, or that it is a part of. */
export function optionAt(p: Part | undefined): Option | undefined {
  if (!p || !settingsGroup(p)) return undefined;
  const id = /^(fronts|host)\.options\.([^.]+)\.([^.]+)$/.exec(p.path);
  return options().find((o) => { const at = parts(o.at); return ownPlace(o) && (id ? at[0]!.key === id[1] && at[0]!.of?.includes(id[2]!) && at.at(-1)!.key === id[3] : at.map((x) => x.key).join(".") === p.path); }) ?? optionAt(p.up);
}
const LIKE: Record<string, string> = { people: "ada@harrowfield.example", groups: "order-desk", channels: "C0ORDERS01", calls: "slack.chat.post-message", fields: "phone", platforms: "slack", agents: "stock-lookup", bases: "returns", zones: "Europe/London", currencies: "GBP", languages: "English", models: "claude-opus-5-6", voices: "alba" };
/** Something that fits a setting, and is not what stands without it. */
function fits(k: Kind, usual?: unknown): unknown {
  switch (k.is) {
    case "yes/no": return usual !== true;
    case "choice": { const one = (k.of.find((c) => c.id !== usual) ?? k.of[0]!).id; return k.many ? [one] : one; }
    case "number": { const n = k.least ?? 1, more = n + (k.step ?? 1); return n === usual && (k.most === undefined || more <= k.most) ? more : n; }
    case "text": return (k.like ?? "As you like it").split("\n")[0]; case "time": return "09:30"; case "span": return k.least ?? "3 days"; case "colour": return "#1a5fb4";
    case "file": return `files/logo${k.types[0]}`; case "list": return [fits(k.of)]; case "map": return { [k.key]: fits(k.of) };
    case "rows": { const line = Object.fromEntries(Object.entries(k.fields).map(([f, d]) => [f, fits(d.value)])); return k.single ? line : [line]; }
    case "pick": return k.many ? [LIKE[k.from]] : LIKE[k.from];
  }
}
/** Whether anything reads a setting yet, or any of a group. */
export function inUse(p: Part): boolean { const o = optionAt(p); return o ? used(o) : !settingsGroup(p) || p.parts.some(inUse); }
function setting(p: Part): Sample | undefined {
  if (!inUse(p)) return undefined;
  // One of its own fields is shown in the whole of it.
  const o = optionAt(p), whole = o && optionAt(p.up) === o ? p.up! : p; if (whole !== p) return setting(whole);
  const names = p.path.split("."), front = names[1] === "options", set: Record<string, unknown> = {};
  for (const x of (o ? [p] : p.parts.filter(inUse)).slice(0, 3)) { const y = optionAt(x)!; set[x.name] = fits(y.value, y.usual.is); }
  const at = front ? { id: names[2], options: set } : set;
  return { yaml: yamlOf({ [names[0]!]: names[0] === "fronts" ? [at] : at }), value: o ? set[p.name] : set };
}

/** What a schema takes, without what it says about it. */
const bare = ({ description: _, ...rest }: Schema): Schema => rest;

/** One example of a part. Undefined: none of the example agents has it, which a test does not allow. */
export function sampleOf(p: Part): Sample | undefined {
  if (settingsGroup(p)) return setting(p);
  const all = look(), found = (path: string): Seen | undefined => [...(all.get(path) ?? [])].sort((a, b) => a.size - b.size || JSON.stringify(a.round).length - JSON.stringify(b.round).length)[0];
  let hit = found(p.path), of: string | undefined;
  // The same field of a part beside it, where they are one and the same.
  if (!hit) for (const x of shape().all.values()) if (x !== p && x.name === p.name && (x.schema === p.schema || isDeepStrictEqual(bare(x.schema), bare(p.schema))) && (hit = found(x.path))) { of = x.path; break; }
  // What sets a flow going is written as what sets an agent going.
  if (!hit && p.path.startsWith("flows.starts.")) { of = p.path.slice("flows.".length); hit = found(of); }
  if (!hit) return undefined;
  const from = { file: hit.file, at: hit.at };
  const { value, at } = hit;
  // One of a list, or of a set of names, is enough to show what it looks like.
  let shown: unknown = value;
  if (p.held.length && (p.core.properties || p.core.oneOf)) {
    const one = (v: unknown, held: Part["held"]): unknown => { const [h, ...rest] = held; if (!h) return v; const list = Array.isArray(v) ? v : Object.values(v as object); if (!list.length) return v; const small = [...list].sort((a, b) => JSON.stringify(a).length - JSON.stringify(b).length)[0]; return Array.isArray(v) ? [one(small, rest)] : { [Object.entries(v as object).find(([, x]) => x === small)![0]]: one(small, rest) }; };
    shown = one(value, p.held);
  }
  if (p.kind) { const last = p.up!; shown = { [last.name]: last.held.includes("list") ? [value] : last.held.includes("map") ? { [String(at.at(-1))]: value } : value }; }
  // A single value says little without what stands round it, where that is short.
  else shown = !p.core.properties && !p.core.oneOf && isObject(hit.round) && JSON.stringify(hit.round).length <= 220 && p.up !== shape().root ? hit.round : { [p.name]: shown };
  return { yaml: yamlOf(shown), value: hit.value, from, ...(of ? { of } : {}) };
}
