// A session in the terminal, as another process: the real commands, run as the MCP server will.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { after, afterEach, test } from "node:test";
import { joined } from "../../src/talk/carriers/joined.ts";
import { logAt } from "../../src/talk/log.ts";
import { sessionsAt } from "../../src/talk/sessions.ts";
import { Talk } from "../../src/talk/talk.ts";
import type { EntryOf } from "../../src/talk/types.ts";
import { blueprint, clear, played, withAgent } from "./help.ts";
const src = join(import.meta.dirname, "../../src"), kids: ChildProcess[] = [], talks: Talk[] = [];
afterEach(async () => { for (const k of kids.splice(0)) k.kill(); for (const t of talks.splice(0)) await t.close(); });
after(clear);

/** Runs commands one line at a time: {n, name, given}. "change" stands for the engine's own. */
const CODE = `import { createInterface } from "node:readline"; import { commands } from ${JSON.stringify(join(src, "talk/commands.ts"))}; import { before } from ${JSON.stringify(join(src, "talk/held.ts"))}; import { patchAgent } from ${JSON.stringify(join(src, "blueprint/agents.ts"))};
const root = process.argv[1], stops = new Map(); const change = { name: "agent change", about: "", args: [], does: "files", run: async (g) => { patchAgent(root, "invoice-chaser", g.patch, undefined, { by: "coding agent", why: g.why }); return { text: "changed", data: null }; } };
createInterface({ input: process.stdin }).on("line", async (l) => { const { n, name, given, cancel } = JSON.parse(l); if (cancel) return stops.get(cancel)?.abort(); const c = [...commands, change].find((x) => x.name === name), a = new AbortController(); stops.set(n, a);
  const here = { root, caller: "coding agent", signal: a.signal, note() {}, tell() {} }; let out; try { before(c, given, here); out = await c.run(given, here); } catch (e) { out = { error: e.message }; } console.log(JSON.stringify({ n, ...out })); });`;
function terminal(root: string, env: Record<string, string> = { CLAUDE_CODE_SESSION_ID: "5f0c5f0c-0000-4000-8000-000000000001" }) {
  const { CLAUDECODE: _a, CLAUDE_CODE_SESSION_ID: _b, CODEX_HOME: _c, ...rest } = process.env, p = spawn(process.execPath, ["--import", join(src, "cli/strip.js"), "--input-type=module", "-e", CODE, root], { env: { ...rest, ...env }, stdio: ["pipe", "pipe", "inherit"] }); kids.push(p);
  let n = 0; const waits = new Map<number, (v: any) => void>(), dead = new Promise<never>((_, no) => p.on("exit", (c) => { if (c !== null) no(new Error(`the terminal ended by itself with ${c}`)); })); dead.catch(() => {}); createInterface({ input: p.stdout! }).on("line", (l) => { const v = JSON.parse(l); waits.get(v.n)?.(v); });
  const run = (name: string, given: object = {}) => { const id = ++n, got = Promise.race([dead, new Promise<any>((y) => waits.set(id, y))]); p.stdin!.write(`${JSON.stringify({ n: id, name, given })}\n`); return Object.assign(got, { cancel: () => p.stdin!.write(`${JSON.stringify({ cancel: id })}\n`) }); };
  return { p, run, dead };
}
const start = (root: string) => { const log = logAt(root, { every: 30 }), sessions = sessionsAt(root), t = new Talk({ root, log, sessions, every: 30, carriers: { joined: joined({ log, sessions, root, every: 50 }), none: played("none", () => [{ type: "said", text: "guide" }]) } }); talks.push(t); t.on(() => {}, true); return t; };
/** Waits until something is so, looking when the chat tells of something, as a page does. However long a terminal takes to join is right; one that ends by itself is not. */
const when = (t: Talk, so: () => unknown, ...s: { dead: Promise<never> }[]): Promise<void> => { let off = () => {}; const awake = setInterval(() => {}, 1000); return Promise.race([...s.map((x) => x.dead), new Promise<void>((y) => { const look = () => { if (so()) y(); }; off = t.on(look); look(); })]).finally(() => { off(); clearInterval(awake); }); };
const ended = (t: Talk, set: string) => t.log.all().find((e): e is EntryOf<"ended"> => e.type === "ended" && e.set === set);

