// One tool of a blueprint as JavaScript a person can read, for any target that runs code: its steps in order, what each call is
// and how its request is made. src/exports/code/steps.js goes through it.
import { currencyless, countedIn, onMoney, written } from "./coins.ts";
import { repeatOf, type RepeatRule } from "../runtime/repeat.ts";
import { stripTypeScriptTypes } from "node:module";
import type { PlatformUse, Step, Tool } from "../blueprint/types.ts";
import type { Operation, Platform, Shape } from "../catalogue/types.ts";
import { readOn, watches } from "../rules/place.ts";
import { heldBy } from "../rules/book.ts";
import type { Rule } from "../rules/types.ts";
import { may, type May } from "../runtime/access.ts";
import { fixed, listAt } from "../runtime/calls.ts";
import { reading, tree, type Node } from "../runtime/values.ts";
import { blanksOf, build, hostOf } from "../runtime/wire.ts";
import { condition, expression, gapOf, gapsOf, value } from "./code/values.ts";
import type { Whole } from "./types.ts";

export const nameOf = (p: Pick<PlatformUse, "id" | "alias">): string => p.alias ?? p.id;
/** What a call speaks where that is not JSON or a form: "SOAP", or the media type of what it sends. No step of a workflow writes those. */
export const speech = (op: Operation): string | undefined => (op.call.protocol === "soap" ? "SOAP" : op.body && op.call.protocol !== "graphql" && !/json|^\*|x-www-form-urlencoded/.test(op.media ?? "application/json") ? op.media : undefined);
/** The call an id in the blueprint stands for, and the platform entry it goes through. */
export function callOf(whole: Whole, id: string): { op: Operation; use: PlatformUse } {
  const head = id.slice(0, id.indexOf(".")), uses = whole.blueprint.platforms, use = uses.find((p) => nameOf(p) === head) ?? uses.find((p) => p.id === head);
  const op = whole.calls[id] ?? (use && whole.calls[use.id + id.slice(head.length)]);
  if (!op || !use) throw new Error(`"${id}" is not a call this agent may make, so it cannot be written`);
  return { op, use };
}
/** What the company fixed for all its agents, for `may`. */
export const held = (whole: Whole) => (whole.fixed ? { fixed: whole.fixed } : {});
/** Every rule of its books that watches a call. */
export const rulesOn = (whole: Whole, op: Operation, use: PlatformUse): Rule[] => whole.books.flatMap((b) => b.rules.filter((r) => [r.on].flat().some((on) => watches(readOn(on), { call: op.id, platform: nameOf(use), record: op.record, effect: op.effect }))));

/** Whether a rule may look back at this call later in the conversation: that it was done first, what it answered, or whether an answer says more than it may. */
export function lookedBack(whole: Whole, op: Operation): boolean {
  let rules = LOOKED.get(whole);
  if (!rules) {
    const all = whole.books.flatMap((b) => b.rules), said = whole.books.map((b) => JSON.stringify([b.words, b.tables, Object.values(b.facts ?? {}).map(({ read, ...f }) => f), b.rules.map(({ when, then }) => [when, then])])).join("\n");
    // The currency of what was read earlier says what a refund of it is in, where the refund does not.
    const minds = onMoney(whole), paid = new Set(written(whole).filter((x) => currencyless(x.with)).flatMap((x) => { const { op, use } = callOf(whole, x.call); return op.effect !== "read" && (minds || [countedIn(op, use, undefined)].some((c) => c?.other === "smallest")) ? [use.id] : []; }));
    rules = { paid, reads: all.some((r) => [r.on].flat().includes("answer") && (r.then?.do === "hide" || heldBy(r) === "read")), named: new Set([...said.matchAll(/[a-z][\w-]*(?:\.[\w*-]+)+/gi)].map((m) => m[0])) };
    LOOKED.set(whole, rules);
  }
  return ((rules.reads || rules.paid.has(op.id.split(".")[0]!)) && op.effect === "read") || rules.named.has(op.id) || [...rules.named].some((n) => n.includes("*") && watches(readOn(n), { call: op.id, platform: op.id.split(".")[0]!, record: op.record, effect: op.effect }));
}
const LOOKED = new WeakMap<Whole, { paid: Set<string>; reads: boolean; named: Set<string> }>();

