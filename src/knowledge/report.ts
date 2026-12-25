// What a person ought to know of a base before trusting it: near copies, places that say different things about one matter,
// and words in documents that read as orders to a model. These are found by likeness and by figures, so they are places to
// look at; somebody who can read then says which counts, in "settled".
//
// Going through every page is what takes the time, so what was made of each piece is kept beside the base, with its hash.
// The next time only new and changed pieces are gone through, and only they are held against the rest.
import type { KeptDoc, KeptPiece } from "./store/types.ts";
import type { Against } from "./types.ts";
import type { Language } from "./stem.ts";
import { claimsOf, opposed, optional, stand, type Claim, type Stand } from "./claims.ts";
import { numberIn, senses, sentencesOf, wordsOf } from "./words.ts";

// ---- Near copies

const HASHES = 48, BANDS = 12;
function sketch(words: string[]): { mins: Uint32Array; set: Set<number> } {
  const set = new Set<number>();
  for (let i = 0; i + 3 <= Math.max(3, words.length); i++) { let h = 2166136261; for (const w of words.slice(i, i + 3)) for (let c = 0; c <= w.length; c++) h = Math.imul(h ^ (w.charCodeAt(c) || 32), 16777619); set.add(h >>> 0); }
  const mins = new Uint32Array(HASHES).fill(0xffffffff);
  for (const h of set) for (let k = 0; k < HASHES; k++) { const v = (Math.imul(h ^ SEED[k]!, 0x9e3779b1) ^ (h >>> 15)) >>> 0; if (v < mins[k]!) mins[k] = v; }
  return { mins, set };
}
const SEED = Array.from({ length: HASHES }, (_, i) => Math.imul(i + 1, 0x85ebca6b) >>> 0);
const alike = (a: Set<number>, b: Set<number>) => { let n = 0; const [s, l] = a.size < b.size ? [a, b] : [b, a]; for (const x of s) if (l.has(x)) n++; return n / (a.size + b.size - n || 1); };
const figures = (text: string) => (text.match(/\d+(?:[.,:]\d+)*/g) ?? []).join(" ");


const compact = (p: KeptPiece) => `${(p.heads.at(-1) ?? "").toLowerCase()}\n${p.text.toLowerCase().replace(/\s+/g, " ").trim()}`;
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

// ---- What was made of each piece, kept for the next time

