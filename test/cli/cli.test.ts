import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { commandsOf } from "../../src/cli/engine.ts";
import { fit, typed } from "../../src/cli/parse.ts";
import { Mistake } from "../../src/cli/types.ts";
import { serve } from "../../src/mcp/server.ts";
import { LATE, repo } from "../help/repo.ts";

const all = await commandsOf(), at = "agents/late-invoices/agent.yaml";
const says = (f: () => unknown) => { try { f(); } catch (e) { assert(e instanceof Mistake, String(e)); return `${e.message}\n${e.next.join("\n")}`; } return assert.fail("it went through"); };

test("every command has a name of its own, and says when to use it", () => {
  assert.equal(new Set(all.map((c) => c.name)).size, all.length);
  for (const c of all) { assert.match(c.name, /^[a-z]+( [a-z]+)*$/); assert(c.about.length > 20 && c.about.length < 330, `${c.name}: ${c.about.length}`); const n = c.args.map((a) => a.name); assert.equal(new Set(n).size, n.length, c.name); }
});
test("what was typed finds its command, longest name first, and its values", () => {
  const t = typed(["rules", "check", "payments", "--json"], all); assert("command" in t); assert.equal(t.command.name, "rules check"); assert.equal(t.json, true);
  const f = typed(["find", "email", "an", "invoice", "--platform", "xero,slack", "--limit=3"], all); assert("command" in f); assert.deepEqual(f.given, { words: "email an invoice", platform: ["xero", "slack"], limit: 3 });
  const v = typed(["try", "late-invoices", "hello", "--approve", "no", "--values"], all); assert("command" in v); assert.deepEqual(v.given, { name: "late-invoices", say: "hello", approve: "no", values: true });
});
test("a slip gets the nearest right word", () => {
  assert.match(says(() => typed(["shwo", "x"], all)), /nearest: show/);
  assert.match(says(() => typed(["find", "x", "--platfrom", "xero"], all)), /did you mean --platform\?/);
  assert.match(says(() => typed(["find"], all)), /<words> is needed/);
  assert.match(says(() => typed(["find", "x", "--effect", "write"], all)), /one of read, create/);
  assert.match(says(() => fit(all.find((c) => c.name === "find")!, { words: "x", limit: "many" })), /is a number/);
});

