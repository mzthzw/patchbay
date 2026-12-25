import { FIRST } from "./names.ts";
import { deskOf, list, nowOf } from "./lib.ts";

// Our customers are hospitals and clinics, and what they report has patients in it. Their names, dates of birth and
// record numbers stay in the ticket they came in. Everything the desk writes, or tells anybody, passes through here first.
// `known` are the names and numbers the ticket gives away. What was taken out is counted, so that it can be said.
export type Taken = { names: number; births: number; numbers: number };
type Known = { names: string[]; births: string[]; numbers: string[]; ours: Set<string>; products: Set<string>; now: string };
type Span = { a: number; b: number; kind: keyof Taken };

const WORD = "\\p{Lu}[\\p{L}'’]*\\p{L}(?:-\\p{Lu}[\\p{L}'’]*\\p{L})*", SMALL = "(?:von|van|vom|zu|zur|de|der|den|di|da|del|della|la|le|el|al|bin|ibn|ten|ter)";
const NAME = `${WORD}(?:\\s+(?:${SMALL}\\s+)*(?:\\p{Lu}\\.\\s+)?${WORD}){0,3}`;
// Words with a capital that stand beside "patient" or a name and are not one.
const NOT = new Set(`about access account admin administration after all also an and api app appointment appointments archive are as at because before both but by calendar can care chart charts dashboard dashboards data database details discharge do entry error errors every everyone everything export file files filter folder for form from group had has have hello her hers his history how hub id import in index interface is it its list lists login manager menu messages module monitor my name names new no not number numbers of on once one or order our overview page pages please portal profile record records reference register report reporting reports room safety scan screen search server service services several she since site some status summary support system tab team test that the their them then there these they this thread to today tool transfer until upload view viewer ward was we were what when where which who why will with yesterday you your
akte akten alle als auch bei das dass daten der die ein eine er es heute hier ich ihr ihre in ist kein keine liste mit nicht oder ohne seit sie sind und unser unsere vom von war wenn wir wird zeigt zu
il elle est et la le les nous vous dans pour avec
monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december montag dienstag mittwoch donnerstag freitag samstag sonntag januar februar märz mai juni juli oktober dezember
utc gmt cet cest dob mrn nhs urn sftp http https csv pdf xml hl7 fhir dicom pacs ehr emr sql`.trim().split(/\s+/));
const TITLE = "(?:Mr|Mrs|Ms|Miss|Master|Mx|Herrn?|Frau|Mme|Madame|Monsieur|Mlle|Sra?|Señora?|Sig|Signora?|Dhr|Mevr|Mevrouw|Pani?)\\.?";
const PATIENT = "(?:patient(?:s|in|innen|en|e|es)?|pt|inpatient|outpatient|resident|bewohner(?:in)?|paciente|paziente|patiënte?|pacjent(?:ka)?)";
const CLINICAL = "(?:blood|test|lab|scan|x-ray|results?|records?|notes?|file|chart|prescription|medication|appointment|discharge|letter|referral|admission|surgery|operation|treatment|befunde?|akte|werte|medikation)";
const MONTH = "(?:jan|feb|mar|mär|maerz|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez|janv|févr|mars|avr|juin|juil|août|déc|ene|abr|ago|dic)\\p{L}*\\.?";
const DATE = `(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}|\\d{1,2}(?:st|nd|rd|th|\\.)?\\s+(?:of\\s+|de\\s+)?${MONTH}\\s+(?:de\\s+)?\\d{4}|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4})(?!\\d|T\\d)`;
const BORN = "(?:born|dob|d\\.o\\.b\\.?|date of birth|birth ?date|birthday|geb\\.?|geboren|geburtsdatum|geburtstag|née?|naissance|nacid[oa]|nacimiento|nat[oa] il|nascita|geboortedatum|urodz\\p{L}*)";
const NUMBER = "(?:mrns?|m\\.r\\.n\\.|urn|nhs(?: ?(?:no|number|nr))?s?|chi(?: ?(?:no|number))|(?:hospital|medical record|patient|record|chart|case|accession|unit)s?[ -]?(?:ids?|nos?|numbers?|nr)|patienten[ -]?(?:nummern?|ids?|nr)|fall[ -]?(?:nummern?|nr)|akten(?:nummern?|zeichen)|kvnr|versicherten[ -]?(?:nummer|nr)|ipp|numéros? de (?:dossier|patient|sécurité sociale)|historia clínica|numero (?:paziente|cartella)|codice fiscale|bsn|pesel)";
const ID = "(?<![\\p{L}\\d])(?!(?:and|und|et|or|oder) )(?:[A-Z]{1,4}[-/ ]?)?\\d(?:[\\dA-Z]|[-/ ](?=\\d{2}))*";
const re = (s: string, f = "giu") => new RegExp(s, f);
const small = (t: string) => t.toLowerCase().replace(/[’']s$|[’']$/u, "");
const quote = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const parts = (n: string) => n.split(/[\s,]+/).filter((w) => /\p{L}{2,}/u.test(w) && !re(`^${SMALL}$`).test(w) && !re(`^${TITLE}$`).test(w));

