import { at, CAUSE, deadMail, deskOf, doc, dueAfter, figures, INSIDE, line, list, minutes, MONEY, nowOf, plus, reads } from "./lib.ts";
import guard from "./private.ts";
// Whether these words may go to the customer, and what the record says once they have.
export default function write(g: any) {
  const s = g.steps, i = g.input, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  const t = s.ticket.ticket, theirs = d.language === "English" ? i.english : i.theirs ?? "", every = Math.min(d.contract?.every ?? 30, g.setting.update_every);
  // A credit is booked weeks after the incident was closed, and by then Zendesk has closed the ticket for good: it goes on one that follows it.
  const credit = i.kind === "credit", shut = t.status === "closed";
  if (d.stage === "closed" && !credit) return { stop: `${i.incident} is closed.` };
  if (shut && !credit) return { stop: `Ticket ${t.id} is closed in Zendesk, so nothing can be written on it. Phone ${d.who} and open a new ticket.` };
  if (d.language !== "English" && !theirs) return { stop: `${d.who} reads ${d.language}. Give the same words in ${d.language} as theirs.` };
  const seems = reads(theirs);
  if (seems && seems !== d.language) return { stop: `${d.who} reads ${d.language}, and these words read as ${seems}. Nothing was sent.` };
  const lost = figures(i.english).filter((n) => !figures(theirs).includes(n));
  if (lost.length) return { stop: `The English says ${lost.join(", ")} and the ${d.language} does not. Nothing was sent.` };
  const all = `${i.english}\n${theirs}`, patient = guard(g).refuse(i.english, theirs);
  if (patient) return { stop: patient };
  if (INSIDE.test(all)) return { stop: "These words carry an address or a number of our own systems. Take it out." };
  if (MONEY.test(all) && !credit) return { stop: "An update never speaks of credits, refunds, liability or money. Take it out, and say that the account manager will be in touch after the incident if they asked." };
  if (credit && !d.credit?.memo) return { stop: "No credit has been booked for this incident, so none is mentioned to the customer." };
  if (credit && d.credit?.told) return { stop: `${d.customer} was told of this credit ${d.credit.told}.` };
  if (i.kind === "restored" && d.stage !== "restored") return { stop: "The record does not say it is restored. Use mark_restored first." };
  const last = list(s.words?.comments).filter((c) => c.public && c.author_id !== d.person).map((c) => c.created_at).sort().pop();
  if (i.kind === "update" && last && minutes(last, now) < 10) return { stop: `${d.customer} was written to ${minutes(last, now)} minutes ago. The next update is due ${d.next_update}.` };
  const risky = CAUSE.test(i.english) || i.says_cause_or_time === true;
  const first = !credit && !d.replied, next = credit ? d.next_update : d.stage === "restored" ? plus(now, 24 * 60) : dueAfter(now, every, d.contract?.cover ?? "");
  const late = !credit && (first ? at(now) > at(d.first_due) : at(now) > at(d.next_update) + 60000);
  const lost_mail = deadMail(s), unheard = lost_mail ? d.unheard ?? now : undefined;
  const desk = credit ? { ...d, unheard, credit: { ...d.credit!, told: lost_mail ? undefined : now } } : { ...d, unheard, replied: d.replied ?? now, updates: d.updates + 1, next_update: next, back_told: i.kind === "restored" && !lost_mail ? now : d.back_told };
  const what = credit ? "Word of the credit" : first ? "First reply" : i.kind === "restored" ? "Restored notice" : `Update ${desk.updates}`;
  return {
    stop: "", theirs, foreign: d.language !== "English", kind: credit ? "credit" : risky ? "cause or time" : "plain", regulated: d.contract?.regulated ?? true, first, late, next: credit ? undefined : next, desk, requester: d.who,
    fresh: shut ? { via_followup_source_id: t.id, requester_id: d.person, subject: String(t.subject ?? d.service), status: "solved", comment: { body: theirs, public: true }, metadata: { custom: { kind: "credit", regulated: d.contract?.regulated ?? true, incident: i.incident } } } : null,
    reached: lost_mail ? `Zendesk cannot deliver mail to ${d.who}. It stands on the ticket and they have not been told: phone them.` : "yes, as far as Zendesk knows",
    says: `${what} ${lost_mail ? `put on the ticket, but Zendesk cannot deliver mail to ${d.who}` : `sent to ${d.who} in ${d.language}`}${late ? `, late: it was due ${first ? d.first_due : d.next_update}` : ""}. In English: ${i.english}`,
  };
}
