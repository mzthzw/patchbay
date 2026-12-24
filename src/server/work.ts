// The person's own coding agent, at work on one agent with no window. It is given Patchbay's commands and may write in that
// agent's folder. It has no shell and no web, and none of its own person's servers, settings or hooks. Nothing here asks it to
// skip a permission: what is not on its list is refused. docs/talk.md says what each vendor allows a program to start.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Mistake, type Told } from "../cli/types.ts";
import { surroundings } from "../talk/carriers/started.ts";
import { idNow } from "./tries.ts";

export type Worker = "claude" | "codex";
type Line = Extract<Told, { type: "line" }>["kind"];
export interface WorkOptions {
  root: string; tell(e: Told): void;
  /** From the keychain. It goes into the child's surroundings and nowhere else. */
  key(who: Worker): Promise<string | undefined>;
  /** Called as it begins; what it gives is called at the end. */
  watch(agent: string): () => void;
  /** Everything that must not be in a line. */
  secrets(): Promise<string[]>;
  /** For tests. */
  command?: { file: string; args: string[] };
  installed?: (w: Worker) => boolean;
}
interface Going { run: string; child?: ChildProcess; stopped?: true }
const NAMES: Record<Worker, string> = { claude: "Claude Code", codex: "Codex" };
/** The first who speaks to it, before what the person wrote. */
export const brief = (agent: string, say: string) => `You are changing one agent that is made with Patchbay. It is agents/${agent}/agent.yaml. AGENTS.md says how agents are made here.

Read it with the patchbay tools (show, check, find), change it with them or by editing files under agents/${agent}/, and nothing else. Look every call up with find and show before you use it, and never write one from memory. Run check after each change and test at the end. Give a reason with \`because\` where a tool takes one. If only the person can say something, put it in your last message as a question. Finish with one or two plain sentences on what the agent does now that it did not before.

What they asked for:
${say}`;

export function argsFor(who: Worker, root: string, agent: string): string[] {
  const server = { command: process.execPath, args: [join(root, "patchbay"), "mcp"] }, dir = `agents/${agent}`;
  if (who === "claude") return [
    "--bare", "-p", "--restricted", "--tools", "Read,Edit,Write,Glob,Grep", "--disable-slash-commands", "--setting-sources", "", "--permission-mode", "dontAsk", "--permission-prompts", "none",
    "--strict-mcp-config", "--mcp-config", JSON.stringify({ mcpServers: { patchbay: { ...server, env: { PATCHBAY_WORK: agent } } } }),
    "--allowedTools", ["mcp__patchbay", `Edit(/${dir}/**)`, "Read(/agents/**)", "Read(/AGENTS.md)", "Read(/skills/**)", "Read(/rules/**)"].join(","),
    "--output-format", "stream-json", "--verbose",
  ];
  const set: Record<string, unknown> = { approval_policy: "never", web_search: "disabled", "features.shell_tool": false, "mcp_servers.patchbay.command": server.command, "mcp_servers.patchbay.args": server.args, "mcp_servers.patchbay.env.PATCHBAY_WORK": agent };
  return ["exec", "--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check", "-s", "workspace-write", "-C", join(root, dir), ...Object.entries(set).flatMap(([k, v]) => ["-c", `${k}=${typeof v === "boolean" ? v : JSON.stringify(v)}`]), "-"];
}

/** A folder may have two names, and the program says the real one. */
const real = (p: string) => { try { return realpathSync(p); } catch { return p; } };
const short = (s: unknown, n = 400) => { const t = (typeof s === "string" ? s : JSON.stringify(s) ?? "").trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
/** A tool of ours, as it would be typed. */
const typed = (name: string, input: Record<string, unknown> = {}) => `patchbay ${name.replace(/^mcp__patchbay__/, "").replace(/_/g, " ")}${Object.entries(input).filter(([k]) => k !== "because").map(([k, v]) => ` --${k} ${short(v, 90)}`).join("")}`;
/** What either program prints, line by line, as the page shows it. */
export function lines(who: Worker, root: string, put: (kind: Line, text: string) => void) {
  const got: { text: string; ended?: true; wrong?: string } = { text: "" }, roots = [real(root), root], here = (p: unknown) => { const s = String(p ?? ""), at = roots.find((x) => s.startsWith(`${x}/`)); return at ? s.slice(at.length + 1) : s; };
  const used = (name: string, input: any) => { if (/^(Edit|Write|MultiEdit)$/.test(name)) put("file", here(input?.file_path)); else if (name.startsWith("mcp__patchbay__")) put("command", typed(name, input)); else if (name === "Read") put("command", `read ${here(input?.file_path)}`); else put("command", `${name.toLowerCase()} ${short(input?.pattern ?? "", 80)}`.trim()); };
  const words = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((x) => (x?.type === "text" ? x.text : "")).join("") : "");
  return {
    got,
    line(raw: string): void {
      let e: any; try { e = JSON.parse(raw); } catch { return; } if (typeof e !== "object" || e === null) return;
      if (who === "claude") {
        const blocks: any[] = Array.isArray(e.message?.content) ? e.message.content : [];
        if (e.type === "assistant") for (const b of blocks) { if (b.type === "text" && b.text?.trim()) { got.text = b.text.trim(); put("say", got.text); } else if (b.type === "tool_use") used(String(b.name), b.input); }
        else if (e.type === "user") { for (const b of blocks) if (b.type === "tool_result") { const t = words(b.content); if (t.trim()) put(b.is_error ? "error" : "output", short(t, 1500)); } }
        else if (e.type === "result") { got.ended = true; if (e.is_error || e.subtype !== "success") got.wrong = short(e.result ?? e.errors?.[0] ?? "it ended with an error", 300); }
        return;
      }
      const i = e.item;
      if (e.type === "item.started" && i?.type === "mcp_tool_call") put("command", typed(String(i.tool), i.arguments));
      else if (e.type === "item.completed" && i?.type === "agent_message") { got.text = String(i.text ?? "").trim(); if (got.text) put("say", got.text); }
      else if (e.type === "item.completed" && i?.type === "mcp_tool_call") { const t = words(i.result?.content) || i.error?.message; if (t) put(i.status === "failed" ? "error" : "output", short(t, 1500)); }
      else if (e.type === "item.completed" && i?.type === "file_change") for (const c of i.changes ?? []) put("file", here(c.path));
      else if (e.type === "turn.completed") got.ended = true;
      else if (e.type === "turn.failed" || e.type === "error") got.wrong = short(e.error?.message ?? e.message ?? "it ended with an error", 300);
    },
  };
}