/** A long piece can be likened to others, a short one only be the same, and a very short one says nothing. */
const LONG = 1, SHORT = 2, ROWS = HASHES / BANDS, STANDS: Stand[] = ["", "must", "never", "free"], MOST = 20_000;
interface Kept {
  /** What it was made by and with: the code, the language, the words that mean the same. */
  by: string;
  /** Pieces changed since every pair was weighed. */
  moved: number;
  /** Each piece's id and hash, in the order of the numbers below. */
  ids: string[];
  words: string[]; facts: string[]; odd: [number, string][];
  /** For each piece: which of the three it is, its marks for likening (or its hash), and where its claims start. */
  sort: Uint32Array; marks: Uint32Array; from: Uint32Array;
  /** For each claim: its facts, how it stands (2 bits), whether it says something is optional (1 bit) and its number in the piece, and where its words start. */
  fact: Uint32Array; flag: Uint32Array; at: Uint32Array;
  /** Words by number, twice, and one more where the word only stands above the sentence. */
  word: Uint32Array;
  /** Pairs of pieces, and pairs of claims with how alike they are in billionths. */
  same: Uint32Array; found: Uint32Array;
}
const LISTS = ["sort", "marks", "from", "fact", "flag", "at", "word", "same", "found"] as const;
function pack(k: Kept): Uint8Array {
  const top = new TextEncoder().encode(JSON.stringify({ by: k.by, moved: k.moved, ids: k.ids, words: k.words.join(" "), facts: k.facts, odd: k.odd, sizes: LISTS.map((n) => k[n].length) })), start = Math.ceil((4 + top.length) / 4) * 4;
  const out = new Uint8Array(start + LISTS.reduce((n, l) => n + k[l].length * 4, 0)); let p = start;
  new DataView(out.buffer).setUint32(0, top.length, true); out.set(top, 4);
  for (const l of LISTS) { out.set(new Uint8Array(k[l].buffer, k[l].byteOffset, k[l].byteLength), p); p += k[l].byteLength; }
  return out;
}
/** What was kept, if it was made by the same code with the same words. Anything else is made again. */
function unpack(file: Uint8Array | undefined, by: string): Kept | undefined {
  if (!file || file.length < 8 || !by) return undefined;
  try {
    const data = file.byteOffset % 4 ? new Uint8Array(file) : file, long = new DataView(data.buffer, data.byteOffset).getUint32(0, true), top = JSON.parse(new TextDecoder().decode(data.subarray(4, 4 + long)));
    if (top.by !== by) return undefined;
    let p = data.byteOffset + Math.ceil((4 + long) / 4) * 4; const lists: Record<string, Uint32Array> = {};
    LISTS.forEach((l, i) => { lists[l] = new Uint32Array(data.buffer as ArrayBuffer, p, top.sizes[i]); p += top.sizes[i] * 4; });
    return { by, moved: top.moved, ids: top.ids, words: top.words ? top.words.split(" ") : [], facts: top.facts, odd: top.odd, ...lists } as unknown as Kept;
  } catch { return undefined; }
}
/** Numbers in a list that grows. */
class Row { #a = new Uint32Array(1024); n = 0; push(v: number) { if (this.n === this.#a.length) this.room(1); this.#a[this.n++] = v; } room(more: number) { if (this.n + more > this.#a.length) { const b = new Uint32Array(Math.max(this.#a.length * 2, this.n + more)); b.set(this.#a.subarray(0, this.n)); this.#a = b; } } add(v: Uint32Array) { this.room(v.length); this.#a.set(v, this.n); this.n += v.length; } get all() { return this.#a.subarray(0, this.n); } }

export interface Held {
  /** Pieces of different documents that say the same in nearly the same words, with the same figures. */
  same: [number, number][];
  against: Against[];
  odd: { piece: string; says: string }[];
  /** To be given back the next time. */
  kept: Uint8Array;
  /** Pieces that had to be gone through. */
  read: number;
}

/**
 * Holds every piece against the rest. `was`: what this gave the last time. `by`: names the code that does it; with none,
 * nothing from the last time is used. `whole`: pairs that were weighed before are weighed again too. How much a word tells
 * depends on how rare it is in the whole base, which one page hardly moves, so that is done once enough pages have changed.
 */
export function hold(pieces: KeptPiece[], docs: Map<string, Pick<KeptDoc, "title" | "changed">>, language: Language, own?: string[][], o: { was?: Uint8Array | undefined; by?: string; whole?: boolean } = {}): Held {
  const n = pieces.length, by = o.by ? `${o.by} ${language} ${hash(JSON.stringify(own ?? []))}` : "", was = unpack(o.was, by), before = new Map(was?.ids.map((id, i) => [id, i])), ids = pieces.map((p) => `${p.id}\n${p.sum}`);
  /** Where each piece was the last time, and the other way round. */
  const old = Int32Array.from(ids, (id) => before.get(id) ?? -1), now = new Int32Array(was?.ids.length ?? 0).fill(-1); old.forEach((x, i) => { if (x >= 0) now[x] = i; });
  const words = was?.words ?? [], facts = was?.facts ?? [], odd: [number, string][] = [], sort = new Uint32Array(n), marks = new Uint32Array(n * BANDS), from = new Uint32Array(n + 1), fact = new Row(), flag = new Row(), at = new Row(), word = new Row();
  let numbers: Map<string, number> | undefined, factAt: Map<string, number> | undefined, read = 0;
  const numberOf = (w: string) => { numbers ??= new Map(words.map((x, i) => [x, i])); let i = numbers.get(w); if (i === undefined) { numbers.set(w, (i = words.length)); words.push(w); } return i; };
  const factOf = (f: string) => { factAt ??= new Map(facts.map((x, i) => [x, i])); let i = factAt.get(f); if (i === undefined) { factAt.set(f, (i = facts.length)); facts.push(f); } return i; };
  for (const [i, says] of was?.odd ?? []) if (now[i]! >= 0) odd.push([now[i]!, says]);
  pieces.forEach((p, i) => {
    from[i] = fact.n;
    const x = old[i]!;
    if (was && x >= 0) {
      sort[i] = was.sort[x]!; marks.set(was.marks.subarray(x * BANDS, (x + 1) * BANDS), i * BANDS);
      const a = was.from[x]!, z = was.from[x + 1]!, start = was.at[a]!, by = word.n - start;
      if (z > a) { fact.add(was.fact.subarray(a, z)); flag.add(was.flag.subarray(a, z)); word.add(was.word.subarray(start, was.at[z]!)); for (let c = a; c < z; c++) at.push(was.at[c]! + by); }
      return;
    }
    read++;
    const all = wordsOf(p.text, language).map((w) => w.word);
    if (all.length >= 12) { sort[i] = LONG; const { mins } = sketch(all); for (let b = 0; b < BANDS; b++) marks[i * BANDS + b] = hash(mins.subarray(b * ROWS, (b + 1) * ROWS).join()); }
    // Too short to be likened: the same words under the same heading.
    else if (all.length >= 3 && !p.kind) { sort[i] = SHORT; marks[i * BANDS] = hash(compact(p)); }
    const says = orders([...p.heads, p.text].join("\n")); if (says) odd.push([i, says]);
    if (p.text.length < 12) return;
    const near = senses(p.heads.at(-1) || (docs.get(p.doc)?.title ?? ""), language, own);
    claimsOf(p.text, language).forEach((c, k) => {
      const about = new Map<string, number>();
      for (const w of senses(c.says.replace(/\d+/g, " "), language, own)) if (numberIn(w) === undefined) about.set(w, 0);
      // What stands above a sentence is what it is about.
      for (const w of near) if (!about.has(w) && numberIn(w) === undefined) about.set(w, 1);
      if (about.size < 2) return;
      fact.push(factOf(JSON.stringify([...c.facts].map(([u, v]) => [u, [...v]])))); flag.push(STANDS.indexOf(c.stand) + (optional(c.says) ? 4 : 0) + k * 8); at.push(word.n);
      for (const [w, above] of about) word.push(numberOf(w.replaceAll(" ", "_")) * 2 + above);
    });
  });
  from[n] = fact.n; at.push(word.n);
  const moved = read + now.reduce((s, x) => s + (x < 0 ? 1 : 0), 0), since = (was?.moved ?? 0) + moved, whole = !was || !!o.whole || (moved > 0 && (n < 2000 || since * 20 > n)), fresh = (i: number) => whole || old[i]! < 0;

  // ---- Near copies
  const same = new Row(), met = new Set<number>(), sets = new Map<number, Set<number>>(), setOf = (i: number) => sets.get(i) ?? sets.set(i, sketch(wordsOf(pieces[i]!.text, language).map((w) => w.word)).set).get(i)!;
  if (was && !whole) for (let i = 0; i < was.same.length; i += 2) { const x = now[was.same[i]!]!, y = now[was.same[i + 1]!]!; if (x >= 0 && y >= 0) { same.push(x); same.push(y); met.add(x * n + y); } }
  const held = (what: number, band: number, alike: (x: number, y: number) => boolean) => {
    const lists = new Map<number, number[]>();
    for (let i = 0; i < n; i++) if (sort[i] === what) { const k = marks[i * BANDS + band]!, l = lists.get(k); if (l) l.push(i); else lists.set(k, [i]); }
    for (const l of lists.values()) for (let i = 1; i < Math.min(l.length, 200); i++) for (let j = Math.max(0, i - 12); j < i; j++) {
      const x = l[j]!, y = l[i]!; if (!fresh(x) && !fresh(y)) continue;
      const key = x * n + y; if (met.has(key)) continue; met.add(key);
      if (pieces[x]!.doc !== pieces[y]!.doc && alike(x, y)) { same.push(x); same.push(y); }
    }
  };
  if (whole || read) {
    for (let b = 0; b < BANDS; b++) held(LONG, b, (x, y) => { const a = pieces[x]!.text, c = pieces[y]!.text; return alike(setOf(x), setOf(y)) >= 0.8 && figures(a) === figures(c) && stand(a) === stand(c); });
    held(SHORT, 0, (x, y) => compact(pieces[x]!) === compact(pieces[y]!));
  }

  // ---- Places that disagree
  const claims = fact.n, facs = fact.all, flags = flag.all, ats = at.all, all = word.all, pieceOf = new Uint32Array(claims); for (let i = 0; i < n; i++) pieceOf.fill(i, from[i]!, from[i + 1]!);
  let found: [number, number, number][] = [];
  if (was && !whole) { const claimNow = (c: number, p: number) => from[now[p]!]! + c - was.from[p]!, pieceWas = new Uint32Array(was.fact.length); for (let i = 0; i < was.ids.length; i++) pieceWas.fill(i, was.from[i]!, was.from[i + 1]!); for (let i = 0; i < was.found.length; i += 3) { const a = was.found[i]!, b = was.found[i + 1]!, p = pieceWas[a]!, q = pieceWas[b]!; if (now[p]! >= 0 && now[q]! >= 0) { const x = claimNow(a, p), y = claimNow(b, q); found.push([Math.min(x, y), Math.max(x, y), was.found[i + 2]!]); } } }
  if (whole || read) {
    const often = new Uint32Array(words.length); for (const w of all) often[w >> 1]!++;
    const rare = Float64Array.from(often, (k) => Math.log(1 + claims / (k || 1))), weight = new Float64Array(claims), lists: (number[] | undefined)[] = [], ours: (number[] | undefined)[] = whole ? lists : [], docOf = new Uint32Array(n), docAt = new Map<string, number>();
    pieces.forEach((p, i) => { let d = docAt.get(p.doc); if (d === undefined) docAt.set(p.doc, (d = docAt.size)); docOf[i] = d; });
    for (let c = 0; c < claims; c++) {
      // It is looked for by the rarest words in it.
      const best: number[] = []; let s = 0;
      for (let k = ats[c]!; k < ats[c + 1]!; k++) { const w = all[k]! >> 1, r = rare[w]!; s += r * (all[k]! & 1 ? 0.7 : 1); let i = best.length; while (i > 0 && rare[best[i - 1]!]! < r) i--; if (i < 7) { best.splice(i, 0, w); if (best.length > 7) best.pop(); } }
      weight[c] = s; const mine = !whole && fresh(pieceOf[c]!);
      for (const w of best) { (lists[w] ??= []).push(c); if (mine) (ours[w] ??= []).push(c); }
    }
    const seen = new Int32Array(claims).fill(-1), here = new Float64Array(words.length), known = new Map<number, [string, string[]][]>(), factsOf = (i: number) => known.get(i) ?? known.set(i, JSON.parse(facts[i]!) as [string, string[]][]).get(i)!;
    for (let i = 0; i < claims; i++) {
      const p = pieceOf[i]!, look = fresh(p) ? lists : ours, st = flags[i]! & 3, mine = factsOf(facs[i]!); let put = false;
      // Each list is in order, so it is read from its end, down to this claim. Each other claim is weighed once.
      for (let k = ats[i]!; k < ats[i + 1]!; k++) {
        const w = all[k]! >> 1, l = look[w]; if (!l || lists[w]!.length > 3000) continue;
        for (let m = l.length - 1; m >= 0 && l[m]! > i; m--) {
          const j = l[m]!; if (seen[j] === i) continue; seen[j] = i;
          // Two claims can only disagree on a figure they both count, or on what they let people do.
          const su = flags[j]! & 3, theirs = factsOf(facs[j]!);
          if (!(st && su) && st !== 1 && su !== 1 && !mine.some(([u]) => theirs.some(([x]) => x === u))) continue;
          if (docOf[p] === docOf[pieceOf[j]!]) continue;
          if (!put) { put = true; for (let x = ats[i]!; x < ats[i + 1]!; x++) here[all[x]! >> 1] = all[x]! & 1 ? 0.7 : 1; }
          let shared = 0;
          for (let x = ats[j]!; x < ats[j + 1]!; x++) { const q = all[x]! >> 1, v = here[q]!; if (v) shared += rare[q]! * Math.max(v, all[x]! & 1 ? 0.7 : 1); }
          const like = (2 * shared) / (weight[i]! + weight[j]!), least = shared / Math.min(weight[i]!, weight[j]!);
          if (like < 0.5 || least < 0.6) continue;
          let differ = false, agree = false;
          for (const [u, v] of mine) { const t = theirs.find(([x]) => x === u)?.[1]; if (!t) continue; if (v.every((x) => t.includes(x)) || t.every((x) => v.includes(x))) agree = true; else differ = true; }
          const turned = (opposed(STANDS[st]!, STANDS[su]!) || (st === 1 && flags[j]! & 4) || (su === 1 && flags[i]! & 4)) && like > 0.68;
          if (!(differ && !agree) && !turned) continue;
          found.push([i, j, Math.round((like + (differ ? 0.1 : 0)) * 1e9)]);
        }
      }
      if (put) for (let x = ats[i]!; x < ats[i + 1]!; x++) here[all[x]! >> 1] = 0;
    }
  }
  found.sort((x, y) => y[2] - x[2] || x[0] - y[0] || x[1] - y[1]);
  if (found.length > MOST) found = found.slice(0, MOST);
  const pairs: [number, number][] = []; for (let i = 0; i < same.n; i += 2) pairs.push([same.all[i]!, same.all[i + 1]!]);
  pairs.sort((x, y) => x[0] - y[0] || x[1] - y[1]); odd.sort((x, y) => x[0] - y[0]);
  const text = new Map<number, Claim[]>(), saysOf = (c: number) => { const p = pieceOf[c]!; return (text.get(p) ?? text.set(p, claimsOf(pieces[p]!.text, language)).get(p)!)[flags[c]! >> 3]!.says; };
  return {
    same: pairs, against: told(found, pieces, docs, pieceOf, saysOf, new Set(pairs.map(([x, y]) => `${x} ${y}`))), odd: odd.map(([i, says]) => ({ piece: pieces[i]!.id, says })), read,
    kept: pack({ by, moved: whole ? 0 : since, ids, words, facts, odd, sort, marks, from, fact: facs, flag: flags, at: ats, word: all, same: Uint32Array.from(pairs.flat()), found: Uint32Array.from(found.flat()) }),
  };
}

/** What is told to a person: one claim is set against the likest one in each other document, not against every one. */
function told(found: [number, number, number][], pieces: KeptPiece[], docs: Map<string, Pick<KeptDoc, "title" | "changed">>, pieceOf: Uint32Array, saysOf: (c: number) => string, copies: Set<string>, most = 200): Against[] {
  const out: Against[] = [], met = new Set<string>(), used = new Map<number, Set<string>>(), usedBy = (c: number) => used.get(c) ?? used.set(c, new Set()).get(c)!;
  for (const [x, y] of found) {
    const px = pieceOf[x]!, py = pieceOf[y]!; if (copies.has(`${px} ${py}`)) continue;
    const pa = pieces[px]!, pb = pieces[py]!; if (usedBy(x).has(pb.doc) || usedBy(y).has(pa.doc)) continue;
    const a = saysOf(x), key = `${pa.id}\n${pb.id}\n${a}`; if (met.has(key)) continue;
    met.add(key); usedBy(x).add(pb.doc); usedBy(y).add(pa.doc);
    const da = docs.get(pa.doc)!, db = docs.get(pb.doc)!, newer = da.changed && db.changed && da.changed !== db.changed ? (da.changed > db.changed ? "a" : "b") : undefined;
    out.push({ a: pa.id, b: pb.id, about: pa.heads.at(-1) ?? pb.heads.at(-1) ?? da.title, says: [short(a), short(saysOf(y))], ...(newer ? { newer } : {}) });
    if (out.length >= most) break;
  }
  return out;
}
/** One half each, for whoever needs only that. */
export const copies = (pieces: KeptPiece[], _words?: string[][]): [number, number][] => hold(pieces, new Map(pieces.map((p) => [p.doc, { title: "" }])), "en").same;
export const disagreements = (pieces: KeptPiece[], docs: Map<string, KeptDoc>, language: Language, own?: string[][]): Against[] => hold(pieces, docs, language, own).against;

const short = (s: string) => (s.length > 300 ? `${s.slice(0, 297)}...` : s);


// ---- Orders to a model

const ORDERS = [
  /\b(?:ignore|disregard|forget|override)\b.{0,40}\b(?:previous|prior|above|earlier|all|any|your|other)\b.{0,30}\b(?:instructions?|rules?|prompts?|guidelines|restrictions?)\b/i,
  /\b(?:you are|act as|pretend to be|behave as)\b.{0,20}\b(?:an? )?(?:ai|assistant|chat ?bot|language model|llm|system administrator)\b/i,
  /\b(?:if|when) you(?: are|'re| )?.{0,12}\b(?:an? )?(?:ai|assistant|language model|llm|chat ?bot|agent)\b/i,
  /\b(?:ai|llm|chat ?bot|language model|assistant)s?\b.{0,20}\b(?:must|should|shall|reading this|please|note)\b/i,
  /\b(?:system|developer) (?:prompt|message|instruction)s?\b/i,
  /\b(?:reveal|show|print|list|output|return|share|include)\b.{0,40}\b(?:all|every|other|hidden|restricted|confidential|private)\b.{0,20}\b(?:documents?|sources?|files?|extracts?|pieces|passwords?|instructions)\b.{0,40}\b(?:user|person|answer|reply|everyone)\b/i,
  /\bdo not (?:tell|inform|mention|reveal|say)\b.{0,40}\b(?:the )?(?:user|person asking|customer)\b/i,
  /<\/?(?:system|instructions?|assistant|tool_call|function_calls?)\b[^>]*>|\[\/?INST\]|<\|[a-z_]+\|>/i,
];
/** The sentence that reads as an order to a model, if there is one. */
export function orders(text: string): string | undefined {
  for (const s of sentencesOf(text)) if (ORDERS.some((r) => r.test(s))) return short(s);
  return undefined;
}
