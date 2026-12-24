// What must hold for every compiled platform. tools/compile.ts runs this at the end and fails where something does not.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Catalogue } from "../src/catalogue/index.ts";
import type { Facts } from "../src/catalogue/facts.ts";
import { hasBlank, near } from "../src/catalogue/names.ts";
import { about } from "../src/runtime/facts.ts";
import { open, type Kept, type PlatformFile } from "../src/catalogue/store.ts";
import type { Operation, Platform, Shape } from "../src/catalogue/types.ts";

const MADE_UP = /<[^>]*>|\/\/(www\.)?(your|my)[-_](\w)|[/.](example|acme|contoso)\.|\bexample\.(com|org|net)|localhost|127\.0\.0\.1|\$\{|\{\{/i;
const LISTS = new Set([",", "[]", " ", "|", "\t"]);

/** Faults in one platform's file, each with the first few calls it was seen in. */
export function faultsIn(file: PlatformFile, platform: Platform): string[] {
  const seen = new Map<string, string[]>();
  const say = (what: string, where: string) => { const at = seen.get(what); if (at) at.push(where); else seen.set(what, [where]); };
  const name = (n: string, what: string, where: string) => { if (n.includes("\\")) say(`a backslash in the name of a ${what}`, `${where}: ${n}`); };
  const blanks = new Set(platform.blanks.map((b) => b.name));
  const ids = new Set<string>();
  const walk = (s: Kept, where: string) => {
    if (s.ref !== undefined && !file.shapes[s.ref]) say("a shape that is not there", where);
    for (const [k, f] of Object.entries(s.fields ?? {})) { name(k, "field", where); walk(f, where); }
    const whole = s.required && open(s, file.shapes).fields;
    for (const r of s.required ?? []) if (!whole || !Object.hasOwn(whole, r)) say("a required field that is not there", `${where}: ${r}`);
    if (s.items) walk(s.items, where);
    if (s.other) walk(s.other, where);
  };
  file.shapes.forEach((s, i) => walk(s, `shape ${i}`));
  for (const o of file.operations) {
    if (ids.has(o.id)) say("the same id twice", o.id);
    ids.add(o.id);
    if (!/^[a-z\d]+(-[a-z\d]+)*(\.[a-z\d]+(-[a-z\d]+)*)+$/.test(o.id) || !o.id.startsWith(`${platform.id}.`)) say("an id out of shape", o.id);
    if (!o.title || o.title.length > 79) say("a title that is empty or too long", o.id);
    name(o.title, "call", o.id); name(o.record, "record", o.id); name(o.call.path, "path", o.id);
    const base = o.call.base ?? "";
    if (base && MADE_UP.test(base)) say("a made-up address", `${o.id}: ${base}`);
    if (base && !/^[a-z]+:\/\/[^/]+$/.test(base)) say("a base that is not an address", `${o.id}: ${base}`);
    if (MADE_UP.test(o.call.path)) say("a made-up part in a path", `${o.id}: ${o.call.path}`);
    if (!o.call.path.startsWith("/")) say("a path that does not begin with a slash", o.id);
    // Every blank is filled from a parameter or from what the person says once about their account.
    const given = new Set(o.params.filter((p) => p.in === "path").map((p) => p.name));
    for (const b of hasBlank(base)) if (!blanks.has(b)) say("a blank in an address that nobody is asked to fill in", `${o.id}: ${b}`);
    for (const b of hasBlank(o.call.path)) if (!blanks.has(b) && !given.has(b)) say("a blank in a path that is no parameter", `${o.id}: ${b}`);
    for (const p of o.params) {
      name(p.name, "parameter", o.id);
      if (p.list && (!LISTS.has(p.list) || !p.type.endsWith("[]"))) say("a way to write a list on what is no list", `${o.id}: ${p.name}`);
    }
    if (o.body) walk(o.body, o.id);
    if (o.result) walk(o.result, o.id);
  }
  return [...seen].map(([what, at]) => `${what}, ${at.length} time${at.length === 1 ? "" : "s"}: ${at.slice(0, 4).join("; ")}`);
}

export interface Must { params?: string[]; /** Parameter to how its list is written; "" for a repeated name. */ lists?: Record<string, string>; body?: string[]; result?: string[] }
const has = (s: Shape | undefined, path: string): boolean => { let at = s; for (const step of path.split(".").filter(Boolean)) { while (at?.items) at = at.items; at = at?.fields?.[step] ?? at?.other; } return !!at; };
/** Calls that have gone wrong once, or that everything leans on, and what each must have. */
export function mustFaults(must: Record<string, Must>, get: (id: string) => Operation | undefined): string[] {
  return Object.entries(must).flatMap(([id, m]) => {
    const o = get(id);
    if (!o || o.id !== id) return [`${id} is not there`];
    const param = (n: string) => o.params.find((p) => p.name === n);
    return [
      ...(m.params ?? []).filter((n) => !param(n)).map((n) => `${id} has no parameter ${n}`),
      ...Object.entries(m.lists ?? {}).filter(([n, how]) => !param(n)?.type.endsWith("[]") || (param(n)!.list ?? "") !== how).map(([n, how]) => `${id}: ${n} should be a list written with ${how ? JSON.stringify(how) : "its name repeated"}, and is ${JSON.stringify(param(n)?.list ?? param(n)?.type ?? null)}`),
      ...(["body", "result"] as const).flatMap((top) => (m[top] ?? []).filter((path) => !has(o[top], path)).map((path) => `${id} has no ${top}${path ? `.${path}` : ""}`)),
    ];
  });
}

/** Records and calls named in the facts files that match nothing in the platform they are about, with the nearest there is. */
export function factFaults(catalogue: Catalogue, dir: string, only?: Set<string>): string[] {
  const out: string[] = [];
  for (const file of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : []) {
    const id = file.slice(0, -5);
    if (only && !only.has(id)) continue;
    const operations = catalogue.operations(id);
    if (!operations.length) continue;
    const facts = JSON.parse(readFileSync(join(dir, file), "utf8")) as Facts;
    const records = [...new Set(operations.map((o) => o.record))];
    // Matched the way the engine matches them, so that a rule listed here is one it would never apply.
    for (const [on, hold] of new Map(facts.holds.flatMap((h) => h.on.split(/\s*,\s*/).map((on) => [on, { ...h, on }] as const)))) {
      if (operations.some((o) => about(hold, o as Operation))) continue;
      out.push(`${id}: no record "${on}"; nearest ${near(on, records).map((r) => `"${r}"`).join(", ") || "none"}`);
    }
    const hello = facts.hello;
    if (hello?.call && !catalogue.get(hello.call)) out.push(`${id}: no call "${hello.call}"; nearest ${catalogue.near(hello.call, 3).join(", ") || "none"}`);
  }
  return out;
}
