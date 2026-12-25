// The one contact a return or a refund is for, and what stops it.
import { contactOf, list, put } from "./facts.ts";

export default function one({ input, steps }: any) {
  const c = list(steps.reg?.tickets).map(contactOf).find((x) => x.shipment === String(input.shipment ?? "").trim().toUpperCase()), no = (why: string) => ({ ok: false, why });
  if (!c) return no(`Shipment ${String(input.shipment ?? "").slice(0, 20)} is not in the register of this recall. Look at recall_status for the shipment numbers.`);
  if (input.for === undefined) return { ok: true, why: "", c };
  if (input.for === "return") {
    if (c.booked) return no(`A return is booked already for ${c.name}.`);
    if (!c.answered) return no(`${c.name} has not said how many they hold. Write down their answer first.`);
    if (!c.held) return no(`${c.name} holds none, so there is nothing to bring back.`);
  } else {
    if (c.kind !== "web") return no(`${c.name} is a shop. Shops are credited when the return comes in, not refunded.`);
    if (c.refunded) return no(`${c.name} has had the money back already.`);
  }
  return { ok: true, why: "", c, shop: c.kind === "shop", web: c.kind === "web", name: `name:#${c.order}`, order: `#${c.order}`, ticket: c.ticket, tags: put(c.tags, input.for === "return" ? { return_booked: true } : { refunded: true, answered: c.answered }) };
}
