// The session a person already has open. Nothing is pushed into it: a message lies on the list until the session takes it.
// One that can hold a tool open (chat_wait) takes it by itself. For Codex, whose tools give up after a minute, the message is put
// in the session's own queue with the vendor's own command. What the session does and says comes back over the same list.
import { spawn } from "node:child_process";
import type { Log } from "../log.ts";
import type { Sessions } from "../sessions.ts";
import type { Carrier, Ended, Message, Session } from "../types.ts";
import { given } from "../words.ts";

export interface JoinedOptions { log: Log; sessions: Sessions; root: string; /** Puts text in a session's queue. */ queue?: (thread: string, text: string) => Promise<void>; /** How often to look whether the session is still there. */ every?: number }
/** `codex queue`, as described at developers.openai.com/codex/cli/reference, read 2026-12-24. */
export function queueCodex(root: string, command = "codex") {
  return (thread: string, text: string): Promise<void> => new Promise((yes, no) => {
    if (!/^[\w-]{8,80}$/.test(thread)) { no(new Error("that is not a session's id")); return; }
    const p = spawn(command, ["queue", "--thread", thread, `--message=${text}`], { cwd: root, stdio: ["ignore", "ignore", "pipe"] });
    let err = ""; p.stderr.on("data", (d) => { err = (err + d).slice(-400); });
    p.on("error", no); p.on("exit", (c) => { if (c === 0) yes(); else no(new Error(err.trim() || `codex queue ended with ${c}`)); });
  });
}
export function joined(o: JoinedOptions): Carrier {
  const first = (): Session | undefined => o.sessions.all()[0];
  return {
    kind: "joined",
    async open() { const s = first(); return s ? { kind: "joined", name: `${s.name} in the terminal`, ready: true } : { kind: "joined", name: "A session in the terminal", ready: false, says: "None has joined" }; },
    send(m: Message, _hear, signal): Promise<Ended> {
      return new Promise((done) => {
        const s = first();
        let timer: NodeJS.Timeout | undefined;
        // It was answered by the other process, which wrote the end of it on the list too.
        const off = o.log.on((e) => { if (e.type === "ended" && e.set === m.id) finish({ how: e.how, ...(e.says ? { says: e.says } : {}) }); });
        const finish = (e: Ended) => { off(); clearInterval(timer); signal.removeEventListener("abort", stop); done(e); };
        const stop = () => finish({ how: "stopped" });
        if (signal.aborted) { stop(); return; }
        signal.addEventListener("abort", stop);
        const already = o.log.all().findLast((e) => e.type === "ended" && e.set === m.id);
        if (already?.type === "ended") { finish({ how: already.how }); return; }
        if (s?.how === "queue" && s.thread && o.sessions.take(m.id, s.id)) (o.queue ?? queueCodex(o.root))(s.thread, `${given(m)}\n\n(From the Patchbay page. Answer with chat_say, set ${m.id}.)`).catch((e: Error) => finish({ how: "failed", says: `The message could not be put in the session's queue: ${e.message}` }));
        // Taken by a session that has gone since: say so, instead of waiting for good. Another that is there does not have the message.
        timer = setInterval(() => { o.log.look(); if (o.sessions.isTaken(m.id) && !o.sessions.holds(m.id)) finish({ how: "failed", says: "The session in the terminal closed before it answered. What it changed is above." }); }, o.every ?? 3000); timer.unref();
      });
    },
    close: async () => {},
  };
}
