import { deadMail, deskOf, doc, line, list, nowOf, reads, MONEY } from "./lib.ts";
import guard from "./private.ts";
export default function reporting(g: any) {
  const s = g.steps, i = g.input, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (!d.contract?.regulated || !d.reports) return { stop: `${d.customer} is not a regulated customer by its contract, so no report is owed.` };
  if (d.reports[i.which].sent) return { stop: `The ${i.which} report went ${d.reports[i.which].sent}.` };
  if (i.which === "middle" && !d.reports.first.sent) return { stop: "The first report has to go before the middle one." };
  if (i.which === "final" && (d.stage === "working" || !d.reports.middle.sent)) return { stop: "The final report goes after the middle one and after it is over." };
  const page = list(s.pages?.results).find((p) => p.title === `Timeline ${i.incident}`);
  if (!page) return { stop: "Publish the timeline first. The report leans on it." };
  if (MONEY.test(i.english)) return { stop: "A report never speaks of credits, liability or money." };
  const theirs = d.language === "English" ? i.english : i.theirs ?? "", seems = reads(theirs);
  if (!theirs || (seems && seems !== d.language)) return { stop: `${d.who} reads ${d.language}. Give the report in ${d.language} as theirs.` };
  if (deadMail(s)) return { stop: `Zendesk cannot deliver mail to ${d.who}, so the report would reach nobody. Nothing was sent. Legal has to send it another way.` };
  const patient = guard(g).refuse(i.english, theirs), t = s.ticket.ticket;
  if (patient) return { stop: patient };
  // The final report is due a month on, when Zendesk has closed the ticket for good. It goes on one that follows it.
  const fresh = t.status === "closed" ? { via_followup_source_id: t.id, requester_id: d.person, subject: String(t.subject ?? d.service), status: "solved", comment: { body: theirs, public: true }, metadata: { custom: { kind: "report", regulated: true, incident: i.incident } } } : null;
  return { stop: "", theirs, fresh, desk: { ...d, reports: { ...d.reports, [i.which]: { ...d.reports[i.which], sent: now } } }, late: now > d.reports[i.which].due, says: `The ${i.which} report for ${d.contract.regulator || "the regulator"} sent to ${d.who}, due ${d.reports[i.which].due}. It had the yes the policy asks for. In English: ${i.english}` };
}
