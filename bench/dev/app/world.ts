// A made-up company at work, for the screens outside one agent: Tarnbrook Joinery, its agents, a month of their runs, and
// what waits for a person. Everybody and everything in it is invented.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Effect, Operation } from "../../../src/catalogue/types.ts";
import type { Changed, HandedOver, RunFull, RunRow, RunStep, Waiting } from "../../../src/server/api.ts";
import type { Connection } from "../../../src/server/connect.ts";

export const seeded = (seed: number) => () => (seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0, ((seed ^ (seed >>> 13)) >>> 0) / 4294967296);
export const DAY = 86400e3, HOUR = 3600e3, MIN = 60e3;
export const iso = (t: number) => new Date(t).toISOString();

/** name | title | job | platforms | front ends | host */
const MORE = `
quote-builder|Quotes from site visits|Turn the notes and photos of a site visit into a priced quote for the customer.|hubspot,google-drive,xero|teams|azure-container-apps
showroom-enquiries|Showroom enquiries|Answer people who write from the website, and book them into the showroom.|shopify,hubspot,intercom,google-calendar|widget,whatsapp|vercel
stock-watch|Stock watch|Say when oak, ash or fittings will run out before the next delivery.|shopify,netsuite,slack|slack|aws-lambda
expense-checks|Expense checks|Check each card payment against the travel policy and ask for the receipts that are missing.|pleo,netsuite,slack|slack|aws-lambda
van-bookings|Van bookings|Book the vans for fittings so two teams never want the same one.|google-calendar,google-maps|whatsapp|gcp-cloud-run
holiday-cover|Holiday cover|Find cover when somebody books leave, and tell the site manager.|bamboohr,google-calendar,slack|slack|aws-lambda
month-end|Month end|Gather what is missing for the month's accounts and chase the people who have it.|netsuite,microsoft-graph,power-bi|teams|azure-functions
contract-watch|Contract watch|Watch for supplier contracts about to renew, with the notice each one needs.|docusign,box,microsoft-graph|email|azure-functions
candidate-replies|Replies to applicants|Answer everybody who applies within a day, and find times for the ones we want to meet.|greenhouse,gmail,calendly|email|gcp-cloud-run
delivery-updates|Delivery updates|Tell customers when their order leaves, and when it is going to be late.|shipstation,shopify,twilio|sms|cloudflare-workers
incident-notes|Incident notes|Keep the record while something is down, and write it up afterwards.|pagerduty,jira,confluence,slack|slack|aws-lambda
laptop-requests|Laptop requests|Take requests for laptops and software, get a yes, and set them up.|jira-service-management,jamf,okta|teams|azure-container-apps
card-disputes|Card disputes|Gather the evidence for a disputed payment before the bank's date.|stripe,zendesk,gmail|web|vercel
payroll-questions|Payroll questions|Answer questions about payslips from the handbook and the person's own record.|workday,confluence|teams|azure-container-apps
newsletter-drafts|Newsletter drafts|Draft the monthly letter from what was fitted that month.|mailchimp,notion,figma|slack|vercel
ad-spend-watch|Advert spend|Say when an advert costs more than it brings in.|google-ads,google-analytics,google-sheets|email|gcp-cloud-run
release-notes|Release notes|Write up what changed in the website each week.|github,linear,notion|slack|vercel
cloud-bill|Cloud bill|Explain what made the cloud bill go up.|aws,datadog,slack|slack|aws-lambda
site-safety|Site safety forms|Take the morning safety form by phone and chase the sites that have not rung.|airtable,google-drive|voice,web|gcp-cloud-run
returns-desk|Returns|Decide on returns by the policy, and send the label.|shopify,stripe,shipstation,zendesk|widget,email|vercel
training-days|Training days|Keep certificates in date and book the courses.|cornerstone,google-calendar|teams|azure-functions`;
export function company(chaser: Blueprint, count: number): Blueprint[] {
  return MORE.trim().split("\n").slice(0, count).map((l) => { const [name, title, job, platforms, fronts, host] = l.split("|") as [string, string, string, string, string, string]; const b = structuredClone(chaser); return { ...b, name, title, job, asked: job, platforms: platforms.split(",").map((id, i) => ({ id, as: i === 1 ? "service" as const : "person" as const, auth: "oauth-code" })), tools: [], fronts: fronts.split(",").map((id) => ({ id: id as "slack" })), host: { id: host as "local" }, tests: b.tests.slice(0, 3), starts: [{ on: "message" as const }] }; });
}

