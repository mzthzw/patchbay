// Plays the guide from the invoice chaser until src/guide is here. Same shapes, made-up answers.
import { fileURLToPath } from "node:url";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { Ask, Plan, Where } from "../../src/guide/types.ts";
import type { StepId } from "../../src/server/api.ts";
import { known } from "./calls.ts";
import { call as callOf, shelf } from "./shelf.ts";
import { listed } from "./list.ts";
import { chaser, parts, toolFor } from "./session.ts";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
type Sure = "said" | "likely" | "guess";
const late = (job: string) => /invoice|late|overdue|owe|paid|paying|debt/i.test(job);
const name = (id: string) => known(id)?.name ?? id;
const action = (call: string, why: string, sure: Sure = "likely"): Plan["actions"][number] => { const platform = call.split(".")[0]!, op = callOf(known, call); return { id: `actions.${call}`, says: op?.title ?? call, why, sure, call, platform, effect: op?.effect ?? "read" }; };

export function plan(b: Blueprint): Plan {
  const job = b.job, base = { title: b.title, job, asked: job, instructions: "", settings: {}, asks: [] as Ask[], which: [], unplaced: job.split(/(?<=[.!?])\s+/).slice(1).map((words) => ({ words: words.replace(/[.!?]+$/, ""), why: "No start, action or rule came of this" })) };
  if (!late(job)) {
    const said = listed(REPO).filter((p) => new RegExp(`\\b${p.name.replace(/[^\w ]/g, ".")}\\b`, "i").test(job)).slice(0, 4).map((p) => p.id), first = said.length ? said : ["zendesk"], reads = first.flatMap((id) => shelf(known).calls(id).filter((o) => o.effect === "read" && o.id.endsWith(".list")).slice(0, 2).map((o) => action(o.id, "Finds what the job is about")));
    const full: Plan = { ...base, starts: [{ id: "starts.message", says: "When someone writes", why: "The job names no time", sure: "likely", start: { on: "message" } }], platforms: [...first.map((id) => ({ id: `platforms.${id}`, platform: id, name: name(id), says: name(id), why: said.length ? "The job names it" : "Holds this kind of work for most firms", sure: said.length ? "said" as const : "guess" as const })), ...(first.includes("slack") ? [] : [{ id: "platforms.slack", platform: "slack", name: "Slack", says: "Slack", why: "To tell a person when something is odd", sure: "guess" as const }])], actions: reads, knowledge: [], rules: [{ id: "rules.ask", says: "Anything but a read waits for a yes", why: "Usual until you say otherwise", sure: "likely" }], fronts: [{ id: "fronts.web", says: "A web page", why: "Works for everyone from the first day", sure: "likely", front: { id: "web" } }], cannot: [] };
    full.asks = asks({ ...b, ...patchOf(full, []) }); return full;
  }
  const out: Plan = {
    ...base, title: "Invoice chaser", job: "Find customers who are late paying, check what has been agreed with them, and send each one a reminder with a way to pay.", instructions: chaser.instructions,
    platforms: [
      { id: "platforms.xero", platform: "xero", name: "Xero", says: "Xero", why: /xero/i.test(job) ? "The job names it" : "Holds the invoices and who owes them", sure: /xero/i.test(job) ? "said" : "likely" },
      { id: "platforms.microsoft-graph", platform: "microsoft-graph", name: "Microsoft 365", says: "Microsoft 365", why: "Sends each reminder from a person's own mailbox", sure: "likely" },
      { id: "platforms.hubspot", platform: "hubspot", name: "HubSpot", says: "HubSpot", why: "Where an agreement with a customer may be noted", sure: "guess" },
      { id: "platforms.stripe", platform: "stripe", name: "Stripe", says: "Stripe", why: "Makes a link the customer can pay with", sure: "guess" },
    ],
    actions: [action("xero.accounting.invoices.list", "Finds what is past its date"), action("xero.accounting.contacts.get", "Says who to write to"), action("microsoft-graph.me.send-mail", "The reminder itself"), action("hubspot.notes.search", "Shows a later date if one was agreed", "guess"), action("hubspot.notes.create", "Leaves a note that a reminder went out", "guess"), action("stripe.payment-links.create", "The way to pay", "guess")],
    knowledge: [{ id: "knowledge.payment-terms", base: "payment-terms", says: "Your payment terms", why: "So it can say why an invoice is late", sure: "guess" }],
    rules: [{ id: "rules.ask", says: "Every reminder waits for a yes", why: "They go to customers", sure: "likely" }, { id: "rules.agreed", says: "Leave alone anyone with a later date agreed", why: "The job says to check first", sure: "said" }, { id: "rules.void", says: "Never void or delete an invoice", why: "Nothing in the job needs it", sure: "likely", set: { never: ["Never void an invoice."] } }],
    flow: [{ id: "flow.list", says: "List what is late", why: "Each weekday morning", sure: "likely" }, { id: "flow.check", says: "Check each customer for an agreement", why: "Before anything is written", sure: "said" }, { id: "flow.write", says: "Write the reminders and wait for a yes", why: "All of them on one page", sure: "likely" }, { id: "flow.again", says: "Look again after seven days", why: "A second, firmer reminder if it is still unpaid", sure: "guess" }],
    fronts: [{ id: "fronts.teams", says: "Microsoft Teams", why: "You send mail from Microsoft already", sure: "likely", front: { id: "teams" } }, { id: "fronts.email", says: "Email", why: "Customers may write back", sure: "guess", front: { id: "email" } }],
    host: { id: "host", says: "Azure Container Apps", why: "Next to Teams, and asleep when idle", sure: "likely", host: { id: "azure-container-apps", region: "uksouth" } },
    starts: [{ id: "starts.schedule", says: "Weekdays at 08:30", why: "Before people start writing back", sure: "likely", start: chaser.starts[0]! }, { id: "starts.message", says: "When someone writes", why: "So it can be asked", sure: "likely", start: { on: "message" } }],
    cannot: [{ what: "Know that a customer has seen the reminder", why: "Mail sent through Microsoft 365 gives no sign that it was read.", instead: "It looks for a reply and for the payment." }],
  };
  out.asks = asks({ ...b, ...patchOf(out, out.platforms.filter((p) => p.sure === "guess").map((p) => p.id)) }); return out;
}
/** The plan as a merge patch, less what was taken off. */
export function patchOf(p: Plan, without: string[]): Partial<Blueprint> {
  const on = (x: { id: string }) => !without.includes(x.id), has = new Set(p.platforms.filter(on).map((x) => x.platform));
  return { title: p.title, job: p.job, ...(p.instructions ? { instructions: p.instructions } : {}), starts: p.starts.filter(on).map((s) => s.start), platforms: p.platforms.filter(on).map((x) => ({ id: x.platform, as: x.platform === "microsoft-graph" ? "person" : "service", auth: "oauth-code" })), tools: p.actions.filter((a) => on(a) && has.has(a.platform)).map((a) => chaser.tools.find((t) => t.steps.some((s) => "call" in s && s.call === a.call)) ?? toolFor(a.call)).filter((t, i, all) => all.findIndex((o) => o.name === t.name) === i), fronts: p.fronts.filter(on).map((f) => f.front), host: p.host && on(p.host) ? p.host.host : { id: "local" }, rules: { ask: { read: "never", create: "always", change: "always", send: "always", money: "always", delete: "always", access: "always" }, ...(p.rules.some((r) => r.id === "rules.void" && on(r)) ? { never: ["Never void an invoice."] } : {}) } };
}

