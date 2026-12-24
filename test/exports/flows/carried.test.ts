// The engine's own tests, run against the engine as it is carried into other places.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { test } from "node:test";
import { bundle } from "../../../src/exports/bundle.ts";

const ROOT = join(import.meta.dirname, "../../..");

test("a carried file gives what the file itself gives, hashes too", () => {
  const { sha } = new Function(`${bundle("it", ["flows/kept.ts"])}\nreturn it;`)() as { sha(v: string): string };
  for (const s of ["", "abc", "é€😀".repeat(40), "x".repeat(55), "x".repeat(56), "x".repeat(1000)]) assert.equal(sha(s), createHash("sha256").update(s).digest("hex"));
});
test("flows carried elsewhere pass the tests of the engine", () => {
  const { NODE_TEST_CONTEXT: _, ...env } = process.env, r = spawnSync(process.execPath, ["--import", join(import.meta.dirname, "swap.mjs"), "--test", "--test-reporter=tap", join(ROOT, "test/flows/runner.test.ts")], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stdout.split("\n").filter((l) => /^not ok|error:/.test(l)).join("\n"));
  assert.ok(Number(/^# pass (\d+)/m.exec(r.stdout)?.[1]) > 20);
});
