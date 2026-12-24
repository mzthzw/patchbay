import assert from "node:assert/strict";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { model } from "../../src/talk/carriers/model.ts";
import { none } from "../../src/talk/carriers/none.ts";
import { argsFor, started, surroundings, type StartedOptions } from "../../src/talk/carriers/started.ts";
import { queueCodex } from "../../src/talk/carriers/joined.ts";
import { byGuide } from "../../src/talk/guide.ts";
import { toolsFor, use } from "../../src/talk/tools.ts";
import { ModelError, type Answered, type Ask, type ModelPort } from "../../src/runtime/model.ts";
import type { Heard, Message } from "../../src/talk/types.ts";
import { shelf } from "../help/ledger.ts";
import { blueprint, clear, command, here, repo, until, withAgent } from "./help.ts";
after(clear);
const msg = (text = "hi", more: Partial<Message> = {}): Message => ({ id: "m_1", text, about: [], before: [], ...more }), go = () => new AbortController(), used = { in: 1000, out: 100, cached: 0 };
const KEY = `${"sk-ant-"}api03-${"q9W8e7R6".repeat(5)}`;

// ---- a model with a key
const turns = (list: (Partial<Answered> | Error)[], asks: Ask[] = []): ModelPort => ({ name: "made up", async turn(ask, say) { asks.push(structuredClone(ask)); const a = list.shift(); if (a instanceof Error) throw a; for (const b of a?.content ?? []) if (b.type === "text") say(b.text); return { content: [], stop: "end_turn", used, model: "claude-opus-5-6", ...a }; } });
const commands = [command("find", { args: [{ name: "words", type: "text", about: "what", required: true }], run: async (g) => ({ text: `found ${g.words}`, data: null }) }), command("agent change", { does: "files" }), command("connect", { person: true, does: "outside" })];
const loop = (port: ModelPort, left = 5, root = "/x") => model({ port: async () => port, model: { id: "claude-opus-5-6" }, tools: () => toolsFor(commands), use: (n, i, signal) => use(n, i, { commands, run: (c, g, h) => c.run(g, h), here: here(root, { signal }) }), left: () => left, key: "talk" });
test("a model works in a loop with our tools until it has an answer, and what it was sent only grows", async () => {
  const asks: Ask[] = [], heard: Heard[] = [], think = { type: "thinking", thinking: "", signature: "s" }, c = loop(turns([{ content: [think, { type: "tool_use", id: "t1", name: "find", input: { words: "xero" } }], stop: "tool_use" }, { content: [{ type: "text", text: "There it is." }] }, { content: [{ type: "text", text: "Yes?" }] }], asks));
  const e = await c.send(msg("find xero"), (h) => heard.push(h), go().signal); assert.equal(e.how, "done"); assert.ok(Math.abs(e.cost!.usd! - 2 * (1000 * 4 + 100 * 20) / 1e6) < 1e-9);
  assert.deepEqual(heard, [{ type: "looked", says: 'Looking for "xero"' }, { type: "text", text: "There it is." }, { type: "said", text: "There it is." }]);
  await c.send(msg("sure?", { id: "m_2" }), (h) => heard.push(h), go().signal); assert.deepEqual((heard.at(-1) as any).asks, true);
  for (let i = 1; i < asks.length; i++) { assert.deepEqual(asks[i]!.messages.slice(0, asks[i - 1]!.messages.length), asks[i - 1]!.messages); assert.equal(asks[i]!.system, asks[0]!.system); assert.deepEqual(asks[i]!.tools, asks[0]!.tools); }
  assert.deepEqual(asks[0]!.tools.map((t) => t.name), ["agent_change", "find"]); assert.deepEqual((asks[1]!.messages[2]!.content[0] as any).content, "found xero");
});
test("a tool it was not given, and one given wrongly, is told so and nothing runs", async () => {
  const asks: Ask[] = [], c = loop(turns([{ content: [{ type: "tool_use", id: "a", name: "connect", input: {} }, { type: "tool_use", id: "b", name: "find", input: { wrds: 1 } }], stop: "tool_use" }, { content: [{ type: "text", text: "ok" }] }], asks)); await c.send(msg(), () => {}, go().signal);
  const r = asks[1]!.messages[2]!.content as any[]; assert.match(r[0].content, /not something the chat can do/); assert.match(r[1].content, /there is no "wrds".*"words" is needed/); assert.ok(r.every((x) => x.is_error));
});
test("a tool is run only where the turn ended for tools", async () => { let ran = 0; const c = model({ port: async () => turns([{ content: [{ type: "tool_use", id: "a", name: "find", input: { words: "x" } }], stop: "max_tokens" }]), model: { id: "x" }, tools: () => [], use: async () => { ran++; return { text: "", ok: true, says: "" }; }, left: () => 5, key: "k" }); assert.equal((await c.send(msg(), () => {}, go().signal)).how, "failed"); assert.equal(ran, 0); });
test("refused, unreachable, out of money and stopped each end in one true sentence", async () => {
  assert.match((await loop(turns([{ stop: "refusal", why: "it is about weapons" }])).send(msg(), () => {}, go().signal)).says!, /would not answer: it is about weapons/);
  assert.deepEqual(await loop(turns([new ModelError("The key is not accepted.", "/settings/models")])).send(msg(), () => {}, go().signal), { how: "failed", says: "The key is not accepted.", fix: "/settings/models" });
  assert.equal((await loop(turns([new Error(`x ${KEY}`)])).send(msg(), () => {}, go().signal)).says, "The model could not be reached.");
  assert.equal((await loop(turns([]), 0).send(msg(), () => {}, go().signal)).how, "limit");
  const a = go(), asks: Ask[] = [], c = loop(turns([{ content: [{ type: "tool_use", id: "a", name: "find", input: { words: "x" } }], stop: "tool_use" }, { content: [{ type: "text", text: "on" }] }], asks)); assert.equal((await c.send(msg(), () => a.abort(), a.signal)).how, "stopped");
  // The conversation can be gone on with: the tool that was asked for has its answer.
  await c.send(msg("go on", { id: "m_2" }), () => {}, go().signal); const all = asks.at(-1)!.messages; assert.ok(all.every((m, i) => m.role !== "assistant" || m.content.filter((b) => b.type === "tool_use").every((u) => all[i + 1]!.content.some((r) => r.type === "tool_result" && (r as any).tool_use_id === (u as any).id))));
});
test("no key: it says so and where to put one", async () => { const c = model({ port: async () => undefined, model: { id: "claude-opus-5-6" }, tools: () => [], use: async () => ({ text: "", ok: true, says: "" }), left: () => 5, key: "k" }); assert.equal((await c.open()).ready, false); assert.equal((await c.send(msg(), () => {}, go().signal)).fix, "/settings/models"); });

