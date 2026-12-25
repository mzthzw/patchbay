// Sessions a person has open in a terminal and has brought into the chat. Each keeps a small file that says it is there and
// whether it is free; one that has not said so for a while, or whose process has gone, is no longer there.
import { existsSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { folderFor } from "./log.ts";
import type { Session } from "./types.ts";

const NAME = /^[\w-]{1,80}$/, GONE = 20_000;
export const BEAT = 5_000;
interface Kept extends Session { pid: number; seen: number }
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };

export function sessionsAt(root: string, options: { now?: () => number; alive?: (pid: number) => boolean } = {}) {
  const dir = join(folderFor(root), "here"), taken = join(folderFor(root), "taken"), now = options.now ?? Date.now, lives = options.alive ?? alive;
  mkdirSync(dir, { recursive: true, mode: 0o700 }); mkdirSync(taken, { recursive: true, mode: 0o700 });
  const place = (id: string) => { if (!NAME.test(id)) throw new Error("that is not a session's id"); return join(dir, `${id}.json`); };
  return {
    /** Says a session is there. Called again and again while it is. */
    beat(s: Session, pid = process.pid): void { const at = place(s.id), half = `${at}.${process.pid}.part`; writeFileSync(half, JSON.stringify({ ...s, pid, seen: now() } satisfies Kept), { mode: 0o600 }); renameSync(half, at); },
    gone(id: string): void { try { unlinkSync(place(id)); } catch { /* It was gone already. */ } },
    /** Those there now, the one that came last first. */
    all(): Session[] {
      const out: Session[] = [];
      for (const f of existsSync(dir) ? readdirSync(dir) : []) if (f.endsWith(".json")) {
        try {
          const k = JSON.parse(readFileSync(join(dir, f), "utf8")) as Kept;
          // A queue belongs to the vendor's own session. Nothing of ours runs in it to say it is still there.
          if (k.how === "wait" ? now() - k.seen < GONE && lives(k.pid) : lives(k.pid)) { const { pid, seen, ...s } = k; out.push(s); } else if (!lives(k.pid)) unlinkSync(join(dir, f));
        } catch { /* Half gone. The next look settles it. */ }
      }
      return out.sort((a, b) => b.since - a.since || a.id.localeCompare(b.id));
    },
    /** Takes a message, once: of two sessions that ask for the same one, only the first is told yes. `by`: the session it goes to. */
    take(message: string, by = ""): boolean { if (!NAME.test(message)) return false; try { writeFileSync(join(taken, message), by, { flag: "wx", mode: 0o600 }); return true; } catch { return false; } },
    /** Whether whoever took a message may still answer it. One that is only late to say it is there, as after the machine slept, still holds it. */
    holds(message: string): boolean { try { const by = readFileSync(join(taken, message), "utf8"); return by ? lives((JSON.parse(readFileSync(place(by), "utf8")) as Kept).pid) : this.all().length > 0; } catch { return false; } },
    /** A conversation of the vendor's is open in a terminal, joined or not, so nobody else may write to it. */
    opened(thread: string, pid = process.pid): void { if (NAME.test(thread)) { mkdirSync(join(dir, "..", "open"), { recursive: true, mode: 0o700 }); writeFileSync(join(dir, "..", "open", thread), String(pid), { mode: 0o600 }); } },
    isOpen(thread: string): boolean { try { return NAME.test(thread) && lives(Number(readFileSync(join(dir, "..", "open", thread), "utf8"))); } catch { return false; } },
    isTaken: (message: string): boolean => NAME.test(message) && existsSync(join(taken, message)),
  };
}
export type Sessions = ReturnType<typeof sessionsAt>;