/** One call of a tool, as its place in the tool, its description, and what steps.js needs to make its request. */
export interface Made { step: string; id: string; title: string; op: Operation; use: PlatformUse; loops: number; how: Record<string, unknown>; may: May; url: string }
export interface ToolCode { name: string; js: string; calls: Made[]; /** Files of code it runs, by their name there. */ code: string[] }

const text = (v: unknown) => JSON.stringify(v), plain = /^[A-Za-z_$][\w$]*$/;
const put = (id: string) => (plain.test(id) ? `steps.${id}` : `steps[${text(id)}]`);
const pad = (n: number) => "  ".repeat(n);

/** The first names a value takes from `steps`, in any part of it. */
export function hangsOn(v: unknown): Set<string> {
  const out = new Set<string>();
  const node = (n: Node): void => {
    if (n.k === "get" && n.of.k === "name" && n.of.name === "steps") out.add(n.name);
    for (const x of Object.values(n)) for (const y of Array.isArray(x) ? x : [x]) if (y && typeof y === "object") { if ("k" in y) node(y as Node); else if ("node" in y) node((y as { node: Node }).node); }
  };
  const look = (x: unknown): void => { if (typeof x === "string") { const r = reading(x); if (r.kind === "value") node(tree(r.source)); else if (r.kind === "mix") for (const p of r.parts) if (typeof p !== "string") node(tree(p.source)); } else if (Array.isArray(x)) x.forEach(look); else if (x && typeof x === "object") Object.values(x).forEach(look); };
  look(v);
  return out;
}

/** What steps.js needs to know to make the request of a call and to read its answer. */
export function howOf(whole: Whole, op: Operation, use: PlatformUse, m: May, pages?: number, given?: unknown): Record<string, unknown> {
  const platform = whole.platforms[use.id]!, facts = whole.facts[use.id], rules = rulesOn(whole, op, use), repeat = repeatOf(op, facts), like = (facts?.repeat as RepeatRule | undefined)?.key;
  // Only names that can come up: those the step writes, those a rule or a setting puts in, and those for its pages.
  const names = given && typeof given === "object" && !("body" in given) ? new Set([...Object.keys(given), ...rules.flatMap((r) => (r.then?.do === "set" ? [r.then.field.split(".")[0]!] : [])), ...Object.keys(m.send?.fixed ?? {}).map((k) => k.split(".")[0]!), ...(pages && pages > 1 ? [op.pages?.ask, op.pages?.size] : []), ...(repeat?.in === "given" ? [repeat.at[0]] : [])]) : undefined;
  const used = (name: string) => !names || names.has(name);
  const params = op.params.filter((p) => !/^(authorization|accept|content-type|user-agent|soapaction)$/i.test(p.name) && (used(p.name) || p.in === "path" || (p.in === "query" && fixed(op, p))));
  const query = params.filter((p) => p.in === "query"), always = Object.fromEntries(query.flatMap((p): [string, unknown][] => (p.choices?.length === 1 && p.required ? [[p.name, p.choices[0]]] : fixed(op, p) && p.example !== undefined ? [[p.name, p.example]] : [])));
  const path = Object.fromEntries(params.filter((p) => p.in === "path").map((p) => [p.name, op.call.path.includes(`{+${p.name}}`)])), headers = params.filter((p) => p.in === "header").map((p) => p.name);
  const fields = op.body?.type === "object" && op.body.fields ? Object.keys(op.body.fields).filter(used) : undefined, open = !!op.body && (op.body.type === "any" || !!op.body.more || !!op.body.other || !fields) && (!names || [...names].some((n) => n && !fields?.includes(n) && !op.params.some((p) => p.name === n)));
  const list = listAt(op.result, op.record), read = op.effect === "read";
  return {
    call: nameOf(use) + op.id.slice(use.id.length), title: op.title, platform: platform.name, effect: op.effect, ...(use.as === "person" ? { whose: "person" } : {}),
    ...(Object.keys(path).length ? { path } : {}), ...(query.length ? { query: Object.fromEntries(query.map((p) => [p.name, p.list ?? ""])) } : {}), ...(Object.keys(always).length ? { always } : {}), ...(op.call.path.includes("?") ? { asked: true } : {}), ...(headers.length ? { headers } : {}),
    ...(op.body && op.call.method !== "GET" ? { body: fields ?? [], ...(open ? { open, names: op.params.map((p) => p.name).filter(used) } : {}) } : {}),
    ...bodyOf(op, repeat?.in === "given" && given && typeof given === "object" ? { ...given, [repeat.at[0]!]: null } : given),
    ...(repeat ? { repeat: { ...(repeat.in === "given" ? { at: repeat.at } : { [repeat.in]: repeat.name }), ...(like ? { like } : {}) } } : {}),
    ...(list ? { list } : {}), ...(op.pages && op.pages.how !== "link" ? { pages: { how: op.pages.how, ask: op.pages.ask, ...(op.pages.next ? { next: op.pages.next.replace(/^result\./, "").split(".") } : {}), ...(op.pages.size ? { size: op.pages.size } : {}) } } : {}), ...(pages && pages > 1 ? { most: pages } : {}),
    ...(m.see ? { see: m.see } : {}), ...(lookedBack(whole, op) ? { kept: op.id } : {}), ...(facts?.errors?.reason ? { reason: facts.errors.reason } : {}),
    ...(read && (m.go === "ask" || m.when || m.most || m.who || m.send || rules.some((r) => r.then?.do !== "only")) ? { judged: true } : {}), ...(read && rules.some((r) => r.then?.do === "only") ? { shown: true } : {}),
  };
}

