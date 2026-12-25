// What a company has said for all its agents: options/<name>.yaml, read and written with its comments left as they are.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Access, Rules } from "../blueprint/types.ts";
import type { Fixed } from "../runtime/access.ts";
import { Mistake } from "../cli/types.ts";
import { fact } from "./company.ts";
import { said, tidy } from "./kinds.ts";
import { GONE } from "./read.ts";
import { find, fits, used } from "./shown.ts";
import type { House } from "./types.ts";

/** Most who ask have no such file, and this one takes a tenth of a second to load. */
const parseDocument: typeof import("yaml").parseDocument = (...a) => (createRequire(import.meta.url)("yaml") as typeof import("yaml")).parseDocument(...a);

const FOLDER = "options", NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const houses = (root: string): string[] => { const d = join(root, FOLDER); return existsSync(d) ? readdirSync(d).filter((f) => f.endsWith(".yaml") && NAME.test(f.slice(0, -5))).map((f) => f.slice(0, -5)).sort() : []; };

/** What is wrong with a file, a sentence each. */
export function faults(v: unknown): string[] {
  if (!isObject(v)) return ["it is empty"]; const out: string[] = [];
  if (v.patchbay !== 1) out.push('it should begin with "patchbay: 1"');
  for (const k of Object.keys(v)) if (!["patchbay", "name", "title", "set", "fixed", "access", "never"].includes(k)) out.push(`there is no "${k}" here`);
  for (const k of ["set", "access"]) if (v[k] !== undefined && !isObject(v[k])) out.push(`"${k}" should be names with a value each`);
  for (const k of ["fixed", "never"]) if (v[k] !== undefined && !(Array.isArray(v[k]) && (v[k] as unknown[]).every((x) => typeof x === "string"))) out.push(`"${k}" should be a list`);
  const id = (x: string, f: (o: ReturnType<typeof find>) => void) => { try { const o = find(x); if (o.of) out.push(`${x}: a company says it for all of them, without [${o.of}]`); else f(o); } catch (e) { if (!GONE[x]) out.push((e as Error).message); } };
  for (const [k, x] of Object.entries(isObject(v.set) ? v.set : {})) if (fact(k)) { const w = x === null ? undefined : fact(k)!.wrong(x); if (w) out.push(`${fact(k)!.label}: ${w}`); } else id(k, ({ option }) => fits(option, x));
  for (const k of Array.isArray(v.fixed) ? (v.fixed as unknown[]).filter((x): x is string => typeof x === "string") : []) id(k, () => { if (!isObject(v.set) || v.set[k] === undefined) out.push(`${k} is fixed, and nothing is set for it`); });
  return out;
}
const clean = (v: Record<string, unknown>, name: string): House => ({ patchbay: 1, name, title: typeof v.title === "string" ? v.title : name, set: isObject(v.set) ? Object.fromEntries(Object.entries(v.set).filter(([k]) => !GONE[k])) : {}, ...(Array.isArray(v.fixed) ? { fixed: (v.fixed as string[]).filter((k) => !GONE[k]) } : {}), ...(isObject(v.access) ? { access: v.access as Record<string, Access> } : {}), ...(Array.isArray(v.never) ? { never: v.never as string[] } : {}) });

