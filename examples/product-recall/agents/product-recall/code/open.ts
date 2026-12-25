// Which class it is, by the table in the handbook, and what is written down when a recall is opened. `item` is the time now.
import { HAZARDS, CLASSES, SKU, hours, put, type Cls } from "./facts.ts";

export default function open({ input, steps, person, item }: any) {
  const h = HAZARDS[input.hazard];
  if (!SKU.test(String(input.sku ?? "").toUpperCase())) return { ok: false, why: `"${String(input.sku ?? "").slice(0, 30)}" is not one of our item codes. It looks like LP-ALM-340.` };
  if (!h) return { ok: false, why: "The hazard has to be one from the handbook's table." };
  // Somebody ill, or a cause nobody knows yet, makes it class 1 whatever the table says.
  const cls: Cls = input.ill === true ? 1 : h.cls, c = CLASSES[cls], n = steps.n;
  const tags = put([], { recall_master: true, batch: n.batch.toLowerCase(), class: cls, hazard: input.hazard, sku: String(input.sku).toUpperCase().toLowerCase(), made: Math.max(0, Math.round(Number(input.made) || 0)), illness: input.ill === true });
  return {
    ok: true, why: "", cls, tags, priority: c.priority, report_due: hours(String(item), c.report),
    subject: `RECALL ${n.batch}: ${input.product}`,
    note: `Recall opened by ${person?.name ?? "the recall desk"}. Batch ${n.batch}, item ${String(input.sku).toUpperCase()}, ${input.product}. Class ${cls}. ${h.name}.${input.ill === true ? " Somebody has been reported ill." : ""}\nWhat was found: ${String(input.found).slice(0, 1500)}\nUnits made: ${input.made}.`,
    post: `Recall opened: ${n.batch}, ${input.product}\nClass ${cls}. ${h.name}.${input.ill === true ? " Somebody has been reported ill." : ""}\nThe authority has to be told by ${hours(String(item), c.report).slice(0, 16).replace("T", " ")} UTC.\nWarehouse: put every unit of ${n.batch} in the locked cage now, count it, and give the count to the recall desk.`,
  };
}
