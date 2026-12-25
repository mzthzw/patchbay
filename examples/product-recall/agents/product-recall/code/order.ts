// The order in our online shop: which line it is, what was paid for it, and what can go back.
import { list, recallOf } from "./facts.ts";

export const found = (steps: any) => list(steps.o?.nodes).find((x: any) => x.name === steps.c.order);
export default function order({ steps }: any) {
  const r = recallOf(list(steps.m?.tickets)[0]), c = steps.c.c, o = steps.full, no = (why: string) => ({ ok: false, why });
  if (!o?.id) return no(`Our online shop has no order ${steps.c.order}. Look it up by hand before anything is paid or booked.`);
  const line = list(o.lineItems?.nodes).find((l: any) => String(l.sku ?? "").toUpperCase() === r.sku);
  if (!line) return no(`Order ${o.name} shows no ${r.sku}. Have a person open it before anything is paid or booked.`);
  const units = Math.min(c.units, Number(line.refundableQuantity ?? line.quantity) || 0), each = Number(line.discountedUnitPrice) || 0;
  // A discount on the whole order is not in the price of the line, so the line's share of it comes off: we pay back what was paid.
  const off = Number(o.cartDiscountAmount) || 0, rest = Number(o.subtotalPrice) || 0, share = off > 0 && rest > 0 ? rest / (rest + off) : 1;
  const paid = list(o.transactions).find((t: any) => ["SALE", "CAPTURE"].includes(t.kind) && t.status === "SUCCESS");
  const sent = list(steps.sent).flatMap((x: any) => list(x.f?.fulfillmentLineItems?.nodes)).find((l: any) => l.lineItem?.id === line.id);
  if (!units) return no(`Order ${o.name} has nothing left to pay back for ${r.sku}. Somebody has done it already.`);
  return { ok: true, why: "", id: o.id, line: line.id, units, amount: (Math.round(units * each * share * 100) / 100).toFixed(2), currency: o.currencyCode ?? "", payment: paid?.id ?? "", gateway: paid?.gateway ?? "", sent: sent?.id ?? "", back: Math.min(c.held, units) };
}
