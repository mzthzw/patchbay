// knowledge/<name>/base.yaml as it is on disk: read with the line of everything in it, its shape checked, and changed without
// losing a comment. Used by the commands and the page, never by a running agent.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMap, isSeq, LineCounter, parseDocument, stringify } from "yaml";
import { shapeFaults } from "../blueprint/shape.ts";
import type { Schema } from "../blueprint/schema.ts";
import { isZone, readCron } from "../runtime/clock.ts";
import { reportAt, builtIn, headAt } from "./kept.ts";
import { LANGUAGES } from "./stem.ts";
import type { Base, From } from "./types.ts";

export interface BaseFault { line?: number; at: string; says: string }
export interface BaseFile { name: string; dir: string; text: string; /** As written, right or wrong. */ raw: Partial<Base>; base?: Base; faults: BaseFault[]; line(at: readonly (string | number)[]): number | undefined }

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, EVERY = "^\\d+ ?(minutes?|hours?|days?|weeks?)$";
const text = (description: string, more: Partial<Schema> = {}): Schema => ({ type: "string", description, ...more }), any: Schema = {}, yes: Schema = { type: "boolean" };
const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({ type: "object", properties, required, additionalProperties: false });
const map: Schema = { type: "object", additionalProperties: true }, list = (items: Schema): Schema => ({ type: "array", items }), one = (...all: string[]): Schema => ({ type: "string", enum: all }), whole = (description: string, minimum = 1): Schema => ({ type: "integer", minimum, description });
const id = text("Its name, e.g. handbook", { pattern: "^[a-z][a-z0-9]*([-_][a-z0-9]+)*$" }), path = text("From the base's own folder, e.g. papers");
/** A source, by where it comes from. */
const FROM: Record<From["from"], Schema> = {
  folder: object({ id, from: one("folder"), path, match: any, not: any, link: text("Where each file can be opened, with {path}") }, ["id", "from", "path"]),
  site: object({ id, from: one("site"), start: text("The first page", { pattern: "^https?://\\S+$" }), within: text("Addresses must start so"), not: any, most: whole("Pages at most") }, ["id", "from", "start"]),
  platform: object({ id, from: one("platform"), call: text("A read in the catalogue"), with: map, key: text("What tells one item from another"), title: text("The field that is its title"), text: list(text("A field that holds words")), link: text("Its address, with fields in braces"), changed: text("The field that says when it changed"), not: map, open: object({ call: text("The read of one item"), with: map, text: list(text("A field")), file: text("The field that holds the file's name") }, ["call", "with"]), may: object({ call: text("A read that works only for somebody who may see the item"), with: map }, ["call", "with"]), pages: whole("Pages of the list at most") }, ["id", "from", "call", "title", "text"]),
  answers: object({ id, from: one("answers"), path }, ["id", "from", "path"]),
  table: object({ id, from: one("table"), path, key: list(text("A column that picks out a row")), sheet: text("The sheet it is on"), title: text("What it is called"), about: text("What it gives") }, ["id", "from", "path", "key"]),
};
const BASE: Schema = object({
  patchbay: { type: "integer", enum: [1] }, name: text("The same as its folder's", { pattern: NAME.source }), title: text("What people call it"), about: text("What is in it and when to look there"), language: one(...LANGUAGES),
  sources: list(any), cut: object({ by: one("heading", "page", "record", "size"), most: whole("Words in a piece at most", 40), overlap: whole("Words two pieces share", 0) }, ["by"]),
  search: object({ meaning: object({ through: one("voyage", "bedrock", "vertex", "foundry", "local"), model: text("The model"), size: whole("Numbers in a vector"), at: text("A region, a resource or an address") }, ["through", "model"]), give: whole("Pieces given to the model") }),
  words: list(list(text("A word"))), readers: any, refresh: object({ every: text("e.g. 6 hours", { pattern: EVERY }), cron: text("e.g. 0 6 * * 1"), zone: text("e.g. Europe/London"), events: yes }),
  answers: object({ cite: one("always", "when asked"), only: yes, old: object({ days: whole("Older than this"), tell: text("What is said then") }, ["days", "tell"]) }),
  settled: list(object({ keep: text("What counts"), drop: text("What is no longer found"), because: text("Why") }, ["keep", "drop"])), store: object({ id: one("file", "postgres", "azure-ai-search", "opensearch", "vertex", "vectorize"), options: map }, ["id"]),
  tests: list(object({ ask: text("The question"), as: any, finds: list(text("Words the right piece holds")), never: list(text("Words nobody asking so may be given")), says: text("What an agent's answer must hold") }, ["ask", "finds"])),
}, ["patchbay", "name", "title", "sources"]);

