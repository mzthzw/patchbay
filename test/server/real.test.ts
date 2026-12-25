// Tries on a real account, played by a stand-in for one: nothing here reaches a vendor.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import type { Operation } from "../../src/catalogue/types.ts";
import type { Told } from "../../src/cli/types.ts";
import { hereFor, runCommand } from "../../src/cli/engine.ts";
import { scripted, type ModelPort } from "../../src/runtime/model.ts";
import type { Wire } from "../../src/runtime/wire.ts";
import { Accounts } from "../../src/server/account.ts";
import type { SignIns } from "../../src/server/signin.ts";
import { Tries } from "../../src/server/tries.ts";
import { repo } from "../help/repo.ts";

const TOKEN = "tok-planted-8Kq2vXw9Lr";
const NOTES = `patchbay: 1
name: call-notes
title: Call notes
job: Writes a note on a customer after a call.
instructions: Look the customer up first.
model: { id: claude-opus-5-6, through: anthropic }
starts:
  - { on: message }
platforms:
  - { id: hubspot, as: person, auth: oauth-code }
tools:
  - name: find_people
    use: Lists customers.
    input: {}
    steps:
      - { id: get, call: hubspot.contacts.list, with: { limit: 10 } }
    give: { first: "steps.get.results[0].id" }
  - name: add_note
    use: Writes a note.
    input:
      text: { type: text, about: What it says, required: true }
    steps:
      - { id: make, call: hubspot.notes.create, with: { associations: [], properties: { hs_note_body: "{input.text}", hs_timestamp: "2026-06-15T09:00:00Z" } } }
    give: { id: steps.make.id }
rules:
  ask: { create: never }
fronts:
  - { id: web }
host: { id: docker }
tests:
  - name: writes a note
    say: [Note that they called]
    script:
      - { use: add_note, with: { text: They called about the harbour order } }
      - { say: Done. }
    then:
      - { calls: hubspot.notes.create, times: 1 }
`;

async function real(to: "sandbox" | "live", yaml = NOTES, port?: ModelPort, files: Record<string, string> = {}) {
  const service = yaml.includes("as: service"), r = await repo({ "agents/call-notes/agent.yaml": yaml, ...files }), { shelf } = r.shop, seen: Wire[] = [], told: Told[] = [], notes = new Map<string, unknown>();
  const reply = (status: number, v?: unknown) => ({ status, headers: { "content-type": "application/json" }, body: v === undefined ? "" : JSON.stringify(v) });
  const line = () => ({ send: async (w: Wire, op: Operation) => {
    seen.push(w); const auth = w.headers.Authorization ?? w.headers.authorization; if (auth !== `Bearer ${TOKEN}`) return reply(401, { message: "no" });
    if (op.id === "hubspot.contacts.list") return reply(200, { results: [{ id: "7001", properties: { email: "tilda.moss@harbourtea.example" }, createdAt: "2026-06-01T09:00:00Z", updatedAt: "2026-06-01T09:00:00Z", archived: "no", harbourGrade: 4 }] });
    if (op.id === "hubspot.notes.create") { const id = String(9000 + notes.size); notes.set(id, JSON.parse(String(w.body))); return reply(201, { id, properties: {}, createdAt: "2026-06-01T09:00:00Z", updatedAt: "2026-06-01T09:00:00Z", archived: false }); }
    if (op.id === "hubspot.notes.delete") { const id = w.url.split("/").at(-1)!; return notes.delete(id) ? reply(204) : reply(404, { message: "not there" }); }
    return reply(404, { message: "no such address" });
  } });
  const signins = { list: () => [{ platform: "hubspot", state: "connected", to, account: "Northwind Office Supplies", whose: "person" }], missing: (uses: { as?: string }[], x: string) => (x === to && (service || uses.every((u) => u.as !== "service")) ? [] : ["hubspot"]), line, logins: (x: string) => ({ get: async (_: unknown, whose: unknown) => (x === to && (service || (whose as { person?: string }).person === "owner") ? { auth: shelf.platform("hubspot")!.auth.find((a) => a.kind === "oauth-code"), credential: { token: TOKEN }, as: "ana" } : undefined), secrets: () => [TOKEN] }) } as unknown as SignIns;
  const accounts = new Accounts({ home: r.home, root: r.root, shelf, signins, tell: (e) => { told.push(e); }, fresh: r.shop.fresh });
  const models = { portOf: async () => port ?? scripted([{ use: "find_people", with: {} }, { use: "add_note", with: { text: "They called about the harbour order" } }, { say: "Done, for tilda.moss@harbourtea.example." }]) } as never;
  /** As each command and each window has one of its own. */
  const another = () => new Tries({ root: r.root, shelf, models, signins, accounts, tell: (e) => { told.push(e); } }), tries = another(); r.shop.tries = tries; r.shop.accounts = accounts;
  return { ...r, signins, another, tries, accounts, seen, told, notes };
}

