// What it may do, in three lists: by itself, after asking, never. Each thing it can do stands in one of them, with an example
// from its own work that was worked out by the same code that holds it back when it is at work.
import type { Blueprint, Test } from "../blueprint/types.ts";
import type { RuleBook } from "../rules/types.ts";
import { may } from "../runtime/access.ts";
import { isPattern, matches } from "../runtime/rules.ts";
import { asked, madeIn, nameOf, tell, type Made } from "./sentences.ts";
import type { Bit, Known, Part, Patch, Sentence } from "./types.ts";
import { cap, listed, money, open, PER, stop, thing, uniq } from "./words.ts";

export type Way = "own" | "asks" | "never";
export interface Line extends Sentence {
  way: Way;
  /** What that comes to with something of its own work. */
  shows: Bit[][];
  /** never: whether it is switched off, or only told to it. */
  held?: "off" | "told";
}
export interface MayDo {
  own: Line[]; asks: Line[]; never: Line[];
  /** Who says yes. */
  who?: Sentence;
  /** How far it may go: amounts, numbers, whom it tells. */
  bounds: Sentence[];
  /** The systems where it can do nothing that is not in the lists. Empty where it may find out more for itself. */
  only: string[];
}

const parts = (s: Sentence) => s.bits.filter((b): b is Part => typeof b !== "string" && "id" in b);
const an = (s: string) => `${/^[aeiou]/i.test(s) && !/^(uni|use|one)/i.test(s) ? "an" : "a"} ${s}`;
/** An amount somebody might really type, near `n`. */
const near = (n: number, by: number) => { const v = n * by, step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(v, 1))) - 1); return Math.round(v / step) * step; };

/** What a test gives a tool, so an example has somebody in it. */
const given = (tests: Test[], tool: string | undefined) => tool ? tests.flatMap((t) => (t.script ?? []).flatMap((x) => "use" in x && x.use === tool && x.with ? [x.with] : []))[0] : undefined;
const TO = /^(to|email|address|recipient|customer|client|supplier|contact|person|employee|name|channel)$/i;
/** One of the things a call makes or sends: "an email to ines.falk@harrowmere.example". */
function one(m: Made, w: Record<string, unknown> | undefined): Bit[] {
  const what = thing(m.op), hit = Object.entries(w ?? {}).find(([k, v]) => TO.test(k) && typeof v === "string" && v && v.length < 60);
  return [cap(/s$/.test(what) && !/ss$/.test(what) ? what : an(what)), ...(hit ? [m.op.effect === "send" ? " to " : " for ", { own: String(hit[1]) }] : [])];
}

const DID: Partial<Record<string, string>> = { create: "made", change: "changed", delete: "deleted", access: "changed" };
function shown(b: Blueprint, k: Known, all: Made[], way: "own" | "asks", books: RuleBook[]): Bit[][] {
  const m = all[0]!, who = asked(b), out: Bit[][] = [], over = m.tool?.ask && typeof m.tool.ask === "object" ? m.tool.ask : undefined, op = { ...m.op, ...(m.known ? {} : { unsure: true }) };
  if (over && m.may.level === "tool") {
    // Both sides of the line, as the agent itself would work them out.
    const goes = (amount: number) => may(b, op, { platform: m.name, tool: m.tool!, scope: { input: { [over.field.split(".").at(-1)!]: amount } } as never }).go, low = near(over.over, 0.6), high = near(over.over, 1.6);
    if (goes(low) === "yes" && goes(high) === "ask") out.push([...one(m, undefined), ` of ${money(low, over.currency)} goes by itself. One of ${money(high, over.currency)} waits for a yes from ${who}.`]);
  } else if (m.known) { const what = one(m, given(b.tests ?? [], m.tool?.name)); out.push(way === "own" ? [...what, m.op.effect === "send" ? " goes out by itself." : m.op.effect === "money" ? " goes through by itself." : ` is ${DID[m.op.effect] ?? "changed"} without asking anybody.`] : m.op.effect === "send" || m.op.effect === "money" ? [...what, ` waits for a yes from ${who}.`] : [`Nothing is ${DID[m.op.effect] ?? "changed"} before ${who} has said yes.`]); }
  for (const x of all) {
    const l = x.may.most, w = x.may.who; if (l) out.push([`After ${l.n === 1 ? "one" : l.n} ${PER[l.per]}, the next one is not done.`]);
    if (w) out.push(["For anybody outside ", { own: listed(w, "or") }, ", it does not do this."]);
  }
  // The company's own rules that watch this, as the company wrote them.
  for (const r of books.filter((x) => b.rules.books?.includes(x.name)).flatMap((x) => x.rules)) {
    if (!r.then || !["stop", "ask", "allow", "limit", "need", "look"].includes(r.then.do)) continue;
    const on = [r.on].flat(); if (all.some((x) => on.some((o) => o === x.tool?.name || o === x.op.effect || o === "write" && x.op.effect !== "read" || o === `${x.op.id.split(".")[0]}.${x.op.record}` || matches(o, x.op.id)))) out.push([{ own: open(r.says) }, stop(open(r.says))]);
  }
  return uniq(out.map((x) => JSON.stringify(x))).map((x) => JSON.parse(x) as Bit[]);
}

