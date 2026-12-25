// ERPNext: one file for each kind of record, as its makers keep them, and one address for all of them:
// /api/resource/Sales Invoice. A record that is "submittable" is a draft until it is submitted, and then stands in the books.
import { FIELD_NOTE, plain, type Draft, type Files, type Json, type Reading, type Stored } from "./kit.ts";
import type { Param } from "../../src/catalogue/types.ts";

/** Kinds of field that hold nothing: lines and headings on the screen. */
const SCREEN = /^(Section Break|Column Break|Tab Break|HTML|Button|Heading|Image|Fold|Table MultiSelect Break)$/;
const TYPES: Record<string, Stored> = {
  Int: { type: "integer" }, Check: { type: "integer", choices: ["0", "1"] }, Float: { type: "number" }, Currency: { type: "number" }, Percent: { type: "number" }, Rating: { type: "number" }, Duration: { type: "number" },
  Date: { type: "string", format: "date" }, Datetime: { type: "string", format: "date-time" }, JSON: { type: "any" },
};
/** Must be set in the end, but the server works them out from the company, the customer or the item where they are left out. */
const WORKED_OUT = /^(company|currency|status|debit_to|credit_to|uom|stock_uom|item_name|description|rate|base_rate|amount|base_amount|qty|cost_center|warehouse|naming_series)$|conversion|price_list|_account$|_currency$|^base_/;
const called = (name: string) => name.toLowerCase().replace(/\b(bom|gl|uom)\b/g, (x) => x.toUpperCase());

export function readErpnext(files: Files): Reading {
  const operations: Draft[] = [], shapes: Record<string, Stored> = {}, skipped: Reading["skipped"] = [], types: Json[] = [];
  for (const url of files.all?.() ?? [files.main]) {
    try { const one = JSON.parse(files.text(url) ?? "") as Json; if (one.doctype === "DocType") types.push(one); } catch { skipped.push({ where: url, why: "the file could not be read" }); }
  }
  const known = new Set(types.map((t) => t.name as string));
  for (const t of types) {
    const fields: Record<string, Stored> = {}, required: string[] = [];
    for (const f of (t.fields ?? []) as Json[]) {
      if (!f.fieldname || SCREEN.test(f.fieldtype)) continue;
      const table = /^Table/.test(f.fieldtype), choices = f.fieldtype === "Select" ? String(f.options ?? "").split("\n").filter(Boolean) : [];
      const note = plain([f.label, f.description && f.description !== f.label ? `: ${f.description}` : "", f.fieldtype === "Link" ? ` (name of a ${f.options})` : ""].join(""), FIELD_NOTE);
      fields[f.fieldname] = {
        ...(table ? { type: "array" as const, items: known.has(f.options) ? { type: "object" as const, ref: f.options } : { type: "object" as const } } : TYPES[f.fieldtype] ?? { type: "string" as const }),
        ...(choices.length > 1 && choices.length <= 100 ? { choices } : {}), ...(note ? { note } : {}), ...(f.read_only && !f.reqd ? { readOnly: true as const } : {}),
      };
      // Asked for only when another field is set: "mandatory_depends_on". Filled in from elsewhere: "fetch_from", "default".
      if (f.reqd && !f.read_only && !f.fetch_from && !f.default && !f.hidden && !WORKED_OUT.test(f.fieldname)) required.push(f.fieldname);
    }
    shapes[t.name] = { type: "object", fields, ...(required.length ? { required } : {}) };
  }
  const name: Param = { name: "name", in: "path", required: true, type: "string", note: "Its name in ERPNext, which is its number for documents" };
  for (const t of types) {
    if (t.istable) continue;
    const at = `/api/resource/${encodeURIComponent(t.name)}`, many = `${called(t.name).replace(/(?<=[^aeiou])y$/, "ie").replace(/([sx]|ch)$/, "$1e")}s`, noun = [many.toLowerCase().replace(/[^a-z\d]+/g, "-")], of = { type: "object" as const, ref: t.name as string }, tags = [String(t.module ?? "")].filter(Boolean);
    const add = (d: Partial<Draft> & Pick<Draft, "method" | "path" | "verb" | "summary">) => operations.push({ name: "", protocol: "rest", note: "", params: [], noun, tags, ...d });
    const lower = called(t.name), a = /^[aeiou]/i.test(lower) && !/^uom/i.test(lower) ? "an" : "a";
    if (t.issingle) continue;
    add({ method: "GET", path: at, verb: "list", summary: `List ${many}`, result: { type: "object", fields: { data: { type: "array", items: of } } }, pages: { how: "offset", ask: "limit_start", size: "limit_page_length" }, params: [
      { name: "fields", in: "query", required: false, type: "string", note: 'Fields to give back, as a list: ["name", "status"]. Without it only the name comes back.' },
      { name: "filters", in: "query", required: false, type: "string", note: 'Which ones, as a list: [["status", "=", "Open"]]' },
      { name: "order_by", in: "query", required: false, type: "string", note: "Field and direction: modified desc" },
      { name: "limit_start", in: "query", required: false, type: "integer", note: "How many to leave out at the start" },
      { name: "limit_page_length", in: "query", required: false, type: "integer", note: "How many to give back; 20 if nothing is said" },
    ] });
    add({ method: "GET", path: `${at}/{name}`, verb: "get", summary: `Get ${a} ${lower}`, params: [name], result: { type: "object", fields: { data: of } } });
    if (/^(Bin|Stock Ledger Entry|GL Entry|Serial No)$/.test(t.name) && t.name !== "Serial No") continue;
    add({ method: "POST", path: at, verb: "create", summary: `Create ${a} ${lower}${t.is_submittable ? " as a draft" : ""}`, body: of, media: "application/json", result: { type: "object", fields: { data: of } } });
    add({ method: "PUT", path: `${at}/{name}`, verb: "update", summary: `Change ${a} ${lower}`, params: [name], body: { ...of, required: [] }, media: "application/json", result: { type: "object", fields: { data: of } } });
    add({ method: "DELETE", path: `${at}/{name}`, verb: "delete", summary: `Delete ${a} ${lower}`, params: [name] });
    if (!t.is_submittable) continue;
    // Submitting is a change of docstatus from 0 to 1, and cancelling from 1 to 2.
    const stand = (verb: string, to: 1 | 2, summary: string, effect: Draft["effect"]) => add({ method: "PUT", path: `${at}/{name}`, verb, summary, params: [name], media: "application/json", ...(effect ? { effect } : {}), body: { type: "object", required: ["docstatus"], fields: { docstatus: { type: "integer", choices: [String(to)], note: to === 1 ? "1 submits it" : "2 cancels it" } } } });
    stand("submit", 1, `Submit ${a} ${lower}, so that it counts`, t.name === "Payment Entry" ? "money" : "change");
    stand("cancel", 2, `Cancel ${a} ${lower} that was submitted`, "change");
  }
  return { operations, shapes, skipped };
}
