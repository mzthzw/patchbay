// Lists that are looked up and never searched by likeness: a rate for Lyon is not nearly the rate for Lisbon. A row is given
// only when the question names it, and when nothing matches the question is told what there is.
import { mayRead, type Label } from "./readers.ts";
import type { Head, KeptTable } from "./store/types.ts";
import { apart } from "./store/file.ts";
import type { Piece } from "./types.ts";
import { fold, ideasOf, wordsOf } from "./words.ts";

const plain = (s: string) => fold(s).replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
interface Index { keys: Map<string, number[]>[]; at: number[] }
const known = new WeakMap<KeptTable, Index>();
function index(t: KeptTable): Index {
  let i = known.get(t);
  if (i) return i;
  const at = t.key.map((k) => t.head.findIndex((h) => plain(h) === plain(k)));
  const keys = at.map((c) => { const m = new Map<string, number[]>(); t.rows.forEach((r, n) => { const v = plain(r[c] ?? ""); if (v) { const l = m.get(v); if (l) l.push(n); else m.set(v, [n]); } }); return m; });
  known.set(t, (i = { keys, at }));
  return i;
}

export function rowsFor(head: Head, ask: string, who: ReadonlySet<Label>, sources?: string[], base = head.base.name): { pieces: Piece[]; says: string[] } {
  const pieces: Piece[] = [], says: string[] = [], language = head.base.language ?? "en";
  const said = plain(ask).split(" "), runs = new Set<string>();
  for (let i = 0; i < said.length; i++) for (let n = 1; n <= 8 && i + n <= said.length; n++) runs.add(said.slice(i, i + n).join(" "));
  const ideas = ideasOf(ask, language, head.base.words);
  for (const t of head.tables) {
    if ((sources && !sources.includes(t.source)) || !mayRead(t.readers, who)) continue;
    const { keys, at } = index(t);
    // The longest value named wins: "New York" and not "York".
    const named = keys.map((m) => { const hits = [...runs].filter((r) => m.has(r)); return hits.filter((h) => !hits.some((o) => o !== h && ` ${o} `.includes(` ${h} `))); });
    const about = new Set(wordsOf([t.title, t.about ?? "", ...t.head].join(" "), language).map((w) => w.word));
    const inKeys = new Set(named.flat().flatMap((v) => wordsOf(v, language).map((w) => w.word)));
    const rest = ideas.filter((i) => !inKeys.has(i.ways[0]!.words[0]!));
    const fits = rest.filter((i) => i.ways.some((w) => w.weight >= 0.6 && w.words.every((x) => about.has(x)))).length;
    const asked = rest.length ? fits / rest.length : 0;
    const have = named.filter((v) => v.length).length;
    if (have && (have === t.key.length ? asked > 0 || !rest.length || t.key.length > 1 : asked >= 0.34)) {
      let rows = t.rows.map((_, i) => i);
      named.forEach((vals, k) => { if (vals.length) { const ok = new Set(vals.flatMap((v) => keys[k]!.get(v)!)); rows = rows.filter((r) => ok.has(r)); } });
      if (rows.length) {
        const short = t.key.filter((_, k) => !named[k]!.length);
        // "A fitter in Spain", where the list has fitters and no Spain: what is there for others is not an answer.
        const cells = short.length ? new Set(rows.slice(0, 500).flatMap((r) => wordsOf(t.rows[r]!.join(" "), language).map((w) => w.word))) : undefined, stray = cells ? rest.filter((i) => !i.ways.some((w) => w.words.every((x) => about.has(x) || cells.has(x)))) : [];
        if (stray.length) {
          const k = named.findIndex((v) => !v.length), has = [...new Set(rows.map((r) => t.rows[r]![at[k]!]!).filter(Boolean))], words = stray.map((i) => said.find((w) => wordsOf(w, language)[0]?.word === i.ways[0]!.words[0]) ?? i.ways[0]!.words[0]!);
          says.push(`"${t.title}" is looked up by ${t.key.join(" and ")}, and the question names no ${short.join(" and no ")} that is in it: "${words.join('", "')}" is not there. For ${named.flatMap((v, n) => v.map((x) => shown(t, at[n]!, keys[n]!, x))).join(", ")} it has ${t.key[k]}: ${has.slice(0, 12).join(", ")}${has.length > 12 ? ` and ${has.length - 12} more` : ""}. Do not give the value of another row.`);
          continue;
        }
        for (const r of rows.slice(0, 12)) pieces.push(row(t, r, base));
        if (rows.length > 12) says.push(`"${t.title}" has ${rows.length} rows for that; 12 are given. Ask with ${short.join(" and ")} to get the one that counts.`);
        else if (rows.length > 1 && short.length) says.push(`"${t.title}" has ${rows.length} rows for that: which one counts depends on ${short.join(" and ")}.`);
        continue;
      }
      says.push(`"${t.title}" has no row for ${named.map((v, k) => (v.length ? `${t.key[k]} ${v.map((x) => shown(t, at[k]!, keys[k]!, x)).join(" or ")}` : "")).filter(Boolean).join(" with ")}. Do not work it out from another row.`);
      continue;
    }
    if (!have && fits >= 2 && asked >= 0.5) {
      // The list is asked about, and nothing in it is named.
      const all = [...keys[0]!.keys()], words = said.filter((w) => w.length > 3 && !about.has(wordsOf(w, language)[0]?.word ?? ""));
      const like = all.filter((v) => words.some((w) => w.length > 4 && v.split(" ").some((p) => p[0] === w[0] && apart(p, w, 2) <= (w.length > 6 ? 2 : 1)))).slice(0, 5);
      const some = (like.length ? like : all.slice(0, 12)).map((v) => shown(t, at[0]!, keys[0]!, v));
      says.push(`"${t.title}" is looked up by ${t.key.join(" and ")}, and the question names none that is in it.${some.length ? ` ${like.length ? "Close to what was asked" : "It has"}: ${some.join(", ")}${!like.length && all.length > 12 ? ` and ${all.length - 12} more` : ""}.` : ""} Do not guess a value.`);
    }
  }
  return { pieces, says };
}
const shown = (t: KeptTable, c: number, m: Map<string, number[]>, v: string) => t.rows[m.get(v)![0]!]![c]!;
function row(t: KeptTable, r: number, base: string): Piece {
  const cells = t.rows[r]!, line = t.lines?.[r];
  return { id: `${t.source}#row-${line ?? r + 2}`, base, source: t.source, title: t.title, heads: [], text: t.head.map((h, i) => (cells[i] ? `${h}: ${cells[i]}` : "")).filter(Boolean).join("\n"), at: { ...(line ? { line } : {}), ...(t.link ? { link: t.link } : {}) }, ...(t.changed ? { changed: t.changed } : {}), kind: "row" };
}
