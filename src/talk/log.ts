// The list itself: one line for each thing that happened, only ever added to. The server and a session in the terminal are
// two processes that write to the same file, so a line goes in with one write, and its number is its place in the file.
import { appendFileSync, closeSync, existsSync, fstatSync, mkdirSync, openSync, readSync, watch, writeFileSync, type FSWatcher } from "node:fs";
import { join } from "node:path";
import type { Entry, Note } from "./types.ts";

export const folderOf = (root: string): string => join(root, ".patchbay", "talk");
/** The folder, kept out of git by a file of its own. */
export function folderFor(root: string): string {
  const at = folderOf(root);
  mkdirSync(at, { recursive: true, mode: 0o700 });
  if (!existsSync(join(at, ".gitignore"))) writeFileSync(join(at, ".gitignore"), "*\n");
  return at;
}
const LINE = 200_000;

export interface Log {
  add(note: Note): Entry;
  /** Everything so far. The same list each time, longer. */
  all(): readonly Entry[];
  /** Told of each new entry, whoever wrote it, in order and once. */
  on(hear: (entry: Entry) => void): () => void;
  /** Looks now, without waiting to be told by the disk. */
  look(): void;
  close(): void;
}

export function logAt(root: string, options: { now?: () => number; /** How often to look where the disk does not tell. */ every?: number } = {}): Log {
  const folder = folderFor(root), file = join(folder, "log.jsonl"), now = options.now ?? Date.now;
  const list: Entry[] = [], ears = new Set<(e: Entry) => void>();
  let skipped = 0, read = 0, rest = Buffer.alloc(0), watcher: FSWatcher | undefined, timer: NodeJS.Timeout | undefined, telling = false;
  const waiting: Entry[] = [];

  /** The server and a session may both find the same change, in the same moment. It is one: the first line counts. */
  const changes = new Set<string>(), again = (e: Entry): boolean => { if (e.type !== "changed") return false; if (changes.has(e.id)) return true; changes.add(e.id); return false; };

  const look = (): void => {
    if (existsSync(file)) {
      const fd = openSync(file, "r");
      try {
        const size = fstatSync(fd).size;
        // Shorter than it was: somebody began it again by hand.
        if (size < read) { read = 0; rest = Buffer.alloc(0); list.length = 0; changes.clear(); }
        while (read < size) { const some = Buffer.alloc(Math.min(size - read, 1 << 20)), got = readSync(fd, some, 0, some.length, read); if (!got) break; read += got; rest = Buffer.concat([rest, some.subarray(0, got)]); }
      } finally { closeSync(fd); }
      let from = 0;
      for (let at = rest.indexOf(10); at >= 0; at = rest.indexOf(10, from)) {
        const line = rest.toString("utf8", from, at); from = at + 1;
        let e: unknown;
        // A line cut short by a crash is passed over and keeps its number.
        try { e = JSON.parse(line); } catch { e = undefined; }
        const n = (list.at(-1)?.n ?? 0) + 1 + skipped;
        if (typeof e !== "object" || e === null || typeof (e as Entry).type !== "string" || again(e as Entry)) { skipped++; continue; }
        skipped = 0;
        const entry = { ...(e as Entry), n } as Entry;
        list.push(entry); waiting.push(entry);
      }
      if (from) rest = rest.subarray(from);
    }
    // One that hears an entry may add another: it is told in its turn.
    if (telling) return;
    telling = true;
    try { while (waiting.length) { const e = waiting.shift()!; for (const hear of [...ears]) hear(e); } } finally { telling = false; }
  };
  look();

  return {
    add(note) {
      let line = JSON.stringify({ at: now(), ...note });
      if (line.length > LINE) line = JSON.stringify({ at: now(), ...note, ...("text" in note ? { text: `${note.text.slice(0, LINE / 2)}…` } : {}), ...("rows" in note ? { rows: note.rows.slice(0, 200).map((r) => ({ part: r.part, at: r.at, says: r.says })) } : {}) });
      const before = list.length;
      // The end of a line cut short by a crash is closed first, so this one stands by itself.
      appendFileSync(file, `${rest.length ? "\n" : ""}${line}\n`, { mode: 0o600 });
      look();
      return list.slice(before).findLast((e) => same(e, note)) ?? list.at(-1)!;
    },
    all: () => list,
    on(hear) {
      ears.add(hear);
      if (!watcher) {
        try { watcher = watch(folder, (_, name) => { if (!name || String(name) === "log.jsonl") look(); }); watcher.on("error", () => {}); watcher.unref(); } catch { /* The clock below does it alone. */ }
        timer = setInterval(look, options.every ?? 700); timer.unref();
      }
      return () => { ears.delete(hear); };
    },
    look,
    close() { watcher?.close(); clearInterval(timer); ears.clear(); },
  };
}
const same = (e: Entry, note: Note): boolean => { const { n, at, ...bare } = e as Entry & Record<string, unknown>; return JSON.stringify(bare) === JSON.stringify(note); };