// The words that can be a name in what was matched: without a title in front and without what follows the name.
function person(found: string, k: Known): [number, number] | null {
  const words = [...found.matchAll(re(`${WORD}|\\p{Lu}\\.`, "gu"))].map((m) => ({ t: m[0], a: m.index, b: m.index + m[0].length }));
  while (words.length && (NOT.has(small(words[0].t)) || re(`^${TITLE}$`).test(words[0].t) || re(`^${PATIENT}$`).test(words[0].t))) words.shift();
  const end = words.findIndex((w) => NOT.has(small(w.t)) || re(`^(?:${NUMBER}|${BORN})$`).test(w.t));
  const own = end < 0 ? words : words.slice(0, end);
  if (!own.length || own.every((w) => k.ours.has(small(w.t)))) return null;
  return [own[0].a, own[own.length - 1].b];
}
const digits = (t: string) => t.replace(/\D/g, "");
const nhs = (t: string) => { const d = digits(t); if (d.length !== 10) return false; const c = (11 - ([...d.slice(0, 9)].reduce((n, x, i) => n + +x * (10 - i), 0) % 11)) % 11; return c === +d[9]; };
function year(t: string, now: string): number {
  const y = /^\d{4}/.exec(t)?.[0] ?? /(\d{4}|\d{2})$/.exec(t)?.[1] ?? "", n = +y, this_ = +now.slice(0, 4);
  return y.length === 4 ? n : n + (n > this_ % 100 ? Math.floor(this_ / 100) * 100 - 100 : Math.floor(this_ / 100) * 100);
}

