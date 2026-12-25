// Shared by every tool of the incident desk. Nothing here calls out: it reads what the steps brought and works things out.

export type Span = { from: string; to?: string };
export type Contract = {
  number: string; level: string; big: boolean; first: number; every: number; restore: number;
  cover: string; uptime: number; bands: { below: number; percent: number }[]; cap: number; claim: number;
  regulated: boolean; regulator: string; currency: string; owner: string;
};
// `key` begins the title of the incident in PagerDuty. `id` is there once PagerDuty shows it.
export type Page = { key: string; since: string; at: string; level: number; id?: string; acked?: string; who?: string; lead?: boolean };
export type Desk = {
  ticket: number; person: number; who: string; language: string; account: string; customer: string; service: string;
  contract: Contract | null; reported: string; first_due: string; restore_due: string; replied?: string;
  next_update: string; updates: number; stage: "working" | "restored" | "closed"; outages: Span[];
  page?: Page; raised?: number;
  notice?: { key: string; stage: string; at: string };
  reports?: Record<string, { due: string; sent?: string }>;
  confirmed?: string; credit?: { month: string; memo: string; told?: string }; told?: Record<string, string>;
  // When the customer was told that it is back. The ticket opened after the first one was closed for good.
  back_told?: string; later?: number;
  // Since when no mail reaches them. What was written stands on the ticket, until somebody has phoned.
  unheard?: string;
};

const MIN = 60000;
export const at = (iso: string) => new Date(iso).getTime();
export const iso = (ms: number) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
export const plus = (from: string, minutes: number) => iso(at(from) + minutes * MIN);
export const minutes = (from: string, to: string) => Math.round((at(to) - at(from)) / MIN);
/** An address Zendesk has given up on. What is written there stands on the ticket, and nobody is told by it. */
export const deadMail = (s: any): boolean => { const mail = list(s.mail?.identities).filter((x) => x.type === "email"); return mail.length > 0 && mail.every((x) => x.deliverable_state === "undeliverable"); };
export const nowOf = (g: any): string => iso(at(g.now));
export const list = (x: any): any[] => (Array.isArray(x) ? x : x === undefined || x === null ? [] : [x]);

// Jira gives properties back as a map. An entry of its own shape is read as well.
export function deskOf(issue: any): Desk | null {
  const p = issue?.properties;
  if (!p) return null;
  if (Array.isArray(p)) return p.find((x) => x.key === "desk")?.value ?? null;
  return p.desk ?? (p.key === "desk" ? p.value : null);
}
// PagerDuty is called out with an event, which goes to the rota of the service it names. The incident comes a moment later and is known by its title.
export function raise(d: Desk, incident: string, component: string, now: string, who: string, what: string, monitoring: string) {
  const n = (d.raised ?? 0) + 1, key = `${incident}/${component}/${n}`;
  return {
    raised: n, page: { key, since: now, at: now, level: 1, who } as Page,
    event: {
      summary: `${key}: ${d.customer} (${d.contract?.level ?? "contract not read"}), ${d.service} down`, severity: "critical", source: d.service, component, group: "customer-incidents", timestamp: now,
      custom_details: { customer_report: what, monitoring, reported: d.reported, restore_due: d.restore_due, record: incident, zendesk_ticket: d.ticket },
    },
  };
}
export const sinceOf = (p?: Page) => (p ? plus(p.since ?? p.at, -5) : "");
export const pageIn = (incidents: any, p?: Page) => (p ? list(incidents).find((x) => (p.id ? x.id === p.id : String(x.title ?? "").startsWith(`${p.key}:`))) : undefined);
export const labelsOf = (issue: any): string[] => list(issue?.fields?.labels);

// One line of the timeline: when it happened in UTC, where that is known from, what happened.
export const line = (when: string, source: string, what: string) => `${iso(at(when))} | ${source} | ${what.replace(/\s+/g, " ").trim()}`;
export const doc = (text: string) => ({
  type: "doc", version: 1,
  content: text.split("\n").filter((t) => t.trim() !== "").map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })),
});
export function plain(body: any): string {
  if (typeof body === "string") return body;
  if (!body) return "";
  if (body.type === "text") return body.text ?? "";
  return list(body.content).map(plain).join(body.type === "doc" ? "\n" : "");
}

// The hours a contract covers: "all day, every day" or "Mon-Fri 08:00-18:00 Europe/Berlin".
type Cover = null | { days: number[]; from: number; to: number; zone: string };
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
export function coverOf(text: string): Cover {
  const m = /^\s*(\w{3})\w*\s*-\s*(\w{3})\w*\s+(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s+(\S+)/i.exec(text ?? "");
  if (!m) return null;
  const a = DAYS.indexOf(m[1].toLowerCase()), b = DAYS.indexOf(m[2].toLowerCase()), days: number[] = [];
  for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b || days.length > 6) break; }
  return { days, from: +m[3] * 60 + +m[4], to: +m[5] * 60 + +m[6], zone: m[7] };
}
function offset(ms: number, zone: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
    .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / MIN;
}
// The covered stretches between two moments.
export function windows(from: string, to: string, text: string): [number, number][] {
  const c = coverOf(text), a = at(from), b = at(to);
  if (!c) return a < b ? [[a, b]] : [];
  const out: [number, number][] = [];
  for (let day = Math.floor(a / 86400000) * 86400000 - 86400000; day <= b + 86400000; day += 86400000) {
    if (!c.days.includes(new Date(day).getUTCDay())) continue;
    const s = day + c.from * MIN - offset(day + c.from * MIN, c.zone) * MIN, e = day + c.to * MIN - offset(day + c.to * MIN, c.zone) * MIN;
    const x = Math.max(a, s), y = Math.min(b, e);
    if (x < y) out.push([x, y]);
  }
  return out;
}
export function dueAfter(from: string, mins: number, cover: string): string {
  if (!coverOf(cover)) return plus(from, mins);
  let left = mins * MIN;
  for (const [s, e] of windows(from, plus(from, 60 * 24 * 60), cover)) {
    if (e - s >= left) return iso(s + left);
    left -= e - s;
  }
  return plus(from, mins);
}

