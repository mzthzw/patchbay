// Reading and changing agent.yaml. Comments, order and layout stay as the writer left them; only what changed changes.
import { createHash } from "node:crypto";
import { Document, isMap, isPair, isScalar, isSeq, LineCounter, parseDocument, type YAMLMap, type Node, type Pair } from "yaml";
import { print, printed, settled } from "./keep.ts";
import { BLUEPRINT } from "./schema.ts";
import type { Blueprint } from "./types.ts";

/** The agent's own folder, by paths inside it: "agent.yaml", "tools/billing.yaml". */
export interface Folder { read(path: string): string | undefined }

export interface Sheet {
  /** agent.yaml and every file it points at, as text. */
  files: Record<string, string>;
  /** Changes when any of them does. */
  revision: string;
  /** As written, right or wrong, with the files it points at read in. `check` says which. */
  blueprint: Blueprint;
  /** Where a file is not YAML at all, or is not there. */
  faults: { file?: string; line: number; says: string }[];
  /** Where a place is, or the nearest place above it that exists. Names stand for items of named lists. */
  where(path: readonly (string | number)[]): { file?: string; line: number };
}

export const MAIN = "agent.yaml";
/** Parts that may be kept in files of their own, item by item. */
const SPLIT = ["tools", "flows"] as const;

const hash = (files: Record<string, string>) => { const h = createHash("sha256"); for (const k of Object.keys(files).sort()) h.update(k).update("\0").update(files[k]!).update("\0"); return h.digest("hex").slice(0, 12); };
export const revisionOf = (files: Record<string, string>) => hash(files);

const pointer = (v: unknown): string | undefined => (isObject(v) && typeof v.file === "string" && Object.keys(v).length === 1 ? v.file : undefined);
/** Inside the folder, forward slashes, nothing hidden. */
export const insideOnly = (path: string) => !!path && !/^[/~]|\\|(^|\/)\.|:/.test(path);

interface Doc { doc: Document.Parsed; lines: LineCounter; js: unknown }
/** How the parts of each split list came: written in agent.yaml, or from a file. */
type Origin = { file?: string; /** Its place in that file, or in agent.yaml. */ at: (string | number)[] };

function load(folder: Folder) {
  const files: Record<string, string> = {}, docs = new Map<string, Doc>(), faults: Sheet["faults"] = [];
  const origins: Record<string, Origin[]> = {};
  const yaml = (path: string): Doc | undefined => {
    const text = path === MAIN ? folder.read(path) ?? "" : folder.read(path);
    if (text === undefined) return undefined;
    files[path] = text;
    const lines = new LineCounter(), doc = parseDocument(text, { lineCounter: lines, prettyErrors: false });
    for (const e of doc.errors) faults.push({ ...(path === MAIN ? {} : { file: path }), line: lines.linePos(e.pos[0]).line, says: e.message });
    let js: unknown;
    try { js = doc.toJS({ maxAliasCount: 100 }); } catch (e) { faults.push({ ...(path === MAIN ? {} : { file: path }), line: 1, says: (e as Error).message }); }
    const out = { doc, lines, js };
    docs.set(path, out);
    return out;
  };
  const main = yaml(MAIN)!;
  const raw = isObject(main.js) ? main.js : {};
  const blueprint: Record<string, unknown> = { ...raw };
  const lost = (path: string, at: (string | number)[]) => faults.push({ line: lineIn(main, at), says: insideOnly(path) ? `there is no file ${path} beside agent.yaml` : `"${path}" must be a file in the agent's own folder, such as tools/billing.yaml` });
  const words = pointer(raw.instructions);
  if (words !== undefined) { const text = insideOnly(words) ? folder.read(words) : undefined; if (text === undefined) lost(words, ["instructions"]); else files[words] = text; blueprint.instructions = text ?? ""; }
  for (const key of SPLIT) {
    const list = raw[key];
    if (!Array.isArray(list)) continue;
    const out: unknown[] = [], from: Origin[] = [];
    list.forEach((item, i) => {
      const file = pointer(item);
      if (file === undefined) { out.push(item); from.push({ at: [key, i] }); return; }
      const part = insideOnly(file) && !docs.has(file) ? yaml(file) : undefined;
      if (!part) return lost(file, [key, i]);
      if (Array.isArray(part.js)) part.js.forEach((x, n) => { out.push(x); from.push({ file, at: [n] }); });
      else if (part.js !== null && part.js !== undefined) { out.push(part.js); from.push({ file, at: [] }); }
    });
    blueprint[key] = out;
    origins[key] = from;
  }
  // An agent that finds its own way, or only answers, has none to write down.
  if (blueprint.tools === undefined && isObject(main.js)) blueprint.tools = [];
  return { files, docs, faults, origins, raw, blueprint: blueprint as unknown as Blueprint, words };
}