export function mayDo(b: Blueprint, k: Known, books: RuleBook[] = [], all = tell(b, k)): MayDo {
  const out: MayDo = { own: [], asks: [], never: [], bounds: [], only: [] }, made = madeIn(b, k);
  const put = (way: Way, s: Sentence, shows: Bit[][] = [], more: Partial<Line> = {}) => { out[way].push({ ...s, way, shows, ...more }); };
  for (const s of all) {
    if (s.id === "approver") { out.who = s; continue; }
    if (/^(reads|does)\./.test(s.id)) {
      if (s.id.endsWith(".no")) { put("never", s, [], { held: "off" }); continue; }
      if (s.about === "reads") { put(s.id.endsWith(".ask") ? "asks" : "own", s, [["Reading changes nothing there."]]); continue; }
      // One line for each thing it does, so that each can be moved by itself.
      const ps = parts(s), place = ps.find((p) => p.platform)!, does = ps.filter((p) => !p.platform && !/\.ask(\.|$)/.test(p.id)), way = s.id.endsWith(".yes") ? "own" as const : "asks" as const, ask = ps.find((p) => /\.ask(\.|$)/.test(p.id)), over = /\.over-/.test(s.id);
      for (const p of does) {
        const mine = made.filter((m) => s.tells?.includes(m.op.id) && (m.tool ? covers(`tools.${m.tool.name}`, p.id) : covers(`flows.${m.flow!.id}`, p.id)));
        put(way, { ...s, id: `may.${p.id}`, ...(mine.length ? { tells: uniq(mine.map((m) => m.op.id)) } : {}), bits: ["It ", over && ask && does.length === 1 ? { ...p, edit: ask.edit! } : p, " in ", place, ...(over && ask ? [`, and ${ask.says}.`] : ["."])] }, mine.length ? shown(b, k, mine, way, books) : []);
      }
      continue;
    }
    if (s.id === "unknown") { put("asks", s); continue; }
    if (s.id.startsWith("reach.")) { out.bounds.push(s); continue; }
    if (s.about !== "limits") continue;
    if (s.id.startsWith("rules.never.")) { const n = (b.rules.never ?? []).find((x) => s.id === `rules.never.${x.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)}`); put("never", s, [], { held: n && isPattern(n) ? "off" : "told" }); continue; }
    const e = parts(s).find((p) => p.edit?.kind === "one" && p.edit.options.some((o) => o.id === "no")); if (e && /\.access\./.test(s.id)) { const v = e.edit!.value as string; put(v === "no" ? "never" : v === "ask" ? "asks" : "own", s, [], v === "no" ? { held: "off" } : {}); continue; }
    if (s.id.startsWith("ask.")) { put(/asks first/.test(parts(s)[0]?.says ?? "") ? "asks" : "own", s); continue; }
    out.bounds.push(s);
  }
  if (!b.reach?.length && !b.team && !b.abilities?.screens?.length) out.only = b.platforms.map((p) => nameOf(p, p.alias ?? p.id, k));
  return out;
}
const covers = (above: string, below: string) => above === below || below.startsWith(`${above}.`);

/** One more thing it must never do, in somebody's own words. */
export const forbid = (b: Blueprint, says: string): Patch | null => { const v = says.trim().replace(/\s+/g, " "); return !v || (b.rules.never ?? []).some((x) => x.toLowerCase() === v.toLowerCase()) ? null : { rules: { never: [...b.rules.never ?? [], v] } }; };