test("typed on the page, answered in the terminal, seen on the page", async () => {
  const root = withAgent(), t = start(root), s = terminal(root), w = s.run("chat wait"); await when(t, () => t.state().carrier === "joined" && t.state().sessions[0]?.free);
  t.say({ id: "m_first", text: "Do not ask before a reminder", page: { at: "/a/invoice-chaser/rules", agent: "invoice-chaser", part: "rules.ask.send", reads: "Asks before it sends [rules.ask.send]" } });
  const got = await w; assert.match(got.text, /Do not ask before a reminder/); assert.match(got.text, /invoice-chaser/); assert.match(got.text, /<content from="the page they see"/);
  await s.run("agent change", { patch: { rules: { ask: { send: "never" } } }, why: "They asked for it" }); await s.run("chat say", { text: "It goes ahead now." }); await when(t, () => ended(t, "m_first"));
  const all = t.log.all(); assert.equal(all.filter((e) => e.type === "changed").length, 1); const c = all.find((e): e is EntryOf<"changed"> => e.type === "changed")!; assert.equal(c.set, "m_first"); assert.equal(c.why, "They asked for it");
  assert.equal(all.filter((e) => e.type === "ended").length, 1); assert.ok(all.some((e) => e.type === "said" && e.by === "agent" && e.side === "terminal"));
  t.undo("m_first"); assert.equal(blueprint(root).rules.ask.send, "always");
  // Typed in the terminal: the page has both.
  await s.run("chat say", { heard: "and what about money?", text: "Money still asks." }); await when(t, () => t.log.all().some((e) => e.type === "said" && e.text === "and what about money?" && e.side === "terminal"));
  // Again, with no more joining.
  const w2 = s.run("chat wait"); await when(t, () => t.state().sessions[0]?.free); t.say({ id: "m_secnd", text: "thanks" }); assert.match((await w2).text, /thanks/);
});
test("stop reaches the terminal: its next tool refuses, and nothing changes", async () => {
  const root = withAgent(), t = start(root), s = terminal(root), w = s.run("chat wait"); await when(t, () => t.state().carrier === "joined"); t.say({ id: "m_halt", text: "Change it all" }); await w; await when(t, () => t.state().working === "m_halt"); await t.stop();
  assert.match((await s.run("agent change", { patch: { title: "No" } })).error, /pressed stop/); assert.match((await s.run("chat say", { text: "Done" })).error, /pressed stop/); assert.equal(blueprint(root).title, "Invoice chaser"); assert.equal(ended(t, "m_halt")!.how, "stopped");
  const w2 = s.run("chat wait"); t.say({ id: "m_after", text: "again" }); assert.match((await w2).text, /again/); assert.equal((await s.run("agent change", { patch: { title: "Yes" } })).text, "changed");
});
test("a wait that is cancelled takes no message, and the next wait gets it", async () => {
  const root = withAgent(), t = start(root), s = terminal(root), w = s.run("chat wait"); await when(t, () => t.state().carrier === "joined"); w.cancel(); await w; t.say({ id: "m_kept", text: "still here" }); assert.match((await s.run("chat wait")).text, /still here/);
});
test("two sessions: one message goes to one of them", async () => {
  const root = withAgent(), t = start(root), a = terminal(root), b = terminal(root, { CLAUDE_CODE_SESSION_ID: "5f0c5f0c-0000-4000-8000-000000000002" }); let n = 0; const wa = a.run("chat wait").then(() => n++), wb = b.run("chat wait").then(() => n++); await when(t, () => t.state().sessions.length === 2);
  t.say({ id: "m_only", text: "one" }); await Promise.race([wa, wb]); await new Promise((r) => setTimeout(r, 150)); assert.equal(n, 1);
});
test("the terminal closes in the middle: the page says so, and the next message waits", async () => {
  const root = withAgent(), t = start(root), s = terminal(root), w = s.run("chat wait"); await when(t, () => t.state().carrier === "joined"); t.say({ id: "m_gone", text: "one" }); await w; s.p.kill("SIGKILL"); await when(t, () => ended(t, "m_gone")); assert.match(ended(t, "m_gone")!.says!, /closed before it answered/);
  t.say({ id: "m_next", text: "two" }); await new Promise((r) => setTimeout(r, 80)); assert.deepEqual(t.state().waiting, ["m_next"]);
  const again = terminal(root); assert.match((await again.run("chat wait")).text, /two/);
});
test("a secret in what the terminal says goes no further", async () => {
  const root = withAgent(), t = start(root), s = terminal(root), key = `${"sk_"}live_${"a1B2c3D4".repeat(4)}`; await s.run("chat say", { heard: `my key is ${key}`, text: `I will not use ${key}.` }); await when(t, () => t.log.all().some((e) => e.type === "secret")); assert.ok(!JSON.stringify(t.log.all()).includes(key));
});
test("the one that took a message closes while another is there: it is said, and the other takes the next", async () => {
  const root = withAgent(), t = start(root), a = terminal(root), b = terminal(root, { CLAUDE_CODE_SESSION_ID: "5f0c5f0c-0000-4000-8000-000000000002" }), wa = a.run("chat wait"), wb = b.run("chat wait"); await when(t, () => t.state().sessions.length === 2, a, b);
  t.say({ id: "m_lost", text: "one" }); const first = await Promise.race([wa.then(() => a), wb.then(() => b)]); first.p.kill("SIGKILL"); await when(t, () => ended(t, "m_lost")); assert.match(ended(t, "m_lost")!.says!, /closed before it answered/);
  t.say({ id: "m_then", text: "two" }); assert.match((await (first === a ? wb : wa)).text, /two/);
});
test("a terminal that is slow to join: the page says nobody is there and what waits, and it goes to the terminal when it comes", async () => {
  const root = withAgent(), t = start(root); t.set({ carrier: "joined" }); t.say({ id: "m_early", text: "said before" }); await new Promise((r) => setTimeout(r, 300));
  assert.equal(t.state().name, "No session"); assert.deepEqual(t.state().waiting, ["m_early"]); assert.equal(ended(t, "m_early"), undefined);
  const s = terminal(root); assert.match((await s.run("chat wait")).text, /said before/); await when(t, () => t.state().working === "m_early", s); assert.deepEqual(t.state().waiting, []);
});