export const PEOPLE = [
  { id: "maren", name: "Maren Holt", email: "maren@tarnbrook.example", groups: ["finance", "directors"] }, { id: "idris", name: "Idris Vane", email: "idris@tarnbrook.example", groups: ["finance"] }, { id: "tove", name: "Tove Lindqvar", email: "tove@tarnbrook.example", groups: ["workshop", "site managers"] },
  { id: "rafe", name: "Rafe Okonjo", email: "rafe@tarnbrook.example", groups: ["sales"] }, { id: "bryn", name: "Bryn Castellow", email: "bryn@tarnbrook.example", groups: ["it"] }, { id: "saskia", name: "Saskia Dunmore", email: "saskia@tarnbrook.example", groups: ["people team", "directors"] }, { id: "osei", name: "Osei Farrant", email: "osei@tarnbrook.example", groups: ["support"] },
];
export const ME = PEOPLE[0]!;

/** How each platform is signed in to. What is not named is signed in. */
export const STATE: Record<string, Pick<Connection, "state" | "says" | "fix"> & { days?: number }> = {
  docusign: { state: "broken", says: "DocuSign ended the sign-in: nobody used it for 60 days.", fix: "Sign in again." }, "google-ads": { state: "practice" }, "power-bi": { state: "practice" }, figma: { state: "practice" }, jamf: { state: "practice" }, "google-maps": { state: "practice" }, airtable: { state: "practice" }, shipstation: { state: "waiting" }, cornerstone: { state: "practice" },
};

// ---- Runs

interface Scene { on: RunRow["start"]["on"]; start: string; says: string; state?: RunRow["state"]; person?: string; steps: Beat[] }
type Beat = [kind: RunStep["kind"], says: string, more?: Partial<RunStep> & { ms?: number }];
const read = (call: string, title: string, send: unknown, got: unknown, ms = 420): Beat => ["call", "", { call, platform: call.split(".")[0]!, title, effect: "read", send, got, ms, status: 200, state: "done", may: { go: "yes", from: "rules.ask", says: "Reading goes ahead" } }];
const write = (call: string, title: string, effect: Effect, send: unknown, got: unknown, more: Partial<RunStep> = {}, ms = 640): Beat => ["call", "", { call, platform: call.split(".")[0]!, title, effect, send, got, ms, status: 201, state: "done", may: { go: "ask", from: "rules.ask.send", says: "Sending asks first" }, ...more }];
const yes = (says: string, who: string, by: string, answer: "yes" | "no" = "yes"): Beat => ["yes", says, { asked: { who, answer, by }, state: "done", ms: 14 * MIN }];
const think = (says: string, ms = 2100): Beat => ["think", says, { ms }];
const say = (says: string): Beat => ["agent", says, { ms: 900 }];
const rule = (says: string, book: string, from: string, outcome: "asked" | "stopped" | "allowed", saw: Record<string, unknown>, on: string): Beat => ["rule", says, { rulings: [{ rule: says.toLowerCase().replace(/[^a-z]+/g, "-").slice(0, 28), book, says, on, outcome, saw, at: "", from }], state: outcome === "stopped" ? "refused" : "done", ms: 3 }];
const ask = (says: string): Beat => ["person", says];

const LATE = [{ number: "INV-2041", customer: "Pellwick Studios", total: 4180, due: "2026-12-01", days: 23 }, { number: "INV-2046", customer: "Harrowmere Hotels", total: 12650, due: "2026-12-08", days: 16 }, { number: "INV-2049", customer: "Dunfell & Sons", total: 960, due: "2026-12-11", days: 13 }, { number: "INV-2052", customer: "Quillstone Cafes", total: 2315.5, due: "2026-12-15", days: 9 }];
const mail = (i: typeof LATE[number], to: string) => ({ to, subject: `Invoice ${i.number} is ${i.days} days late`, body: `Hello,\n\nInvoice ${i.number} for £${i.total.toLocaleString("en-GB", { minimumFractionDigits: 2 })} was due on ${i.due}. If it has already gone out, please ignore this. If something is holding it up, reply to this mail and Maren will help.\n\nYou can pay it here: https://pay.tarnbrook.example/${i.number.toLowerCase()}\n\nTarnbrook Joinery` });
export const REMINDERS = [["ama@pellwick.example", 0], ["accounts@harrowmere.example", 1], ["office@dunfell.example", 2], ["hello@quillstone.example", 3]].map(([to, i]) => mail(LATE[i as number]!, to as string));

