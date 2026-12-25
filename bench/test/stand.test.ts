// The stand-in shows what the catalogue has: not a platform more, and no agent that uses one it does not have.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { listed } from "../dev/list.ts";
import { LIST } from "../dev/platforms.ts";

const REPO = fileURLToPath(new URL("../../", import.meta.url)), index = (JSON.parse(readFileSync(join(REPO, "catalogue/index.json"), "utf8")) as { platforms: { id: string }[] }).platforms.map((p) => p.id).sort();
test("it lists the catalogue's platforms and nothing else, and its agents use only those", async () => {
  const c = spawn(process.execPath, ["--import", join(REPO, "src/cli/strip.js"), join(REPO, "bench/dev/server.ts"), "--port", "0"], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const at = await new Promise<string>((yes, no) => { let t = ""; c.stdout.on("data", (d) => { t += d; const m = /on (http:\S+?),/.exec(t); if (m) yes(m[1]!); }); c.on("exit", () => no(new Error("it did not start"))); }), get = async (path: string) => (await fetch(at + path)).json() as Promise<any[]>;
    const shown = (await get("/api/platforms")).map((p) => p.id).sort(); assert.equal(shown.length, index.length); assert.deepEqual(shown, index);
    const agents = await get("/api/agents"); assert(agents.length > 0); for (const a of agents) for (const p of a.platforms) assert(shown.includes(p), `${a.name} uses ${p}, which the catalogue does not have`);
  } finally { c.kill(); }
});
test("where there is no catalogue the made-up list stands in, with others laid over it", () => {
  const none = mkdtempSync(join(tmpdir(), "patchbay-stand-")); try { assert.equal(listed(none).length, new Set(LIST.map((p) => p.id)).size); assert.equal(listed(none, [{ id: "lamps", name: "Lamps", vendor: "Fernhollow", category: "HR and payroll", does: "Lamps" }]).at(-1)!.id, "lamps"); } finally { rmSync(none, { recursive: true }); }
});
