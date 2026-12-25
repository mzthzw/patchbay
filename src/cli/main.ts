// `patchbay`: what was typed goes to one command, and what comes of it is said on the terminal.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { commandsOf } from "./listed.ts";
import { helpOf, typed, usage } from "./parse.ts";
import { hereAt, runCommand } from "./run.ts";
import { Mistake, type Caller, type Command } from "./types.ts";

export const ROOT = join(import.meta.dirname, "../..");

/** The commands, in the order somebody meets them. */
const ORDER = ["find", "show", "platforms", "pull", "new", "guide", "agent", "check", "try", "test", "path", "write"];
export function listOf(commands: Command[], under = ""): string {
  const rank = (c: Command) => { const i = ORDER.indexOf(c.name.split(" ")[0]!); return i < 0 ? ORDER.length : i; };
  const some = commands.filter((c) => !under || c.name.startsWith(`${under} `) || c.name === under).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)), wide = Math.max(...some.map((c) => c.name.length)) + 2;
  return `${under ? "" : "patchbay makes agents: one file each, agents/<name>/agent.yaml, held against the vendors' own descriptions.\n\n"}${some.map((c) => `  ${c.name.padEnd(wide)}${c.about}`).join("\n")}${under ? "" : "\n\n  patchbay                opens the application\n  patchbay serve          starts it with no window, and says the address to open\n  patchbay mcp            the same commands over MCP, for a coding agent\n  patchbay help <command> says what it takes. Every command takes --json."}`;
}

/** It stays until it is stopped, so it is not among the commands an agent is offered over MCP. */
const SERVE: Command = {
  name: "serve", about: "Start the application with no window, and say the address to open. That address holds its key, which is new at every start", does: "files",
  args: [{ name: "port", about: "Which port; 8800 if left out, 0 for any that is free", type: "number" }], run: async () => ({ text: "", data: null }),
};

/** Who is typing: `work` and the chat say so for what they start; anybody else is a person. */
const callerNow = (): Caller => (process.env.PATCHBAY_CHAT ? "chat" : process.env.PATCHBAY_WORK || process.env.CLAUDECODE || process.env.CODEX_SANDBOX ? "coding agent" : "person");

export async function main(argv: string[]): Promise<number> {
  const out = (s: string) => new Promise<void>((done) => process.stdout.write(s.endsWith("\n") ? s : `${s}\n`, () => done())), err = (s: string) => process.stderr.write(`${s}\n`), asJson = argv.includes("--json");
  const stop = new AbortController(); let twice = false;
  process.on("SIGINT", () => { if (twice) process.exit(130); twice = true; stop.abort(new Error("stopped")); });
  try {
    if (argv.length === 1 && ["--version", "-v", "version"].includes(argv[0]!)) { await out(JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version); return 0; }
    if (argv[0] === "help" && argv.length === 2 && argv[1] === "serve") { await out(helpOf(SERVE)); return 0; }
    if (argv[0] === "help" && argv.length === 2 && argv[1] === "mcp") { await out("patchbay mcp\nThe same commands over MCP, for a coding agent, which starts it by itself: claude mcp add patchbay -- ./patchbay mcp"); return 0; }
    const shopNow = async () => (await import("./engine.ts")).shopAt(ROOT);
    if (!argv.length) { const { open } = await import("../server/start.ts"); return await open(await shopNow(), stop.signal); }
    if (argv[0] === "serve") {
      const t = typed(argv, [SERVE]); if (!("command" in t)) return 0; if (t.help) { await out(helpOf(SERVE)); return 0; }
      const { serveOnly } = await import("../server/start.ts"); return await serveOnly(await shopNow(), stop.signal, { ...(t.given.port !== undefined ? { port: Number(t.given.port) } : {}), json: t.json });
    }
    // For a coding agent, which starts it by itself: `claude mcp add patchbay -- ./patchbay mcp`.
    if (argv[0] === "mcp" && argv.length === 1) { const { serve } = await import("../mcp/server.ts"); await serve(await shopNow()); return 0; }
    const commands = await commandsOf(), t = typed(argv, commands);
    if ("list" in t) { if (asJson) await out(JSON.stringify(commands.map((c) => ({ name: c.name, about: c.about, usage: usage(c), does: c.does })), null, 1)); else await out(listOf(commands, t.list)); return 0; }
    if (t.help) { await out(helpOf(t.command)); return 0; }
    const here = await hereAt(ROOT, t.command, { caller: callerNow(), signal: stop.signal, note: (l) => { if (!t.json) err(l); } });
    const r = await runCommand(t.command, t.given, here);
    await out(t.json ? JSON.stringify({ ok: r.ok !== false, text: r.text, data: r.data, ...(r.next?.length ? { next: r.next } : {}) }, null, 1) : `${r.text}${r.next?.length ? `\n\nnext: ${r.next.join("\n      ")}` : ""}`);
    return r.ok === false ? 1 : 0;
  } catch (e) {
    // A package that a newer copy needs and that is not here. A file of our own that is missing is told as it is.
    const lacks = (e as NodeJS.ErrnoException)?.code === "ERR_MODULE_NOT_FOUND" && /^Cannot find package /.test((e as Error).message);
    const mine = e instanceof Mistake, says = stop.signal.aborted && !mine ? "stopped" : lacks ? "Some of its parts are not here yet" : (e as Error).message ?? String(e), next = mine ? e.next : lacks ? ["npm install"] : [];
    if (asJson) await out(JSON.stringify({ ok: false, error: says, ...(next.length ? { next } : {}) }, null, 1));
    else { err(says); if (next.length) err(`\nnext: ${next.join("\n      ")}`); if (!mine && !stop.signal.aborted && process.env.PATCHBAY_TRACE) err((e as Error).stack ?? ""); }
    return 2;
  }
}
