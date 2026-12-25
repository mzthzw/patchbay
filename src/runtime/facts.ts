// The vendor's known rules (catalogue/facts) held against a call, and what real answers have taught since. One reading of
// them serves the checker, the practice platforms and the running agent.
import type { Facts, Hold } from "../catalogue/facts.ts";
import type { Operation, Shape } from "../catalogue/types.ts";
import { isObject } from "./calls.ts";
import { matches } from "./rules.ts";
import { empty, evaluate, text } from "./values.ts";

const bare = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const single = (s: string) => bare(s).replace(/ies$/, "y").replace(/([^s])s$/, "$1");

/** Whether a rule is about this call: by record ("invoice"), by id, or by a pattern of ids. */
export const about = (hold: Hold, op: Operation, record = op.record): boolean => hold.on.split(/\s*,\s*/).some((on) => (on.includes(".") ? matches(on, op.id) || on === op.alias : [single(record), single(op.record)].includes(single(on))));

/** Values under a name, looked for in the record and in the groups of fields inside it. */
export function under(value: unknown, name: string, deep = 3): unknown[] {
  const [head, ...rest] = name.split(".");
  if (Array.isArray(value)) return value.flatMap((v) => under(v, name, deep));
  if (!isObject(value)) return [];
  const own = Object.entries(value).filter(([k]) => bare(k) === bare(head!)).map(([, v]) => v);
  if (own.length) return rest.length ? own.flatMap((v) => under(v, rest.join("."), deep)) : own;
  return deep > 0 ? Object.values(value).flatMap((v) => (isObject(v) || Array.isArray(v) ? under(v, name, deep - 1) : [])) : [];
}

export interface Break { at: string; says: string; from: string; why: "missing" | "value" | "move"; choices?: string[] }

/**
 * Rules a request breaks. `record` is what it sends, `now` the record as it stands, `unknown` tells values that are not
 * known yet. Rules in words alone are not judged here; see `advice`.
 */
export function breaks(facts: Facts | undefined, op: Operation, record: unknown, options: { kind?: string; now?: unknown; unknown?: (v: unknown) => boolean } = {}): Break[] {
  const out: Break[] = [];
  if (!facts || op.effect === "read" || op.effect === "delete") return out;
  const { now, unknown = () => false } = options;
  // Several sent at once, as { Invoices: [{ ... }, { ... }] }, are held to it one by one.
  const wrapped = isObject(record) ? Object.entries(record).find(([k, v]) => Array.isArray(v) && v.length > 0 && v.every(isObject) && [single(op.record), single(options.kind ?? op.record)].includes(single(k)))?.[1] : undefined;
  const each = Array.isArray(record) ? record : wrapped ? (wrapped as unknown[]).map((r) => ({ ...(record as object), ...(r as object) })) : [record];
  for (const hold of facts.holds) {
    if (!about(hold, op, options.kind)) continue;
    for (const r of each) {
      if (unknown(r)) continue;
      if ("needs" in hold) {
        // What a new one needs. A change sends only what changes, unless the rule says when it applies.
        if (hold.when === undefined ? op.effect !== "create" && op.effect !== "money" && op.effect !== "send" : !applies(hold.when, op, r, now, unknown)) continue;
        // A template, a saved form: the same thing given another way.
        if (hold.unless?.some((name) => [...under(r, name), ...under(now, name)].some((v) => unknown(v) || !empty(v)))) continue;
        for (const need of hold.needs) {
          // Facts sometimes name a field as the screen does. One the call has no field for is told in words, not judged.
          if (!has(op.body, need) && !op.params.some((p) => bare(p.name) === bare(need))) continue;
          const got = [...under(r, need), ...under(now, need)];
          if (!got.some((v) => unknown(v) || !empty(v))) out.push({ at: need, why: "missing", says: hold.says, from: hold.from });
        }
      } else if ("moves" in hold) {
        const to = under(r, hold.field).find((v) => !unknown(v));
        if (to === undefined) continue;
        const every = [...new Set([...Object.keys(hold.moves), ...Object.values(hold.moves).flat()])];
        const was = under(now, hold.field)[0];
        const same = (a: unknown, b: unknown) => bare(text(a)) === bare(text(b));
        if (!every.some((s) => same(s, to))) out.push({ at: hold.field, why: "move", says: hold.says, from: hold.from, choices: every });
        else if (was !== undefined && !same(was, to)) { const next = Object.entries(hold.moves).find(([s]) => same(s, was))?.[1]; if (next && !next.some((s) => same(s, to))) out.push({ at: hold.field, why: "move", says: `it cannot go from ${text(was)} to ${text(to)}${next.length ? `, only to ${next.join(" or ")}` : ""}. ${hold.says}`, from: hold.from, choices: next }); }
      } else if ("field" in hold && (hold.most !== undefined || hold.pattern !== undefined || hold.choices)) {
        for (const v of under(r, hold.field)) {
          if (v === undefined || v === null || unknown(v)) continue;
          // A code where the facts list names on the screen, or the other way round: the two cannot be compared.
          if (hold.choices && /^-?\d+$/.test(text(v)) !== hold.choices.some((c) => /^-?\d+$/.test(c))) continue;
          const long = Array.isArray(v) ? v.length : typeof v === "number" ? v : text(v).length;
          const off = (hold.most !== undefined && long > hold.most) || (hold.choices && !hold.choices.some((c) => bare(c) === bare(text(v)))) || (hold.pattern !== undefined && !fits(hold.pattern, text(v)));
          if (off) out.push({ at: hold.field, why: "value", says: hold.says, from: hold.from, ...(hold.choices ? { choices: hold.choices } : {}) });
        }
      }
    }
  }
  return out;
}
/** Whether a call has a field of this name anywhere near the top, or takes any. */
function has(s: Shape | undefined, name: string, deep = 4): boolean {
  const [head, ...rest] = name.split(".");
  if (!s || deep < 0) return false;
  if (s.type === "any" || s.other || (s.type === "object" && !s.fields)) return true;
  if (s.type === "array") return has(s.items, name, deep);
  return Object.entries(s.fields ?? {}).some(([k, f]) => (bare(k) === bare(head!) ? !rest.length || has(f, rest.join("."), deep) : (f.fields || f.items) && has(f, name, deep - 1)));
}
const fits = (pattern: string, v: string) => { try { return new RegExp(pattern).test(v); } catch { return true; } };

