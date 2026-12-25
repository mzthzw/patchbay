// QuickBooks Online: the shapes from Intuit's own schemas, as its Java client keeps them, and what may be done with each
// kind of record from the list of tools in Intuit's own server for agents. The addresses are built as its client builds them.
import { FIELD_NOTE, plain, type Draft, type Files, type Reading, type Stored } from "./kit.ts";
import { kid, kids, parseXml, walk, type Node } from "./xml.ts";
import type { Param } from "../../src/catalogue/types.ts";

const NATIVE: Record<string, Stored> = {
  boolean: { type: "boolean" }, decimal: { type: "number" }, double: { type: "number" }, float: { type: "number" }, int: { type: "integer" }, integer: { type: "integer" }, long: { type: "integer" }, positiveInteger: { type: "integer" }, nonNegativeInteger: { type: "integer" },
  date: { type: "string", format: "date" }, dateTime: { type: "string", format: "date-time" }, anyType: { type: "any" },
};
const bare = (s: string) => s.slice(s.indexOf(":") + 1);
const camel = (s: string) => s.replace(/(^|-)(\w)/g, (_, __, c: string) => c.toUpperCase());
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

/** What the schema says of a field for QuickBooks Online; one schema serves the desktop program too. */
function said(node: Node): { here: boolean; note: string; required: boolean; readOnly: boolean } {
  const text = kids(kid(node, "annotation"), "documentation").map((d) => d.text).join("\n").replace(/\[\/?\w+ ?\/?\]/g, " ").replace(/\s+/g, " ");
  const parts = [...text.matchAll(/Products?: ?(ALL|[\w, ]+?)(?= (?:Description|Required|Filterable|Not|Defines|Product)\b|$)(.*?)(?=Products?: ?|$)/gi)].map((m) => ({ who: m[1]!, says: m[2]! }));
  const ours = parts.filter((p) => /\b(ALL|QBO)\b/i.test(p.who));
  const text2 = ours.map((p) => p.says).join(" ");
  return { here: !parts.length || !!ours.length, note: plain(/Description: ?(.*?)(?= (?:Required|Filterable|Sortable|InputType|ValidRange|Max\. ?length|Business Rules|Unsupported):?|$)/i.exec(text2)?.[1] ?? (parts.length ? "" : text), FIELD_NOTE), required: /\bRequired: ?(ALL|QBO)\b/i.test(text2) && !/Required (for|when|if)\b/i.test(text2), readOnly: /read[- ]only/i.test(text2) };
}

