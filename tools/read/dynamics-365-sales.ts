// Dynamics 365 Sales and everything else kept in Dataverse: one page of Microsoft's reference for each table, with its
// address, what may be done with it, its columns, and the records it points at.
import { FIELD_NOTE, plain, type Draft, type Files, type Reading, type Stored } from "./kit.ts";
import type { Param } from "../../src/catalogue/types.ts";

/** What people call a table whose own name runs its words together. */
const CALLED: Record<string, string> = { incident: "case", salesorder: "sales order", phonecall: "phone call", pricelevel: "price list", systemuser: "user", businessunit: "business unit", annotation: "note", activitypointer: "activity", opportunityproduct: "opportunity product", quotedetail: "quote line", salesorderdetail: "order line", invoicedetail: "invoice line", knowledgearticle: "knowledge article", queueitem: "queue item", transactioncurrency: "currency", uom: "unit", list: "marketing list", campaignresponse: "campaign response", role: "security role", serviceappointment: "service appointment", recurringappointmentmaster: "recurring appointment", sharepointdocumentlocation: "document location", opportunityclose: "opportunity close", listmember: "marketing list member", productpricelevel: "price list item" };

const TYPES: Record<string, Stored> = {
  String: { type: "string" }, Memo: { type: "string" }, Integer: { type: "integer" }, BigInt: { type: "integer" }, Money: { type: "number" }, Decimal: { type: "number" }, Double: { type: "number" }, Boolean: { type: "boolean" }, Picklist: { type: "integer" }, State: { type: "integer" }, Status: { type: "integer" },
  MultiSelectPicklist: { type: "string", note: "Numbers of the choices, with commas" }, DateTime: { type: "string", format: "date-time" }, Uniqueidentifier: { type: "string", format: "uuid" }, EntityName: { type: "string" },
};
/** A column that points at another record: read as `_name_value`, set with `name@odata.bind`. */
const POINTS = /^(Lookup|Customer|Owner)$/;
const rows = (part: string) => [...part.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1]!.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map((c) => plain(c[1]!, FIELD_NOTE))).filter((r) => r.length > 1);

