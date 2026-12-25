// How things are said on a path: short, in the reader's own terms, and the same everywhere it is shown.
import type { Start } from "../blueprint/types.ts";
import { straight } from "../flows/parts.ts";
import type { Flow } from "../flows/types.ts";
import type { Who } from "../rules/types.ts";
import { parse, type Node } from "../rules/language.ts";
import type { Known } from "./types.ts";

export const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const lower = (s: string) => /^[A-Z][a-z\d]*(\s|$|,)/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
/** "purchaseOrderId", "find_order" and "due-date" as words. */
export const plain = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
export const human = (s: string) => upper(plain(s));
export const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : more}`;
export const listed = (all: string[], and = "and") => all.length < 2 ? all[0] ?? "" : `${all.slice(0, -1).join(", ")} ${and} ${all.at(-1)}`;
export const some = (all: string[], most = 2) => all.length <= most ? listed(all) : `${all.slice(0, most).join(", ")} and ${all.length - most} more`;

const DANGLES = /\s(?:a|an|the|of|to|for|and|or|in|on|at|by|with|from|its|their|that|is|are|as|any|what|has|have|been|be|who|when|if|only|own|not|never|\S+[’']s)$/i;
/** The first sentence of a rule, whole where it is short. Else cut between words, and seen to be cut: what is left out may be what it turns on. */
export function shortly(s: string, most = 48): string {
  const clean = s.replace(/\s+/g, " ").trim(), first = /^(.{8,}?)[.;!?](?=\s|$)/.exec(clean)?.[1] ?? clean; if (first.length <= most) return first;
  let out = first.slice(0, first.slice(0, most).lastIndexOf(" ") > most * .5 ? first.slice(0, most).lastIndexOf(" ") : most - 1); for (let was = ""; was !== out;) { was = out; out = out.replace(DANGLES, "").replace(/[\s,:(–—-]+$/, ""); } return `${out}…`;
}
/** The first thing said, no longer than `most`, cut between words. */
export function brief(s: string, most = 46): string {
  const clean = s.replace(/\s+/g, " ").trim();
  // The first clause, unless that leaves next to nothing.
  const clause = /^(.{12,}?)(?:[.;:!?](?=\s|$)|,\s|\s[-–—(]\s?|\s(?:so that|which|because|and then|then|before|after which|unless)\s)/.exec(clean)?.[1] ?? clean.replace(/[.;:]$/, "");
  if (clause.length <= most) return clause;
  const cut = clause.slice(0, most + 1), at = cut.lastIndexOf(" "); let out = cut.slice(0, at > most * .5 ? at : most);
  while (DANGLES.test(out)) out = out.slice(0, out.lastIndexOf(" "));
  return out;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"], MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** "Weekdays at 08:30", "Every 15 minutes", "On the 1st at 06:00". */
export function times(cron: string): string {
  const [m = "", h = "", d = "*", mo = "*", w = "*"] = cron.trim().split(/\s+/), one = (x: string) => /^\d+$/.test(x), every = (x: string) => /^\*\/(\d+)$/.exec(x)?.[1];
  const day = w === "*" ? undefined : w === "1-5" ? "weekdays" : w === "0,6" || w === "6,0" ? "weekends" : /^[\d,]+$/.test(w) ? listed(w.split(",").map((x) => `${DAYS[Number(x)] ?? x}s`)) : /^(\d)-(\d)$/.test(w) ? `${DAYS[Number(w[0])]} to ${DAYS[Number(w[2])]}` : /^[A-Za-z,-]+$/.test(w) ? w : undefined;
  const month = mo === "*" ? "" : /^[\d,]+$/.test(mo) ? ` in ${listed(mo.split(",").map((x) => MONTHS[Number(x) - 1] ?? x))}` : every(mo) ? ` every ${every(mo)} months` : "";
  const date = d === "*" ? undefined : /^[\d,]+$/.test(d) ? `the ${listed(d.split(",").map((x) => nth(Number(x))))}` : d === "L" ? "the last day of the month" : `days ${d}`;
  const at = one(h) && one(m) ? ` at ${h.padStart(2, "0")}:${m.padStart(2, "0")}` : /^[\d,]+$/.test(h) && one(m) ? ` at ${listed(h.split(",").map((x) => `${x.padStart(2, "0")}:${m.padStart(2, "0")}`))}` : "";
  const between = /^(\d+)-(\d+)$/.exec(h), hours = between ? `, ${between[1]!.padStart(2, "0")}:00 to ${between[2]!.padStart(2, "0")}:59` : "";
  if (!at) { const often = m === "*" ? "Every minute" : every(m) ? `Every ${every(m)} minutes` : one(m) && every(h) ? `Every ${every(h)} hours` : one(m) ? "Every hour" : `At minutes ${m}`; return `${often}${hours}${date ? ` on ${date}` : day ? ` on ${day}` : ""}${month}`; }
  return date ? `On ${date}${month}${at}` : `${upper(day ?? "every day")}${month}${at}`;
}
/** One of the person's own may have no name but its address: then that in words. */
export const nameOf = (id: string, k: Known) => { const n = k.platforms?.[id]; return n && n !== id ? n : human(id); };
export const frontName = (id: string, k: Known) => k.fronts?.[id] ?? ({ "google-chat": "Google Chat", teams: "Teams", sms: "SMS", web: "a web page", widget: "a chat on a site", api: "an API", mcp: "MCP", a2a: "other agents", cli: "the terminal", voice: "a phone call", email: "email", whatsapp: "WhatsApp" } as Record<string, string>)[id] ?? upper(id);

// ---- names that machines use, said as people would

const BY_ITSELF: Record<string, string> = { failed: "fails", succeeded: "succeeds", expired: "expires", arrived: "arrives", started: "starts", ended: "ends", finished: "ends", joined: "joins", left: "leaves", answered: "is answered" };
const BARE: Record<string, string> = { create: "created", update: "updated", delete: "deleted", remove: "removed", add: "added", cancel: "cancelled", close: "closed", complete: "completed", approve: "approved", decline: "declined", reject: "rejected", void: "voided", sign: "signed", send: "sent", pay: "paid", refund: "refunded", publish: "published", fulfill: "fulfilled" };
const DONE = /(?:[a-z]{2}ed|sent|paid|done|made|lost|won|set|put|read|held|late|overdue|due|ready|open|given|taken|written|chosen)$/;
const MASS = new Set(["mail", "email", "stock", "inventory", "feedback", "work", "money", "data"]);
const one = (s: string) => /(?:ss|us|is)$/.test(s) ? s : /ies$/.test(s) ? `${s.slice(0, -3)}y` : /(?:ch|sh|x|ss)es$/.test(s) ? s.slice(0, -2) : /[^s]s$/.test(s) ? s.slice(0, -1) : s;
const a = (s: string) => MASS.has(s.split(" ").at(-1)!) ? s : `${/^(?:[aeio]|u(?!ni|se))/.test(s) ? "an" : "a"} ${s}`;
/** What happened, where its name can be read as that: "orders/fulfilled" is "an order is fulfilled". */
function happened(id: string): string | undefined {
  const w = plain(id.replace(/[/:]+/g, " ")).split(" ").filter(Boolean), last = w.at(-1) ?? "", what = w.slice(0, -1); if (w[0] === "new" && w.length > 1) return `${a(w.join(" "))} arrives`; if (!what.length) return undefined;
  const does = BY_ITSELF[last] ?? (BARE[last] ? `is ${BARE[last]}` : DONE.test(last) ? `is ${last}` : undefined); return does && `${a([...what.slice(0, -1), one(what.at(-1)!)].join(" "))} ${does}`;
}
/** "orders/fulfilled" is "An order is fulfilled", "newChatMessage" is "A new chat message arrives". What cannot be read so is given as words. */
export const eventSays = (id: string): string => upper(happened(id) ?? plain(id.replace(/[/:]+/g, " ")));
/** The same with the platform it comes from, by its own sentence where there is one: "An order is fulfilled in Shopify". */
export const eventIn = (platform: string, event: string, k: Known): string => `${k.events?.[platform]?.[event] ?? eventSays(event)} in ${nameOf(platform, k)}`;
/** What a wait for it is called. `from`: it begins with the platform it comes from. */
export function waitsFor(event: string, k: Known, from = false): string { const at = from ? event.indexOf(".") : -1, home = event.slice(0, Math.max(0, at)), name = event.slice(at + 1), own = k.events?.[home]?.[name], it = own ? lower(own) : happened(name), where = home ? ` in ${nameOf(home, k)}` : ""; return it ? `Waits until ${it}${where}` : `Waits for ${plain(name)}${where}`; }

const KNOWN: Record<string, string> = { hr: "HR", it: "IT", pr: "PR", qa: "QA", ceo: "CEO", cfo: "CFO", coo: "COO", vip: "VIP" };
const WORK = /^(?:sales|ops|operations|logistics|accounts|payments|claims|returns|facilities|admissions|communications|comms|orders|bookings|events|contracts|premises|payables|receivables|treasury|benefits|legal|order)$/;
const THEM = /(?:[a-z]{2}(?:er|or|ers|ors|ant|ants|ist|ists|ian|ians)|nurses?|leads?|heads?|clerks?|partners?|officers?|desk|team|board|committee|staff|people|office|crew|group|squad|chair|teams|directors?|reps?|agents?|students?|parents?)$/;
/** "shop" is "the shop team", "finance-director" is "the finance director". An address stands as it is, or for the one it belongs to. */
export function groupSays(id: string, nameOf?: (mail: string) => string | undefined): string {
  if (id.includes("@")) return nameOf?.(id) ?? id; const w = plain(id).split(" ").map((x) => KNOWN[x] ?? x), last = w.at(-1) ?? ""; if (!last) return "nobody yet";
  return `${w[0] === "the" ? "" : "the "}${w.join(" ")}${!WORK.test(last) && THEM.test(last) ? "" : " team"}`;
}

export function startWords(s: Start, k: Known): { title: string; says?: string } {
  switch (s.on) {
    case "message": return { title: "Someone writes" };
    case "schedule": return { title: times(s.cron), says: s.do };
    case "event": return { title: eventIn(s.platform, s.event, k), says: s.do };
    case "webhook": return { title: `A call to /${s.path.replace(/^\//, "")}`, says: s.do };
    case "email": return { title: `Mail to ${s.address}`, says: s.do };
    case "file": return { title: `A file in ${s.where}`, says: s.do };
    case "nothing": return { title: times(s.cron), says: s.do };
    case "condition": return { title: `Every ${s.every.replace(/^1 /, "")}`, says: s.do };
    case "agent": return { title: s.from?.length ? `${some(s.from.map(human))} passes work on` : "Another agent passes work on" };
  }
}

