// The kind of record a call is about: one name for each, the same for every call on it, in the vendor's own words. The path
// gives the word; the names of the vendor's own shapes, headings and calls say how it is written out: /pulls is a "Pull request".
import { singular, stem, words } from "../src/catalogue/words.ts";
import { recordOf, type Entry, type Named } from "./name.ts";
import type { Stored } from "./read/kit.ts";
import type { Source } from "../src/catalogue/types.ts";

/** kind: the vendor names a shape or a heading so. words: the vendor's name or summary for the call says it. path: only the path does. */
export type Known = "kind" | "words" | "path";

/** What says how a shape is used, not what it is. */
const FILLER = new Set("response responses request requests dto dtos model models list lists collection collections result results page paged pages paginated pagination array items full simple basic minimal mini public internal nullable input inputs output outputs create creation created update updates updated patch put post get base summary detail details detailed object entity resource schema type record payload body wrapper envelope api rest read write out in nested bulk batch with without and or for of the new edit upsert delete optional default common generic data params parameters options args single multi multiple all by id ids".split(" "));
/** Steps of a path that name no record. */
const VAGUE = new Set("item list value data count search result detail info information me self current all batch bulk query record object entity resource call action operation status state api rest service index lookup filter total summary".split(" "));
const HOLDS = /^(data|items?|results?|values?|records?|list|entries|elements|resources?|content|rows|objects?|payload|response|body)$/i;

/** "microsoft.graph.driveItem", "3 pull-request-simple", "./common.yaml#Money" to the words of the kind it names. */
export function kindWords(ref: string): string[] {
  const own = ref.replace(/^\d+ /, "").replace(/^.*[#/]/, "").replace(/\.(json|ya?ml)$/i, "");
  const last = own.includes(".") ? own.split(".").at(-1)! : own;
  const all = words(last.replace(/[«<\[(].*$/, "")).filter((w) => !/^(v\d+|\d+)$/.test(w));
  while (all.length && FILLER.has(all.at(-1)!) && !(all.length > 1 && all.at(-1) === "request")) all.pop();
  while (all.length > 1 && FILLER.has(all[0]!)) all.shift();
  return all.filter((w, i) => i === all.length - 1 || !/^(full|simple|basic|minimal|mini|nullable|nested|dto|model|response)$/.test(w)).map((w, i, a) => (i === a.length - 1 ? singular(w) : w));
}

/** The kinds a call answers with or is sent. A list or a wrapper is looked into. */
function kinds(top: Stored | undefined, shapes: Record<string, Stored>): string[] {
  const out: string[] = [];
  // A list of lists, or a shape that is a list of itself, is not followed for ever.
  const at = (s: Stored | undefined, deep: number, lists = 0) => {
    if (!s || deep > 2 || lists > 4) return;
    if (s.items) return at(s.items, deep, lists + 1);
    if (s.ref !== undefined) out.push(s.ref);
    const fields = s.fields ?? (s.ref !== undefined ? shapes[s.ref]?.fields : undefined);
    if (!fields) { if (s.ref !== undefined && shapes[s.ref]?.items) at(shapes[s.ref]!.items, deep, lists + 1); return; }
    const names = Object.keys(fields), inside = names.filter((n) => fields[n]!.items || (HOLDS.test(n) && (fields[n]!.ref !== undefined || fields[n]!.fields)));
    if (inside.length && (inside.length === 1 || inside.some((n) => HOLDS.test(n)))) at(fields[inside.find((n) => HOLDS.test(n)) ?? inside[0]!], deep + 1);
  };
  at(top, 0);
  return out;
}

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nounOf = (n: Named) => [...n.nouns].reverse().find((w) => !/^(batch|bulk|search|list|query|me|self|count|ref|value)$/.test(w)) ?? n.nouns.at(-1) ?? "";

/** Gives every call its record. All calls of a platform together, so that one kind has one name. */
export function records<E extends Entry & { source: Source }>(entries: E[], shapesOf: (source: string) => Record<string, Stored>): Map<E, { record: string; known: Known }> {
  const out = new Map<E, { record: string; known: Known }>();
  const groups = new Map<string, { entries: E[]; plain: string }>();
  for (const e of entries) {
    const plain = recordOf(e.named, e.source), key = plain.toLowerCase();
    const g = groups.get(key) ?? { entries: [], plain };
    g.entries.push(e);
    groups.set(key, g);
  }
  for (const { entries: list, plain } of groups.values()) {
    const noun = words(plain).map(stem);
    const hand = list.some((e) => e.source.records && Object.hasOwn(e.source.records, nounOf(e.named)));
    const votes = new Map<string, number>();
    let cast = 0, exact = false, told = false;
    const vote = (w: string[], weight: number) => { if (!w.length || w.length > 5) return; const k = w.join(" "); votes.set(k, (votes.get(k) ?? 0) + weight); cast += weight; };
    for (const e of list) {
      const shapes = shapesOf(e.source.id), seen = new Set<string>();
      const answers = kinds(e.draft.result, shapes).map((r) => kindWords(r)), sent = kinds(e.draft.body, shapes).map((r) => { const w = kindWords(r); return w.at(-1) === "request" ? w.slice(0, -1) : w; });
      for (const w of [...answers, ...(answers.length ? [] : sent), ...(e.draft.tags ?? []).map((t) => kindWords(t.replace(/[/.]/g, " ")))]) {
        const k = w.join(" "), s = w.map(stem);
        if (seen.has(k)) continue;
        seen.add(k);
        if (s.join(" ") === noun.join(" ")) exact = true;
        if (noun.every((n) => s.includes(n)) || s.every((x) => noun.includes(x))) vote(w, 1); else cast += 0.5;
      }
      if (!told) { const t = new Set(words(`${/[/{]/.test(e.draft.name) || e.draft.name === e.draft.path.slice(1) ? "" : e.draft.name} ${e.draft.summary}`).map(stem)); told = noun.every((n) => t.has(n)); }
    }
    let record = plain, known: Known = exact || hand ? "kind" : told ? "words" : "path";
    const best = [...votes].filter(([k]) => { const s = k.split(" ").map(stem); return noun.every((n) => s.includes(n)) && s.length > noun.length && s.length <= noun.length + 2; }).sort((a, b) => b[1] - a[1] || a[0].length - b[0].length || (a[0] < b[0] ? -1 : 1))[0];
    if (!exact && !hand && best && best[1] >= cast / 2) { record = upper(best[0]); known = "kind"; }
    else if (!exact && known !== "kind" && [...votes.keys()].some((k) => k.split(" ").map(stem).every((x) => noun.includes(x)))) known = "kind";
    if (VAGUE.has(noun.join(" ")) || (noun.length === 1 && VAGUE.has(singular(words(plain)[0] ?? "")))) {
      // "Items" and "search" say nothing. What each call answers with, or the heading it stands under, does.
      for (const e of list) {
        const shapes = shapesOf(e.source.id);
        const w = [...kinds(e.draft.result, shapes).reverse(), ...kinds(e.draft.body, shapes).reverse()].map((r) => kindWords(r)).find((w) => w.length && w.length < 5 && !VAGUE.has(w.join(" ")) && !/error|message|status|success|empty|void/.test(w.join(" "))) ?? (e.draft.tags ?? []).map((t) => kindWords(t)).find((w) => w.length && w.length < 5 && !VAGUE.has(w.join(" ")));
        out.set(e, w ? { record: upper(w.join(" ")), known: "kind" } : { record, known });
      }
      continue;
    }
    for (const e of list) out.set(e, { record, known });
  }
  return out;
}
