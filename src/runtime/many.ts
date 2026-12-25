// How many records one call changes. A limit of ten changes means ten records, not ten calls that change a hundred each: a
// call with a list counts as many as the list holds. Where a filter or a query says which, nobody knows how many before it
// is done, and then somebody is always asked.
import type { Operation } from "../catalogue/types.ts";
import { fixed, isObject, isSetting } from "./calls.ts";
import { empty, text } from "./values.ts";

const loose = (k: string) => k.toLowerCase().replace(/[^a-z]/g, "");
const single = (s: string) => s.replace(/ies$/, "y").replace(/(?<=(?:s|x|ch|sh))es$/, "").replace(/(?<=[^s])s$/, "");
const LISTS = /^(records|inputs|objects|rows|entries|entities|documents|resources|requests|requestitems|items|elements|operations|updates|changes|batch|data|values|messages|list|actions)$/, IDS = /^(ids|keys|names|.*ids|commaseparatedids|batchcommaseparatedids|.*idlist|.*idstring)$/;
/** One of the call's own wrappers: { input: {...} }. */
const ROUND = /^(input|criteria|data|body|variables|request|payload|requestbody|params|bulk|batch)$/;
const BULK = /(^|[-.])(bulk|batch|mass|many|multiple)([-.]|$)/, ALL = /(^|[-.])(all|by-query|by-filter|by-search|purge|prune|truncate|delete-many|update-many|bulk-delete|bulk-update|mass-delete|mass-update)([-.]|$)/;
const WHICH = /^(filters?|filterexpression|filterformula|query|where|whereclause|jql|soql|criteria|search|searchquery|searchcriteria|querystring|selector|q)$/, EACH = /^(all|selectall|applytoall|deleteall|everything|allrecords|isselectall)$/;
/** What is itself a question kept for later: changing one changes one record. */
const KEPT = /filter|query|queries|search|view|report|rule|segment|dashboard|chart|index|alert|monitor|trigger|webhook|subscription|schedule|policy|policies|condition|widget|list|automation|workflow|audience|panel|metric|job|collection|table|field|template|configuration|config|setting|route|stream|pipeline|sheet|column/;
const AUDIENCE = /^(segments?|segmentids?|audience|audienceids?|listids?|includedsegments|topicarn|broadcastlistid|contactlistids?|tagids?)$/, BLAST = /campaign|broadcast|newsletter|bulletin/;
const TOUCHES = new Set(["create", "change", "delete", "access", "money"]);

export interface Many { /** How many records, as far as the lists say. */ n: number; /** Theirs, where they stand there. */ ids: string[]; /** Why nobody knows how many. */ cannot?: string }
const idOf = (v: unknown): string | undefined => {
  if (typeof v === "string" || typeof v === "number") return text(v);
  if (!isObject(v)) return undefined;
  const k = ["id", "Id", "ID", "key", "uuid"].find((x) => !empty(v[x])) ?? Object.keys(v).find((x) => /(_id|Id|ID)$/.test(x) && !empty(v[x]));
  return k && typeof v[k] !== "object" ? text(v[k]) : undefined;
};

export function manyOf(op: Operation, given: Record<string, unknown>): Many {
  if (!TOUCHES.has(op.effect) && op.effect !== "send") return { n: 1, ids: [] };
  const name = op.id.slice(op.id.indexOf(".") + 1).replace(/([a-z])([A-Z])/g, "$1-$2").toLowerCase(), record = single(loose(op.record)), bulk = BULK.test(name);
  // One record, named in the address: its own lists are parts of it. "/projects/7/issues/bulk" names only where they are.
  const ends = /\{\+?[^{}/]+\}[^/]*$/.test(op.call.path.replace(/\?.*$/, "")), own = op.params.filter((p) => p.in === "path" && !empty(given[p.name]) && !isSetting(p) && !fixed(op, p)), one = !bulk && (ends || own.some((p) => single(loose(p.name).replace(/(id|key|number|name)$/, "")) === record));
  let list: { n: number; ids: string[] } | undefined, which: string | undefined, every = false, whom: string | undefined;
  const take = (n: number, ids: string[]) => { if (!list || n > list.n) list = { n, ids }; };
  const walk = (o: Record<string, unknown>, deep: number): void => {
    for (const [k, v] of Object.entries(o)) {
      const key = loose(k), param = deep === 0 ? op.params.find((p) => p.name === k) : undefined;
      if (empty(v) || (param && isSetting(param))) continue;
      const parts = single(key) === record || key.endsWith(record) && single(key) !== key;
      if (Array.isArray(v)) {
        // Rows of a table, each a list of its cells.
        if (v.every(Array.isArray) || (bulk && v.every((x) => isObject(x) || typeof x === "string"))) take(v.length, v.map(idOf).filter((x): x is string => x !== undefined));
        else if (IDS.test(key) ? op.effect !== "create" && (!one || single(key.replace(/ids$/, "")) === record || key === "ids") : !one && (parts || (LISTS.test(key) && (bulk || !/^(items|data|actions|operations|values|messages|documents|resources|elements|list|changes)$/.test(key))))) take(v.length, v.map(idOf).filter((x): x is string => x !== undefined));
      } else if (bulk && isObject(v) && parts && Object.values(v).every(isObject)) take(Object.keys(v).length, Object.keys(v));
      else if (typeof v === "string" && IDS.test(key) && v.includes(",")) { const all = v.split(",").map((x) => x.trim()).filter(Boolean); take(all.length, all); }
      else if (param?.in === "path" && typeof v === "string" && /^[\w-]+(,[\w-]+)+$/.test(v) && /ids?$/.test(key)) { const all = v.split(","); take(all.length, all); }
      else if (EACH.test(key) && (v === true || v === "true")) every = true;
      if (param?.in !== "path" && WHICH.test(key) && !(key === "criteria" && isObject(v))) which ??= k;
      if (AUDIENCE.test(key)) whom ??= k;
      if (isObject(v) && deep < 2 && ROUND.test(key)) walk(v, deep + 1);
    }
  };
  walk(given, 0);
  const got = list ?? { n: 1, ids: [] };
  if (op.effect === "send") return !list && (whom || BLAST.test(record)) ? { ...got, cannot: `how many people it reaches is not known before it is sent${whom ? `: "${whom}" says who they are` : ""}` } : got;
  if (op.effect === "create" || op.effect === "money") return got;
  if (list && !every) return got;
  if (every || (!one && ALL.test(name) && !KEPT.test(record)) || (which && !one && !KEPT.test(record))) return { ...got, cannot: `how many ${op.record.toLowerCase()} records it changes is not known before it is done${which && !every ? `: "${which}" says which` : every || /(^|[-.])all([-.]|$)/.test(name) ? ": it takes all of them" : ""}` };
  return got;
}
