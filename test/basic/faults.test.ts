import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { basic } from "../../bench/dev/basic/routes.ts";
import { allOf } from "../../src/basic/examples.ts";
import { braces, lines, why } from "../../src/basic/faults.ts";
import type { Known } from "../../src/basic/types.ts";
import { technical } from "../../src/basic/words.ts";
import { check } from "../../src/blueprint/check.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { madeOf } from "../../src/blueprint/used.ts";

const REPO = fileURLToPath(new URL("../../", import.meta.url)), shelf = shelfAt(REPO);
const k: Known = { call: (id) => { const o = shelf.get(id); return o && { id: o.id, title: o.title, record: o.record, effect: o.effect }; }, platform: (id) => shelf.platform(id)?.name };
const stops = (b: Blueprint) => check(b, shelf).filter((p) => p.level === "stop").map((p) => `${b.name}  ${p.at}: ${p.says}`);
type Held = { blueprint: Blueprint; revision: number; changed: number };
const served = new Map<string, Held>(), handle = basic({ agents: served, change: () => {}, full: () => ({}), tell: () => {} }), late = served.get("late-payers")!.blueprint;
/** What the server says to an agent it cannot play. */
const refusal = (b: Blueprint): string => { const root = mkdtempSync(join(tmpdir(), "patchbay-fault-")), dir = join(root, "agents", b.name); try { mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, "agent.yaml"), JSON.stringify(b, null, 2)); madeOf(root, b.name, shelf); return ""; } catch (e) { return (e as Error).message; } finally { rmSync(root, { recursive: true, force: true }); } };
/** Every step's words with two braces for one, as the guide once wrote them. */
const doubled = (b: Blueprint): Blueprint => ({ ...b, flows: JSON.parse(JSON.stringify(b.flows).replace(/\{((?:input|steps)\.[\w.]+)\}/g, "{{ $1 }}")) });

test("the agents behind these pages pass the checker, also with every example kept, and are played", { timeout: 300_000 }, async () => {
  assert.equal(served.size, 4);
  for (const { blueprint: b } of served.values()) { assert.deepEqual(stops(b), []); assert.ok(b.tools.length, `${b.name} does nothing`); const all = allOf(b, k); assert.deepEqual(stops({ ...b, tests: all.map((t) => t.test) }), []); }
  for (const h of served.values()) {
    h.blueprint = { ...h.blueprint, tests: allOf(h.blueprint, k).map((t) => t.test) }; let got: [unknown, number] | undefined;
    await handle({ path: `/api/agents/${h.blueprint.name}/test`, q: new URLSearchParams(), method: "POST", body: { tests: [h.blueprint.tests[0]!.name] }, send: (body, status = 200) => { got = [body, status]; } });
    assert.deepEqual(got, [{}, 200], h.blueprint.name);
  }
});

// Made by hand for other pages, from calls and platforms that are not all in the catalogue, and never played by the real code.
// Whoever mends one takes its name out; none is to be added.
const NOT_YET = new Set("invoice-chaser supplier-bills ticket-triage new-starters quote-builder showroom-enquiries harbour-berths rental-returns nurses two-hundred-steps".split(" "));
test("so does every other agent the stand-in serves, but for those named", { timeout: 300_000 }, async () => {
  const port = await new Promise<number>((ok) => { const s = createServer().listen(0, "127.0.0.1", () => { const at = (s.address() as { port: number }).port; s.close(() => ok(at)); }); });
  const it = spawn(process.execPath, [join(REPO, "bench/dev/server.ts"), "--port", String(port)], { stdio: ["ignore", "pipe", "pipe"] });
  try {
    let said = ""; await new Promise<void>((ok, no) => { it.stderr.on("data", (d) => { said += d; }); it.stdout.on("data", () => ok()); it.on("exit", () => no(new Error(`the stand-in did not start: ${said.slice(0, 400)}`))); });
    const get = async <T>(p: string) => (await (await fetch(`http://127.0.0.1:${port}/api${p}`)).json()) as T, rows = await get<{ name: string }[]>("/agents"); assert.ok(rows.length >= served.size);
    const all = await Promise.all(rows.filter((r) => !NOT_YET.has(r.name)).map(async (r) => (await get<{ blueprint: Blueprint }>(`/agents/${encodeURIComponent(r.name)}`)).blueprint));
    assert.deepEqual(all.flatMap(stops), []);
  } finally { it.kill(); }
});

