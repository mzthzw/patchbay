import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { allOf, begun, examples, holding, inside, single } from "../../src/basic/examples.ts";
import { follows, seen } from "../../src/basic/tries.ts";
import type { Known } from "../../src/basic/types.ts";
import { technical } from "../../src/basic/words.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint, Test } from "../../src/blueprint/types.ts";
import { path, play } from "../../src/path/index.ts";
import { runTest } from "../../src/runtime/trial.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8")), shelf = shelfAt(fileURLToPath(new URL("../../", import.meta.url)));
const made = read("../../bench/dev/basic/agents.json") as Blueprint[], sixty = (read("./sixty.json") as { made: { b: Blueprint }[] }).made.map((m) => m.b);
const k: Known = { call: (id) => { const o = shelf.get(id); return o && { id: o.id, title: o.title, record: o.record, effect: o.effect }; }, platform: (id) => shelf.platform(id)?.name };
const late = made.find((b) => b.name === "late-payers")!;

test("examples of whole work, played as they are written, do what they say", { timeout: 300_000 }, async () => {
  for (const b of made) { const all = examples(b, k); assert.ok(all.length >= 2, b.name); for (const t of all) { const r = await runTest({ blueprint: b, version: "1", calls: shelf } as unknown as Parameters<typeof runTest>[0], t); assert.ok(r.ok, `${b.name}, ${t.name}: ${JSON.stringify(r.met.filter((m) => !m.ok))}`); assert.deepEqual(r.notes, [], t.name); } }
});
test("the late payers have the one that asked for more time, and nobody writes to them", () => {
  const [t] = examples(late, k), w = inside(late, k, t!); assert.equal(t!.name, "Monday 08:30: three customers are late, one has asked for more time"); assert.equal(w.day, "Monday 15 June");
  const letters = w.should.filter((s) => s.letter).map((s) => JSON.stringify(s.letter)); assert.equal(letters.length, 2); assert.ok(!letters.some((l) => /pellmarsh/i.test(l)), "the one who asked is left alone");
  const rows = w.has.flatMap((g) => g.rows.map((r) => `${r.name}: ${r.facts.join(", ")}`)); assert.ok(rows.includes("Alderbrook Joinery: INV-0412, due 29 May, 17 days late, £640"), rows.join("\n")); assert.ok(rows.some((r) => /Pellmarsh Catering: May pay by 30 June/.test(r)));
});
test("nothing told of an example speaks of insides, and everybody in it is invented", () => {
  for (const b of [...made, ...sixty]) for (const t of [...examples(b, k), ...b.tests]) {
    const w = inside(b, k, t), says = [w.day, w.answer ?? "", ...w.has.map((g) => g.what), ...w.should.map((s) => s.says.replace(/“[^”]*”/g, ""))]; const names = b.platforms.map((x) => k.platform(x.id) ?? x.id), bare = (s: string) => names.reduce((x, n) => x.replaceAll(n, ""), s); for (const s of says) { assert.deepEqual(technical(bare(s)), [], `${b.name}, ${t.name}: ${s}`); assert.doesNotMatch(s, /undefined|\bNaN\b/); }
  }
  for (const b of [...made, ...sixty]) for (const t of examples(b, k)) for (const m of JSON.stringify(t).match(/[\w.]+@[\w.]+/g) ?? []) assert.match(m, /\.example$/);
});
test("a button pressed once is no example of its work", () => {
  for (const b of made) for (const t of b.tests) assert.equal(single(t), !t.given, t.name); for (const b of made) for (const t of examples(b, k)) assert.ok(!single(t), t.name);
  const reply = { name: "Reply on a ticket", say: ["Please reply on a ticket."], script: [{ use: "list_threads" }, { use: "reply" }, { say: "Done." }], then: [{ asks: true }] } as Test; assert.ok(single(reply), "also where it looks up first which one"); assert.ok(!single({ ...reply, name: "The late ones", say: ["Please chase the late ones."] }));
});
test("where nothing here fits what it does, there is no example", () => {
  assert.deepEqual(examples({ ...late, tools: [] }, k), []); assert.deepEqual(examples({ ...late, job: "Keep the calendar tidy", tools: late.tools.filter((t) => t.name === "send_mail") }, k), []);
});
test("it is the day on which the agent begins", () => {
  const on = (cron: string) => { const { today, label } = begun({ starts: [{ on: "schedule", cron, zone: "Europe/London", do: "" }] }); return `${today} ${label}`; };
  assert.equal(on("30 8 * * 1"), "2026-06-15 Monday 08:30"); assert.equal(on("0 17 * * 5"), "2026-06-19 Friday 17:00"); assert.equal(on("0 9 1 * *"), "2026-07-01 Wednesday 09:00"); assert.equal(on("*/15 * * * *"), "2026-06-15 Monday 09:15"); assert.equal(begun({ starts: [{ on: "message" }] }).own, false);
});
test("an example stands where it stood when it is kept, when its hour changes and when another one goes", () => {
  const keys = (b: Blueprint) => allOf(b, k).map((x) => x.key), was = keys(late), first = allOf(late, k)[0]!; assert.equal(first.made, true); assert.equal(new Set(was).size, was.length);
  const kept = { ...late, tests: [...late.tests, first.test] }; assert.deepEqual(keys(kept), was); assert.equal(allOf(kept, k)[0]!.made, undefined); assert.equal(allOf(kept, k)[0]!.test, first.test);
  const later = { ...kept, starts: kept.starts.map((s) => s.on === "schedule" ? { ...s, cron: "0 10 * * 2" } : s) } as Blueprint; assert.deepEqual(keys(later), was);
  assert.deepEqual(holding([], ["a", "b", "c"]), ["a", "b", "c"]); assert.deepEqual(holding(["a", "b", "c"], ["b", "c", "a"]), ["a", "b", "c"]); assert.deepEqual(holding(["b", "c"], ["a", "b", "x", "c", "y"]), ["a", "b", "x", "c", "y"]); assert.deepEqual(holding(["a", "b", "c"], ["a", "c"]), ["a", "b", "c"]);
});
test("the bead is at each thing as it is told, at the question while it is open, and never goes back", async () => {
  for (const [n, end] of [[0, "done"], [2, "refused"]] as const) {
    const t = examples(late, k)[n]!, r = await runTest({ blueprint: late, version: "1", calls: shelf } as unknown as Parameters<typeof runTest>[0], t), run = r.runs[0]!, all = seen(late, k, [run], t), f = follows(play(path(late, {}), run), run, all);
    assert.equal(f.at.length, all.length); assert.equal(f.play.beats.filter((x) => x.station.startsWith("starts.")).length, 1, "it begins once"); let last = -1; for (const a of f.at) { assert.ok(a.open > last && a.done >= a.open, JSON.stringify(f.at)); last = a.done; }
    all.forEach((x, i) => { if (x.kind !== "did") return; const q = f.play.beats[f.at[i]!.open]!; assert.match(q.station, /\.yes$/); assert.equal(q.state, end); });
  }
});
