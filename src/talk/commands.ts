// The chat from a terminal: a session joins with `chat wait`, answers with `chat say`, and sees and moves the page the person has
// open. A person can write into the same conversation with `patchbay chat "…"` and read it with `patchbay chat`.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Mistake, type Command, type Here } from "../cli/types.ts";
import { recorder } from "./changes.ts";
import { marked, seen } from "./content.ts";
import { answers, isStopped, logOf, setAnswering } from "./held.ts";
import { folderFor, type Log } from "./log.ts";
import { secretsIn, without } from "./secrets.ts";
import { BEAT, sessionsAt } from "./sessions.ts";
import { inTerminal, turnsOf } from "./view.ts";
import type { Entry, EntryOf, Message, Page, Session } from "./types.ts";
import { given as asGiven, HOW } from "./words.ts";

// ---- the page, for a session in another process

const pageFile = (root: string) => join(folderFor(root), "page.json");
export function keepPage(root: string, page: Page | undefined): void { const at = pageFile(root), half = `${at}.${process.pid}`; writeFileSync(half, JSON.stringify(page ?? null), { mode: 0o600 }); renameSync(half, at); }
export function pageNow(root: string): Page | undefined { try { return existsSync(pageFile(root)) ? (JSON.parse(readFileSync(pageFile(root), "utf8")) as Page | null) ?? undefined : undefined; } catch { return undefined; } }

// ---- messages

type Said = EntryOf<"said">;
/** To whom a message is, as last said. */
export const toWhom = (list: readonly Entry[], m: Said) => list.findLast((e): e is EntryOf<"passed"> => e.type === "passed" && e.set === m.id)?.to ?? m.to ?? "none";
/** Messages from the page that nobody has finished with, oldest first. */
export const open = (list: readonly Entry[]): Said[] => { const over = new Set(list.flatMap((e) => (e.type === "ended" || e.type === "stop" ? [e.set] : []))); return list.filter((e): e is Said => e.type === "said" && e.by === "person" && e.side === "page" && !over.has(e.id)); };
export function messageOf(list: readonly Entry[], m: Said, page?: Page): Message {
  const now = page && page.at === m.page?.at ? { ...page, ...m.page } : m.page;
  return { id: m.id, text: m.text, about: m.about ?? [], ...(now ? { page: now } : {}), before: list.filter((e): e is Said => e.type === "said" && e.n < m.n).slice(-12).map((e) => ({ by: e.by, text: e.text })) };
}

// ---- this session

const me = { id: `s_${randomUUID().slice(0, 8)}`, since: 0, seen: new Set<string>(), beat: undefined as NodeJS.Timeout | undefined, records: new Map<string, ReturnType<typeof recorder>>() };
const nameOf = (env = process.env): string => (env.CLAUDE_CODE_SESSION_ID || env.CLAUDECODE ? "Claude Code" : env.CODEX_THREAD_ID || env.CODEX_HOME ? "Codex" : env.CURSOR_TRACE_ID ? "Cursor" : "A session");
const thread = (env = process.env): string | undefined => env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || undefined;
function here(root: string, free: boolean, how: Session["how"] = "wait"): void {
  const s = sessionsAt(root); me.since ||= Date.now();
  const say = () => s.beat({ id: me.id, name: nameOf(), how, ...(thread() ? { thread: thread()! } : {}), free, since: me.since });
  if (!me.beat) process.once("exit", () => s.gone(me.id));
  clearInterval(me.beat); say(); me.beat = setInterval(() => { try { say(); } catch { /* The folder is gone. */ } }, BEAT); me.beat.unref();
}
/** Made before there is anything to answer, so that it knows how things stood. */
const record = (root: string): void => { let r = me.records.get(root); if (!r) me.records.set(root, r = recorder(root, logOf(root), () => answers(root))); if (answers(root)) r.look(); };
/** The MCP server calls this as it starts: a conversation Patchbay began and somebody has opened in a terminal is not written to from the page. */
export function opened(root: string): void { const t = thread(); if (t && !process.env.PATCHBAY_CHAT) sessionsAt(root).opened(t); logOf(root); record(root); }

