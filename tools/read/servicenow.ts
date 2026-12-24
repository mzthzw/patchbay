// ServiceNow's REST reference, one page an API, as ServiceNow publishes it for programs to read. Each call has a heading
// "Case - POST /sn_customerservice/case", its address, and tables of what it takes and answers with.
// The Table API is one call for every table, so the everyday tables are written out here as calls of their own.
import { FIELD_NOTE, NOTE, pagesFrom, plain, type Draft, type Fault, type Json, type Reader, type Stored } from "./kit.ts";
import type { Param } from "../../src/catalogue/types.ts";

const clean = (s: string) => s.replace(/\\([^a-zA-Z\d\s])/g, "$1").trim();
interface Row { name: string; text: string }
const rowOf = /<tr[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/g;

/** Rows of the tables that follow `from`, those with a class told apart by it. */
function tables(section: string): { kind: string; rows: Row[] }[] {
  return [...section.matchAll(/<table(?: [^>]*?class="([\w-]+)")?[^>]*>([\s\S]*?)<\/table>/g)].map((t) => ({
    kind: (t[1] ?? "").replace(/-/g, "_"),
    rows: [...t[2]!.matchAll(rowOf)].map((r) => ({ name: clean(r[1]!), text: clean(r[2]!) })).filter((r) => r.name && !/^none$/i.test(r.name)),
  }));
}

function shapeOf(text: string): Stored {
  const said = /Data type:?\s*([^\n]+)/i.exec(text)?.[1]?.toLowerCase() ?? "";
  const one = (s: string): Stored => /^boolean/.test(s) ? { type: "boolean" } : /integer/.test(s) ? { type: "integer" } : /^(number|decimal|float)/.test(s) ? { type: "number" } : /^object/.test(s) ? { type: "object" } : /date ?\/ ?time|date_time/.test(s) ? { type: "string", format: "date-time" } : /\(date\)|glide_date\b/.test(s) ? { type: "string", format: "date" } : s ? { type: "string" } : { type: "any" };
  const list = /^(array|list)\b(?: of+ (\w+))?/.exec(said);
  const out: Stored = list ? { type: "array", items: list[2] ? one(list[2].replace(/s$/, "")) : { type: "any" } } : one(said);
  const values = /(?:Valid|Possible) values:?\s*\n([\s\S]*?)(?:\n\n(?!-)|$)/i.exec(text)?.[1];
  const choices = values ? [...values.matchAll(/^-\s+([^\s:][^:\n]{0,50}?)(?::|\s*$|\s+-\s)/gm)].map((m) => m[1]!.replace(/[`*"]/g, "")) : [];
  const at = out.type === "array" ? out.items! : out;
  if (choices.length > 1 && (at.type === "string" || at.type === "integer")) at.choices = choices;
  const note = plain(text.replace(/(Data type|(Valid|Possible) values):?[\s\S]*$/i, "").replace(/^(Required|Optional)\.\s*/, ""), FIELD_NOTE);
  if (note) out.note = note;
  return out;
}
const isRequired = (text: string) => /^Required\b(?! (if|when|only|for))/.test(text);

/** "items.lookup.className" goes inside items and lookup. */
function nest(rows: Row[], wrap?: string): Stored | undefined {
  const top: Stored = { type: "object" };
  for (const { name, text } of rows) {
    const steps = name.replace(/[`*]/g, "").split(/\.(?=\S)/);
    if (steps[0] === wrap || /^(object|\{object\}|n\/a)$/i.test(steps[0]!)) steps.shift();
    if (!steps.length || steps.some((s) => s.length > 80 || /\s/.test(s))) continue;
    let at = top;
    for (const step of steps.slice(0, -1)) {
      let next = (at.fields ??= {})[step];
      if (!next) at.fields[step] = next = { type: "object" };
      if (next.type === "array") { if (next.items?.type !== "object") next.items = { type: "object" }; next = next.items!; } else if (next.type !== "object") next.type = "object";
      at = next;
    }
    const last = steps.at(-1)!, had = at.fields?.[last], shape = shapeOf(text);
    (at.fields ??= {})[last] = had?.fields ? { ...had, ...(shape.note ? { note: shape.note } : {}) } : shape;
    if (isRequired(text)) (at.required ??= []).push(last);
  }
  return top.fields && top;
}

/** The everyday tables: the table, what its records are called, and whether they are tasks underneath. */
const TABLES: [string, string, "task"?][] = [
  ["incident", "incident", "task"], ["problem", "problem", "task"], ["change_request", "change request", "task"], ["change_task", "change task", "task"], ["sc_request", "request", "task"], ["sc_req_item", "requested item", "task"], ["sc_task", "catalog task", "task"], ["task", "task", "task"],
  ["sn_customerservice_case", "customer case", "task"], ["sysapproval_approver", "approval"], ["sys_user", "user"], ["sys_user_group", "group"], ["sys_user_grmember", "group member"], ["kb_knowledge", "knowledge article"], ["sc_cat_item", "catalog item"], ["cmdb_ci", "configuration item"], ["cmdb_ci_computer", "computer"], ["alm_asset", "asset"], ["ast_contract", "contract"], ["core_company", "company"], ["cmn_location", "location"], ["cmn_department", "department"],
];
/** The columns people fill in come first. */
const FIRST = "number short_description description caller_id requested_for name user_name first_name last_name email title priority urgency impact state category subcategory assignment_group assigned_to cmdb_ci due_date comments work_notes close_code close_notes".split(" ");
const OURS = /^(sys_(?!user)\w+|calendar_(stc|duration)|business_(stc|duration)|made_sla|reopen_count|reassignment_count|upon_(approval|reject)|time_worked|number)$/;

/** Columns of a table, from the example answers on the pages. A column that points elsewhere is answered as a link, whose table says to what. */
function examples(pages: string[]): Map<string, Record<string, Stored>> {
  const out = new Map<string, Record<string, Stored>>(), points = new Map<string, string>();
  for (const page of pages) for (const m of page.matchAll(/```[^\n]*\n([\s\S]*?)```/g)) {
    if (!m[1]!.includes('"sys_class_name"')) continue;
    let value: Json;
    try { value = JSON.parse(m[1]!.slice(m[1]!.indexOf("{"))); } catch { continue; }
    for (const row of [value.result].flat() as Json[]) {
      const table = typeof row?.sys_class_name === "string" ? row.sys_class_name : row?.sys_class_name?.value;
      if (!table) continue;
      const fields = out.get(table) ?? out.set(table, {}).get(table)!;
      for (const [k, v] of Object.entries(row)) { const to = /\/table\/(\w+)\//.exec(v?.link ?? "")?.[1]; if (to && !points.has(k)) points.set(k, to); fields[k] ??= { type: "string", ...(OURS.test(k) ? { readOnly: true as const } : {}) }; }
    }
  }
  for (const fields of out.values()) for (const [k, f] of Object.entries(fields)) if (points.has(k)) f.note = `sys_id of the ${points.get(k)}`;
  return out;
}

export const readServicenow: Reader = (files) => {
  const main = files.text(files.main);
  if (main === undefined) throw new Error("the main file is missing");
  const pages = [...new Set([...main.matchAll(/\]\(([^)\s]+\.md)\)/g)].map((m) => new URL(m[1]!, files.main).href))].flatMap((u) => { const t = u === files.main ? undefined : files.text(u); return t ? [{ url: u, text: t }] : []; });
  const operations: Draft[] = [], skipped: Fault[] = [], seen = new Set<string>(), shapes: Record<string, Stored> = {};
  for (const { url, text } of pages) for (const section of text.split(/\n(?=## )/).slice(1)) {
    const head = /^## (.*?)\s*[-–]\s*(GET|POST|PUT|PATCH|DELETE)\b\s*(\S*)/.exec(section.replace(/^## .*/, clean));
    if (!head) continue;
    const [, title, method, short] = head as unknown as [string, string, string, string];
    const where = `${method} ${short} in ${url.split("/").at(-1)}`;
    const said = /### URL format\s*([\s\S]*?)(?=\n### |$)/.exec(section)?.[1] ?? "";
    const path = (/Default URL:?\s*`([^`]+)`/.exec(said) ?? /Versioned URL:?\s*`([^`]+)`/.exec(said) ?? /`(\/[^`]+)`/.exec(said))?.[1]?.replace(/^https?:\/\/[^/]+/, "").replace(/\/\{api_version\}/, "").replace(/\?.*$/, "").replace(/\s/g, "").replace(/(.)\/$/, "$1") ?? (short.startsWith("/api/") ? short : undefined);
    if (!path?.startsWith("/")) { skipped.push({ where, why: "no address on its page" }); continue; }
    if (seen.has(`${method} ${path}`)) { skipped.push({ where, why: "the same method and address twice" }); continue; }
    seen.add(`${method} ${path}`);
    const params: Param[] = [];
    let body: Stored | undefined, result: Stored | undefined;
    // A row that is there and is not read would lose a parameter without a word.
    const rows = (section.match(/<tr[^>]*>\s*<td/g) ?? []).length, got = (section.match(rowOf) ?? []).length;
    if (got < rows) skipped.push({ where, why: "some rows of its tables could not be read" });
    const answer = section.search(/### Response body parameters/), ask = answer < 0 ? section : section.slice(0, answer);
    for (const t of tables(ask)) {
      if (t.kind === "rest_api_path_parameters" || t.kind === "rest_api_query_parameters") for (const r of t.rows) {
        const name = r.name.replace(/[`*{}]/g, "");
        if (name === "api_version" || /\s/.test(name) || params.some((p) => p.name === name)) continue;
        const inPath = path.includes(`{${name}}`);
        if (t.kind === "rest_api_path_parameters" && !inPath) continue;
        const s = shapeOf(r.text), v = s.items ?? s;
        params.push({ name, in: inPath ? "path" : "query", required: inPath || isRequired(r.text), type: s.type === "array" ? `${v.type}[]` : s.type === "any" ? "string" : s.type, ...(s.note ? { note: s.note } : {}), ...(v.choices ? { choices: v.choices } : {}) });
      } else if (t.kind === "rest_api_request_body" && method !== "GET") body = nest(t.rows);
    }
    for (const m of path.matchAll(/\{([^{}]+)\}/g)) if (!params.some((p) => p.name === m[1])) params.push({ name: m[1]!, in: "path", required: true, type: "string" });
    if (answer >= 0) result = nest(tables(section.slice(answer)).filter((t) => t.kind === "" || /response_body/.test(t.kind)).flatMap((t) => t.rows));
    const prose = section.replace(/^## .*\n/, "").trim().split(/\n\s*\n/).find((p) => !/^(\*\*|#|-|<|\|)/.test(p)) ?? "";
    const pages = method === "GET" ? pagesFrom(params, []) : undefined;
    operations.push({ name: `${title} - ${method} ${short}`, protocol: "rest", method, path, summary: plain(clean(prose).split(/(?<=\.)\s/)[0], 100), note: plain(clean(prose), NOTE), params, ...(body ? { body } : {}), ...(result ? { result } : {}), ...(pages ? { pages } : {}), ...(/deprecated/i.test(title) ? { deprecated: true as const } : {}) });
  }
  if (!operations.length) throw new Error("no calls found in it");

  const general = operations.filter((o) => /\/api\/now\/table\/\{tableName\}/.test(o.path));
  // The pages show these only by example. A row of any table is its columns by name.
  const row: Stored = { type: "object", other: { type: "string" }, note: "Columns of the table by name" };
  const doing = (o: Draft) => o.method === "GET" ? (o.path.includes("{sys_id}") ? "get" : "list") : o.method === "POST" ? "create" : o.method === "PATCH" ? "update" : o.method === "PUT" ? "replace" : "delete";
  for (const o of general) {
    o.noun = ["record"];
    o.verb = doing(o);
    if (o.method !== "GET" && o.method !== "DELETE") o.body ??= row;
    if (o.method !== "DELETE") o.result ??= { type: "object", fields: { result: o.method === "GET" && !o.path.includes("{sys_id}") ? { type: "array", items: row } : row } };
  }
  const known = examples(pages.map((p) => p.text));
  const both = known.get("incident") && known.get("problem");
  const task = both ? Object.fromEntries(Object.entries(known.get("incident")!).filter(([k]) => Object.hasOwn(both, k))) : {};
  if (general.length) for (const [table, name, kind] of TABLES) {
    const all = { ...(kind ? task : {}), ...known.get(table) }, first = FIRST.filter((k) => Object.hasOwn(all, k));
    const fields = Object.fromEntries([...first, ...Object.keys(all).filter((k) => !first.includes(k))].map((k) => [k, all[k]!]));
    // Columns differ from one instance to the next, so other names are always allowed.
    shapes[table] = { type: "object", ...(Object.keys(fields).length ? { fields } : {}), other: { type: "string" } };
    for (const o of general) {
      const verb = doing(o);
      if (verb === "replace") continue;
      operations.push({ ...o, name: `${verb} ${table}`, path: o.path.replace("{tableName}", table), noun: [name], verb, summary: "", note: "", params: o.params.filter((p) => p.name !== "tableName"),
        ...(verb === "create" || verb === "update" ? { body: { type: "object", ref: table } } : {}), ...(verb === "delete" ? {} : { result: { type: "object", fields: { result: verb === "list" ? { type: "array", items: { type: "object", ref: table } } : { type: "object", ref: table } } } }),
        ...(/^sys_user/.test(table) && verb !== "get" && verb !== "list" ? { effect: "access" as const } : {}) });
    }
  }
  return { operations, shapes, skipped };
};
