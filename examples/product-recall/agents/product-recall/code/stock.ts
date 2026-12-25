// What is still on sale and still to be sent in the online shop.
import { list, recallOf } from "./facts.ts";

export default function stock({ steps }: any) {
  const r = recallOf(list(steps.m?.tickets)[0]), sku = (x: any) => String(x?.sku ?? "").toUpperCase() === r.sku;
  const ids = [...new Set(list(steps.v?.nodes).filter(sku).map((x: any) => x.product?.id).filter(Boolean))];
  const orders = list(steps.each).map((x: any) => x.o).filter((f: any) => list(f?.lineItems?.nodes).some((l: any) => sku(l) && (l.remainingQuantity ?? 1) > 0));
  // Only a hold this recall placed is ever let go. Somebody else's, for a payment or an address, stays.
  const ours = (f: any) => list(f.fulfillmentHolds).filter((h: any) => String(h.reasonNotes ?? "").includes(`Recall ${r.batch}`)).map((h: any) => h.id);
  return {
    products: ids.map((id) => ({ id })), none: ids.length === 0, hold: orders.filter((f: any) => ["OPEN", "SCHEDULED"].includes(f.status)).map((f: any) => ({ id: f.id })),
    held: orders.filter((f: any) => f.status === "ON_HOLD").map((f: any) => ({ id: f.id, holds: ours(f) })).filter((f: any) => f.holds.length),
    packing: orders.filter((f: any) => f.status === "IN_PROGRESS").map((f: any) => f.orderName ?? f.order?.name ?? f.id),
  };
}
