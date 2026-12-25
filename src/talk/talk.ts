// The conversation as the server holds it: one message at a time goes to whoever answers, everything that comes of it goes on the
// list, and an open page hears it as it happens. Stopping, taking back and the day's limit are here, the same for every carrier.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Mistake } from "../cli/types.ts";
import { recorder, undoable, undoSet } from "./changes.ts";
import { keepPage, messageOf, open, ours, pageNow, toWhom } from "./commands.ts";
import { folderFor, logAt, type Log } from "./log.ts";
import { secretsIn, without } from "./secrets.ts";
import { sessionsAt, type Sessions } from "./sessions.ts";
import type { About, Carrier, Ended, Entry, EntryOf, Kind, Live, Page, State } from "./types.ts";

export interface TalkOptions {
  root: string;
  carriers: Partial<Record<Kind, Carrier>>;
  log?: Log; sessions?: Sessions; now?: () => number;
  /** How a started conversation is opened in a terminal. */
  resume?: () => string | undefined;
  /** Milliseconds between two looks at who is there. */
  every?: number;
}
interface Settings { /** Chosen by a person. Absent: the first in order that can. */ carrier?: Kind; /** Dollars a day. */ limit: number }
const ORDER: Kind[] = ["joined", "started", "model", "none"], LIMIT = 5, MOST = 20_000;
const KINDS = new Set<About["kind"]>(["part", "words", "run", "fault", "file", "platform", "agent"]);
export type Told = { entry: Entry } | { live: Live };

export class Talk {
  readonly log: Log;
  private readonly o: TalkOptions; private readonly sessions: Sessions; private readonly now: () => number; private readonly record: ReturnType<typeof recorder>;
  private readonly ears = new Set<(t: Told) => void>();
  private offers: State["offers"] = [];
  private work: { id: string; kind: Kind; stop: AbortController; over: Promise<void> } | undefined;
  private timer: NodeJS.Timeout | undefined; private off: () => void; private closed = false; private last = ""; private had = new Set<string>(); private pages = 0;

  constructor(o: TalkOptions) {
    this.o = o; this.now = o.now ?? Date.now;
    this.log = o.log ?? logAt(o.root, { now: this.now }); this.sessions = o.sessions ?? sessionsAt(o.root);
    this.record = recorder(o.root, this.log, (by) => (this.work && (by === "coding agent") === (this.work.kind === "joined") ? this.work.id : undefined));
    this.off = this.log.on((entry) => { this.tell({ entry }); if (entry.type === "said" || entry.type === "passed" || entry.type === "ended" || entry.type === "stop") queueMicrotask(() => void this.pump()); });
    // What was being answered here when this last closed will not be answered now.
    for (const m of open(this.log.all())) if (toWhom(this.log.all(), m) !== "joined" && this.sessions.isTaken(m.id)) this.log.add({ type: "ended", set: m.id, how: "failed", says: "Patchbay was closed while this was being answered. What it changed is here." });
    // With no page to tell and nothing being answered there is nothing to look for: a page that comes looks at once.
    this.timer = setInterval(() => { if (this.pages || this.work) void this.look(); }, o.every ?? 2000); this.timer.unref();
  }

  // ---- settings

  private settings(): Settings { try { const s = JSON.parse(readFileSync(join(folderFor(this.o.root), "settings.json"), "utf8")) as Settings; return { limit: typeof s.limit === "number" && s.limit >= 0 ? s.limit : LIMIT, ...(s.carrier && ORDER.includes(s.carrier) ? { carrier: s.carrier } : {}) }; } catch { return { limit: LIMIT }; } }
  /** For the person's own route and nothing else: no tool reaches it. */
  set(change: { carrier?: Kind | null; limit?: number }): void {
    const s = this.settings(), at = join(folderFor(this.o.root), "settings.json");
    if (change.limit !== undefined) { if (!Number.isFinite(change.limit) || change.limit < 0 || change.limit > 10_000) throw new Mistake("a limit is an amount in dollars, from 0"); s.limit = change.limit; }
    if (change.carrier === null) delete s.carrier; else if (change.carrier !== undefined) { if (!ORDER.includes(change.carrier)) throw new Mistake("there is nobody of that name to answer"); s.carrier = change.carrier; }
    writeFileSync(`${at}.part`, JSON.stringify(s), { mode: 0o600 }); renameSync(`${at}.part`, at);
    this.state(true); void this.pump();
  }
  /** Dollars since midnight here, as far as those who answered said. */
  spent(): number { const day = new Date(this.now()); day.setHours(0, 0, 0, 0); let n = 0; const all = this.log.all(); for (let i = all.length - 1; i >= 0 && all[i]!.at >= day.getTime(); i--) { const e = all[i]!; if (e.type === "ended") n += e.cost?.usd ?? 0; } return n; }
  left(): number { return Math.max(0, this.settings().limit - this.spent()); }

  // ---- who answers