/** How a flow is started. The model of the agent always can, by the flow's id, as if it were a tool; its own starts do it with no model, or let the model read first what came. `all`: the flows of the agent, since one may start another. */
export function begunWords(f: Flow, k: Known, all: Flow[] = []): string {
  const after = all.filter((o) => o !== f && JSON.stringify(o.steps ?? []).includes(`"run":${JSON.stringify(f.id)}`)).map((o) => lower(o.title ?? human(o.id)));
  const own = (Array.isArray(f.starts) ? f.starts : []).filter((s) => s && s.on !== "message" && s.on !== "agent"), says = (all: typeof own) => listed(all.map((s) => { const w = startWords(s, k).title; return /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day/.test(w) ? w : lower(w); }), "or");
  const alone = own.filter((s) => straight(f, s)), read = own.filter((s) => !straight(f, s));
  return [`The model starts it, by its name ${f.id}, when what it is asked calls for it`, ...(alone.length ? [`It starts by itself: ${says(alone)}`] : []), ...(read.length ? [`${upper(says(read))}: the model reads what came, and starts it`] : []), ...(after.length ? [`The flow${after.length > 1 ? "s" : ""} "${after.join('" and "')}" start${after.length > 1 ? "" : "s"} it as well`] : [])].join(". ");
}

