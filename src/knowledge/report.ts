// What a person ought to know of a base before trusting it: near copies, places that say different things about one matter,
// and words in documents that read as orders to a model. These are found by likeness and by figures, so they are places to
// look at; somebody who can read then says which counts, in "settled".
import type { KeptDoc, KeptPiece } from "./store/types.ts";
import type { Against } from "./types.ts";
import type { Language } from "./stem.ts";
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

/** Pieces of different documents that say the same in nearly the same words, with the same figures. */
export function copies(pieces: KeptPiece[], words: string[][]): [number, number][] {
  const marks = words.map((w) => (w.length >= 12 ? sketch(w) : undefined)), out: [number, number][] = [], met = new Set<number>();
  const rows = HASHES / BANDS;
  for (let b = 0; b < BANDS; b++) {
    const held = new Map<string, number[]>();
    marks.forEach((m, i) => { if (!m) return; const k = m.mins.subarray(b * rows, (b + 1) * rows).join(); const l = held.get(k); if (l) l.push(i); else held.set(k, [i]); });
    for (const l of held.values()) for (let i = 1; i < Math.min(l.length, 200); i++) for (let j = Math.max(0, i - 12); j < i; j++) {
      const x = l[j]!, y = l[i]!, key = x * pieces.length + y;
      if (met.has(key)) continue;
      met.add(key);
      if (pieces[x]!.doc !== pieces[y]!.doc && alike(marks[x]!.set, marks[y]!.set) >= 0.8 && figures(pieces[x]!.text) === figures(pieces[y]!.text) && stand(pieces[x]!.text) === stand(pieces[y]!.text)) out.push([x, y]);
    }
  }
  // Too short to be likened: the same words under the same heading.
  const short = new Map<string, number[]>();
  words.forEach((w, i) => { const p = pieces[i]!; if (marks[i] || w.length < 3 || p.kind) return; const k = `${(p.heads.at(-1) ?? "").toLowerCase()}\n${p.text.toLowerCase().replace(/\s+/g, " ").trim()}`, l = short.get(k); if (l) l.push(i); else short.set(k, [i]); });
  for (const l of short.values()) for (let i = 1; i < Math.min(l.length, 200); i++) for (let j = Math.max(0, i - 12); j < i; j++) if (pieces[l[j]!]!.doc !== pieces[l[i]!]!.doc) out.push([l[j]!, l[i]!]);
  return out;
}

// ---- Places that disagree

