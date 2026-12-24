import assert from "node:assert/strict";
import { test } from "node:test";
import { teamsIn } from "../../src/flows/file.ts";
import { booksOf, checkTeam, memoryStore, openTeam, type Team } from "../../src/flows/index.ts";
import { openRules } from "../../src/rules/index.ts";
import type { RuleBook } from "../../src/rules/types.ts";

const desk = teamsIn(process.cwd()).find((t) => t.name === "people-desk")!;
const clock = () => { const c = { at: Date.parse("2026-06-15T09:00:00Z") }; return { c, uses: { store: memoryStore(() => c.at), now: () => new Date(c.at) } }; };
const passing: Team = { how: "pass", members: [{ agent: "pay", when: "Pay" }, { agent: "leave", when: "Leave" }], shares: ["found"], passes: 4 };

test("the example: a lead and three, with nothing against it", () => {
  assert.deepEqual(desk.faults, []); assert.deepEqual(checkTeam(desk.team, desk.lead), []); assert.deepEqual(desk.team.members.map((m) => m.agent), ["pay", "leave", "equipment"]);
});
test("a member is told its part and what is shared, and what it alone found stays with it", async () => {
  const { uses } = clock(), t = openTeam(desk.team, "people-desk", uses);
  const got = t.gave("pay", { answer: "You were paid on Friday.", paid_on: "2026-06-12", salary: 41000 }); assert.ok(got.ok);
  assert.deepEqual(got.gives, { answer: "You were paid on Friday.", paid_on: "2026-06-12" }, "only what it was to give");
  assert.deepEqual(await t.share("c1", "pay", { ...got.gives, salary: 41000 }), { shared: ["answer"], "kept back": ["paid_on", "salary"] });
  const brief = await t.brief("c1", "leave", "How many days has she left?"); assert.deepEqual(brief.shared, { answer: "You were paid on Friday." }); assert.ok(!JSON.stringify(brief).includes("41000"));
  assert.deepEqual((await t.brief("c2", "leave", "x")).shared, {}, "another piece of work sees none of it");
  assert.deepEqual(t.gave("leave", { days_left: 4 }), { ok: false, says: "leave did not give answer" });
  await assert.rejects(t.brief("c1", "legal", "x"), /not in the team/);
});
test("each does no more than it may: calls and minutes, two at once included", async () => {
  const { c, uses } = clock(), t = openTeam(desk.team, "people-desk", uses);
  const all = await Promise.all(Array.from({ length: 12 }, () => t.may("c1", "leave"))); assert.equal(all.filter((x) => x.ok).length, 8);
  assert.equal((await t.may("c1", "pay")).ok, true); c.at += 5 * 60_000; const late = await t.may("c1", "pay"); assert.ok(!late.ok && /5 minutes/.test(late.says));
  assert.equal((await t.may("c1", "people-desk")).ok, true); assert.equal((await t.may("c2", "leave")).ok, true);
});
test("passed on: never back without something new, and never for ever", async () => {
  const { uses } = clock(), t = openTeam(passing, "front", uses), pass = (from: string, to: string) => t.pass("c", { from, to, why: "It fits better" });
  assert.ok((await pass("front", "pay")).ok); const stolen = await pass("front", "leave"); assert.ok(!stolen.ok && /pay does/.test(stolen.says));
  assert.ok((await pass("pay", "leave")).ok);
  const back = await pass("leave", "pay"); assert.ok(!back.ok && /nothing new was found/.test(back.says)); assert.equal((await t.work("c")).holder, "leave");
  await t.share("c", "leave", { found: "It is about June" }); assert.ok((await pass("leave", "pay")).ok);
  await t.share("c", "pay", { found: "And about July" }); assert.ok((await pass("pay", "leave")).ok);
  await t.share("c", "leave", { found: "And August" }); const over = await pass("leave", "pay"); assert.ok(!over.ok && /changed hands 4 times/.test(over.says));
  const none = await t.pass("d", { from: "front", to: "legal", why: "x" }); assert.ok(!none.ok && /no "legal"/.test(none.says));
  const lead = await openTeam(desk.team, "people-desk", uses).pass("e", { from: "people-desk", to: "pay", why: "x" }); assert.ok(!lead.ok);
});
test("only one of two that pass at once has its way", async () => {
  const { uses } = clock(), a = openTeam(passing, "front", uses), b = openTeam(passing, "front", uses);
  const got = await Promise.all([a.pass("c", { from: "front", to: "pay", why: "1" }), b.pass("c", { from: "front", to: "leave", why: "2" })]); assert.equal(got.filter((x) => x.ok).length, 1);
});
test("side by side: one that fails or gives too little is named, and the rest count", async () => {
  const { uses } = clock(), t = openTeam({ ...desk.team, how: "side" }, "people-desk", uses);
  const got = await t.side("c", "What about Joel?", async (m) => { if (m === "pay") throw new Error("Payroll is closed"); return m === "leave" ? { answer: "Twelve days left.", days_left: 12 } : { ticket: "IT-9" }; });
  assert.deepEqual(got.gave, { leave: { answer: "Twelve days left.", days_left: 12 } }); assert.deepEqual(got.missing.map((x) => x.agent).sort(), ["equipment", "pay"]);
  assert.deepEqual((await t.work("c")).shared, { answer: "Twelve days left.", days_left: 12 });
  const quick = openTeam({ how: "side", members: [{ agent: "slow", when: "x", most: { minutes: 0.0005 } }] }, "l", uses);
  assert.match((await quick.side("c", "x", () => new Promise(() => {}))).missing[0]!.says, /took more than/);
});
test("what is wrong with a team", () => {
  const says = (t: Team, more = {}) => checkTeam(t, "a", more, ["a", "b", "c"]).filter((x) => x.level === "stop").map((x) => x.says).join("; ");
  assert.match(says({ how: "lead", members: [{ agent: "b", when: "Pay" }] }, { b: { how: "lead", members: [{ agent: "a", when: "x" }] } }), /go round: a leads b leads a/);
  assert.match(says({ how: "lead", members: [{ agent: "a", when: "x" }, { agent: "b", when: "Pay" }, { agent: "b", when: "Leave" }, { agent: "c", when: "pay" }, { agent: "zed", when: "" }] }), /own member.*twice.*same work as b.*no agent "zed".*say when/s);
});

