// What a command loads before it does anything. Counted in files and not in time, so that a busy machine does not fail it.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { test } from "node:test";
import { commandsOf, INDEX_AT, indexNow } from "../../src/cli/listed.ts";

const ROOT = join(import.meta.dirname, "../..");
function loaded(...line: string[]): { files: string[]; out: string } {
  const r = spawnSync(process.execPath, ["--import", pathToFileURL(join(ROOT, "test/help/loaded.mjs")).href, join(ROOT, "patchbay"), ...line], { cwd: ROOT, encoding: "utf8" }), said = /LOADED (\[.*\])/.exec(r.stderr);
  assert.ok(said, r.stderr.slice(0, 500)); return { files: (JSON.parse(said[1]!) as string[]).map((u) => fileURLToPath(u).replace(`${ROOT}/`, "")), out: r.stdout };
}

test("the written index of commands is what the parts say now", async () => {
  const kept = JSON.parse(readFileSync(INDEX_AT, "utf8")) as unknown; assert.deepEqual(kept, await indexNow(), "src/cli/index.json is old. Write it again: npm run commands");
  assert.equal((await commandsOf()).filter((c) => c.name === "rules check").length, 1);
});
test("help lists every command and loads none of them", () => {
  for (const line of [["help"], ["help", "kb"], ["help", "rules", "check"]]) {
    const { files, out } = loaded(...line); assert.ok(out.length > 100); assert.ok(files.length <= 60, `${line.join(" ")} loads ${files.length} files:\n${files.join("\n")}`);
    assert.deepEqual(files.filter((f) => /commands\.ts$|cli\/engine\.ts$|node_modules/.test(f)), []);
  }
});
test("a command loads its own part and not the rest", () => {
  const options = loaded("options"); assert.match(options.out, /answers/); assert.ok(options.files.length <= 90, String(options.files.length)); assert.deepEqual(options.files.filter((f) => /commands\.ts$/.test(f)), ["src/options/commands.ts"]);
  const list = loaded("platforms", "slack"); assert.match(list.out, /slack/); assert.deepEqual(list.files.filter((f) => /cli\/engine\.ts$|src\/(server|knowledge|learn|path)\//.test(f)), []);
});
test("types are taken out once, and again when the file has changed", async () => {
  const { load } = await import("../../src/cli/strip.js" as string) as { load(url: string, c: object, next: () => unknown): { source: string } }, at = join(mkdtempSync(join(tmpdir(), "strip-")), "a.ts"), next = () => { throw new Error("left to node"); };
  writeFileSync(at, "export const a: number = 1;\n"); const one = load(pathToFileURL(at).href, {}, next).source; assert.match(one, /const a {9}= 1/); assert.equal(load(pathToFileURL(at).href, {}, next).source, one);
  writeFileSync(at, "export const a: number = 2;\n"); assert.match(load(pathToFileURL(at).href, {}, next).source, /= 2/);
  writeFileSync(at, "enum A { x }\n"); assert.throws(() => load(pathToFileURL(at).href, {}, next), /left to node/);
});
