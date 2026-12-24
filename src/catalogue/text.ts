// The catalogue as plain text, for a model to read. A hit is one line. A call in full stays under about 1,200 tokens:
// what must be sent comes first and in full, the rest is named, and any part can be opened by its path.
import type { Facts } from "./facts.ts";
import type { Hit, Related } from "./index.ts";
import type { Operation, Param, Platform, Shape } from "./types.ts";
import { about } from "../runtime/facts.ts";

export const hitsText = (hits: Hit[]): string => hits.length ? hits.map((h) => `${h.id}  ${h.effect}  ${h.title}  (${h.platform}${h.deprecated ? ", being retired" : ""})`).join("\n") : "Nothing found.";

/** About four characters to a token. */
const WHOLE = 4600;
const PART = 5600;

const kind = (s: Shape): string => s.type === "array" ? `${s.items ? kind(s.items) : "any"}[]` : s.type === "object" && s.other && !s.fields ? `map of ${kind(s.other)}` : s.format ? `${s.type} ${s.format}` : s.type;
const inside = (s: Shape): Shape => { let x = s; while (x.type === "array" && x.items) x = x.items; return x; };
const pickFrom = (list: string[] | undefined, most: number) => { if (!list?.length) return ""; let out = ""; for (const c of list) { if (out.length + c.length > most) return ` one of ${out} … (${list.length})`; out += (out ? " | " : "") + c; } return ` one of ${out}`; };
const names = (s: Shape, most: number) => { const all = Object.keys(inside(s).fields ?? {}); let out = ""; for (const [i, n] of all.entries()) { if (out.length + n.length > most) return `${out}, and ${all.length - i} more`; out += (out ? ", " : "") + n; } return out; };

function wanted(name: string, s: Shape, indent: string, room: number): string[] {
  const inner = inside(s);
  const out = [`${indent}${name}: ${kind(s)}${pickFrom(inner.choices ?? s.choices, 120)}${s.note ? `. ${s.note}` : ""}`];
  const need = inner.required ?? [];
  if (inner.fields && room > 0) {
    for (const n of need) out.push(...wanted(n, inner.fields[n]!, indent + "  ", room - 1));
    const rest = Object.keys(inner.fields).filter((k) => !need.includes(k));
    if (rest.length) out.push(`${indent}  ${need.length ? "also" : "fields"}: ${names({ type: "object", fields: Object.fromEntries(rest.map((k) => [k, inner.fields![k]!])) }, 220)}`);
  }
  return out;
}

/** Fields of an object: those that must be sent, then the others while there is room, then the names of what is left. */
function fieldsText(s: Shape, room: number, all: boolean): string[] {
  const o = inside(s);
  const out: string[] = [];
  let left = room;
  const put = (lines: string[]) => { out.push(...lines); left -= lines.reduce((n, l) => n + l.length + 1, 0); };
  if (!o.fields) { put([`  ${kind(s)}${pickFrom(o.choices, 400)}`]); return out; }
  const need = o.required ?? [];
  const skip: string[] = [];
  for (const n of need) { const lines = wanted(n, o.fields[n]!, "  ", 2); if (lines.join("\n").length > left - 300 && left < room) skip.push(n); else put(lines); }
  const rest = Object.keys(o.fields).filter((k) => !need.includes(k));
  if (skip.length) put([`  also required: ${skip.join(", ")}`]);
  if (rest.length) {
    if (need.length) put([" Optional"]);
    let i = 0;
    for (; i < rest.length; i++) {
      const f = o.fields[rest[i]!]!;
      const inner = inside(f);
      const line = `  ${rest[i]}: ${kind(f)}${pickFrom(inner.choices ?? f.choices, 80)}${inner.fields ? ` {${names(f, 70)}}` : ""}${f.note && (all || rest.length <= 12) ? `. ${f.note}` : ""}`;
      if (line.length + 60 > left - Math.min(700, (rest.length - i) * 14)) break;
      put([line]);
    }
    if (i < rest.length) { let line = "  and: "; let n = i; for (; n < rest.length && line.length + rest[n]!.length < Math.max(160, left - 40); n++) line += (n > i ? ", " : "") + rest[n]; put([line + (n < rest.length ? `, and ${rest.length - n} more` : "")]); }
  }
  if (o.other) put([`  any other name: ${kind(o.other)}`]);
  return out;
}

const WRITTEN = { ",": ", joined by commas", "[]": ", sent as name[]", " ": ", joined by spaces", "|": ", joined by |", "\t": ", joined by tabs" };
const paramLine = (p: Param) => `  ${p.name} (${p.in}): ${p.type}${p.list ? WRITTEN[p.list] : ""}${pickFrom(p.choices, 120)}${p.note ? `. ${p.note}` : ""}${p.example !== undefined ? ` e.g. ${p.example}` : ""}`;

