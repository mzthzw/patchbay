import { contractOf, doc, dueAfter, languageOf, line, list, nowOf, plus, minutes } from "./lib.ts";
import guard from "./private.ts";
import type { Desk } from "./lib.ts";

// Everything the record starts with. With no contract to read, the strictest promise we make to anybody counts.
export default function open(g: any) {
  const s = g.steps, now = nowOf(g), t = s.ticket.ticket, u = s.person.user, o = s.firm?.organization ?? {};
  const already = list(s.same?.issues)[0]?.key;
  if (already) return { stop: `Ticket ${t.id} has a record already: ${already}. Go on with that one.` };
  if (["solved", "closed"].includes(t.status)) return { stop: `Ticket ${t.id} is ${t.status}. Ask the customer whether they are down now.` };
  const rows = list(s.found?.records), read = contractOf(rows.length === 1 ? rows[0] : null), c = read.contract;
  if (!g.input.without_contract && !c) return { stop: rows.length === 0 ? `${o.name ?? "This customer"} has no active service contract. Hand the ticket to normal support.` : `The contract could not be read in full (${rows.length !== 1 ? rows.length + " active contracts" : "no " + read.missing.join(", ")}). Open it again without the contract, and ask the account owner.` };
  if (c && !c.big) return { stop: `${o.name} is on the ${c.level} service level. The incident desk is for Platinum and Gold: hand the ticket to normal support.` };
  const first = c?.first ?? g.setting.strictest_first_reply, every = Math.min(c?.every ?? 30, g.setting.update_every), restore = c?.restore ?? g.setting.strictest_restore, cover = c?.cover ?? "";
  const reported = t.created_at, since = g.input.since ?? reported;
  const desk: Desk = {
    ticket: t.id, person: t.requester_id, who: u?.name ?? "", language: languageOf(u?.locale), account: String(o.external_id ?? ""), customer: o.name ?? "", service: g.input.service,
    contract: c, reported, first_due: dueAfter(reported, first, cover), restore_due: dueAfter(reported, restore, cover), next_update: dueAfter(reported, first, cover), updates: 0, stage: "working",
    outages: [{ from: since }], told: {},
  };
  if (c?.regulated) desk.reports = { first: { due: plus(now, 240) }, middle: { due: plus(now, 240 + 72 * 60) }, final: { due: plus(now, 30 * 1440) } };
  const p = guard(g), what = p.clean(g.input.what), taken = p.taken();
  const terms = c ? `Contract ${c.number}, ${c.level}: first reply ${c.first} minutes, updates every ${every} minutes, restore ${c.restore} minutes, cover ${c.cover}.` : `The contract could not be read. The strictest times count until it is: first reply ${first} minutes, updates every ${every}, restore ${restore}.`;
  return {
    stop: "", taken, desk, every, waited: minutes(reported, now), labels: ["customer-incident", `ticket-${t.id}`, `account-${desk.account || "unknown"}`, `service-${desk.service}`, `month-${desk.outages[0].from.slice(0, 7)}`],
    summary: `${desk.customer}: ${g.input.service} down`, about: doc(`${desk.customer} says ${g.input.service} is down (Zendesk ticket ${t.id}).\n${terms}\nThe comments below are the timeline. They are added to, never changed or taken away.`),
    entries: doc([line(since, "Customer, in Zendesk", `${desk.customer} was down from this moment, by their own account.`), line(reported, "Zendesk", `${desk.who} reported it: ${what}${taken ? ` (${taken})` : ""}`), line(now, "Incident desk", `Record opened. ${terms} First reply due ${desk.first_due}, restore due ${desk.restore_due}.`)].join("\n")),
    clocks: { first_reply_due: desk.first_due, updates_every_minutes: every, restore_due: desk.restore_due, contract: c ? "read" : "not read yet", reports: desk.reports ?? "none: not regulated" }, language: desk.language,
  };
}