const SCENES: Record<string, Scene[]> = {
  "invoice-chaser": [
    { on: "schedule", start: "Weekdays at 08:30", says: "Sent 4 reminders for £20,105.50", steps: [
      read("xero.accounting.invoices.list", "List invoices", { where: "status = AUTHORISED and due < today", page: 1 }, { invoices: LATE, page: 1, of: 1 }, 612), think("Four are late. Before writing to anybody I check what each customer has already agreed."),
      read("hubspot.crm.companies.get", "Get a company", { name: "Harrowmere Hotels" }, { id: "88213", name: "Harrowmere Hotels", owner: "Rafe Okonjo", note: "Pays on the 28th, agreed in March" }, 380), read("microsoft-graph.mail.messages.list", "List messages", { from: "accounts@harrowmere.example", since: "2026-12-01" }, { messages: [{ received: "2026-12-17", subject: "RE: INV-2046", preview: "Will be in the run on the 28th." }] }, 540),
      rule("Nobody who has promised a date is chased before it", "receivables", "receivables-policy.md, 3.1", "allowed", { customer: "Harrowmere Hotels", promised: "2026-12-28", today: "2026-12-24" }, "microsoft-graph.mail.messages.send"), rule("Mail to more than 3 customers asks first", "receivables", "receivables-policy.md, 5.2", "asked", { customers: 4 }, "microsoft-graph.mail.messages.send"),
      yes("Send 4 reminders?", "Finance", "Maren Holt"), ...REMINDERS.map((m, i) => write("microsoft-graph.mail.messages.send", "Send a message", "send", m, { id: `AAMk${i}f7`, sent: true }, {}, 480 + i * 60)), write("xero.accounting.invoices.history", "Add a note to an invoice", "change", { number: "INV-2041", note: "Reminder sent" }, { ok: true }, { may: { go: "yes", from: "platforms.xero.access.records.Invoice.change", says: "Notes on invoices go ahead" } }), say("4 reminders sent, £20,105.50 in all. Harrowmere has said it pays on the 28th, so its mail only confirms the date.") ] },
    { on: "schedule", start: "Weekdays at 08:30", says: "No invoice was late", state: "empty", steps: [read("xero.accounting.invoices.list", "List invoices", { where: "status = AUTHORISED and due < today", page: 1 }, { invoices: [], page: 1, of: 1 }), say("Nothing is late today.")] },
    { on: "schedule", start: "Weekdays at 08:30", says: "Xero had ended the sign-in", state: "failed", steps: [read("xero.accounting.invoices.list", "List invoices", { where: "status = AUTHORISED and due < today", page: 1 }, { error: "invalid_grant" }, 240).with(2, { call: "xero.accounting.invoices.list", platform: "xero", title: "List invoices", effect: "read", send: { page: 1 }, got: { error: "invalid_grant" }, ms: 240, status: 401, state: "failed" }) as Beat, ["error", "Xero did not accept the sign-in. It ends when nobody uses it for 60 days. Sign in again and run this once more.", { state: "failed" }]] },
    { on: "message", start: "Maren Holt asked", person: "Maren Holt", says: "Told Maren who is late", steps: [ask("Who still owes us from November?"), read("xero.accounting.invoices.list", "List invoices", { where: "issued in 2026-11 and status = AUTHORISED" }, { invoices: LATE.slice(0, 2) }), say("Two: Pellwick Studios, £4,180.00, and Harrowmere Hotels, £12,650.00. Harrowmere has said it pays on the 28th.")] },
    { on: "message", start: "Idris Vane asked", person: "Idris Vane", says: "Idris said no to a letter before action", steps: [ask("Send Dunfell a letter before action."), read("xero.accounting.invoices.get", "Get an invoice", { number: "INV-2049" }, LATE[2]), rule("A letter before action needs 30 days and a director", "receivables", "receivables-policy.md, 6.4", "asked", { days: 13, amount: 960 }, "microsoft-graph.mail.messages.send"), yes("Send a letter before action to Dunfell & Sons?", "Directors", "Saskia Dunmore", "no"), say("Saskia said no: it is 13 days late, and the policy says 30. I have not written to them.")] },
  ],
  "supplier-bills": [
    { on: "event", start: "A bill arrived in NetSuite", says: "Approved a bill of £1,284.00 from Larkmoor Timber", steps: [read("netsuite.accounting.bills.list", "List bills", { status: "OPEN" }, { bills: [{ number: "LT-8841", supplier: "Larkmoor Timber", total: 1284, order: "PO-3307" }] }), read("netsuite.accounting.purchase-orders.get", "Get a purchase order", { number: "PO-3307" }, { number: "PO-3307", supplier: "Larkmoor Timber", total: 1284, received: true }), think("Bill, order and delivery agree to the penny."), rule("Bills up to £2,000 that match an order go through", "payables", "payables-policy.md, 4.2", "allowed", { total: 1284, order: 1284 }, "netsuite.accounting.bills.approve"), write("netsuite.accounting.bills.approve", "Approve a bill", "change", { number: "LT-8841" }, { number: "LT-8841", status: "APPROVED" }, { may: { go: "yes", from: "rules.books.payables", says: "The rule book lets it go ahead" } }), say("LT-8841 matches PO-3307 and is approved for the run on Friday.")] },
    { on: "event", start: "A bill arrived in NetSuite", says: "Held a bill that is £340 over its order", steps: [read("netsuite.accounting.bills.list", "List bills", { status: "OPEN" }, { bills: [{ number: "VF-220", supplier: "Vantry Fixings", total: 2190, order: "PO-3312" }] }), read("netsuite.accounting.purchase-orders.get", "Get a purchase order", { number: "PO-3312" }, { number: "PO-3312", total: 1850, received: true }), rule("A bill over its order by more than 2% is held", "payables", "payables-policy.md, 4.5", "stopped", { total: 2190, order: 1850, over: "18%" }, "netsuite.accounting.bills.approve"), write("slack.chat.messages.post", "Post a message", "send", { channel: "#purchasing", text: "Vantry Fixings billed £2,190.00 against an order of £1,850.00. Was something added?" }, { ok: true }, { may: { go: "yes", from: "platforms.slack.access.usual.send", says: "Messages to our own channels go ahead" } }), say("VF-220 is held and purchasing has been asked.")] },
    { on: "event", start: "A bill arrived in NetSuite", says: "NetSuite did not answer three times", state: "failed", steps: [read("netsuite.accounting.bills.list", "List bills", { status: "OPEN" }, { error: "Service unavailable" }, 30000).with(2, { call: "netsuite.accounting.bills.list", platform: "netsuite", title: "List bills", effect: "read", send: { status: "OPEN" }, got: { error: "Service unavailable" }, ms: 30000, status: 503, state: "failed" }) as Beat, ["error", "NetSuite answered 503 three times over 4 minutes. Nothing was changed. It is tried again at the next start.", { state: "failed" }]] },
  ],
  "ticket-triage": [
    { on: "event", start: "A ticket was opened", says: "Gave a water leak to Osei as urgent", steps: [read("zendesk.desk.tickets.get", "Get a ticket", { id: 48112 }, { id: 48112, from: "[email]", subject: "Water coming through the new roof light", text: "It started an hour ago and is dripping onto the counter." }), think("Water inside a building is urgent by the support policy, whatever the customer calls it."), write("zendesk.desk.tickets.change", "Change a ticket", "change", { id: 48112, priority: "urgent", assignee: "Osei Farrant" }, { id: 48112, priority: "urgent" }, { may: { go: "yes", from: "platforms.zendesk.access.records.Ticket.change", says: "Priority and owner go ahead" } }), write("slack.chat.messages.post", "Post a message", "send", { channel: "#support", text: "Osei, a leak at a roof light fitted on 3 December: ticket 48112." }, { ok: true }, { may: { go: "yes", from: "platforms.slack.access.usual.send", says: "Messages to our own channels go ahead" } })] },
    { on: "event", start: "A ticket was opened", says: "Handed a complaint to Osei", steps: [read("zendesk.desk.tickets.get", "Get a ticket", { id: 48097 }, { id: 48097, subject: "Third time I am writing", text: "Nobody rings back." }), think("They have written three times. This goes to a person."), ["hand over", "Osei Farrant took it over", { state: "done" }]] },
  ],
};
/** A plain scene for an agent nobody wrote one for: a look, a thought, a change. */
function plain(b: Blueprint, calls: (id: string) => Operation[], r: () => number): Scene {
  const p = b.platforms.map((x) => x.id), reads = calls(p[Math.floor(r() * p.length)]!).filter((o) => o.effect === "read"), writes = calls(p[Math.floor(r() * p.length)]!).filter((o) => o.effect === "change" || o.effect === "create" || o.effect === "send"), a = reads[Math.floor(r() * reads.length)], c = writes[Math.floor(r() * writes.length)], idle = r() < .14, bad = r() < .05;
  const steps: Beat[] = [...(a ? [read(a.id, a.title, { since: "yesterday", limit: 50 }, idle ? { found: 0 } : { found: 1 + Math.floor(r() * 9) }, 200 + r() * 900)] : []), think(idle ? "Nothing new since the last time." : "One of these needs something doing.")];
  if (bad) return { on: "schedule", start: "Every hour", says: `${a ? a.title : "The first call"} was refused`, state: "failed", steps: [...steps.slice(0, 1), ["error", "The platform answered 403: this account may not do that. Nothing was changed.", { state: "failed" }]] };
  if (idle || !c) return { on: "schedule", start: "Every hour", says: "Nothing new was found", state: "empty", steps };
  return { on: r() < .4 ? "message" : "event", start: r() < .4 ? `${PEOPLE[Math.floor(r() * 7)]!.name} asked` : "Something changed", ...(r() < .4 ? { person: PEOPLE[Math.floor(r() * 7)]!.name } : {}), says: `${c.title}: done`, steps: [...steps, write(c.id, c.title, c.effect, { id: Math.floor(r() * 9e4) + 1e4 }, { ok: true }, { may: { go: "yes", from: `platforms.${c.id.split(".")[0]}.access`, says: "This goes ahead" } }), say("Done.")] };
}

