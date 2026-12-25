import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { folderOf, logAt } from "../../src/talk/log.ts";
import { sessionsAt } from "../../src/talk/sessions.ts";
import type { Entry } from "../../src/talk/types.ts";
import { clear, repo, until } from "./help.ts";
after(clear);
const looked = (says: string) => ({ type: "looked" as const, set: "m_1", says });

test("the list survives being closed, and stays out of git", () => {
  const root = repo(), a = logAt(root); a.add(looked("one")); a.add(looked("two")); a.close();
  const b = logAt(root);
  assert.deepEqual(b.all().map((e) => [e.n, (e as any).says]), [[1, "one"], [2, "two"]]);
  assert.equal(readFileSync(join(folderOf(root), ".gitignore"), "utf8"), "*\n");
  assert.equal(statSync(join(folderOf(root), "log.jsonl")).mode & 0o777, 0o600);
});
test("two that have it open tell the same things in the same order, each once", async () => {
  const root = repo(), a = logAt(root, { every: 20 }), b = logAt(root, { every: 20 }), A: Entry[] = [], B: Entry[] = [];
  a.on((e) => A.push(e)); b.on((e) => B.push(e));
  for (let i = 0; i < 50; i++) (i % 2 ? a : b).add(looked(String(i)));
  await until(() => A.length === 50 && B.length === 50);
  assert.deepEqual(A, B); assert.deepEqual(A.map((e) => e.n), Array.from({ length: 50 }, (_, i) => i + 1));
  a.close(); b.close();
});
test("three processes that write at once lose nothing and share one order", async () => {
  const root = repo(), code = `import { logAt } from ${JSON.stringify(join(import.meta.dirname, "../../src/talk/log.ts"))}; const l = logAt(process.argv[1]); for (let i = 0; i < 200; i++) l.add({ type: "looked", set: "m", says: process.argv[2] + i + "é".repeat(300) });`;
  const run = (who: string) => new Promise<number | null>((y) => spawn(process.execPath, ["--input-type=module", "-e", code, root, who]).on("exit", y));
  assert.deepEqual(await Promise.all([run("a"), run("b"), run("c")]), [0, 0, 0]);
  const all = logAt(root).all() as any[];
  assert.equal(all.length, 600); assert.equal(new Set(all.map((e) => e.says)).size, 600); assert.deepEqual(all.map((e) => e.n), all.map((_, i) => i + 1));
  for (const w of "abc") assert.deepEqual(all.filter((e) => e.says[0] === w).map((e) => parseInt(e.says.slice(1))), Array.from({ length: 200 }, (_, i) => i));
});
test("a line cut short by a crash is passed over, and those after it are whole", () => {
  const root = repo(), a = logAt(root); a.add(looked("one")); a.close();
  appendFileSync(join(folderOf(root), "log.jsonl"), '{"type":"looked","set":"m_1","sa');
  const b = logAt(root); assert.equal(b.all().length, 1);
  b.add(looked("two")); b.add(looked("three"));
  assert.deepEqual(logAt(root).all().map((e) => [e.n, (e as any).says]), b.all().map((e) => [e.n, (e as any).says]));
  assert.deepEqual(b.all().map((e) => (e as any).says), ["one", "two", "three"]);
});
test("a thousand messages are read quickly", () => {
  const root = repo(), line = (i: number) => JSON.stringify({ at: 1, type: "said", id: `m_${i}`, by: "person", side: "page", text: "x".repeat(400) }) + "\n";
  logAt(root).close(); appendFileSync(join(folderOf(root), "log.jsonl"), Array.from({ length: 5000 }, (_, i) => line(i)).join(""));
  const t = performance.now(); assert.equal(logAt(root).all().length, 5000); assert.ok(performance.now() - t < 500, `${performance.now() - t} ms`);
});
test("a session is there while it says so, and a message is taken once", () => {
  const root = repo(); let now = 1000, up = true; const s = sessionsAt(root, { now: () => now, alive: () => up });
  s.beat({ id: "s_1", name: "Claude Code", how: "wait", free: true, since: 1 }); assert.equal(s.all().length, 1);
  now += 60_000; assert.equal(s.all().length, 0);
  s.beat({ id: "s_1", name: "Claude Code", how: "wait", free: true, since: 1 }); up = false; assert.equal(s.all().length, 0);
  assert.equal(s.take("m_1"), true); assert.equal(sessionsAt(root).take("m_1"), false); assert.equal(s.isTaken("m_1"), true);
  // Late to say it is there, it still holds what it took. Gone, it does not, whoever else is there.
  up = true; s.beat({ id: "s_2", name: "Codex", how: "wait", free: true, since: 1 }); s.take("m_2", "s_2"); now += 60_000; assert.equal(s.all().length, 0); assert.equal(s.holds("m_2"), true); s.beat({ id: "s_3", name: "Codex", how: "wait", free: true, since: 1 }); s.gone("s_2"); assert.equal(s.holds("m_2"), false);
  assert.equal(s.take("../../x"), false); assert.throws(() => s.beat({ id: "../x", name: "", how: "wait", free: true, since: 1 }));
});
test("a change that two of them found is on the list once, with the same number for both", () => {
  const root = repo(), a = logAt(root), b = logAt(root), c = { type: "changed" as const, id: "c_1", set: "m", agent: "x", by: "agent" as const, was: "1", now: "2", rows: [] };
  appendFileSync(join(folderOf(root), "log.jsonl"), [c, c, looked("after")].map((e) => JSON.stringify({ at: 1, ...e }) + "\n").join("")); a.look(); b.look(); assert.deepEqual(a.all().map((e) => e.n), [1, 3]); assert.deepEqual(a.all(), b.all());
});
