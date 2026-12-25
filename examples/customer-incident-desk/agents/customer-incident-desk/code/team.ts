import { deskOf, doc, line, list, nowOf, pageIn } from "./lib.ts";
import guard from "./private.ts";
export default function team(g: any) {
  const now = nowOf(g), i = g.input, s = g.steps, d = deskOf(s.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (!d.page) return { stop: `Nobody has been paged for ${i.incident} yet, so nobody would see it. Use page_engineer first.` };
  const p = pageIn(s.seek?.incidents, d.page);
  if (!p) return { stop: `PagerDuty does not show the incident for ${i.incident}, so nobody would see it. Tell the incident lead in Slack.` };
  // A status update goes to those who follow the incident, and to nobody else.
  const to = s.followers ? list(s.followers.subscribers).length : undefined;
  if (to === 0) return { stop: `Nobody follows the incident of ${i.incident} in PagerDuty, so nobody would hear it. Tell the incident lead in Slack.`, page: p.id };
  const c = guard(g), words = c.clean(i.words), who = to === undefined ? "those who follow it, whose number PagerDuty did not give" : `the ${to} who follow it`;
  const told = { ...d.told, ...(i.about === "restore time near" ? { near: now } : i.about === "restore time passed" ? { breached: now } : i.about === "no mail reaches them" ? { unreachable: d.stage } : {}) };
  return { stop: "", words, taken: c.taken(), to: who, page: p.id, desk: { ...d, told }, entry: doc(line(now, "Incident desk", `Status update in PagerDuty to ${who} (${i.about}): ${words}`)) };
}