test("a sandbox: reads first, what the tests create, the proof of it, what was learned, and taking it out again", async () => {
  const w = await real("sandbox"), before = w.accounts.proof("call-notes"); assert.equal(before.every((p) => !p.proved.some((x) => x.level === "read" || x.level === "written")), true); assert.match(before[0]!.next!, /test/i);
  const { held } = await w.tries.hold("call-notes", "sandbox", { writes: true });
  assert.deepEqual(held.map((h) => [h.call, h.state]), [["hubspot.contacts.list", "read"], ["hubspot.notes.create", "written"]], JSON.stringify(held)); assert.equal(w.notes.size, 1);
  const rows = Object.fromEntries(w.accounts.proof("call-notes", w.tries.practised("call-notes")).map((p) => [p.call, p.proved.at(-1)!])); assert.equal(rows["hubspot.contacts.list"]!.level, "read"); assert.equal(rows["hubspot.notes.create"]!.level, "written"); assert.match(rows["hubspot.notes.create"]!.against!, /Northwind Office Supplies, a sandbox/);
  // Names and types are kept, and nothing that stood in the answer.
  const learned = readFileSync(join(w.home, "learned/hubspot.json"), "utf8"); assert.match(learned, /harbourGrade/); assert.match(learned, /"where":"result\.results\.\*\.archived"/); assert.doesNotMatch(learned, /tilda|7001|"4"/);
  assert.ok(w.shop.shelf.get("hubspot.contacts.list")!.result!.fields!.results!.items!.fields!.harbourGrade, "practice has the field from now on");
  const [made] = w.accounts.made("call-notes"); assert.equal(made!.to, "sandbox"); assert.ok(made!.take); const out = await w.tries.takeOut("call-notes", [made!.id]); assert.deepEqual(out.map((o) => o.ok), [true], JSON.stringify(out)); assert.equal(w.notes.size, 0); assert.ok(w.accounts.made("call-notes")[0]!.undone);
});
test("reads alone leave the account as it was", async () => {
  const w = await real("sandbox"), { held } = await w.tries.hold("call-notes", "sandbox"); assert.equal(w.notes.size, 0); assert.deepEqual(held.map((h) => h.state), ["read", "left"]); assert.ok(w.seen.every((x) => x.method === "GET"));
});
test("a live account: a change waits for a yes though the agent's own settings ask for none, and a no leaves it alone", async () => {
  const w = await real("live"); await w.tries.hold("call-notes", "live", { writes: true }); assert.equal(w.notes.size, 0);
  const first = await w.tries.say("call-notes", { text: "Note that they called", on: "live" }), [asks] = await w.tries.waiting("call-notes", first.conversation); assert.ok(asks, "it asks"); assert.equal(w.notes.size, 0);
  await w.tries.say("call-notes", { conversation: first.conversation, approve: asks!.id, yes: false }); assert.equal(w.notes.size, 0);
  const again = await w.tries.say("call-notes", { text: "Note that they called", on: "live" }), [ask2] = await w.tries.waiting("call-notes", again.conversation); await w.tries.say("call-notes", { conversation: again.conversation, approve: ask2!.id, yes: true }); assert.equal(w.notes.size, 1);
  // What the account answered is on this screen, and not on the disk.
  assert.match(JSON.stringify(w.tries.get("call-notes", again.run)), /harbour/); const dir = join(w.root, "agents/call-notes/.tries"), all = readdirSync(dir).map((f) => readFileSync(join(dir, f), "utf8")).join("\n"); assert.doesNotMatch(all, /tilda|7001/);
});
test("a live account: a tool that `watch` names goes without a yes only where the blueprint says always, and no other write does", async () => {
  for (const always of [false, true]) {
    const w = await real("live", `${NOTES.replace("as: person, auth: oauth-code", "as: service, auth: oauth-code")}watch: { tell: { who: Ops, where: { tool: add_note${always ? ", always: true" : ""} } } }\n`, scripted([{ use: "add_note", with: { text: "They called" } }, { model: "is down" }] as never));
    if (!always) { await assert.rejects(w.tries.say("call-notes", { text: "Note that they called", on: "live" }), /"add_note" waits for a yes, and nobody is there to give it/); continue; }
    const said = await w.tries.say("call-notes", { text: "Note that they called", on: "live" }), asks = await w.tries.waiting("call-notes", said.conversation);
    assert.equal(asks.length, 1, "the model's own write still asks"); assert.equal(w.notes.size, 0);
    await w.tries.say("call-notes", { conversation: said.conversation, approve: asks[0]!.id, yes: false });
    assert.deepEqual([...w.notes.values()].map((n) => /could not go on|no answer|did not answer|is down/i.test(JSON.stringify(n))), [true], JSON.stringify([...w.notes.values()]));
  }
});
test("nobody signed in, a coding agent on live, and --approve yes on live are all refused with what to do", async () => {
  const w = await real("sandbox"); await assert.rejects(w.tries.say("call-notes", { text: "Hello", on: "live" }), (e: { message: string; next?: string[] }) => /Nobody has signed in to the real account of HubSpot/.test(e.message));
  await assert.rejects(w.run("test call-notes --on live", "coding agent"), /tried by a person/); await assert.rejects(w.run("try call-notes hello --on live --approve yes"), /answered by itself/);
  const ok = await w.run("test call-notes --on sandbox --writes", "coding agent"); assert.equal(ok.ok, true); assert.match(ok.text, /2 of 2 calls held to the sandbox/);
  assert.match((await w.run("proof call-notes", "coding agent")).text, /written to a real account/); assert.match((await w.run("made call-notes", "coding agent")).text, /sandbox .*there/);
});
test("the token is in no file, event, answer or output", async () => {
  const w = await real("sandbox"); w.shop.signins = w.signins; const here = await hereFor(w.shop, { caller: "coding agent" }), out: unknown[] = [];
  const one = await here.call("hubspot.contacts.list", { limit: 5 }, { on: "sandbox" }); assert.match(JSON.stringify(one), /7001/); out.push(one);
  await assert.rejects(here.call("hubspot.contacts.list", {}, { on: "live" }), /only by a person/); await assert.rejects(here.call("hubspot.contacts.list", {}, { on: "sandbox", as: "ben@northwind.example" }), /whoever is signed in/);
  for (const c of ["test", "proof", "made"]) out.push(await runCommand(w.shop.commands.find((x) => x.name === c)!, { name: "call-notes", ...(c === "test" ? { on: "sandbox", writes: true } : {}) }, here));
  const said = await w.tries.say("call-notes", { text: "Note that they called", on: "sandbox" }); out.push(said, w.tries.get("call-notes", said.run)); assert.ok(w.seen.length > 3);
  assert.equal(JSON.stringify([out, w.told]).includes(TOKEN), false);
  const walk = (d: string): string[] => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isSymbolicLink() ? [] : f.isDirectory() ? walk(join(d, f.name)) : [join(d, f.name)])) : []); const files = walk(w.root); assert.ok(files.length > 4); for (const f of files) assert.equal(readFileSync(f, "utf8").includes(TOKEN), false, f);
});

