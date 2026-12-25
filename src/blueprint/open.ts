// Values that only the customer's own account can settle: fields they added themselves, and codes they chose. A blueprint may
// hold them, and nobody can say they are right until they are looked up or a person has confirmed them.
import type { Facts } from "../catalogue/facts.ts";
import type { Operation, Shape } from "../catalogue/types.ts";
import { isObject, isSetting, paramShape, shapeAt } from "../runtime/calls.ts";

export interface Open { kind: "field" | "code" | "approver" | "setting"; name: string; /** Inside what the call is given. */ at: string[]; says: string; call: string; value?: unknown }

/** Names vendors give to fields their customers add. */
/** Names a customer gives to what they add to a platform: a field, and at some a record. */
export const ADDED = /(__c|__r)$|^customfield_\d+$|^u_[a-z\d_]+$|^cust(body|col|entity|item|event|record)_?|^custom_?\d+$|^cf_|^cust_|^x_[a-z\d]+_/;
/** Names of fields that hold a code the customer chose, or point at a record only they have. */
const CHOSEN = /(^|[_a-z])(id|ids|key|code|ref|guid|uuid)$|(Id|ID|Ids|Key|Code|Ref)$|^(channel|stage|dealstage|pipeline|project|queue|list|board|folder|workspace|assignment_group|account|tax_?type|cost_?cent(er|re)|department|issuetype|group|location|site|category|subcategory|owner|assignee|assigned_to)$/i;
/** Codes everyone shares. */
const SHARED = /^([A-Z]{2,3}|[a-z]{2}([-_][A-Z]{2})?|\d{4}-\d\d-\d\d.*|true|false|me|default|primary|all|none|0|1)$/;

export function openAt(op: Operation, given: Record<string, unknown>, facts: Facts | undefined, known: (v: unknown) => boolean): Omit<Open, "call">[] {
  const out: Omit<Open, "call">[] = [];
  const listed = new Set((facts?.holds ?? []).flatMap((h) => ("choices" in h && h.choices ? h.choices : "moves" in h ? [...Object.keys(h.moves), ...Object.values(h.moves).flat()] : [])).map((x) => x.toLowerCase()));
  const look = (v: unknown, at: string[]): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => look(x, [...at, String(i)]));
    const name = at.findLast((x) => !/^\d+$/.test(x)) ?? "";
    if (name && ADDED.test(name) && !/^\d+$/.test(at.at(-1)!)) out.push({ kind: "field", name, at, says: `"${name}" is a field of their own, so its name and what it takes must be checked in the account` });
    // The key of a key and its value is a name the writer picks, as in a tag or a property.
    if (isObject(v)) return Object.entries(v).forEach(([k, x]) => { if (!(k === "key" && "value" in v)) look(x, [...at, k]); });
    if (known(v) || (typeof v !== "string" && typeof v !== "number") || v === "" || !CHOSEN.test(name) || ADDED.test(name)) return;
    const s = shapeFor(op, at);
    if (s?.choices || s?.format === "date" || s?.format === "date-time" || SHARED.test(String(v)) || listed.has(String(v).toLowerCase())) return;
    if (op.params.some((p) => p.name === at[0] && (isSetting(p) || p.choices))) return;
    out.push({ kind: "code", name, at, value: v, says: `"${name}" is ${JSON.stringify(v)}, which only their own account can confirm` });
  };
  look(given, []);
  return out;
}
function shapeFor(op: Operation, at: string[]): Shape | undefined {
  const p = op.params.find((x) => x.name === at[0]);
  return p && at.length === 1 ? paramShape(p) : shapeAt(op.body, at.map((x) => (/^\d+$/.test(x) ? "*" : x))).shape;
}
