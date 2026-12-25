import { deskOf, doc, line, list, nowOf, pageIn, plus, raise } from "./lib.ts";
import guard from "./private.ts";
// Which rota answers for this, and whether somebody has been called already.
export function before(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue), i = g.input;
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (d.page) return { stop: `An engineer has been paged for ${i.incident} already. Use chase_engineer to see whether they answered.` };
  const exact = list(s.service?.services).filter((x) => x.name === d.service);
  if (exact.length !== 1) return { stop: `PagerDuty has ${exact.length} services named ${d.service}. Tell the incident lead: nobody has been paged.` };
  const on = list(s.duty?.oncalls).filter((o) => o.escalation_policy?.id === exact[0].escalation_policy?.id).sort((a, b) => a.escalation_level - b.escalation_level);
  const who = on[0]?.user?.summary ?? `whoever is on the ${d.service} rota`, c = guard(g), monitoring = c.clean(i.monitoring), r = raise(d, i.incident, d.service, now, who, c.clean(i.what), monitoring);
  return { stop: "", taken: c.taken(), monitoring, who, on_call: on.map((o) => ({ level: o.escalation_level, name: o.user?.summary })), event: r.event, key: r.page.key, since: plus(now, -5), desk: { ...d, raised: r.raised, page: r.page } };
}
export function after(g: any) {
  const s = g.steps, now = nowOf(g), d = s.plan.desk, p = pageIn(s.seek?.incidents, d.page), who = list(p?.assignments)[0]?.assignee?.summary ?? s.plan.who;
  return {
    who, shown: p ? "PagerDuty shows the incident." : "PagerDuty has taken the call and does not show the incident yet, so it is not known that anybody was called. The next round looks again.",
    desk: { ...d, page: { ...d.page, who, ...(p ? { id: p.id } : {}) } }, entry: doc(line(now, "PagerDuty", `${p ? `PagerDuty called out ${who}` : `PagerDuty was asked to call out ${who}`} for ${d.service} (${d.page.key}). Monitoring at that moment: ${s.plan.monitoring}`)),
  };
}
export default (g: any) => (g.steps.paged ? after(g) : before(g));
