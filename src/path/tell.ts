// The path in words: numbered, so it can be read aloud or printed, with every other way it can go said where it leaves.
import { graph, WRONG, around, platformsOf } from "./graph.ts";
import { listed, lower, nameOf, some, upper } from "./words.ts";
import type { Hold, Known, Line, Path, Play, Station } from "./types.ts";

/** With a full stop, unless it ends with a mark of its own. */
const full = (s: string) => /[.?!]$/.test(s) ? s : `${s}.`;
const HOLD: Record<Hold["does"], string> = { stops: "Stopped", asks: "Asked about", limits: "Limit", checks: "Checked", sets: "Set by code", hides: "Kept back", lets: "Let through", tells: "Told" };
export interface Told { station: Station; n: string; depth: number; says: string; ways: { line: Line; says: string }[]; holds: string[]; /** A flow: how it is started. */ begun?: string }

/** Each station in order with its number, what it does and where else it can go. A page that is read out and the text below say the same. */
export function told(p: Path, known: Known = {}): Told[] {
  const g = graph(p), numbers = new Map<string, string>(), count = new Map<string | undefined, number>(), out: Told[] = [], good = p.stations.filter((s) => s.kind === "end" && !s.in);
  for (const s of p.stations) { if (good.includes(s)) continue; const box = s.in && numbers.has(s.in) ? s.in : undefined, n = (count.get(box) ?? 0) + 1; count.set(box, n); numbers.set(s.id, box ? `${numbers.get(box)}.${n}` : String(n)); }
  const name = (id: string) => { const s = g.by.get(id)!; return s.kind === "end" ? lower(s.title) : `goes to ${numbers.get(id)}, ${lower(s.title)}`; };
  for (const s of p.stations) {
    if (good.includes(s)) continue; const boxes = around(g, s.id), next = p.stations[p.stations.indexOf(s) + 1]?.id, ways = (g.out.get(s.id) ?? []).filter((l) => l.kind !== "back" && !l.free && !(s.kind === "start" && l.kind === "usual" && l.to === "think") && (WRONG.has(l.kind) || l.kind === "else" || (l.to !== next && !boxes.includes(l.to) && g.by.get(l.to)!.in !== s.id)));
    const where = platformsOf(g, s.id).filter((x) => x === s.platform || !g.kids.get(s.id)?.length).map((x) => nameOf(x, known)), kids = g.kids.get(s.id) ?? [], choice = kids.filter((k) => k.by === "free" || k.kind === "ask");
    const parts = [upper(s.title) + (where.length && !where.some((w) => s.title.includes(w)) ? `, in ${listed(where)}` : "").replace(/$/, /\?$/.test(s.title) && !where.length ? "" : "."), ...(s.says && s.kind !== "think" && s.says !== s.title ? [full(upper(s.says))] : []), ...(s.begun ? [full(s.begun)] : []), ...(s.id === "think" && choice.length ? ["The model decides which of these it uses, and when."] : []), ...(s.after?.length ? [`${upper(listed(s.after.map((a) => a.says)))}: ${listed([...new Set(s.after.map((a) => numbers.get(a.station) ?? ""))].filter(Boolean))}.`] : [])];
    out.push({ station: s, n: numbers.get(s.id)!, depth: boxes.length, ...(s.begun ? { begun: s.begun } : {}), says: parts.join(" "), holds: s.holds.map((h) => `${HOLD[h.does]}: ${full(h.says)}`), ways: ways.map((l) => { const t = g.by.get(l.to)!; return { line: l, says: full(`${upper(l.when ?? { no: "the answer is no", late: "nobody answers", failed: "it does not work", empty: "nothing is found", refused: "a rule stops it", handed: "a person is wanted", else: "otherwise", usual: "then", back: "again" }[l.kind])}: ${s.in && l.to === s.in ? (t.kind === "think" || t.kind === "agent" ? "the model is told" : `back to ${numbers.get(l.to)}`) : l.to === "think" ? "the model is told" : name(l.to)}${t.bad ? ". Nothing deals with this" : ""}`) }; }) });
  }
  return out;
}
/** Numbered text, for a file beside the agent or to be read out. */
export function tell(p: Path, known: Known = {}): string {
  const out: string[] = [`# ${p.title}, from start to end`, ""];
  for (const t of told(p, known)) { const pad = "   ".repeat(t.depth); out.push(`${pad}${t.n}. ${t.says}`); for (const h of t.holds) out.push(`${pad}   - ${h}`); for (const w of t.ways) out.push(`${pad}   - ${w.says}`); }
  if (p.loose.length) out.push("", "## Not dealt with", "", ...p.loose.map((l) => `- ${full(upper(l.says))}`)); return `${out.join("\n")}\n`;
}