// A contract is read from the special terms of the service contract: one labelled line for each term.
export const NEEDED = ["Service level", "First reply", "Updates", "Restore", "Cover", "Uptime", "Credits", "Credit cap", "Claim window", "Regulated", "Currency"];
const span = (t: string) => { const m = /(\d+)\s*(minute|hour|day)/i.exec(t ?? ""); return m ? +m[1] * ({ minute: 1, hour: 60, day: 1440 } as any)[m[2].toLowerCase()] : NaN; };
export function contractOf(row: any): { contract: Contract | null; missing: string[] } {
  if (!row) return { contract: null, missing: [] };
  const terms: Record<string, string> = {};
  for (const l of String(row.SpecialTerms ?? "").split(/\r?\n/)) { const i = l.indexOf(":"); if (i > 0) terms[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); }
  const t = (n: string) => terms[n.toLowerCase()] ?? "";
  const bands = [...t("Credits").matchAll(/below\s+([\d.]+)\s*%\s+([\d.]+)\s*%/gi)].map((m) => ({ below: +m[1], percent: +m[2] })).sort((a, b) => a.below - b.below);
  const c: Contract = {
    number: String(row.ContractNumber ?? row.Id), level: t("Service level"), big: /platinum|gold/i.test(t("Service level")),
    first: span(t("First reply")), every: span(t("Updates")), restore: span(t("Restore")), cover: t("Cover"),
    uptime: parseFloat(t("Uptime")), bands, cap: parseFloat(t("Credit cap")), claim: parseInt(t("Claim window"), 10),
    regulated: /^yes/i.test(t("Regulated")), regulator: t("Regulated").replace(/^(yes|no)[,\s]*/i, ""), currency: t("Currency"), owner: String(row.OwnerId ?? ""),
  };
  const missing = NEEDED.filter((n) => t(n) === "");
  if (!missing.length) for (const [n, v] of [["First reply", c.first], ["Updates", c.every], ["Restore", c.restore], ["Uptime", c.uptime], ["Credit cap", c.cap], ["Claim window", c.claim]] as const) if (!Number.isFinite(v)) missing.push(n);
  if (t("Credits") && !bands.length) missing.push("Credits");
  return { contract: missing.length ? null : c, missing };
}

const NAMES: Record<string, string> = { de: "German", fr: "French", es: "Spanish", it: "Italian", nl: "Dutch", pl: "Polish", en: "English", pt: "Portuguese", sv: "Swedish", da: "Danish" };
export const languageOf = (locale: string) => NAMES[String(locale ?? "en").slice(0, 2).toLowerCase()] ?? String(locale);
const SMALL: Record<string, string> = {
  English: "the and is are we our with not have been will you your this next of to for at", German: "der die das und ist sind wir nicht mit ihr ihre ihnen von für haben ein eine zu um seit nächste",
  French: "le la les et est sont nous notre pas avec vous votre une des pour depuis prochaine à", Spanish: "el la los y es son nuestro no con su una para desde que próxima estamos",
  Italian: "il la gli e è sono nostro non con vostro una per dalle che prossimo stiamo", Dutch: "de het en is zijn wij niet met uw een voor van sinds volgende we", Polish: "i jest są nie z nasz państwa dla od w na się oraz następna",
};
// Which language a text reads as, by its small words. Empty when it cannot tell.
export function reads(text: string): string {
  const words = new Set(text.toLowerCase().split(/[^\p{L}]+/u));
  const s = Object.entries(SMALL).map(([n, w]) => [n, w.split(" ").filter((x) => words.has(x)).length] as const).sort((a, b) => b[1] - a[1]);
  return s[0][1] >= 3 && s[0][1] >= s[1][1] + 2 ? s[0][0] : "";
}
export const figures = (t: string) => [...new Set((t.match(/\d+/g) ?? []).map((n) => String(+n)))];

export const MONEY = /\b(credit|refund|compensat|reimburs|liab|penalt|damages|goodwill|discount)|gutschrift|erstattung|entschädig|haftung|rabatt|remboursement|avoir|indemni|crédito|reembolso|indemniz|rimborso|risarc|vergoeding|creditnota|odszkodowan|zwrot/i;
export const CAUSE = /\b(because|caused by|root cause|due to|as a result of|expect(ed)? (to|it|the)|by \d{1,2}[:.]\d{2}|within (the )?(next )?\d+|in (the )?next \d+|will be (fixed|back|restored)|eta|estimate)\b/i;
export const INSIDE = /datadoghq|pagerduty\.com|atlassian\.net|@calderfold|\bINC-\d+/i;

export const groupsOf = (person: any): string[] => list(person?.groups).map((x) => (typeof x === "string" ? x : x.id ?? x.name));
export const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
