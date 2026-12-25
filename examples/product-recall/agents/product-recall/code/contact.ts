// One shipment as the register keeps it. No address, mail or number goes into the register: they are read from NetSuite when they are used.
import { put } from "./facts.ts";
import { phoneOf } from "./words.ts";

export default function contact({ item, steps }: any) {
  const c = steps.cust ?? {}, name = c.companyName || [c.firstName, c.lastName].filter(Boolean).join(" ") || c.entityId || `Customer ${item.customer}`;
  // A web order carries its Shopify number, #1042, as the order's reference in NetSuite.
  const order = /^#\d+$/.test(String(steps.so?.otherRefNum ?? "")) ? String(steps.so.otherRefNum).slice(1) : "";
  return {
    subject: `Recall ${steps.n.batch}: ${name}`, name,
    tags: put(["recall_contact", order ? "web" : "shop"], { if: item.shipment, num: String(item.number ?? item.shipment).toLowerCase(), ns: item.customer, ...(order ? { ord: order } : {}), units: item.units, possible: !item.sure, no_mail: !c.email, no_phone: !phoneOf(c.phone) }),
    note: `${name} had ${item.units} of ${steps.n.batch} on shipment ${item.number}, sent ${item.shipped_on}.${item.sure ? "" : " The warehouse wrote down no batch for it, so it may be another batch. It is treated as this one."}${c.email ? "" : " No e-mail address in NetSuite."}${phoneOf(c.phone) ? "" : " No phone number in NetSuite."}`,
  };
}
