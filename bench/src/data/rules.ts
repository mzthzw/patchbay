// Rule books: what each says, changes to it, and what the checker found. A change shows at once and is saved from the copy
// it was made on. The whole of a book is looked over by the server, after the change is in.
import type { Checked, Finding } from "../../../src/rules/check.ts";
import type { Rule, RuleBook, Table } from "../../../src/rules/types.ts";
import type { BookFull } from "../../../src/server/api.ts";
import { diff, keepSame, merge, reverse } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { ask, type Refused } from "./api.ts";
import { notice, quiet } from "./state.ts";

export type { BookFull, Checked, Finding, Rule, RuleBook, Table };
export interface BookRow { name: string; title: string; about: string; rules: number }
/** What was found, and in which copy of the book. */
export interface Look { of: string; got: Checked }
export const books = store<{ rows: BookRow[] | null; bad: string; full: Record<string, BookFull>; missing: Record<string, string>; looked: Record<string, Look>; looking: Record<string, boolean> }>({ rows: null, bad: "", full: {}, missing: {}, looked: {}, looking: {} });

const at = (name: string) => `/rules/${encodeURIComponent(name)}`, words = (x: unknown) => x instanceof Error ? x.message : String(x);
const put = (name: string, book: BookFull) => books.set((s) => ({ full: { ...s.full, [name]: keepSame(s.full[name], book) }, rows: s.rows?.map((r) => r.name === name ? keepSame(r, { name, title: book.title, about: book.about, rules: book.rules.length }) : r) ?? null }));

export const loadBooks = () => ask<BookRow[]>("GET", "/rules").then((rows) => books.set((s) => ({ rows: keepSame(s.rows, rows), bad: "" })), (x) => books.set({ bad: words(x) }));
export const loadBook = (name: string) => ask<BookFull>("GET", at(name)).then((b) => { put(name, b); books.set((s) => { const missing = { ...s.missing }; delete missing[name]; return { missing }; }); }, (x) => books.set((s) => ({ missing: { ...s.missing, [name]: (x as Refused).status === 404 ? "none" : words(x) } })));
export async function makeBook(title: string): Promise<BookFull> {
  const taken = new Set(books.get().rows?.map((r) => r.name)), stem = title.toLowerCase().replace(/[^a-z\d]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "rules"; let name = /^[a-z]/.test(stem) ? stem : `rules-${stem}`; for (let n = 2; taken.has(name); n++) name = `${stem}-${n}`;
  const b = await ask<BookFull>("POST", "/rules", { name, title, about: "" }); put(name, b); await loadBooks(); return b;
}

/** What the checker says of a book, again a moment after its last change. */
const due = new Map<string, ReturnType<typeof setTimeout>>();
export function look(name: string, wait = 0) {
  clearTimeout(due.get(name)); due.set(name, setTimeout(async () => {
    const of = books.get().full[name]?.revision; if (!of || books.get().looked[name]?.of === of) return; books.set((s) => ({ looking: { ...s.looking, [name]: true } }));
    try { const got = await ask<Checked>("POST", `${at(name)}/check`); if (books.get().full[name]?.revision !== of) return look(name); books.set((s) => ({ looked: { ...s.looked, [name]: { of, got: keepSame(s.looked[name]?.got, got) } } })); } catch { /* the last word stands */ }
    books.set((s) => ({ looking: { ...s.looking, [name]: false } }));
  }, wait));
}

// One save at a time for each book, each made from the copy the last one left.
const line = new Map<string, Promise<unknown>>(), stands = new Map<string, string>();
async function send(name: string, patch: unknown): Promise<BookFull> {
  for (let n = 0; ; n++) try { const b = await ask<BookFull>("PATCH", at(name), patch, undefined, stands.get(name) ?? books.get().full[name]?.revision); stands.set(name, b.revision); return b; }
  catch (x) { const clash = (x as Refused).status === 409 ? (x as Refused).clash : undefined; if (!clash || clash.both.length || n > 4) throw x; stands.set(name, clash.now); }
}
const turns = new Map<string, number>();
export function changeBook(name: string, patch: Record<string, unknown>, says?: string): Promise<boolean> {
  const was = books.get().full[name]; if (!was) return Promise.resolve(false); const back = reverse(was, patch) as Record<string, unknown>, mine = (turns.get(name) ?? 0) + 1; turns.set(name, mine); put(name, merge(was, patch) as BookFull);
  const it = (line.get(name) ?? Promise.resolve()).then(async () => {
    try { const b = await send(name, patch); if (turns.get(name) === mine) put(name, b); else books.set((s) => ({ full: { ...s.full, [name]: { ...s.full[name]!, revision: b.revision } } })); if (says) notice(says, { undo: () => { quiet(); void changeBook(name, back); } }); look(name, 500); return true; }
    catch (x) { stands.delete(name); notice((x as Refused).status === 409 ? "Not saved. Somebody changed the same place, and theirs is shown." : `Not saved. ${words(x)}`, { bad: true }); await loadBook(name); const now = books.get().full[name]; if (now) stands.set(name, now.revision); return false; }
  }); line.set(name, it); return it;
}

/** One rule may stand twice, for before a day and from it on. */
export const keyOf = (r: Pick<Rule, "id" | "starts">) => r.starts ? `${r.id} ${r.starts}` : r.id;
/** The change that makes one rule another, or takes it out. Where its id stands twice the list goes whole. */
export function patchRule(b: Pick<RuleBook, "rules">, key: string, next: Rule | null): Record<string, unknown> {
  const i = b.rules.findIndex((r) => keyOf(r) === key), was = b.rules[i]; if (!was) return {}; const alone = b.rules.filter((r) => r.id === was.id).length === 1 && (!next || next.id === was.id);
  return { rules: alone ? { [was.id]: next ? diff(was, next) : null } : next ? b.rules.with(i, next) : b.rules.toSpliced(i, 1) };
}
export function patchTable(b: Pick<RuleBook, "tables">, i: number, next: Table | null): Record<string, unknown> {
  const all = b.tables ?? [], was = all[i]; if (!was) return {}; const alone = all.filter((t) => t.id === was.id).length === 1 && (!next || next.id === was.id);
  return { tables: alone ? { [was.id]: next ? diff(was, next) : null } : next ? all.with(i, next) : all.toSpliced(i, 1) };
}
/** The next id in the way the book already counts: LP-14 after LP-13. */
export function nextId(b: Pick<RuleBook, "rules" | "name">): string {
  let stem = "", most = 0, wide = 2; for (const r of b.rules) { const m = /^(.*?)(\d+)$/.exec(r.id); if (m && Number(m[2]) >= most) { stem = m[1]!; most = Number(m[2]); wide = m[2]!.length; } }
  return `${stem || `${b.name.split("-").map((w) => w[0]).join("").toUpperCase().padEnd(2, "R").slice(0, 3)}-`}${String(most + 1).padStart(wide, "0")}`;
}
