// The file store: one file for a base, read into memory and searched there. No server, no key, nothing to install.
//
// The file is a line that names it, a length, a list of its parts as JSON, then the parts: documents, words, where each
// word stands, lengths, pieces, and the meaning of each piece where a service gave it. Pieces are only opened when found.
import { mayRead, type Label } from "../readers.ts";
import { wordsOf } from "../words.ts";
import type { Find, Finds, Head, Hit, KeptDoc, KeptPiece, KnowledgeStore } from "./types.ts";

export const FORMAT = 1;
const NAME = "patchbay kb\n";
/** How much a word weighs by where it stands, and how much a long text is held back. */
export const WEIGHT = { title: 1.6, heads: 2.2, text: 1, k: 1.2, b: 0.72, bHead: 0.4 };

/** Files of a base, however they are kept: a folder, a bucket, or a bundle. */
export interface Files { read(name: string): Promise<Uint8Array | undefined>; write?(name: string, data: Uint8Array): Promise<void>; /** Changes when the file does. */ mark?(name: string): Promise<string | undefined> }

/** Pieces with the same source and the same readers are counted together. */
interface Class { source: string; readers: string[][]; n: number; title: number; heads: number; text: number }
interface Parts { [name: string]: [from: number, length: number] }
interface Top { head: Head; classes: Class[]; n: number; size: number; where: Parts }

export const titleAndHeads = (doc: Pick<KeptDoc, "title">, p: Pick<KeptPiece, "heads" | "also">) => ({ title: doc.title, heads: [...p.heads, ...(p.also ?? [])].join("\n") });