function lineIn({ doc, lines }: Doc, path: readonly (string | number)[]): number {
  let node = doc.contents as Node | null, at = 1;
  const start = (n: Node): number | undefined => (n.range ? lines.linePos(n.range[0]).line : undefined);
  for (const step of path) {
    if (isMap(node)) {
      const pair = node.items.find((p) => isScalar(p.key) && String(p.key.value) === String(step));
      if (!pair) break;
      at = start(pair.key as Node) ?? at;
      node = pair.value as Node | null;
    } else if (isSeq(node)) {
      const item: Node | undefined = typeof step === "number" ? (node.items[step] as Node) : (node.items.find((x, i) => keyOf((x as Node)?.toJSON?.()) === step || String(i) === step) as Node | undefined);
      if (!item) break;
      at = start(item) ?? at;
      node = item;
    } else break;
  }
  return at;
}

/** What was read last, by the text of agent.yaml and with every file that was asked for. A large agent takes a fifth of a second to
    read, and one look at a page reads it many times over. */
const KEPT = 24, sheets = new Map<string, { asked: Map<string, string | undefined>; sheet: Sheet }>();
export function read(source: string | Folder): Sheet {
  const folder: Folder = typeof source === "string" ? { read: (p) => (p === MAIN ? source : undefined) } : source, main = folder.read(MAIN) ?? "", had = sheets.get(main);
  if (had && [...had.asked].every(([p, text]) => folder.read(p) === text)) { sheets.delete(main); sheets.set(main, had); return given(had.sheet); }
  const asked = new Map<string, string | undefined>(), sheet = readAnew({ read(p) { if (p === MAIN) return main; const text = folder.read(p); asked.set(p, text); return text; } });
  sheets.set(main, { asked, sheet }); if (sheets.size > KEPT) sheets.delete(sheets.keys().next().value!);
  return given(sheet);
}
/** Each reader has a copy of its own, so that nobody's change to it is seen by another. */
const given = (s: Sheet): Sheet => ({ ...s, files: { ...s.files }, faults: s.faults.map((f) => ({ ...f })), blueprint: structuredClone(s.blueprint) });

function readAnew(source: Folder): Sheet {
  const got = load(source);
  return {
    files: got.files, revision: hash(got.files), faults: got.faults, blueprint: got.blueprint,
    where(path) {
      const [key, item, ...rest] = path;
      if (key === "instructions" && got.words && got.files[got.words] !== undefined) return { file: got.words, line: 1 };
      const list = (got.blueprint as unknown as Record<string, unknown>)[String(key)];
      if (got.origins[String(key)] && item !== undefined && Array.isArray(list)) {
        const i = typeof item === "number" ? item : list.findIndex((x) => keyOf(x) === item);
        const from = got.origins[String(key)]![i];
        if (from?.file) return { file: from.file, line: lineIn(got.docs.get(from.file)!, [...from.at, ...rest]) };
        if (from) return { line: lineIn(got.docs.get(MAIN)!, [...from.at, ...rest]) };
      }
      return { line: lineIn(got.docs.get(MAIN)!, path) };
    },
  };
}

