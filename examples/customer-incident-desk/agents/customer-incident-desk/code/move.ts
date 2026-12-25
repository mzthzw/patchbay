import { deskOf, doc, line, list, nowOf, raise } from "./lib.ts";
import guard from "./private.ts";
// The team that can fix it is called out. The first team's incident stays theirs to resolve.
export default function move(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue), i = g.input;
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (!d.page) return { stop: `Nobody has been paged for ${i.incident} yet. Use page_engineer.` };
  if (d.service === i.service) return { stop: `The ${d.service} team has it already.` };
  const p = list(s.service?.services).filter((x) => x.name === i.service);
  if (p.length !== 1) return { stop: `PagerDuty has ${p.length} services named ${i.service}. Nothing was moved.` };
  const c = guard(g), why = c.clean(i.why), r = raise({ ...d, service: i.service }, i.incident, i.service, now, `the ${i.service} rota`, `Moved from the ${d.service} team: ${why}`, "Ask the incident desk for the last look at the monitors.");
  return { stop: "", taken: c.taken(), event: r.event, key: r.page.key, desk: { ...d, service: i.service, raised: r.raised, page: r.page }, entry: doc(line(now, "PagerDuty", `Moved from the ${d.service} rota to the ${i.service} rota. PagerDuty was asked to call it out (${r.page.key}): ${why}`)) };
}
