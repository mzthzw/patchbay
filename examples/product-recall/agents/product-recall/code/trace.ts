// Who got it. Takes either NetSuite's answer to one query or the shipments opened one by one, and makes one list of both.
import { count, list, pick, put, tagsOf } from "./facts.ts";

export default function trace({ steps }: any) {
  const { batch } = steps.n, lot = list(steps.lot?.items)[0] ?? {}, item = String(lot.item?.id ?? lot.item ?? "");
  const found = new Map<string, any>();
  const add = (r: any) => { if (!(r.units > 0)) return; const had = found.get(r.shipment); if (had) { if (had.sure === r.sure) had.units += r.units; else if (r.sure) found.set(r.shipment, r); } else found.set(r.shipment, r); };
  for (const r of list(steps.rows?.items)) add({ shipment: String(r.shipment), number: r.number, shipped_on: r.shipped_on, customer: String(r.customer), sales_order: String(r.sales_order ?? ""), units: Math.abs(Number(r.units)) || 0, sure: String(r.batch ?? "").toUpperCase() === batch });
  for (const { s } of list(steps.walk)) if (s) for (const l of list(s.item?.items)) {
    if (item && String(l.item?.id ?? "") !== item) continue;
    const lots = list(l.inventoryDetail?.inventoryAssignment?.items), base = { shipment: String(s.id), number: s.tranId, shipped_on: s.tranDate, customer: String(s.entity?.id ?? ""), sales_order: String(s.createdFrom?.id ?? "") };
    if (!lots.length) add({ ...base, units: Number(l.quantity) || 0, sure: false });
    for (const a of lots) if (String(a.issueInventoryNumber?.refName ?? "").toUpperCase() === batch) add({ ...base, units: Number(a.quantity) || 0, sure: true });
  }
  const master = list(steps.m?.tickets)[0], had = new Map(list(steps.had?.tickets).map((t: any) => [pick(t, "if"), t]));
  const all = [...found.values()], fresh = all.filter((r) => !had.has(r.shipment));
  // One already in the register that this look did not find stays there: nobody is dropped from a recall by a second look.
  const shipped = all.reduce((n, r) => n + r.units, 0) + [...had.values()].filter((t: any) => !found.has(pick(t, "if"))).reduce((n: number, t: any) => n + count(t, "units"), 0);
  const people = had.size + fresh.length, made = count(master, "made");
  return {
    fresh, people, shipped, sure: all.filter((r) => r.sure).length, possible: all.filter((r) => !r.sure).map((r) => r.number),
    tags: put(tagsOf(master), { traced: true, contacts: people, shipped, trace_short: Number(steps.at?.left_out) > 0 }),
    left_out: Number(steps.at?.left_out) || 0, made, not_shipped: made - shipped,
  };
}
