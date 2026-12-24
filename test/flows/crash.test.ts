import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { memoryStore } from "../../src/flows/index.ts";
import { drive, keeperOn, T0, wanted } from "./crash-flow.ts";

/** Runs a flow that dies at one point, or more, and is started again each time. Everything after a death fails, as it would. */
async function dying(id: string, deaths: number[]): Promise<{ end: string; calls: string[]; points: number }> {
  const clock = { at: T0 }, store = memoryStore(() => clock.at), sent: { call: string; key: string }[] = [];
  let points = 0;
  for (const die of [...deaths, Infinity]) {
    let n = 0;
    const k = keeperOn(store, () => sent, (o) => sent.push(o), () => clock.at, () => { points++; if (++n >= die) throw new Error("dead"); });
    try { return { end: await drive(k, id, clock), calls: sent.map((s) => s.call).sort(), points }; } catch (e) { if (!/dead/.test(String((e as Error).message) + String((e as AggregateError).errors ?? ""))) throw e; }
    clock.at += 61_000;
  }
  throw new Error("never ran to the end");
}
for (const id of ["f", "g"]) test(`${id}: stopped at every point and started again, nothing is done twice or left out`, async () => {
  const whole = await dying(id, []); assert.deepEqual(whole.calls, wanted[id]); assert.match(whole.end, id === "f" ? /^done/ : /^stuck.*undone: b, a/);
  for (let at = 1; at <= whole.points; at++) { const r = await dying(id, [at]); assert.deepEqual(r.calls, wanted[id], `stopped at ${at}`); assert.equal(r.end, whole.end, `stopped at ${at}`); }
  // And stopped again while it was picking itself up.
  for (let at = 1; at <= whole.points; at += 3) for (const next of [1, 5, 9, 14, 22]) { const r = await dying(id, [at, next]); assert.deepEqual(r.calls, wanted[id], `stopped at ${at}, then ${next}`); assert.equal(r.end, whole.end); }
});

test("a real process killed with no warning, on files", { timeout: 600_000 }, () => {
  const script = join(import.meta.dirname, "crash-flow.ts"), run = (folder: string, kill: number) => spawnSync(process.execPath, ["--no-warnings", script, "run", folder, "f", String(kill)], { encoding: "utf8" });
  const at = (kill: number) => {
    const folder = mkdtempSync(join(tmpdir(), "flow-"));
    try {
      const first = run(folder, kill);
      if (kill) { assert.equal(first.signal, "SIGKILL", first.stderr); }
      const last = kill ? run(folder, 0) : first; assert.equal(last.status, 0, last.stderr);
      const calls = readFileSync(join(folder, "platform.log"), "utf8").trim().split("\n").map((l) => (JSON.parse(l) as { call: string }).call).sort();
      const { end, points } = JSON.parse(last.stdout) as { end: string; points: number };
      assert.deepEqual(calls, wanted.f, `killed at ${kill}`); assert.equal(end, "done", `killed at ${kill}`);
      return points;
    } finally { rmSync(folder, { recursive: true, force: true }); }
  };
  const points = at(0);
  for (let i = 0; i < 24; i++) at(1 + Math.floor((i * (points - 1)) / 24));
});