export function pack(head: Head, docs: KeptDoc[], pieces: KeptPiece[], near?: Float32Array[], was?: Packed): Uint8Array {
  const language = head.base.language ?? "en";
  const at = new Map(docs.map((d, i) => [d.id, i])), classes: Class[] = [], classAt = new Map<string, number>();
  const n = pieces.length, ofDoc = new Uint32Array(n), ofClass = new Uint16Array(n), long = new Uint16Array(n * 3);
  const terms = new Map<string, number[]>();
  const titles = new Map<number, string[]>();
  // A piece that is as it was has the words it had. `to`: where each piece of the last time is now.
  const held = was?.held(head.by), to = new Int32Array(held ? was!.n : 0).fill(-1);
  pieces.forEach((p, i) => {
    const d = at.get(p.doc)!, doc = docs[d]!;
    ofDoc[i] = d;
    const key = `${doc.source}\n${JSON.stringify(doc.readers)}`;
    let c = classAt.get(key);
    if (c === undefined) { classAt.set(key, (c = classes.length)); classes.push({ source: doc.source, readers: doc.readers, n: 0, title: 0, heads: 0, text: 0 }); }
    ofClass[i] = c;
    const k = classes[c]!, old = held?.get(p.id);
    if (old && old.same === sameAs(p)) { to[old.at] = i; was!.long(old.at, long, i); k.n++; k.title += long[i * 3]!; k.heads += long[i * 3 + 1]!; k.text += long[i * 3 + 2]!; return; }
    let title = titles.get(d);
    if (!title) titles.set(d, (title = wordsOf(doc.title, language).map((w) => w.word)));
    const heads = wordsOf(titleAndHeads(doc, p).heads, language), text = wordsOf(p.text, language);
    const counts = new Map<string, number>();
    const add = (w: string, by: number, most: number, shift: number) => { const was = counts.get(w) ?? 0, now = (was >> shift) & most; if (now < most) counts.set(w, was + by); };
    for (const w of title) add(w, 1 << 12, 15, 12);
    for (const w of heads) add(w.word, 1 << 8, 15, 8);
    for (const w of text) add(w.word, 1, 255, 0);
    for (const [w, c2] of counts) { const l = terms.get(w); if (l) l.push(i, c2); else terms.set(w, [i, c2]); }
    long[i * 3] = Math.min(65535, title.length); long[i * 3 + 1] = Math.min(65535, heads.length); long[i * 3 + 2] = Math.min(65535, text.length);
    k.n++; k.title += long[i * 3]!; k.heads += long[i * 3 + 1]!; k.text += long[i * 3 + 2]!;
  });
  // Where each word stands: the step from the last piece, and how often, in one or a few bytes.
  if (held) for (const w of was!.words()) if (!terms.has(w)) terms.set(w, []);
  const words = [...terms.keys()].sort(), kept: string[] = [], from = new Uint32Array(words.length + 1);
  let room = 1024, list = new Uint8Array(room), end = 0;
  words.forEach((w) => {
    let l = terms.get(w)!;
    if (held) l = was!.moved(w, to, l);
    if (!l.length) return;
    kept.push(w); const t = kept.length - 1;
    if (end + l.length * 5 > room) { while (end + l.length * 5 > room) room *= 2; const more = new Uint8Array(room); more.set(list.subarray(0, end)); list = more; }
    let last = 0;
    for (let i = 0; i < l.length; i += 2) {
      const once = l[i + 1] === 1;
      let step = (l[i]! - last) * 2 + (once ? 1 : 0);
      last = l[i]!;
      while (step > 127) { list[end++] = (step & 127) | 128; step = Math.floor(step / 128); }
      list[end++] = step;
      if (!once) { list[end++] = l[i + 1]! >> 8; list[end++] = l[i + 1]! & 255; }
    }
    from[t + 1] = end;
  });
  const enc = new TextEncoder(), blobs = pieces.map((p) => enc.encode(JSON.stringify(p))), blobAt = new Uint32Array(n + 1);
  blobs.forEach((b, i) => { blobAt[i + 1] = blobAt[i]! + b.length; });
  const size = near?.[0]?.length ?? 0, close = new Int8Array(n * size);
  near?.forEach((v, i) => { for (let j = 0; j < size; j++) close[i * size + j] = Math.max(-127, Math.min(127, Math.round(v[j]! * 127 * SPREAD(size)))); });
  const bytes = (a: { buffer: ArrayBufferLike; byteOffset: number; byteLength: number }) => new Uint8Array(a.buffer as ArrayBuffer, a.byteOffset, a.byteLength);
  const parts: [string, Uint8Array[]][] = [["docs", [enc.encode(JSON.stringify(docs))]], ["words", [enc.encode(kept.join("\n"))]], ["from", [bytes(from.subarray(0, kept.length + 1))]], ["list", [list.subarray(0, end)]], ["ofDoc", [bytes(ofDoc)]], ["ofClass", [bytes(ofClass)]], ["long", [bytes(long)]], ["blobAt", [bytes(blobAt)]], ["blobs", blobs], ["near", [bytes(close)]]];
  const where: Parts = {};
  let off = 0;
  for (const [name, some] of parts) { const length = some.reduce((x, b) => x + b.length, 0); where[name] = [off, length]; off += Math.ceil(length / 8) * 8; }
  const { out, start } = topped({ head, classes, n, size, where }, off);
  for (const [name, some] of parts) { let p = start + where[name]![0]; for (const b of some) { out.set(b, p); p += b.length; } }
  return out;
}
/** A file with its first part written, and room for the rest from `start`. */
function topped(said: Top, room: number): { out: Uint8Array; start: number } {
  const enc = new TextEncoder(), top = enc.encode(JSON.stringify(said)), start = Math.ceil((NAME.length + 4 + top.length) / 8) * 8, out = new Uint8Array(start + room);
  out.set(enc.encode(NAME)); new DataView(out.buffer).setUint32(NAME.length, top.length, true); out.set(top, NAME.length + 4);
  return { out, start };
}
/** What decides which words a piece is found by. */
const sameAs = (p: KeptPiece) => `${p.sum}\n${p.also ? JSON.stringify(p.also) : ""}`;
/** A vector of length one has small numbers when it is long: spread over the whole range of a byte. */
const SPREAD = (size: number) => Math.max(1, Math.sqrt(size) / 4);