type Stand = "must" | "never" | "free" | "";
/** What a sentence lets people do. */
function stand(s: string): Stand {
  if (/\b(?:must|may|can|shall|should|is|are|will)(?: not|n[’']t)\b(?!\s+(?:required|needed|obliged|expected|have to))|\bcannot\b|\bprohibited\b|\bforbidden\b|\bnot (?:be )?(?:allowed|permitted|reimbursed?|covered|accepted|claimable)\b|\bnever\b/i.test(s)) return "never";
  if (/\b(?:need not|not required|not needed|do(?:es)? not (?:have|need) to|don[’']t (?:have|need) to|optional|no need to)\b/i.test(s)) return "free";
  if (/\b(?:must|have to|has to|required to|is required|are required|mandatory|obliged)\b/i.test(s)) return "must";
  if (/\b(?:may|can|are allowed|is allowed|are permitted|is permitted|free to)\b/i.test(s)) return "free";
  return "";
}
const opposed = (a: Stand, b: Stand) => !!a && !!b && a !== b && (a === "never" || b === "never");
const optional = (s: string) => /\b(?:need not|not required|not needed|do(?:es)? not (?:have|need) to|don[’']t (?:have|need) to|optional|no need to)\b/i.test(s);

const UNITS: [RegExp, string][] = [[/^(?:working|business) days?$/i, "working days"], [/^(?:calendar )?days?[’']?$/i, "days"], [/^weeks?[’']?$/i, "weeks"], [/^months?[’']?$/i, "months"], [/^years?[’']?$/i, "years"], [/^(?:hours?|hrs?)$/i, "hours"], [/^(?:minutes?|mins?)$/i, "minutes"], [/^seconds?$/i, "seconds"], [/^(?:%|per ?cent|percent)$/i, "%"], [/^(?:miles?)$/i, "miles"], [/^(?:km|kilomet(?:re|er)s?)$/i, "km"], [/^(?:met(?:re|er)s?|m)$/i, "metres"], [/^(?:mb|gb|kb|tb)$/i, "size"], [/^(?:people|persons?|employees|users|devices|times|nights?|characters|instal+ments|payments|pence|p|kg|watts?|w|volts?|mm|cm)$/i, "same"]];
const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
/** The figures in a sentence, each with what it counts. A figure that counts nothing says nothing. */
export function factsIn(s: string): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>(), put = (unit: string, v: string) => (out.get(unit) ?? out.set(unit, new Set()).get(unit)!).add(v);
  let rest = s;
  const take = (r: RegExp, f: (m: RegExpExecArray) => void) => { rest = rest.replace(r, (...a) => { f(a as unknown as RegExpExecArray); return " ; "; }); };
  take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})\\b(?:,? \\d{4})?`, "gi"), (m) => put("date", `${+m[1]!} ${m[2]!.slice(0, 3).toLowerCase()}`));
  take(new RegExp(`\\b(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?\\b(?:,? \\d{4})?`, "gi"), (m) => put("date", `${+m[2]!} ${m[1]!.slice(0, 3).toLowerCase()}`));
  take(/\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b/gi, (m) => put("time", `${(+m[1]! % 12) + (m[3]!.toLowerCase() === "pm" ? 12 : 0)}:${m[2] ?? "00"}`));
  take(/\b(\d{1,2}):(\d{2})\b/g, (m) => put("time", `${+m[1]!}:${m[2]}`));
  take(/([£$€])\s?(\d[\d,]*(?:\.\d+)?)(k\b)?|\b(\d[\d,]*(?:\.\d+)?)\s?(?:(GBP|EUR|USD|pounds|euros?|dollars)\b|(£|€))/gi, (m) => { const v = m[2] ?? m[4]!; put(({ "$": "$", "€": "€", "£": "£" } as Record<string, string>)[m[1] ?? m[6] ?? ""] ?? (/usd|dollar/i.test(m[5] ?? "") ? "$" : /eur/i.test(m[5] ?? "") ? "€" : "£"), String(Number(v.replace(/,/g, "")) * (m[3] ? 1000 : 1))); });
  const words = rest.match(/\d[\d,]*(?:\.\d+)?|%|[\p{L}'’-]+/gu) ?? [];
  words.forEach((w, i) => {
    const n = numberIn(w);
    if (n === undefined) return;
    // "Two (2) weeks", "10 full days".
    let j = i + 1;
    if (numberIn(words[j] ?? "") === n) j++;
    const pair = `${words[j] ?? ""} ${words[j + 1] ?? ""}`;
    const unit = UNITS.find(([r]) => r.test(pair)) ?? UNITS.find(([r]) => r.test(words[j] ?? "")) ?? (/^(?:full|consecutive|whole|more|further|calendar|clear|or|to)$/i.test(words[j] ?? "") ? UNITS.find(([r]) => r.test(words[j + 1] ?? "")) ?? UNITS.find(([r]) => r.test(words[j + 2] ?? "")) : undefined);
    if (unit) put(unit[1] === "same" || unit[1] === "size" ? (words[j] ?? "").toLowerCase().replace(/s$/, "") : unit[1], String(n));
  });
  return out;
}

interface Claim { piece: number; says: string; words: Map<string, number>; facts: Map<string, Set<string>>; stand: Stand; weight: number }

function claimsOf(p: KeptPiece, i: number, language: Language): Omit<Claim, "words" | "weight">[] {

  const out: Omit<Claim, "words" | "weight">[] = [], lines = p.text.split("\n");
  let head: string[] | undefined;
  const cells = (l: string) => l.replace(/^\s*\||\|\s*$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
  lines.forEach((l, n) => {
    if (/^\s*\|/.test(l)) {
      if (/^\s*\|[\s|:-]+\|\s*$/.test(l)) return;
      if (/^\s*\|[\s|:-]+\|\s*$/.test(lines[n + 1] ?? "")) { head = cells(l); return; }
      if (!head) return;
      const row = cells(l);
      // Each figure in a row is told by its row's name and its column's.
      row.slice(1).forEach((c, k) => { if (/\d/.test(c) && c.length < 40 && row[0]) { const facts = factsIn(c); const all = facts.size ? facts : new Map([[`in ${wordsOf(head![k + 1] ?? "", language).map((w) => w.word).join(" ")}`, new Set([c.replace(/\s/g, "")])]]); out.push({ piece: i, says: `${row[0]}, ${head![k + 1]}: ${c}`, facts: all, stand: "" }); } });
      return;
    }
    head = undefined;
    for (const s of sentencesOf(l)) { if (s.length > 600 || s.length < 12) continue; const facts = factsIn(s), st = stand(s); if (facts.size || st) out.push({ piece: i, says: s.replace(/^[-*\s]+/, ""), facts, stand: st }); }
  });
  return out;
}

export function disagreements(pieces: KeptPiece[], docs: Map<string, KeptDoc>, language: Language, own?: string[][], most = 200): Against[] {
  const claims: Claim[] = [], often = new Map<string, number>();
  pieces.forEach((p, i) => {
    if (p.text.length < 12) return;
    const near = senses(p.heads.at(-1) || docs.get(p.doc)!.title, language, own);
    for (const c of claimsOf(p, i, language)) {
      const words = new Map<string, number>();
      for (const w of senses(c.says.replace(/\d+/g, " "), language, own)) if (numberIn(w) === undefined) words.set(w, 1);
      // What stands above a sentence is what it is about.
      for (const w of near) if (!words.has(w) && numberIn(w) === undefined) words.set(w, 0.7);
      if (words.size < 2) continue;
      for (const w of words.keys()) often.set(w, (often.get(w) ?? 0) + 1);
      claims.push({ ...c, words, weight: 0 });
    }
  });
  const rarity = new Map([...often].map(([w, n]) => [w, Math.log(1 + claims.length / n)])), rare = (w: string) => rarity.get(w)!;
  const by = new Map<string, number[]>();
  claims.forEach((c, i) => { let s = 0; for (const [w, v] of c.words) s += rare(w) * v; c.weight = s; for (const [w] of [...c.words].sort((a, b) => rare(b[0]) - rare(a[0])).slice(0, 7)) { const l = by.get(w); if (l) l.push(i); else by.set(w, [i]); } });
  const found: { a: number; b: number; how: number; about: string }[] = [];
  const seen = new Int32Array(claims.length).fill(-1);
  claims.forEach((c, i) => {
    // Each list is in order, so it is read from its end, down to this claim. Each other claim is weighed once.
    for (const w of c.words.keys()) { const l = by.get(w); if (!l || l.length > 3000) continue; for (let n = l.length - 1; n >= 0 && l[n]! > i; n--) {
      const j = l[n]!, d = claims[j]!;
      if (seen[j] === i) continue;
      seen[j] = i;
      // Two claims can only disagree on a figure they both count, or on what they let people do.
      if (!(c.stand && d.stand) && c.stand !== "must" && d.stand !== "must" && ![...c.facts.keys()].some((u) => d.facts.has(u))) continue;
      if (pieces[c.piece]!.doc === pieces[d.piece]!.doc) continue;
      let shared = 0;
      for (const [w, v] of c.words) { const o = d.words.get(w); if (o) shared += rare(w) * Math.max(v, o); }
      const like = (2 * shared) / (c.weight + d.weight), least = shared / Math.min(c.weight, d.weight);
      if (like < 0.5 || least < 0.6) continue;
      let differ = false, agree = false;
      for (const [unit, v] of c.facts) { const o = d.facts.get(unit); if (!o) continue; const inside = [...v].every((x) => o.has(x)) || [...o].every((x) => v.has(x)); if (inside) agree = true; else differ = true; }
      const turned = (opposed(c.stand, d.stand) || (c.stand === "must" && optional(d.says)) || (d.stand === "must" && optional(c.says))) && like > 0.68;
      if (!(differ && !agree) && !turned) continue;
      found.push({ a: i, b: j, how: like + (differ ? 0.1 : 0), about: [...c.words].filter(([w]) => d.words.has(w)).sort((x, y) => rare(y[0]) - rare(x[0])).slice(0, 4).map(([w]) => w).join(" ") });
    } }
  });
  found.sort((x, y) => y.how - x.how || x.a - y.a || x.b - y.b);
  const out: Against[] = [], met = new Set<string>(), used = new Map<number, Set<string>>();
  for (const f of found) {
    const a = claims[f.a]!, b = claims[f.b]!, pa = pieces[a.piece]!, pb = pieces[b.piece]!, key = `${pa.id}\n${pb.id}`;
    // One claim is set against the likest one in each other document, not against every one.
    const to = `${pb.doc}`, from = `${pa.doc}`;
    if (met.has(`${key}\n${a.says}`) || used.get(f.a)?.has(to) || used.get(f.b)?.has(from)) continue;
    met.add(`${key}\n${a.says}`);
    (used.get(f.a) ?? used.set(f.a, new Set()).get(f.a)!).add(to); (used.get(f.b) ?? used.set(f.b, new Set()).get(f.b)!).add(from);
    const da = docs.get(pa.doc)!, db = docs.get(pb.doc)!, newer = da.changed && db.changed && da.changed !== db.changed ? (da.changed > db.changed ? "a" : "b") : undefined;
    out.push({ a: pa.id, b: pb.id, about: pa.heads.at(-1) ?? pb.heads.at(-1) ?? da.title, says: [short(a.says), short(b.says)], ...(newer ? { newer } : {}) });
    if (out.length >= most) break;
  }
  return out;
}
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
