import { doc, line, nowOf } from "./lib.ts";
export default function booked(g: any) {
  const s = g.steps, w = s.plan, decided = g.input.although_they_differ ?? s.settle?.why;
  return { desk: { ...w._desk, credit: { month: w.month, memo: w._ref } }, entry: doc(line(nowOf(g), "NetSuite", `Credit memo ${w._ref} ${w.there ? "is in NetSuite already and was missing here" : "booked"}: ${w.how}${w.they_differ && decided ? ` Datadog says ${w.monitoring_says}%. Our record counts: ${decided}` : ""}`)) };
}