/** Who a person is, by name or role. */
export function whoWords(w: Who | undefined, tables?: (id: string) => string[] | undefined): string {
  if (!w || w === "person") return "the person asking";
  if (Array.isArray(w)) return listed(w.map((x) => whoWords(x, tables)), "then");
  if (typeof w === "object" && "group" in w) return groupSays(w.group);
  if (typeof w === "object" && "table" in w) { const names = tables?.(w.table); return names?.length ? listed(names, "or") : `whoever ${plain(w.table)} names`; }
  if (typeof w !== "object" || typeof w.field !== "string") return "somebody it does not name";
  const field = w.field.replace(/\[.*?\]/g, "").split(".").filter((x) => !/^(\d+|id|email|email address|mail|name|result|data|value|userPrincipalName|\*)$/i.test(x)).at(-1);
  const near = /manager|owner|approver|buyer|lead|head|controller|director|supervisor|assignee|partner|clerk|nurse|teacher/i.exec(`${field ?? ""} ${w.call}`)?.[0];
  return near ? `the ${near.toLowerCase()}` : field ? `the ${plain(field)}` : "whoever the record names";
}
export const span = (s: string) => s.replace(/\b1 (minute|hour|day|week|month)\b/, "a $1").replace("a hour", "an hour");

const amount = (n: number) => Math.abs(n) >= 1000 ? n.toLocaleString("en-GB") : String(n);
/** Names that say where a value stands and nothing about what it is. */
const NOISE = new Set(["input", "steps", "result", "results", "event", "item", "data", "value", "values", "fields", "body", "setting", "facts"]);
function named(parts: string[]): string {
  const kept = parts.filter((p) => !NOISE.has(p) && !/^\d+$/.test(p));
  if (kept[0] === "person") return kept.length > 1 ? `the person's ${plain(kept.slice(1).join(" "))}` : "the person";
  // The step it came from goes without saying.
  if (parts[0] === "steps" && kept.length > 1) return kept.at(-1) === "yes" ? "the answer" : plain(kept.slice(1).join(" "));
  return kept.length ? plain(kept.join(" ")) : plain(parts.at(-1) ?? "");
}
const dotted = (n: Node): string[] | undefined => n.k === "name" ? [n.name] : n.k === "word" ? [n.word] : n.k === "get" ? (() => { const of = dotted(n.of); return of && [...of, n.name]; })() : n.k === "index" ? dotted(n.of) : n.k === "filter" ? dotted(n.of) : undefined;
const OP: Record<string, string> = { ">": "over", ">=": "at least", "<": "under", "<=": "up to", "==": "is", "!=": "is not", in: "is one of", "not in": "is none of", contains: "contains", "starts with": "starts with", "ends with": "ends with", like: "is like" };
const WHEN: Record<string, string> = { ">": "after", ">=": "on or after", "<": "before", "<=": "by" };
const aDay = (n: Node): boolean => n.k === "date" || (n.k === "name" && (n.name === "today" || n.name === "now")) || (n.k === "sum" && (n.b.k === "span" || aDay(n.a)));
const FLIP: Record<string, string> = { ">": "<", "<": ">", ">=": "<=", "<=": ">=" };
function say(n: Node, about?: string): string {
  const d = dotted(n); if (d) return n.k === "filter" ? `${named(d)} where ${say(n.test)}` : named(d);
  switch (n.k) {
    case "lit": return n.v === null ? "nothing" : n.v === true ? "yes" : n.v === false ? "no" : typeof n.v === "number" ? n.percent ? `${Number(`${n.v}e2`)}%` : amount(n.v) : n.v;
    case "date": { const at = new Date(`${n.v}T00:00:00Z`); return Number.isNaN(+at) ? n.v : at.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }); }
    case "money": return `${amount(n.amount)} ${n.currency}`;
    case "span": return `${n.n} ${n.unit}${n.n === 1 ? "" : "s"}`;
    case "list": return listed(n.items.map((x) => say(x)), "or");
    case "neg": return `minus ${say(n.of)}`;
    case "not": { const of = dotted(n.of); return of ? of.at(-1) === "yes" ? "the answer is no" : `not ${named(of)}` : `not ${say(n.of)}`; }
    case "empty": return n.no ? `any ${say(n.of)}` : `no ${say(n.of)}`;
    case "works": return `${say(n.of)} is ${n.no ? "not " : ""}a working day`;
    case "clock": return `${say(n.of)} at ${n.time}`;
    case "and": case "or": { const a = subject(n.a), b = subject(n.b), same = a !== undefined && a === b; return `${say(n.a, about)} ${n.k} ${say(n.b, same ? a : about)}`; }
    case "cmp": {
      // "count(x) == 0" is nothing found, "yes == false" is a no, "5000 < amount" is the same said the other way round.
      if (n.a.k === "lit" && n.b.k !== "lit" && FLIP[n.op]) return say({ ...n, a: n.b, b: n.a, op: FLIP[n.op] as typeof n.op }, about);
      const zero = n.b.k === "lit" && n.b.v === 0, name = n.a.k === "call" && n.a.fn === "count" && n.a.args.length === 1 ? say(n.a.args[0]!) : n.a.k === "get" && n.a.name === "length" ? say(n.a.of) : undefined;
      if (name && zero) return n.op === "==" || n.op === "<=" ? `no ${name}` : n.op === ">" || n.op === "!=" ? `any ${name}` : `${name} ${OP[n.op]} 0`;
      if (n.b.k === "lit" && typeof n.b.v === "boolean") { const yes = (n.op === "==") === n.b.v, d = dotted(n.a); if (d?.at(-1) === "yes") return yes ? "the answer is yes" : "the answer is no"; return yes ? say(n.a) : `not ${say(n.a)}`; }
      if (n.b.k === "lit" && n.b.v === null) return n.op === "==" ? `no ${say(n.a)}` : `any ${say(n.a)}`;
      const a = name ? `number of ${name}` : say(n.a);
      if (n.b.k === "sum" && n.b.op === "-" && n.b.b.k === "span" && /^(today|now)$/.test(say(n.b.a)) && WHEN[n.op]) return `${a === about ? "" : `${a} `}${{ "<": "more than", "<=": "at least", ">": "less than", ">=": "at most" }[n.op as "<"]} ${say(n.b)}`;
      const op = (aDay(n.b) && WHEN[n.op]) || OP[n.op]; return a === about ? `${op} ${say(n.b)}` : `${a} ${op} ${say(n.b)}`;
    }
    case "sum": {
      if ((n.op === "+" || n.op === "-") && n.b.k === "span") { const base = say(n.a); return base === "today" || base === "now" ? n.op === "-" ? `${say(n.b)} ago` : `${say(n.b)} from now` : `${say(n.b)} ${n.op === "-" ? "before" : "after"} ${base}`; }
      return `${say(n.a)} ${{ "+": "plus", "-": "less", "*": "times", "/": "over" }[n.op]} ${say(n.b)}`;
    }
    case "call": {
      const a = n.args.map((x) => say(x)); switch (n.fn) {
        case "count": return a.length > 1 ? `number of ${a[0]} with ${a[1]}` : `number of ${a[0]}`; case "sum": return a.length > 1 ? `total ${a[1]} of ${a[0]}` : `total ${a[0]}`; case "any": return `any of ${a[0]} has ${a[1]}`; case "every": return `all of ${a[0]} have ${a[1]}`;
        case "days": return `days from ${a[0]} to ${a[1]}`; case "working_days": return `working days from ${a[0]} to ${a[1]}`; case "or": case "round": case "lower": case "upper": case "date": case "amount": case "abs": case "money": return a[0] ?? n.fn;
        case "done": return `${plain(String(a[0]).split(".").slice(-2).join(" "))} has been done`; case "earlier": return `the earlier ${plain(String(a[0]).split(".").slice(-2).join(" "))}`; case "look": return `the table ${plain(a[0] ?? "")}`;
        default: return `${plain(n.fn)} of ${listed(a)}`;
      }
    }
    default: return "";
  }
}
const subject = (n: Node): string | undefined => n.k === "cmp" ? say(n.a) : n.k === "and" || n.k === "or" ? (() => { const a = subject(n.a), b = subject(n.b); return a === b ? a : undefined; })() : undefined;

const made = new Map<string, string>();
/** A condition as it would be said: "amount > 5000 and supplier.new" is "amount over 5,000 and supplier new". What cannot be read is shown as written. */
export function condition(source: string): string {
  const s = source.trim().replace(/^=\s*/, ""); let out = made.get(s); if (out !== undefined) return out;
  try { const n = parse(s); out = say(n).replace(/\s+/g, " ").trim() || s; if (n.k === "get" || n.k === "and" || n.k === "or") out = out.replace(/\bthe answer(?= and | or |$)/g, "the answer is yes"); } catch { out = s.replace(/\b(?:input|steps|event|item|result)\./g, "").replace(/==/g, "is").replace(/!=/g, "is not").replace(/"/g, ""); }
  if (made.size > 5000) made.clear(); made.set(s, out); return out;
}
/** Text with values in braces, as a person reads it: "Pay {input.amount}?" is "Pay (amount)?". */
export const filled = (s: string) => s.replace(/\{([^{}]+)\}/g, (_, x: string) => `(${condition(x)})`);
