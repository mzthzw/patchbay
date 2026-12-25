import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { BLUEPRINT, type Schema } from "../../src/blueprint/schema.ts";
import { ownPlace, PLACES, usualOf, viewOf } from "../../src/options/full.ts";
import { GROUPS, option, options } from "../../src/options/index.ts";
import { tidy, wrong } from "../../src/options/kinds.ts";
import { parts } from "../../src/options/paths.ts";
import { READ } from "../../src/options/read.ts";
import { frontSchema, hostSchema, placeSchemas } from "../../src/options/schema.ts";
import { used } from "../../src/options/shown.ts";
import { placesText } from "../../src/options/write.ts";
import { evaluate, paths } from "../../src/runtime/values.ts";

const root = join(import.meta.dirname, "../.."), all = options();

test("ids and places stand once, in a group there is, with words for people", () => {
  assert.ok(all.length >= 250, `${all.length}`);
  for (const list of [all.map((o) => o.id), all.map((o) => o.at)]) assert.deepEqual(list.filter((x, i) => list.indexOf(x) !== i), []);
  for (const o of all) {
    assert.ok(GROUPS.some((g) => g.id === o.group), o.id); assert.ok(o.label && o.about && o.usual.why, o.id);
    const words = [o.label, o.about, o.ask ?? "", o.mind ?? "", o.usual.why, ...(o.usual.or ?? []).map((x) => x.why)].join(" ");
    assert.doesNotMatch(words, /!|\bsimply\b|\bjust\b(?! before)|\beasily\b(?! it)|powerful|seamless|—/i, o.id);
    if (o.ask) { assert.match(o.ask, /\?$/, o.id); assert.equal(o.depth, 1, o.id); }
    for (const w of o.with ?? []) assert.ok(option(w), `${o.id} goes with ${w}`);
  }
});
test("the usual value fits its own kind", () => {
  for (const o of all) for (const u of [o.usual, ...(o.usual.or ?? [])]) if (u.is !== null) assert.equal(wrong(o.value, u.is), undefined, `${o.id}: ${JSON.stringify(u.is)}`);
});
test("every condition can be read, and speaks of things there are", () => {
  const known = new Set([...Object.keys(BLUEPRINT.properties!), ...PLACES, ...Object.keys(viewOf({} as never))]);
  for (const o of all) for (const w of [o.when, ...(o.usual.or ?? []).map((x) => x.when)]) if (w) { evaluate(w, {}); for (const p of paths(w)) assert.ok(known.has(String(p[0])), `${o.id}: ${w}: ${p}`); }
});
test("what is told to the model covers every choice", () => {
  for (const o of all) if (o.tell && typeof o.tell !== "string") {
    const ids = o.value.is === "yes/no" ? ["yes", "no"] : o.value.is === "choice" ? o.value.of.map((c) => c.id) : assert.fail(o.id); assert.deepEqual(Object.keys(o.tell).sort(), ids.sort(), o.id);
  } else if (o.tell) assert.match(o.tell as string, /\{value\}/, o.id);
});
const WAITING = ["handover"], HELD: string[] = []; // HELD: the engine writes its place, and nobody sees it until then.
test("every place is one the blueprint has", () => {
  const whole: Record<string, Schema> = { ...BLUEPRINT.properties, ...placeSchemas() };
  for (const o of all) {
    const ps = parts(o.at); if (HELD.includes(o.id)) { assert.ok(!used(o), o.id); continue; } if (WAITING.includes(ps[0]!.key) && !whole[ps[0]!.key]) continue;
    if (/^(fronts|host)\[/.test(o.at) && ownPlace(o)) { for (const id of ps[0]!.of!) assert.ok((ps[0]!.key === "fronts" ? frontSchema(id) : hostSchema(id)).properties![ps.at(-1)!.key], `${o.at} for ${id}`); continue; }
    let s: Schema | undefined = { properties: whole };
    for (const p of ps) { s = s?.properties?.[p.key] ?? s?.oneOf?.map((x) => x.properties?.[p.key]).find(Boolean) ?? (typeof s?.additionalProperties === "object" ? s.additionalProperties : undefined); if (p.of && s?.items) s = s.items.oneOf ? { oneOf: s.items.oneOf } : s.items; }
    assert.ok(s, o.at);
  }
});
test("places.ts is what the list says", () => assert.equal(readFileSync(join(root, "src/options/places.ts"), "utf8"), placesText().trimEnd() + "\n", "run: node src/options/write.ts"));
test("what counts as in use is read somewhere", () => {
  const files = (d: string): string[] => readdirSync(join(root, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : f.name.endsWith(".ts") ? [`${d}/${f.name}`] : [])), source = ["src/runtime", "src/exports", "src/guards", "src/live"].flatMap(files).map((f) => readFileSync(join(root, f), "utf8")).join("\n");
  for (const id of READ) { const o = option(id); assert.ok(o, id); assert.match(source, new RegExp(`\\b${parts(o.at).at(-1)!.key}\\b`), `nothing reads ${o.at}`); }
  for (const o of all) if (used(o) && !ownPlace(o)) assert.match(source, new RegExp(`\\b${parts(o.at).at(-1)!.key}\\b`), `nothing reads ${o.at}`);
});
test("vendor facts name the vendor's page", () => { for (const o of all) for (const n of o.not ?? []) if (/\d/.test(n.why)) assert.match(n.page ?? "", /^https:\/\//, `${o.id}: ${n.why}`); });
test("what goes with a written agent reaches for nothing else", () => {
  for (const f of ["index", "make", "paths", "kinds", "full", "places", "list/answers", "list/work", "list/people", "list/fronts", "list/keeping"]) for (const [line, from] of readFileSync(join(root, `src/options/${f}.ts`), "utf8").matchAll(/^import .* from "(.+)";$/gm)) assert.ok(/^import type /.test(line) || /^\.{1,2}\/(list\/)?(index|make|paths|kinds|full|answers|work|people|fronts|keeping)\.ts$/.test(from!) || from === "../runtime/values.ts", `${f}: ${line}`);
});
test("one's own payment needs another only where another is named, and the second of two may be left to the stand-in", () => {
  const usual = (approver?: unknown) => usualOf(option("approvals.not-own")!, { does: ["money"], rules: { ask: {}, ...(approver ? { approver } : {}) } }).is;
  assert.equal(usual(), "yes"); assert.equal(usual("person"), "yes"); assert.equal(usual({ platform: "xero", call: "x", field: "y" }), "no");
  const two = option("approvals.two")!.value, whole = { over: 500, currency: "GBP" };
  assert.equal(wrong(two, whole), undefined); assert.equal(wrong(two, { ...whole, who: "Finance" }), undefined); assert.match(wrong(two, { over: 500 })!, /^Currency: it is missing/); assert.match(wrong(two, { ...whole, who: 4 })!, /^The second/);
  assert.equal(wrong(two, { ...whole, who: "" }), undefined); assert.deepEqual(tidy(two, { ...whole, who: "" }), whole);
});
