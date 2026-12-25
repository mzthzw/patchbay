// Started from an icon, or by another program, there is a short PATH. What is in the usual folders is found all the same.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { withUsual } from "../../src/cli/places.ts";

const inHome = (run: (home: string) => void) => { const home = mkdtempSync(join(tmpdir(), "places-")); try { run(home); } finally { rmSync(home, { recursive: true, force: true }); } };
const put = (dir: string, name = "x") => { mkdirSync(dir, { recursive: true }); const at = join(dir, name); writeFileSync(at, "#!/bin/sh\necho \"9.8.7 (made up)\"\n"); chmodSync(at, 0o755); return dir; };

test("the folders that are there come after the path, each once, the newest Node of nvm first", () => inHome((home) => {
  const local = put(join(home, ".local/bin")), claude = put(join(home, ".claude/local")), old = put(join(home, ".nvm/versions/node/v9.1.0/bin")), last = put(join(home, ".nvm/versions/node/v24.10.0/bin")), before = put(join(home, ".nvm/versions/node/v24.9.0/bin")), own = put(join(home, "globals/bin")), brew = put(join(home, "brew/bin")), node = put(join(home, "node/bin"), "node");
  writeFileSync(join(home, ".npmrc"), "prefix=${HOME}/globals\n"); const m = { home, node: join(node, "node"), shared: [brew, join(home, "not-there")] };
  assert.deepEqual(withUsual({ PATH: ["/first", local].join(delimiter) }, m).split(delimiter), ["/first", local, claude, node, own, brew, last, before, old]);
  assert.deepEqual(withUsual({ NPM_CONFIG_PREFIX: join(home, "brew"), NVM_DIR: join(home, "none") }, { ...m, shared: [] }).split(delimiter), [local, claude, node, brew]);
}));
test("a coding agent in a usual folder is found and can be started from a short path, and the one on the path goes first", { skip: process.platform === "win32" }, () => inHome((home) => {
  put(join(home, ".local/bin"), "claude"); const root = join(import.meta.dirname, "../.."), first = put(join(home, "mine"), "codex"), ask = `const { withUsual } = await import(${JSON.stringify(join(root, "src/cli/places.ts"))}); process.env.PATH = withUsual(process.env, { shared: [] }); const { workersHere } = await import(${JSON.stringify(join(root, "src/server/parts.ts"))}); const { execFileSync } = await import("node:child_process"); console.log(JSON.stringify([(await workersHere()).map((w) => [w.id, w.version]), String(execFileSync("which", ["codex"])).trim()]));`;
  put(join(home, ".local/bin"), "codex"); const r = spawnSync(process.execPath, ["--import", join(root, "src/cli/strip.js"), "--input-type=module", "-e", ask], { cwd: root, env: { HOME: home, PATH: `${first}:/usr/bin:/bin` }, encoding: "utf8" });
  assert.deepEqual(JSON.parse(r.stdout || r.stderr), [[["claude", "9.8.7"], ["codex", "9.8.7"]], join(first, "codex")]);
}));
test("Node itself is found where nvm puts it when the path is short", { skip: process.platform === "win32" }, () => inHome((home) => {
  const bin = join(home, ".nvm/versions/node/v22.18.0/bin"); mkdirSync(bin, { recursive: true }); writeFileSync(join(bin, "node"), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`); chmodSync(join(bin, "node"), 0o755); put(join(home, ".nvm/versions/node/v10.0.0/bin"), "other");
  const r = spawnSync("/bin/sh", [join(import.meta.dirname, "../../patchbay"), "help"], { env: { HOME: home, PATH: "/usr/bin:/bin" }, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); assert.ok(r.stdout.length > 100);
}));
