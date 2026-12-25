// Whether NetSuite has the credit now: it said so, or it had it before.
export default function took(g: any) {
  const s = g.steps, booked = !s.plan.stop && (s.plan.there || s.booked?.writeResponse?.status?.["@isSuccess"] === true);
  return { booked, why: booked ? "" : s.plan.stop || "NetSuite does not say that it took it." };
}
