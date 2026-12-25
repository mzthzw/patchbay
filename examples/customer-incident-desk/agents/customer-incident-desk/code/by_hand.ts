import { deskOf, doc, line, nowOf } from "./lib.ts";
// Somebody did it themselves and said so. The record holds that, and that it is their word.
export default function byHand(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue)!, which = s.check?.at.next;
  if (which) return { desk: { ...d, reports: { ...d.reports, [which]: { ...d.reports![which], sent: now } } }, entry: doc(line(now, "Legal, asked by the incident desk", `The ${which} report for ${d.contract?.regulator || "the regulator"} was sent by hand. The desk has not seen it.`)) };
  return { desk: { ...d, credit: { ...d.credit!, told: now } }, entry: doc(line(now, "Account owner, asked by the incident desk", "The customer was told of the credit by hand. The desk has not seen it.")) };
}