export class Work {
  #o: WorkOptions; #going = new Map<string, Going>();
  constructor(o: WorkOptions) { this.#o = o; }
  going(agent: string): string | undefined { return this.#going.get(agent)?.run; }
  #has(w: Worker): boolean { if (this.#o.installed) return this.#o.installed(w); try { execFileSync(w, ["--version"], { stdio: "ignore", timeout: 15_000 }); return true; } catch { return false; } }
  /** Which of the two can, and with what key. */
  async #who(want?: string): Promise<{ who: Worker; key?: string }> {
    if (want && want !== "claude" && want !== "codex") throw new Mistake(`"${want}" cannot be started from here. claude and codex can.`);
    const here = (want ? [want as Worker] : (["claude", "codex"] as const)).filter((w) => this.#has(w));
    if (!here.length) throw new Mistake(want ? `${NAMES[want as Worker]} is not on this machine` : "There is no coding agent on this machine. The guide goes on without one.", want ? [] : ["patchbay guide"]);
    for (const who of here) { const key = await this.#o.key(who).catch(() => undefined); if (key) return { who, key }; }
    // Codex may use its own sign-in. Claude Code, started by a program, may not.
    if (here.includes("codex")) return { who: "codex" };
    throw new Mistake("Claude Code needs a key to be started from here. To use your own plan, open it in this folder and ask it there.", ["patchbay connect anthropic", "claude"]);
  }
  async start(agent: string, say: string, worker?: string): Promise<string> {
    if (this.#going.has(agent)) throw new Mistake("It is at work on this agent already. Wait, or stop it.");
    if (say.length > 20_000) throw new Mistake("That is too long. Put it in a file and bring that.");
    const me: Going = { run: idNow() }; this.#going.set(agent, me);
    let by: { who: Worker; key?: string }, secrets: string[]; try { by = await this.#who(worker); secrets = (await this.#o.secrets()).filter((x) => x.length > 5); } catch (e) { this.#going.delete(agent); throw e; }
    if (me.stopped) return me.run;
    const { root, tell } = this.#o, clean = (s: string) => secrets.reduce((t, x) => t.replaceAll(x, "[secret]"), s), done = this.#o.watch(agent);
    const put = (kind: Line, text: string) => { if (!me.stopped) tell({ type: "line", agent, run: me.run, kind, text: clean(text) }); }, r = lines(by.who, root, put), c = this.#o.command ?? { file: by.who, args: argsFor(by.who, root, agent) };
    tell({ type: "work", agent, run: me.run, state: "started", says: clean(say) });
    const p = (me.child = spawn(c.file, c.args, { cwd: root, env: surroundings({ PATCHBAY_WORK: agent, ...(by.key ? { [by.who === "claude" ? "ANTHROPIC_API_KEY" : "CODEX_API_KEY"]: by.key } : {}) }), stdio: ["pipe", "pipe", "pipe"], detached: process.platform !== "win32", windowsHide: true }));
    let err = "", over = false;
    const finish = (state: "done" | "failed" | "stopped", says?: string) => { if (over) return; over = true; this.#going.delete(agent); done(); tell({ type: "work", agent, run: me.run, state, ...(says ? { says: clean(says) } : {}) }); };
    const out = createInterface({ input: p.stdout! }), read = new Promise<void>((y) => out.on("close", y));
    out.on("line", (l) => r.line(l)); p.stderr!.on("data", (d) => { err = (err + d).slice(-600); }); p.stdin!.on("error", () => {}); p.stdin!.end(brief(agent, say));
    p.on("error", () => finish("failed", `${NAMES[by.who]} could not be started`));
    p.on("close", (code) => void read.then(() => { if (me.stopped) return finish("stopped"); if (r.got.wrong || code !== 0) return finish("failed", `${NAMES[by.who]} says: ${r.got.wrong ?? (short(err.replace(/\x1b\[[0-9;]*m/g, "").trim().split("\n").at(-1), 200) || `it ended with ${code}`)}`); finish("done", short(r.got.text, 600)); }));
    return me.run;
  }
  stop(agent: string): void {
    const g = this.#going.get(agent); if (!g) return; g.stopped = true; const p = g.child; if (!p) { this.#going.delete(agent); return; }
    // The whole of it ends, with the servers it began.
    const end = (s: NodeJS.Signals) => { try { if (process.platform !== "win32" && p.pid) process.kill(-p.pid, s); else p.kill(s); } catch { /* It has ended. */ } };
    end("SIGTERM"); setTimeout(() => { if (p.exitCode === null && p.signalCode === null) end("SIGKILL"); }, 2000).unref();
  }
  close(): void { for (const a of [...this.#going.keys()]) this.stop(a); }
}
