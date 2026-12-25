// What a first start finds missing, said in one line with the command that mends it, and when the page is built again.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, test } from "node:test";
import { Mistake } from "../../src/cli/types.ts";
import { madeOf, pageIs, ready, STAMP, whyOf } from "../../src/server/page.ts";

const root = mkdtempSync(join(tmpdir(), "patchbay-page-")), put = (path: string, text = "{}") => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); }, from = ["bench/index.html", "bench/src/main.tsx"];
after(() => rmSync(root, { recursive: true, force: true }));
const built = () => { put("bench/dist/index.html", "<title>x</title>"); put(`bench/dist/${STAMP}`, JSON.stringify({ sum: madeOf(root, from), from, made: [] })); };
/** What was said, and how it ended. `why`: what the build fails with. */
async function start(why?: string) { const said: string[] = []; let built = 0; try { await ready(root, (l) => said.push(l), new AbortController().signal, async () => { built++; return why; }); return { said, built }; } catch (e) { assert(e instanceof Mistake); return { said, built, no: e.message, next: e.next }; } }

test("the catalogue is not all here", async () => {
  for (const f of ["platforms.json", "index.json", "search.json.gz"]) put(`catalogue/${f}`);
  let r = await start(); assert.match(r.no!, /catalogue\/data is missing/); assert.deepEqual(r.next, ["Get Patchbay again, whole"]);
  mkdirSync(join(root, ".git")); r = await start(); assert.deepEqual(r.next, ["git checkout -- catalogue"]); assert.equal(r.built, 0); put("catalogue/data/a.json");
});
test("no page: it is built, or the command that brings what builds it is given", async () => {
  for (const f of from) put(f, "one"); assert.equal(pageIs(root), "missing");
  let r = await start(); assert.deepEqual(r.next, ["npm install"]); put("node_modules/vite/package.json");
  r = await start(); assert.equal(r.built, 1); assert.equal(r.no, undefined); assert.equal(r.said.length, 1);
  r = await start("no space left"); assert.match(r.no!, /could not be built: no space left/); assert.deepEqual(r.next, ["npm run build"]);
});
test("a page that is there is left alone until something it is made of has changed, and stays when the new one fails", async () => {
  built(); assert.deepEqual(await start(), { said: [], built: 0 });
  put(from[1]!, "two"); assert.equal(pageIs(root), "old"); let r = await start(); assert.equal(r.built, 1);
  r = await start("it does not parse"); assert.equal(r.no, undefined); assert.match(r.said.at(-1)!, /the page from before is opened\. Why: it does not parse/);
});
test("a failed build is told by what is wrong and where, not by its heading", () => {
  assert.equal(whyOf("node:internal/modules/run_main:123\n    ^\n\n\x1b[31mBuild failed with 1 error:\x1b[0m\n\n[builtin:vite-transform] Identifier expected.\n    ╭─[ bench/src/a.ts:12:7 ]\n"), "Identifier expected. (bench/src/a.ts:12:7)");
  assert.equal(whyOf("x\nError: ENOSPC: no space left on device, write\n"), "Error: ENOSPC: no space left on device, write"); assert.equal(whyOf(""), undefined);
});
test("the start file is read by a shell and by node alike", { skip: process.platform === "win32" }, () => {
  const file = join(import.meta.dirname, "../../patchbay"), a = spawnSync(file, ["--version"], { encoding: "utf8" }), b = spawnSync(process.execPath, [file, "--version"], { encoding: "utf8" });
  assert.equal(a.status, 0); assert.equal(a.stdout, b.stdout); const none = spawnSync("/bin/sh", [file], { env: { PATH: "/usr/bin:/bin" }, encoding: "utf8" });
  if (none.status === 2) assert.match(none.stderr, /needs Node 22\.18 or newer/);
});
