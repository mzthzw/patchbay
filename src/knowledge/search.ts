// Finds the pieces that answer a question, across one base or several at once.
//
// The store gives candidates by words and, where a service is set, by meaning. They are then read closely: how much of what
// the question asks about a piece holds, whether in its headings, and how near together. The two orders are joined by rank.
// What was found is said plainly: yes, partly or no.
import type { Known } from "../runtime/ports.ts";
import { ASKED, type Label } from "./readers.ts";
import type { Finds, Head, Hit, KeptDoc, KnowledgeStore } from "./store/types.ts";
import { WEIGHT } from "./store/file.ts";
import type { Piece } from "./types.ts";
import { ideasOf, wordsOf, type Idea } from "./words.ts";
import type { Language } from "./stem.ts";
import { rowsFor } from "./tables.ts";

export interface Searched {
  name: string; store: KnowledgeStore; head: Head;
  /** Only these sources of it. */
  sources?: string[];
  /** The question by meaning. Nothing where no service is set or it does not answer. */
  near?: (text: string) => Promise<Float32Array | undefined>;
  /** Whether the place a document came from shows it to this person now: true, false, or nothing where it cannot say.
   * Without it, documents that place decides over are not found at all. */
  gate?: (doc: KeptDoc) => Promise<boolean | undefined>;
}
export interface Ask1 { ask: string; who: ReadonlySet<Label>; give: number; today: string }
export interface Given extends Hit { base: string; score: number; fit: number; /** Holds one word of several that were asked, and not in a heading. */ stray?: true; /** Said word for word. */ exact?: true }
export interface Answer {
  given: Given[]; rows: Piece[]; found: Known;
  /** Words read as another, since nothing has them as written. */
  read: [string, string][];
  /** What to say about lists that hold nothing for what was asked. */
  lists: string[];
  /** Found, and could not be checked with the place they came from. */
  unsure: number;
  /** By meaning as well as by words. */
  meaning: boolean;
}

/** How a close reading is weighed. Set by trying them on the example bases and on published sets; see test/knowledge. */
export const CLOSE = { near: 0.35, heads: 0.25, fit: 0.6, yes: 0.62, partly: 0.36, join: 60, look: 40 };

interface Read { /** How many of the ideas it holds. */ held: number; fit: number; heads: number; near: number; words: number }

/** One piece against the question. `rare`: what each idea weighs, from what this person may read. */
export function closely(ideas: Idea[], rare: number[], usual: [number, number, number], hit: Hit, language: Language): Read {
  const all = rare.reduce((a, b) => a + b, 0) || 1;
  const ways = new Map<string, { idea: number; way: number }[]>();
  ideas.forEach((idea, i) => idea.ways.forEach((w, n) => w.words.forEach((x) => { const l = ways.get(x); if (l) l.push({ idea: i, way: n }); else ways.set(x, [{ idea: i, way: n }]); })));
  const fields = [hit.doc.title, [...hit.piece.heads, ...(hit.piece.also ?? [])].join("\n"), hit.piece.text].map((t) => wordsOf(t, language));
  // How often each word of each way stands in each part.
  const seen = ideas.map((idea) => idea.ways.map((w) => w.words.map(() => [0, 0, 0] as [number, number, number])));
  const places: number[][] = ideas.map(() => []);
  fields.forEach((words, f) => { for (const w of words) for (const { idea, way } of ways.get(w.word) ?? []) { ideas[idea]!.ways[way]!.words.forEach((x, n) => { if (x === w.word) seen[idea]![way]![n]![f as 0]++; }); if (f === 2 && ideas[idea]!.ways[way]!.weight >= 0.6 && places[idea]!.at(-1) !== w.at) places[idea]!.push(w.at); } });
  const long = fields.map((f) => f.length), { k, b, bHead } = WEIGHT;
  const part = (c: [number, number, number]) => (WEIGHT.title * Math.min(15, c[0])) / (1 - bHead + (bHead * long[0]!) / usual[0]) + (WEIGHT.heads * Math.min(15, c[1])) / (1 - bHead + (bHead * long[1]!) / usual[1]) + c[2] / (1 - b + (b * long[2]!) / usual[2]);
  let fit = 0, heads = 0, words = 0;
  const held: boolean[] = [];
  ideas.forEach((idea, i) => {
    let tf = 0, best = 0, top = 0;
    idea.ways.forEach((w, n) => {
      const c = seen[i]![n]!;
      if (!c.every((x) => x[0] + x[1] + x[2] > 0)) return;
      tf += w.weight * Math.min(...c.map(part));
      const sure = w.weight >= 0.9 ? 1 : w.weight >= 0.6 ? 0.9 : 0.5;
      best = Math.max(best, sure);
      if (c.every((x) => x[0] + x[1] > 0)) top = Math.max(top, sure);
    });
    held.push(best > 0);
    fit += rare[i]! * best; heads += rare[i]! * top; words += rare[i]! * ((tf * (k + 1)) / (k + tf));
  });
  // Ideas that follow one another in the question and stand close in the text.
  let near = 0, could = 0;
  for (let i = 0; i + 1 < ideas.length; i++) {
    const w = Math.min(rare[i]!, rare[i + 1]!);
    could += w;
    if (!held[i] || !held[i + 1]) continue;
    let d = Infinity;
    const a = places[i]!, c = places[i + 1]!;
    for (let x = 0, y = 0; x < a.length && y < c.length; ) { d = Math.min(d, Math.abs(c[y]! - a[x]!)); if (a[x]! < c[y]!) x++; else y++; }
    if (d < 25) near += w / Math.max(1, d) ** 0.6;
  }
  return { held: held.filter(Boolean).length, fit: fit / all, heads: heads / all, near: could ? near / could : 0, words };
}