// ---- one that Patchbay starts, with a stand-in for the vendor's program
function stand(root: string, lines: object[], more = ""): string { const at = join(root, "stand-in"); writeFileSync(at, `#!${process.execPath}\nconst fs = require("node:fs"); let t = ""; process.stdin.on("data", (d) => t += d).on("end", () => { fs.writeFileSync(${JSON.stringify(join(root, "got.json"))}, JSON.stringify({ args: process.argv.slice(2), env: process.env, text: t })); for (const l of ${JSON.stringify(lines)}) console.log(JSON.stringify(l)); ${more} });\n`); chmodSync(at, 0o700); return at; }
const got = (root: string) => JSON.parse(readFileSync(join(root, "got.json"), "utf8")) as { args: string[]; env: Record<string, string>; text: string };
const options = (root: string, more: Partial<StartedOptions>): StartedOptions => ({ root, vendor: "claude", server: { command: "node", args: ["patchbay", "mcp"] }, tools: () => ["find", "agent_change"], key: async () => KEY, left: () => 2, isOpen: () => false, ...more });
const CLAUDE = [{ type: "system", subtype: "init", session_id: "5f0c5f0c-0000-4000-8000-00000000000a", model: "claude-opus-5-6" }, { type: "stream_event", event: { type: "content_block_delta", delta: { type: "text_delta", text: "He" } } }, { type: "assistant", message: { content: [{ type: "tool_use", name: "mcp__patchbay__find", input: { words: "xero" } }] } }, { type: "result", subtype: "success", is_error: false, result: "Here.", total_cost_usd: 0.02, usage: { input_tokens: 5, output_tokens: 6 } }];
test("Claude Code is started with a key, our tools and nothing else, and goes on in one conversation", async () => {
  const root = repo(), heard: Heard[] = []; process.env.SOME_OTHER_SECRET = "x"; const c = started(options(root, { command: stand(root, CLAUDE) })), e = await c.send(msg("hello"), (h) => heard.push(h), go().signal); delete process.env.SOME_OTHER_SECRET;
  assert.equal(e.how, "done"); assert.equal(e.cost!.usd, 0.02); assert.deepEqual(heard.map((h) => h.type), ["text", "looked", "said"]);
  const g = got(root); assert.equal(g.env.ANTHROPIC_API_KEY, KEY); assert.equal(g.env.SOME_OTHER_SECRET, undefined); assert.ok(!g.args.join(" ").includes(KEY)); assert.ok(!g.args.join(" ").includes("hello")); assert.equal(g.text, "hello");
  const after = (f: string) => g.args[g.args.indexOf(f) + 1]; for (const f of ["--bare", "--restricted", "--strict-mcp-config", "--disable-slash-commands"]) assert.ok(g.args.includes(f), f); assert.equal(after("--tools"), ""); assert.equal(after("--setting-sources"), ""); assert.equal(after("--permission-prompts"), "none"); assert.equal(after("--allowedTools"), "mcp__patchbay__find,mcp__patchbay__agent_change"); assert.equal(after("--max-budget-usd"), "2.00"); assert.equal(JSON.parse(after("--mcp-config")!).mcpServers.patchbay.env.PATCHBAY_CHAT, "m_1");
  assert.ok(!g.args.some((a) => /dangerously|bypass|skip-permissions|yolo/i.test(a)));
  // Taken up again, it reports the whole: only what is new is counted.
  const d = started(options(root, { command: stand(root, CLAUDE.map((l) => ("total_cost_usd" in l ? { ...l, total_cost_usd: 0.05 } : l))) })); assert.equal(d.resume(), "claude --resume 5f0c5f0c-0000-4000-8000-00000000000a"); const f = await d.send(msg("more"), () => {}, go().signal); assert.ok(Math.abs(f.cost!.usd! - 0.03) < 1e-9); assert.ok(got(root).args.includes("--resume")); assert.ok(!readFileSync(join(root, ".patchbay/talk/started-claude.json"), "utf8").includes(KEY));
});
test("without a key Claude Code is not started, whatever sign-in there is", async () => { const root = repo(), c = started(options(root, { command: stand(root, CLAUDE), key: async () => undefined, signedIn: async () => true })); assert.equal((await c.open()).ready, false); assert.equal((await c.send(msg(), () => {}, go().signal)).how, "failed"); assert.equal(existsSync(join(root, "got.json")), false); });
test("a conversation that is open in a terminal is not written to", async () => { const root = repo(); await started(options(root, { command: stand(root, CLAUDE) })).send(msg(), () => {}, go().signal); assert.match((await started(options(root, { command: "/nowhere", isOpen: () => true })).send(msg(), () => {}, go().signal)).says!, /two cannot write/); });
test("Codex is started on a key or its own sign-in, with no shell, no web and none of the person's settings", async () => {
  const root = repo(), heard: Heard[] = [], c = started(options(root, { vendor: "codex", key: async () => undefined, signedIn: async () => true, command: stand(root, [{ type: "thread.started", thread_id: "0199a213-81c0-7800-8aa1-bbab2a035a53" }, { type: "item.started", item: { type: "mcp_tool_call", tool: "find", arguments: { words: "a" } } }, { type: "item.completed", item: { type: "agent_message", text: "Found?" } }, { type: "turn.completed", usage: { input_tokens: 10, cached_input_tokens: 4, output_tokens: 2 } }]) }));
  const e = await c.send(msg("x"), (h) => heard.push(h), go().signal); assert.deepEqual([e.how, e.cost], ["done", { in: 6, out: 2, cached: 4 }]); assert.deepEqual(heard.at(-1), { type: "said", text: "Found?", asks: true });
  const { args, env } = got(root); assert.equal(env.CODEX_API_KEY, undefined); for (const a of ["--ignore-user-config", "--ignore-rules", "features.shell_tool=false", 'web_search="disabled"', 'sandbox_mode="read-only"']) assert.ok(args.includes(a), a); assert.ok(!args.some((a) => /dangerously|bypass/.test(a))); assert.equal(args.at(-1), "-");
  assert.deepEqual(argsFor({ vendor: "codex", root, server: { command: "n", args: [] } }, { id: "abc", begun: true, usd: 0 }, "m", [], 1).slice(0, 2), ["exec", "resume"]);
});
test("stopping ends the program at once, and one that fails says why without a key in it", async () => {
  const root = repo(), a = go(), p = started(options(root, { command: stand(root, CLAUDE.slice(0, 1), "setInterval(() => {}, 1000);") })).send(msg(), () => {}, a.signal); await until(() => existsSync(join(root, "got.json"))); const t = performance.now(); a.abort(); assert.equal((await p).how, "stopped"); assert.ok(performance.now() - t < 1500);
  const b = repo(), e = await started(options(b, { command: stand(b, [{ type: "result", subtype: "success", is_error: true, result: `Invalid key ${KEY}` }], "process.exitCode = 1;") })).send(msg(), () => {}, go().signal); assert.equal(e.how, "failed"); assert.match(e.says!, /Invalid key \[left out\]/);
  assert.match((await started(options(repo(), { command: "/nowhere/claude" })).send(msg(), () => {}, go().signal)).says!, /not on this machine/);
});
test("only what a program needs of the surroundings goes with it", () => assert.deepEqual(surroundings({ A: "1" }, { PATH: "p", HOME: "h", AWS_SECRET_ACCESS_KEY: "no", CLAUDE_CODE_SESSION_ID: "no" }), { PATH: "p", HOME: "h", A: "1" }));
test("a queue is given the words as one argument, and only for something that is an id", async () => { const root = repo(); writeFileSync(join(root, "codex"), `#!${process.execPath}\nrequire("node:fs").writeFileSync(${JSON.stringify(join(root, "got.json"))}, JSON.stringify(process.argv.slice(2)));`); chmodSync(join(root, "codex"), 0o700); const q = queueCodex(root, join(root, "codex")); await q("0199a213-81c0-7800", '--resume "; rm -rf x'); assert.deepEqual(JSON.parse(readFileSync(join(root, "got.json"), "utf8")), ["queue", "--thread", "0199a213-81c0-7800", '--message=--resume "; rm -rf x']); await assert.rejects(q("--last", "x")); });

// ---- nobody
test("with nobody, the guide changes what it can, marks it, and says what it cannot", async () => {
  const root = withAgent(), c = none(byGuide({ root, shelf: () => shelf() as never, undo: () => "Taken back." })), run = async (text: string) => { const heard: Heard[] = []; const e = await c.send(msg(text, { page: { at: "/a/invoice-chaser/rules", agent: "invoice-chaser" } }), (h) => heard.push(h), go().signal); return { e, heard, text: (heard.find((h) => h.type === "said") as any)?.text as string }; };
  const a = await run("call it Late payers"); assert.equal(a.e.how, "done"); assert.equal(blueprint(root).title, "Late payers"); assert.ok(a.text);
  const b = await run("connect Ledger"); assert.ok(b.heard.some((h) => h.type === "went" && h.to === "/a/invoice-chaser/connect"), JSON.stringify(b.heard)); assert.equal((await run("undo that")).text, "Taken back.");
  const d = await run("write me a poem about the sea and the moon"); assert.ok(d.text.length > 10 && d.text.length < 300, d.text); console.log("#", a.text, "|", b.text, "|", d.text);
});
