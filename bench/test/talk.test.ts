import assert from "node:assert/strict";
import { test } from "node:test";
import { called } from "../src/talk/who.ts";
import type { Entry } from "../../src/talk/types.ts";
import { turner } from "../../src/talk/view.ts";
import { asking, things } from "../src/talk/asked.ts";
import { flow, pour, upTo } from "../src/talk/flow.ts";
import { marker, stepOf } from "../src/talk/marks.ts";
import { bits, blocks, ours, pieces, plain } from "../src/talk/markdown.ts";

test("an answer's marks, whole and half come", () => {
  assert.deepEqual(bits("Set **Sending** to `ask`"), [{ is: "text", text: "Set " }, { is: "bold", text: "Sending" }, { is: "text", text: " to " }, { is: "code", text: "ask" }]);
  assert.deepEqual(bits("Set **Send"), [{ is: "text", text: "Set " }, { is: "bold", text: "Send" }]); assert.deepEqual(bits("Set **Sending*"), [{ is: "text", text: "Set " }, { is: "bold", text: "Sending" }]);
  assert.deepEqual(bits("On [Rules](/a/x/ru"), [{ is: "text", text: "On Rules" }]); assert.deepEqual(bits("a [b"), [{ is: "text", text: "a b" }]);
  assert.deepEqual(bits("a[0] and 2 ** 3").map((b) => b.is), ["text"]); assert.equal(bits("tools[0].name").map((b) => b.text).join(""), "tools[0].name");
  const all = blocks("One.\n\n1. a\n2. b\n\n| X | Y |\n| --- | --- |\n| 1 |\n\n```\nx **y**\n```\n- c\n\n- d"); assert.deepEqual(all.map((b) => b.is), ["p", "list", "table", "code", "list"]);
  assert.deepEqual(all[2], { is: "table", head: ["X", "Y"], rows: [["1", ""]] }); assert.equal((all[3] as { text: string }).text, "x **y**"); assert.equal((all[4] as { items: unknown[] }).items.length, 2);
  assert.equal(plain("**Hi** [there](/new)"), "Hi there");
});
test("links go to our own pages only", () => {
  for (const to of ["/a/x/rules#rules.ask.send", "/new?ask=x"]) assert.ok(ours(to), to);
  for (const to of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/api/talk/undo", "/api", "rules", "/a b"]) assert.ok(!ours(to), to);
  assert.deepEqual(bits("[x](javascript:alert(1))")[0], { is: "text", text: "x)" }); assert.deepEqual(bits("<img src=x onerror=1>"), [{ is: "text", text: "<img src=x onerror=1>" }]);
});
test("pieces put together are the whole, and lists and code are not cut", () => {
  const s = "A\n\n- a\n\n- b\n\n```\nx\n\ny\n```\n\nB\nC"; assert.deepEqual(pieces(s).flatMap(blocks), blocks(s)); assert.equal(pieces(s).length, 4);
});
test("words are poured evenly", () => {
  const f = flow(); let have = 0, most = 0, frames = 0; const steps: number[] = [];
  for (let i = 0; i < 180; i++) { if (i % 14 === 0 && i < 140) have += 40; const was = f.shown; pour(f, have, i > 140, 1 / 60); steps.push(f.shown - was); most = Math.max(most, f.shown - was); if (f.shown > was) frames++; }
  assert.equal(f.shown, 400); assert.ok(most < 12, `never more than ${most.toFixed(1)} letters in a frame`); assert.ok(frames > 110, `${frames} frames moved`);
  assert.equal(upTo("a\u{1F600}b", 2), "a"); assert.equal(upTo("a\u{1F600}b", 3), "a\u{1F600}");
});
const changed = (n: number, set: string, rows: [at: string, now?: string][], agent = "x"): Entry => ({ n, at: n, type: "changed", id: `c${n}`, set, agent, by: "agent", why: "because", was: "a", now: "b", rows: rows.map(([at, now]) => ({ part: at, at, says: at, was: "old", ...(now === undefined ? {} : { now }) })) });
test("which fields stand as the chat left them", () => {
  const m = marker("x"); m.add(changed(1, "s1", [["job", "J"], ["rules.ask.send", "never"]])); m.add(changed(2, "s1", [["host", "h"]])); m.add(changed(3, "s2", [["job", "K"]])); m.add(changed(4, "s2", [["job", "L"]], "y"));
  assert.deepEqual([...m.on.values()].map((f) => [f.id, f.set, f.order]), [["job", "s2", 0], ["rules.ask.send", "s1", 1], ["host", "s1", 1]].map((r, i) => i === 2 ? ["host", "s1", 2] : r));
  assert.ok(m.add({ n: 5, at: 5, type: "seen", agent: "x", parts: ["host"] })); assert.ok(m.add({ n: 6, at: 6, type: "undone", set: "s2" })); assert.deepEqual([...m.on.keys()], ["rules.ask.send"]);
  assert.equal(stepOf("tools.chase.ask"), "actions"); assert.equal(stepOf("nothing"), undefined);
});
test("what @ is asking for", () => {
  assert.deepEqual(asking("ask @xe", 7), { from: 4, q: "xe" }); assert.deepEqual(asking("@", 1), { from: 0, q: "" }); assert.equal(asking("a@b.example", 11), null); assert.equal(asking("no", 2), null);
  const p = (id: string, name: string) => ({ id, name }) as never, a = [{ name: "chaser", title: "Invoice chaser", job: "late" }] as never; assert.deepEqual(things("xer", a, [p("xero", "Xero"), p("slack", "Slack")]).map((t) => t.id), ["platform:xero"]); assert.deepEqual(things("", a, [p("xero", "Xero")]).map((t) => t.id), ["agent:chaser"]);
});
test("a thousand messages, one more", () => {
  const t = turner(); for (let i = 0; i < 1000; i++) { t.add({ n: i * 2 + 1, at: i, type: "said", id: `m${i}xx`, by: "person", side: "page", text: "q" }); t.add({ n: i * 2 + 2, at: i, type: "said", id: `a${i}xx`, by: "agent", side: "page", text: "a", set: `m${i}xx` }); }
  const first = t.turns[0], from = performance.now(); for (let i = 0; i < 100; i++) t.add({ n: 3000 + i, at: 1, type: "looked", set: "m999xx", says: "x" }); assert.ok(performance.now() - from < 50); assert.equal(t.turns[0], first);
});

test("one session in the terminal is called that, and by its name only beside another", async () => {
  assert.equal(called("joined", "Codex in the terminal", 1), "Your terminal session"); assert.equal(called("joined", "Codex in the terminal", 2), "Codex in the terminal"); assert.equal(called("joined", "No session", 0), "No session"); assert.equal(called("started", "Codex", 0), "A session started here"); assert.equal(called("model", "small-model", 0), "small-model");
});
