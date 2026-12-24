// The same commands over MCP, for a coding agent: JSON-RPC, one message on each line of stdin and stdout. Nothing else may be
// written to stdout. A command that waits (chat_wait) never holds up another: every call runs beside the rest.
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { hereFor, runCommand, type Shop } from "../cli/engine.ts";
import { Mistake, type Command } from "../cli/types.ts";
import { opened, prompts } from "../talk/commands.ts";
import { answer, fit, toolOf, toolsFor, type Tool } from "../talk/tools.ts";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = `Patchbay makes agents. An agent is one file, agents/<name>/agent.yaml, and every call in it is held against the vendor's own description, so nothing is guessed.
Work in this order: guide_plan or new for a first layout; find and show before you use any call; agent_read, then agent_change with the revision you read and a reason; check until nothing stops; test until all pass; path to see every way out.
Ask the person what only they know. Never ask for a password, key or token: signing in is done by the person on the page or with "patchbay connect <platform>".`;

type Id = string | number;
interface Message { jsonrpc?: string; id?: Id | null; method?: string; params?: any; result?: unknown; error?: unknown }
/** Commands a coding agent is offered: all but those only a person may run. */
export const offered = (commands: readonly Command[], chat: boolean): Tool[] => (chat ? toolsFor(commands) : commands.filter((c) => !c.person).map(toolOf));

export async function serve(shop: Shop, o: { in: Readable; out: Writable; chat?: boolean; signal?: AbortSignal } = { in: process.stdin, out: process.stdout, chat: !!process.env.PATCHBAY_CHAT }): Promise<void> {
  const chat = o.chat === true, tools = offered(shop.commands, chat), going = new Map<Id, AbortController>();
  opened(shop.root);
  const send = (m: Message) => { o.out.write(`${JSON.stringify({ jsonrpc: "2.0", ...m })}\n`); };
  const fail = (id: Id | null, code: number, message: string) => send({ id, error: { code, message } });

  const call = async (id: Id, params: any) => {
    const t = tools.find((x) => x.name === params?.name);
    if (!t) return fail(id, -32602, `there is no tool "${String(params?.name)}"`);
    const { given, wrong } = fit(t.command, params.arguments ?? {}), said = (text: string, isError: boolean, data?: unknown) => send({ id, result: { content: [{ type: "text", text }], ...(isError ? { isError: true } : {}), ...(data === undefined ? {} : { _meta: { "patchbay/data": data } }) } });
    if (wrong.length) return said(`Not run: ${wrong.join("; ")}.`, true);
    const stop = new AbortController(), token = params._meta?.progressToken; let n = 0;
    going.set(id, stop);
    try {
      const here = await hereFor(shop, { caller: chat ? "chat" : "coding agent", signal: o.signal ? AbortSignal.any([stop.signal, o.signal]) : stop.signal, note: (line) => { if (token !== undefined && !stop.signal.aborted) send({ method: "notifications/progress", params: { progressToken: token, progress: ++n, message: line } }); } });
      const r = await runCommand(t.command, given, here);
      // A call that was taken back gets no answer.
      if (!stop.signal.aborted) said(answer(t.command.name, r, given), r.ok === false);
    } catch (e) {
      if (!stop.signal.aborted) said(`${(e as Error).message}${e instanceof Mistake && e.next.length ? `\nNext: ${e.next.join("; ")}` : ""}`, true);
    } finally { going.delete(id); }
  };

  const take = (m: Message) => {
    if (typeof m !== "object" || m === null || typeof m.method !== "string") { if (m?.id !== undefined && !("result" in m) && !("error" in m)) fail(m.id ?? null, -32600, "not a request"); return; }
    if (m.id === undefined || m.id === null) { if (m.method === "notifications/cancelled") going.get(m.params?.requestId)?.abort(new Error("stopped")); return; }
    const id = m.id;
    switch (m.method) {
      case "initialize": return send({ id, result: { protocolVersion: VERSIONS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : VERSIONS[0], capabilities: { tools: {}, prompts: {} }, serverInfo: { name: "patchbay", version: "0.1.0" }, instructions: INSTRUCTIONS } });
      case "ping": return send({ id, result: {} });
      case "tools/list": return send({ id, result: { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema, annotations: { readOnlyHint: t.command.does === "read", openWorldHint: t.command.does === "outside" } })) } });
      case "tools/call": void call(id, m.params); return;
      case "prompts/list": return send({ id, result: { prompts: chat ? [] : prompts.map((p) => ({ name: p.name, description: p.about })) } });
      case "prompts/get": { const p = chat ? undefined : prompts.find((x) => x.name === m.params?.name); return p ? send({ id, result: { description: p.about, messages: [{ role: "user", content: { type: "text", text: p.text() } }] } }) : fail(id, -32602, `there is no prompt "${String(m.params?.name)}"`); }
      default: return fail(id, -32601, `"${m.method}" is not something this server does`);
    }
  };
  const lines = createInterface({ input: o.in, crlfDelay: Infinity });
  o.signal?.addEventListener("abort", () => lines.close(), { once: true });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let m: Message | Message[];
    try { m = JSON.parse(line) as Message; } catch { fail(null, -32700, "not JSON"); continue; }
    for (const x of Array.isArray(m) ? m : [m]) take(x);
  }
  for (const c of going.values()) c.abort(new Error("closed"));
}
