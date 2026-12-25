// Checks the files in catalogue/facts against src/catalogue/facts.ts. node tools/check-facts.ts [platform ...]
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const folder = fileURLToPath(new URL("../catalogue/facts/", import.meta.url));
const names = process.argv.length > 2 ? process.argv.slice(2) : readdirSync(folder).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
type Row = Record<string, unknown>;
const one = (list: string) => (v: unknown) => list.split(" ").includes(v as string) || `one of ${list}`;
const text = (v: unknown) => (typeof v === "string" && v.trim() !== "") || "text";
const link = (v: unknown) => (typeof v === "string" && /^https:\/\/\S+$/.test(v)) || "an https address";
const yes = (v: unknown) => typeof v === "boolean" || "true or false";
const number = (v: unknown) => (typeof v === "number" && v > 0) || "a number";
const list = (v: unknown) => (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === "string")) || "a list of text";
const pattern = (v: unknown) => { try { new RegExp(v as string); return typeof v === "string" || "a pattern"; } catch { return "a pattern that works"; } };
const any = () => true;
type Rule = (v: unknown) => true | boolean | string;

let bad = 0;
for (const name of names) {
  const wrong: string[] = [];
  /** Keys starting with ? may be left out. Any key not named is wrong. */
  const check = (at: string, row: unknown, rules: Record<string, Rule>) => {
    if (typeof row !== "object" || row === null || Array.isArray(row)) return void wrong.push(`${at}: must be an object`);
    for (const [k, rule] of Object.entries(rules)) {
      const key = k.replace("?", ""), v = (row as Row)[key];
      if (v === undefined) { if (!k.startsWith("?")) wrong.push(`${at}.${key}: missing`); continue; }
      const said = rule(v); if (said !== true) wrong.push(`${at}.${key}: must be ${said || "different"}`);
    }
    for (const key of Object.keys(row)) if (!(key in rules) && !(`?${key}` in rules)) wrong.push(`${at}.${key}: not a known field`);
  };
  const each = (at: string, rows: unknown, rules: Record<string, Rule>) => (Array.isArray(rows) ? rows.forEach((r, i) => check(`${at}[${i}]`, r, rules)) : wrong.push(`${at}: must be a list`));
  let f: Row;
  try { f = JSON.parse(readFileSync(`${folder}${name}.json`, "utf8")); } catch (e) { console.log(`${name}: ${(e as Error).message}`); bad++; continue; }
  check(name, f, { platform: (v) => v === name || `"${name}"`, read: (v) => /^\d{4}-\d\d-\d\d$/.test(String(v)) || "a date", before: any, ways: any, "?sandbox": any, "?always": any, "?hello": any, "?limits": any, holds: any, "?errors": any, "?repeat": any, "?money": any, "?events": any });
  each("before", f.before, { id: text, says: text, who: one("you admin vendor"), "?takes": text, "?only": one("sandbox live write others"), "?at": link, from: link });
  each("ways", f.ways, { auth: one("oauth-code oauth-client key basic jwt signed"), name: text, as: one("person service"), fields: any, "?back": one("http-localhost https-only device paste unknown"), make: link, "?lasts": text, from: link });
  for (const [i, w] of ((f.ways as Row[]) ?? []).entries()) {
    each(`ways[${i}].fields`, w.fields, { name: text, label: text, secret: yes, find: text, "?example": text, "?pattern": pattern });
    if (w.auth === "oauth-code" && !w.back) wrong.push(`ways[${i}].back: missing for a sign-in`);
  }
  if (f.sandbox) check("sandbox", f.sandbox, { name: text, get: link, free: (v) => v === "not stated" || yes(v), "?host": text, "?differs": text, from: link });
  if (f.always) each("always", f.always, { in: one("header query path"), name: text, value: text, from: link });
  if (f.hello) check("hello", f.hello, { "?call": text, method: one("GET POST"), path: text, "?base": link, name: text, from: link });
  if (f.limits) each("limits", f.limits, { says: text, "?perMinute": number, "?perDay": number, "?atOnce": number, "?wait": text, from: link });
  each("holds", f.holds, { on: text, "?needs": list, "?when": text, "?unless": list, "?after": text, "?field": text, "?moves": any, "?most": number, "?pattern": pattern, "?choices": list, "?effect": one("read create change delete send money access"), says: text, from: link });
  // Whoever is stopped is told the other way too.
  for (const [i, h] of ((f.holds ?? []) as Row[]).entries()) for (const u of (h.unless ?? []) as string[]) if (!String(h.says).includes(u)) wrong.push(`holds[${i}].says: names no "${u}", which it may be given instead`);
  if (f.errors) check("errors", f.errors, { shape: one("problem own"), reason: text, example: any, from: link });
  if (f.repeat) {
    const r = f.repeat as Row;
    check("repeat", r, { "?header": text, "?field": text, "?directive": text, "?on": any, "?names": (v) => v === true || "true or left out", "?key": any, "?lasts": number, says: text, from: link });
    if (r.on) check("repeat.on", r.on, { "?effects": list, "?methods": list, "?calls": list });
    if (r.key) check("repeat.key", r.key, { "?like": one("uuid hex"), "?starts": text, "?most": number });
    if (r.directive && !r.on) wrong.push("repeat.directive: needs `on`, the calls that take it");
  }
  if (f.money) check("money", f.money, { unit: one("smallest whole"), "?places": any, says: text, from: link });
  if (f.events) check("events", f.events, { how: one("webhook poll stream none"), "?signed": text, says: text, from: link });
  if (wrong.length) { bad++; console.log(`${name}\n  ${wrong.slice(0, 20).join("\n  ")}`); }
  else console.log(`${name}: ${(f.before as []).length} needs, ${(f.ways as []).length} ways in, ${(f.holds as []).length} rules${f.sandbox ? ", sandbox" : ""}`);
}
process.exitCode = bad ? 1 : 0;