// Where patients stand in a text. `theirs` is for the words of a customer: there a first name and a surname are enough.
function find(text: string, k: Known, theirs: boolean): Span[] {
  const out: Span[] = [], free = (a: number, b: number) => !out.some((s) => a < s.b && b > s.a);
  const put = (a: number, b: number, kind: keyof Taken) => { if (b > a && free(a, b)) out.push({ a, b, kind }); };
  const name = (a: number, t: string) => { const p = person(t, k); if (p) put(a + p[0], a + p[1], "names"); };
  // Several names, one after the other.
  const people = (at: number, t: string) => { let from = 0; for (const one of t.split(re("\\s*(?:,|&|\\band\\b|\\bund\\b|\\bet\\b|\\by\\b)\\s+(?:for\\s+|of\\s+)?", "u"))) { const i = t.indexOf(one, from); from = i + one.length; name(at + i, one); } };
  const each = (s: string, f: string, use: (m: RegExpExecArray) => void) => { for (const m of text.matchAll(re(s, f))) use(m as RegExpExecArray); };
  // Dates of birth: named as one, or older than anything an incident is about.
  each(`(?<!\\p{L})${BORN}(?!\\p{L})[^\\d\\n]{0,24}?(${DATE}|(?:19|20)\\d{2}(?![\\d-]))`, "giu", (m) => put(m.index + m[0].length - m[1].length, m.index + m[0].length, "births"));
  each(`(?<![\\d./-])${DATE}`, "giu", (m) => { if (year(m[0], k.now) < +k.now.slice(0, 4) - 2) put(m.index, m.index + m[0].length, "births"); });
  for (const b of k.births) each(`(?<![\\d./-])${quote(b)}(?!\\d)`, "giu", (m) => put(m.index, m.index + m[0].length, "births"));
  // Record numbers: named as one, one after the other, or made like one.
  each(`(?<!\\p{L})${NUMBER}(?!\\p{L})[\\s:#.=(-]*(?:is|are|ist|est|and|und)?\\s*(${ID}(?:\\s*(?:,|;|/|&|and|und|et|or|oder)\\s*${ID})*)`, "giu", (m) => {
    let at = m.index + m[0].length - m[1].length;
    for (const x of m[1].matchAll(re(ID, "giu"))) if (digits(x[0]).length >= 4 && !k.ours.has(x[0].trim().toLowerCase())) put(at + x.index, at + x.index + x[0].trimEnd().length, "numbers");
  });
  each("(?<![\\d-])\\d{3}[ -]?\\d{3}[ -]?\\d{4}(?![\\d-])", "gu", (m) => { if (nhs(m[0])) put(m.index, m.index + m[0].length, "numbers"); });
  each("(?<![\\p{L}\\d])[A-Z]\\d{9}(?!\\d)", "gu", (m) => put(m.index, m.index + m[0].length, "numbers"));
  for (const n of k.numbers) each(`(?<!\\d)${[...n.replace(/[\s-]/g, "")].map(quote).join("[\\s-]?")}(?!\\d)`, "giu", (m) => put(m.index, m.index + m[0].length, "numbers"));
  // Names the ticket gives away, whole. Then by what stands in front of them, one after the other.
  // One that is only a product's name is looked at word by word in `lone`.
  for (const n of k.names.filter((x) => !parts(x).every((w) => k.products.has(small(w))))) each(`(?<!\\p{L})${parts(n).map(quote).join("[\\s,]+(?:\\p{L}+\\.?\\s+)?")}(?!\\p{L})`, "giu", (m) => put(m.index, m.index + m[0].length, "names"));
  each(`(?<!\\p{L})(?:${PATIENT.replace(/^\(\?:/, "(?:[Pp]atient|PATIENT|")}|${TITLE})(?:[:\\s,]+(?:is|named|called|name|namens|nommée?|ist|heißt|with the name))?[:\\s]+(${NAME}(?:\\s*(?:,|&|and|und|et|y)\\s+(?:${TITLE}\\s+)?${NAME})*)`, "gu", (m) => {
    people(m.index + m[0].length - m[1].length, m[1]);
  });
  each(`(?<!\\p{L})${CLINICAL}\\s+(?:for|of|from|on|von|für|de|pour)\\s+(${NAME}(?:\\s*(?:,|&|and|und|et|y)\\s+(?:for\\s+|of\\s+)?${NAME})*)`, "gu", (m) => people(m.index + m[0].length - m[1].length, m[1]));
  each(`(?<!\\p{L})(${WORD})[’']s\\s+(?:\\p{Ll}+\\s+)?${CLINICAL}(?!\\p{L})`, "gu", (m) => { if (FIRST.has(small(m[1])) || k.products.has(small(m[1]))) name(m.index, m[1]); });
  each(`(?<!\\p{L})(${WORD}),\\s+(${WORD})(?!\\p{L})`, "gu", (m) => {
    const line = text.slice(text.lastIndexOf("\n", m.index) + 1, (text + "\n").indexOf("\n", m.index)), at = m.index - text.lastIndexOf("\n", m.index) - 1;
    if (FIRST.has(small(m[2])) || (m[1] === m[1].toUpperCase() && m[1].length > 2 && (/\d{5,}/.test(line) || out.some((s) => s.kind !== "names" && s.a >= m.index - at && s.b <= m.index - at + line.length)))) {
      if (!NOT.has(small(m[1])) && !NOT.has(small(m[2])) && !k.products.has(small(m[1])) && !(k.ours.has(small(m[1])) && k.ours.has(small(m[2])))) put(m.index, m.index + m[0].length, "names");
    }
  });
  each(`(?<!\\p{L})(${NAME})`, "gu", (m) => {
    // Beside a date of birth or a record number, and "SURNAME, First" where such a thing stands on the same line.
    const near = out.some((s) => s.kind !== "names" && ((s.a >= m.index + m[0].length && /^[\s,;:|(–-]*$/u.test(text.slice(m.index + m[0].length, s.a).replace(re(`(?<!\\p{L})(?:${BORN}|${NUMBER})(?!\\p{L})`), "").replace(/\b(?:on|am|in|le|el|il|no)\b\.?/gu, ""))) || (s.b <= m.index && /^[\s,;:|()–-]*$/u.test(text.slice(s.b, m.index)))));
    if (near) name(m.index, m[0]);
    if (!theirs) return;
    // A first name and what follows it, in what a customer writes.
    const words = [...m[0].matchAll(re(WORD, "gu"))], i = words.findIndex((w) => FIRST.has(small(w[0])) && !k.ours.has(small(w[0])));
    if (i < 0) return;
    const alone = !words[i + 1] || NOT.has(small(words[i + 1][0]));
    if (alone && k.products.has(small(words[i][0]))) return;
    name(m.index + words[i].index, m[0].slice(words[i].index));
  });
  // A number of five digits or more that stands against a name or a date of birth.
  each(`(?<![\\p{L}\\d./:-])(?:[A-Z]{1,3}-?)?\\d{5,}(?![\\d./:-]\\d)`, "gu", (m) => {
    if (out.some((s) => s.kind !== "numbers" && (/^[\s,;:|(–-]{1,4}$/u.test(text.slice(s.b, m.index)) || /^[\s,;:|)–-]{1,4}$/u.test(text.slice(m.index + m[0].length, s.a)))) && !k.ours.has(m[0].toLowerCase())) put(m.index, m.index + m[0].length, "numbers");
  });
  return out;
}
// One part of a name that is known by now, such as the surname alone. Where it is also the name of one of our products, it
// stays only where it can be nothing but the product.
function lone(text: string, names: string[], k: Known, taken: Span[]): Span[] {
  const out: Span[] = [];
  for (const w of new Set(names.flatMap(parts).map(small))) {
    if (w.length < 3 || k.ours.has(w)) continue;
    for (const m of text.matchAll(re(`(?<!\\p{L})${quote(w)}(?!\\p{L})`))) {
      const a = m.index, b = a + m[0].length;
      if (!/^\p{Lu}/u.test(m[0]) || taken.some((s) => a < s.b && b > s.a)) continue;
      const before = text.slice(0, a), after = text.slice(b);
      if (k.products.has(w) && !/^[’']s/.test(after) && (/(?:\b(?:in|into|inside|open|opens|opening|through|via|using|use|to|from|log ?in to|logged in to|sign in to|with the product|product|service|application|app|über|im|öffnen|dans|re?start(?:ed|ing)?|reboot(?:ed|ing)?|(?:re)?deploy(?:ed|ing)?|patch(?:ed|ing)?|updat(?:e|ed|ing)|rolled back)\s+["“„]?)$/iu.test(before) && !/(?:happened|gave|given|speak|spoke|talk|belongs?|letter|write|wrote|send|sent)\s+(?:to|from)\s+$/iu.test(before) || /^["”“]?\s+(?:shows?|loads?|opens?|says|crashe[sd]|(?:is|was|has been|ist|war) (?:down|slow|blank|empty|frozen|offline|unavailable|back|nicht erreichbar)|(?:does|did) not (?:load|open|respond|start)|viewer|screen|app|application|portal|dashboard|server|login|lädt|zeigt)\b/iu.test(after))) continue;
      out.push({ a, b, kind: "names" });
    }
  }
  return out;
}
const TOKEN = { names: "[name taken out]", births: "[date of birth taken out]", numbers: "[record number taken out]" };

// What the ticket gives away: its marked fields, and the people in the customer's own words.
function known(g: any): Known {
  const s = g.steps, set = g.setting ?? {}, t = s.ticket?.ticket, d = deskOf(s.issue), low = (x: any) => parts(String(x ?? "")).map(small);
  const now = nowOf(g), k: Known = { names: [], births: [], numbers: [], products: new Set(low(set.product_names)), ours: new Set(), now };
  for (const x of [s.person?.user?.name, s.firm?.organization?.name, d?.who, d?.customer, d?.page?.who, g.person?.name, "Calderfold"]) for (const w of low(x)) k.ours.add(w);
  for (const x of [t?.id, d?.ticket]) if (x) k.ours.add(String(x));
  for (const one of String(set.patient_fields ?? "").split(",")) {
    const [id, kind] = one.split("=").map((x) => x.trim()), v = list(t?.custom_fields).find((f) => String(f.id) === id)?.value;
    for (const x of list(v).map(String).filter((x) => x.trim())) if (kind === "name") k.names.push(x); else if (/birth/.test(kind ?? "")) k.births.push(x); else if (kind) k.numbers.push(x);
  }
  const words = [t?.subject, t?.description, ...list(s.words?.comments).filter((c) => c.public !== false && (!t || c.author_id === (t.requester_id ?? d?.person))).map((c) => c.plain_body ?? c.body)].filter(Boolean).map(String);
  for (const w of words) for (const x of find(w, k, true)) { const v = w.slice(x.a, x.b); (x.kind === "names" ? k.names : x.kind === "births" ? k.births : k.numbers).push(v); }
  for (const p of ["names", "births", "numbers"] as const) k[p] = [...new Set(k[p])].sort((a, b) => b.length - a.length);
  return k;
}

export default function guard(g: any) {
  const k = known(g), taken: Taken = { names: 0, births: 0, numbers: 0 };
  const spans = (text: string, theirs: boolean) => { const a = find(text, k, theirs); return [...a, ...lone(text, [...k.names, ...a.filter((x) => x.kind === "names").map((x) => text.slice(x.a, x.b))], k, a)].sort((x, y) => x.a - y.a); };
  const clean = (text: any, theirs = false): string => {
    const t = String(text ?? "");
    let out = "", at = 0;
    for (const s of spans(t, theirs)) { if (s.a < at) continue; out += t.slice(at, s.a) + TOKEN[s.kind]; at = s.b; taken[s.kind]++; }
    return out + t.slice(at);
  };
  const say = (t: Taken) => [[t.names, "name"], [t.births, "date of birth", "dates of birth"], [t.numbers, "record number"]].filter(([n]) => n).map(([n, one, more]) => `${n} ${n === 1 ? one : more ?? `${one}s`}`).join(", ");
  return {
    clean, theirs: (t: any) => clean(t, true),
    // What was taken out so far, in words. Nothing when nothing was.
    taken: () => (say(taken) ? `${say(taken)} of patients taken out. They stand only in the ticket.` : ""),
    // For words that go out as they are: they are sent back rather than patched.
    refuse: (...texts: any[]) => {
      const n: Taken = { names: 0, births: 0, numbers: 0 };
      for (const t of new Set(texts)) for (const s of spans(String(t ?? ""), false)) n[s.kind]++;
      return say(n) ? `These words carry what reads as ${say(n)} of a patient. Nothing was sent. Say it without them: the ticket has them.` : "";
    },
  };
}