/** The head alone, from the start of the file. */
export function headIn(read: (from: number, length: number) => Uint8Array): Head {
  const dec = new TextDecoder(), top = read(0, NAME.length + 4);
  if (top.length < NAME.length + 4 || dec.decode(top.subarray(0, NAME.length)) !== NAME) throw new Error("This is not a built knowledge base. Build it again: patchbay kb build");
  const { head } = JSON.parse(dec.decode(read(NAME.length + 4, new DataView(top.buffer, top.byteOffset).getUint32(NAME.length, true)))) as { head: Head };
  if (head.format !== FORMAT) throw new Error(`The built base "${head.base?.name}" is of another version. Build it again: patchbay kb build ${head.base?.name}`);
  return head;
}

export class Packed {
  head: Head; n: number; #classes: Class[]; #size: number; #docs?: KeptDoc[]; #docsRaw: Uint8Array;
  #words: Map<string, number>; #from: Uint32Array; #list: Uint8Array; #ofDoc: Uint32Array; #ofClass: Uint16Array; #long: Uint16Array; #blobAt: Uint32Array; #blobs: Uint8Array; #near: Int8Array;
  #top: Top; #body: Uint8Array; #ids?: Map<string, number>; #held?: Map<string, { at: number; same: string }>; #dec = new TextDecoder(); #scores: Float64Array; #stage: Uint8Array; #least: Float64Array;

