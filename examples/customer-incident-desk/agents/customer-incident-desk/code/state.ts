import { deskOf, list, minutes, nowOf, plain, sinceOf } from "./lib.ts";
import guard from "./private.ts";
// Where an incident stands: a few parts for the steps that follow, and `shown` for whoever asks.
export default function state(g: any) {
  const d = deskOf(g.steps.issue), now = nowOf(g);
  if (!d) return { stop: `${g.input.incident} is not a customer incident of this desk.` };
  const p = guard(g), last = list(g.steps.notes?.comments).slice(0, 8).map((c) => p.clean(plain(c.body))), month = d.outages[0].from.slice(0, 7), [y, m] = month.split("-").map(Number);
  return {
    stop: "", ticket: d.ticket, person: d.person, latest: d.later ?? d.ticket, taken: p.taken(), account: d.account, service: d.service, page: d.page?.id ?? "", since: sinceOf(d.page), language: d.language, month, month_from: Date.UTC(y, m - 1, 1) / 1000, month_to: Math.min(Date.UTC(y, m, 1), new Date(now).getTime()) / 1000,
    shown: {
      customer: d.customer, person: d.who, language: d.language, service: d.service, stage: d.stage, down_for_minutes: d.stage === "working" ? minutes(d.outages[d.outages.length - 1].from, now) : 0, outages: d.outages,
      engineer: d.page ? { who: d.page.who, answered: d.page.acked ?? "not yet" } : "nobody paged", first_reply: { due: d.first_due, sent: !d.replied ? "not yet" : d.unheard && d.replied >= d.unheard ? `on the ticket ${d.replied}, and no mail reaches them` : d.replied }, no_mail_reaches_them_since: d.unheard, updates_sent: d.updates, next_update: d.next_update, restore_due: d.restore_due, contract: d.contract ? d.contract.level : "not read yet",
      public_notice: d.notice ? { ...d.notice, up: "only when communications close the task" } : "not asked for", reports: d.reports ?? "none: not regulated", credit: d.credit?.memo ? (d.credit.told ? `booked, and the customer was told ${d.credit.told}` : "booked, and the customer has not been told") : "not booked",
      told_it_is_back: d.stage === "working" ? undefined : d.back_told ?? "not yet", last_entries: last,
    },
  };
}
