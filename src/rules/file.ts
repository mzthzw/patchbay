// rules/<name>.yaml as it is on disk: read with the line of everything in it, its shape checked, and changed without
// losing a comment. Used by the commands and the checker, never by a running agent.
import { existsSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMap, isSeq, LineCounter, parseDocument, stringify, type Document } from "yaml";
import { shapeFaults } from "../blueprint/shape.ts";
import { SPAN, type Schema } from "../blueprint/schema.ts";
import type { Rule, RuleBook, Table } from "./types.ts";

export interface FileFault { line?: number; at: string; says: string }
export interface BookFile { name: string; text: string; doc: Document; book?: RuleBook; faults: FileFault[]; /** The line of a place, or of the nearest thing around it that is there. Rules, tables and rows go by id or number. */ line(at: readonly (string | number)[]): number | undefined }

const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const text = (description: string, more: Partial<Schema> = {}): Schema => ({ type: "string", description, ...more }), any: Schema = {};
const object = (properties: Record<string, Schema>, required: string[] = [], more: Partial<Schema> = {}): Schema => ({ type: "object", properties, required, additionalProperties: false, ...more });
const map = (of: Schema | true = true): Schema => ({ type: "object", additionalProperties: of }), list = (items: Schema): Schema => ({ type: "array", items }), one = (...all: string[]): Schema => ({ type: "string", enum: all });
const day = text("A day, as 2026-06-15", { pattern: "^\\d{4}-\\d\\d-\\d\\d$" }), span = text("How long, e.g. 3 working days", { pattern: SPAN });
const TYPES = ["text", "number", "whole", "money", "date", "moment", "yes/no", "choice", "list"], CODE = { pattern: "^[A-Z]{3}$" };
const who: Schema = { oneOf: [] };
who.oneOf!.push(one("person"), object({ platform: text("Whose call it is"), call: text("A read that finds who"), with: map(), field: text("Where their e-mail address is in the answer") }, ["platform", "call", "field"]), object({ group: text("A group named in the book") }, ["group"]), object({ table: text("A table whose column `who` says") }, ["table"]), list(who));
const read = object({ call: text("The read"), with: map(), give: text("Where in the answer it is") }, ["call", "give"]);
const fact = (deep: boolean): Schema => object({ type: one(...TYPES), about: text("What it is"), choices: list(text("One of them")), range: list(any), currency: text("Of a bare number", CODE), at: any, read: any, else: any, ...(deep ? { of: map(fact(false)) } : {}) }, ["type"]);
/** What follows from a rule. `do` tells them apart, so each is checked by its own. */
const ACTS: Record<string, Schema> = {
  stop: object({ do: one("stop"), tell: text("What the agent is told, and may pass on") }, ["do", "tell"]), allow: object({ do: one("allow") }, ["do"]),
  ask: object({ do: one("ask"), who, within: span, late: any, not: text("Whose yes does not count") }, ["do", "who"]),
  need: object({ do: one("need"), call: text("What must have been done first"), with: map(), that: text("What must be true of its answer"), tell: text("What the agent is told") }, ["do", "call", "tell"]),
  limit: object({ do: one("limit"), most: { type: "number", minimum: 0, description: "The most" }, of: text("`calls`, or an amount to add up"), currency: text("Of the amount", CODE), per: any }, ["do", "most", "of", "per"]),
  set: object({ do: one("set"), field: text("The field"), to: any }, ["do", "field", "to"]), hide: object({ do: one("hide"), fields: list(text("A field")) }, ["do", "fields"]),
  only: object({ do: one("only"), list: text("The list in the answer"), where: text("Which of it stay") }, ["do", "list", "where"]), look: object({ do: one("look"), table: text("The table that decides") }, ["do", "table"]), say: object({ do: one("say"), text: text("What is said") }, ["do", "text"]),
};
const rule = object({ id: text("Kept for good once used, e.g. PAY-04", { pattern: "^[A-Za-z][A-Za-z0-9_.-]*$" }), says: text("The rule in one sentence"), from: object({ file: text("The document"), at: text("The clause"), quote: text("Its words") }, ["file", "at"]), on: any, when: text("When it applies"), then: any, held: one("code", "read"), owner: text("Whose rule it is"), starts: day, ends: day, beats: list(text("A rule")), also: list(text("A rule")), tests: list(object({ given: map(), is: one("applies", "not") }, ["given", "is"])) }, ["id", "says", "on", "then"]);
const table = object({ id: text("Its name"), about: text("What it decides"), starts: day, ends: day, in: list(object({ name: text("A fact"), type: one(...TYPES.filter((t) => t !== "list" && t !== "moment")), choices: list(text("One of them")), range: list(any), currency: text("Of a bare number", CODE), is: text("How it is worked out") }, ["name", "type"])), out: list(object({ name: text("stop, ask, say, allow or a name of your own"), type: one("text", "number", "money", "yes/no", "date", "who") }, ["name", "type"])), pick: one("first", "only", "all"), rows: list(object({ if: map(), then: map(), note: text("Why") }, ["if", "then"])) }, ["id", "in", "out", "pick", "rows"]);
export const BOOK: Schema = object({
  patchbay: { type: "integer", enum: [1] }, name: text("The same as the file's name", { pattern: NAME.source }), title: text("What people call it"), about: text("What it covers"),
  currency: text("Of a bare number beside money", CODE), rates: object({ to: text("The currency", CODE), on: day, each: map({ type: "number" }) }, ["to", "on", "each"]),
  calendar: object({ zone: text("Europe/London"), week: text("mon-fri"), hours: text("09:00-17:00"), off: list(day) }, ["zone"]), day: text("The day whose rules hold"), groups: map(object({ about: text("Who they are"), people: list(text("An e-mail address")) }, ["about"])),
  facts: map(fact(true)), words: map(text("What it means")), tables: list(table), rules: list(rule),
}, ["patchbay", "name", "title", "rules"]);

