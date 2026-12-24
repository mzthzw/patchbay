/** What a file is, as far as its name says. */
export type Sort = "call" | "table" | "email" | "paper";
export const sortOf = (path: string): Sort => { const p = path.toLowerCase(), end = p.split(".").pop()!; return /^(vtt|srt|mp3|wav|m4a|ogg)$/.test(end) || (/^(txt|json|md)$/.test(end) && /call|transcript|recording|conversation|chat/.test(p)) ? "call" : /^(xlsx?|csv|tsv|ods|numbers)$/.test(end) ? "table" : /^(eml|msg|mbox)$/.test(end) ? "email" : "paper"; };
/** What most of them are. */
export function mostly(paths: string[]): Sort { const n = new Map<Sort, number>(); for (const p of paths) { const s = sortOf(p); n.set(s, (n.get(s) ?? 0) + 1); } return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "paper"; }
const DRAWN: Record<Sort, string> = {
  call: "M1.500 4.500h7M6.500 8h10M1.500 11.500h5M9.500 11.500h7M4 15h5", // turns, to and fro
  table: "M2 3.500h14v11.500H2zM2 7.300h14M2 11.100h14M7 3.500v11.500",
  email: "M2 4h14v10.500H2zM2.300 4.500 9 10l6.700-5.500",
  paper: "M4 2h7l3.500 3.500V16H4zM10.800 2.300v3.500h3.500M6.500 9h5.500M6.500 12h5.500",
};
export const FileMark = ({ sort }: { sort: Sort }) => <svg className="file-mark" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={sort === "call" ? 1.8 : 1.2} aria-hidden><path d={DRAWN[sort]} /></svg>;
