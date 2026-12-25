import { deskOf, doc, line, nowOf } from "./lib.ts";
import guard from "./private.ts";
// Takes a restoration back. The first stretch keeps its end; a second one starts.
export default function again(g: any) {
  const i = g.input, now = nowOf(g), d = deskOf(g.steps.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (d.stage === "working") return { stop: `${i.incident} is open already.` };
  if (d.stage === "closed") return { stop: `${i.incident} is closed. Open a new record for the ticket the customer wrote.` };
  const since = i.never_back ? undefined : i.since ?? now;
  const p = guard(g), why = p.clean(i.why), source = p.clean(i.source), outages = since ? [...d.outages, { from: since }] : d.outages.map((o, n) => (n === d.outages.length - 1 ? { from: o.from } : o));
  return { stop: "", taken: p.taken(), desk: { ...d, stage: "working", outages, confirmed: undefined, back_told: undefined, next_update: now, page: undefined }, entry: doc(line(now, source, i.never_back ? `CORRECTION: it had not come back. ${why}` : `Down again since ${since}. ${why}`)) };
}
