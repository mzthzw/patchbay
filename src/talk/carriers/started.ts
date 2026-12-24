// A coding agent that Patchbay starts, with no window and nothing but Patchbay's tools: no shell, no web, no files, and none of
// the person's own servers, settings or hooks. One process for each message, on one conversation, so that stopping is ending a
// process. What each vendor allows a program to start, and on whose account, is in docs/talk.md with the page and the date.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { folderFor } from "../log.ts";
import { without } from "../secrets.ts";
import { MAY } from "../tools.ts";
import type { Carrier, Cost, Ended, Heard, Message } from "../types.ts";
import { given, HOW } from "../words.ts";

export type Vendor = "claude" | "codex";
export interface StartedOptions {
  root: string; vendor: Vendor;
  /** Our MCP server, as a command. The message's id is added to its surroundings, which holds it to the chat's own tools. */
  server: { command: string; args: string[] };
  /** The names of the tools it is given (tools.ts, toolsFor). */
  tools(): string[];
  /** From the keychain. It goes into the child's surroundings and nowhere else. */
  key(): Promise<string | undefined>;
  /** The vendor's own sign-in on this machine may be used. Never asked for Claude Code: its terms want a key here. */
  signedIn?: () => Promise<boolean>;
  installed?: () => Promise<boolean>;
  /** Dollars left today. */
  left(): number;
  model?: string;
  /** The conversation is open in a terminal. */
  isOpen(thread: string): boolean;
  /** For tests. */
  command?: string;
}
interface Thread { id: string; begun: boolean; /** What it had cost, since a conversation taken up again reports the whole. */ usd: number }

/** Only what a program needs to run. Nothing else of the person's surroundings reaches it. */
export function surroundings(more: Record<string, string>, from: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ["PATH", "HOME", "USER", "LOGNAME", "SHELL", "LANG", "LC_ALL", "TMPDIR", "TERM", "SystemRoot", "APPDATA", "LOCALAPPDATA", "USERPROFILE"]) if (from[k] !== undefined) out[k] = from[k];
  return { ...out, ...more };
}
const toml = (v: string | string[]) => JSON.stringify(v);
export function argsFor(o: Pick<StartedOptions, "vendor" | "server" | "root" | "model">, t: Thread, message: string, tools: string[], left: number): string[] {
  const env = { PATCHBAY_CHAT: message };
  if (o.vendor === "claude") return [
    "--bare", "-p", "--restricted", "--tools", "", "--disable-slash-commands", "--setting-sources", "", "--permission-prompts", "none",
    "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: { patchbay: { command: o.server.command, args: o.server.args, env } } }),
    "--allowedTools", tools.map((n) => `mcp__patchbay__${n}`).join(","),
    "--system-prompt", HOW, "--model", o.model ?? "claude-opus-5-6", "--max-budget-usd", Math.max(0.01, left).toFixed(2),
    "--output-format", "stream-json", "--include-partial-messages", "--verbose", t.begun ? "--resume" : "--session-id", t.id,
  ];
  const set = { approval_policy: "never", web_search: "disabled", "features.shell_tool": false, project_doc_max_bytes: 0, developer_instructions: HOW, "mcp_servers.patchbay.command": o.server.command, "mcp_servers.patchbay.args": o.server.args, "mcp_servers.patchbay.env.PATCHBAY_CHAT": message, "mcp_servers.patchbay.enabled_tools": tools, "mcp_servers.patchbay.default_tools_approval_mode": "approve", sandbox_mode: "read-only" };
  return ["exec", ...(t.begun ? ["resume"] : []), "--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", ...Object.entries(set).flatMap(([k, v]) => ["-c", `${k}=${typeof v === "string" || Array.isArray(v) ? toml(v) : v}`]), ...(o.model ? ["-m", o.model] : []), ...(t.begun ? [t.id] : []), "-"];
}