export function readQuickbooks(files: Files): Reading {
  const complex = new Map<string, Node>(), simple = new Map<string, Node>();
  for (const url of files.all?.() ?? [files.main]) if (/\.xsd$/.test(url)) for (const n of parseXml(files.text(url)!).children) { if (!n.attrs.name) continue; if (n.name === "complexType") complex.set(n.attrs.name, n); if (n.name === "simpleType") simple.set(n.attrs.name, n); }
  const shapes: Record<string, Stored> = {};
  const typed = (name: string): Stored => {
    if (NATIVE[name]) return { ...NATIVE[name]! };
    const s = simple.get(name);
    if (s) { const values = [...walk(s)].filter((n) => n.name === "enumeration").map((n) => n.attrs.value!); const of = kid(s, "restriction")?.attrs.base; return values.length ? { type: "string", choices: values.slice(0, 100), ...(values.length > 100 ? { more: true as const } : {}) } : of && NATIVE[bare(of)] ? { ...NATIVE[bare(of)]! } : { type: "string" }; }
    if (!complex.has(name)) return { type: "string" };
    shape(name);
    return { type: "object", ref: name };
  };
  const shape = (name: string): void => {
    if (shapes[name]) return;
    const out: Stored = (shapes[name] = { type: "object", fields: {} }), required: string[] = [];
    const from = (type: string) => {
      const node = complex.get(type); if (!node) return;
      const plainOne = kid(node, "simpleContent");
      if (plainOne) { out.fields!.value = { type: "string", note: "The id of the record it points at" }; out.fields!.name = { type: "string" }; required.push("value"); return; }
      const more = kid(kid(node, "complexContent"), "extension");
      if (more) from(bare(more.attrs.base!));
      for (const e of walk(more ?? node)) {
        if (e.name !== "element" || !(e.attrs.name ?? e.attrs.ref)) continue;
        const key = e.attrs.name ?? bare(e.attrs.ref!), s = said(e);
        // The schema has it for the desktop only, but the service gives and takes it.
        if (!s.here && key !== "CustomField") continue;
        if (/Ex$/.test(key)) continue;
        const inner = kid(e, "simpleType"), values = inner ? [...walk(inner)].filter((n) => n.name === "enumeration").map((n) => n.attrs.value!) : [];
        const one = values.length ? { type: "string" as const, choices: values } : typed(bare(e.attrs.type ?? e.attrs.ref ?? "string"));
        const extra = { ...(s.note ? { note: s.note } : {}), ...(s.readOnly || key === "MetaData" ? { readOnly: true as const } : {}) };
        out.fields![key] = e.attrs.maxOccurs && e.attrs.maxOccurs !== "1" ? { type: "array", items: one, ...extra } : { ...one, ...extra };
        if (s.required && !["Id", "SyncToken"].includes(key) && !(type === "Line" || /Detail$/.test(type))) required.push(key);
      }
    };
    from(name);
    if (required.length) out.required = [...new Set(required)];
  };
  // "create-bill-payment", "search-bills": what the vendor's own agents can do.
  const can = new Map<string, Set<string>>(), reports: string[] = [];
  const list = (files.all?.() ?? []).filter((u) => /\.ts$/.test(u)).map((u) => files.text(u)!).join("\n");
  for (const m of list.matchAll(/tools\/(create|get|read|update|delete|search|send)-([a-z-]+?)\.tool/g)) {
    let name = camel(m[2]!);
    if (m[1] === "search") name = [name, name.replace(/ies$/, "y"), name.replace(/es$/, ""), name.replace(/s$/, "")].find((n) => complex.has(n)) ?? name;
    if (complex.has(name)) (can.get(name) ?? can.set(name, new Set()).get(name)!).add(m[1] === "read" ? "get" : m[1]!);
    else if (m[1] === "get" && !/Pdf$/.test(name)) reports.push(name);
  }
  if (!can.size) throw new Error("what may be done with each record is not listed");
  const operations: Draft[] = [], id: Param = { name: "id", in: "path", required: true, type: "string" }, back = (name: string): Stored => ({ type: "object", fields: { [name]: { type: "object", ref: name }, time: { type: "string", format: "date-time" } } });
  const request: Param = { name: "requestid", in: "query", required: false, type: "string", note: "Your own number for this request; the same one sent again does nothing twice" };
  for (const [name, verbs] of [...can].sort(([a], [b]) => (a < b ? -1 : 1))) {
    shape(name);
    const at = `/${name.toLowerCase()}`, w = words(name), many = `${w.replace(/(?<=[^aeiou])y$/, "ie").replace(/(s|ch)$/, "$1e")}s`, noun = [many.replace(/ /g, "-")], a = /^[aeiou]/.test(w) ? "an" : "a", ref: Stored = { type: "object", ref: name };
    const pointed: Stored = { type: "object", required: ["Id", "SyncToken"], fields: { Id: { type: "string" }, SyncToken: { type: "string", note: "The version you read last; an older one is refused" } } };
    const add = (d: Partial<Draft> & Pick<Draft, "method" | "path" | "verb" | "summary">) => operations.push({ name: "", protocol: "rest", note: "", params: [], noun, ...(d.method === "POST" ? { media: "application/json" } : {}), result: back(name), ...d });
    if (verbs.has("get")) add({ method: "GET", path: `${at}/{id}`, verb: "get", summary: `Get ${a} ${w}`, params: [id] });
    if (verbs.has("search") || verbs.has("get")) add({ method: "GET", path: "/query", verb: "search", summary: `Search ${many}`, params: [{ name: "query", in: "query", required: true, type: "string", note: `As in SQL: select * from ${name} where MetaData.LastUpdatedTime > '2026-01-01' startposition 1 maxresults 100` }], result: { type: "object", fields: { QueryResponse: { type: "object", fields: { [name]: { type: "array", items: ref }, startPosition: { type: "integer" }, maxResults: { type: "integer" }, totalCount: { type: "integer" } } } } } });
    if (verbs.has("create")) add({ method: "POST", path: at, verb: "create", summary: `Create ${a} ${w}`, params: [request], body: ref });
    if (verbs.has("update")) add({ method: "POST", path: `${at}?operation=update`, verb: "update", summary: `Change ${a} ${w}`, params: [request], body: { type: "object", required: ["Id", "SyncToken"], fields: { ...shapes[name]!.fields, sparse: { type: "boolean", note: "true changes only the fields given; without it, fields left out are emptied" } } } });
    // Names and lists are never deleted, only set aside: Active is false.
    const lasts = !!shapes[name]!.fields?.Active;
    if (verbs.has("delete") && !lasts) add({ method: "POST", path: `${at}?operation=delete`, verb: "delete", summary: `Delete ${a} ${w}`, params: [request], body: pointed, effect: "delete" });
    if (/^(Invoice|Payment|SalesReceipt|BillPayment|RefundReceipt)$/.test(name)) add({ method: "POST", path: `${at}?include=void`, verb: "void", summary: `Void ${a} ${w}`, params: [request], body: pointed, effect: "money" });
    if (verbs.has("send")) add({ method: "POST", path: `${at}/{id}/send`, verb: "send", summary: `Email ${a} ${w} to the customer`, media: "application/octet-stream", params: [id, { name: "sendTo", in: "query", required: false, type: "string", note: "Email address; without it, the one on the record" }], effect: "send" });
    if (verbs.has("send")) add({ method: "GET", path: `${at}/{id}/pdf`, verb: "pdf", summary: `Get ${a} ${w} as a PDF`, params: [id], result: { type: "any" }, effect: "read" });
  }
  const q = (name: string, note: string, type: Param["type"] = "string"): Param => ({ name, in: "query", required: false, type, note });
  for (const name of [...new Set(reports)].sort()) operations.push({ name: "", protocol: "rest", method: "GET", path: `/reports/${name.replace(/^Aged(Payables|Receivables)$/, "Aged$1").replace(/^ProfitAndLoss$/, "ProfitAndLoss")}`, noun: ["reports", words(name).replace(/ /g, "-")], verb: "get", summary: `Run the ${words(name)} report`, note: "", effect: "read", result: { type: "object", fields: { Header: { type: "object" }, Columns: { type: "object" }, Rows: { type: "object" } } }, params: [q("start_date", "First day, YYYY-MM-DD"), q("end_date", "Last day, YYYY-MM-DD"), q("date_macro", "A span by name, such as This Month"), q("accounting_method", "Cash or Accrual"), q("summarize_column_by", "Month, Week, Customers and others"), q("customer", "Customer ids, with commas"), q("vendor", "Vendor ids, with commas"), q("department", "Department ids, with commas"), q("class", "Class ids, with commas")] });
  return { operations, shapes, skipped: [] };
}
