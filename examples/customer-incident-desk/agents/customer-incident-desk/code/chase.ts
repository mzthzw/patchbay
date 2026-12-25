import { deskOf, doc, line, list, minutes, nowOf, pageIn, raise } from "./lib.ts";
// Has the engineer answered? If not, and it has been long enough, who is next.
export default function chase(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue), i = g.input;
  if (!d?.page) return { stop: d ? `Nobody has been paged for ${i.incident} yet. Use page_engineer.` : `${i.incident} is not a customer incident of this desk.` };
  const page = d.page, p = pageIn(s.seek?.incidents, page), waited = minutes(page.at, now), long = waited >= g.setting.answer_within;
  const quiet = (now: string, says: string) => ({ stop: "", now, says, write: false });
  const write = (state: string, says: string, desk: any, entry: string, more: any = {}, when = now) => ({ stop: "", now: state, says, write: true, desk, entry: doc(line(when, "PagerDuty", entry)), ...more });
  if (!p) return long
    ? write("lost", `PagerDuty took the call ${waited} minutes ago and shows no incident for it, so nobody has been called. Phone the ${d.service} rota, and use page_engineer again.`, { ...d, page: undefined }, `The call ${page.key} never became an incident in PagerDuty. Nobody was called by it.`)
    : quiet("waiting", "PagerDuty has taken the call and does not show the incident yet.");
  const ack = list(p.acknowledgements)[0], who = list(p.assignments)[0]?.assignee?.summary ?? page.who ?? "Whoever is on call";
  if (p.status === "resolved") return quiet("resolved", "The engineer has marked it resolved in PagerDuty. Look at the monitoring, then use mark_restored.");
  if (p.status === "acknowledged" || ack) {
    const name = ack?.acknowledger?.summary ?? who, when = ack?.at ?? now;
    if (page.acked) return quiet("answered", `${name} is on it since ${page.acked}.`);
    return write("answered", `${name} answered.`, { ...d, page: { ...page, id: p.id, acked: when, who: name } }, `${name} answered the call.`, {}, when);
  }
  if (!long) return quiet("waiting", `${who} was called ${waited} minutes ago and has ${g.setting.answer_within - waited} minutes left to answer.`);
  if (page.level < g.setting.last_level) {
    const next = page.level + 1;
    return write("passed on", `${who} did not answer in ${waited} minutes. Passed to level ${next} of the rota.`, { ...d, page: { ...page, id: p.id, level: next, at: now, who: `level ${next} of the rota` } }, `${who} had not answered after ${waited} minutes. Passed to level ${next}.`, { raise: true, id: p.id, next });
  }
  if (!page.lead) {
    const r = raise(d, i.incident, g.setting.lead_service, now, "the incident lead", `Nobody on the ${d.service} rota has answered.`, "Ask the incident desk for the last look at the monitors.");
    return write("nobody", `Nobody on the ${d.service} rota has answered. PagerDuty was asked to call the incident lead in.`, { ...d, raised: r.raised, page: { ...r.page, lead: true } }, `Nobody on the ${d.service} rota answered. PagerDuty was asked to call the incident lead in (${r.page.key}).`, { lead: true, event: r.event, key: r.page.key });
  }
  return write("nobody at all", "Nobody has answered, the incident leads included. Somebody has to phone them now.", { ...d, page: { ...page, id: p.id, at: now } }, "Still no answer, the incident leads included. Asked for them to be phoned.");
}
