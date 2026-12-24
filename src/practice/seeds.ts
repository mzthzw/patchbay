// Invented people, companies and words, and the rules that pick a believable value for a field from its name. The same seed
// gives the same records on every machine. Nothing here is real: .example addresses, telephone numbers kept for drama.
import type { Shape } from "../catalogue/types.ts";
import { addDays } from "../runtime/values.ts";
import { loose } from "./kinds.ts";

export type Random = () => number;
/** A small generator with a fixed start (mulberry32 over a hash of the words given). */
export function random(...from: (string | number)[]): Random {
  let h = 2166136261;
  for (const c of from.join("\n")) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const from = <T>(list: readonly T[], r: Random): T => list[Math.floor(r() * list.length)]!;
const nth = <T>(list: readonly T[], i: number): T => list[((i % list.length) + list.length) % list.length]!;

const FIRST = ["Nerys", "Tobias", "Imogen", "Callum", "Adaeze", "Rafael", "Petra", "Anwen", "Idris", "Marguerite", "Soren", "Leila", "Fergus", "Yasmin", "Oskar", "Bronagh"];
const LAST = ["Halloway", "Pemberwick", "Okonjo-Reid", "Thistlewood", "Varga-Lund", "Kesterton", "Brannagh-Cole", "Quillan", "Marchetti-Rowe", "Ashdown-Pryce", "Fenwicke", "Dunmoreland", "Salcott", "Ivesdale", "Tremarrow", "Lindqvist-Hay"];
const TITLES = ["Finance Manager", "Operations Lead", "Office Manager", "Account Manager", "Support Engineer", "People Partner", "Project Manager", "Buyer", "Sales Lead", "Systems Analyst"];
const TEAMS = ["Finance", "Operations", "Sales", "People", "Technology", "Customer Care", "Facilities", "Marketing"];
const COMPANIES = ["Alderbrook Joinery", "Pellmarsh Catering", "Quillfeather Print", "Saltmarsh Haulage", "Tansyfield Foods", "Copperline Electrical", "Orrinvale Physio", "Brackenhurst Dental", "Lantern Row Studios", "Merrowby Boatworks", "Fennickson Tools", "Hollinscar Textiles", "Greyfell Surveyors", "Pipistrelle Lighting"];
export const OWN = { name: "Brightwater Supply Co", domain: "brightwater.example" };
const STREETS = ["Harbour Lane", "Tanner's Row", "Mill Bank", "Orchard Way", "Station Approach", "Weaver Street", "Quayside", "Chapel Hill"];
const CITIES = [["Kelsford", "KL4 2TR"], ["Marrowby", "MB1 7QD"], ["Eastwick", "EW3 9HN"], ["Port Hallam", "PH2 5LS"], ["Dunmere", "DM6 1AB"], ["Stonebeck", "SB8 4FW"]] as const;
const LINES = ["Oak shelving, fitted", "Site survey", "Monthly service visit", "Printed brochures, A5", "Delivery and unloading", "Replacement light fittings", "Staff lunch, 24 covers", "Canvas awning repair", "Annual safety check", "Workshop hire, half day"];
const TICKETS = ["Cannot sign in since this morning", "Printer on the second floor keeps jamming", "Invoice shows the wrong address", "Laptop screen flickers when docked", "Need access to the shared finance folder", "Order arrived with two items missing", "Password reset email never arrives", "Phone system drops calls after a minute", "Report takes ten minutes to open", "Request for a second monitor", "Wrong price on the website", "Badge does not open the side door"];
const DETAIL = ["It started this morning and happens every time.", "Two other people on the team see the same thing.", "I have tried again on another machine and it did not help.", "This is holding up month end, so soon would be good.", "No rush, any time this week is fine."];
const DEALS = ["workshop refit", "yearly service plan", "new branch lighting", "fleet branding", "canteen upgrade", "warehouse racking", "till replacement", "training days"];
const TASKS = ["Send the signed copy", "Book the site visit", "Chase the delivery date", "Update the price list", "Write up last week's call", "Order replacement parts", "Check the figures for May", "Prepare the welcome pack"];
const THINGS = ["Oak shelf, 90 cm", "Brass wall lamp", "Canvas tool roll", "Packing tape, box of 36", "Steel racking bay", "Desk lamp, black", "Safety gloves, pair", "Label printer"];
const CHANNELS = ["general", "finance", "sales", "it-help", "people-team", "operations", "announcements", "new-starters"];
const PROJECTS = ["Kelsford branch opening", "Stock count", "Website refresh", "Supplier review", "Payroll move", "Office move"];
const MESSAGES = ["Morning all. The delivery is booked for ten.", "Has anyone heard back about the Kelsford order?", "Thanks, that is sorted now.", "The figures for May are in the shared folder.", "Can someone cover the front desk at two?", "Reminder: stock count on Friday."];
const FILES = ["May figures.xlsx", "Supplier terms.pdf", "Welcome pack.docx", "Kelsford floor plan.pdf", "Price list June.xlsx", "Meeting notes.docx"];

export interface Person { first: string; last: string; name: string; email: string; title: string; team: string; phone: string; handle: string }
export interface Company { name: string; domain: string; email: string; phone: string; street: string; city: string; postcode: string }
const slug = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
/** Two runs of coprime length, so 240 people pass before a name comes again. */
export const person = (i: number, domain = OWN.domain): Person => { const first = nth(FIRST, i), last = nth(LAST, i * 5 + Math.floor(i / 16) + 1); const handle = `${first}.${last}`.toLowerCase(); return { first, last, name: `${first} ${last}`, email: `${handle}@${domain}`, title: nth(TITLES, i * 3 + 1), team: nth(TEAMS, i), phone: `07700 900${String(100 + ((i * 37) % 900)).slice(-3)}`, handle }; };
export const company = (i: number): Company => { const name = nth(COMPANIES, i) + (i >= COMPANIES.length ? ` ${Math.floor(i / COMPANIES.length) + 1}` : ""), domain = `${slug(name)}.example`, [city, postcode] = nth(CITIES, i); return { name, domain, email: `accounts@${domain}`, phone: `01632 960${String(100 + ((i * 53) % 900)).slice(-3)}`, street: `${3 + ((i * 7) % 90)} ${nth(STREETS, i)}`, city, postcode }; };

/** What one record is about: the same person, company and dates in every field of it. */
export interface About {
  kind: string; index: number; r: Random; today: string;
  person: Person; company: Company;
  /** Whether the record's own name is a person's, a company's, or something else's. */
  names: "person" | "company" | "thing";
  /** Day it began. */
  day: string;
}

const pad = (n: number, w: number) => String(n).padStart(w, "0");
/** An id in a given pattern, or fitting the type the description gives it. */
export function idFor(shape: Shape | undefined, pattern: string | undefined, r: Random, index: number): string | number {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ0123456789", both = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ0123456789";
  if (pattern) return pattern.replace(/[#@*]/g, (c) => (c === "#" ? "0123456789abcdef"[Math.floor(r() * (pattern.length === 32 ? 16 : 10))]! : from(c === "@" ? [...letters] : [...both], r)));
  if (shape?.type === "integer" || shape?.type === "number") return 48201 + index * 137 + Math.floor(r() * 90);
  if (shape?.format === "uuid" || shape?.format === "guid") { const hex = () => Math.floor(r() * 16).toString(16); return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, hex); }
  return String(48201937 + index * 13721 + Math.floor(r() * 9000));
}

const isWhen = (s: Shape) => s.format === "date" || s.format === "date-time";
/** A day (and time) in the form the field asks for. */
export function when(day: string, shape: Shape, r: Random): string | number {
  const minutes = 8 * 60 + Math.floor(r() * 560), time = `${pad(Math.floor(minutes / 60), 2)}:${pad(minutes % 60, 2)}:00`;
  if (shape.type === "integer" || shape.type === "number") { const s = Date.parse(`${day}T${time}Z`) / 1000; return /milli/i.test(shape.note ?? "") ? s * 1000 : s; }
  if (shape.format === "date") return day;
  if (shape.format === "date-time" || shape.format !== undefined) return `${day}T${time}Z`;
  return `${day}T${time}Z`;
}

const PREFIX: [RegExp, string][] = [[/invoice/, "INV-"], [/creditnote/, "CN-"], [/purchaseorder/, "PO-"], [/salesorder|^order/, "SO-"], [/quote|estimate/, "QU-"], [/bill/, "BILL-"], [/incident/, "INC00"], [/changerequest/, "CHG00"], [/problem/, "PRB00"], [/case/, "000"], [/payment|receipt/, "PAY-"], [/expense/, "EXP-"], [/contract/, "CT-"]];
const numberFor = (a: About) => { const kind = loose(a.kind); return `${PREFIX.find(([re]) => re.test(kind))?.[1] ?? ""}${pad(1041 + a.index, 4)}`; };

/** What a thing of this kind is called. */
export function titleFor(a: About): string {
  const k = loose(a.kind), i = a.index;
  if (/ticket|incident|case|request|issue|problem|conversation$/.test(k)) return nth(TICKETS, i);
  if (/deal|opportunit|quote|estimate/.test(k)) return `${a.company.name} ${nth(DEALS, i)}`;
  if (/task|todo|activity|card|reminder|subtask/.test(k)) return nth(TASKS, i);
  if (/channel/.test(k)) return nth(CHANNELS, i);
  if (/project|board|campaign|epic|space|site|plan|list$/.test(k)) return nth(PROJECTS, i);
  if (/product|item|material|asset|part|price/.test(k)) return nth(THINGS, i);
  if (/department|team|group|costcent|unit|division/.test(k)) return nth(TEAMS, i);
  if (/file|document|attachment|folder|drive/.test(k)) return nth(FILES, i);
  if (/job|position|role|requisition/.test(k)) return nth(TITLES, i);
  if (/event|meeting|call|appointment/.test(k)) return `${nth(TASKS, i + 3)}: call with ${a.company.name}`;
  if (/location|office|warehouse|store|branch/.test(k)) return `${a.company.city} branch`;
  if (/line/.test(k)) return nth(LINES, i + Math.floor(a.r() * 9));
  if (/account$/.test(k) && a.names !== "company") return nth(["Sales", "Bank", "Office costs", "Travel", "Rent", "Stock"], i);
  return `${a.kind.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ")} ${i + 1}`;
}

const GOOD = /^(authori[sz]ed|open|opened|active|new|submitted|approved|in_?progress|working|pending|live|enabled|published|sent|current|normal|medium|scheduled|confirmed|paid|won|qualified|assigned|todo|in review|employee|regular|full.?time|standard|public|accrec|customer|gbp|en|en-gb|gb|united kingdom)$/i;
const DULL = /delet|void|cancel|spam|archiv|unknown|unspecified|reject|fail|error|expired|declin|inactive|disabled|terminated|merged|^none$|^other$|draft|trash|suspend|closed|solved|resolved|lost/i;
/** One of the choices, leaning to what is in ordinary use. */
export function choose(choices: string[], a: About, field: string): string {
  const fit = choices.filter((c) => GOOD.test(c)), fine = choices.filter((c) => !DULL.test(c));
  if (/currency/.test(field)) return choices.find((c) => /^gbp$/i.test(c)) ?? choices[0]!;
  if (/country/.test(field)) return choices.find((c) => /^(gb|uk|gbr|united kingdom)$/i.test(c)) ?? choices[0]!;
  if (/locale|language/.test(field)) return choices.find((c) => /^en([-_]gb)?$/i.test(c)) ?? choices[0]!;
  if (/zone/.test(field)) return choices.find((c) => /london/i.test(c)) ?? choices[0]!;
  // States and priorities should differ between records; most other choices are the same for all.
  if (/status|state|stage|priority|severity|urgency|impact|category/.test(field)) return from(a.r() < 0.72 && fine.length ? (fit.length > 1 ? fit : fine) : choices.filter((c) => !/unknown|unspecified|delet/i.test(c)), a.r) ?? choices[0]!;
  return fit[0] ?? fine[0] ?? choices[0]!;
}

/** Money for one record, before the parts are made to agree. */
export const amount = (a: About, field = "") => Math.round((40 + random(a.kind, a.index, field)() ** 2 * 4200) * 20) / 20;

/** A believable value for one plain field, or undefined where nothing sensible is known. `sure`: something must be given. */
export function valueFor(name: string, s: Shape, a: About, parent = "", sure = false): unknown {
  const n = loose(name), whole = s.type === "integer", num = whole || s.type === "number";
  const text = s.type === "string" || s.type === "any";
  if (s.choices?.length) return cast(choose(s.choices, a, n));
  const more = (d: number) => addDays(a.day, d);
  const upTo = (d: string) => (d > a.today ? a.today : d);
  if (isWhen(s) || ((text || num) && /(date|time|_at|_on|_ts)$|^(created|updated|modified|opened|due|ts|start|end|timestamp)/i.test(name) && !/zone|spent|estimate|total|count|format|duration|response/i.test(name) && !(num && /start|end/i.test(name) && !/time|date|_at/i.test(name)))) {
    if (n === "ts" || /ts$/.test(n) && text && !isWhen(s)) return `${when(more(0), { type: "integer" }, a.r)}.${pad(100000 + Math.floor(a.r() * 899999), 6)}`;
    if (/birth|dob/.test(n)) return when(`${1968 + Math.floor(a.r() * 32)}-${pad(1 + Math.floor(a.r() * 12), 2)}-${pad(1 + Math.floor(a.r() * 28), 2)}`, s, a.r);
    if (/^(deleted|terminated|archived|cancell?ed|voided|leaving|leave)/.test(n) || /termination|deleted|expir.*notice/.test(n)) return undefined;
    if (/paid|closed(at|on|time)$|complet|resolv|solved|fulfil|finali|sentat/.test(n)) return undefined;
    if (/hire|joined|employmentstart|originalstart|seniority/.test(n)) return when(addDays(a.today, -(120 + Math.floor(a.r() * 2600))), s, a.r);
    if (/due|deadline|payby/.test(n)) return when(more(30), s, a.r);
    if (/close|expected|target/.test(n)) return when(addDays(a.today, Math.floor(a.r() * 80) - 20), s, a.r);
    if (/expir|validuntil|validto|renew/.test(n)) return when(addDays(a.today, 40 + Math.floor(a.r() * 300)), s, a.r);
    if (/updat|modif|chang|activity|lastlogin|lastseen|laststatus/.test(n)) return when(upTo(more(1 + Math.floor(a.r() * 40))), s, a.r);
    if (/^end|enddate|finish|until/.test(n)) return when(more(14), s, a.r);
    return when(more(0), s, a.r);
  }
  if (s.type === "boolean") return /^(is|has)?(active|enabled|visible|public|valid|live|success|ok|verified|billable|customer|taxable|emailverified|phoneverified)$/.test(n) ? true : /delet|archiv|bot|suspend|lock|void|disable|hidden|private|deceased|test|restricted|exempt|duplicate|junk|spam|closed|won/.test(n) || sure ? false : undefined;
  if (s.type === "string" && s.format === "email" || /e?mail(address)?\d?$/.test(n) && text) return a.names === "company" && !/person|contact/.test(loose(parent)) ? a.company.email : a.names === "person" || /user|owner|assign|requester|manager|author|creat/.test(loose(parent) + n) ? a.person.email : a.company.email;
  if (s.format === "uuid" || s.format === "guid") return sure ? idFor(s, undefined, a.r, a.index) : undefined;
  if (num) {
    if (/^(qty|quantity|units)/.test(n)) return 1 + Math.floor(a.r() * 6);
    if (/unit(price|amount|cost)|rate$|price/.test(n) && !/tax|currency|exchange/.test(n)) return money(amount(a, "unit") / 10);
    if (/exchangerate|currencyrate|^rate/.test(n)) return 1;
    if (/tax(rate|percent)|vatrate/.test(n)) return 20;
    if (/tax|vat/.test(n)) return money(0);
    if (/(salary|annualpay|basepay)/.test(n)) return 26000 + Math.floor(a.r() * 60) * 500;
    if (/percent|probab|score|progress/.test(n)) return Math.floor(a.r() * 10) * 10;
    if (/amount|total|balance|subtotal|value|revenue|cost|paid|due|outstanding/.test(n) && !/count|page|item|line/.test(n)) return money(/paid|credited|refund|discount|shipping|overpaid|applied|prepaid/.test(n) ? 0 : amount(a));
    if (/count|totalitems|size|numberof|employees/.test(n)) return Math.floor(a.r() * 40);
    if (/age/.test(n) && n.length < 5) return 24 + Math.floor(a.r() * 35);
    if (/position|order|index|sequence|rank|line/.test(n)) return a.index + 1;
    if (/year/.test(n)) return Number(a.day.slice(0, 4));
    if (/month/.test(n)) return Number(a.day.slice(5, 7));
    if (/id$/.test(n)) return sure ? idFor(s, undefined, a.r, a.index) : undefined;
    return sure ? (whole ? 1 : 1) : undefined;
  }
  if (!text) return sure ? (s.type === "array" ? [] : s.type === "object" ? {} : undefined) : undefined;
  if (/^(amount|total|totalamount|subtotal|balance|price|unitprice|amountdue|amountremaining|openamount)$/.test(n) || /(amount|total|balance|price|cost)$/.test(n) && !/type|name|discount|tax/.test(n) && sure) return amount(a, /price|cost/.test(n) ? "unit" : "").toFixed(2);
  if (/currency/.test(n)) return /name/.test(n) ? "Pound Sterling" : /lowercase/i.test(s.note ?? "") ? "gbp" : "GBP";
  if (/countryname|^country$/.test(n)) return /iso|code/.test(loose(s.note ?? "")) ? "GB" : "United Kingdom";
  if (/country/.test(n)) return "GB";
  if (/timezone|zoneid|^tz$/.test(n)) return "Europe/London";
  if (/locale|language/.test(n)) return "en-GB";
  if (/(firstname|givenname|forename|preferredfirst)$/.test(n)) return a.person.first;
  if (/(lastname|surname|familyname)$/.test(n)) return a.person.last;
  if (/middlename|suffix|prefix|salutation|nickname|initial/.test(n)) return undefined;
  if (/(displayname|realname|fullname|formattedname|legalname|commonname|descriptor|preferredname)/.test(n)) return parentIsPlace(parent) || /organi[sz]ation$/.test(loose(parent)) ? titleFor({ ...a, kind: /organi[sz]ation$/.test(loose(parent)) ? "team" : parent }) : a.names === "person" ? a.person.name : a.names === "company" ? a.company.name : titleFor(a);
  if (/^(username|userid|login|loginname|handle|samaccountname|mailnickname|screenname)$/.test(n)) return a.person.handle;
  if (/userprincipalname/.test(n)) return a.person.email;
  if (/phone|mobile|telephone|fax|cell/.test(n)) return /fax/.test(n) ? undefined : a.names === "company" ? a.company.phone : a.person.phone;
  if (/companyname|^company$|organi[sz]ationname|employer|customername|suppliername|vendorname|clientname|accountname|merchantname|businessname|tradingname/.test(n)) return a.company.name;
  if (/contactname|attentionto|contactperson/.test(n)) return a.person.name;
  if (/(owner|manager|assignee|author|requester|creator|user|worker|employee|approver|recruiter|createdby|updatedby|sender|attendee)(name)?$/.test(n) && !/id$/.test(n)) return a.person.name;
  if (/jobtitle|businesstitle|^role$|position(title)?$|occupation/.test(n) || (n === "title" && a.names === "person")) return a.person.title;
  if (/department|^team|costcent|division|businessunit/.test(n) && !/id$/.test(n)) return a.person.team;
  if (/domain|website|homepage/.test(n)) return /site|page|url/.test(n) ? `https://www.${a.company.domain}` : a.company.domain;
  if (/(address)?(line1|street1?|addressline1?)$|^address1?$/.test(n)) return a.company.street;
  if (/city|town|municipality|suburb/.test(n)) return a.company.city;
  if (/postalcode|postcode|zip/.test(n)) return a.company.postcode;
  if (/region|state$|county|province/.test(n) && /address|billing|shipping|location/.test(loose(parent) + n)) return undefined;
  if (s.format === "uri" || s.format === "url" || /(url|uri|link|href|permalink|weburl)$/.test(n)) return /avatar|photo|image|logo|picture|icon/.test(n) ? undefined : `https://app.example/${loose(a.kind)}/${a.index + 1041}`;
  if (/number$/.test(n) && /account|sort|tax|vat|registration|bank|routing|iban|card|ssn|passport|national/.test(n)) return sure ? pad(10000000 + Math.floor(a.r() * 89999999), 8) : undefined;
  if (/^(number|no|key|code|reference|ref)$|number$|docnumber|documentno/.test(n) && !/^(id|line)/.test(n)) return /ref/.test(n) ? `Order ${4100 + a.index * 7}` : numberFor(a);
  if (/^(subject|title|summary|shortdescription|headline)$|title$|subject$/.test(n)) return titleFor(a);
  if (n === "name" || /^(name|label|dealname|topic)$/.test(n) || n === loose(a.kind) + "name") return a.names === "person" && !parentIsPlace(parent) ? a.person.name : a.names === "company" ? a.company.name : titleFor(a);
  if (/description|details?$|notes?$|comment|body|content|message$|^text$|memo|narrative|plaintext|bodypreview/.test(n)) return /line/.test(loose(parent) + loose(a.kind)) ? nth(LINES, a.index + Math.floor(a.r() * 9)) : /message|post|chat|comment/.test(loose(a.kind)) ? nth(MESSAGES, a.index) : /ticket|incident|case|issue|request/.test(loose(a.kind)) ? `${titleFor(a)}. ${nth(DETAIL, a.index)}` : /html|markdown/.test(n) ? undefined : sure ? nth(DETAIL, a.index) : undefined;
  if (/industry|sector/.test(n)) return nth(["Construction", "Catering", "Print", "Haulage", "Health", "Retail"], a.index);
  if (/source$|channel$|origin/.test(n) && !/id$/.test(n)) return sure ? "web" : undefined;
  if (/type$|kind$|class$/.test(n)) return sure ? loose(a.kind) : undefined;
  if (/status|state$|stage/.test(n)) return a.r() < 0.8 ? "active" : "pending";
  if (/priority|severity/.test(n)) return nth(["normal", "high", "normal", "low"], a.index);
  if (/filename/.test(n)) return nth(FILES, a.index);
  if (/id$/.test(n)) return sure ? idFor(s, undefined, a.r, a.index) : undefined;
  return sure ? titleFor(a) : undefined;

  function money(v: number): number { return whole ? Math.round(v * 100) : Math.round(v * 100) / 100; }
  function cast(v: string): unknown { return num ? Number(v) : s.type === "boolean" ? v === "true" : v; }
}
const parentIsPlace = (p: string) => /country|city|state|region|location|currency|status|type|stage|category|department|team|group|role/.test(loose(p));
export const people = { first: FIRST, last: LAST };
