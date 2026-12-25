// How the parts of an agent are carried, sorted for reading.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Carry, How, Out } from "./shapes.ts";

export const HOWS: { id: How; says: string; about: string }[] = [
  { id: "own", says: "Its own part", about: "A part that is there already does it" }, { id: "code", says: "Code", about: "A step of code does it, written out in full" },
  { id: "back", says: "Small service", about: "A small service written with it does it" }, { id: "not", says: "Not there", about: "It cannot be done there" },
];
export const howName = (h: How) => HOWS.find((x) => x.id === h)!.says;
export const KINDS: { id: Out["kind"]; says: string }[] = [
  { id: "project", says: "Cloud" }, { id: "automation", says: "Automation" }, { id: "agent", says: "Agent platforms and kits" }, { id: "voice", says: "Voice" }, { id: "tools", says: "Tools for other agents" }, { id: "papers", says: "Papers" },
];
/** Whose login the calls are made with there, short enough for a row. */
const SIGN: Record<Out["each"]["how"], string> = { own: "Each person signs in", back: "Each person signs in, through a small service", not: "One login for everybody" };
export const signs = (o: Pick<Out, "kind" | "each">) => o.kind === "papers" ? "Nobody signs in" : SIGN[o.each.how];
export const PROVED: Record<Out["proved"]["level"], string> = { run: "Run there", opened: "Opened there, not run", shape: "Fits its description, not opened there" };
/** How far the way of writing it is proved, and on what: a day, or what it was tried with. */
export const proved = ({ proved: p }: Pick<Out, "proved">) => /^\d{4}-\d\d-\d\d/.test(p.on) ? `${PROVED[p.level]}, ${new Date(p.on).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : p.on ? `${PROVED[p.level]}: ${p.on}` : PROVED[p.level];

export interface Row { at: string; name: string; carry: Carry; kids: Row[]; /** Whose rights the calls are made with: never folded away, and said louder. */ rights: boolean }
export interface Group { id: string; says: string; rows: Row[] }
const GROUPS: [string, string][] = [["told", "What it is told"], ["starts", "What starts it"], ["platforms", "Platforms"], ["tools", "What it can do"], ["knowledge", "Knowledge"], ["flows", "Flows"], ["rules", "Rules"], ["approvals", "Approvals"], ["guards", "Guardrails"], ["limits", "Limits"], ["settings", "Settings"], ["fronts", "Where people meet it"], ["team", "Team"], ["tests", "Tests"]];
const OF: Record<string, string> = { instructions: "told", model: "told", memory: "told", abilities: "told", reach: "platforms", work: "limits", handover: "fronts", watch: "fronts" };
const NAMES: Record<string, string> = { instructions: "Instructions", model: "Model", "rules.ask": "Asking before it writes", "rules.approver": "Who says yes", "rules.never": "What it may never do", "rules.spend": "The daily limit", "rules.hide": "Details kept out of logs", "rules.runs": "Whose sign-in is used after a yes",
  "guards.outside": "Values only somebody outside wrote", "guards.links": "Addresses in its answers", "guards.twice": "The same money twice", "guards.own": "Fields that must be the person's own", "guards.limits": "How much it may do in one go or one day",
  "approvals.two": "Two people for large amounts", "approvals.notOwn": "Nobody says yes to their own", "approvals.standIn": "Who stands in", "approvals.expires": "How long a question stands", "approvals.nobody": "When nobody answers", "approvals.remind": "Reminders",
  "limits.amount": "The most it moves in one go", "limits.writes": "Changes in one run", "limits.sends": "Messages it sends in one run", "limits.samePerson": "Messages to one person in a week", "limits.recordDay": "Changes to one record in a day", "limits.personDay": "Messages one person may write in a day", "limits.talk": "Messages in one conversation",
  "work.quiet": "Quiet hours", handover: "Handing over to a person", watch: "Telling somebody when it cannot go on", "watch.alarm": "Telling somebody when it is not running" };
const plain = (s: string) => s.replace(/[_-]+/g, " ").replace(/^./, (c) => c.toUpperCase());
const START: Record<string, string> = { message: "A message", schedule: "At set times", webhook: "Another system", event: "Something happens", mail: "An email", file: "A file" };

/** A part by the name people know it by. */
export function nameOf(at: string, b: Blueprint | undefined, platform: (id: string) => string): string {
  if (NAMES[at]) return NAMES[at]; const w = at.split("."), last = w.at(-1)!;
  if (w[0] === "starts" && w.length === 2) { const on = b?.starts[Number(w[1])]?.on; return on ? START[on] ?? plain(on) : "Start"; }
  if (w[0] === "handover") return "Who it hands over to"; if (w[0] === "platforms") { const id = b?.platforms.find((p) => (p.alias ?? p.id) === w[1])?.id ?? w[1]!; return last === "rights" ? `Whose rights in ${platform(id)}` : last === "perDay" && w.length > 2 ? `Requests to ${platform(id)} in a day` : platform(id); }
  if (w[0] === "fronts" || w[0] === "reach") return platform(w[1]!) === w[1] ? plain(w[1]!) : platform(w[1]!);
  if (w[0] === "tests") return w.slice(1).join("."); if (w[0] === "rules" && w[1] === "books" && w.length > 3) return last;
  return plain(last);
}
/** The part one line belongs under: a tool for its steps, a flow for its own, a book for its rules. */
function above(at: string): string | null { const w = at.split("."); if (w[0] === "tools" && w.length > 2) return `tools.${w[1]}`; if (w[0] === "flows" && w.length > 2) return `flows.${w[1]}`; if (w[0] === "rules" && w[1] === "books") return `rules.books.${w[2]}`; if (w[0] === "platforms" && w.length === 3) return null; return null; }

/** In the order of the blueprint, with what belongs together under one line. */
export function groupsOf(carries: Carry[], b: Blueprint | undefined, platform: (id: string) => string): Group[] {
  const groups = new Map<string, Group>(GROUPS.map(([id, says]) => [id, { id, says, rows: [] }])), rows = new Map<string, Row>();
  for (const c of carries) {
    const first = c.at.split(".")[0]!, g = groups.get(OF[first] ?? first) ?? groups.get("told")!, row: Row = { at: c.at, name: nameOf(c.at, b, platform), carry: c, kids: [], rights: c.at.startsWith("platforms.") && c.at.endsWith(".rights") }, up = above(c.at); rows.set(c.at, row);
    if (up) { let over = rows.get(up); if (!over) { over = { at: up, name: plain(up.split(".").at(-1)!), carry: { at: up, says: "", how: c.how }, kids: [], rights: false }; rows.set(up, over); g.rows.push(over); } over.kids.push(row); } else g.rows.push(row);
  }
  return [...groups.values()].filter((x) => x.rows.length);
}
const WORST: How[] = ["own", "code", "back", "not"];
/** Every way used in a row and under it. */
export const waysIn = (r: Row): Set<How> => { const s = new Set<How>([r.carry.how]); for (const k of r.kids) for (const h of waysIn(k)) s.add(h); return s; };
/** Something in it has to be read before it is relied on: it is not there, or people get other rights. */
export const heavy = (c: Carry) => c.how === "not" || (c.at.endsWith(".rights") && !!c.so);
/** Under a line that is folded, what must be read is still shown. */
export const shownKids = (r: Row, open: boolean) => open ? r.kids : r.kids.filter((k) => heavy(k.carry));
export const count = (all: Carry[]): Record<How, number> => { const n = { own: 0, code: 0, back: 0, not: 0 }; for (const c of all) n[c.how]++; return n; };
export const sayCount = (n: Record<How, number>) => HOWS.filter((h) => n[h.id]).map((h) => `${n[h.id]} ${h.says.toLowerCase()}`).join(", ");
/** Two outputs side by side, part by part. */
export interface Pair { at: string; a?: Carry | undefined; b?: Carry | undefined; same: boolean; better: "a" | "b" | null }
export function pairs(a: Carry[], b: Carry[]): Pair[] {
  const by = new Map(b.map((c) => [c.at, c])), had = new Set(a.map((c) => c.at)), one = (x: Carry | undefined, y: Carry | undefined, at: string): Pair => { const i = x ? WORST.indexOf(x.how) : 9, j = y ? WORST.indexOf(y.how) : 9; return { at, a: x, b: y, same: x?.how === y?.how, better: (i === 3 || i === 9) !== (j === 3 || j === 9) ? (i < j ? "a" : "b") : null }; };
  return [...a.map((c) => one(c, by.get(c.at), c.at)), ...b.filter((c) => !had.has(c.at)).map((c) => one(undefined, c, c.at))];
}
