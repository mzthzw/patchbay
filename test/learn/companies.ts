// Writes invented companies for the score in score-learn.ts. write-companies.ts puts them on disk.
// What each company really goes by stands here as code and goes to test/learn/truth/<firm>.json, which nothing in src/ opens.
// The finder is given learn/companies/<firm>/ and no more. All names, firms, places and sums are made up.
/** The same numbers every time: a file that changed by itself could not be scored twice. */
export function dice(seed: number) {
  let s = seed; const next = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const upto = (n: number) => Math.floor(next() * n); return { next, upto, pick: <T>(l: readonly T[]): T => l[upto(l.length)]!, one: (share: number) => next() < share, from: (a: number, b: number) => a + upto(b - a + 1) };
}
type Dice = ReturnType<typeof dice>;
const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" "), TENS = "  twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
export const inWords = (n: number): string => (n < 20 ? ONES[n]! : n < 100 ? TENS[Math.floor(n / 10)]! + (n % 10 ? `-${ONES[n % 10]}` : "") : n < 1000 ? `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${inWords(n % 100)}` : ""}` : `${inWords(Math.floor(n / 1000))} thousand${n % 1000 ? ` ${inWords(n % 1000)}` : ""}`);

/**
 * is: "followed" is written and done, "habit" is done and written nowhere, "not followed" is written and nobody does it, "other number" is
 * written one way (a limit, or with no exception) and done another. `when`: the cases it speaks of. `end`: what happens then.
 */
export interface Truth<C> { id: string; says: string; is: "followed" | "habit" | "not followed" | "other number"; when?: (c: C) => boolean; end?: string; /** Where it is written: words that stand in that line and in no other. */ words?: string }
/** Something that looks like a rule and is none. */
export interface Trap<C> { id: string; says: string; when: (c: C) => boolean }
export interface Firm<C> { id: string; title: string; asked: string; cases: C[]; rules: Truth<C>[]; traps: Trap<C>[]; file(c: C, i: number): string; papers: Record<string, string>; write(cases: (C & { end: string })[], d: Dice): Record<string, string> }
/** The first rule that speaks of a case decides it. `odd`: places in the list where the desk did something else that day. */
export const ended = <C>(f: Pick<Firm<C>, "rules">, c: C): { end: string; by: string } => { const r = f.rules.find((r) => r.when?.(c) && r.end); if (!r) throw new Error(`nothing decides ${JSON.stringify(c)}`); return { end: r.end!, by: r.id }; };

export function lay<C>(f: Firm<C>, seed: number, odd: Record<number, string>): { files: Record<string, string>; truth: object } {
  const d = dice(seed), done = f.cases.map((c, i) => { const e = ended(f, c); return { ...c, end: odd[i] ?? e.end, by: odd[i] ? "somebody did otherwise" : e.by }; }), at = f.cases.map(f.file);
  return { files: { ...f.papers, ...f.write(done, d) }, truth: {
    firm: f.title, asked: f.asked,
    rules: f.rules.map(({ when, ...r }) => ({ ...r, ...(when ? { speaks: at.filter((_, i) => when(f.cases[i]!)), decides: at.filter((_, i) => done[i]!.by === r.id) } : {}) })),
    traps: f.traps.map(({ when, ...t }) => ({ ...t, speaks: at.filter((_, i) => when(f.cases[i]!)) })),
    ends: Object.fromEntries(done.map((c, i) => [at[i]!, c.end])), odd: Object.keys(odd).map((i) => at[+i]!),
  } };
}
