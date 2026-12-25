import { deskOf, doc, line, nowOf } from "./lib.ts";
import guard from "./private.ts";
export default function undo(g: any) {
  const d = deskOf(g.steps.issue), i = g.input;
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (!d.credit?.memo) return { stop: `No credit is booked for ${i.incident}.` };
  if (d.credit.told) return { stop: `${d.customer} was told of this credit on ${d.credit.told}. The finance director has to speak to them; it is not taken back here.` };
  return { stop: "", memo: d.credit.memo, desk: { ...d, credit: undefined }, entry: doc(line(nowOf(g), "NetSuite", `Credit memo ${d.credit.memo} taken back: ${guard(g).clean(i.why)}`)) };
}
