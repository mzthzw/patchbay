// How well src/learn/hide.ts takes personal details out, on invented passages written by models that never saw it.
//   node test/learn/score-hide.ts tune [show]    the first set, which it has been mended from: no measure of anything unseen
//   node test/learn/score-hide.ts second         300 others, scored once after the mending: written to learn/scores/hide.json beside
//                                                the first score, which was taken before it
// Each passage is a reading of its own, so nothing is learned about a name from other calls. That is the hardest case.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { hide } from "../../src/learn/hide.ts";
import { fold } from "../../src/learn/names.ts";
import type { Hidden, Who } from "../../src/learn/types.ts";

export interface Passage { place: string; kind: string; set: "tune" | "test"; lines: [Who, string][] }
type Tag = "person" | "staff" | "address" | "phone" | "email" | "card" | "account" | "id" | "dob" | "health";
interface At { is: Tag; from: number; to: number }
const here = (p: string) => new URL(p, import.meta.url);

/** The words without their tags, and where each detail stands. */
export function untag(s: string): { words: string; at: At[] } {
  const at: At[] = []; let words = "", last = 0;
  for (const m of s.matchAll(/<(person|staff|address|phone|email|card|account|id|dob|health)>([\s\S]*?)<\/\1>/g)) { words += s.slice(last, m.index); at.push({ is: m[1] as Tag, from: words.length, to: words.length + m[2]!.length }); words += m[2]; last = m.index + m[0].length; }
  words += s.slice(last);
  return { words, at };
}
/** What was taken out, found by laying what is left over what was there. */
export function taken(before: string, after: string): { from: number; to: number; as: string }[] {
  const parts = after.split(/(\[(?:person|staff|address|phone|email|card|account|id number|date of birth|health)(?: \d+)?(?::[^\]]*)?\])/), out: { from: number; to: number; as: string }[] = [];
  let at = parts[0]!.length;
  for (let i = 1; i < parts.length; i += 2) { const rest = parts[i + 1]!, next = rest ? (i + 2 >= parts.length ? before.length - rest.length : before.indexOf(rest, at + 1)) : before.length; out.push({ from: at, to: next, as: parts[i]!.replace(/^\[|( \d+)?(:.*)?\]$/g, "") }); at = next + rest.length; }
  return out;
}
const words = (s: string) => fold(s).match(/[\p{L}\p{N}]+/gu) ?? [];

export function score(all: Passage[], show = false) {
  const kinds: Tag[] = ["person", "staff", "address", "phone", "email", "card", "account", "id", "dob", "health"], sum = Object.fromEntries(kinds.map((k) => [k, { there: 0, hidden: 0, partly: 0, missed: 0 }])) as Record<Tag, { there: number; hidden: number; partly: number; missed: number }>;
  const misses: { place: string; is: Tag; what: string; in: string }[] = [], wrong: { place: string; as: string; what: string; in: string }[] = [], places: Record<string, { there: number; hidden: number; wrong: number }> = {};
  let whole = 0, plainWords = 0;
  for (const p of all) {
    const ls = p.lines.map(([who, s]) => ({ who, ...untag(s) })), out = hide([{ on: "2026-06-15", lines: ls.map((l) => ({ words: l.words, who: l.who })) }])[0]!.lines, place = (places[p.place] ??= { there: 0, hidden: 0, wrong: 0 });
    // A detail marked once is a detail wherever it is said again in the passage, whether or not the writer marked it there.
    const names = new Map<string, Tag>(); for (const l of ls) for (const a of l.at) for (const w of words(l.words.slice(a.from, a.to))) if (w.length > 1 && !names.has(w)) names.set(w, a.is);
    let clean = true;
    ls.forEach((l, k) => {
      const gone = taken(l.words, out[k]!.words); plainWords += words(l.words).length;
      for (const a of l.at) {
        const s = sum[a.is]; s.there++; place.there++;
        let left = ""; for (let i = a.from; i < a.to; i++) if (!gone.some((g) => i >= g.from && i < g.to)) left += l.words[i];
        const real = words(left).filter((w) => !/^(and|at|in|the|number|flat|mrs?|ms|miss|mme|mlle|m|sig|ra|signora?|signor|senhora?|sra?|srta|dona|don|pani?|herr|frau|fru|mevr|dhr|dr)$/.test(w));
        if (!real.length) { s.hidden++; place.hidden++; } else { clean = false; if (left.length === a.to - a.from) s.missed++; else s.partly++; misses.push({ place: p.place, is: a.is, what: real.length && left.length !== a.to - a.from ? `${l.words.slice(a.from, a.to)} (left: ${left.trim()})` : l.words.slice(a.from, a.to), in: l.words }); }
      }
      for (const g of gone) { let out = ""; for (let i = g.from; i < g.to; i++) out += l.at.some((a) => i >= a.from && i < a.to) ? " " : l.words[i]; if (words(out).some((w) => !names.has(w))) { wrong.push({ place: p.place, as: g.as, what: l.words.slice(g.from, g.to), in: l.words }); place.wrong++; } }
    });
    if (clean) whole++;
  }
  const there = kinds.reduce((n, k) => n + sum[k].there, 0), hidden = kinds.reduce((n, k) => n + sum[k].hidden, 0);
  if (show) { for (const m of misses) console.log(`MISS ${m.is}: ${m.what}\n     ${m.in.slice(0, 200)}`); for (const w of wrong) console.log(`WRONG ${w.as}: ${w.what}\n     ${w.in.slice(0, 200)}`); }
  return { passages: all.length, details: there, hidden, share: +(hidden / there).toFixed(3), passagesWithNothingLeft: whole, wrongHides: wrong.length, words: plainWords, kinds: sum, places, misses, wrong };
}

if (process.argv[1]?.endsWith("score-hide.ts")) {
  const second = process.argv[2] === "second", all = JSON.parse(readFileSync(here(second ? "passages-2.json" : "passages.json"), "utf8")) as Passage[], r = score(all, process.argv[3] === "show");
  const { misses: _, wrong: __, places: ___, kinds, ...top } = r; console.log(top); console.table(kinds);
  if (second) {
    const at = here("../../learn/scores/hide.json"), had = JSON.parse(readFileSync(at, "utf8")), first = had.first ?? had;
    writeFileSync(at, JSON.stringify({ how: "Each time 300 invented passages in 21 groups from about 30 countries, written by models that never saw the program, each read by itself. A detail counts as hidden only when nothing of it is left. Wrong hides are words taken out that the writer had not marked; some of those are the writer's own slips, and are counted here all the same. The first set was scored blind, and the program was then mended from it. The second was written afterwards, and scored once.", second: { on: new Date().toISOString().slice(0, 10), ...r }, first }, null, 1) + "\n");
  }
}
