import assert from "node:assert/strict";
import { test } from "node:test";
import { hang, N } from "../src/board/rope.ts";
import { bundles, moved } from "../src/reading/bring.ts";
import type { Heard } from "../src/reading/shapes.ts";
import { along, shift } from "../src/reading/wires.ts";

const heard = (at: [number, number][]): Heard[] => [{ id: "platforms.xero", kind: "platform", says: "Xero", at, sure: "said" }];
test("what was heard moves with the words it was heard in", () => {
  const of = "find it in Xero today"; assert.deepEqual(moved(heard([[11, 15]]), of, "please find it in Xero today")[0]!.at, [[18, 22]]);
  assert.deepEqual(moved(heard([[11, 15]]), of, "find it in Xero today, then")[0]!.at, [[11, 15]]); assert.equal(moved(heard([[11, 15]]), of, "find it in Xebro today").length, 0); assert.equal(moved(heard([[11, 15]]), of, "").length, 0);
});
test("files of one folder are one thing", () => { const f = (path: string) => ({ path, file: {} as File }); assert.deepEqual(bundles([f("policy.pdf"), f("calls/1.txt"), f("calls/2.txt"), f("alone/x.txt")]).map((b) => [b.name, b.files.length, b.folder]), [["calls", 2, true], ["policy.pdf", 1, false], ["alone/x.txt", 1, false]]); });
test("a cable goes with its ends when the page is scrolled", () => {
  const a = { x: 0, y: 0, dx: 1, dy: 0 }, b = { x: 200, y: 80, dx: -1, dy: 0 }, r = hang(a, b, 12), mid = r.y[N >> 1]!; shift(r, { ...a, y: -400 }, { ...b, y: -320 }, [a, b]); assert.ok(Math.abs(r.y[N >> 1]! - (mid - 400)) < .01); assert.ok(Math.abs(r.y[4]! - r.py[4]!) < 60);
  const [x0] = along(r, 0), [x1] = along(r, 1); assert.equal(x0, 0); assert.equal(x1, 200);
});
