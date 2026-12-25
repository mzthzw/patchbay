// The server as a page meets it: over HTTP, on this machine, with the commands' own test folder behind it.
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { shopAt } from "../../src/cli/engine.ts";
import type { AgentFull, Event, TryFull } from "../../src/server/api.ts";
import { serve, type Running } from "../../src/server/start.ts";
import type { WorkOptions } from "../../src/server/work.ts";
import { LATE, repo } from "../help/repo.ts";

const at = "agents/late-invoices/agent.yaml", open: Running[] = [];
after(async () => { for (const s of open) await s.close(); });
async function up(o: { work?: (root: string) => Partial<WorkOptions>; files?: Record<string, string>; watch?: true } = {}) {
  const r = await repo({ [at]: LATE, "page/index.html": "<!doctype html><title>Patchbay</title>", "page/assets/a-1.js": "1", "page/sw.js": "2", "page/app.webmanifest": "{}", ...o.files }), shop = await shopAt(r.root);
  const s = await serve(shop, { port: 0, page: join(r.root, "page"), talk: false, watch: !!o.watch, ...(o.work ? { work: o.work(r.root) } : {}) }); open.push(s);
  type How = { body?: unknown; bytes?: string; headers?: Record<string, string>; key?: string | null };
  /** As sent, headers and all: fetch would not let a test say it is another host. */
  const raw = (method: string, path: string, { body, bytes, headers = {}, key = s.key }: How = {}, sent = body !== undefined ? JSON.stringify(body) : bytes) => new Promise<{ status: number; headers: Record<string, any>; text: string; json: any }>((yes, no) => {
    const q = request({ host: "127.0.0.1", port: s.port, method, path, headers: { host: `localhost:${s.port}`, ...(key ? { cookie: `patchbay-${s.port}=${key}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(sent !== undefined ? { "content-length": String(Buffer.byteLength(sent)) } : {}), ...headers } }, (a) => { let t = ""; a.setEncoding("utf8").on("data", (d) => (t += d)).on("end", () => { let json; try { json = JSON.parse(t); } catch { /* Not JSON. */ } yes({ status: a.statusCode!, headers: a.headers, text: t, json }); }); });
    q.on("error", no); q.end(sent);
  });
  const agent = async () => (await raw("GET", "/api/agents/late-invoices")).json as AgentFull;
  const heard = (type: string, state?: string) => new Promise<Event>((yes) => { const off = shop.hear((e) => { if (e.type === type && (!state || (e as { state?: string }).state === state)) { off(); yes(e as Event); } }); });
  return { ...r, s, raw, agent, heard, shop };
}
const A = "/api/agents/late-invoices";

test("the door: only its own name, its own page and its own key", async () => {
  const { s, raw } = await up(), own = `http://localhost:${s.port}`;
  assert.equal((await raw("GET", "/", { headers: { host: "patchbay.example.com" } })).status, 421);
  assert.equal((await raw("GET", "/api/agents", { headers: { host: `evil.example:${s.port}` } })).status, 421);
  assert.equal((await raw("GET", "/api/agents", { key: null })).status, 401); assert.equal((await raw("GET", "/api/agents", { key: "x".repeat(43) })).status, 401);
  assert.equal((await raw("GET", "/api/events", { key: null })).status, 401);
  assert.equal((await raw("POST", `${A}/undo`, { body: {}, headers: { origin: "https://evil.example" } })).status, 403);
  assert.equal((await raw("POST", `${A}/undo`, { body: {}, headers: { origin: "null" } })).status, 403);
  assert.equal((await raw("POST", `${A}/undo`, { body: {}, headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  assert.equal((await raw("GET", "/api/agents", { headers: { origin: own } })).status, 200);
  assert.equal((await raw("POST", "/api/agents", { bytes: "job=x", headers: { "content-type": "text/plain" } })).status, 415);
  assert.equal((await raw("GET", "/api/nothing")).status, 404); assert.equal((await raw("PUT", "/api/agents", { bytes: "" })).status, 405);
  // The key is in the first address only, and becomes a cookie no script can read.
  const first = await raw("GET", `/new?ask=hello&key=${s.key}`, { key: null }); assert.equal(first.status, 303); assert.equal(first.headers.location, "/new?ask=hello");
  assert.match(String(first.headers["set-cookie"]), /HttpOnly; SameSite=Strict; Path=\//); assert.equal((await raw("GET", "/?key=wrong", { key: null })).status, 403);
  assert.equal((s.world.signal as AbortSignal).aborted, false);
});
test("the page: any address of it, its files, and nothing outside its folder", async () => {
  const { raw } = await up(), home = await raw("GET", "/", { key: null }); assert.match(home.text, /Patchbay/); assert.equal(home.headers["cache-control"], "no-cache"); assert.match(home.headers["content-security-policy"], /script-src 'self'; style-src 'self'/); assert.doesNotMatch(home.headers["content-security-policy"], /unsafe/);
  assert.equal((await raw("GET", "/a/late-invoices/actions")).text, home.text); assert.equal((await raw("HEAD", "/", { key: null })).status, 200); assert.equal((await raw("HEAD", "/", { key: null })).text, "");
  assert.match((await raw("GET", "/assets/a-1.js")).headers["cache-control"], /immutable/); assert.equal((await raw("GET", "/sw.js")).headers["cache-control"], "no-cache"); assert.equal((await raw("GET", "/app.webmanifest")).headers["content-type"], "application/manifest+json");
  assert.equal((await raw("GET", "/sw.js", { headers: { "if-none-match": (await raw("GET", "/sw.js")).headers.etag } })).status, 304);
  for (const p of ["/../agents/late-invoices/agent.yaml", "/%2e%2e/agents/late-invoices/agent.yaml", "/assets/..%2f..%2fagents/late-invoices/agent.yaml", "/logos/..%2fplatforms.json", "/missing.js", `${A}/files/..%2f..%2f..%2fpackage.json`]) { const r = await raw("GET", p); assert(r.status === 400 || r.status === 404, `${p}: ${r.status}`); }
  assert.equal((await raw("GET", "/logos/xero.svg", { key: null })).headers["content-type"], "image/svg+xml");
});
test("a change is made from the version that was read; an older one is refused with both changes", async () => {
  const { raw, agent, root } = await up(), was = await agent();
  assert.equal((await raw("PATCH", A, { body: { title: "One" } })).status, 428);
  const one = await raw("PATCH", A, { body: { title: "One" }, headers: { "if-match": was.revision } }); assert.equal(one.status, 200); assert.equal(one.json.blueprint.title, "One"); assert.match(readFileSync(join(root, at), "utf8"), /title: One/);
  const two = await raw("PATCH", A, { body: { title: "Two" }, headers: { "if-match": `"${was.revision}"` } }); assert.equal(two.status, 409); assert(two.json.clash, two.text); assert.match(JSON.stringify(two.json.clash), /One/); assert.match(JSON.stringify(two.json.clash), /Two/);
  const list = (await raw("GET", `${A}/versions`)).json as { revision: string; by: string }[]; assert.equal(list[0]!.by, "page"); assert.equal(list[0]!.revision, one.json.revision);
  const back = await raw("POST", `${A}/undo`, { body: {}, headers: { "if-match": one.json.revision } }); assert.equal(back.status, 200, back.text); assert.equal((await agent()).blueprint.title, was.blueprint.title);
  assert.equal((await raw("GET", "/api/agents/nobody")).status, 404); assert.equal((await raw("GET", `${A}/tries/none`)).status, 404);
});
test("a sentence, a tool, a call and a test, kept with the agent and told as they go", async () => {
  const { raw, shop } = await up(), all: Event[] = []; shop.hear((e) => { all.push(e as Event); });
  const said = await raw("POST", `${A}/say`, { body: { text: "send invoice INV-0042" } }); assert.equal(said.status, 200, said.text);
  const t = (await raw("GET", `${A}/tries/${said.json.run}`)).json as TryFull; assert.equal(t.state, "waiting"); const q = t.waiting[0]!; assert.match(q.writes[0]!.title, /^Send invoice$/);
  const yes = await raw("POST", `${A}/say`, { body: { conversation: said.json.conversation, approve: q.id, yes: true } }); assert.equal(yes.status, 200, yes.text);
  assert.equal((await raw("GET", `${A}/tries/${yes.json.run}`)).json.writes, 1);
  const tests = await raw("POST", `${A}/test`, { body: {} }); assert.equal(tests.status, 200, tests.text); assert((await raw("GET", A)).json.state.tests.of > 0);
  const one = await raw("POST", `${A}/try`, { body: { call: "xero.accounting.contacts.list" } }); assert.equal(one.json.status, 200, one.text);
  assert((await raw("GET", `${A}/tries`)).json.length >= 2); assert(all.some((e) => e.type === "call") && all.some((e) => e.type === "test" && e.state === "passed"));
  for (const p of ["/path", "/plan", "/guide", "/added", "/versions", "/made", `/path/play?try=${yes.json.run}`]) { const r = await raw("GET", A + p); assert.equal(r.status, 200, `${p}: ${r.text}`); }
  for (const p of ["/api/me", "/api/people", "/api/platforms", "/api/parts", "/api/library", "/api/library/jobs?limit=5", "/api/connections?agent=late-invoices", "/api/settings", "/api/options?agent=late-invoices", "/api/rules", "/api/find?q=send%20an%20invoice&platforms=xero", "/api/calls/xero.accounting.invoices.email", "/api/platforms/xero/calls", "/api/platforms/xero/calls?q=invoice"]) { const r = await raw("GET", p); assert.equal(r.status, 200, `${p}: ${r.text.slice(0, 300)}`); }
  assert.equal((await raw("GET", "/api/platforms/nothing/calls")).status, 404); assert.equal((await raw("GET", "/api/platforms/nothing/events")).status, 404);
  assert((await raw("GET", "/api/platforms/shopify/events")).json.some((e: { id: string }) => e.id === "ORDERS_CANCELLED")); assert.deepEqual((await raw("GET", "/api/platforms/slack/events")).json, []);
});
test("a change in the file reaches an open page, and one that was away gets what it missed", async () => {
  const { raw, s, heard, root } = await up({ watch: true }), first = heard("changed");
  writeFileSync(join(root, at), LATE.replace(/^title: .*/m, "title: From an editor")); const e = await first as Extract<Event, { type: "changed" }>; assert.equal(e.by, "file"); assert.deepEqual(e.paths, ["title"]);
  const before = s.events.since(0)[0]!.n - 1, got = await new Promise<string>((yes) => { const q = request({ host: "127.0.0.1", port: s.port, path: `/api/events?after=${before}`, headers: { host: `localhost:${s.port}`, cookie: `patchbay-${s.port}=${s.key}` } }, (a) => { let t = ""; a.on("data", (d) => { t += d; if (t.includes("From") || t.includes('"changed"')) { q.destroy(); yes(t); } }); }); q.on("error", () => {}); q.end(); });
  assert.match(got, new RegExp(`id: ${before + 1}\\ndata: .*"agent":"late-invoices"`)); assert.equal((await raw("GET", A)).json.blueprint.title, "From an editor");
});
test("somebody else may do what they were given and no more", async () => {
  const { raw, agent } = await up(), add = async (may: object) => (await raw("POST", "/api/people", { body: { name: "Ada Quill", may } })).json.open.split("key=")[1] as string;
  const tries = await add({ "late-invoices": "try" }), none = await add({}), rev = (await agent()).revision, as = (key: string) => ({ key, headers: { "if-match": rev } });
  assert.equal((await raw("GET", A, as(tries))).status, 200); assert.equal((await raw("POST", `${A}/try`, { ...as(tries), body: { call: "xero.accounting.contacts.list" } })).status, 200);
  const no = await raw("PATCH", A, { ...as(tries), body: { title: "Mine" } }); assert.equal(no.status, 403); assert.equal(no.json.may, "try");
  for (const [m, p] of [["GET", "/api/people"], ["GET", "/api/connections"], ["POST", "/api/own"], ["DELETE", A]] as const) assert.equal((await raw(m, p, { ...as(tries), ...(m === "GET" ? {} : { body: {} }) })).status, 403, p);
  assert.equal((await raw("GET", A, as(none))).status, 404); assert.deepEqual((await raw("GET", "/api/agents", as(none))).json, []);
  // A conversation is one person's.
  const c = (await raw("POST", `${A}/say`, { body: { text: "send invoice INV-0042" } })).json.conversation; assert.notEqual((await raw("POST", `${A}/say`, { ...as(tries), body: { conversation: c, text: "yes" } })).status, 200);
  const who = (await raw("GET", "/api/people")).json as { id: string; name: string }[]; assert.equal(who.length, 2); assert.doesNotMatch(JSON.stringify(who), /key|hash/);
  assert.equal((await raw("DELETE", `/api/people/${who[0]!.id}`, { body: {} })).status, 200); assert.equal((await raw("GET", A, as(tries))).status, 401);
});
test("a rule book is read, changed and refused from an older version, with its notes kept", async () => {
  const { raw, root } = await up(), made = await raw("POST", "/api/rules", { body: { name: "spending", title: "Spending", about: "Who may spend what" } }); assert.equal(made.status, 200, made.text);
  const file = join(root, "rules/spending.yaml"); writeFileSync(file, `# kept by the finance team\n${readFileSync(file, "utf8")}`); const was = (await raw("GET", "/api/rules/spending")).json;
  const now = await raw("PATCH", "/api/rules/spending", { body: { title: "Spending in 2026" }, headers: { "if-match": was.revision } }); assert.equal(now.status, 200, now.text); assert.match(readFileSync(file, "utf8"), /# kept by the finance team/); assert.equal(now.json.title, "Spending in 2026");
  assert.equal((await raw("PATCH", "/api/rules/spending", { body: { title: "Else" }, headers: { "if-match": was.revision } })).status, 409); assert.equal((await raw("GET", "/api/rules/nothing")).status, 404);
});
test("what the company says is one change of everything or nothing, and a key goes to the keychain and nowhere else", async () => {
  const { raw, root, s, vault } = await up(), KEY = "sk-planted-77aa";
  const r = await raw("PATCH", "/api/settings", { body: { title: "Harrow & Finch", set: { "rules.send": "always" }, fixed: ["rules.send"] } }); assert.equal(r.status, 200, r.text); assert.equal(r.json.house.title, "Harrow & Finch"); assert.equal(r.json.house.set["rules.send"], "always");
  const bad = await raw("PATCH", "/api/settings", { body: { title: "Other", set: { "no.such": 1 } } }); assert.equal(bad.status, 400); assert.equal((await raw("GET", "/api/settings")).json.house.title, "Harrow & Finch");
  assert.equal((await raw("PATCH", "/api/settings", { body: { set: { "rules.send": null }, fixed: [] } })).json.house.set["rules.send"], undefined);
  assert.equal((await raw("POST", "/api/models/anthropic", { body: { key: " " } })).status, 400); const kept = await raw("POST", "/api/models/anthropic", { body: { key: KEY } }); assert.equal(kept.status, 200, kept.text); assert.equal(await vault.get("model/anthropic"), KEY);
  const now = await raw("GET", "/api/settings"); assert.equal(now.json.models.find((m: { through: string }) => m.through === "anthropic").state, "ready"); assert(!(now.text + kept.text + JSON.stringify(s.events.since(0)) + readFileSync(join(root, "options/company.yaml"), "utf8")).includes(KEY));
});
test("files go in as their own bytes and stay inside the agent's folder", async () => {
  const { raw, root } = await up(); assert.equal((await raw("PUT", `${A}/files/sample.csv`, { bytes: "number,due\nINV-0042,2026-06-01\n", headers: { "content-type": "application/octet-stream" } })).status, 200);
  assert.match((await raw("GET", `${A}/files/files/sample.csv`)).json.text, /INV-0042/); assert(existsSync(join(root, "agents/late-invoices/files/sample.csv")));
  assert((await raw("PUT", `${A}/files/..%2f..%2fagent.yaml`, { bytes: "x" })).status >= 400);
});
test("a coding agent at work: told line by line, its changes marked as its own, and no secret in any of it", async () => {
  const SECRET = "sk-planted-4f7a9c21", program = `
const fs = require("node:fs"); let say = ""; process.stdin.on("data", (d) => (say += d)).on("end", () => {
  const out = (x) => console.log(JSON.stringify(x)), a = (c) => out({ type: "assistant", message: { content: c } });
  a([{ type: "text", text: "Looking. The key is " + process.env.ANTHROPIC_API_KEY }]); a([{ type: "tool_use", name: "mcp__patchbay__check", input: { name: "late-invoices" } }]);
  out({ type: "user", message: { content: [{ type: "tool_result", content: [{ type: "text", text: "No problems. " + Object.keys(process.env).filter((k) => /TOKEN|PASSWORD/.test(k)).join() }] }] } });
  if (say.includes("for ever")) return setInterval(() => {}, 1000);
  const f = "agents/late-invoices/agent.yaml"; fs.writeFileSync(f, fs.readFileSync(f, "utf8").replace(/^title: .*/m, "title: Changed by it")); a([{ type: "tool_use", name: "Edit", input: { file_path: process.cwd() + "/" + f } }]);
  a([{ type: "text", text: "It has a new title." }]); out({ type: "result", subtype: "success", is_error: false, result: "It has a new title." }); });`;
  process.env.SOME_TOKEN = "planted"; const { raw, heard, s, agent } = await up({ work: () => ({ command: { file: process.execPath, args: ["-e", program] }, installed: (w) => w === "claude", key: async () => SECRET, secrets: async () => [SECRET] }) });
  const done = heard("work", "done"), run = (await raw("POST", `${A}/work`, { body: { say: "Give it a better title" } })).json.run; assert.equal((await raw("POST", `${A}/work`, { body: { say: "And again" } })).status, 400);
  const end = await done as Extract<Event, { type: "work" }>; assert.equal(end.run, run); assert.equal(end.says, "It has a new title."); delete process.env.SOME_TOKEN;
  const lines = s.events.since(0).filter((e) => e.type === "line") as Extract<Event, { type: "line" }>[]; assert.deepEqual(lines.map((l) => `${l.kind}: ${l.text}`), ["say: Looking. The key is [secret]", "command: patchbay check --name late-invoices", "output: No problems.", `file: ${at}`, "say: It has a new title."]);
  assert.equal((await agent()).blueprint.title, "Changed by it"); assert.equal((await raw("GET", `${A}/versions`)).json[0].by, "coding agent");
  const stopped = heard("work", "stopped"), line = heard("line"); await raw("POST", `${A}/work`, { body: { say: "for ever" } }); await line; await raw("POST", `${A}/stop`, { body: {} }); await stopped;
  assert(!JSON.stringify(s.events.since(0)).includes(SECRET));
});
test("without a key Claude Code is not started, and it says how to go on", async () => {
  const { raw } = await up({ work: () => ({ installed: (w) => w === "claude", key: async () => undefined, secrets: async () => [] }) }), r = await raw("POST", `${A}/work`, { body: { say: "Do it" } });
  assert.equal(r.status, 400); assert.match(r.json.error, /needs a key/); assert(r.json.next.includes("claude"));
});

test("handing over while it is tried: the desk is told, a colleague takes it and gives it back, and time goes by", async () => {
  const { raw, agent, heard } = await up(), a = await agent(), front = a.blueprint.fronts[0]!.id;
  const put = await raw("PATCH", A, { headers: { "if-match": a.revision }, body: { handover: { to: [{ who: "Accounts", where: { front, channel: "#accounts" } }, { who: "Night desk", where: { front, channel: "#night" } }], after: [{ minutes: 10, then: "next" }], meanwhile: "silent" }, watch: { tell: { who: "Ops", where: { front, channel: "#ops" } } } } });
  assert.equal(put.status, 200, put.text); assert.deepEqual((put.json as AgentFull).problems.filter((p) => p.level === "stop"), []);
  const event = heard("handed"), said = await raw("POST", `${A}/say`, { body: { text: "I want to speak to a human" } }); assert.equal(said.status, 200, said.text);
  assert.equal(((await event) as { handed: { who: string } }).handed.who, "Accounts");
  const c = said.json.conversation, get = async (id: string) => (await raw("GET", `${A}/tries/${id}`)).json as TryFull, first = await get(said.json.run), h = first.handed![0]!;
  assert.match(first.told![0]!.text, /They asked for a person/);
  const later = await raw("POST", `${A}/say`, { body: { conversation: c, after: "11 minutes" } }); assert.equal(later.status, 200, later.text); assert.equal((await get(later.json.run)).handed![0]!.who, "Night desk");
  const act = (body: object) => raw("POST", `${A}/say`, { body: { conversation: c, handed: h.id, by: "Ada Quill", ...body } });
  assert.equal((await act({ act: "take" })).status, 200); assert.equal((await act({ act: "take", by: "Bo Marr" })).status, 400); assert.equal((await act({ act: "dance" })).status, 400);
  await act({ act: "say", text: "It is moved to Friday." }); const back = await act({ act: "back", text: "Friday is agreed." }), end = (await get(back.json.run)).handed![0]!;
  assert.equal(end.state, "given back"); assert.equal(end.note, "Friday is agreed."); assert.equal(end.said.at(-1)!.text, "It is moved to Friday.");
});
test("a change to an item of a list that is gone is refused by name", async () => {
  const { raw, agent } = await up(), a = await agent(), r = await raw("PATCH", A, { headers: { "if-match": a.revision }, body: { tools: { not_there: { use: "Only this" } } } });
  assert.equal(r.status, 400); assert.match(r.text, /there is no \\"not_there\\" to change; there is /); assert.equal((await agent()).revision, a.revision);
});
test("guards: what could go wrong, a guard turned on, who accepts a risk, and tries told one by one and stopped", async () => {
  const { raw, heard, agent } = await up(), G = `${A}/guards`, was = (await raw("GET", G)).json, sends = was.risks.find((r: { id: string }) => r.id === "sends"); assert(sends && was.attacks.length && !was.tried.length); assert.equal((await raw("GET", "/api/agents/nobody/guards")).status, 404);
  const now = (await raw("PATCH", G, { body: { on: { "sends.few": true } } })).json; assert.equal(now.risks.find((r: { id: string }) => r.id === "sends").guards.find((g: { id: string }) => g.id === "few").on, true); assert((await agent()).blueprint.guards?.limits?.length); assert.equal(now.revision, (await agent()).revision);
  assert.equal((await raw("PATCH", G, { body: { on: { "sends.nothing": true } } })).status, 422); assert.equal((await raw("PATCH", G, { body: { accept: { sends: { why: "Few" } } } })).status, 422);
  assert.equal((await raw("PATCH", G, { body: { accept: { sends: { by: "Ada Quill", why: "Few a day" } } } })).json.risks.find((r: { id: string }) => r.id === "sends").accepted.by, "Ada Quill");
  const told = heard("tried"), both = await Promise.all([1, 2].map(() => raw("POST", `${G}/attack`, { body: {} }))), run = both.find((x) => x.status === 200)!;
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]); assert.deepEqual(run.json.attacks, (await raw("GET", G)).json.attacks.map((a: { id: string }) => a.id));
  const one = (await told) as unknown as { agent: string; tried: { attack: string } }; assert.equal(one.agent, "late-invoices"); assert.equal((await raw("POST", `${G}/attack/stop`, { body: {} })).status, 200); assert((await raw("GET", G)).json.tried.some((t: { attack: string }) => t.attack === one.tried.attack), "what was tried stays");
});
