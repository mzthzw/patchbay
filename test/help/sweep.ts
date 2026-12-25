// Sends every call of a platform a request made only from its description, and holds the practice platform's answer to the
// same description.
import type { Operation, Platform, Shape } from "../../src/catalogue/types.ts";
import type { Facts } from "../../src/catalogue/facts.ts";
import { isObject, paramShape } from "../../src/runtime/calls.ts";
import { answer, build, hostOf, blanksOf } from "../../src/runtime/wire.ts";
import { PracticePlatform, TOKEN } from "../../src/practice/platform.ts";
import { NAMES_KIND, loose, one, type Kind } from "../../src/practice/kinds.ts";
import { signed } from "../../src/runtime/signed.ts";

export interface Miss { id: string; says: string }
export interface Swept { calls: number; answered: number; refused: Miss[]; odd: Miss[]; threw: Miss[] }

export async function sweep(platform: Platform, operations: Operation[], facts?: Facts): Promise<Swept> {
  const out: Swept = { calls: operations.length, answered: 0, refused: [], odd: [], threw: [] };
  const where = Object.fromEntries([...platform.blanks.map((b) => [b.name, b.example.replace(/^https?:\/\//, "")]), ...operations.flatMap((o) => blanksOf(o, platform)).filter((n) => !platform.blanks.some((b) => b.name === n)).map((n) => [n, "northwind"])]);
  const p = new PracticePlatform({ platform, operations, ...(facts ? { facts: { ...facts, holds: [] } } : {}), now: (() => { let t = Date.parse("2026-06-15T09:00:00Z"); return () => (t += 60_000); })() });
  // What is deleted is gone, so deletes come last.
  for (const op of operations.toSorted((a, b) => Number(a.effect === "delete") - Number(b.effect === "delete"))) {
    if (op.effect === "delete" && p.records(p.kinds.uses.get(op.id)!.kind).length < 6) p.reset();
    try {
      const given = ask(op, p);
      const wire = signed(build(op, platform, given, { where, always: (facts?.always ?? []).filter((a) => a.in !== "path").map((a) => ({ in: a.in, name: a.name, value: "1" })) }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN });
      const reply = await p.send(wire, op);
      const got = answer(op, reply, facts?.errors?.reason);
      if (!got.ok) { out.refused.push({ id: op.id, says: `${got.status} ${got.says} | ${JSON.stringify(given).slice(0, 200)}` }); continue; }
      out.answered++;
      const off = op.result && got.value !== undefined ? unlike(got.value, op.result, []) : undefined;
      if (off) out.odd.push({ id: op.id, says: off });
    } catch (e) { out.threw.push({ id: op.id, says: (e as Error).stack?.split("\n").slice(0, 3).join(" ") ?? String(e) }); }
  }
  void hostOf;
  return out;
}

/** Every value a call insists on, and no other. */
export function ask(op: Operation, p: PracticePlatform): Record<string, unknown> {
  const use = p.kinds.uses.get(op.id)!;
  const out: Record<string, unknown> = {};
  const named = op.params.find((x) => NAMES_KIND.test(x.name) && x.in === "path" && !x.choices && !op.call.path.endsWith(`{${x.name}}`));
  const kind = named ? p.kinds.get("Account") ?? p.kinds.get("incident") ?? use.kind : use.kind;
  if (named) out[named.name] = kind.name;
  const parts = op.call.path.split("/"), blanks = parts.flatMap((s) => [...s.matchAll(/\{\+?([^{}]+)\}/g)].map((m) => m[1]!));
  const parents: { thing: string; value: string }[] = [];
  for (const name of blanks) {
    const x = op.params.find((q) => q.in === "path" && q.name === name);
    if (!x || name in out) continue;
    if (/^(format|ext|extension)$/i.test(name) && op.call.path.includes(`}{${name}}`)) { out[name] = ".json"; continue; }
    const i = parts.findIndex((s) => s.includes(`{${name}}`) || s.includes(`{+${name}}`));
    const before = parts.slice(0, i).reverse().find((s) => s && !s.includes("{") && !/^v?\d/.test(s)) ?? "";
    const word = loose(name).replace(/(uniqid|ids?|uuid|guid|gid|sid|key|number|slug)$/, "");
    const last = name === blanks.at(-1);
    const own = last && (i === parts.length - 1 || p.kinds.get(before) === kind || p.kinds.get(word || "\0") === kind);
    const owner = own ? kind : p.kinds.get(word || "\0") ?? p.kinds.get(before);
    const rec = own ? p.under(kind, parents)[0] ?? p.records(kind)[0] : p.records(owner ?? kind)[0];
    // Named by something other than its id where the blank says so: {JournalNumber}, {login}.
    const seen = rec && p.show(rec)[name], by = own && (typeof seen === "string" || typeof seen === "number") ? seen : rec?.id;
    out[name] = x.choices?.[0] ?? by ?? sample(name, paramShape(x));
    // One that hangs from another of its kind is asked for there.
    if (own && rec) for (const x of parents) { const at = rec.within[x.thing]; if (at === undefined || at === x.value) continue; for (const k of Object.keys(out)) if (out[k] === x.value) out[k] = at; }
    if (!own) parents.push({ thing: word && !/^(or|api)?$/.test(word) ? one(word) : one(before), value: String(out[name]) });
  }
  for (const x of op.params) {
    if (!x.required || x.name in out) continue;
    out[x.name] = x.choices?.[0] ?? (x.in === "header" ? undefined : point(p, x.name, paramShape(x), kind)) ?? x.example ?? sample(x.name, paramShape(x));
  }
  if (op.body) { const b = body(op.body, p, kind); if (isObject(b)) { for (const [k, v] of Object.entries(b)) out[k] ??= v; } else out.body = b; }
  return out;
}
function point(p: PracticePlatform, name: string, s: Shape, own: Kind): unknown {
  if (s.type === "object" || s.type === "array") return undefined;
  // Named by its address: https://api.calendly.com/organizations/AAA.
  if (s.format === "uri") { const r = p.kinds.get(name) && p.records(p.kinds.get(name)!)[0], uri = r && p.show(r).uri; if (typeof uri === "string") return uri; }
  const k = /^ids?$/i.test(name) || loose(name) === own.key + "id" ? own : p.link(name, s, own), id = k && p.records(k)[0]?.id;
  return id === undefined ? undefined : s.type === "integer" || s.type === "number" ? Number(id) : id;
}
function body(s: Shape, p: PracticePlatform, own: Kind, name = ""): unknown {
  if (s.type === "array") { const id = p.link(name, s, own); return [s.items?.type !== "object" && id && !s.items?.choices?.length ? p.records(id)[0]!.id : body(s.items ?? { type: "string" }, p, own, name)]; }
  if (s.type === "object") {
    const target = name ? p.link(name, s, own) : undefined;
    return Object.fromEntries((s.required ?? []).filter((k) => !s.fields?.[k]?.readOnly).map((k) => [k, !s.fields?.[k] ? "x" : target && (loose(k) === "id" || loose(k) === target.key + "id" || loose(k) === loose(target.id)) ? p.records(target)[0]!.id : body(s.fields[k]!, p, own, k)]));
  }
  return s.choices?.[0] !== undefined ? (s.type === "integer" || s.type === "number" ? Number(s.choices[0]) : s.type === "boolean" ? s.choices[0] === "true" : s.choices[0]) : point(p, name, s, own) ?? sample(name, s);
}
function sample(name: string, s: Shape): unknown {
  if (s.choices?.length) return s.choices[0];
  if (s.type === "array") return [sample(name, s.items ?? { type: "string" })];
  if (s.type === "object") return { [s.fields ? Object.keys(s.fields)[0] ?? "x" : "x"]: "northwind" };
  if (s.type === "integer" || s.type === "number") return 1;
  if (s.type === "boolean") return true;
  if (s.format === "date") return "2026-06-01";
  if (s.format === "date-time") return "2026-06-01T09:00:00Z";
  return /mail/i.test(name) ? "a.reed@northwind.example" : "northwind";
}

/** The first thing about an answer that its description does not allow. */
export function unlike(v: unknown, s: Shape, at: string[]): string | undefined {
  if (v === null || v === undefined || s.type === "any" || s.more) return undefined;
  const here = at.join(".") || "the answer";
  const say = (what: string) => `${here} is ${JSON.stringify(v)?.slice(0, 80)}, not ${what}`;
  if (s.type === "array") { if (!Array.isArray(v)) return say("a list"); for (const [i, x] of v.entries()) { const off = s.items && unlike(x, s.items, [...at, String(i)]); if (off) return off; } return undefined; }
  if (s.type === "object") {
    if (!isObject(v)) return say("a set of fields");
    for (const [k, x] of Object.entries(v)) { const f = s.fields?.[k]; if (!f) { if (s.fields && !s.other) return `${here} has "${k}", which the description does not`; continue; } const off = unlike(x, f, [...at, k]); if (off) return off; }
    for (const k of s.required ?? []) if (v[k] === undefined && s.fields?.[k]) return `${here} lacks "${k}"`;
    return undefined;
  }
  if (s.type === "string") return typeof v === "string" ? (s.choices && !s.choices.includes(v) && v !== "" ? say(`one of ${s.choices.slice(0, 5).join(", ")}`) : undefined) : say("text");
  if (s.type === "boolean") return typeof v === "boolean" ? undefined : say("true or false");
  return typeof v === "number" ? undefined : say("a number");
}