const newest = (a: Hit, b: Hit) => (b.doc.changed ?? "").localeCompare(a.doc.changed ?? "") || (a.piece.id < b.piece.id ? -1 : 1);
const plain = (s: string, language: Language) => wordsOf(s, language, true).map((w) => w.word).join(" ");

export async function search(bases: Searched[], ask: Ask1): Promise<Answer> {
  const refused = new Map<string, Set<string>>(), unsure = new Set<string>(), checked = new Map<string, boolean | undefined>(), read = new Map<string, string>();
  const language = (b: Searched): Language => b.head.base.language ?? "en";
  const whos = bases.map((b) => (b.gate ? new Set([...ask.who, ASKED]) : ask.who));
  const rows: Piece[] = [], lists: string[] = [];
  for (const b of bases) { const r = rowsFor(b.head, ask.ask, ask.who, b.sources, b.name); rows.push(...r.pieces); lists.push(...r.says); }

  const nears = await Promise.all(bases.map((b) => b.near?.(ask.ask)));
  // Ideas are the same for all bases of a language; a word nobody uses is read as the nearest one somebody does.
  const ideas = await Promise.all(bases.map(async (b) => ideasOf(ask.ask, language(b), b.head.base.words)));
  let found: { base: number; finds: Finds }[] = [];
  const find = async () => { found = await Promise.all(bases.map(async (b, i) => ({ base: i, finds: await b.store.find({ ideas: ideas[i]!, ...(nears[i] ? { near: nears[i] } : {}), who: whos[i]!, ...(b.sources ? { sources: b.sources } : {}), without: new Set([...(refused.get(b.name) ?? []), ...[...unsure].filter((k) => k.startsWith(`${b.name}\n`)).map((k) => k.slice(b.name.length + 1))]), most: CLOSE.look, today: ask.today }) }))); };
  await find();
  let again = false;
  for (let i = 0; i < bases.length; i++) {
    const missing = ideas[i]!.filter((_, n) => found.every((f) => (ideas[f.base]!.length === ideas[i]!.length ? !f.finds.holds[n] : true)));
    for (const idea of missing) {
      const word = idea.ways[0]!.words[0]!, near = await bases[i]!.store.spelled?.(word, whos[i]!, bases[i]!.sources);
      if (near) { idea.ways.push({ words: [near], weight: 0.5 }); read.set(word, near); again = true; }
    }
  }
  if (again) await find();

  for (let round = 0; ; round++) {
    // One question has one set of ideas, whichever base it is asked of: how rare each is, is told over all of them.
    const of = found.reduce((n, f) => n + f.finds.of, 0);
    const weigh = (base: number) => ideas[base]!.map((_, n) => { const holds = found.reduce((h, f) => h + (ideas[f.base]!.length === ideas[base]!.length ? f.finds.holds[n]! : 0), 0); return Math.log(1 + (of - holds + 0.5) / (holds + 0.5)); });
    let given: Given[] = [];
    for (const f of found) {
      const b = bases[f.base]!, rare = weigh(f.base), asked = plain(ask.ask, language(b));
      for (const h of f.finds.hits) {
        const r = closely(ideas[f.base]!, rare, [4, 6, 180], h, language(b));
        const exact = h.piece.kind === "answer" && [...h.piece.heads, ...(h.piece.also ?? [])].some((q) => plain(q, language(b)) === asked);
        const stray = r.held === 1 && ideas[f.base]!.length > 1 && !r.heads;
        given.push({ ...h, base: b.name, fit: r.fit, ...(stray ? { stray: true as const } : {}), score: r.words * (1 + CLOSE.near * r.near + CLOSE.heads * r.heads + CLOSE.fit * r.fit) + (exact ? 1000 : 0), ...(exact ? { exact: true as const } : {}) });
      }
    }
    const byWords = given.filter((g) => g.words !== undefined || g.fit > 0).sort((a, b) => b.score - a.score || (a.piece.id < b.piece.id ? -1 : 1));
    const byNear = given.filter((g) => g.near !== undefined).sort((a, b) => b.near! - a.near! || (a.piece.id < b.piece.id ? -1 : 1));
    const meaning = byNear.length > 0;
    if (meaning) {
      const at = (l: Given[]) => new Map(l.map((g, i) => [g, i + 1]));
      const w = at(byWords), n = at(byNear), join = (g: Given) => (g.exact ? 1 : 0) + (w.has(g) ? 1 / (CLOSE.join + w.get(g)!) : 0) + (n.has(g) ? 1 / (CLOSE.join + n.get(g)!) : 0);
      given = given.map((g) => [g, join(g)] as const).sort((a, b) => b[1] - a[1] || (a[0].piece.id < b[0].piece.id ? -1 : 1)).map(([g]) => g);
    } else given = byWords;

    // Of near copies only the newest that this person may read.
    const out: Given[] = [], gone = new Set<string>();
    let stopped = false;
    for (const g of given) {
      if (out.length >= ask.give) break;
      if (gone.has(`${g.base}\n${g.piece.id}`)) continue;
      const base = bases.find((b) => b.name === g.base)!, who = whos[bases.indexOf(base)]!;
      let use = g;
      if (g.piece.same?.length) {
        const others = await base.store.pieces(g.piece.same, who, refused.get(g.base));
        const best = [g as Hit, ...others.filter((o) => !base.sources || base.sources.includes(o.doc.source))].sort(newest)[0]!;
        if (best !== g) use = { ...g, piece: best.piece, doc: best.doc };
        for (const id of [g.piece.id, ...g.piece.same]) gone.add(`${g.base}\n${id}`);
      }
      if (use.doc.readers.some((any) => any.includes(ASKED))) {
        const key = `${use.base}\n${use.doc.id}`;
        if (!checked.has(key)) checked.set(key, use.doc.may ? await base.gate?.(use.doc) : false);
        const may = checked.get(key);
        if (may === false) { (refused.get(use.base) ?? refused.set(use.base, new Set()).get(use.base)!).add(use.doc.id); stopped = true; continue; }
        if (may === undefined) { unsure.add(key); stopped = true; continue; }
      }
      out.push(use);
    }
    // Something was refused: it is asked again without that, so that nothing about it can be told from the rest.
    if (stopped && round < 8) { await find(); continue; }
    const best = Math.max(0, ...out.map((g) => (g.exact ? 1 : g.fit)));
    let known: Known = rows.length || best >= CLOSE.yes ? "yes" : best >= CLOSE.partly && out.some((g) => g.exact || (!g.stray && g.fit >= CLOSE.partly)) ? "partly" : "no";
    const closest = Math.max(-1, ...out.map((g) => { const m = bases.find((b) => b.name === g.base)!.head.meaning; return g.near !== undefined && m?.floor !== undefined ? g.near - m.floor : -1; }));
    if (known === "no" && closest > 0) known = "partly";
    else if (known === "partly" && closest > 0.12) known = "yes";
    // What is far behind the first is not worth a model's time.
    const first = out[0]?.score ?? 0;
    const enough = rows.length ? CLOSE.yes : best * 0.5, near = known === "no" ? [] : out.filter((g, i) => g.exact || ((!i || meaning || g.score > first * 0.28) && (meaning || g.fit >= enough)));
    // Of two that disagree, the one changed last comes first.
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const a = near[i]!, b = near[j]!; if (!a.exact && a.base === b.base && (b.doc.changed ?? "") > (a.doc.changed ?? "") && a.piece.against?.some((x) => x.id === b.piece.id)) { near.splice(j, 1); near.splice(i, 0, b); } }
    return { given: near, rows, found: known, 
      // Only where what is given holds it: any other word would tell of something this person was not shown.
      read: [...read].filter(([, to]) => near.some((g) => wordsOf([g.doc.title, ...g.piece.heads, g.piece.text].join("\n"), language(bases.find((b) => b.name === g.base)!)).some((x) => x.word === to))), lists, unsure: unsure.size, meaning };
  }
}