// ---- in a terminal
const PEN = { dim: "\x1b[2m", bold: "\x1b[1m", ask: "\x1b[33m", bad: "\x1b[31m", off: "\x1b[0m" };
/** The path down a terminal: the usual way as a line, ways out beside it. `play`: only what a run or a test went through, with what happened. */
export function print(p: Path, o: { width?: number; colour?: boolean; known?: Known; play?: Play; all?: boolean } = {}): string {
  const w = Math.max(40, o.width ?? 80), pen = (k: keyof typeof PEN, s: string) => o.colour ? `${PEN[k]}${s}${PEN.off}` : s, g = graph(p), out: string[] = [], fold = (s: string, first: string, rest: string) => { const lines: string[] = []; let line = first; for (const word of s.split(" ")) { if (line.length + word.length + 1 > w && line.trim() !== rest.trim() && line !== first) { lines.push(line); line = rest + word; } else line += (line === first || line === rest ? "" : " ") + word; } lines.push(line); return lines; };
  const mark = (s: Station) => s.kind === "ask" ? "?" : s.kind === "end" ? s.bad ? "x" : "=" : s.kind === "start" ? ">" : s.kind === "choose" ? "<" : s.by === "free" ? "o" : "*";
  if (o.play) {
    out.push(pen("bold", o.play.says), "");
    for (const [i, b] of o.play.beats.entries()) { const s = g.by.get(b.station)!, more = [b.state === "done" ? "" : b.state === "asking" ? "waits for an answer" : b.state, b.made ?? "", b.ms >= 1000 && !o.play.planned ? `${(b.ms / 1000).toFixed(1)} s` : ""].filter(Boolean).join(", "), line = b.lines.map((l) => g.line.get(l)).find((l) => l?.when && l.kind !== "usual" && l.kind !== "back"); if (i) out.push(`  |${line?.when ? `  ${pen("dim", line.when)}` : ""}`); const pre = `  ${mark(s)} `; for (const [n, x] of fold(`${s.title}${s.platform ? ` (${nameOf(s.platform, o.known ?? {})})` : ""}${more ? `: ${more}` : ""}`, pre, "    ").entries()) out.push(n ? x : pen(b.state === "failed" || b.state === "refused" ? "bad" : b.state === "asking" || s.kind === "ask" ? "ask" : "bold", x)); if (b.says && b.says !== s.title) out.push(...fold(b.says.replace(/\s+/g, " ").slice(0, 300), "  |  ", "  |  ").map((x) => pen("dim", x))); }
    if (o.play.lost) out.push("", `${o.play.lost} of its steps are not in the agent as it is now.`); return `${out.join("\n")}\n`;
  }
  out.push(pen("bold", p.title), "");
  for (const t of told(p, o.known)) {
    const s = t.station, pad = "  " + "  |".repeat(t.depth), where = platformsOf(g, s.id).map((x) => nameOf(x, o.known ?? {})); const first = `${pad}${mark(s)} `; for (const [n, x] of fold(`${t.n} ${s.title}${where.length ? ` (${some(where)})` : ""}`, first, `${pad}  `).entries()) out.push(n ? x : pen(s.kind === "ask" ? "ask" : s.bad ? "bad" : "bold", x));
    if (t.begun) out.push(...fold(full(t.begun), `${pad}|  `, `${pad}|  `).map((x) => pen("dim", x)));
    for (const h of t.holds) out.push(...fold(h, `${pad}|  `, `${pad}|  `).map((x) => pen("dim", x))); for (const y of t.ways) out.push(...fold(y.says, `${pad}|- `, `${pad}|  `).map((x) => pen(g.by.get(y.line.to)?.bad ? "bad" : "dim", x)));
  }
  if (p.loose.length) out.push("", pen("bold", "Not dealt with"), ...p.loose.flatMap((l) => fold(l.says, "  x ", "    "))); return `${out.join("\n")}\n`;
}
