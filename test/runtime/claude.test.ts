// The model port against a stand-in for the Messages API: what is sent, and what is made of what comes back. No key, no network.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";
import { claude, idThrough, mended, request } from "../../src/runtime/claude.ts";
import { ModelError, type Ask } from "../../src/runtime/model.ts";

type Reply = { status?: number; error?: string; blocks?: any[]; stop?: string; drop?: boolean; more?: any };
const got: any[] = [], replies: Reply[] = [];
const server = createServer(async (req, res) => {
  let body = ""; for await (const c of req) body += c;
  if (req.url!.includes("/files/")) { if (req.url!.includes("content")) { res.setHeader("content-type", "text/csv"); res.end("a,b"); } else { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ id: "f1", filename: "../../sums.csv", mime_type: "text/csv" })); } return; }
  got.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
  const r = replies.shift() ?? { blocks: [{ type: "text", text: "Hello" }] };
  if (r.status) { res.writeHead(r.status, { "content-type": "application/json", "x-should-retry": "false" }); res.end(JSON.stringify({ type: "error", error: { type: "x", message: r.error ?? "no" } })); return; }
  res.writeHead(200, { "content-type": "text/event-stream" });
  const send = (e: any) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  send({ type: "message_start", message: { id: "m", type: "message", role: "assistant", model: "claude-opus-5-6", content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, cache_read_input_tokens: 90, cache_creation_input_tokens: 5, output_tokens: 1 } } });
  if (r.drop) { res.destroy(); return; }
  (r.blocks ?? []).forEach((b, index) => {
    const start = b.type === "text" ? { ...b, text: "" } : b.type === "tool_use" ? { ...b, input: {} } : b.type === "thinking" ? { ...b, thinking: "", signature: "" } : b;
    send({ type: "content_block_start", index, content_block: start });
    if (b.type === "text") for (const w of b.text.match(/\S+\s*/g) ?? []) send({ type: "content_block_delta", index, delta: { type: "text_delta", text: w } });
    if (b.type === "tool_use") send({ type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(b.input) } });
    if (b.type === "thinking") { send({ type: "content_block_delta", index, delta: { type: "thinking_delta", thinking: b.thinking } }); send({ type: "content_block_delta", index, delta: { type: "signature_delta", signature: b.signature } }); }
    send({ type: "content_block_stop", index });
  });
  send({ type: "message_delta", delta: { stop_reason: r.stop ?? "end_turn", stop_sequence: null, ...r.more }, usage: { output_tokens: 7 } });
  send({ type: "message_stop" });
  res.end();
});
let base = "";
before(async () => { await new Promise<void>((d) => server.listen(0, "127.0.0.1", d)); base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; });
after(() => server.close());

const b = { model: { id: "claude-opus-5-6", effort: "high" as const, through: "anthropic" as const }, host: { id: "docker" as const } };
const ask = (more: Partial<Ask> = {}): Ask => ({ system: "You are it.", tools: [{ name: "look", description: "Looks", input_schema: { type: "object", properties: {} } }], messages: [{ role: "user", content: [{ type: "text", text: "Hi" }] }], model: b.model, key: "k", ...more });
const play = async (r: Reply[], a = ask()) => { got.length = 0; replies.splice(0, replies.length, ...r); const said: string[] = []; const port = await claude(b, { key: "practice-key", base }); return { a: await port.turn(a, (s) => said.push(s)), said }; };