interface Kept { by: "person" | "guide" | "known"; value: unknown; why?: string }
export type Settled = Map<string, Kept>;
interface Q extends Omit<Ask, "level"> { level?: Ask["level"]; does?: (b: Blueprint, v: any) => Partial<Blueprint>; did: (v: any) => string }
function questions(b: Blueprint): Q[] {
  const has = (id: string) => b.platforms.some((p) => p.id === id), sends = b.tools.some((t) => t.name === "send_reminder"), all: (Q | false)[] = [
    late(b.job) && { id: "starts.late", step: "job", ask: "How late should an invoice be before it is chased?", why: "It picks up nothing younger than this.", kind: "one", choices: [{ id: "7", label: "Seven days", about: "Payments often land a few days after the date" }, { id: "1", label: "The day after" }, { id: "14", label: "Fourteen days" }], other: "Another number of days", pick: { value: "7", why: "Most late payments arrive within the week." }, before: "try", did: (v) => `Chases invoices ${v === "1" ? "from the day after they are due" : `more than ${({ 7: "seven", 14: "fourteen" } as Record<string, string>)[v] ?? v} days late`}` },
    has("xero") && { id: "actions.part-paid", step: "actions", ask: "What about invoices that are part paid?", why: "Xero marks them as open, so they come up with the rest.", kind: "one", choices: [{ id: "rest", label: "Remind them of what is left", leads: "The message names both amounts" }, { id: "skip", label: "Leave them for a person" }], pick: { value: "rest", why: "The amount still owed is on the invoice." }, before: "try", did: (v) => v === "rest" ? "Reminds part payers of what is left" : "Leaves part paid invoices to a person" },
    has("xero") && { id: "xero.connect", step: "connect", ask: "How should Xero be tested?", why: "It works on made-up invoices until it is signed in to a real account.", kind: "one", choices: [{ id: "practice", label: "Without a login", about: "Made-up invoices that behave as Xero does", logo: "xero" }, { id: "signin", label: "Sign in to Xero", about: "Your own invoices, read only until you say so", logo: "xero" }], pick: { value: "practice", why: "Nothing to set up, and it can be changed at any time." }, before: "try", did: (v) => v === "practice" ? "Xero is tested without a login" : "Xero is to be signed in to" },
    late(b.job) && { id: "knowledge.terms", step: "knowledge", ask: "What are your payment terms?", why: "It quotes them when a customer asks why an invoice is late.", kind: "words", long: true, like: "Thirty days from the invoice date. Two per cent a month after sixty.", pick: { value: "Thirty days from the date on the invoice.", why: "Taken from the due dates in most invoices." }, before: "write", does: (x, v) => ({ instructions: `${x.instructions.replace(/\n\nPayment terms:.*$/s, "")}\n\nPayment terms: ${v}` }), did: () => "Payment terms are written down" },
    sends && { id: "rules.send", step: "rules", ask: "Should each reminder wait for your yes?", why: "They go to customers in your name.", kind: "yes/no", choices: [{ id: "yes", label: "Yes, show me first", about: "All of the morning's reminders on one page" }, { id: "no", label: "No, send them", about: "You see what went out afterwards" }], pick: { value: true, why: "Start with a yes and take it off once you trust it." }, before: "try", does: (x, v) => ({ rules: { ...x.rules, ask: { ...x.rules.ask, send: v ? "always" : "never" } } }), did: (v) => v ? "Reminders wait for your yes" : "Reminders are sent without asking" },
    sends && { id: "rules.tone", step: "rules", ask: "How firm should it be as time goes on?", why: "The words change with how late the invoice is.", kind: "table", columns: [{ name: "days", label: "Days late", type: "number" }, { name: "tone", label: "Tone", type: "choice", choices: ["Friendly", "Plain", "Firm"] }, { name: "says", label: "It says", type: "text" }], pick: { value: [{ days: 7, tone: "Friendly", says: "It may have slipped past you" }, { days: 21, tone: "Plain", says: "This is now three weeks late" }, { days: 45, tone: "Firm", says: "We need a date from you" }], why: "Three steps cover nearly all late payers." }, before: "write", did: (v) => `${(v as unknown[]).length} tones, by how late it is` },
    { id: "fronts", step: "front", ask: "Where should people talk to it?", why: "It can be in more than one place.", kind: "many", choices: ["teams", "slack", "email", "web"].map((id) => { const f = parts.fronts.find((x) => x.id === id)!; return { id, label: f.name, about: f.needs[0] ?? f.does, logo: id }; }), pick: { value: b.fronts.length ? b.fronts.map((f) => f.id) : ["web"], why: b.fronts.length ? "As in the plan." : "A web page needs nothing set up first." }, before: "write", does: (_, v) => ({ fronts: (v as string[]).map((id) => ({ id: id as "web" })) }), did: (v) => `People meet it in ${(v as string[]).map((id) => parts.fronts.find((f) => f.id === id)?.name ?? id).join(" and ")}` },
    { id: "host", step: "host", ask: "Where should it run?", why: "It can be moved later without changing anything else.", kind: "one", choices: ["azure-container-apps", "aws-lambda", "gcp-cloud-run", "local"].map((id) => { const h = parts.hosts.find((x) => x.id === id)!; return { id, label: h.name, about: h.does, ...(h.cost ? { leads: h.cost } : {}), logo: id }; }), pick: { value: b.host.id === "local" && b.fronts.some((f) => f.id === "teams") ? "azure-container-apps" : b.host.id, why: b.host.id === "azure-container-apps" ? "Next to Teams, and asleep when idle." : "Costs nothing while you try it." }, before: "write", does: (_, v) => ({ host: { id: v, ...(v === "azure-container-apps" ? { region: "uksouth" } : {}) } }), did: (v) => v === "local" ? "Runs on this machine" : `Runs on ${parts.hosts.find((h) => h.id === v)?.name ?? v}` },
  ];
  return all.filter((q) => !!q);
}
const bare = ({ does: _, did: __, ...a }: Q): Ask => ({ level: "basic", ...a });
function asks(b: Blueprint): Ask[] { return questions(b as Blueprint).map(bare); }
const ORDER: StepId[] = ["job", "platforms", "actions", "connect", "knowledge", "rules", "flow", "front", "host", "try", "write"];

