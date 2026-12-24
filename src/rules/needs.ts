// The calls a rule book makes for itself when it is held at some places: what its facts are read from, who it asks, and what
// it says must come first. An agent that lacks one is stopped by its own rules, which is better known before it runs.
import { formula, readFor, ready, type ReadyBook, type ReadyRule } from "./book.ts";
import { dotted, parse, walk, type Node } from "./language.ts";
import { watches, type Place } from "./place.ts";
import { whoIn } from "./tables.ts";
import type { RuleBook, Who } from "./types.ts";

export interface Needed { book: string; rule: string; call: string; /** As a sentence goes on after the call: "the fact space is read from it". */ why: string; /** Where it is written in the book. */ at: string[]; /** Something that must come first, not a read of the rules' own. */ first?: true }

export function needs(books: readonly RuleBook[], places: readonly Place[], today?: string): Needed[] {
  const out: Needed[] = [];
  for (const b of books.map((x) => ready(x).ready)) for (const r of b.rules) {
    if (!r.rule.then?.do || (today && !b.book.day && r.rule.ends && today > r.rule.ends)) continue;
    const here = places.filter((p) => r.on.some((o) => watches(o, p)));
    if (here.length) ofRule(b, r, here, (n) => { if (!out.some((x) => x.book === b.book.name && x.call === n.call && x.why === n.why)) out.push({ book: b.book.name, rule: r.rule.id, ...n }); });
  }
  return out;
}

function ofRule(b: ReadyBook, r: ReadyRule, places: Place[], add: (n: Omit<Needed, "book" | "rule">) => void): void {
  const seen = new Set<string>(), words = [...b.words.keys()], t = r.rule.then;
  const text = (v: unknown): void => {
    if (typeof v === "string") for (const source of formula(v) !== undefined ? [formula(v)!] : [...v.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!)) { try { look(parse(source, words)); } catch { /* The book's own check says so. */ } }
    else if (v && typeof v === "object") Object.values(v).forEach(text);
  };
  const who = (w: Who | undefined, at: string[]): void => { if (!w || w === "person") return; if (Array.isArray(w)) w.forEach((x) => who(x, at)); else if ("call" in w) { add({ call: w.call, why: "it says who has to agree", at }); text(w.with); } else if ("table" in w) table(w.table.split(".")[0]!); };
  const fact = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const p of places) { const read = readFor(b, name, p); if (read) { add({ call: read.call, why: `the fact ${name} is read from it`, at: ["facts", name, "read"] }); text(read.with); } }
  };
  const table = (id: string): void => {
    if (seen.has(`look ${id}`)) return;
    seen.add(`look ${id}`);
    for (const { table: one } of b.versions.get(id) ?? []) {
      for (const c of one.in) { if (c.is) text(`= ${c.is}`); else name(c.name.split(".")); }
      for (const [i, row] of one.rows.entries()) for (const [k, v] of Object.entries(row.then)) if (v && typeof v === "object") who(whoIn(v), ["tables", id, "rows", String(i + 1), k]);
    }
  };
  const name = (path: string[]): void => { for (let i = path.length; i > 0; i--) { const one = path.slice(0, i).join("."); if (Object.hasOwn(b.env.facts, one)) return fact(one); } };
  const look = (n: Node | undefined): void => { if (n) walk(n, (x) => {
    const path = dotted(x);
    if (path) name(path);
    if (x.k === "word" && !seen.has(`word ${x.word}`)) { seen.add(`word ${x.word}`); look(b.words.get(x.word)); }
    if (x.k === "call" && x.fn === "look" && x.args[0]?.k === "lit") table(String(x.args[0].v));
  }); };
  look(r.tree); look(r.alsoTree);
  if (t.do === "need") { add({ call: t.call, why: "the rule wants it done first", at: ["rules", r.rule.id, "then", "call"], first: true }); text(t.with); }
  if (t.do === "ask") { who(t.who, ["rules", r.rule.id, "then", "who"]); if (t.late && t.late.do === "ask") who(t.late.who, ["rules", r.rule.id, "then", "late"]); }
  if (t.do === "look") table(t.table);
}