/** Reads what the vendor's program prints, one line at a time, as the page tells it. */
export function reader(vendor: Vendor, hear: (h: Heard) => void) {
  const got: { thread?: string; text: string; usd?: number; in: number; out: number; cached: number; model?: string; wrong?: string; limit?: true; ended?: true } = { text: "", in: 0, out: 0, cached: 0 };
  const tool = (name: string, input: unknown) => { const may = MAY[name.replace(/^mcp__patchbay__/, "").replace(/_/g, " ")]; if (may) hear({ type: "looked", says: may.says((input ?? {}) as Record<string, unknown>) }); };
  return {
    got,
    line(line: string): void {
      let e: any; try { e = JSON.parse(line); } catch { return; }
      if (typeof e !== "object" || e === null) return;
      if (vendor === "claude") {
        if (e.type === "system" && e.subtype === "init") { got.thread = e.session_id; got.model = e.model; }
        else if (e.type === "stream_event" && e.event?.type === "content_block_delta" && e.event.delta?.type === "text_delta") hear({ type: "text", text: String(e.event.delta.text) });
        else if (e.type === "assistant") {
          const blocks: any[] = Array.isArray(e.message?.content) ? e.message.content : [], text = blocks.filter((b) => b.type === "text").map((b) => b.text).join("").trim(), uses = blocks.filter((b) => b.type === "tool_use");
          if (text) { if (uses.length) hear({ type: "doing", says: text.split("\n")[0]!.slice(0, 120) }); got.text = text; }
          for (const u of uses) tool(String(u.name), u.input);
        } else if (e.type === "result") {
          got.ended = true; got.usd = e.total_cost_usd; got.in = e.usage?.input_tokens ?? 0; got.out = e.usage?.output_tokens ?? 0; got.cached = e.usage?.cache_read_input_tokens ?? 0;
          if (e.subtype === "error_max_budget_usd") got.limit = true; else if (e.is_error || e.subtype !== "success") got.wrong = String(e.result ?? e.errors?.[0] ?? "it ended with an error"); else if (typeof e.result === "string" && e.result.trim()) got.text = e.result.trim();
        }
        return;
      }
      if (e.type === "thread.started") got.thread = e.thread_id;
      else if (e.type === "item.started" && e.item?.type === "mcp_tool_call") tool(String(e.item.tool), e.item.arguments);
      else if (e.type === "item.completed" && e.item?.type === "agent_message") { got.text = String(e.item.text ?? "").trim(); }
      else if (e.type === "turn.completed") { got.ended = true; got.cached = e.usage?.cached_input_tokens ?? 0; got.in = (e.usage?.input_tokens ?? 0) - got.cached; got.out = e.usage?.output_tokens ?? 0; }
      else if (e.type === "turn.failed" || e.type === "error") got.wrong = String(e.error?.message ?? e.message ?? "it ended with an error");
    },
  };
}