let made = 0;
/** One run as it would be kept, ending at `end`, or still to be played when `live`. */
export function runOf(b: Blueprint, at: number, calls: (id: string) => Operation[], r: () => number, version: string, scene?: Scene): RunFull {
  const own = SCENES[b.name], s = scene ?? (own ? own[r() < .5 ? 0 : Math.floor(r() * own.length)]! : plain(b, calls, r)); let t = at; const id = `r-${(++made).toString(36).padStart(4, "0")}`, steps: RunStep[] = [], changed: Changed[] = [];
  s.steps.forEach(([kind, says, more = {}], i) => { const ms = Math.round((more.ms ?? 300) * (.8 + r() * .5)); const step: RunStep = { id: `${id}-${i + 1}`, at: iso(t), kind, ...(says ? { says } : {}), ...more, ms }; if (step.asked) step.asked = { ...step.asked, at: iso(t + ms) }; if (step.rulings) step.rulings = step.rulings.map((x) => ({ ...x, at: iso(t) })); if (kind === "call") step.as = s.person ?? "Tarnbrook service account"; steps.push(step);
    if (kind === "call" && step.effect !== "read" && step.state === "done") changed.push({ id: `c-${id}-${i}`, run: id, version, at: iso(t), agent: b.name, platform: step.platform!, on: "live", effect: step.effect!, call: step.call!, what: whatOf(step), ...(step.as ? { as: step.as } : {}), ...(step.effect === "send" ? { cannot: "A message that has been sent cannot be called back." } : { undo: { call: step.call!, with: { undo: true }, says: `Put ${whatOf(step).toLowerCase()} back as it was` } }) });
    t += ms; });
  const count = steps.filter((x) => x.kind === "call"); return { id, agent: b.name, title: b.title, start: { on: s.on, says: s.start, ...(s.on === "message" && b.fronts[0] ? { front: b.fronts[0].id } : {}) }, ...(s.person ? { person: s.person } : {}), on: "live", state: s.state ?? "done", says: s.says, began: iso(at), ended: iso(t), calls: count.length, writes: count.filter((x) => x.effect !== "read" && x.state === "done").length, asked: steps.filter((x) => x.asked).length, tokens: { in: 2400 + Math.floor(r() * 9000), out: 180 + Math.floor(r() * 900), cached: 1800 + Math.floor(r() * 6000) }, model: "claude-sonnet-5-5", version, steps, changed };
}
const whatOf = (s: RunStep): string => { const x = s.send as Record<string, unknown> | undefined; return x?.subject ? `Mail to ${x.to}` : x?.channel ? `Message to ${x.channel}` : x?.number ? `${s.title} ${x.number}` : x?.id ? `${s.title} ${x.id}` : s.title ?? s.call ?? ""; };

