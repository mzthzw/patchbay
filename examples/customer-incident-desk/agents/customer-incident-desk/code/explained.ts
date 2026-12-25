import { doc, line, nowOf } from "./lib.ts";
import guard from "./private.ts";
// What the incident lead answered, in their own words: on the gaps, or on the cause.
export default function explained(g: any) {
  const s = g.steps, p = guard(g), says = s.cause ? `Cause: ${s.cause.cause} What we change: ${s.cause.changes}` : `On the gaps ${s.publish.plan.gap_text}: ${s.explain.what}`;
  return { entry: doc(line(nowOf(g), "Incident lead, asked by the incident desk", p.clean(says))), taken: p.taken() };
}
