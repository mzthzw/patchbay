// What was settled for somebody without asking them: by the guide, by a coding agent, or because it follows from their own
// words. Each with its reason, in the sentence that says it, to keep or to change.
import type { Blueprint } from "../blueprint/types.ts";
import { partsOf } from "../guide/parts.ts";
import type { Settled as Mark, Where } from "../guide/types.ts";
import { pageOf, sentenceOf, type PageId } from "./pages.ts";
import { rest } from "./rest.ts";
import { tell } from "./sentences.ts";
import type { Known, Place, Sentence } from "./types.ts";
import { cap, listed, open as bare, technical, uniq } from "./words.ts";

export interface Row {
  /** The names of the marks it stands for: Keep writes on each of them. */
  ids: string[];
  /** The sentence that says it. Absent: `says` does. */
  sentence?: Sentence; says?: string;
  by: "guide" | "agent" | "known";
  /** One reason for each thing it was settled from, none twice. `of`: what it is the reason for, where there are several. */
  why: { of?: string; says: string }[];
  kept: boolean;
  /** Where it is changed: a page here, or a place in Advanced. */
  page?: PageId; open: Place;
}
export interface Group { id: string; says: string; rows: Row[]; left: number }

const SAYS: Record<Row["by"], string> = { guide: "Chosen for you", agent: "Put in by the coding agent", known: "Taken from your own words" };
const RANK: Record<Row["by"], number> = { agent: 0, guide: 1, known: 2 };

export function settled(b: Blueprint, k: Known, where?: Pick<Where, "settled">): Group[] {
  const all = tell(b, k), more = rest(b, k), names = new Map(partsOf(b).map((p) => [p.id, p.says])), rows = new Map<string, Row & { marks: { id: string; m: Mark }[] }>();
  const asked = new Map((where?.settled ?? []).map((s) => [s.ask.id, s]));
  for (const [id, m] of Object.entries(b.guide ?? {}) as [string, Mark][]) {
    if (!m || m.by === "person") continue;
    const s = sentenceOf(all, id) ?? /* the question, not the part */ sentenceOf(all, `${id}s`), other = s ? undefined : more.find((r) => r.id === id || r.id.startsWith(`${id}.`) || r.at.includes(id)), q = asked.get(id);
    // A mark for something that is not there any more, and an answer nobody wrote words for.
    if (!s && !other && !names.has(id) && !q) continue;
    const key = s ? s.id : id, was = rows.get(key); if (was) { was.marks.push({ id, m }); continue; }
    rows.set(key, { ids: [], by: m.by, why: [], kept: false, marks: [{ id, m }], open: s?.open ?? other?.open ?? { step: q?.ask.step === "guards" ? "guards" : (q?.ask.step as Place["step"] | undefined) ?? "job" }, ...(s ? { sentence: s, page: pageOf(s) } : { says: other ? other.own ? `${other.says}: ${other.own}` : other.says : q?.did ?? names.get(id)! }) });
  }
  const groups = new Map<Row["by"], Row[]>();
  for (const { marks, ...r } of rows.values()) {
    // What a person has kept counts as theirs; the rest of the row says who chose it.
    const loud = marks.toSorted((x, y) => RANK[x.m.by as Row["by"]] - RANK[y.m.by as Row["by"]])[0]!.m.by as Row["by"], whys = uniq(marks.flatMap((x) => x.m.why ? [bare(x.m.why)] : []));
    // Several words of theirs that led to one thing are told in one breath.
    const words = whys.flatMap((w) => w.match(/^You said (“[^”]*”)$/)?.[1] ?? []), others = words.length > 1 ? whys.filter((w) => !/^You said “[^”]*”$/.test(w)) : whys;
    const why: Row["why"] = others.map((says) => { const of = marks.filter((x) => x.m.why && bare(x.m.why) === says); return whys.length > 1 && of.length === 1 && names.has(of[0]!.id) && !technical(names.get(of[0]!.id)!).length ? { of: names.get(of[0]!.id)!, says } : { says }; });
    if (words.length > 1) why.unshift({ says: `You said ${listed(words)}` });
    groups.set(loud, [...(groups.get(loud) ?? []), { ...r, ids: marks.map((x) => x.id), by: loud, why, kept: marks.every((x) => !!x.m.kept) }]);
  }
  return [...groups].sort((x, y) => RANK[x[0]] - RANK[y[0]]).map(([id, list]) => ({ id, says: SAYS[id], rows: list, left: list.filter((r) => !r.kept).length }));
}
/** Every mark not kept yet, for "Keep all". What follows from somebody's own words needs no keeping. */
export const open = (groups: Group[]) => groups.filter((g) => g.id !== "known").flatMap((g) => g.rows.filter((r) => !r.kept).flatMap((r) => r.ids));
export const said = (why: Row["why"][number]) => why.of ? `${cap(why.of)}: ${why.says}.` : `${why.says}.`;