/** How a body is written that is not plain JSON, and its media type for the target. `not`: a kind no step of code in a workflow can write. */
function bodyOf(op: Operation, given: unknown): Record<string, unknown> {
  const media = op.media ?? "application/json", { protocol, action } = op.call;
  if (protocol === "graphql") {
    // Which fields are asked for does not hang on the values, so it is worked out here once.
    const text = (JSON.parse(build({ ...op, call: { ...op.call, base: "https://here.invalid", path: "/" } }, { host: "https://here.invalid", blanks: [], name: "" } as unknown as Platform, {}).body as string) as { query: string }).query, asks = text.slice(text.indexOf(action!) + action!.length).replace(/^\([^)]*\)/, "").replace(/ \}$/, "");
    const written = given && typeof given === "object" ? new Set(Object.keys(given)) : undefined, kinds = Object.fromEntries(Object.entries(op.body?.fields ?? {}).filter(([k]) => !written || written.has(k)).flatMap(([k, s]) => { const v = kindOf(s, 0); return v ? [[k, v]] : []; }));
    return { graph: { does: op.effect === "read" ? "query" : "mutation", call: action, asks, ...(op.pages?.size ? { size: op.pages.size } : {}), ...(Object.keys(kinds).length ? { kinds } : {}) } };
  }
  const not = speech(op); if (not) return { not };
  const target = protocol === "rpc" && action && /x-amz-json/.test(media) ? { target: action } : {};
  if (/x-www-form-urlencoded/.test(media)) return { form: protocol === "rpc" && action ? { first: { Action: action } } : {}, media: "application/x-www-form-urlencoded" };
  return op.body && !/^(application\/json|\*\/\*)/.test(media) ? { ...target, text: true, media } : target;
}
/** Which fields inside are bare words or numbers: { status: ["OPEN", "CLOSED"], amount: "number" }. */
function kindOf(s: Shape | undefined, deep: number): unknown {
  if (s?.type === "array") return kindOf(s.items, deep);
  if (s?.choices?.length) return s.choices;
  if (s?.type === "integer" || s?.type === "number") return "number";
  const inner = deep > 4 ? [] : Object.entries(s?.fields ?? {}).flatMap(([k, f]) => { const v = kindOf(f, deep + 1); return v ? [[k, v]] : []; });
  return inner.length ? Object.fromEntries(inner) : undefined;
}

/** A condition, with why it could not be told where a sum in it had nothing to work with. */
const asked = (when: string) => { const why = gapOf(when); return why ? `known(() => ${condition(when)}, () => ${why})` : `() => ${condition(when)}`; };
const listed = (each: string) => { const why = gapOf(each, true); return why ? `known(() => ${expression(each)}, () => ${why})` : `() => ${expression(each)}`; };
const gives = (give: unknown) => { const lacks = gapsOf(give, true); return lacks ? `withGaps(${value(give, 1)}, ${lacks})` : value(give, 1); };

