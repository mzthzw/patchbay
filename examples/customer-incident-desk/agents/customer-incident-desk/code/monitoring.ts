import { at, iso, list, nowOf } from "./lib.ts";

// What our own monitoring says of one service, and how far that can be leaned on.
export default function monitoring(g: any) {
  const s = g.steps, now = nowOf(g), tag = `service:${g.input.service}`;
  const mine = list(s.monitors).filter((m) => list(m.tags).includes(tag));
  const bad = mine.filter((m) => ["Alert", "Warn"].includes(m.overall_state)), blind = mine.filter((m) => m.overall_state === "No Data");
  const quiet = list(s.quiet?.data).filter((d) => String(d.attributes?.scope ?? "").includes(tag) && d.attributes?.status === "active");
  const planned = quiet.filter((d) => d.attributes?.created && d.attributes?.schedule?.start && at(d.attributes.schedule.start) - at(d.attributes.created) >= 5 * 86400000);
  const changes = list(s.changes?.data).map((e) => ({ at: e.attributes?.timestamp ? iso(at(e.attributes.timestamp)) : "", what: String(e.attributes?.attributes?.title ?? e.attributes?.message ?? "").slice(0, 200) }));
  const pages = list(s.pages?.incidents).filter((p) => p.status !== "resolved" && p.service?.id === s.service?.services?.[0]?.id).map((p) => ({ id: p.id, title: p.title, status: p.status }));
  const others = list(s.others?.results).map((t) => t.id).filter((id) => id !== g.input.ticket);
  const verdict = !mine.length ? "blind" : planned.length ? "planned work" : bad.length ? "confirmed" : blind.length === mine.length ? "blind" : quiet.length ? "muted" : "not seen";
  const says: Record<string, string> = {
    confirmed: `Our monitoring agrees: ${bad.map((m) => m.name).join(", ")}.`,
    "planned work": "This service is in planned work that was announced at least five days before. Say so to the customer and still page the engineer.",
    muted: "The monitors are quiet because somebody muted them. That is not proof that all is well.",
    blind: "Our monitoring cannot see this service just now. That is not proof that all is well.",
    "not seen": "Our monitoring sees nothing wrong. The customer is still believed: page the engineer and say that the monitors are clear.",
  };
  return { looked: now, verdict, says: says[verdict], failing: bad.map((m) => ({ id: m.id, name: m.name, state: m.overall_state })), watched: mine.length, changes: changes.slice(0, 10), pages, other_tickets: others };
}
