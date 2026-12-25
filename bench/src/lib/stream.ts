// What the server tells as it happens, by one line for the whole browser. A browser keeps at most six lines open to one address,
// all tabs together, so a tab with lines of its own would leave none for the next tab's reads. One tab holds the line (a lock says
// which) and passes on what it hears. When it closes, the next one takes the lock and goes on from its own last number. Where a
// browser has no locks (plain http under another name than localhost), a tab has a line of its own, for as long as it is on show.

/** One event. `n` is 0 where it has no number, and so is not kept. */
interface Told { n: number; kind: string; data: string }
type Word = { ask: string; after: number } | { to: string; told: Told[]; up?: boolean | undefined; now?: unknown } | { told: Told } | { up: boolean; refused?: boolean } | { held: true } | { mend: true };

export interface Follow {
  name: string; url: (after: number) => string;
  /** Kinds of event that carry a number, and kinds that carry none. */ numbered: string[]; loose?: string[];
  /** The last number heard. Something may be told twice; what is not above this is to be dropped. */ after(): number;
  hear(kind: string, data: string): void; /** `refused`: the server answers and wants a key this page has not got. It is not asked again until somebody looks here anew. */ link(up: boolean, refused?: boolean): void;
  /** What has no number and still stands, for a tab that comes late. */ now?(): unknown; be?(now: unknown): void;
}
export interface Line { close(): void; addEventListener(kind: string, fn: (m: { data: string; lastEventId: string }) => void): void; onopen: (() => void) | null; onerror: (() => void) | null }
export interface Wire { postMessage(w: unknown): void; close(): void; onmessage: ((m: { data: unknown }) => void) | null }
export interface Around {
  locks?: Pick<LockManager, "request"> | undefined; wire: (name: string) => Wire; line: (url: string) => Line;
  /** A line that fails does not say why. This asks once whether it was for want of the key. */ refused?: (url: string) => Promise<boolean>;
  seen: () => boolean; on: (what: "seen" | "hide" | "show", fn: (back: boolean) => void) => void;
}
const browser = (): Around => ({
  locks: typeof BroadcastChannel === "undefined" ? undefined : navigator.locks, wire: (name) => new BroadcastChannel(name) as unknown as Wire, line: (url) => new EventSource(url) as unknown as Line,
  refused: (url) => { const stop = new AbortController(), late = setTimeout(() => stop.abort(), 2000); return fetch(url, { signal: stop.signal }).then((r) => r.status === 401, () => false).finally(() => { clearTimeout(late); stop.abort(); }); },
  seen: () => document.visibilityState === "visible",
  on: (what, fn) => what === "seen" ? document.addEventListener("visibilitychange", () => fn(false)) : window.addEventListener(what === "hide" ? "pagehide" : "pageshow", (e) => fn(e.persisted)),
});