  /** Looks who could. */
  async look(): Promise<void> {
    if (this.closed) return;
    this.log.look(); if (existsSync(join(this.o.root, "agents"))) this.record.look();
    this.greet();
    this.offers = await Promise.all(ORDER.filter((k) => this.o.carriers[k]).map((k) => this.o.carriers[k]!.open().catch(() => ({ kind: k, name: k, ready: false }))));
    this.state(); void this.pump();
  }
  /** One that has just come in answers from now on, whatever was chosen before. */
  private greet(): void { const there = this.sessions.all(), fresh = there.some((s) => !this.had.has(s.id)); this.had = new Set(there.map((s) => s.id)); if (fresh && this.settings().carrier !== "joined") this.set({ carrier: "joined" }); }
  private who(): Kind { this.greet(); const { carrier } = this.settings(); return carrier ?? this.offers.find((x) => x.ready)?.kind ?? "none"; }

  state(tell = false): State {
    const all = this.log.all(), kind = this.who(), offer = this.offers.find((x) => x.kind === kind), sessions = this.sessions.all(), resume = this.work ? undefined : this.o.resume?.();
    const s: State = {
      carrier: kind, name: kind === "joined" && !sessions.length ? "No session" : offer?.name ?? "No session", sessions, offers: this.offers, ...(this.work ? { working: this.work.id } : {}),
      waiting: open(all).filter((m) => m.id !== this.work?.id).map((m) => m.id), spent: this.spent(), limit: this.settings().limit,
      join: { says: "Type this in the coding agent you have open here", type: "/patchbay:chat", open: [{ name: "Claude Code", command: `cd ${quoted(this.o.root)} && claude "/patchbay:chat"` }, { name: "Codex", command: `cd ${quoted(this.o.root)} && codex "Join the Patchbay chat with chat_wait"` }] },
      ...(resume ? { resume } : {}),
    };
    const now = JSON.stringify(s);
    if (tell || now !== this.last) { this.last = now; this.tell({ live: { type: "state", state: s } }); }
    return s;
  }
  /** `page`: a page is there to see it, so the chat keeps looking for as long as it is. */
  on(hear: (t: Told) => void, page = false): () => void { this.ears.add(hear); if (page && ++this.pages === 1) void this.look(); return () => { if (this.ears.delete(hear) && page) this.pages--; }; }
  private tell(t: Told): void { for (const hear of [...this.ears]) try { hear(t); } catch { /* A page that has gone. */ } }

  // ---- what a person does

  /** Takes a message. The page makes the id, so that one sent twice is one. A secret goes no further than this. */
  say(m: { id: string; text: string; about?: About[]; page?: Page }): { id: string } | { secret: string; open: string } {
    if (!/^[\w-]{4,64}$/.test(m.id)) throw new Mistake("a message needs an id of its own");
    const about = (m.about ?? []).slice(0, 20).map(clean), text = String(m.text ?? "");
    if (!text.trim() && !about.length) throw new Mistake("there is nothing in the message");
    if (text.length > MOST) throw new Mistake(`that is ${text.length.toLocaleString("en-GB")} characters, and ${MOST.toLocaleString("en-GB")} is the most. Drop it here as a file instead`);
    if (this.log.all().some((e) => e.type === "said" && e.id === m.id)) return { id: m.id };
    const bad = [text, ...about.flatMap((a) => [a.says, a.words ?? ""])].flatMap(secretsIn)[0];
    if (bad) { const agent = m.page?.agent, to = agent ? `/a/${encodeURIComponent(agent)}/connect` : bad.platform ? `/connections/${bad.platform}` : "/connections"; this.log.add({ type: "secret", what: bad.what, open: to }); return { secret: bad.what, open: to }; }
    if (m.page) this.page(m.page);
    this.log.add({ type: "said", id: m.id, by: "person", side: "page", text, to: this.who(), ...(about.length ? { about } : {}), ...(m.page && ours(m.page.at) ? { page: { at: m.page.at, ...(m.page.agent ? { agent: m.page.agent } : {}), ...(m.page.part ? { part: m.page.part } : {}) } } : {}) });
    return { id: m.id };
  }
  /** Where the person is, and what they see. Kept for whoever asks, and never sent by itself. */
  page(p: Page | undefined): void { keepPage(this.o.root, p && ours(p.at) ? { at: p.at.slice(0, 600), ...(p.title ? { title: without(p.title).slice(0, 200) } : {}), ...(p.agent ? { agent: p.agent.slice(0, 80) } : {}), ...(p.part ? { part: p.part.slice(0, 200) } : {}), ...(p.reads ? { reads: without(p.reads).slice(0, 20_000) } : {}) } : undefined); }
  /** Ends what is being answered, or one that waits. What was changed before stays, and can be taken back. */
  async stop(id?: string): Promise<void> {
    const set = id ?? this.work?.id; if (!set) return;
    const m = this.log.all().some((e) => e.type === "said" && e.id === set), over = this.log.all().some((e) => (e.type === "ended" || e.type === "stop") && e.set === set);
    if (!m || over) return;
    this.log.add({ type: "stop", set });
    if (this.work?.id === set) { const { over: done } = this.work; this.work.stop.abort(); await done; } else this.log.add({ type: "ended", set, how: "stopped" });
  }
  undo(set: string): { agents: string[] } { if (this.work?.id === set) throw new Mistake("it is still at work on that; stop it first"); this.record.look(); return undoSet(this.o.root, this.log, set); }
  /** The newest message whose changes still stand, taken back. */
  undoLast(except?: string): string { const all = this.log.all(), set = all.findLast((e): e is EntryOf<"changed"> => e.type === "changed" && e.set !== except && undoable(all, e.set))?.set; if (!set) return "There is nothing here to take back."; undoSet(this.o.root, this.log, set); return "Taken back."; }
  seen(agent: string, parts: string[]): void { const ids = parts.filter((p) => typeof p === "string" && p.length < 200).slice(0, 500); if (ids.length) this.log.add({ type: "seen", agent: agent.slice(0, 80), parts: ids }); }
  /** Hands a waiting message to another, who answers from now on. */
  pass(set: string, to: Kind): void {
    if (!this.o.carriers[to]) throw new Mistake("there is nobody of that name to answer");
    if (!open(this.log.all()).some((m) => m.id === set) || this.work?.id === set) throw new Mistake("that message is not waiting");
    this.set({ carrier: to }); this.log.add({ type: "passed", set, to });
  }

