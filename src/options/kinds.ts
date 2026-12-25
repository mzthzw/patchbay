// What fits a setting, how a value is said to a person, and how something typed becomes one.
import type { Kind } from "./types.ts";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const and = (l: string[], w = "and") => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} ${w} ${l.at(-1)}`);
export const SPAN = "^\\d+ ?(minutes?|hours?|days?|working days?|weeks?|months?|years?)$";
const MINUTES: Record<string, number> = { minute: 1, hour: 60, day: 1440, "working day": 1440, week: 10080, month: 43200, year: 525600 };
/** "3 days" in minutes. A month counts as 30 days. */
export function minutes(span: string): number { const m = /^(\d+) ?(.+?)s?$/.exec(span.trim()); return m && MINUTES[m[2]!] ? Number(m[1]) * MINUTES[m[2]!]! : NaN; }

/** Why a value does not fit, in words for whoever gave it. Nothing: it fits. */
export function wrong(k: Kind, v: unknown): string | undefined {
  switch (k.is) {
    case "yes/no": return typeof v === "boolean" ? undefined : "say yes or no";
    case "choice": {
      const ids = k.of.map((c) => c.id), one = (x: unknown) => (typeof x === "string" && ids.includes(x) ? undefined : `choose ${k.many ? "from" : "one of"} ${and(ids, "or")}`);
      if (!k.many) return one(v);
      return Array.isArray(v) ? v.map(one).find(Boolean) ?? twice(v) : `give a list from ${and(ids)}`;
    }
    case "number": {
      if (typeof v !== "number" || !Number.isFinite(v)) return "give a number";
      const u = k.unit ? ` ${k.unit}` : "";
      if (k.least !== undefined && v < k.least) return `at least ${k.least}${u}`; if (k.most !== undefined && v > k.most) return `at most ${k.most}${u}`;
      const step = k.step ?? (Number.isInteger(k.least ?? 0) && (k.most ?? 0) < 1e6 ? 1 : 0); return step && Math.abs(v / step - Math.round(v / step)) > 1e-9 ? (step === 1 ? "give a whole number" : `in steps of ${step}`) : undefined;
    }
    case "text": if (typeof v !== "string" || !v.trim()) return "give some text"; if (!k.long && /[\r\n]/.test(v)) return "one line only"; return k.most && v.length > k.most ? `at most ${k.most} letters` : undefined;
    case "time": return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? undefined : 'give a time such as "09:30"';
    case "span": {
      if (typeof v !== "string" || !new RegExp(SPAN).test(v)) return 'give a length of time such as "3 days"';
      if (k.least && minutes(v) < minutes(k.least)) return `at least ${k.least}`; return k.most && minutes(v) > minutes(k.most) ? `at most ${k.most}` : undefined;
    }
    case "colour": return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? undefined : 'give a colour such as "#1a5fb4"';
    case "file": return typeof v === "string" && k.types.some((t) => v.toLowerCase().endsWith(t)) && !/^[/~]|\\|(^|\/)\.|:/.test(v) ? undefined : `give a file in the agent's own folder that ends in ${and(k.types, "or")}`;
    case "list": return Array.isArray(v) ? v.map((x) => wrong(k.of, x)).find(Boolean) ?? twice(v) : "give a list";
    case "map": return isObject(v) ? Object.values(v).map((x) => wrong(k.of, x)).find(Boolean) : "give names with a value each";
    case "rows": {
      const line = (x: unknown): string | undefined => { if (!isObject(x)) return `give ${and(Object.keys(k.fields))}`; const odd = Object.keys(x).find((f) => !k.fields[f]); if (odd) return `there is no "${odd}" here, only ${and(Object.keys(k.fields))}`;
        for (const [f, d] of Object.entries(k.fields)) { const w = d.may && blank(x[f]) ? undefined : x[f] === undefined ? "it is missing" : wrong(d.value, x[f]); if (w) return `${d.label}: ${w}`; } return undefined; };
      return k.single ? line(v) : Array.isArray(v) ? v.map(line).find(Boolean) : "give a list of lines";
    }
    case "pick": return k.many ? (Array.isArray(v) && v.every((x) => typeof x === "string" && x) ? twice(v) : `give a list of ${k.from}`) : typeof v === "string" && v.trim() ? undefined : `choose from ${k.from}`;
  }
}
const blank = (v: unknown) => v === undefined || v === null || v === "" || Array.isArray(v) && !v.length;
/** Without the fields that may be left empty and are. */
export function tidy(k: Kind, v: unknown): unknown {
  if (k.is !== "rows") return v;
  const line = (x: unknown) => (isObject(x) ? Object.fromEntries(Object.entries(x).filter(([f, y]) => !k.fields[f]?.may || !blank(y))) : x);
  return Array.isArray(v) ? v.map(line) : line(v);
}
const twice = (v: unknown[]) => { const s = v.map((x) => JSON.stringify(x)), at = s.findIndex((x, i) => s.indexOf(x) !== i); return at < 0 ? undefined : `${s[at]} stands there twice`; };

