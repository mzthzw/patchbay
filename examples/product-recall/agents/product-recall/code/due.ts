// Whom to go after now, by the ladder in the handbook: written to and texted, then rung, then handed to a person. And the authority's clock.
import { CLASSES, hours, put } from "./facts.ts";
import { awake } from "./words.ts";

export default function due({ steps }: any) {
  const r = steps.t[0].r, cls = r.cls as 1 | 2 | 3, now = r.now, late = (r.all ?? []).filter((c: any) => c.told && !c.answered && !c.handed && c.due && Date.parse(c.due) <= Date.parse(now));
  // With no number to ring there is nothing left to try, so a person has it now and not two hours later.
  const way = (c: any) => (c.tries === 0 ? "again" : c.tries === 1 && cls < 3 && !c.no_phone ? "ring" : "person"), may = cls === 1 || awake(now);
  // At night a class 2 or 3 is neither rung nor texted: whoever could only be reached that way is left for the morning, uncounted.
  const holds = (c: any) => !may && (way(c) === "ring" || (way(c) === "again" && c.no_mail));
  const people = late.filter((c: any) => way(c) === "person"), left = (Date.parse(r.report_due) - Date.parse(now)) / 3600_000, tags: string[] = r.report_tags;
  const report = r.reported || !r.report_due || Number.isNaN(left) ? "" : left <= 0 && !tags.includes("escalated") ? "late" : left > 0 && left <= Math.max(1, CLASSES[cls].report / 4) && !tags.includes("reminded") ? "soon" : "";
  return {
    go: late.filter((c: any) => way(c) !== "person" && !holds(c)).map((c: any) => ({ ...c, way: way(c) })), waits: late.filter(holds).length, night: !may,
    people: people.map((c: any) => ({ ...c, tags: put(c.tags, { tries: c.tries + 1, handed_over: true }) })), names: people.map((c: any) => c.name), any: people.length > 0,
    next: hours(now, CLASSES[cls].answer), report, report_tags: [...tags, report === "late" ? "escalated" : "reminded"],
    post: `Recall ${r.batch}\nThese have not answered anything we sent. Somebody from shop accounts or customer care has to ring or go today: ${people.map((c: any) => `${c.name} (shipment ${c.shipment}, ${c.units} units)`).join(", ")}.`,
    said: r.reported ? "The authority has been told." : report === "late" || left <= 0 ? `The report to the authority on recall ${r.batch} was due at ${r.report_due} and no reference has been written down. File it on the portal now, or ring the authority's incident line if the portal is down.` : `The report to the authority on recall ${r.batch} is due at ${r.report_due}. It has not been filed.`,
  };
}