export function waitingOf(now: number): Waiting[] {
  return [
    { kind: "yes", id: "w-1", agent: "invoice-chaser", title: "Invoice chaser", run: "r-live-1", since: iso(now - 11 * MIN), until: iso(now + 6 * HOUR), asker: "Weekdays at 08:30", who: "Finance", says: "Send 4 reminders, £20,105.50 in all", writes: REMINDERS.map((send) => ({ call: "microsoft-graph.mail.messages.send", title: "Send a message", platform: "microsoft-graph", effect: "send" as const, send })), because: [{ says: "Mail to more than 3 customers asks first", rule: "receivables-policy.md, 5.2" }], on: "live" },
    { kind: "yes", id: "w-2", agent: "supplier-bills", title: "Supplier bills", run: "r-live-2", since: iso(now - 42 * MIN), until: iso(now + 26 * HOUR), asker: "A bill arrived in NetSuite", who: "Directors", says: "Approve a bill of £12,400.00 from Larkmoor Timber", writes: [{ call: "netsuite.accounting.bills.approve", title: "Approve a bill", platform: "netsuite", effect: "money", send: { number: "LT-8862", supplier: "Larkmoor Timber", total: "£12,400.00", order: "PO-3318", pays: "2026-12-31", account: "Ends in 4471" }, from: { account: "the bill, page 2" } }], because: [{ says: "Bills over £10,000 need a director", rule: "payables-policy.md, 4.3" }, { says: "The bank account was read from the bill and is not the one on file", from: "LT-8862.pdf" }], on: "live" },
    { kind: "yes", id: "w-3", agent: "new-starters", title: "New starters", run: "r-live-3", since: iso(now - 3 * HOUR), asker: "Saskia Dunmore", who: "IT", says: "Set up Wren Abernale for 4 January", writes: [{ call: "okta.identity.users.create", title: "Create a user", platform: "okta", effect: "create", send: { name: "Wren Abernale", email: "wren@tarnbrook.example", starts: "2027-01-04", manager: "Tove Lindqvar" } }, { call: "okta.identity.groups.add", title: "Add somebody to a group", platform: "okta", effect: "access", send: { user: "wren@tarnbrook.example", groups: ["Workshop", "Drawings, read only"] } }], because: [{ says: "Giving access asks first" }], form: { laptop: { type: "choice", about: "Which laptop", choices: ["13 inch", "15 inch", "None"], required: true } as never }, on: "live" },
  ];
}