const ONE_A_DAY = `patchbay: 1
name: notes
title: Notes
rules:
  - id: N-1
    says: Nobody writes more than one note in a day.
    on: hubspot.notes.create
    then: { do: limit, most: 1, of: calls, per: [person, day] }
`;
test("a limit for a day holds over every conversation and command on a real account, for a rule book's and for the agent's own", async () => {
  const add = { use: "add_note", with: { text: "They called" } }, own = `${NOTES}guards: { limits: [{ writes: 1, per: day }] }\n`, book = NOTES.replace("ask: { create: never }", "ask: { create: never }\n  books: [notes]");
  for (const yaml of [own, book]) {
    const w = await real("sandbox", yaml, undefined, { "rules/notes.yaml": ONE_A_DAY });
    await w.tries.plays("call-notes", [add], { on: "sandbox" }); assert.equal(w.notes.size, 1);
    const more = await w.another().plays("call-notes", [add], { on: "sandbox" }); assert.equal(w.notes.size, 1, "the second is over the limit"); assert.match(JSON.stringify(more.full.runs), /limit|more than one note/i);
    // Practice is a world of its own each time, and takes nothing from what is left there.
    for (let i = 0; i < 2; i++) assert.ok((await w.another().plays("call-notes", [add])).full.writes === 1);
  }
});
test("one tool is played on a sandbox, and on a live account it is refused with what to do instead", async () => {
  const w = await real("sandbox"), r = await w.run(["try", "call-notes", "--tool", "add_note", "--with", '{"text":"They called"}', "--on", "sandbox"]); assert.equal(r.ok ?? true, true, r.text); assert.equal(w.notes.size, 1);
  await assert.rejects(w.run(["try", "call-notes", "--tool", "add_note", "--with", '{"text":"They called"}', "--on", "live"]), /on practice or a sandbox/); await assert.rejects(w.run(["try", "call-notes", "--call", "hubspot.notes.create", "--on", "sandbox"]), /only tried on practice/); assert.equal(w.notes.size, 1);
});
test("money and changes are in the list of what was done, with why they stay, and nothing that stood in them", async () => {
  const w = await real("sandbox"), base = { run: "r", version: "v", at: "2026-06-15T09:00:00Z", agent: "call-notes", platform: "hubspot", on: "sandbox" as const };
  w.accounts.changed("call-notes", "sandbox", { ...base, id: "a", effect: "money", call: "stripe.refunds.create", what: "Refund of 20 GBP", cannot: "Money has moved. It is taken back in Stripe, by whoever looks after it there." });
  w.accounts.changed("call-notes", "sandbox", { ...base, id: "b", effect: "change", call: "hubspot.contacts.update", what: "Contact 7001", undo: { call: "hubspot.contacts.update", with: { phone: "0117 496 0000" }, says: "Put it back" } });
  const { text } = await w.run("made call-notes"); assert.match(text, /Refund of 20 GBP {2}done, and it stays so\. Money has moved/); assert.match(text, /Contact 7001 {2}done, and it stays so\. What stood there before is not kept here/); assert.doesNotMatch(JSON.stringify(w.accounts.made("call-notes")), /0117/);
  assert.deepEqual((await w.tries.takeOut("call-notes", ["a", "b"])).map((x) => x.ok), [false, false]);
});