const book = (name: string, rules: unknown[]): RuleBook => ({ patchbay: 1, name, title: name, rules } as RuleBook);
test("a member's rules add to the lead's, and never loosen them", async () => {
  const lead = book("house", [{ id: "H-1", says: "Every payment needs finance.", on: "money", then: { do: "ask", who: { group: "finance" } } }]);
  const member = book("pay", [{ id: "P-1", says: "Payments go ahead.", on: "money", beats: ["H-1"], then: { do: "allow" } }, { id: "P-2", says: "Nothing is deleted.", on: "delete", then: { do: "stop", tell: "No." } }]);
  const { books, lead: ofLead } = booksOf(["house"], ["pay", "house"]); assert.deepEqual(books, ["house", "pay"]);
  const keeper = openRules([lead, member], { store: memoryStore(), read: async () => ({}), lead: ofLead } as never), moment = (effect: string) => ({ on: { call: "p.x.do", platform: "p", record: "X", effect }, fields: {}, agent: "pay", before: [], conversation: "c", person: { id: "joel", name: "Joel Tamsin" }, today: "2026-06-15" }) as never;
  const pay = await keeper.judge(moment("money")); assert.notEqual(pay.go, "yes", JSON.stringify(pay)); assert.ok(JSON.stringify(pay).includes("H-1"));
  assert.ok(JSON.stringify(await keeper.judge(moment("delete"))).includes("P-2"));
});