/** `when` is an effect ("create"), or a condition on the fields sent ("Status = AUTHORISED"). One that cannot be judged does not apply. */
function applies(when: string, op: Operation, record: unknown, now: unknown, unknown: (v: unknown) => boolean): boolean {
  const w = when.trim().toLowerCase();
  if (["create", "change", "delete", "send", "money", "access"].includes(w)) return op.effect === w;
  const m = /^([\w.]+)\s*(=|==|is|!=)\s*"?([^"]+?)"?$/i.exec(when.trim());
  if (!m) return false;
  const v = [...under(record, m[1]!), ...under(now, m[1]!)][0];
  if (unknown(v)) return false;
  const same = m[3]!.split(/\s*(?:,|\bor\b)\s*/).some((x) => bare(x) === bare(text(v)));
  return m[2] === "!=" ? !same : same;
}

/** Rules in words that concern a call: for the model and the person, not for a check. */
export const advice = (facts: Facts | undefined, op: Operation, kind?: string): { says: string; from: string }[] =>
  (facts?.holds ?? []).filter((h) => about(h, op, kind) && !("needs" in h) && !("moves" in h) && !("field" in h && ("most" in h || "pattern" in h || "choices" in h)) && (!("effect" in h) || !h.effect || h.effect === op.effect)).map(({ says, from }) => ({ says, from }));

/** How a real answer differed from the description. See src/server/connect.ts. */
export interface Lesson { call: string; differs: "field missing" | "field added" | "type" | "refused" | "status"; where: string; described: string; found: string }

/** The call as its service really behaves, as far as is known. `where` is a path such as "result.Invoices.*.DueDate" or "body.Contact". */
export function taught(op: Operation, lessons: Lesson[]): Operation {
  const mine = lessons.filter((l) => l.call === op.id);
  if (!mine.length) return op;
  const out = structuredClone(op);
  for (const l of mine) {
    const [side, ...path] = l.where.split(".");
    const root = side === "body" ? out.body : side === "result" ? out.result : undefined;
    const name = path.pop();
    if (!root || !name) continue;
    let at: Shape | undefined = root;
    for (const p of path) at = p === "*" ? at?.items : at?.fields?.[p];
    while (at?.type === "array") at = at.items;
    if (!at) continue;
    if (l.differs === "field missing") delete at.fields?.[name];
    else if (l.differs === "field added" || l.differs === "type") (at.fields ??= {})[name] = shapeNamed(l.found, at.fields[name]);
    else if (l.differs === "refused" && /need|requir|missing/i.test(l.found)) at.required = [...new Set([...(at.required ?? []), name])];
  }
  return out;
}
const shapeNamed = (type: string, had?: Shape): Shape => (["object", "array", "string", "number", "integer", "boolean"].includes(type) ? had?.type === type ? had : { type: type as Shape["type"] } : had ?? { type: "any" });
export { evaluate };
