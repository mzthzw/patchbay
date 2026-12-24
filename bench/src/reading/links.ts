// What joins a finding and the lines it came from, told both ways, and how findings are set out. Plain data in and out.
import type { Found, Line, Passage, Reading, Source, Strip } from "./shapes.ts";

export type Group = "differ" | "unwritten" | "agreed" | "papers" | "once" | "tests";
export const GROUPS: { id: Group; says: string; note: string }[] = [
  { id: "differ", says: "Paper and practice differ", note: "Pick what the agent should hold to." },
  { id: "unwritten", says: "Done, and written nowhere", note: "People do this. No file says so." },
  { id: "agreed", says: "Written and done", note: "" },
  { id: "papers", says: "Written, and not seen", note: "Nothing that was brought shows it either way." },
  { id: "once", says: "Seen once", note: "Too few to call it a habit." },
  { id: "tests", says: "Tests", note: "Real cases the agent is tried on." },
];
export const groupOf = (f: Found): Group => f.kind === "test" ? "tests" : f.ask || f.stands === "not followed" || f.stands === "disagrees" ? "differ" : f.stands === "unwritten" ? "unwritten" : f.stands === "once" ? "once" : f.stands === "written only" ? "papers" : "agreed";
export const KINDS: { id: Found["kind"]; one: string; more: string }[] = [
  { id: "job", one: "The job", more: "The job" }, { id: "rule", one: "Rule", more: "Rules" }, { id: "never", one: "Never", more: "Never" }, { id: "step", one: "Step", more: "Steps" }, { id: "answer", one: "Answer", more: "Answers" }, { id: "manner", one: "Manner", more: "Manner" },
  { id: "platform", one: "Platform", more: "Platforms" }, { id: "person", one: "Person", more: "People" }, { id: "word", one: "Word", more: "Words" }, { id: "setting", one: "Setting", more: "Settings" }, { id: "test", one: "Test", more: "Tests" },
];
export interface Shown { id: string; group: Group }
/** The order they stand in: by group, and in a group as they were found, so what comes later goes under what is there. */
export const orderOf = (found: Found[]): Shown[] => GROUPS.flatMap((g) => found.filter((f) => groupOf(f) === g.id).map((f) => ({ id: f.id, group: g.id })));

export type Way = "written" | "done" | "otherwise";
export const WAYS: Way[] = ["written", "done", "otherwise"];
export interface Link { finding: string; way: Way; words: string }
/** By file, then by line. */
export function linksOf(found: Found[]): Map<string, Map<string, Link[]>> {
  const out = new Map<string, Map<string, Link[]>>(); for (const f of found) for (const way of WAYS) for (const p of f[way]) { let file = out.get(p.source); if (!file) out.set(p.source, file = new Map()); const line = file.get(p.at), link = { finding: f.id, way, words: p.words }; if (line) line.push(link); else file.set(p.at, [link]); } return out;
}
/** A line cut where quotes begin and end, each piece with the findings that quote it. */
export function pieces(words: string, links: Link[]): { text: string; from: Link[] }[] {
  const at = links.flatMap((l) => { const i = words.indexOf(l.words); return i < 0 || !l.words ? [] : [{ a: i, b: i + l.words.length, l }]; }); if (!at.length) return [{ text: words, from: [] }];
  const cuts = [...new Set([0, words.length, ...at.flatMap((x) => [x.a, x.b])])].sort((a, b) => a - b); return cuts.slice(1).map((b, i) => ({ text: words.slice(cuts[i], b), from: at.filter((x) => x.a <= cuts[i]! && x.b >= b).map((x) => x.l) }));
}
/** What stands in place of a personal detail: "[person 2]", "[card 1]", "[health: condition 1]". */
export const HIDDEN = /\[((?:person|staff|address|phone|email|card|account|id number|date of birth|health)(?:: [\w ]+)?(?: \d+)?)\]/g;

/** Where each turn begins and ends along the call, 0 to 1 of the longest. */
export function bar(strip: Strip, most: number): { who: string; at: string; a: number; b: number }[] { let n = 0; return strip.map(([who, at, words]) => { const a = n / most; n += Math.max(1, words); return { who, at, a, b: n / most }; }); }
/** A call by its day and time, short enough to stand in a column: "2 Mar 09:14". */
export const brief = (title: string) => title.replace(/^(\d{1,2} [A-Z][a-z]{2})[a-z]*(?: \d{4})?, (?=\d{1,2}:)/, "$1 ");
export const length = (s: Strip | undefined) => (s ?? []).reduce((n, t) => n + Math.max(1, t[2]), 0);

const isTalk = (s: Source) => s.kind === "call" || s.kind === "chat";
export const talks = (r: Reading) => r.sources.filter(isTalk), papers = (r: Reading) => r.sources.filter((s) => !isTalk(s));
/** What one case is called here: "call" where all are calls. */
export function unit(r: Pick<Reading, "sources">): string { const kinds = new Set(r.sources.filter((s) => ["call", "chat", "ticket", "email", "decisions"].includes(s.kind)).map((s) => s.kind)); return kinds.size === 1 ? ({ call: "call", chat: "chat", ticket: "ticket", email: "email", decisions: "decision" } as Record<string, string>)[[...kinds][0]!]! : "case"; }
/** "9 of 11 calls; 4 of 4 kept back". */
export function tally(f: Found, one: string): string {
  const n = f.count ? `${f.count.kept} of ${f.count.of} ${one}${f.count.of === 1 ? "" : "s"}` : f.done.length && f.kind !== "job" && f.kind !== "test" ? `Seen in ${f.done.length} ${one}${f.done.length === 1 ? "" : "s"}` : ""; return [n, f.tested && `${f.tested.kept} of ${f.tested.of} kept back`].filter(Boolean).join("; ");
}
/** The place to go first when a finding is picked: in the file that is open if it is there, or else in a document, or else where it was not so. */
export const firstPlace = (f: Found, open: string, near = ""): Passage | undefined => { const all = [...f.written, ...f.otherwise, ...f.done], here = all.filter((p) => p.source === open); return here.find((p) => p.at === near) ?? here[0] ?? all[0]; };
export const undecided = (found: Found[]) => found.filter((f) => !f.decided);
/** Those that need no thought: written and done alike, and nobody has to choose. */
export const agreed = (found: Found[]) => found.filter((f) => !f.decided && !f.ask && groupOf(f) === "agreed");
/** Line by line in lots, a page to a lot where there are pages, so that a long file is not laid out at once. */
export function lots(lines: Line[], most = 60): { page: number | undefined; from: number; lines: Line[]; ends: boolean }[] {
  const out: { page: number | undefined; from: number; lines: Line[]; ends: boolean }[] = []; lines.forEach((l, i) => { const last = out.at(-1), page = l.page ?? last?.page; if (last && last.page === page && last.lines.length < most) last.lines.push(l); else { if (last && last.page !== page) last.ends = true; out.push({ page, from: i, lines: [l], ends: false }); } }); const end = out.at(-1); if (end) end.ends = true; return out;
}