/** The steps, what each call is, and the parts of code it needs, in full. */
export function toolCode(whole: Whole, tool: Tool): ToolCode {
  const calls: Made[] = [], code: string[] = [], outer = new Set<string>(), lost = /"failed":"go on"/.test(JSON.stringify(tool.steps));
  const effect = (s: Step): boolean => ("call" in s ? callOf(whole, s.call).op.effect !== "read" : "each" in s ? s.do.some(effect) : false);

  const lines = (list: Step[], deep: number, at: string, later: Set<string>, loops: number): string[] => {
    const out: string[] = [], p = pad(deep), late = new Set(later);
    const hangs = (v: unknown) => [...hangsOn(v)].some((x) => late.has(x));
    for (const [i, s] of list.entries()) {
      const rest = JSON.stringify(list.slice(i + 1)), when = "when" in s && s.when !== undefined && !("stop" in s) ? `, ${asked(s.when)}` : "";
      if ("stop" in s) { out.push(`${p}if (stop(${asked(s.when)}, () => ${value(s.stop, deep)})) return;`); continue; }
      if ("each" in s) {
        const inner = lines(s.do, deep + 1, `${at}${s.id}.`, late, loops + 1);
        out.push(`${p}${put(s.id)} = await loop(${text(s.id)}, ${listed(s.each)}, ${s.most}, async (item, steps, { call, loop, stop, code, late${lost ? ", failed" : ""} }) => {`, ...inner, `${p}}${when});`);
        if (effect(s) || hangs(s.each)) late.add(s.id);
        continue;
      }
      if ("code" in s) { code.push(s.code); out.push(`${p}${put(s.id)} = await code(${text(s.id)}, () => ${fileName(s.code)}({ input, steps, ${lost ? "failed, " : ""}person, today, now, setting${loops ? ", item" : ""} })${when});`); if (late.size) late.add(s.id); continue; }
      const { op, use } = callOf(whole, s.call), m = may(whole.blueprint, op, { platform: nameOf(use), tool, ...held(whole) }), wrote = late.size > 0;
      const early = op.effect === "read" && wrote && !hangs(s.with) && new RegExp(`steps\\.${s.id.replace(/[^\w-]/g, "")}\\b`).test(rest);
      const base = hostOf(op, whole.platforms[use.id]!), how = { ...howOf(whole, op, use, m, s.pages, s.with ?? {}), ...(early ? { early } : {}), ...(tool.ask !== undefined && m.level === "tool" ? { ask: { go: m.go, level: m.level, from: m.from, says: m.says } } : {}) };
      calls.push({ step: at + s.id, id: nameOf(use) + op.id.slice(use.id.length), title: op.title, op, use, loops, how, may: m, url: base + op.call.path });
      const wrap = (js: string, source: string) => { const names = [...hangsOn(`= ${source}`)].filter((x) => late.has(x)); return names.length ? `late(() => ${js}, ${text(words(source))})` : js; };
      const lacks = gapsOf(s.with ?? {}), filled = value(s.with ?? {}, deep, late.size ? wrap : undefined), made = lacks ? `sure(${filled}, ${lacks})` : filled;
      out.push(`${p}// ${op.title}${use.alias ? ` (${use.alias})` : ""}${s.when ? `, only when ${s.when}` : ""}${s.failed ? ". The rest goes on without it" : ""}`, `${p}${put(s.id)} = call(${text(s.id)}, () => (${made})${when || (s.failed ? ", undefined" : "")}${s.failed ? ", true" : ""});`);
      if (op.effect !== "read" || hangs(s.with) || (s.when && hangs(`= ${s.when}`))) late.add(s.id);
    }
    for (const x of late) if (deep === 1) outer.add(x);
    return out;
  };
  const body = lines(tool.steps, 1, "", new Set(), 0), last = tool.steps.filter((s) => !("stop" in s)).map((s) => s.id);
  const over = typeof tool.ask === "object" ? tool.ask : undefined, goes = over ? pathsOf(tool.steps, over.field, calls) : {};
  const js = [
    `// ${tool.use.split(/\n/)[0]}`,
    `const tool = {`,
    `  takes: {${Object.keys(tool.input).length ? `\n${Object.entries(tool.input).map(([k, f]) => `    ${text(k)}: ${inline({ type: f.type, about: f.about, ...(f.required ? { required: true } : {}), ...(f.choices?.length ? { choices: f.choices } : {}) })},`).join("\n")}\n  ` : ""}},`,
    `  async steps({ input, steps, person, today, now, setting, event, memory }, { call, loop, stop, code, late${lost ? ", failed" : ""} }) {`,
    ...body.map((l) => l.split("\n").map((x) => `  ${x}`).join("\n")),
    `  },`,
    tool.give ? `  give: ({ input, steps, ${lost ? "failed, " : ""}person, today, now, setting, event, memory }) => (${gives(tool.give)}),` : `  last: ${text(last)},`,
    ...(over && calls.some((c) => c.may.level === "tool") ? [`  // It asks over ${over.over}${over.currency ? ` ${over.currency}` : ""}. "at": where the amount goes, which says what it is counted in. One that cannot be read is asked about.`, `  asks: ({ input, person, today, setting }, steps) => { let n; try { n = ${expression(over.field)}; } catch { /* Asked. */ } return { most: ${over.over},${over.currency ? ` currency: ${text(over.currency.toUpperCase())},` : ""} at: ${inline(goes)}, n }; },`] : []),
    `};`,
  ].join("\n");
  const table = `/** The calls it makes: what goes where in each request. */\nconst calls = {\n${calls.map((c) => `  ${text(c.step)}: ${inline(c.how)},`).join("\n")}\n};`;
  const parts = codeParts(code, whole.code);
  return { name: tool.name, js: [table, js, ...parts].join("\n\n"), calls, code: [...new Set(code)] };
}

