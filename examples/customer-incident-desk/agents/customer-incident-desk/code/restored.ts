import { at, deskOf, doc, groupsOf, iso, line, list, minutes, nowOf } from "./lib.ts";
import guard from "./private.ts";
export default function restored(g: any) {
  const s = g.steps, i = g.input, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (d.stage !== "working") return { stop: `${i.incident} is ${d.stage} already.` };
  if (Number.isNaN(at(i.restored_at)) || at(i.restored_at) > at(now) || at(i.restored_at) < at(d.outages[d.outages.length - 1].from)) return { stop: "The moment it came back has to lie between the start of the outage and now." };
  if (i.without_monitoring && !groupsOf(g.person).includes("incident-leads")) return { stop: "Only an incident lead can say it is restored when the monitoring cannot be read." };
  const tag = `service:${d.service}`, mine = list(s.monitors).filter((m) => list(m.tags).includes(tag)), bad = mine.filter((m) => m.overall_state !== "OK");
  if (!mine.length && !i.without_monitoring) return { stop: `Datadog has no monitor for ${d.service}, so it does not say that it is back. An incident lead has to say so, without the monitoring.` };
  if (bad.length) return { stop: `It is not over: ${bad.map((m) => `${m.name} is at ${m.overall_state}`).join(", ")}. Nothing was changed.` };
  const p = guard(g), how = p.clean(i.how_we_know), when = iso(at(i.restored_at)), outages = d.outages.map((o, n) => (n === d.outages.length - 1 ? { ...o, to: when } : o)), took = minutes(outages[outages.length - 1].from, when), over = at(when) > at(d.restore_due);
  return { stop: "", taken: p.taken(), minutes: took, kept: !over, restore_due: d.restore_due, desk: { ...d, stage: "restored", outages, next_update: now }, entry: doc(line(when, i.without_monitoring ? `Incident lead ${g.person?.name}` : "Datadog", `Service back after ${took} minutes. ${how}. Restore was due ${d.restore_due}: ${over ? "missed" : "kept"}.`)) };
}