const HOLD = 6 * 3600_000;
const wait: Command = {
  name: "chat wait", does: "read",
  about: "Join the Patchbay chat, or go on in it: waits until the person types on the page and gives you what they said. Answer with chat_say, then call this again. It can wait for hours; if it is moved to the background, stop there and go on when it returns.",
  args: [{ name: "minutes", type: "number", about: "The longest to wait. Leave it out" }],
  async run(given, h: Here) {
    const log = logOf(h.root), s = sessionsAt(h.root), until = Date.now() + Math.min(nameOf() === "Codex" ? 50_000 : HOLD, Math.max(1, Number(given.minutes) * 60_000 || HOLD)), fresh = !me.since;
    log.look(); record(h.root); setAnswering(h.root, undefined); here(h.root, true);
    // Codex gives a tool a minute, and has a queue of its own that the page can write into.
    if (nameOf() === "Codex") { if (thread()) { here(h.root, true, "queue"); return { text: "Joined. What the person types on the page will arrive here as a message, with an id to give to chat_say. Say \"Joined.\" and stop.", data: null }; } }
    const take = (): Said | undefined => { const list = log.all(); return open(list).find((m) => toWhom(list, m) === "joined" && !me.seen.has(m.id) && s.take(m.id)); };
    const got = h.signal.aborted ? undefined : take() ?? await new Promise<Said | undefined>((done) => {
      const end = (m?: Said) => { off(); clearInterval(tick); h.signal.removeEventListener("abort", gone); done(m); }, gone = () => end();
      const off = log.on(() => { if (!h.signal.aborted) { const m = take(); if (m) end(m); } });
      let n = 0; const tick = setInterval(() => { if (Date.now() > until) end(); else if (++n % 20 === 0) h.note("Waiting for the page"); }, 1000);
      h.signal.addEventListener("abort", gone);
    });
    if (!got) { here(h.root, false); return { text: "Nothing was said. Call chat_wait again to go on waiting.", data: null, next: ["chat_wait"] }; }
    me.seen.add(got.id); setAnswering(h.root, got.id); here(h.root, false);
    return { text: `${asGiven(messageOf(log.all(), got, pageNow(h.root)), { fresh })}\n\n(Said on the page. Answer with chat_say, then call chat_wait again.)`, data: { id: got.id, text: got.text } };
  },
};
const say: Command = {
  name: "chat say", does: "files",
  about: "Say something in the Patchbay chat, on the page and in the terminal at once: the answer to what chat_wait gave you, in short Markdown. Changes you made are shown already, so do not list them.",
  args: [
    { name: "text", type: "text", required: true, place: true, about: "What to say: one to four sentences, plain" },
    { name: "more", type: "yes/no", about: "true if you are still at work on it and will say more" },
    { name: "heard", type: "text", about: "Where this answers something the person typed in the terminal and not on the page: their words, so that the page has them too" },
    { name: "set", type: "text", about: "The message this answers, where you were given its id" },
  ],
  async run(given, h: Here) {
    const log = logOf(h.root), text = without(String(given.text)).trim(); log.look();
    if (!text) throw new Mistake("there is nothing to say");
    let set = given.set as string | undefined ?? answers(h.root);
    if (given.set && !log.all().some((e) => e.type === "said" && e.by === "person" && e.id === given.set)) throw new Mistake("there is no such message in the chat");
    if (given.heard) { const heard = String(given.heard); set = `t_${randomUUID().slice(0, 12)}`; log.add(secretsIn(heard).length ? { type: "secret", set, what: secretsIn(heard)[0]!.what } : { type: "said", id: set, by: "person", side: "terminal", text: heard }); }
    set ??= `t_${randomUUID().slice(0, 12)}`;
    if (isStopped(log.all(), set)) throw new Mistake("The person pressed stop. It was not said", ["call chat_wait"]);
    record(h.root);
    log.add({ type: "said", id: `a_${randomUUID().slice(0, 12)}`, by: "agent", side: "terminal", text, set, ...(/\?\s*$/.test(text) ? { asks: true as const } : {}) });
    if (!given.more && !log.all().some((e) => e.type === "ended" && e.set === set)) log.add({ type: "ended", set, how: "done" });
    here(h.root, false);
    return { text: given.more ? "Said. Go on." : "Said. Call chat_wait again.", data: { set }, next: ["chat_wait"] };
  },
};
const doing: Command = { name: "chat doing", does: "read", about: "Show on the page what you are doing this moment, where it takes a while: \"Reading payables-policy.pdf, page 4 of 12\". Patchbay's own tools show themselves.", args: [{ name: "what", type: "text", required: true, place: true, about: "A few true words" }], async run() { return { text: "Shown.", data: null }; } };
const look: Command = {
  name: "chat look", does: "read", about: "What the person has open on the page right now: its address, the agent, the part picked out, and the page in words with the ids of its parts in brackets.", args: [],
  async run(_g, h) { const p = pageNow(h.root); return p ? { text: `${p.at}${p.title ? ` (${p.title})` : ""}${p.agent ? `, agent ${p.agent}` : ""}${p.part ? `, at [${p.part}]` : ""}${p.reads ? `\n${marked("the page they see", seen(p.reads).slice(0, 12_000))}` : ""}`, data: p } : { text: "No page is open.", data: null, ok: false }; },
};
/** Only pages of ours: an address on this server that begins with one slash. */
export const ours = (to: string): boolean => /^\/(?![/\\])[^\s\\<>"]{0,600}$/.test(to) && !/^\/api(\/|$)/.test(to);
const go: Command = {
  name: "chat open", does: "read", about: "Bring up a page for the person: an agent's part (/a/<agent>/rules), /connections/<platform> to sign in, /settings. Use it for whatever only they can do there.",
  args: [{ name: "page", type: "text", required: true, place: true, about: "Its address, as /a/invoice-chaser/rules" }, { name: "part", type: "text", about: "A part to bring into view, by id: rules.ask.money" }, { name: "why", type: "text", about: "What it is for, in a few words" }],
  async run(g, h) {
    if (!ours(String(g.page))) throw new Mistake("that is not a page of Patchbay; give an address such as /a/invoice-chaser/rules");
    const agent = /^\/a\/([a-z0-9-]+)/.exec(g.page)?.[1];
    logOf(h.root).add({ type: "went", set: answers(h.root) ?? "own", to: g.page, ...(g.part ? { part: String(g.part).slice(0, 200) } : {}), ...(agent ? { agent } : {}), ...(g.why ? { says: without(String(g.why)).slice(0, 160) } : {}) });
    return { text: `Opened ${g.page}.`, data: null };
  },
};
const point: Command = {
  name: "chat point", does: "read", about: "Point at one part of the page the person has open, without leaving it.",
  args: [{ name: "part", type: "text", required: true, place: true, about: "Its id, as chat_look gives it: tools.chase" }, { name: "why", type: "text", about: "What to look at there" }],
  async run(g, h) { const p = pageNow(h.root); if (!p) throw new Mistake("no page is open"); logOf(h.root).add({ type: "went", set: answers(h.root) ?? "own", to: p.at, part: String(g.part).slice(0, 200), ...(p.agent ? { agent: p.agent } : {}), ...(g.why ? { says: without(String(g.why)).slice(0, 160) } : {}) }); return { text: `Pointed at ${g.part}.`, data: null }; },
};
const chat: Command = {
  name: "chat", does: "files", person: true, about: "Read the conversation, or write into it: patchbay chat \"use Slack instead of Teams\".",
  args: [{ name: "text", type: "text", place: true, about: "What to say. Leave it out to read what was said" }, { name: "last", type: "number", about: "How many turns to show. 10 without it" }],
  async run(g, h) {
    const log = logOf(h.root); log.look();
    if (!g.text) { const turns = turnsOf(log.all()).slice(-Math.max(1, Number(g.last ?? 10))); return { text: turns.length ? inTerminal(turns) : "Nothing has been said yet.", data: turns }; }
    const bad = secretsIn(String(g.text))[0]; if (bad) throw new Mistake(`that holds ${bad.what}, so it was not kept or sent`, ["patchbay connect"]);
    const id = `m_${randomUUID().slice(0, 12)}`, p = pageNow(h.root);
    log.add({ type: "said", id, by: "person", side: "page", text: String(g.text), to: sessionsAt(h.root).all().length ? "joined" : "none", ...(p ? { page: { at: p.at, ...(p.agent ? { agent: p.agent } : {}) } } : {}) });
    return { text: "Said. The answer comes on the page and in `patchbay chat`.", data: { id } };
  },
};
export const commands: Command[] = [chat, wait, say, doing, look, go, point];

/** What a coding agent offers as a command of its own: /patchbay:chat. */
export const prompts = [{ name: "chat", about: "Join the Patchbay chat, so that the page and this terminal are one conversation", text: () => `${HOW}\n\nThis session is now the chat on the person's Patchbay page. Call chat_wait. When it gives you a message, do what it asks with Patchbay's tools, answer with chat_say, and call chat_wait again. Use no shell, web or file tool for what is said on the page. If the person types here in the terminal instead, answer here as always, and pass both to the page with chat_say and "heard". If chat_wait is moved to the background, end your turn with nothing more than "Joined." and go on when it returns.` }];