export function readDataverse(files: Files): Reading {
  const operations: Draft[] = [], shapes: Record<string, Stored> = {}, skipped: Reading["skipped"] = [];
  // A table may have two pages, the platform's own and what Dynamics adds to it: they are read as one.
  const tables = new Map<string, string[]>();
  for (const url of files.all?.() ?? [files.main]) { const t = new URL(url).pathname.split("/").at(-1)!; tables.set(t, [...(tables.get(t) ?? []), files.text(url) ?? ""]); }
  const about = new Map([...tables].map(([t, pages]) => [t, Object.assign({}, ...pages.map((p) => Object.fromEntries(rows(/<h2 id="properties"[\s\S]*?<\/table>/.exec(p)?.[0] ?? "").map((r) => [r[0], r[1]])))) as Record<string, string>]));
  const setOf = (t: string) => about.get(t)?.EntitySetName ?? `${t}s`, called = (t: string) => CALLED[t] ?? t;
  for (const [table, pages] of tables) {
    const { EntitySetName: set, PrimaryIdAttribute: key } = about.get(table)!;
    if (!set || !key) { skipped.push({ where: table, why: "no page of the reference gives the table's address" }); continue; }
    const fields: Record<string, Stored> = {}, required: string[] = [], can = new Set<string>(), navigation = new Map<string, { as: string; to: string }[]>();
    for (const page of pages) {
      for (const m of page.matchAll(/<td>\s*(?:<\w+>\s*)?(POST|GET|PATCH|DELETE)(?:<\/\w+>)? \/\w+/g)) can.add(m[1]!);
      for (const h of (/<h2 id="many-to-one-relationships"[\s\S]*?(?=<h2 |$)/.exec(page)?.[0] ?? "").split(/(?=<h3 )/)) {
        const r = Object.fromEntries(rows(h)); if (!r.ReferencingAttribute || !r.ReferencingEntityNavigationPropertyName) continue;
        navigation.set(r.ReferencingAttribute, [...(navigation.get(r.ReferencingAttribute) ?? []), { as: r.ReferencingEntityNavigationPropertyName, to: r.ReferencedEntity ?? "" }]);
      }
    }
    for (const page of pages) for (const [part, fixed] of [["writable-columnsattributes", false], ["read-only-columnsattributes", true]] as const) {
      for (const h of (new RegExp(`<h2 id="${part}"[\\s\\S]*?(?=<h2 |$)`).exec(page)?.[0] ?? "").split(/(?=<h3 )/).slice(1)) {
        const [head = "", choices = ""] = h.split(/(?=<h4 )/), r = Object.fromEntries(rows(head)), name = r.LogicalName, of = rows(choices).map((c) => [c[0]!, /Label: (.*?) (?:DefaultStatus|State|InvariantName|TransitionData)\b/.exec(c[1]!)?.[1] ?? c[1]!]), readOnly = fixed || name === key ? { readOnly: true as const } : {};
        if (!name || r.IsValidForRead === "False" && fixed || /^(EntityName|Virtual|PartyList|Image|File|ManagedProperty|CalendarRules)$/.test(r.Type ?? "")) continue;
        const says = r.Description && r.Description !== name ? r.Description : r.DisplayName ?? "", must = r.RequiredLevel === "SystemRequired" && !fixed && name !== key && !/^(transactioncurrencyid|(invoice|quote|order|articlepublic)number)$/.test(name);
        if (POINTS.test(r.Type ?? "")) {
          fields[`_${name}_value`] = { type: "string", format: "uuid", ...(says ? { note: says } : {}), readOnly: true };
          if (fixed) continue;
          const to = navigation.get(name) ?? (r.Type === "Owner" ? [{ as: name, to: "systemuser" }] : []);
          for (const n of to) { fields[`${n.as}@odata.bind`] = { type: "string", note: `The ${called(n.to)} it belongs with: /${setOf(n.to)}(its id)` }; if (must && to.length === 1 && r.Type !== "Owner") required.push(`${n.as}@odata.bind`); }
          continue;
        }
        const said = of.length && says.length > 70 ? "" : says, note = [said, of.length ? of.slice(0, 10).map((c) => `${c[0]} = ${c[1]}`).join(", ") + (of.length > 10 ? " and more" : "") : ""].filter(Boolean).join(". ").replace(/\.\. /, ". ").slice(0, FIELD_NOTE);
        fields[name] = { ...(TYPES[r.Type ?? ""] ?? { type: "any" }), ...(of.length && of.length <= 60 && r.Type !== "MultiSelectPicklist" ? { choices: of.map((c) => c[0]!) } : {}), ...(note ? { note } : {}), ...readOnly };
        // Only SystemRequired is held to by the API; ApplicationRequired is for the forms on screen. A number or a yes and no always has a value of its own; only what nobody can fill in for you is asked for.
        if (must && /^(String|Memo|DateTime|Money)$/.test(r.Type ?? "")) required.push(name);
      }
    }
    if (Object.keys(fields).length < 3) { skipped.push({ where: table, why: "no columns found in its pages" }); continue; }
    shapes[table] = { type: "object", fields };
    const w = called(table), many = `${w.replace(/(?<=[^aeiou])y$/, "ie").replace(/(s|ch)$/, "$1e")}s`, noun = [many.replace(/ /g, "-")], a = /^[aeiou]/.test(w) && !/^(unit|user)/.test(w) ? "an" : "a", of: Stored = { type: "object", ref: table }, id: Param = { name: key, in: "path", required: true, type: "string" };
    const add = (d: Partial<Draft> & Pick<Draft, "method" | "path" | "verb" | "summary">) => operations.push({ name: "", protocol: "rest", note: "", params: [], noun, ...d });
    const q = (name: string, note: string): Param => ({ name, in: "query", required: false, type: "string", note }), some = q("$select", "Columns to give back, with commas"), wide = q("$expand", "Records it points at, with their columns: ownerid($select=name)");
    add({ method: "GET", path: `/${set}`, verb: "list", summary: `List ${many}`, params: [some, q("$filter", "Which ones: statecode eq 0 and contains(name,'North')"), q("$orderby", "createdon desc"), wide, { name: "$top", in: "query", required: false, type: "integer" }], result: { type: "object", fields: { value: { type: "array", items: of }, "@odata.nextLink": { type: "string" } } } });
    add({ method: "GET", path: `/${set}({${key}})`, verb: "get", summary: `Get ${a} ${w}`, params: [id, some, wide], result: of });
    if (can.has("POST")) add({ method: "POST", path: `/${set}`, verb: "create", effect: "create", summary: `Create ${a} ${w}`, body: { type: "object", fields, ...(required.length ? { required } : {}) }, media: "application/json", result: of });
    if (can.has("PATCH")) add({ method: "PATCH", path: `/${set}({${key}})`, verb: "update", effect: "change", summary: `Change ${a} ${w}`, params: [id], body: of, media: "application/json" });
    if (can.has("DELETE")) add({ method: "DELETE", path: `/${set}({${key}})`, verb: "delete", summary: `Delete ${a} ${w}`, params: [id] });
  }
  return { operations, shapes, skipped };
}