/** Where the amount a tool asks over goes in its writes: { step: { call, path } }. */
function pathsOf(steps: Step[], field: string, calls: Made[], at = ""): Record<string, { call: string; path: string[] }> {
  const bare = (v: string) => v.trim().replace(/^=\s*/, "").replace(/^\{([^{}]*)\}$/, "$1").trim();
  const find = (v: unknown, path: string[] = []): string[] | undefined => { if (typeof v === "string") return bare(v) === bare(field) ? path : undefined; if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { const p = find(x, [...path, k]); if (p) return p; } return undefined; };
  return Object.assign({}, ...steps.map((s) => { if ("each" in s) return pathsOf(s.do, field, calls, `${at}${s.id}.`); if (!("call" in s)) return {}; const c = calls.find((x) => x.step === at + s.id)!, path = c.op.effect === "read" ? undefined : find(s.with); return path ? { [c.step]: { call: c.id, path } } : {}; }));
}

/** "steps.create.InvoiceNumber" said to a person: "the InvoiceNumber it gets". */
const words = (source: string) => { const name = /([A-Za-z_][\w ]*)\W*$/.exec(source)?.[1]; return name ? `the ${name} it gets` : "known once it is made"; };
export const inline = (v: unknown): string => (Array.isArray(v) ? `[${v.map(inline).join(", ")}]` : v && typeof v === "object" ? `{ ${Object.entries(v).map(([k, x]) => `${plain.test(k) ? k : text(k)}: ${inline(x)}`).join(", ")} }` : text(v));
/** Under a name of its own: the step it goes into has "state", "open" and many more already. */
export const fileName = (file: string): string => `${named(file)}File`;
const named = (file: string): string => file.replace(/^.*\//, "").replace(/\.\w+$/, "").replace(/[^A-Za-z\d]+(.)?/g, (_, c: string | undefined) => (c ?? "").toUpperCase()).replace(/^(\d)/, "_$1");

const IMPORT = /^[ \t]*import\s+([^"';]+?)\s+from\s+["']([^"']+)["'];?[ \t]*$/gm;
/** The agent's own files that a file reads. */
export const READS = /^[ \t]*(?:import|export)\s[^"';]*?\sfrom\s+["'](\.[^"']+)["']/gm;
/** What one line of import takes: "guard, { a, b as c }" as [["default", "guard"], ["a", "a"], ["b", "c"]]. */
function taken(what: string, file: string): [string, string][] {
  if (what.includes("*")) throw new Error(`${file} takes all of another file under one name, which cannot be carried into one step`);
  const [, first, list] = /^(\w+)?\s*,?\s*(?:\{([\s\S]*)\})?$/.exec(what.trim()) ?? [];
  return [...(first ? [["default", first] as [string, string]] : []), ...(list ?? "").split(",").map((x) => x.trim()).filter(Boolean).map((x) => { const [a, b] = x.split(/\s+as\s+/); return [a!, b ?? a!] as [string, string]; })];
}
/** Where "./lib.ts" read from "code/open.ts" is. */
export const beside = (from: string, to: string): string => { const out = from.split("/").slice(0, -1); for (const x of to.split("/")) if (x === "..") out.pop(); else if (x !== ".") out.push(x); return out.join("/"); };

/** Files of code as plain JavaScript, each under one name, with the files they read before them and none of them twice. */
export function codeParts(files: string[], all: Record<string, string | undefined>): string[] {
  const js = new Map<string, string>(), wanted = new Map<string, Set<string>>(), order: string[] = [];
  const read = (file: string, open: string[]) => {
    if (open.includes(file)) throw new Error(`${file} and ${open.at(-1)} read each other, which cannot be carried into one step`);
    if (js.has(file)) return;
    const text = untyped(file, all[file]).replace(IMPORT, (_, what: string, path: string) => {
      if (!path.startsWith(".")) throw new Error(`${file} needs “${path}”, which cannot be carried into one step`);
      const of = beside(file, path); read(of, [...open, file]);
      const names = taken(what, file), want = wanted.get(of) ?? new Set<string>(); for (const [n] of names) if (n !== "default") want.add(n); wanted.set(of, want);
      const own = names.find(([n]) => n === "default"), rest = names.filter(([n]) => n !== "default");
      return [own ? `const ${own[1]} = ${fileName(of)};` : "", rest.length ? `const { ${rest.map(([a, b]) => (a === b ? a : `${a}: ${b}`)).join(", ")} } = ${fileName(of)};` : ""].filter(Boolean).join(" ");
    });
    if (/^\s*(import\b|export \{|export \*)/m.test(text)) throw new Error(`${file} reads other files in a way that cannot be carried into one step`);
    js.set(file, text); order.push(file);
  };
  for (const f of new Set(files)) read(f, []);
  const names = new Map<string, string>(); for (const f of order) { const n = fileName(f), before = names.get(n); if (before) throw new Error(`${before} and ${f} have one name in one step. Give one of them another`); names.set(n, f); }
  return order.map((f) => wrapped(f, js.get(f)!, [...(wanted.get(f) ?? [])]));
}
function untyped(file: string, source: string | undefined): string {
  if (source === undefined) throw new Error(`${file} is not there`);
  const got = stripTypeScriptTypes(source, { mode: "strip" });
  if (got.length !== source.length) return got;
  // Where a type stood there are blanks now; those go, and lines that held nothing else.
  const lines = got.split("\n");
  return source.split("\n").map((line, n) => { const now = lines[n]!; let out = ""; let gone = false; for (let i = 0; i < now.length; i++) { if (now[i] !== line[i] && now[i] === " ") gone = true; else if (!gone || now[i] !== " ") { out += now[i]; gone = false; } } return line.trim() && !out.trim() ? undefined : out.trimEnd(); }).filter((l) => l !== undefined).join("\n");
}
/** `others`: what other files take from it by name. */
function wrapped(file: string, js: string, others: string[]): string {
  const name = fileName(file), give = others.length ? `{ ${others.join(", ")} }` : ""; let own = "";
  // What it gives is given at the very end: a file may set up what it uses below its first function, and other lines call that by its own name.
  let inner = js.replace(/export\s+default\s+(async\s+)?function\s*(\*?)\s*(\w*)/, (_, a: string | undefined, star: string, had: string) => { own = had || name; return `${a ?? ""}function${star} ${own}`; });
  if (!own) inner = inner.replace(/export\s+default\s+/, () => { own = "_own"; return "const _own = "; });
  inner = `${inner.replace(/^export\s+/gm, "").trim()}\nreturn ${own && give ? `Object.assign(${own}, ${give})` : own || give};`;
  return `/** ${file} */\nconst ${name} = (() => {\n${inner.split("\n").map((l) => (l ? `  ${l}` : l)).join("\n")}\n})();`;
}
/** Blanks in an address that are the customer's own: "https://{instance}.service-now.com". */
export const blanksIn = (whole: Whole, m: Pick<Made, "op" | "use">): string[] => blanksOf(m.op, whole.platforms[m.use.id]!);