/** What an item of a list is known by. */
export function keyOf(item: unknown): string | undefined {
  if (!item || typeof item !== "object") return undefined;
  const o = item as Record<string, unknown>;
  for (const k of ["alias", "name", "id", "agent", "base", "platform", "file"]) if (typeof o[k] === "string") return o[k] as string;
  return undefined;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A change names an item of a list that is not there. */
export class NoSuch extends Error { override name = "NoSuch"; constructor(key: string, has: string[]) { super(`there is no "${key}" to change${has.length ? `; there is ${has.slice(0, 12).join(", ")}` : ""}. It may have been taken out meanwhile. To add one, give it its own name as well`); } }

/**
 * JSON merge patch (RFC 7386) with one addition: a list whose items have a name may be patched by name,
 * so { tools: { chase: { use: "..." }, old: null } } changes one tool, drops another and leaves the rest alone.
 */
export function patched(value: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;
  if (Array.isArray(value)) {
    const out = [...value];
    for (const [key, p] of Object.entries(patch)) {
      const i = out.findIndex((x) => keyOf(x) === key);
      if (p === null) { if (i >= 0) out.splice(i, 1); }
      else if (i >= 0) out[i] = patched(out[i], p);
      else {
        // One that is new brings its own name. Without it, this was meant for one that somebody has taken out meanwhile.
        const added = patched({}, p);
        if (isObject(added) && keyOf(added) === undefined) throw new NoSuch(key, out.map(keyOf).filter((x) => x !== undefined));
        out.push(added);
      }
    }
    return out;
  }
  const out: Record<string, unknown> = isObject(value) ? { ...value } : {};
  for (const [key, p] of Object.entries(patch)) {
    if (key === "__proto__") continue;
    if (p === null) delete out[key];
    else out[key] = patched(out[key], p);
  }
  return out;
}

/**
 * Applies a patch and gives the files that changed, as text; null for one to take away. What was in a file of its own stays
 * there, and a new tool or flow goes beside the others. `said`: what a person should hear of it, such as a value that others share.
 */
export function change(source: string | Folder, patch: unknown, said: string[] = []): Record<string, string | null> {
  const got = load(typeof source === "string" ? { read: (p) => (p === MAIN ? source : undefined) } : source);
  if (got.faults.length) { const f = got.faults[0]!; throw new Error(`${f.file ?? MAIN} cannot be read, so it cannot be changed: line ${f.line}: ${f.says.split("\n")[0]}`); }
  const next = patched(got.blueprint, patch);
  if (!isObject(next)) throw new Error("a blueprint is a set of named parts");
  const out: Record<string, string | null> = {};
  const main: Record<string, unknown> = { ...next };
  if (got.words !== undefined && typeof next.instructions === "string") {
    if (next.instructions !== got.files[got.words]) out[got.words] = next.instructions;
    main.instructions = { file: got.words };
  }
  for (const key of SPLIT) {
    const from = got.origins[key], list = next[key], old = (got.blueprint as unknown as Record<string, unknown[]>)[key];
    if (!from?.some((o) => o.file) || !Array.isArray(list) || !old) continue;
    const parts = new Map<string, unknown[]>(from.filter((o) => o.file).map((o) => [o.file!, []]));
    const own: unknown[] = [];
    for (const item of list) {
      const was = old.findIndex((x) => x === item || (keyOf(x) !== undefined && keyOf(x) === keyOf(item)));
      // A new one joins the last file where every other one is in a file.
      const file = was >= 0 ? from[was]!.file : from.every((o) => o.file) ? from.at(-1)!.file : undefined;
      if (file) parts.get(file)!.push(item); else own.push(item);
    }
    const whole = new Map([...parts.keys()].map((f) => [f, !Array.isArray(got.docs.get(f)!.js)]));
    for (const [file, items] of parts) {
      const part = got.docs.get(file)!;
      const value = whole.get(file) && items.length === 1 ? items[0] : items;
      if (!items.length) { out[file] = null; continue; }
      if (equal(value, part.js)) continue;
      settled(part.doc, value, keyOf, said);
      out[file] = printed(part.doc, got.files[file]!);
    }
    // agent.yaml keeps its pointers where they are, and its own items in their order.
    const raw = (got.raw[key] as unknown[]) ?? [];
    const kept: unknown[] = [];
    let n = 0;
    for (const x of raw) { const file = pointer(x); if (file !== undefined) { if (out[file] !== null) kept.push(x); } else if (n < own.length) kept.push(own[n++]); }
    main[key] = [...kept, ...own.slice(n)];
  }
  // Read as an empty list where the file says nothing of tools; that is not a change to write down.
  if (got.raw.tools === undefined && Array.isArray(main.tools) && !main.tools.length) delete main.tools;
  if (!equal(main, got.raw)) {
    const { doc } = got.docs.get(MAIN)!;
    if (!isMap(doc.contents)) doc.contents = doc.createNode({}) as never;
    settled(doc, main, keyOf, said);
    order(doc.contents as unknown as YAMLMap);
    out[MAIN] = printed(doc, got.files[MAIN]!);
  }
  return out;
}

/** One file of named parts, such as a rule book, with a patch put in. Notes and layout stay as they were typed. */
export function changeText(was: string, patch: unknown): string {
  const doc = parseDocument(was); if (doc.errors.length) throw new Error(`it cannot be read, so it cannot be changed: ${doc.errors[0]!.message.split("\n")[0]}`);
  const next = patched(doc.toJS(), patch); if (!isObject(next) || !isMap(doc.contents)) throw new Error("it is a set of named parts");
  settled(doc, next, keyOf); return printed(doc, was);
}

/** A new file. */
export function write(blueprint: Partial<Blueprint>): string {
  const doc = new Document(blueprint);
  order(doc.contents as unknown as YAMLMap);
  doc.commentBefore = " Everything about this agent. Change it here or on the page; `patchbay check` says what is wrong with it.";
  return print(doc, "");
}

/** New parts go where the schema puts them; parts already there keep their order. */
function order(map: YAMLMap): void {
  const rank = Object.keys(BLUEPRINT.properties!);
  const at = (p: Pair) => { const i = rank.indexOf(String(isScalar(p.key) ? p.key.value : p.key)); return i < 0 ? rank.length : i; };
  const placed: Pair[] = [];
  for (const pair of map.items as Pair[]) {
    if (!isPair(pair)) continue;
    const inFile = (pair.key as Node)?.range !== undefined && (pair.key as Node)?.range !== null;
    if (inFile) { placed.push(pair); continue; }
    const i = placed.findIndex((p) => at(p) > at(pair));
    if (i < 0) placed.push(pair); else placed.splice(i, 0, pair);
  }
  map.items = placed as never;
}