/** Inside the base's own folder: no way up, nothing hidden, no other place on this machine. */
export const ownPath = (p: string): boolean => !!p && !/^[/~]|\\|(^|\/)\.|:|\0/.test(p);

export function readBase(source: string, name = "", dir = ""): BaseFile {
  const lines = new LineCounter(), doc = parseDocument(source, { lineCounter: lines, uniqueKeys: true }), lineAt = (o: number | undefined) => (o === undefined ? undefined : lines.linePos(o).line);
  const line = (at: readonly (string | number)[]): number | undefined => {
    let node: any = doc.contents, found = lineAt(node?.range?.[0]);
    for (const s of at) {
      if (isMap(node)) { const pair: any = node.items.find((p: any) => String(p.key?.value ?? p.key) === String(s)); if (!pair) return found; found = lineAt(pair.key?.range?.[0]) ?? found; node = pair.value; }
      else if (isSeq(node)) { const n = node.items.findIndex((x: any) => isMap(x) && String(x.get("id") ?? "") === String(s)), item: any = node.items[n >= 0 ? n : Number(s)]; if (!item) return found; found = lineAt(item.range?.[0]) ?? found; node = item; }
      else return found;
    }
    return found;
  };
  const out: BaseFile = { name, dir, text: source, raw: {}, faults: [], line }, wrong = (at: readonly (string | number)[], says: string, on = line(at)) => void out.faults.push({ at: at.join("."), says, ...(on === undefined ? {} : { line: on }) });
  if (doc.errors.length) { for (const e of doc.errors) wrong([], e.message.split("\n")[0]!.replace(/ at line \d+.*$/, ""), lineAt(e.pos[0])); return out; }
  const b = doc.toJS({ maxAliasCount: 100 }) as Base; if (b && typeof b === "object" && !Array.isArray(b)) out.raw = b;
  shapeFaults(b, BASE, (at, says) => wrong(at, says));
  if (out.faults.length) return out;
  if (name && b.name !== name) wrong(["name"], `the folder is called ${name}, so its name should be "${name}"`);
  const ids = new Set<string>();
  b.sources.forEach((s, i) => {
    if (typeof s?.id === "string") { if (ids.has(s.id)) wrong(["sources", i, "id"], `there are two sources called "${s.id}"`); ids.add(s.id); }
    const shape = FROM[s?.from as From["from"]]; if (!shape) return wrong(["sources", i, "from"], `"from" should be one of ${Object.keys(FROM).join(", ")}`);
    shapeFaults(s, shape, (at, says) => wrong(["sources", i, ...at], says));
    if ("path" in s && typeof s.path === "string" && !ownPath(s.path)) wrong(["sources", i, "path"], `"${s.path}" must be inside knowledge/${name || b.name}, such as papers: put the files there with \`patchbay kb add\``);
  });
  if (b.readers !== undefined && b.readers !== "everyone" && b.readers !== "source") {
    if (!Array.isArray(b.readers)) wrong(["readers"], '"readers" should be everyone, source, or a list of groups with what each may see');
    // One that names nothing would leave what it was meant to keep back open to everybody else.
    else b.readers.forEach((r, i) => { shapeFaults(r, object({ group: text("A group, an address, or everyone"), sources: list(text("A source, or part of one")) }, ["group", "sources"]), (at, says) => wrong(["readers", i, ...at], says)); if (Array.isArray(r?.sources)) for (const [n, s] of r.sources.entries()) if (typeof s === "string" && !ids.has(s.split("/")[0]!)) wrong(["readers", i, "sources", n], `there is no source "${s.split("/")[0]}"${ids.size ? `; there ${ids.size === 1 ? "is" : "are"} ${[...ids].join(", ")}` : ""}`); });
  }
  if (b.refresh?.cron) try { readCron(b.refresh.cron); } catch (e) { wrong(["refresh", "cron"], (e as Error).message); }
  if (b.refresh?.zone && !isZone(b.refresh.zone)) wrong(["refresh", "zone"], `"${b.refresh.zone}" is not a time zone; write it as Europe/London`);
  if (!out.faults.length) out.base = { ...b, about: b.about ?? "", tests: b.tests ?? [] };
  return out;
}

