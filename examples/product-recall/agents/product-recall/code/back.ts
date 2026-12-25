// What went into the batch, whose lots they were, and which other batches of ours had them. It is run between the questions to
// NetSuite: each time it works out as far as the answers go, and what to ask next. No question joins two tables, so none is slow.
import { BATCH, list, pick, tagsOf } from "./facts.ts";
import { rows as csv } from "./file.ts";

const id = (v: unknown) => { const s = String(v ?? ""); return /^\d+$/.test(s) ? s : ""; }, uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))];
/** NetSuite takes at most a thousand in one list. */
const ask = (what: string, from: string, by: string, ids: string[]) => Array.from({ length: Math.ceil(ids.length / 900) }, (_, i) => `SELECT ${what} FROM ${from} WHERE ${by} IN (${ids.slice(i * 900, (i + 1) * 900).join(", ")})`);

export default function back({ steps }: any) {
  const got = (step: string): any[] => list(steps[step]).flatMap((x) => list(x.r?.items)), byId = (xs: any[]) => new Map(xs.map((x) => [id(x.id), x]));
  const lot = list(steps.lot?.items)[0] ?? {}, ours = id(lot.id), product = id(lot.item?.id ?? lot.item), of = "transaction, inventorynumber, quantity";
  const builds = uniq(got("builds").map((t) => id(t.id))), used = got("used").filter((a) => builds.includes(id(a.transaction)));
  // What went in is every other lot on the build. The other lots of the product itself came out of it.
  const seen = byId(got("lots")), parts = uniq(used.map((a) => id(a.inventorynumber))).filter((x) => x !== ours && (!seen.has(x) || id(seen.get(x).item) !== product));
  const moves = got("moves"), trans = byId(got("trans")), items = byId(got("items")), sellers = byId(got("sellers"));
  const on = (part: string, type: string) => uniq(moves.filter((a) => id(a.inventorynumber) === part).map((a) => id(a.transaction))).map((t) => trans.get(t)).filter((t) => t?.type === type);
  const others = uniq(parts.flatMap((p) => on(p, "Build").map((t) => id(t.id)))).filter((t) => !builds.includes(t));
  const came = uniq(got("beside").filter((a) => others.includes(id(a.transaction))).map((a) => id(a.inventorynumber))).filter((x) => x !== ours && !parts.includes(x)), codes = byId(got("codes"));
  const lines = uniq(got("lines").map((l) => id(l.item))).filter((x) => x !== product), named = (x: string) => String(items.get(x)?.displayname || items.get(x)?.itemid || `item ${x}`);

  const lots = parts.flatMap((p) => {
    const l = seen.get(p) ?? {}, base = { item: named(id(l.item)), lot: String(l.inventorynumber ?? p) }, from = on(p, "ItemRcpt");
    if (!from.length) return [{ ...base, supplier: "", receipt: "", received_on: "", why: on(p, "Build").some((t) => !builds.includes(id(t.id))) ? "made by us, so it has to be traced back by itself" : "no receipt in NetSuite" }];
    return from.map((t) => { const s = sellers.get(id(t.entity)); return { ...base, supplier: String(s?.companyname || s?.entityid || ""), receipt: String(t.tranid ?? ""), received_on: String(t.trandate ?? ""), why: s ? "" : "the receipt names no supplier" }; });
  });
  const bare = lines.filter((x) => !parts.some((p) => id(seen.get(p)?.item) === x)).map(named);
  const gaps = [...lots.filter((l) => l.why).map((l) => `${l.item}, lot ${l.lot}: ${l.why}`), ...bare.map((x) => `${x}: no lot written down`)];
  const also = uniq(came.map((x) => String(codes.get(x)?.inventorynumber ?? "").toUpperCase()).filter((x) => BATCH.test(x))).sort(), suppliers = uniq(lots.map((l) => l.supplier));

  const master = list(steps.m?.tickets)[0], tags = tagsOf(master), known = tags.filter((t) => t.startsWith("also_")).map((t) => t.slice(5).toUpperCase()), all = uniq([...known, ...also]).sort(), fresh = also.filter((x) => !known.includes(x));
  const batch = steps.n.batch, told = lots.filter((l) => !l.why).map((l) => `${l.item}, lot ${l.lot}: ${l.supplier}, receipt ${l.receipt} of ${l.received_on}`);
  const note = `What went into ${batch}, as NetSuite has it:\n${told.join("\n") || "No lot with a supplier."}${gaps.length ? `\nNot known:\n${gaps.join("\n")}` : ""}\n${all.length ? `Other batches with one of these lots: ${all.join(", ")}.` : "No other batch has one of these lots."}`;
  return {
    q_builds: ask("id, tranid, trandate, type", "transaction", "type = 'Build' AND id", uniq(list(steps.made?.items).map((a) => id(a.transaction)))), q_used: ask(of, "inventoryassignment", "transaction", builds), q_lines: ask("transaction, item", "transactionline", "mainline = 'F' AND transaction", builds),
    q_lots: ask("id, inventorynumber, item", "inventorynumber", "id", uniq(used.map((a) => id(a.inventorynumber)))), q_moves: ask(of, "inventoryassignment", "inventorynumber", parts), q_trans: ask("id, tranid, trandate, type, entity", "transaction", "type IN ('ItemRcpt', 'Build') AND id", uniq(moves.map((a) => id(a.transaction)))),
    q_beside: ask(of, "inventoryassignment", "transaction", others), q_codes: ask("id, inventorynumber, item", "inventorynumber", "id", came), q_items: ask("id, itemid, displayname", "item", "id", uniq([...lines, ...parts.map((p) => id(seen.get(p)?.item))])),
    q_sellers: ask("id, entityid, companyname", "vendor", "id", uniq([...trans.values()].filter((t) => t.type === "ItemRcpt").map((t) => id(t.entity)))),
    built: builds.length > 0, none: parts.length === 0 && bare.length === 0, lots, gaps, suppliers, also: all, note, say: fresh.length > 0 || (gaps.length > 0 && !tags.includes("traced_back")),
    csv: csv([["Ingredient", "Supplier's lot", "Supplier", "Receipt", "Received on", "Not known"], ...lots.map((l) => [l.item, l.lot, l.supplier, l.receipt, l.received_on, l.why]), ...bare.map((x) => [x, "", "", "", "", "no lot written down"])]),
    tags: uniq([...tags, "traced_back", ...also.map((x) => `also_${x.toLowerCase()}`)]),
    post: `Recall ${batch}, ${pick(master, "sku").toUpperCase()}\n${note}\nQuality has to say today whether the other batches are held or recalled too. That a lot went in does not mean that it is the cause.`,
  };
}