describe("the model port", () => {
  it("streams, and sends effort, caching and the way out of a refusal", async () => {
    const { a, said } = await play([{ blocks: [{ type: "thinking", thinking: "", signature: "sig" }, { type: "text", text: "Two are late." }] }]), sent = got[0].body;
    assert.deepEqual(said, ["Two ", "are ", "late."]);
    assert.deepEqual([a.stop, a.used, a.content.map((c) => c.type)], ["end_turn", { in: 15, out: 7, cached: 90 }, ["thinking", "text"]]);
    assert.equal((a.content[0] as any).signature, "sig");
    assert.deepEqual([sent.stream, sent.output_config, sent.cache_control, sent.fallbacks, sent.max_tokens], [true, { effort: "high" }, { type: "ephemeral" }, "default", 64_000]);
    assert.match(got[0].headers["anthropic-beta"], /server-side-fallback-2026-07-01/);
    for (const k of ["temperature", "top_p", "thinking", "tool_choice"]) assert.ok(!(k in sent), k);
  });
  it("gives a tool call whole, and says why it was refused", async () => {
    const { a } = await play([{ blocks: [{ type: "tool_use", id: "t1", name: "look", input: { over: 5 } }], stop: "tool_use" }]);
    assert.deepEqual(a.content, [{ type: "tool_use", id: "t1", name: "look", input: { over: 5 } }]);
    const no = await play([{ stop: "refusal", more: { stop_details: { type: "refusal", category: "cyber", explanation: "Not this" } } }]);
    assert.deepEqual([no.a.stop, no.a.why], ["refusal", "Not this"]);
  });
  it("asks again when the line drops before anything was said", async () => {
    const { a } = await play([{ drop: true }, { blocks: [{ type: "text", text: "Here" }] }]);
    assert.equal((a.content[0] as any).text, "Here"); assert.equal(got.length, 2);
  });
  it("says what to do when it is not let in, and never repeats the key", async () => {
    const e = await play([{ status: 401, error: "invalid x-api-key practice-key" }]).catch((x) => x);
    assert.ok(e instanceof ModelError); assert.match(e.next!, /ANTHROPIC_API_KEY/); assert.ok(!`${e.message}${e.next}`.includes("practice-key"));
  });
  it("brings files out of the sandbox under a safe name, and goes back to the same one", async () => {
    const { a } = await play([{ blocks: [{ type: "bash_code_execution_tool_result", tool_use_id: "s1", content: { type: "bash_code_execution_result", stdout: "", stderr: "", return_code: 0, content: [{ type: "bash_code_execution_output", file_id: "f1" }] } }], more: { container: { id: "box", expires_at: "2026-06-15T10:00:00Z" } } }], ask({ abilities: { code: true } }));
    assert.deepEqual(a.files?.map((f) => [f.name, f.type, Buffer.from(f.data).toString()]), [["sums.csv", "text/csv", "a,b"]]);
    assert.equal(request(ask({ kept: { container: "box" } }), "anthropic").container, "box");
  });
});

describe("one request for every service", () => {
  it("leaves out what a service lacks", () => {
    const all = ask({ abilities: { web: { search: true, pages: true, only: ["gov.uk"] }, code: true, make: ["sheet"] } });
    const names = (t: any) => (request(all, t).tools as any[]).map((x) => x.type ?? x.name);
    assert.deepEqual(names("anthropic"), ["look", "web_search_20260318", "web_fetch_20260318", "code_execution_20260521"]);
    assert.deepEqual(names("vertex"), ["look", "web_search_20250305"]);
    assert.deepEqual(names("bedrock"), ["look"]);
    assert.equal(request(all, "bedrock").fallbacks, undefined); assert.equal(request(all, "bedrock").betas, undefined);
    assert.equal(idThrough("claude-opus-5-6", "bedrock"), "global.anthropic.claude-opus-5-6");
    assert.deepEqual((request(all, "anthropic").container as any).skills, [{ type: "anthropic", skill_id: "xlsx", version: "latest" }]);
  });
  it("lets the model search for tools past the first few", () => {
    const tools = Array.from({ length: 40 }, (_, i) => ({ name: `t${i}`, description: "x", input_schema: {}, ...(i > 4 ? { later: true } : {}) })), sent = request(ask({ tools }), "anthropic").tools as any[];
    assert.equal(sent[0].name, "tool_search_tool_bm25"); assert.equal(sent[0].defer_loading, undefined);
    assert.equal(sent.filter((x) => x.defer_loading).length, 35);
  });
  it("asks for fields as fields", () => {
    const f = (request(ask({ gives: { ok: { type: "yes/no", about: "x" } } }), "anthropic").output_config as any).format;
    assert.deepEqual([f.type, f.schema.required, f.schema.additionalProperties], ["json_schema", ["ok"], false]);
  });
  it("drops what a refused model left half done", () => {
    const kept = mended([{ type: "thinking" }, { type: "text", text: "a" }, { type: "tool_use", id: "1", name: "x", input: {} }, { type: "server_tool_use", id: "s" }, { type: "fallback" }, { type: "text", text: "b" }]);
    assert.deepEqual(kept.map((c) => c.type), ["text", "fallback", "text"]);
  });
});
