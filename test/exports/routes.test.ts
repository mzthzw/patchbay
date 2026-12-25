// The Outputs page's addresses, over HTTP against the real server, with the commands' own test folder behind it.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Event } from "../../src/server/api.ts";
import { serve, type Running } from "../../src/server/start.ts";
import { LATE, repo } from "../help/repo.ts";

const open: Running[] = []; after(async () => { for (const s of open) await s.close(); });
const at = "agents/late-invoices/agent.yaml", A = "/api/agents/late-invoices/outs";
async function up(files: Record<string, string> = {}) {
  const r = await repo({ [at]: LATE, "page/index.html": "<!doctype html>", ...files }), s = await serve(r.shop, { port: 0, page: join(r.root, "page"), talk: false, watch: false }); open.push(s);
  const ask = async (method: string, path: string, body?: unknown) => { const a = await fetch(`http://localhost:${s.port}${path}`, { method, headers: { cookie: `patchbay-${s.port}=${s.key}`, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: a.status, json: (await a.json()) as any }; };
  return { ...r, ask };
}

test("where it can go, how it is carried, and never written yet", async () => {
  const { ask } = await up(), all = await ask("GET", "/api/outs"); assert.equal(all.status, 200); assert.deepEqual(all.json.map((o: any) => o.id), ["n8n", "make"]); assert.equal(all.json[0].logo.file, "n8n.png");
  const rows = await ask("GET", A); assert.equal(rows.status, 200, JSON.stringify(rows.json)); const [row] = rows.json; assert.equal(row.cannot, undefined); assert.equal(row.written, undefined); assert(row.carries.own > 3); assert.equal(row.proved.level, "run");
  const plan = await ask("GET", `${A}/n8n`); assert.equal(plan.status, 200); assert.equal(plan.json.out.id, "n8n"); assert.equal(plan.json.options[0].usual, "service"); assert(plan.json.logins.some((l: any) => l.platform === "xero" && l.whose === "each person"));
  assert.equal(plan.json.carries.length, Object.values(row.carries as Record<string, number>).reduce((a, n) => a + n, 0));
  assert.deepEqual(await ask("GET", `${A}/n8n/written`), { status: 404, json: { error: "It has not been written yet." } });
  assert.equal((await ask("GET", `${A}/nowhere`)).status, 404); assert.equal((await ask("GET", "/api/agents/nobody/outs")).status, 404); assert.equal((await ask("GET", "/api/agents/nobody/outs/n8n/written")).status, 404);
  assert.equal((await ask("POST", `${A}/n8n/save`, { to: "/tmp" })).status, 409);
});
test("written, written again after a change, and saved without losing what is there", async () => {
  const { ask, root, shop } = await up(), heard: Event[] = []; shop.hear((e) => { if (e.type === "wrote") heard.push(e as Event); });
  const one = await ask("POST", `${A}/n8n`, {}); assert.equal(one.status, 200, JSON.stringify(one.json)); assert.equal(one.json.path, "out/late-invoices/n8n"); assert.equal(one.json.before, undefined);
  for (const f of one.json.files) assert.equal(readFileSync(join(root, one.json.path, f.path), "utf8"), f.text);
  assert.equal(heard.length, 1); assert.equal((heard[0] as any).out, "n8n"); assert.equal((heard[0] as any).agent, "late-invoices");
  const mine = join(root, one.json.path, "sign-in/.env"); writeFileSync(mine, "KEEP=1");
  writeFileSync(join(root, at), LATE.replace("name: find_invoice", "name: look_up_invoice"));
  const two = await ask("POST", `${A}/n8n`, { options: { logins: "one" } }); assert.equal(two.status, 200, JSON.stringify(two.json)); assert.equal(two.json.before.revision, one.json.revision); assert.notEqual(two.json.revision, one.json.revision);
  assert(!existsSync(join(root, one.json.path, "workflows/tool-find-invoice.json")), "what it no longer writes goes"); assert.equal(readFileSync(mine, "utf8"), "KEEP=1");
  const rights = two.json.carries.find((c: any) => c.at === "platforms.xero.rights"); assert.equal(rights.how, "not"); assert.match(rights.so, /Whoever talks to the agent/);
  const kept = await ask("GET", `${A}/n8n/written`); assert.equal(kept.json.at, two.json.at); assert.equal(kept.json.before.files.length, one.json.files.length); assert.equal((await ask("GET", A)).json[0].written.revision, two.json.revision);
  // Into a folder of the person's own.
  const to = join(root, "mine"); mkdirSync(join(to, "workflows"), { recursive: true }); writeFileSync(join(to, "workflows/agent.json"), "something else");
  const no = await ask("POST", `${A}/n8n/save`, { to }); assert.equal(no.status, 409); assert.deepEqual(no.json.clash, ["workflows/agent.json"]); assert(!existsSync(join(to, "set-up.mjs")), "nothing is written when something would be lost");
  const yes = await ask("POST", `${A}/n8n/save`, { to, over: true }); assert.deepEqual(yes.json, { path: to, files: two.json.files.length }); assert.equal((await ask("POST", `${A}/n8n/save`, { to })).status, 200, "the same files again lose nothing");
  assert.equal((await ask("POST", `${A}/n8n/save`, { to: "somewhere" })).status, 422);
  assert.equal((await ask("POST", `${A}/n8n`, { options: { logins: "all" } })).status, 422); assert.equal((await ask("POST", `${A}/n8n`, { options: { colour: "red" } })).status, 422);
});
test("a call the company shut is in no output, and what cannot be written says why", async () => {
  const { ask } = await up({ "options/ours.yaml": "patchbay: 1\nname: ours\ntitle: Ours\nset: {}\naccess: { xero: { usual: { read: no } } }\n" });
  const no = await ask("POST", `${A}/n8n`, {}); assert(no.status === 422 || no.status === 400, String(no.status)); assert.match(no.json.error, /xero/i); assert.equal((await ask("GET", `${A}/n8n/written`)).status, 404);
});