test("an agent is read, changed from the version that was read, and refused from an older one", async () => {
  const r = await repo({ [at]: LATE }), was = (await r.run("agent read late-invoices")).data as { revision: string };
  assert.equal((await r.run("check late-invoices")).ok, true);
  const line = (patch: unknown, from: string) => ["agent", "change", "late-invoices", JSON.stringify(patch), "--from", from, "--because", "asked for it"];
  const now = await r.run(line({ title: "Invoices again" }, was.revision), "coding agent");
  assert.match(now.text, /Changed agents\/late-invoices\/agent.yaml/);
  assert.match(readFileSync(join(r.root, at), "utf8"), /title: Invoices again/);
  await assert.rejects(r.run(line({ title: "Something else" }, was.revision)), /has changed since this was made, in the same place: title/);
  const bad = await r.run(line({ tools: { send_invoice: { steps: { mail: { call: "xero.accounting.invoices.emial" } } } } }, (now.data as { revision: string }).revision));
  assert.match(bad.text, /New since this change:[\s\S]*agent.yaml:\d+[\s\S]*xero.accounting.invoices.email/);
  await assert.rejects(r.run(["agent", "change", "late-invoices", "{oops", "--from", "x", "--because", "y"]), /the patch is not JSON/);
});
test("a tool, a call and a sentence are tried, and kept with the agent", async () => {
  const r = await repo({ [at]: LATE });
  const tool = await r.run(["try", "late-invoices", "--tool", "send_invoice", "--with", '{"number":"INV-0042"}', "--approve", "yes"]);
  assert.match(tool.text, /xero.accounting.invoices.email  done 204/); assert.match(tool.text, /Ada|Jo Hale said yes/);
  const no = await r.run(["try", "late-invoices", "send invoice INV-0042", "--approve", "no"]);
  assert.match(no.text, /No model is signed in/); assert.match(no.text, /said no/); assert.doesNotMatch(no.text, /email  done/);
  const one = await r.run(["try", "late-invoices", "--call", "xero.accounting.contacts.list"]);
  assert.match(one.text, /^GET https:\/\/api.xero.com\/api.xro\/2.0\/Contacts\n200/);
  await assert.rejects(r.run(["try", "late-invoices", "hi", "--as", "nobody"]), /know no "nobody"/);
  const list = (await r.run("try list late-invoices")).data as { id: string; at: string }[];
  assert.equal(list.length, 2); assert(list.every((t) => t.at > "2026-06-16"), "a try is told by when it was made, not by the practice day");
  assert.match((await r.run(["try", "show", "late-invoices", list[1]!.id])).text, /sent \{/);
});
test("a try somebody said was right becomes a test that passes, and fails once the agent does something else", async () => {
  const r = await repo({ [at]: LATE });
  await r.run(["try", "late-invoices", "send invoice INV-0042", "--approve", "yes"]);
  const [t] = r.shop.tries.list("late-invoices"), kept = r.shop.tries.testOf("late-invoices", t!.id, "Kept from a try");
  assert.deepEqual(kept.then, [{ asks: true }, { calls: "xero.accounting.invoices.email", with: { InvoiceID: "6f0f5a7e-8e52-4f0c-a8a0-2b7f3f1d0042" }, times: 1 }]);
  const put = async (patch: unknown) => r.run(["agent", "change", "late-invoices", JSON.stringify(patch), "--from", ((await r.run("agent read late-invoices")).data as { revision: string }).revision, "--because", "it was right"]);
  await put({ tests: { [kept.name]: kept } });
  assert.match((await r.run("test late-invoices")).text, /2 of 2 tests pass/);
  await put({ rules: { ask: { send: "never" } } });
  assert.equal((await r.run(["test", "late-invoices", "Kept"])).ok, false);
});
test("tests run from their scripts, and what they come to is remembered for that version", async () => {
  const r = await repo({ [at]: LATE });
  assert.match((await r.run("test late-invoices")).text, /pass  emails it after a yes[\s\S]*1 of 1 test pass/);
  assert.match((await r.run("agent list")).text, /1 of 1 tests pass/);
  await assert.rejects(r.run("test late-invoices --model"), /No model is signed in/);
  await assert.rejects(r.run("test late-invoices --model", "coding agent"), /costs money, so a person runs it/);
  const play = await r.run("path play late-invoices"); assert.match(play.text, /Asks the person asking/);
  await r.run("path late-invoices --to way.svg"); assert(existsSync(join(r.root, "way.svg")));
  await assert.rejects(r.run("path late-invoices --to ../way.svg", "coding agent"), /outside this repo/);
});
test("a new agent is laid out from one sentence", async () => {
  const r = await repo(), made = await r.run(["new", "late-invoices", "--job", "When somebody asks in Slack, look up an invoice in Xero and email it again after a yes"]);
  assert.match(made.text, /Made agents\/late-invoices\/agent.yaml/);
  assert.equal((await r.run("test late-invoices")).ok, true);
  await assert.rejects(r.run(["new", "late-invoices", "--job", "again"]), /there is an agent "late-invoices" already/);
  await assert.rejects(r.run(["new", "Late Invoices!", "--job", "x"]), /cannot be an agent's name/);
});

test("over MCP the same commands answer, side by side, and one that is taken back says nothing", async () => {
  const r = await repo({ [at]: LATE }), stdin = new PassThrough(), stdout = new PassThrough(), got: any[] = []; let more = () => {};
  stdout.setEncoding("utf8").on("data", (d: string) => { for (const l of d.split("\n")) if (l) got.push(JSON.parse(l)); more(); });
  const ran = serve(r.shop, { in: stdin, out: stdout }), send = (m: object) => stdin.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`), of = async (id: number) => { for (;;) { const x = got.find((m) => m.id === id); if (x) return x; await new Promise<void>((done) => { more = done; }); } };
  send({ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  assert.equal((await of(1)).result.protocolVersion, "2025-06-18");
  send({ id: 2, method: "tools/list" });
  const tools = (await of(2)).result.tools as { name: string; inputSchema: { required: string[] } }[], names = tools.map((t) => t.name);
  for (const n of ["find", "show", "agent_read", "agent_change", "check", "test", "try", "path", "rules_check", "guide_plan"]) assert(names.includes(n), n);
  for (const c of all.filter((x) => x.person)) assert(!names.includes(c.name.replace(/ /g, "_")), `${c.name} is for a person`);
  send({ id: 3, method: "tools/call", params: { name: "chat_wait", arguments: {} } });
  send({ id: 4, method: "tools/call", params: { name: "check", arguments: { name: "late-invoices" } } });
  assert.match((await of(4)).result.content[0].text, /nothing wrong|0 stops|note/);
  assert(!got.some((m) => m.id === 3), "waiting does not hold up the rest");
  send({ method: "notifications/cancelled", params: { requestId: 3 } });
  send({ id: 5, method: "tools/call", params: { name: "check", arguments: { name: "late-invoicse" } } });
  const bad = (await of(5)).result; assert.equal(bad.isError, true); assert.match(bad.content[0].text, /nearest: late-invoices/);
  send({ id: 6, method: "nope" }); assert.equal((await of(6)).error.code, -32601);
  stdin.write("not json\n"); await new Promise<void>((done) => { more = done; }); assert(got.some((m) => m.error?.code === -32700));
  stdin.end(); await ran;
  assert(!got.some((m) => m.id === 3));
});

test("serve starts the application with no window, says where it is, and stops when told", async () => {
  const home = mkdtempSync(join(tmpdir(), "patchbay-")), child = spawn(process.execPath, [join(import.meta.dirname, "../../patchbay"), "serve", "--port", "0", "--json"], { env: { ...process.env, PATCHBAY_HOME: home, PATCHBAY_PAGE: "http://localhost:1" }, stdio: ["ignore", "pipe", "inherit"] });
  try {
    const said = JSON.parse(await new Promise<string>((yes, no) => { child.stdout.once("data", (d) => yes(String(d))); child.once("exit", (c) => no(new Error(`it ended with ${c}`))); })) as { port: number; open: string }, at = `http://localhost:${said.port}`;
    assert.equal((await fetch(`${at}/api/me`)).status, 401);
    const first = await fetch(said.open, { redirect: "manual" }); assert.equal(first.status, 303);
    const me = await fetch(`${at}/api/me`, { headers: { cookie: first.headers.get("set-cookie")!.split(";")[0]! } }); assert.equal(me.status, 200); assert.equal(((await me.json()) as { owner: boolean }).owner, true);
    assert.equal(statSync(join(home, "server.json")).mode & 0o077, 0);
  } finally { child.removeAllListeners("exit"); const gone = new Promise((y) => child.once("exit", y)); child.kill("SIGTERM"); assert.equal(await gone, 0); }
  assert(!existsSync(join(home, "server.json")));
});