export function started(o: StartedOptions): Carrier & { /** What opens the same conversation in a terminal. */ resume(): string | undefined; thread(): string | undefined } {
  const file = join(folderFor(o.root), `started-${o.vendor}.json`), name = o.vendor === "claude" ? "Claude Code" : "Codex";
  let t: Thread;
  try { t = JSON.parse(readFileSync(file, "utf8")) as Thread; if (!/^[\w-]{8,80}$/.test(t.id)) throw 0; } catch { t = { id: randomUUID(), begun: false, usd: 0 }; }
  const keep = () => writeFileSync(file, JSON.stringify(t), { mode: 0o600 });
  const how = async (): Promise<{ key?: string } | undefined> => { const key = await o.key().catch(() => undefined); return key ? { key } : o.vendor === "codex" && (await o.signedIn?.()) ? {} : undefined; };
  return {
    kind: "started",
    thread: () => (t.begun ? t.id : undefined),
    resume: () => (!t.begun ? undefined : o.vendor === "claude" ? `claude --resume ${t.id}` : `codex resume ${t.id}`),
    async open() {
      if (o.installed && !(await o.installed())) return { kind: "started", name: `${name}, started here`, ready: false, says: `${name} is not on this machine` };
      return (await how()) ? { kind: "started", name: `${name}, started here`, ready: true } : { kind: "started", name: `${name}, started here`, ready: false, says: o.vendor === "claude" ? "It needs a key here. To use your own plan, join from the terminal" : "It needs a key or a sign-in", fix: "/settings/models" };
    },
    async send(m: Message, hear, signal): Promise<Ended> {
      const by = await how();
      if (!by) return { how: "failed", says: `${name} has no key on this machine.`, fix: "/settings/models" };
      if (t.begun && o.isOpen(t.id)) return { how: "failed", says: "This conversation is open in a terminal, and two cannot write to it at once. Type /patchbay:chat there, or close it." };
      if (signal.aborted) return { how: "stopped" };
      const fresh = !t.begun, before = t.usd;
      return new Promise((done) => {
        const r = reader(o.vendor, (h) => { if (!signal.aborted) hear(h); });
        const p = spawn(o.command ?? o.vendor, argsFor(o, t, m.id, o.tools(), o.left()), { cwd: o.root, env: surroundings(by.key ? { [o.vendor === "claude" ? "ANTHROPIC_API_KEY" : "CODEX_API_KEY"]: by.key } : {}), stdio: ["pipe", "pipe", "pipe"], detached: process.platform !== "win32" });
        // The whole of it ends, with the server it began.
        const end = (s: NodeJS.Signals) => { try { if (process.platform !== "win32" && p.pid) process.kill(-p.pid, s); else p.kill(s); } catch { /* It has ended. */ } };
        let hard: NodeJS.Timeout | undefined, err = "", over = false;
        const stop = () => { end("SIGTERM"); hard = setTimeout(() => end("SIGKILL"), 2000); hard.unref(); };
        signal.addEventListener("abort", stop);
        const finish = (e: Ended) => { if (over) return; over = true; clearTimeout(hard); signal.removeEventListener("abort", stop); done(e); };
        const lines = createInterface({ input: p.stdout }), read = new Promise<void>((y) => lines.on("close", y));
        lines.on("line", (l) => { r.line(l); if (r.got.thread && !t.begun) { t = { ...t, id: r.got.thread, begun: true }; keep(); } });
        p.stderr.on("data", (d) => { err = (err + d).slice(-600); });
        p.stdin.on("error", () => {});
        p.stdin.end(given(m, { fresh }));
        p.on("error", (e: NodeJS.ErrnoException) => finish({ how: "failed", says: e.code === "ENOENT" ? `${name} is not on this machine.` : `${name} could not be started.` }));
        p.on("close", (code) => { void read.then(() => {
          const g = r.got, usd = g.usd === undefined ? undefined : Math.max(0, g.usd - before);
          if (g.usd !== undefined) { t = { ...t, usd: Math.max(t.usd, g.usd) }; keep(); }
          const cost: Cost | undefined = g.ended ? { ...(usd !== undefined ? { usd } : {}), in: g.in, out: g.out, cached: g.cached, ...(g.model ? { model: g.model } : {}) } : undefined, all = (e: Ended): Ended => ({ ...e, ...(cost ? { cost } : {}) });
          if (signal.aborted) return finish(all({ how: "stopped" }));
          if (g.limit) return finish(all({ how: "limit" }));
          if (g.wrong || code !== 0) return finish(all({ how: "failed", says: `${name} says: ${tidy(g.wrong ?? err) || `it ended with ${code}`}` }));
          if (g.text) hear({ type: "said", text: g.text, ...(/\?\s*$/.test(g.text) ? { asks: true } : {}) });
          finish(all({ how: "done" }));
        }); });
      });
    },
    close: async () => { if (existsSync(file)) keep(); },
  };
}
/** An error as a person may see it: one line, and nothing in it that looks like a key. */
const tidy = (s: string) => without(s.replace(/\x1b\[[0-9;]*m/g, "").trim().split("\n").at(-1) ?? "").slice(0, 200);
