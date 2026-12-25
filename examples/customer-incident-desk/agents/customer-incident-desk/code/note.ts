import { at, deskOf, doc, iso, line, nowOf } from "./lib.ts";
import guard from "./private.ts";
export default function note(g: any) {
  const now = nowOf(g), i = g.input;
  const d = deskOf(g.steps.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  const when = i.happened ?? now;
  if (Number.isNaN(at(when))) return { stop: "Give the moment as 2026-06-15T08:40:00Z." };
  if (at(when) > at(now)) return { stop: "That moment has not come yet. The timeline holds what has happened." };
  const p = guard(g), what = p.clean(i.what);
  // Told by phone: what stood on the ticket only has been heard now.
  const desk = i.told_by_phone ? { ...d, unheard: undefined, back_told: d.stage === "working" ? undefined : d.back_told ?? iso(at(when)) } : undefined;
  return { stop: "", desk, what, taken: p.taken(), entry: doc(line(when, p.clean(i.source), `${i.corrects ? `CORRECTION of the entry of ${i.corrects}: ` : ""}${i.told_by_phone ? "The customer was told by phone. " : ""}${what}${at(now) - at(when) > 600000 ? ` (written down ${now})` : ""}`)) };
}