/** The vendor's rules for this call, those for its very record first, while there is room. */
function rulesText(o: Operation, facts: Facts | undefined, room: number): string[] {
  const all = (facts?.always ?? []).filter((a) => !o.params.some((p) => p.in === a.in && p.name.toLowerCase() === a.name.toLowerCase())).filter((a) => !/^(accept|content-type|authorization|user-agent)$/i.test(a.name)).map((a) => `  every call sends ${a.name} (${a.in}): ${a.value}`);
  const holds = o.effect === "read" ? [] : (facts?.holds ?? []).filter((h) => about(h, o) && (!("effect" in h) || !h.effect || h.effect === o.effect)).map((h) => `  ${h.says}${"needs" in h && !h.needs.every((n) => h.says.includes(n)) ? ` (${h.needs.join(", ")})` : ""}`);
  const out: string[] = [];
  let left = room, over = 0;
  for (const line of [...all, ...new Set(holds)]) if (line.length < left) { out.push(line); left -= line.length + 1; } else over++;
  return out.length ? ["Rules the description leaves out", ...out, ...(over ? [`  and ${over} more in the facts for ${facts!.platform}`] : [])] : [];
}

export function operationText(o: Operation, platform?: Platform, related: Related[] = [], facts?: Facts, copied?: string): string {
  const out = [o.id, `${o.title}. Effect: ${o.effect}.${o.deprecated ? " Being retired by the vendor." : ""}`];
  if (o.note) out.push(o.note);
  if (copied) out.push(`From an old copy, last changed ${copied}: the vendor publishes no description, so check this call against its own pages.`);
  out.push(`${o.call.protocol === "rest" ? o.call.method : `${o.call.protocol} ${o.call.method}`} ${o.call.base ?? platform?.host ?? ""}${o.call.path}${o.call.action ? `  action: ${o.call.action}` : ""}${o.media ? `  as ${o.media}` : ""}`);
  if (o.scopes?.length) out.push(`Scopes (${o.scopes.length > 1 ? "any one, least first" : "needed"}): ${o.scopes.slice(0, 6).join(", ")}${o.scopes.length > 6 ? ` and ${o.scopes.length - 6} more` : ""}`);
  const rules = rulesText(o, facts, 1100);
  const need = o.params.filter((p) => p.required), rest = o.params.filter((p) => !p.required);
  if (need.length) out.push("Required", ...need.slice(0, 15).map(paramLine), ...(need.length > 15 ? [`  and ${need.length - 15} more: ${need.slice(15).map((p) => p.name).join(", ").slice(0, 300)}`] : []));
  const spare = () => WHOLE - out.reduce((n, l) => n + l.length + 1, 0);
  const tail = [
    ...rules,
    ...(o.result ? [`Answer: ${kind(o.result)}${inside(o.result).fields ? ` {${names(o.result, 260)}}` : ""}`] : []),
    ...(o.pages ? [`Pages: by ${o.pages.how}, ask with ${o.pages.ask}${o.pages.next ? `, next in ${o.pages.next}` : ""}${o.pages.size ? `, size with ${o.pages.size}` : ""}`] : []),
    ...(related.length ? [`Ids it needs: ${related.slice(0, 6).map((r) => `${r.needs} from ${r.id}`).join("; ")}`] : []),
    ...(o.body || o.result ? [`Open a part with its path, e.g. ${example(o)}`] : []),
  ];
  const kept = tail.reduce((n, l) => n + l.length + 1, 0);
  if (rest.length) {
    out.push("Optional");
    const room = Math.min(o.body ? 900 : 2400, spare() - kept);
    let used = 0, i = 0;
    for (; i < rest.length; i++) { const line = paramLine(rest[i]!); if (used + line.length > room) break; used += line.length + 1; out.push(line); }
    if (i < rest.length) out.push(`  and: ${rest.slice(i).map((p) => p.name).join(", ").slice(0, 400)}`);
  }
  if (o.body) {
    out.push(`Body: ${kind(o.body)}`, ...fieldsText(o.body, Math.max(400, spare() - kept), false));
    // Where the body is a wrapper, what it wraps is what the reader came for.
    const all = inside(o.body), main = heaviest(o.body);
    if (main && !all.required?.includes(main) && spare() - kept > 700) out.push(` In body.${main}`, ...fieldsText(all.fields![main]!, spare() - kept - 40, false));
  }
  return [...out, ...tail].join("\n");
}
/** The field with the most inside it. */
function heaviest(s: Shape): string | undefined {
  let best: string | undefined, most = 2;
  for (const [k, f] of Object.entries(inside(s).fields ?? {})) { const n = Object.keys(inside(f).fields ?? {}).length + (inside(f).more ? 1 : 0); if (n > most) { most = n; best = k; } }
  return best;
}
function example(o: Operation): string {
  for (const top of ["body", "result"] as const) { const s = o[top] && inside(o[top]!); const k = s && heaviest(s); if (k) { const deeper = heaviest(s.fields![k]!); return `${top}.${k}${deeper ? `.${deeper}` : ""}`; } }
  return o.body ? "body" : "result";
}

/** One part of a call, opened by its path. */
export const partText = (id: string, part: string, s: Shape): string => [`${id}  ${part}: ${kind(s)}${s.note ? `. ${s.note}` : ""}`, ...fieldsText(s, PART, true)].join("\n");