const KEEP = 2000, SILENT = 3000;
export function follow(f: Follow, a: Around = browser()): void {
  const me = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  let kept: Told[] = [], from = f.after(), line: Line | undefined, wire: Wire | undefined, up: boolean | undefined, holds = false, asking = false, here = false, no = false, tries = 0;
  let again: ReturnType<typeof setTimeout> | undefined, late: ReturnType<typeof setTimeout> | undefined, turn = new AbortController(), free: (() => void) | undefined;
  const say = (w: Word) => wire?.postMessage(w), rest = () => { clearTimeout(again); again = undefined; }, shut = () => { line?.close(); line = undefined; };

  function told(t: Told) {
    if (t.n) {
      const end = kept.at(-1)?.n ?? 0;
      // A lower number is one told twice, or a server that began to count again.
      if (t.n <= end && !kept.some((k) => k.n === t.n && k.data === t.data)) kept = [t]; else if (t.n > end) kept.push(t);
      if (kept.length > KEEP) kept.splice(0, kept.length - KEEP);
    }
    f.hear(t.kind, t.data);
  }
  function linked(now: boolean, refused = false) {
    up = now; no = refused; f.link(now, refused); if (now || refused) { tries = 0; rest(); return; }
    // A tab out of sight has slow clocks. One on show asks the holder to try, so that nobody looks at a line that is long back.
    again ??= setTimeout(() => { again = undefined; if (!holds) { if (a.seen()) say({ mend: true }); } else if (!line) open(); }, Math.min(4000, 400 * 2 ** tries++));
  }
  function open(after = f.after()) {
    rest(); shut(); no = false; const l = line = a.line(f.url(after)), mine = (fn: () => void) => { if (l === line) fn(); };
    l.onopen = () => mine(() => { linked(true); say({ up: true }); });
    l.onerror = () => mine(() => {
      shut(); const lost = (refused: boolean) => { if (line || !holds) return; linked(false, refused); say({ up: false, refused }); };
      if (a.refused) void a.refused(f.url(f.after())).then(lost); else lost(false);
    });
    const pass = (t: Told) => mine(() => { told(t); say({ told: t }); });
    for (const kind of f.numbered) l.addEventListener(kind, (m) => pass({ n: Number(m.lastEventId) || 0, kind, data: m.data }));
    for (const kind of f.loose ?? []) l.addEventListener(kind, (m) => pass({ n: 0, kind, data: m.data }));
  }

  /** Asks the holder for what was missed. What it passes on before it answers is in the answer. */
  function ask() {
    asking = true; say({ ask: me, after: f.after() }); clearTimeout(late);
    // A holder that says nothing has been put to sleep by its browser. Whoever is looked at takes the line from it.
    late = setTimeout(() => { if (asking && a.seen()) hold(true); }, SILENT);
  }
  function hold(steal = false) {
    turn.abort(); const mine = turn = new AbortController(); let had = false;
    const held = () => mine !== turn ? undefined : new Promise<void>((done) => { had = holds = true; asking = false; clearTimeout(late); free = done; say({ held: true }); open(); });
    a.locks!.request(f.name, steal ? { steal } : { signal: mine.signal }, held).catch(() => {}).then(() => {
      if (mine !== turn) return; shut(); rest(); holds = false;
      if (had) { ask(); hold(); } else { wire?.close(); wire = undefined; alone(); }
    });
  }
  function heard(w: Word) {
    if ("ask" in w) {
      if (!holds) return;
      // One that was away for longer than this tab has been here: the line is opened again from there, and all drop what they have.
      if (w.after < from) { from = w.after; kept = []; open(from); }
      // A tab opened with the key has brought it for all of them.
      else if (no) { up = undefined; open(); }
      say({ to: w.ask, told: kept.filter((t) => t.n > w.after), up, now: f.now?.() });
    } else if ("mend" in w) { if (holds && !line) open(); }
    else if (holds) return;
    else if ("held" in w) ask();
    else if ("up" in w && !("to" in w)) linked(w.up, w.refused);
    else if ("to" in w) { if (w.to !== me || !asking) return; asking = false; clearTimeout(late); w.told.forEach(told); if (w.now !== undefined) f.be?.(w.now); if (w.up !== undefined) linked(w.up); }
    else if (!asking) told(w.told);
  }

  const alone = () => { asking = false; clearTimeout(late); holds = true; if (a.seen()) open(); };
  function join() { if (here) return; here = true; if (!a.locks) return alone(); wire = a.wire(f.name); wire.onmessage = (m) => heard(m.data as Word); ask(); hold(); }
  /** Before a page is put away it lets go of everything: it may be shown again from the browser's back list, and would not be kept there otherwise. */
  function leave() { here = holds = asking = false; rest(); clearTimeout(late); shut(); wire?.close(); wire = undefined; turn.abort(); turn = new AbortController(); free?.(); free = undefined; }
  a.on("hide", leave); a.on("show", (back) => { if (back) join(); });
  a.on("seen", () => { if (!here) return; if (wire) { if (!a.seen()) return; if (!holds) ask(); else if (no) open(); } else if (!a.seen()) { rest(); shut(); } else if (!line) open(); });
  join();
}