/** A value as a person reads it. */
export function said(k: Kind, v: unknown): string {
  if (v === null || v === undefined) return "not set";
  if (Array.isArray(v) && !v.length) return "none";
  switch (k.is) {
    case "yes/no": return v ? "yes" : "no";
    case "choice": { const l = (x: unknown) => k.of.find((c) => c.id === x)?.label ?? String(x); return Array.isArray(v) ? and(v.map((x, i) => (i ? lower(l(x)) : l(x)))) : l(v); }
    case "number": return `${typeof v === "number" ? v.toLocaleString("en-GB") : String(v)}${k.unit ? (k.unit === "%" ? "%" : ` ${k.unit}`) : ""}`;
    case "list": return Array.isArray(v) ? and(v.map((x) => said(k.of, x))) : String(v);
    case "map": return isObject(v) ? Object.entries(v).map(([a, b]) => `${a}: ${said(k.of, b)}`).join("; ") || "none" : String(v);
    case "rows": return (Array.isArray(v) ? v : [v]).map((x) => (isObject(x) ? Object.entries(k.fields).filter(([f, d]) => !d.may || x[f] !== undefined).map(([f, d]) => `${lower(d.label)} ${d.value.is === "list" && Array.isArray(x[f]) ? (x[f] as unknown[]).map((y) => said((d.value as { of: Kind }).of, y)).join(", ") : said(d.value, x[f])}`).join(", ") : String(x))).join("; ");
    default: return Array.isArray(v) ? and(v.map(String)) : String(v);
  }
}
const lower = (s: string) => (/^[A-Z][a-z ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

/** What somebody typed, as a value. It may still be wrong: `wrong` says so. */
export function typed(k: Kind, text: string): unknown {
  const s = text.trim();
  const json = () => { try { return JSON.parse(s) as unknown; } catch { return undefined; } };
  switch (k.is) {
    case "yes/no": return /^(y|yes|on|true)$/i.test(s) ? true : /^(n|no|off|false)$/i.test(s) ? false : s;
    case "number": { const n = Number(s.replace(/,(?=\d{3}\b)/g, "").replace(/\s*[a-z%][^\d]*$/i, "")); return s && Number.isFinite(n) ? n : s; }
    case "choice": { const id = (x: string) => k.of.find((c) => c.id === x.toLowerCase() || c.label.toLowerCase() === x.toLowerCase())?.id ?? x; if (!k.many) return id(s); const j = json(); return Array.isArray(j) ? j : split(s).map(id); }
    case "time": { const m = /^(\d{1,2})(?:[:.](\d\d))?\s*(am|pm)?$/i.exec(s); if (!m) return s; const h = (Number(m[1]) % (m[3] ? 12 : 24)) + (/pm/i.test(m[3] ?? "") ? 12 : 0); return `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`; }
    case "span": return s.toLowerCase().replace(/^(an?|one) /, "1 ").replace(/^(\d+)\s*(min|hr|h|d|w|m)s?$/, (_, n: string, u: string) => `${n} ${({ min: "minutes", m: "minutes", hr: "hours", h: "hours", d: "days", w: "weeks" } as Record<string, string>)[u]}`);
    case "list": { const j = json(); return Array.isArray(j) ? j : split(s).map((x) => typed(k.of, x)); }
    case "map": return json() ?? Object.fromEntries(split(s).map((x) => { const i = x.search(/[:=]/); return i < 0 ? [x, ""] : [x.slice(0, i).trim(), typed(k.of, x.slice(i + 1))]; }));
    case "rows": {
      const j = json(); if (typeof j === "object" && j !== null) return k.single || Array.isArray(j) ? j : [j]; if (!k.single && /^(none|nothing)$/i.test(s)) return [];
      const all = (k.single ? [s] : s.split(/\s*[;\n]\s*/).filter(Boolean)).map((x) => lineOf(k.fields, x)); return all.some((x) => !Object.keys(x).length) ? s : k.single ? all[0] : all;
    }
    case "pick": { if (!k.many) return s; const j = json(); return Array.isArray(j) ? j : split(s); }
    default: return s;
  }
}
const split = (s: string) => (/^(none|nothing)$/i.test(s) || !s ? [] : s.split(/\s*[,;]\s*/).filter(Boolean));

const plain = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), SIGN: Record<string, string> = { "£": "GBP", "€": "EUR", "¥": "JPY" };
/** The first thing in a text that a kind takes, and where it stands. Words of any sort are left to the field that is named. */
function hold(k: Kind, t: string): { v: unknown; at: number; end: number } | undefined {
  const m = (re: RegExp, v: (x: RegExpExecArray) => unknown) => { const x = re.exec(t); return x ? { v: v(x), at: x.index, end: x.index + x[0].length } : undefined; };
  if (k.is === "time") return m(/(?<![\d:.])\d{1,2}(?:[:.]\d\d(?:\s?[ap]m\b)?|\s?[ap]m\b)(?![\d:])/i, (x) => typed(k, x[0]));
  if (k.is === "number") { const x = m(/(?<![\d.,-])-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(k\b)?(?![\d.,]*\d)/i, (x) => Number(x[0].replace(/[,k]/gi, "")) * (x[1] ? 1000 : 1)); if (!x || !k.unit) return x; const u = new RegExp(`^\\s?${plain(k.unit.replace(/s$/, ""))}s?(?!\\p{L})`, "iu").exec(t.slice(x.end)); return { ...x, end: x.end + (u?.[0].length ?? 0) }; }
  if (k.is === "span") return m(/\b\d+ ?(?:minutes?|min|hours?|hrs?|days?|working days?|weeks?|months?|years?|[hdwm])\b/i, (x) => typed(k, x[0]));
  if (k.is === "pick" && k.from === "currencies") return m(/\b[A-Z]{3}\b|[£€¥]/, (x) => SIGN[x[0]] ?? x[0]);
  if (k.is === "pick" && k.from === "zones") return m(/\b(?:[A-Z]\w+(?:\/[\w+-]+)+|UTC)\b/, (x) => x[0]);
  if (k.is === "choice") {
    const all = k.of.flatMap((c) => { const x = new RegExp(`(?<![\\p{L}\\d])(?:${plain(c.label)}|${plain(c.id)})(?![\\p{L}\\d])`, "iu").exec(t); return x ? [{ v: c.id, at: x.index, end: x.index + x[0].length }] : []; }).sort((a, b) => a.at - b.at);
    return !all.length ? undefined : k.many ? { v: all.map((x) => x.v), at: all[0]!.at, end: Math.max(...all.map((x) => x.end)) } : all[0];
  }
  return undefined;
}
/** One line of several fields as somebody types it: "from 20:00, to 08:00", or only "20:00 to 08:00". */
function lineOf(fields: Extract<Kind, { is: "rows" }>["fields"], text: string): Record<string, unknown> {
  const out: Record<string, unknown> = {}, all = Object.entries(fields); let t = text;
  // Each field by its name, up to the next name.
  const names = all.flatMap(([f, d]) => { const m = new RegExp(`(?<![\\p{L}\\d])(?:${plain(d.label)}|${plain(f)})(?![\\p{L}\\d])\\s*[:=]?\\s*`, "iu").exec(text); return m ? [{ f, d, at: m.index, from: m.index + m[0].length }] : []; }).sort((a, b) => a.at - b.at);
  const over = (a: number, b: number) => { t = t.slice(0, a) + " ".repeat(b - a) + t.slice(b); };
  for (const [i, n] of names.entries()) {
    const piece = text.slice(n.from, names[i + 1]?.at).replace(/[\s,]+$/, ""), h = hold(n.d.value, piece), words = /^(text|list|pick|map|file|colour|yes\/no)$/.test(n.d.value.is) && !(n.d.value.is === "pick" && /^(currencies|zones)$/.test(n.d.value.from));
    if (h) { out[n.f] = h.v; over(n.from + h.at, n.from + h.end); } else if (words && piece) { out[n.f] = typed(n.d.value, piece); over(n.from, n.from + piece.length); } else continue;
    over(n.at, n.from);
  }
  // What has no name goes to the first field that takes such a thing.
  for (const [f, d] of all) if (out[f] === undefined) { const h = hold(d.value, t); if (h) { out[f] = h.v; over(h.at, h.end); } }
  // Something is left over that nobody took: it is not passed over in silence.
  const rest = t.replace(/[\s,]+/g, " ").replace(/(^| )[-–—.]+(?= |$)/g, " ").replace(/\b(and|to|until|from|at|on|in|the|between)\b/gi, "").trim(), free = all.filter(([f, d]) => out[f] === undefined && (d.value.is === "text" || d.value.is === "pick" || d.value.is === "list"));
  if (rest && free.length === 1) out[free[0]![0]] = typed(free[0]![1].value, rest); else if (rest) return {};
  return out;
}
const LIKE: Partial<Record<Kind["is"], string>> = { time: "20:00", span: "3 days", number: "500" };
/** A line as it can be typed: "over 500, currency GBP". */
const like = (fields: Extract<Kind, { is: "rows" }>["fields"]) => Object.values(fields).filter((d) => !d.may).map((d, i) => `${lower(d.label)} ${d.value.is === "time" ? ["20:00", "08:00"][i] ?? "20:00" : d.value.is === "number" ? (d.value.unit ? `60 ${d.value.unit}` : String(Math.min(500, d.value.most ?? 500))) : d.value.is === "choice" ? lower(d.value.of[0]!.label) : d.value.is === "text" ? d.value.like ?? "…" : d.value.is === "list" ? (d.value.of.is === "text" && d.value.of.like) || "salary" : d.value.is === "pick" ? ({ currencies: "GBP", zones: "Europe/London", groups: "Finance", people: "Finance" } as Record<string, string>)[d.value.from] ?? "…" : LIKE[d.value.is] ?? "…"}`).join(", ");

/** What may be given, in a few words. */
export function takes(k: Kind): string {
  switch (k.is) {
    case "yes/no": return "yes or no"; case "choice": return `${k.many ? "several of" : "one of"} ${k.of.map((c) => c.id).join(", ")}`;
    case "number": return `${k.least !== undefined && k.most !== undefined ? `${k.least} to ${k.most}` : "a number"}${k.unit ? ` ${k.unit}` : ""}`;
    case "time": return 'a time such as "09:30"'; case "span": return `a length of time such as "${k.least ?? "3 days"}"`; case "colour": return 'a colour such as "#1a5fb4"'; case "file": return `a file (${k.types.join(", ")})`;
    case "list": return `a list${k.of.is === "text" && k.of.like ? `, e.g. "${k.of.like}"` : ""}`; case "map": return `names with a value each, as JSON: {"${k.key}": …}`;
    case "rows": { const more = Object.values(k.fields).filter((d) => d.may).map((d) => `"${lower(d.label)}"`); return `${k.single ? "a line" : "lines"} such as "${like(k.fields)}"${k.single ? "" : ", with a semicolon between two"}${more.length ? `. ${and(more).replace(/^"(.)/, (_, c: string) => `"${c}`)} may be left out` : ""}`; }
    case "pick": return `${k.many ? "some of the" : "one of the"} ${k.from}`; default: return `words${k.like ? `, e.g. "${k.like.split("\n")[0]}"` : ""}`;
  }
}
