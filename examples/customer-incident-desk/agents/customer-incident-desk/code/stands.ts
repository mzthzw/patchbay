import { at, deskOf, iso, minutes, nowOf, plus } from "./lib.ts";
// Where an incident stands, for the flows: by the record, and never by what a model said of its own work.
export default function stands(g: any) {
  const d = deskOf(g.steps.issue), now = nowOf(g);
  if (!d) return { stage: "lost", ticket: 0, regulated: false, next: "" };
  const back = d.outages[d.outages.length - 1].to, [y, m] = d.outages[0].from.slice(0, 7).split("-").map(Number), r = d.reports ?? {};
  // The next report, and when it is written: some hours before it is due, so that legal has its two hours.
  const next = ["first", "middle", "final"].find((w) => r[w] && !r[w].sent) ?? "", ahead: Record<string, number> = { first: 120, middle: 480, final: 7200 };
  const from = next ? plus(r[next].due, -ahead[next]) : "";
  return {
    ticket: d.ticket, stage: d.stage, quiet_for_a_day: !!back && minutes(back, now) >= 1440, told_of_credit: !!d.credit?.told,
    month: d.outages[0].from.slice(0, 7), over_on: iso(Date.UTC(y, m, 1, 8)).slice(0, 10),
    regulated: !!d.reports, next, due: next ? r[next].due : "", write_from: from && at(from) < at(now) ? now : from,
  };
}