export function where(b: Blueprint, s: Settled, step?: string): Where {
  const all = questions(b), open = b.platforms.length ? all.filter((q) => !s.has(q.id)) : [], next = open.find((q) => q.step === step) ?? open[0];
  const settled: Where["settled"] = [...(b.job && b.platforms.length ? [{ ask: { id: "job", step: "job" as const, ask: "What is the job?", why: "Everything else follows from it.", kind: "words" as const, long: true, before: "try" as const, level: "basic" as const }, value: b.job, by: "known" as const, did: "What it is for", why: "From your first sentence." }] : []), ...[...s].map(([id, k]) => { const q = all.find((x) => x.id === id); return q ? { ask: bare(q), value: k.value, by: k.by, did: q.did(k.value), ...(k.why ? { why: k.why } : {}) } : null; }).filter((x) => x !== null)];
  return { agent: b.name, steps: ORDER.map((id) => { const left = open.filter((q) => q.step === id).length; return { step: id, left, state: next?.step === id ? "now" : left ? "later" : all.some((q) => q.step === id) || id === "platforms" ? "done" : "not needed" }; }), ...(next ? { next: bare(next) } : {}), also: [], settled, works: s.size ? ["Answers in the practice window", ...(b.tools.some((t) => t.name === "find_overdue") ? ["Lists late invoices"] : [])] : [], left: open.length, problems: [] };
}
/** What an answer changes, and what was decided. */
export function answer(b: Blueprint, s: Settled, body: { ask: string; value?: unknown; decide?: boolean }): { patch: Record<string, unknown>; did: string[] } | string {
  if (body.ask === "job") return { patch: { job: body.value }, did: ["What it is for"] };
  let now = b; const did: string[] = [], one = (q: Q) => { const value = body.decide ? q.pick?.value : body.value, patch = q.does?.(now, value) ?? {}; now = { ...now, ...patch }; s.set(q.id, { by: body.decide ? "guide" : "person", value, ...(body.decide && q.pick ? { why: q.pick.why } : {}) }); did.push(q.did(value)); return patch; };
  if (body.ask === "all") return { patch: Object.assign({}, ...questions(b).filter((q) => !s.has(q.id)).map(one)), did };
  const q = questions(b).find((x) => x.id === body.ask); if (!q) return `No question named ${body.ask}`; return { patch: one(q) as Record<string, unknown>, did };
}