  // ---- the work

  private async pump(): Promise<void> {
    if (this.work || this.closed) return;
    const all = this.log.all(), next = open(all).find((m) => { const to = toWhom(all, m); return to === "joined" ? this.sessions.isTaken(m.id) || this.sessions.all().length > 0 : !this.sessions.isTaken(m.id) && !!this.o.carriers[to]; });
    if (!next) { this.state(); return; }
    const kind = toWhom(all, next), carrier = this.o.carriers[kind]; if (!carrier) return;
    if (kind !== "joined" && !this.sessions.take(next.id)) return;
    const stop = new AbortController(); let done = () => {}; const over = new Promise<void>((y) => { done = y; });
    this.work = { id: next.id, kind, stop, over }; this.state();
    let end: Ended;
    if ((kind === "model" || kind === "started") && this.left() <= 0) end = { how: "limit" };
    else {
      try {
        end = await carrier.send(messageOf(all, next, pageNow(this.o.root)), (h) => {
          // After a stop nothing more is said.
          if (stop.signal.aborted) return;
          if (h.type === "text") this.tell({ live: { type: "text", set: next.id, text: h.text } });
          else if (h.type === "doing") this.tell({ live: { type: "doing", set: next.id, says: h.says } });
          else if (h.type === "looked") { this.record.look(); this.log.add({ type: "looked", set: next.id, says: without(h.says) }); }
          else if (h.type === "went") { if (ours(h.to)) this.log.add({ ...h, set: next.id }); }
          else { this.record.look(kind === "none"); this.log.add({ type: "said", id: `a_${randomUUID().slice(0, 12)}`, by: "agent", side: "page", text: without(h.text), set: next.id, ...(h.asks ? { asks: true as const } : {}) }); }
        }, stop.signal);
      } catch { end = { how: "failed", says: "It could not be answered." }; }
    }
    this.record.look(kind === "none"); this.log.look();
    if (stop.signal.aborted) end = { how: "stopped", ...(end.cost ? { cost: end.cost } : {}) };
    if (end.how === "limit") end = { ...end, says: `Today's limit of $${this.settings().limit} is reached.`, fix: "/settings" };
    this.work = undefined;
    // A session in the terminal has ended it itself.
    if (!this.log.all().some((e) => e.type === "ended" && e.set === next.id)) this.log.add({ type: "ended", set: next.id, ...end });
    done(); this.state(); void this.pump();
  }
  async close(): Promise<void> { this.closed = true; clearInterval(this.timer); this.work?.stop.abort(); this.off(); this.ears.clear(); for (const c of Object.values(this.o.carriers)) await c?.close(); if (!this.o.log) this.log.close(); }
}
const quoted = (s: string) => (/^[\w./-]+$/.test(s) ? s : `'${s.replace(/'/g, "'\\''")}'`);
function clean(a: About): About {
  if (!a || !KINDS.has(a.kind) || typeof a.says !== "string") throw new Mistake("what the message is about could not be read");
  return { kind: a.kind, says: a.says.slice(0, 300), ...(typeof a.agent === "string" ? { agent: a.agent.slice(0, 80) } : {}), ...(typeof a.at === "string" ? { at: a.at.slice(0, 300) } : {}), ...(typeof a.words === "string" ? { words: a.words.slice(0, 4000) } : {}) };
}
