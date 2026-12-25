// A wish that only hints at what it works in: that is asked for first, with likely ones to press, until there is something to try.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { idle, nextAsk, unlaid } from "../../src/basic/missing.ts";
import { lay, whole } from "../../src/guide/lay.ts";
import { plan } from "../../src/guide/plan.ts";
import type { Ask } from "../../src/guide/types.ts";
import { answer, where } from "../../src/guide/where.ts";

const shelf = shelfAt(fileURLToPath(new URL("../../", import.meta.url))), zone = "Europe/London", now = "2026-10-19T09:00:00Z";
const wished = (says: string): Blueprint => { const base = whole({ name: "of-a-wish" }); return patched(base, lay(plan(says, shelf, { zone }), shelf, { base, zone, now })) as Blueprint; };
const both = (b: Blueprint) => nextAsk(b, where({ blueprint: b, zone }, shelf, { level: "basic" })), next = (b: Blueprint): Ask | undefined => both(b)?.ask;
const say = (b: Blueprint, a: Ask, v: string): Blueprint => patched(b, answer({ blueprint: b, zone }, shelf, a.id, a.kind === "many" ? [v] : v, { level: "basic", now }).patch) as Blueprint;
const HINTS = ["Twelve shops buy from me on 30 days and I lose an hour every week working out who owes what.", "Help me with my enquiries.", "Sort out holidays for the team", "Answer parents who ask about trips"];

test("a wish that only hints is asked what it works in before anything else, with likely ones to press", () => {
  for (const w of HINTS) { const b = wished(w), a = next(b); assert.ok(idle(b), w); assert.equal(a?.step, "platforms", w); assert.ok((a!.choices ?? []).filter((c) => c.id !== "none").length >= 3, w); assert.ok(a!.other, `${w}: another one can be written`); }
});

test("one press on the first of them, and it has something to try or is asked what it should do there", () => {
  for (const w of HINTS) { let b = wished(w); const a = next(b)!; b = say(b, a, a.choices![0]!.id); if (!idle(b)) continue; const then = next(b); assert.equal(then?.step, "actions", w); const c = then!.choices![0]; assert.ok(c, w); assert.ok(!idle(say(b, then!, c.id)), w); }
});

test("none leaves nothing to try, so documents are asked about, or the same again without none, and it can still be answered", () => {
  for (const w of HINTS) {
    let b = wished(w); const a = next(b)!; b = say(b, a, "none"); assert.ok(idle(b), w); const then = both(b); const again = then?.instead ?? then?.ask; if (then?.instead) assert.equal(then.ask.id, "knowledge", w);
    assert.equal(again?.step, "platforms", w); assert.ok(!again!.choices!.some((c) => c.id === "none"), w); assert.equal(again!.pick, undefined); assert.match(again!.why, /^You said none/);
    b = say(b, again!, again!.choices![0]!.id); assert.notEqual(next(b)?.id, "knowledge", w); assert.ok(!both(b)?.instead, w);
  }
});

test("an agent that has something to do keeps the guide's own order", () => {
  const b = wished("Every Monday, find the invoices in Xero that are late."), w = where({ blueprint: b, zone }, shelf, { level: "basic" }); assert.ok(!idle(b));
  assert.equal(nextAsk(b, w)?.ask.id, [w.next, ...w.also].find((a) => a && a.level === "basic" && a.kind !== "secret" && a.kind !== "wait")?.id); assert.equal(nextAsk(b, null), undefined);
});

test("documents are asked about with a way back to a system, and once", () => {
  const q = (id: string, step: Ask["step"], choices: string[]): Ask => ({ id, step, ask: id, why: "", kind: "one", choices: choices.map((c) => ({ id: c, label: c })), before: "try", level: "basic" }), b = whole({ name: "of-a-wish" }) as Blueprint;
  const none = { ask: q("platforms.mail", "platforms", ["gmail", "none"]), value: "none", by: "person" as const, did: "" }, n = nextAsk(b, { next: q("front", "front", ["web"]), also: [q("knowledge", "knowledge", ["none"])], settled: [none] });
  assert.equal(n?.ask.id, "knowledge"); assert.deepEqual(n?.instead?.choices?.map((c) => c.id), ["gmail"]);
  assert.equal(nextAsk(b, { next: q("front", "front", ["web"]), also: [], settled: [none] })?.ask.id, "platforms.mail");
});

test("one of which only the wish is there has its plan laid first, and then what was said is not asked about", () => {
  const wish = "Twelve shops buy from me on 30 days and I lose an hour every week working out who owes what.", new_ = { ...whole({ name: "of-a-wish" }), job: wish, asked: wish, starts: [], platforms: [], tools: [], fronts: [] } as unknown as Blueprint; assert.ok(unlaid(new_));
  let b = wished(wish); assert.ok(!unlaid(b)); assert.deepEqual(b.starts.flatMap((s) => s.on === "schedule" ? [s.cron] : []), ["0 9 * * 1"]); assert.notEqual(b.title, "New agent");
  const a = next(b)!; b = say(b, a, a.choices![0]!.id); const w = where({ blueprint: b, zone }, shelf, { level: "basic" }); for (const q of [w.next, ...w.also]) assert.doesNotMatch(q?.why ?? "", /Nothing in the job says/);
});