/** Read once for each text: the check of one agent asks for its books at every tool. Each reader has the rules as a copy of its own. */
const books = new Map<string, BookFile>();
export function readBook(source: string, name = ""): BookFile {
  const key = `${name}\n${source}`, had = books.get(key) ?? bookAnew(source, name); books.delete(key); books.set(key, had); if (books.size > 24) books.delete(books.keys().next().value!);
  return { ...had, faults: had.faults.map((f) => ({ ...f })), ...(had.book ? { book: structuredClone(had.book) } : {}) };
}
function bookAnew(source: string, name: string): BookFile {
  const lines = new LineCounter(), doc = parseDocument(source, { lineCounter: lines, uniqueKeys: true });
  const lineAt = (offset: number | undefined) => (offset === undefined ? undefined : lines.linePos(offset).line);
  const line = (at: readonly (string | number)[]): number | undefined => {
    let node: any = doc.contents, found = lineAt(node?.range?.[0]);
    for (const step of at) {
      if (isMap(node)) { const pair: any = node.items.find((p: any) => String(p.key?.value ?? p.key) === String(step)); if (!pair) return found; found = lineAt(pair.key?.range?.[0]) ?? found; node = pair.value; }
      else if (isSeq(node)) { const n = node.items.findIndex((x: any) => isMap(x) && String(x.get("id") ?? x.get("name") ?? "") === String(step)), item: any = node.items[n >= 0 ? n : Number(step)]; if (!item) return found; found = lineAt(item.range?.[0]) ?? found; node = item; }
      else return found;
    }
    return found;
  };
  const out: BookFile = { name, text: source, doc, faults: [], line };
  const wrong = (at: readonly (string | number)[], says: string, on = line(at)) => out.faults.push({ at: at.join("."), says, ...(on === undefined ? {} : { line: on }) });
  if (doc.errors.length) { for (const e of doc.errors) wrong([], e.message.split("\n")[0]!.replace(/ at line \d+.*$/, ""), lineAt(e.pos[0])); return out; }
  const value = doc.toJS({ maxAliasCount: 100 }) as RuleBook;
  shapeFaults(value, BOOK, (at, says) => wrong(at, says));
  for (const [i, r] of (Array.isArray(value?.rules) ? value.rules : []).entries()) {
    const act = r?.then as { do?: string } | undefined;
    if (!r || typeof r !== "object" || !("then" in r)) continue;
    if (!act || typeof act !== "object" || !ACTS[act.do ?? ""]) { wrong(["rules", i, "then", "do"], `"do" should be one of ${Object.keys(ACTS).join(", ")}`); continue; }
    shapeFaults(act, ACTS[act.do!]!, (at, says) => wrong(["rules", i, "then", ...at], says));
  }
  if (name && value?.name && value.name !== name) wrong(["name"], `the file is called ${name}.yaml, so its name should be "${name}"`);
  if (!out.faults.length) out.book = value;
  return out;
}

export const isBookName = (s: string): boolean => NAME.test(s);
export const bookPath = (root: string, name: string): string => join(root, "rules", `${name}.yaml`);
export const bookNames = (root: string): string[] => (existsSync(join(root, "rules")) ? readdirSync(join(root, "rules")).filter((f) => f.endsWith(".yaml") && NAME.test(f.slice(0, -5))).map((f) => f.slice(0, -5)).sort() : []);
export const openBook = (root: string, name: string): BookFile | undefined => (NAME.test(name) && existsSync(bookPath(root, name)) ? readBook(readFileSync(bookPath(root, name), "utf8"), name) : undefined);
/** All of the file or none of it, whatever stops the program. */
export function save(path: string, content: string): void { const beside = `${path}.${process.pid}.new`; writeFileSync(beside, content); renameSync(beside, path); }

const WIDE = { lineWidth: 0 } as const;
/** The file with rules (or tables) put in at the end of theirs. Everything else, comments too, stays as it was. */
export function withMore(file: BookFile, more: { rules?: Rule[]; tables?: Table[] }): string {
  const doc = file.doc.clone();
  for (const key of ["tables", "rules"] as const) for (const x of more[key] ?? []) { if (!isSeq(doc.get(key))) doc.set(key, doc.createNode([])); (doc.get(key) as any).flow = false; doc.addIn([key], doc.createNode(x)); }
  return doc.toString(WIDE);
}
export const newBook = (name: string, title: string, about: string): string => stringify({ patchbay: 1, name, title, about, rules: [] }, WIDE);