export function handedOf(now: number): HandedOver[] {
  const at = (min: number) => iso(now - min * MIN);
  return [{ kind: "handed", id: "h-1", agent: "ticket-triage", title: "Ticket triage", run: "r-handed-1", at: at(24), since: at(24), to: "Support", on: "live", conversation: "zendesk-48097", who: "Corin Ashby", about: "Third time I am writing",
    because: { kind: "topic", says: "It is a complaint" }, wants: { says: "Somebody to ring back about a stair that creaks since it was fitted", by: "model", words: "Nobody rings back. The third stair still creaks." },
    done: [{ id: "c-h1", run: "r-handed-1", version: "4", at: at(25), agent: "ticket-triage", platform: "zendesk", on: "live", effect: "change", call: "zendesk.desk.tickets.change", what: "Ticket 48097 is urgent and with Support", undo: { call: "zendesk.desk.tickets.change", with: { id: 48097, priority: "normal" }, says: "Set ticket 48097 back to normal" } }],
    tried: ["Looked for the fitting: staircase, 18 November, by Tove's team", "Looked for a visit already booked: none"], open: ["When somebody can go and look"],
    said: [{ by: "person", name: "Corin Ashby", at: at(27), text: "This is the third time I am writing. Nobody rings back. The third stair still creaks." }, { by: "agent", at: at(26), text: "I am sorry nobody rang. I can see your staircase was fitted on 18 November. I am passing this to a person in our support team now, with everything you have written." }, { by: "person", name: "Corin Ashby", at: at(25), text: "Fine. Before the new year please, we have family coming." }],
    state: "waiting", told: [{ who: "Support", where: { front: "slack", to: "#support" } as never, at: at(24) }], drafts: [{ id: "d-1", at: at(23), text: "Hello Corin, I have your three letters in front of me and I am sorry nobody rang. Tove's team can come on Tuesday 29 December in the morning to look at the stair. Does 9 o'clock suit you?" }] }];
}
