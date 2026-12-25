import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { joined } from "../../src/talk/carriers/joined.ts";
import { logAt } from "../../src/talk/log.ts";
import { talkRoutes } from "../../src/talk/routes.ts";
import { sessionsAt } from "../../src/talk/sessions.ts";
import { Talk, type TalkOptions, type Told } from "../../src/talk/talk.ts";
import type { Carrier, EntryOf, Kind } from "../../src/talk/types.ts";
import { blueprint, change, clear, played, repo, until, withAgent, type Played } from "./help.ts";
const talks: Talk[] = []; after(async () => { for (const t of talks) await t.close(); clear(); });
const make = (root: string, carriers: Partial<Record<Kind, Carrier>>, more: Partial<TalkOptions> = {}) => { const t = new Talk({ root, carriers, every: 20, ...more }); talks.push(t); return t; };
const ended = (t: Talk, set: string) => t.log.all().find((e): e is EntryOf<"ended"> => e.type === "ended" && e.set === set);
const says = (t: Talk) => t.log.all().filter((e): e is EntryOf<"said"> => e.type === "said").map((e) => `${e.by}: ${e.text}`);

test("a message is answered, what it changed belongs to it, and one undo takes it back", async () => {
  const root = withAgent(), t = make(root, { none: played("none", () => [{ type: "looked", says: "Reading" }, () => { change(root, { title: "Late payers" }); change(root, { rules: { ask: { send: "never" } } }); }, { type: "said", text: "Both are changed." }]) });
  t.say({ id: "m_one1", text: "Call it Late payers" }); await until(() => ended(t, "m_one1"));
  assert.deepEqual(says(t), ["person: Call it Late payers", "agent: Both are changed."]); assert.equal(t.log.all().filter((e) => e.type === "changed" && e.set === "m_one1").length, 2);
  t.undo("m_one1"); assert.equal(blueprint(root).title, "Invoice chaser"); assert.equal(blueprint(root).rules.ask.send, "always"); assert.throws(() => t.undo("m_one1"), /already/);
});
test("messages are answered one at a time, in order, and one sent twice is one", async () => {
  let at = 0, most = 0; const c = played("none", (m) => [async () => { most = Math.max(most, ++at); await new Promise((r) => setTimeout(r, 15)); at--; }, { type: "said", text: m.text.toUpperCase() }]), t = make(repo(), { none: c });
  for (const x of ["a", "b", "c"]) t.say({ id: `m_seq${x}`, text: x }); t.say({ id: "m_seqa", text: "a" });
  await until(() => ended(t, "m_seqc")); assert.equal(most, 1); assert.deepEqual(says(t).filter((x) => x.startsWith("agent")), ["agent: A", "agent: B", "agent: C"]); assert.equal(c.got.length, 3);
});
test("stop works at once: nothing more is said or done, and what was changed before stays whole", async () => {
  const root = withAgent(), t = make(root, { none: played("none", () => [() => { change(root, { title: "One" }); }, ...Array.from({ length: 200 }, (): Played => ({ type: "text", text: "x" })), () => { change(root, { title: "Two" }); }, { type: "said", text: "Done" }], {}, 3) });
  t.say({ id: "m_stop", text: "go" }); await until(() => blueprint(root).title === "One"); const at = performance.now(); await t.stop();
  assert.ok(performance.now() - at < 200); assert.equal(ended(t, "m_stop")?.how, "stopped"); await new Promise((r) => setTimeout(r, 60)); assert.equal(blueprint(root).title, "One"); assert.ok(!says(t).includes("agent: Done"));
  t.undo("m_stop"); assert.equal(blueprint(root).title, "Invoice chaser");
});
test("the day's limit stops what costs, and only a person raises it", async () => {
  const t = make(repo(), { model: played("model", () => [{ type: "said", text: "ok" }], { cost: { usd: 3 } }) });
  await t.look(); for (const i of [1, 2, 3]) t.say({ id: `m_cost${i}`, text: "x" }); await until(() => ended(t, "m_cost3"));
  assert.equal(ended(t, "m_cost2")!.how, "done"); assert.equal(ended(t, "m_cost3")!.how, "limit"); assert.match(ended(t, "m_cost3")!.says!, /limit of \$5/); assert.equal(t.spent(), 6);
  t.set({ limit: 10 }); t.say({ id: "m_cost4", text: "x" }); await until(() => ended(t, "m_cost4")); assert.equal(ended(t, "m_cost4")!.how, "done"); assert.throws(() => t.set({ limit: Number.NaN })); assert.throws(() => t.set({ limit: -1 }));
});
test("yesterday's cost is not today's", () => { const root = repo(); let now = new Date(2026, 5, 1, 12).getTime(); const log = logAt(root, { now: () => now }); log.add({ type: "ended", set: "m", how: "done", cost: { usd: 4 } }); const t = make(root, {}, { log, now: () => now }); assert.equal(t.spent(), 4); now += 86_400_000; assert.equal(t.spent(), 0); });
test("the order is: a session that has joined, one started here, a model, nobody", async () => {
  const root = repo(), s = sessionsAt(root), t = make(root, { joined: joined({ log: logAt(root), sessions: s, root }), started: { ...played("started", () => []), open: async () => ({ kind: "started", name: "x", ready: false }) }, model: played("model", () => []), none: played("none", () => []) });
  await t.look(); assert.equal(t.state().carrier, "model"); s.beat({ id: "s_9", name: "Claude Code", how: "wait", free: true, since: 1 }); await t.look(); assert.equal(t.state().carrier, "joined"); assert.equal(t.state().name, "Claude Code in the terminal");
});
test("when the session goes the message waits, until it is back or a person hands it on", async () => {
  const root = repo(), s = sessionsAt(root), none = played("none", () => [{ type: "said", text: "from the guide" }]), t = make(root, { joined: joined({ log: logAt(root), sessions: s, root }), none });
  s.beat({ id: "s_9", name: "Claude Code", how: "wait", free: true, since: 1 }); await t.look(); s.gone("s_9"); await t.look();
  t.say({ id: "m_wait", text: "hello" }); await new Promise((r) => setTimeout(r, 60)); assert.deepEqual(t.state().waiting, ["m_wait"]); assert.equal(t.state().name, "No session"); assert.equal(none.got.length, 0);
  t.pass("m_wait", "none"); await until(() => ended(t, "m_wait")); assert.equal(none.got.length, 1); assert.equal(t.state().carrier, "none");
});
test("a restart goes on with what was waiting, and says so of what was cut off", async () => {
  const root = repo(), log = logAt(root), said = (id: string) => log.add({ type: "said", id, by: "person", side: "page", text: id, to: "none" }); said("m_cut1"); said("m_new1"); sessionsAt(root).take("m_cut1");
  const t = make(root, { none: played("none", () => [{ type: "said", text: "yes" }]) }); await until(() => ended(t, "m_new1")); assert.equal(ended(t, "m_cut1")!.how, "failed"); assert.match(ended(t, "m_cut1")!.says!, /closed while/); assert.equal(ended(t, "m_new1")!.how, "done");
});
test("a carrier that throws is an answer that failed, and the next message goes on", async () => {
  let n = 0; const t = make(repo(), { none: { kind: "none", open: async () => ({ kind: "none", name: "", ready: true }), close: async () => {}, send: async () => { if (!n++) throw new Error("secret inside"); return { how: "done" }; } } });
  t.say({ id: "m_bad1", text: "a" }); t.say({ id: "m_good", text: "b" }); await until(() => ended(t, "m_good")); assert.equal(ended(t, "m_bad1")!.how, "failed"); assert.ok(!JSON.stringify(t.log.all()).includes("secret inside"));
});
test("two pages open at once are told the same, and one that comes back is told what it missed", async () => {
  const root = repo(), t = make(root, { none: played("none", () => [{ type: "text", text: "he" }, { type: "text", text: "llo" }, { type: "said", text: "hello" }]) }), routes = talkRoutes(t);
  const server = createServer((q, r) => { if (!routes(q, r)) r.writeHead(404).end(); }).listen(0, "127.0.0.1"); await new Promise((y) => server.once("listening", y)); const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, stop = new AbortController();
  const listen = async (q: string, into: string[]) => { const r = await fetch(`${at}/api/talk/events${q}`, { signal: stop.signal }), d = new TextDecoder(); try { for await (const c of r.body!) into.push(d.decode(c as Uint8Array)); } catch { /* Closed. */ } };
  const A: string[] = [], B: string[] = [], C: string[] = []; void listen("", A); void listen("", B); await until(() => A.length && B.length);
  const post = (p: string, b: unknown) => fetch(`${at}/api/talk/${p}`, { method: "POST", body: JSON.stringify(b) }).then(async (r) => ({ status: r.status, body: await r.json() as any }));
  assert.deepEqual((await post("say", { id: "m_http", text: "hi", page: { at: "/a/x/job" } })).body, { id: "m_http" }); await until(() => A.join("").includes('"type":"ended"') && B.join("").includes('"type":"ended"'));
  const entries = (x: string[]) => x.join("").split("\n").filter((l) => l.startsWith("data: ") && l.includes('"n":')); assert.deepEqual(entries(A), entries(B)); assert.ok(A.join("").includes('"text":"llo"'));
  void listen("?after=1", C); await until(() => entries(C).length); assert.deepEqual(entries(C), entries(A).slice(1));
  assert.equal((await post("undo", { set: "m_http" })).status, 400); assert.equal((await post("nothing", {})).status, 404); assert.equal((await fetch(`${at}/api/talk/say`, { method: "POST", body: "{" })).status, 400); assert.equal((await fetch(`${at}/api/other`)).status, 404);
  const g = await (await fetch(`${at}/api/talk`)).json() as any; assert.equal(g.entries.length, t.log.all().length); assert.equal(g.state.carrier, "none");
  stop.abort(); server.close();
});
test("with no page and nothing being answered it does not look, and a page that comes is told at once how things stand", async () => {
  const root = repo(); let looks = 0; const c = played("none", () => []), open = c.open; c.open = () => { looks++; return open(); };
  const t = new Talk({ root, every: 5, carriers: { none: c } }); await new Promise((r) => setTimeout(r, 80)); assert.equal(looks, 0);
  const told: Told[] = [], off = t.on((x) => told.push(x), true); assert.equal(looks, 1); await until(() => looks > 2 && told.length); off(); await new Promise((r) => setTimeout(r, 30)); const n = looks; await new Promise((r) => setTimeout(r, 80)); assert.equal(looks, n); await t.close();
});