export function openHouse(root: string, name: string): House {
  const doc = parseDocument(readFileSync(join(root, FOLDER, `${name}.yaml`), "utf8")), v = doc.errors.length ? undefined : (doc.toJS() as unknown);
  const bad = doc.errors.length ? [doc.errors[0]!.message.split("\n")[0]!] : faults(v); if (bad.length) throw new Mistake(`options/${name}.yaml: ${bad.join("; ")}`);
  return clean(v as Record<string, unknown>, name);
}
/** All files together, in the order of their names; a later one wins. Nothing: the company has said nothing yet. A file with a fault stops everything: what it fixed must not be lost without a word. */
export function houseOf(root: string): House | undefined {
  const all = houses(root).map((n) => openHouse(root, n)); if (all.length < 2) return all[0];
  return all.reduce((a, b) => ({ ...a, title: b.title, set: { ...a.set, ...Object.fromEntries(Object.entries(b.set).filter(([k]) => !a.fixed?.includes(k))) }, fixed: [...new Set([...(a.fixed ?? []), ...(b.fixed ?? [])])], access: { ...b.access, ...a.access }, never: [...new Set([...(a.never ?? []), ...(b.never ?? [])])] }));
}
/** What stands over every agent when it decides on a call: the shape src/runtime/access.ts holds to. */
export function fixedOf(h: House | undefined): Fixed | undefined {
  if (!h) return undefined;
  const ask = Object.fromEntries((h.fixed ?? []).filter((k) => /^rules\.(create|change|delete|send|money)$/.test(k)).map((k) => [k.slice(6), h.set[k]])) as Rules["ask"], never = [...(h.never ?? []), ...(h.fixed?.includes("rules.never") ? (h.set["rules.never"] as string[]) : [])];
  const out: Fixed = { ...(Object.keys(ask).length ? { ask } : {}), ...(never.length ? { never } : {}), ...(h.access && Object.keys(h.access).length ? { access: h.access } : {}) };
  return Object.keys(out).length ? out : undefined;
}

export const sayFact = (v: unknown): string => (v === "person" ? "whoever asked" : Array.isArray(v) ? v.join(", ") : isObject(v) ? `${v.name} (${v.email})` : String(v));

/** Changes one setting for all agents. null takes it out. */
export function setHouse(root: string, name: string, id: string, value: unknown, how: { fixed?: boolean; title?: string } = {}): { house: House; did: string } {
  if (!NAME.test(name)) throw new Mistake(`"${name}" cannot be a file's name: small letters, figures and dashes`);
  const f = fact(id), { option: o, of } = f ? { option: undefined, of: undefined } : find(id); if (f && how.fixed) throw new Mistake(`${f.label} is a fact about the company: there is nothing in an agent to fix`);
  if (f && value !== null) { const w = f.wrong(value); if (w) throw new Mistake(`${f.label}: ${w}`); }
  if (o && of) throw new Mistake(`a company says it for all of them: ${o.id}`); if (o && !used(o)) throw new Mistake(`"${o.label}" is not in use yet`); if (o && value !== null) { fits(o, value); value = tidy(o.value, value); }
  const file = join(root, FOLDER, `${name}.yaml`), had = existsSync(file); if (had) openHouse(root, name);
  const doc = parseDocument(had ? readFileSync(file, "utf8") : `# What holds for every agent of this company. An agent may differ, but not in what is fixed.\npatchbay: 1\nname: ${name}\ntitle: ${JSON.stringify(how.title ?? name)}\nset: {}\n`);
  if (value === null) doc.deleteIn(["set", id]); else doc.setIn(["set", id], doc.createNode(value));
  const set = doc.get("set") as { flow?: boolean } | undefined; if (set) set.flow = false;
  const was = ((doc.toJS() as { fixed?: string[] }).fixed ?? []), fixed = value === null || how.fixed === false ? was.filter((x) => x !== id) : how.fixed && !was.includes(id) ? [...was, id] : was;
  if (fixed.length) doc.set("fixed", doc.createNode(fixed)); else doc.delete("fixed");
  mkdirSync(join(root, FOLDER), { recursive: true }); const next = `${file}.${process.pid}.new`; writeFileSync(next, String(doc)); renameSync(next, file);
  return { house: openHouse(root, name), did: !o ? `${f!.label}: ${value === null ? "taken out" : sayFact(value)}` : value === null ? `${o.label}: each agent decides for itself again` : `${o.label}: ${said(o.value, value)}, for all agents${fixed.includes(id) ? ", and none may differ" : ""}` };
}
