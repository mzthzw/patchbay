// The names a recall goes by in each platform, and whether what was given can be a batch at all.
import { batchOf } from "./facts.ts";

export default function names({ input }: any) {
  const batch = batchOf(input.batch);
  if (!batch) return { ok: false, why: `"${String(input.batch ?? "").slice(0, 30)}" is not a batch code of ours. It is one letter, five figures and one letter, as printed on the lid, e.g. L26312B. Ask for the code on the lid.` };
  return {
    ok: true, why: "", batch,
    recall: `recall-master:${batch}`, contacts: `recall:${batch}`, report: `recall-report:${batch}`, folder: `root:/Recalls/${batch}`,
    lot: `SELECT id, inventorynumber, item FROM inventorynumber WHERE inventorynumber = '${batch}'`,
    // Every shipment with this batch on it, and every shipment of the same item where the warehouse wrote down no batch.
    shipped: `SELECT t.id AS shipment, t.tranid AS number, t.trandate AS shipped_on, t.entity AS customer, t.createdfrom AS sales_order, n.inventorynumber AS batch, ABS(SUM(NVL(a.quantity, l.quantity))) AS units FROM transaction t JOIN transactionline l ON l.transaction = t.id AND l.mainline = 'F' LEFT JOIN inventoryassignment a ON a.transaction = t.id AND a.transactionline = l.id LEFT JOIN inventorynumber n ON n.id = a.inventorynumber WHERE t.type = 'ItemShip' AND l.item IN (SELECT item FROM inventorynumber WHERE inventorynumber = '${batch}') AND (n.inventorynumber = '${batch}' OR n.inventorynumber IS NULL) GROUP BY t.id, t.tranid, t.trandate, t.entity, t.createdfrom, n.inventorynumber`,
  };
}