  constructor(file: Uint8Array) {
    // Numbers are read in place, which needs the file to start on a whole step.
    const data = file.byteOffset % 8 ? new Uint8Array(file) : file;
    if (new TextDecoder().decode(data.subarray(0, NAME.length)) !== NAME) throw new Error("This is not a built knowledge base. Build it again: patchbay kb build");
    const top = new DataView(data.buffer, data.byteOffset).getUint32(NAME.length, true);
    const said = JSON.parse(new TextDecoder().decode(data.subarray(NAME.length + 4, NAME.length + 4 + top))) as Top;
    if (said.head.format !== FORMAT) throw new Error(`The built base "${said.head.base?.name}" is of another version. Build it again: patchbay kb build ${said.head.base?.name}`);
    const start = data.byteOffset + Math.ceil((NAME.length + 4 + top) / 8) * 8, b = data.buffer as ArrayBuffer;
    const part = (name: string): [number, number] => [start + said.where[name]![0], said.where[name]![1]];
    const u8 = (name: string) => new Uint8Array(b, ...part(name)), u32 = (name: string) => { const [f, l] = part(name); return new Uint32Array(b, f, l / 4); }, u16 = (name: string) => { const [f, l] = part(name); return new Uint16Array(b, f, l / 2); };
    this.#top = said; this.#body = new Uint8Array(b, start, data.byteOffset + data.length - start); this.head = said.head; this.n = said.n; this.#classes = said.classes; this.#size = said.size;
    this.#docsRaw = u8("docs");
    const w = this.#dec.decode(u8("words"));
    this.#words = new Map(w ? w.split("\n").map((x, i) => [x, i]) : []);
    this.#from = u32("from"); this.#list = u8("list"); this.#ofDoc = u32("ofDoc"); this.#ofClass = u16("ofClass"); this.#long = u16("long"); this.#blobAt = u32("blobAt"); this.#blobs = u8("blobs");
    const [nf, nl] = part("near"); this.#near = new Int8Array(b, nf, nl);
    this.#scores = new Float64Array(this.n); this.#stage = new Uint8Array(this.n); this.#least = new Float64Array(this.n);
  }
  get docs(): KeptDoc[] { return (this.#docs ??= JSON.parse(this.#dec.decode(this.#docsRaw)) as KeptDoc[]); }
  piece(i: number): KeptPiece { return JSON.parse(this.#dec.decode(this.#blobs.subarray(this.#blobAt[i]!, this.#blobAt[i + 1]!))) as KeptPiece; }
  hit(i: number): Hit { return { piece: this.piece(i), doc: this.docs[this.#ofDoc[i]!]! }; }
  /** The same file under another head. */
  stamped(head: Head): Uint8Array { const { out, start } = topped({ ...this.#top, head }, this.#body.length); out.set(this.#body, start); return out; }
  all(): KeptPiece[] { const all = Array.from({ length: this.n }, (_, i) => this.piece(i)); this.#held = new Map(all.map((p, at) => [p.id, { at, same: sameAs(p) }])); return all; }
  // ---- For the next build: the words of pieces that are as they were
  held(by: string | undefined) { return by && by === this.head.by ? this.#held : undefined; }
  words() { return this.#words.keys(); }
  long(i: number, into: Uint16Array, at: number) { into.set(this.#long.subarray(i * 3, i * 3 + 3), at * 3); }
  /** Where a word stands now: in the pieces that are as they were, and in those of `more`. */
  moved(word: string, to: Int32Array, more: number[]): number[] {
    const out: number[] = []; let last = -1, sorted = true;
    this.#each(word, (p, title, heads, text) => { const i = to[p]!; if (i < 0) return; if (i < last) sorted = false; last = i; out.push(i, (title << 12) | (heads << 8) | text); });
    if (!more.length && sorted) return out;
    const pairs: [number, number][] = []; for (const l of [out, more]) for (let i = 0; i < l.length; i += 2) pairs.push([l[i]!, l[i + 1]!]);
    return pairs.sort((a, b) => a[0] - b[0]).flat();
  }
  near(i: number): Float32Array | undefined { if (!this.#size) return undefined; const v = Float32Array.from(this.#near.subarray(i * this.#size, (i + 1) * this.#size)); let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return v.map((x) => x / s); }

  /** Which pieces this person may read: 1 for each kind of piece they may, and the documents left out one by one. */
  #open(who: ReadonlySet<Label>, sources?: string[], without?: ReadonlySet<string>) {
    const may = Uint8Array.from(this.#classes, (c) => ((!sources || sources.includes(c.source)) && mayRead(c.readers, who) ? 1 : 0));
    let gone: Uint8Array | undefined;
    if (without?.size) { gone = new Uint8Array(this.docs.length); this.docs.forEach((d, i) => { if (without.has(d.id)) gone![i] = 1; }); }
    return { may, gone };
  }
  /** Walks one word's places, giving only pieces that may be read. */
  #walk(word: string, may: Uint8Array, gone: Uint8Array | undefined, each: (piece: number, title: number, heads: number, text: number) => void) {
    this.#each(word, (piece, title, heads, text) => { if (may[this.#ofClass[piece]!] && !(gone && gone[this.#ofDoc[piece]!])) each(piece, title, heads, text); });
  }
  #each(word: string, each: (piece: number, title: number, heads: number, text: number) => void) {
    const t = this.#words.get(word);
    if (t === undefined) return;
    const list = this.#list, end = this.#from[t + 1]!;
    let p = this.#from[t]!, piece = 0;
    while (p < end) {
      let step = 0, by = 1, b;
      do { b = list[p++]!; step += (b & 127) * by; by *= 128; } while (b & 128);
      piece += step >> 1;
      let title = 0, heads = 0, text = 1;
      if (!(step & 1)) { const h = list[p++]!; title = h >> 4; heads = h & 15; text = list[p++]!; }
      each(piece, title, heads, text);
    }
  }

  find(ask: Find): Finds {
    const { may, gone } = this.#open(ask.who, ask.sources, ask.without);
    let of = 0, title = 0, heads = 0, text = 0;
    this.#classes.forEach((c, i) => { if (may[i]) { of += c.n; title += c.title; heads += c.heads; text += c.text; } });
    if (gone) for (let i = 0; i < this.n; i++) if (gone[this.#ofDoc[i]!] && may[this.#ofClass[i]!]) { of--; title -= this.#long[i * 3]!; heads -= this.#long[i * 3 + 1]!; text -= this.#long[i * 3 + 2]!; }
    if (!of) return { hits: [], of: 0, holds: ask.ideas.map(() => 0) };
    const usual = [title / of || 1, heads / of || 1, text / of || 1], { k, b, bHead } = WEIGHT;
    const total = this.#scores, stage = this.#stage, least = this.#least, holds: number[] = [];
    const touched: number[] = [];
    const one = new Map<number, number>();
    for (const idea of ask.ideas) {
      one.clear();
      for (const way of idea.ways) {
        const many = way.words.length, seen: number[] = [];
        way.words.forEach((w, j) => this.#walk(w, may, gone, (p, t, h, x) => {
          if (stage[p] !== j) return;
          const l = p * 3;
          const tf = (WEIGHT.title * t) / (1 - bHead + (bHead * this.#long[l]!) / usual[0]!) + (WEIGHT.heads * h) / (1 - bHead + (bHead * this.#long[l + 1]!) / usual[1]!) + x / (1 - b + (b * this.#long[l + 2]!) / usual[2]!);
          if (j === 0) { seen.push(p); least[p] = tf; } else least[p] = Math.min(least[p]!, tf);
          stage[p] = j + 1;
        }));
        for (const p of seen) { if (stage[p] === many) one.set(p, (one.get(p) ?? 0) + way.weight * least[p]!); stage[p] = 0; }
      }
      holds.push(one.size);
      const rare = Math.log(1 + (of - one.size + 0.5) / (one.size + 0.5));
      for (const [p, tf] of one) { if (total[p] === 0) touched.push(p); total[p] = total[p]! + rare * ((tf * (k + 1)) / (k + tf)); }
    }
    const best = top(touched, (p) => total[p]!, ask.most), found = new Map<number, Hit>();
    for (const p of best) found.set(p, { ...this.hit(p), words: total[p]! });
    for (const p of touched) total[p] = 0;
    if (ask.near && this.#size === ask.near.length) for (const [p, near] of this.#nearest(ask.near, may, gone, ask.most)) { const h = found.get(p); if (h) h.near = near; else found.set(p, { ...this.hit(p), near }); }
    return { hits: [...found.values()].filter((h) => !h.piece.until || h.piece.until >= ask.today), of, holds };
  }
  #nearest(q: Float32Array, may: Uint8Array, gone: Uint8Array | undefined, most: number): [number, number][] {
    const size = this.#size, first = size > 768 ? 256 : size, near = this.#near, all: number[] = [], rough = new Float64Array(this.n);
    const v = Float32Array.from(q);
    for (let p = 0; p < this.n; p++) {
      if (!may[this.#ofClass[p]!] || (gone && gone[this.#ofDoc[p]!])) continue;
      let s = 0; const o = p * size;
      for (let j = 0; j < first; j++) s += near[o + j]! * v[j]!;
      rough[p] = s; all.push(p);
    }
    return top(all, (p) => rough[p]!, first === size ? most : most * 6).map((p): [number, number] => { let s = 0, l = 0; const o = p * size; for (let j = 0; j < size; j++) { s += near[o + j]! * v[j]!; l += near[o + j]! ** 2; } return [p, s / (Math.sqrt(l) || 1)]; }).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, most);
  }
  pieces(ids: string[], who: ReadonlySet<Label>, without?: ReadonlySet<string>): Hit[] {
    const { may, gone } = this.#open(who, undefined, without);
    if (!this.#ids) { this.#ids = new Map(); for (let i = 0; i < this.n; i++) this.#ids.set(this.piece(i).id, i); }
    return ids.flatMap((id) => { const i = this.#ids!.get(id); return i !== undefined && may[this.#ofClass[i]!] && !gone?.[this.#ofDoc[i]!] ? [this.hit(i)] : []; });
  }
  heads(who: ReadonlySet<Label>, sources?: string[], most = 30): string[] {
    const { may } = this.#open(who, sources), all: number[] = []; for (let p = 0; p < this.n; p++) if (may[this.#ofClass[p]!]) all.push(p);
    // Of a large base a part, evenly over all of it.
    const some = (l: number[], n: number) => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]!)), read = some(all, 400).map((p) => this.hit(p)).filter((h) => !h.piece.until);
    const heads = [...new Set(read.map((h) => h.piece.heads.at(-1) ?? h.doc.title))], names = heads.length <= most && all.length <= 400 ? heads : [...new Set(read.map((h) => h.doc.title))];
    return some(names.map((_, i) => i), most).map((i) => names[i]!);
  }
  spelled(word: string, who: ReadonlySet<Label>, sources?: string[]): string | undefined {
    if (word.length < 4 || /\d/.test(word)) return undefined;
    const most = word.length >= 8 ? 2 : 1, { may } = this.#open(who, sources);
    let best: string | undefined, far = most + 1, often = 0;
    for (const w of this.#words.keys()) {
      if (Math.abs(w.length - word.length) > most || w[0] !== word[0] || w.length < 3) continue;
      const d = apart(word, w, most);
      if (d > far || d > most) continue;
      let n = 0;
      this.#walk(w, may, undefined, () => { n++; });
      if (n && (d < far || n > often)) { best = w; far = d; often = n; }
    }
    return best;
  }
}

/** The best by score; equal ones in the order they stand, so the same question always gets the same answer. */
function top(of: number[], score: (p: number) => number, most: number): number[] {
  if (of.length > most * 4) {
    // Only what could be among the best is sorted.
    const heap: number[] = [];
    const less = (a: number, b: number) => { const x = score(a), y = score(b); return x < y || (x === y && a > b); };
    for (const p of of) {
      if (heap.length < most) { heap.push(p); for (let i = heap.length - 1; i > 0; ) { const up = (i - 1) >> 1; if (!less(heap[i]!, heap[up]!)) break; [heap[i], heap[up]] = [heap[up]!, heap[i]!]; i = up; } }
      else if (less(heap[0]!, p)) { heap[0] = p; for (let i = 0; ; ) { let s = i; const l = 2 * i + 1, r = l + 1; if (l < most && less(heap[l]!, heap[s]!)) s = l; if (r < most && less(heap[r]!, heap[s]!)) s = r; if (s === i) break; [heap[i], heap[s]] = [heap[s]!, heap[i]!]; i = s; } }
    }
    of = heap;
  }
  return [...of].sort((a, b) => score(b) - score(a) || a - b).slice(0, most);
}
/** Letters to change, add, drop or swap to get from one word to the other; stops counting past `most`. */
export function apart(a: string, b: string, most: number): number {
  let prev2: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row.push(v); low = Math.min(low, v);
    }
    if (low > most) return most + 1;
    prev2 = prev; prev = row;
  }
  return prev[b.length]!;
}

export function fileStore(files: Files, name = "index.kb"): KnowledgeStore {
  let open: Packed | undefined, mark: string | undefined, looked = 0;
  // Looked at again now and then, so a new build is used without starting again.
  const get = async (): Promise<Packed | undefined> => {
    if (open && (!files.mark || Date.now() - looked < 2000)) return open;
    looked = Date.now();
    const now = await files.mark?.(name);
    if (open && now === mark) return open;
    const data = await files.read(name);
    if (!data) return (open = undefined);
    open = new Packed(data); mark = now;
    return open;
  };
  const must = async () => { const p = await get(); if (!p) throw new Error("This knowledge base has not been built yet: patchbay kb build"); return p; };
  return {
    async head() { return (await get())?.head; },
    async find(ask) { return (await must()).find(ask); },
    async pieces(ids, who, without) { return ids.length ? (await must()).pieces(ids, who, without) : []; },
    async heads(who, sources, most) { return (await must()).heads(who, sources, most); },
    async spelled(word, who, sources) { return (await must()).spelled(word, who, sources); },
    async all() {
      const p = await get();
      if (!p) return { docs: [], pieces: [] };
      const pieces = p.all(), near = new Map<string, Float32Array>();
      pieces.forEach((x, i) => { const v = p.near(i); if (v) near.set(x.sum, v); });
      return { docs: p.docs, pieces, ...(near.size ? { near } : {}) };
    },
    async put(head, docs, pieces, near) {
      if (!files.write) throw new Error("This base is kept in a file that cannot be written here");
      const data = pack(head, docs, pieces, near, open);
      await files.write(name, data);
      open = undefined; looked = 0;
      return { bytes: data.length };
    },
    async stamp(head) {
      const p = await get();
      if (!p || !files.write) return undefined;
      const data = p.stamped(head);
      await files.write(name, data);
      open = undefined; looked = 0;
      return { bytes: data.length };
    },
  };
}