export const isBaseName = (s: string): boolean => NAME.test(s) && s.length <= 60;
export const baseDir = (root: string, name: string): string => join(root, "knowledge", name);
export const basePath = (root: string, name: string): string => join(baseDir(root, name), "base.yaml");
export const baseNames = (root: string): string[] => { const at = join(root, "knowledge"); return existsSync(at) ? readdirSync(at).filter((n) => NAME.test(n) && existsSync(basePath(root, n))).sort() : []; };
export const openBase = (root: string, name: string): BaseFile | undefined => (NAME.test(name) && existsSync(basePath(root, name)) ? readBase(readFileSync(basePath(root, name), "utf8"), name, baseDir(root, name)) : undefined);
/** All of the file or none of it, whatever stops the program. */
export function save(at: string, content: string | Uint8Array): void { const beside = `${at}.${process.pid}.new`; writeFileSync(beside, content); renameSync(beside, at); }
export const newBase = (b: { name: string; title: string; about: string; sources?: From[]; readers?: Base["readers"] }): string => stringify({ patchbay: 1, name: b.name, title: b.title, about: b.about, sources: b.sources ?? [], ...(b.readers ? { readers: b.readers } : {}), tests: [] }, { lineWidth: 0 });
export const revisionOfBase = (f: Pick<BaseFile, "name" | "text">): string => createHash("sha256").update(f.name).update("\0").update(f.text).digest("hex").slice(0, 12);

/** Sources that show nothing to anybody, each with why. `uses`: the platforms of one agent, to tell also what a base cannot ask
 * through that agent: a platform says who may read only to somebody who is signed in to it. */
export function unseen(b: Pick<Base, "sources" | "readers">, uses?: { id: string; alias?: string; as?: string }[]): { source: string; says: string }[] {
  return b.sources.flatMap((s) => {
    const no = (says: string) => [{ source: s.id, says }];
    if (Array.isArray(b.readers)) return b.readers.some((r) => r.sources.some((x) => x === s.id || x.startsWith(`${s.id}/`))) ? [] : no(`nobody may see what is in ${s.id}: "readers" says who may see each source, and does not name this one`);
    if (s.from !== "platform" || b.readers === "everyone") return [];
    if (!b.readers) return no(`"readers" does not say who may see what comes from ${s.id}, so nobody can: write source, everyone, or a list of groups`);
    const by = s.may ?? s.open, platform = by?.call.split(".")[0];
    if (!by) return no(`${s.id} needs "may": a read that works only for somebody who may see the item. Until then nobody sees it`);
    const use = uses?.find((u) => (u.alias ?? u.id) === platform);
    if (!uses || use?.as === "person") return [];
    return no(use ? `nobody is shown what is in ${s.id}: ${platform} is asked whether the person may read it, and this agent signs in there as itself. Use it with "as: person", or name groups in the base's "readers"` : `nobody is shown what is in ${s.id}: ${platform} is asked whether the person may read it, and this agent does not have ${platform}. Add it with "as: person", or name groups in the base's "readers"`);
  });
}

/** What of a base decides what is found, and by whom. A change to it means that the base has to be read again. */
const counts = (b: Partial<Base>) => JSON.stringify([b.language ?? "en", b.sources, b.cut ?? null, b.search?.meaning ?? null, b.words ?? null, b.readers ?? null, b.settled ?? null]);
/** Whether what was built is what base.yaml says now. */
export function standing(f: BaseFile): "built" | "never" | "changed" {
  const at = builtIn(f.dir); if (!at) return "never";
  try { return counts(headAt(at).base) === counts(f.raw) ? "built" : "changed"; } catch { return "never"; }
}
export { reportAt };
