// The five pages of the basic face, and which of them says what. Advanced has the same things in its own places, so each side
// can open where the other one was.
import type { About, Place, Sentence } from "./types.ts";

export type PageId = "job" | "sign-in" | "may-do" | "try" | "take";
export const PAGES: { id: PageId; name: string; says: string }[] = [
  { id: "job", name: "The job", says: "What it does, when, and for whom" },
  { id: "sign-in", name: "Signing in", says: "The systems it works in" },
  { id: "may-do", name: "What it may do", says: "By itself, after asking, or never" },
  { id: "try", name: "Try it", says: "On made-up records" },
  { id: "take", name: "Take it away", says: "What you get, and where it can live" },
];
export const isPage = (s: string | undefined): s is PageId => PAGES.some((p) => p.id === s);

const OF: Record<About, PageId> = { job: "job", when: "job", who: "job", reads: "job", does: "job", knows: "job", work: "job", limits: "may-do", signing: "sign-in", where: "take" };
export const pageOf = (s: Pick<Sentence, "about">): PageId => OF[s.about];

const HERE: Record<Place["step"], PageId> = { job: "job", platforms: "job", actions: "job", knowledge: "job", flow: "job", front: "job", connect: "sign-in", rules: "may-do", guards: "may-do", try: "try", host: "take", write: "take" };
const THERE: Record<PageId, Place> = { job: { step: "job" }, "sign-in": { step: "connect" }, "may-do": { step: "rules" }, try: { step: "try" }, take: { step: "write" } };

/** A name covers another when it is the same or stands above it: "tools.chase" covers "tools.chase.ask". */
export const covers = (above: string, below: string) => above === below || below.startsWith(`${above}.`);
/** The sentence that speaks of a part, the closest first: one with the part in it, then one that rests on it. */
export function sentenceOf(all: Sentence[], part: string): Sentence | undefined {
  const holds = (s: Sentence, how: (id: string) => boolean) => s.id === part || s.bits.some((b) => typeof b !== "string" && "id" in b && how(b.id));
  return all.find((s) => holds(s, (id) => id === part)) ?? all.find((s) => holds(s, (id) => covers(part, id))) ?? all.find((s) => s.at.some((a) => covers(part, a))) ?? all.find((s) => s.open.part === part) ?? all.find((s) => holds(s, (id) => covers(id, part)) || s.at.some((a) => covers(a, part)));
}

/** Where Advanced has what is open here. */
export function toAdvanced(page: PageId, all: Sentence[], part?: string): Place { const s = part ? sentenceOf(all, part) : undefined; return s ? { ...s.open, part: s.open.part ?? part! } : THERE[page]; }
/** Where Basic has what is open there. A part it has no page for keeps its name: it stands under "Set in Advanced". */
export function toBasic(step: Place["step"], all: Sentence[], part?: string): { page: PageId; part?: string } { const s = part ? sentenceOf(all, part) : undefined; return s ? { page: pageOf(s), part: part! } : { page: HERE[step] ?? "job", ...(part ? { part } : {}) }; }
