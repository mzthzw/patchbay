import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { modelsWith } from "../../src/server/models.ts";
import { plainFile, Vault } from "../../src/server/vault.ts";

const homes: string[] = [];
const home = () => { const h = mkdtempSync(join(tmpdir(), "patchbay-home-")); homes.push(h); return h; };
after(() => { for (const h of homes) rmSync(h, { recursive: true, force: true }); });
const everything = (dir: string): string => readdirSync(dir, { withFileTypes: true }).map((e) => (e.isDirectory() ? everything(join(dir, e.name)) : readFileSync(join(dir, e.name), "latin1"))).join("\n");

test("a secret comes back, survives a new start, and is nowhere in the files as it is", async () => {
  const h = home(), v = new Vault(h, plainFile(h)), secret = "plant-7f3a-never-to-be-seen";
  await v.set("xero/client", secret); await v.set("xero/jo", "x".repeat(9000));
  const again = new Vault(h, plainFile(h));
  assert.equal(await again.get("xero/client"), secret); assert.equal((await again.get("xero/jo"))!.length, 9000);
  assert.deepEqual((await again.names("xero/")).map((n) => n.name).sort(), ["xero/client", "xero/jo"]);
  assert(!everything(h).includes(secret));
  await again.delete("xero/client"); assert.equal(await new Vault(h, plainFile(h)).get("xero/client"), undefined);
});
test("only the owner can read what is kept", { skip: process.platform === "win32" }, async () => {
  const h = home(), v = new Vault(h, plainFile(h)); await v.set("a/b", "c");
  const go = (d: string): void => { for (const e of readdirSync(d, { withFileTypes: true })) { const at = join(d, e.name); assert.equal(statSync(at).mode & 0o077, 0, at); if (e.isDirectory()) go(at); } };
  assert(existsSync(h)); go(h);
});
test("a model is reached with a kept key, or said not to be", async () => {
  const h = home(), v = new Vault(h, plainFile(h)), m = modelsWith(v, {});
  assert.equal(await m.portFor("claude-opus-5-6"), undefined);
  await v.set("model/anthropic", "sk-plant-1");
  assert.equal(await m.keyFor("anthropic"), "sk-plant-1"); assert(await m.portFor("claude-opus-5-6"));
  assert(!JSON.stringify(await m.state()).includes("sk-plant-1"));
});