test("two braces for one are said in plain words, and put right without touching anything else", () => {
  const bad = doubled(late), raw = refusal(bad); assert.match(raw, /one brace is enough/); const w = why(bad, k, raw, 400);
  assert.equal(w.kind, "agent"); assert.equal(w.faults.length, 1); assert.ok(w.patch); assert.deepEqual(patched(bad, w.patch), late); assert.equal(refusal(patched(bad, w.patch) as Blueprint), "");
  assert.equal(braces(late), undefined);
});

test("nothing from the inside is ever said, whatever is wrong", () => {
  const quote = served.get("quote-nudge")!.blueprint, first = late.tools[1]!;
  const cases: [string, Blueprint, RegExp, boolean][] = [
    ["a call that is not there", { ...late, tools: [{ ...first, steps: [{ id: "find", call: "xero.accounting.invoices.void" }] }], flows: [] }, /do something in Xero that cannot be done there/, false],
    ["a way of signing in that is not there", { ...late, platforms: late.platforms.map((p) => p.id === "stripe" ? { ...p, auth: "oauth2" } : p) }, /sign in to Stripe in a way that Stripe does not have/, true],
    ["a platform nobody knows", { ...late, platforms: [...late.platforms, { id: "sponsor-portal", as: "service", auth: "key" }] }, /not known here/, false],
    ["an example of something it never does", { ...late, tests: [{ name: "Never: write to anyone", say: ["Hello"], then: [{ calls: "slack.chat.post-message" }] }] }, /The example “Never: write to anyone” looks for something it never does/, false],
    ["a step that reads what is not there", { ...quote, flows: quote.flows!.map((f) => ({ ...f, steps: [...f.steps, { id: "last", title: "Tell the office", stop: "{steps.nowhere.at}" }] })) } as Blueprint, /The step “Tell the office” does not fit/, false],
  ];
  for (const [what, b, says, can] of cases) {
    const raw = refusal(b); assert.notEqual(raw, "", what); const w = why(b, k, raw, 400, check(b, shelf)); assert.equal(w.kind, "agent", what); assert.ok(w.faults.some((f) => says.test(f.says)), `${what}: ${JSON.stringify(w.faults)}\n${raw}`); assert.equal(!!w.patch, can, what); assert.equal(w.faults.length, 1, `${what}: ${JSON.stringify(w.faults)}`); assert.ok(w.raw.length > 1);
    const names = [...b.platforms.map((p) => k.platform(p.id) ?? ""), "Slack"].filter(Boolean); for (const s of [w.head, ...w.faults.map((f) => f.says)]) assert.deepEqual(technical(names.reduce((t, n) => t.replaceAll(n, "It"), s)), [], s);
  }
  for (const [raw, status] of [["fetch failed", 0], ["Error: x is undefined", 500], ["There was no reason to start: a start on `0 8 * * 1`.", 200], ["That conversation has ended here. Begin a new one; what it did is in `patchbay try list`", 400], ["there is no rule book \"credit\"", 400], ["knowledge/policy/base.yaml cannot be used yet:\n  line 3: it is not text", 400], ["late-payers has no test \"x\"", 400]] as const) { const w = why(late, k, raw, status); assert.ok(w.says); assert.deepEqual(technical(`${w.head} ${w.says}`.replace("Patchbay", "It")), [], w.says); assert.deepEqual(w.faults, []); }
});
test("a line whose place has a colon in it is read whole where the place is known", () => {
  const at = "tests.Never: write to anyone.then.0.calls", raw = `late-payers has a mistake to put right first:\n  agent.yaml:12  ${at}: nothing it does makes it`;
  assert.deepEqual(lines(raw, [{ at, says: "nothing it does makes it" }])[0], { at, says: "nothing it does makes it" }); assert.equal(lines(raw)[0]!.at, "tests.Never");
});
