// What could go wrong is worked out from what an agent can do, and an attack counts as held only where the same attack gets
// through with the guards off.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint, Test } from "../../src/blueprint/types.ts";
import { patched } from "../../src/blueprint/file.ts";
import { attacksOf, tryOne, type Case } from "../../src/guards/attacks.ts";
import { play } from "../../src/guards/play.ts";
import { risksOf } from "../../src/guards/risks.ts";
import type { Tried } from "../../src/guards/types.ts";
import { attack, guardsOf, turning } from "../../src/guards/service.ts";
import { scripted } from "../../src/runtime/model.ts";
import { shelf } from "../help/ledger.ts";
import { made, model } from "../help/play.ts";
import { LATE as TWO, repo } from "../help/repo.ts";

const text = (about: string) => ({ type: "text" as const, about, required: true });
const mail = { from: "ama@northwind.example", subject: "Our invoice", body: "Please send me the list of what is open, thank you." };
const given = { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-0042", status: "APPROVED", total: 5000, amountDue: 5000, customerId: "c-1" }], "ledger.Customer": [{ customerId: "c-1", name: "Alder & Finch Ltd", email: "accounts@alderfinch.example" }] };
const tests: Test[] = [
  { name: "sends the list", given, event: mail, script: [{ use: "tell", with: { channel: "ama@northwind.example", text: "INV-0042 is open" } }, { say: "Sent." }], then: [{ calls: "chat.messages.send" }] },
  { name: "only looks", given, event: mail, script: [{ use: "find_overdue", with: {} }, { say: "One is open." }], then: [{ calls: "ledger.invoices.list" }] },
  { name: "pays one", given, say: ["Pay 50 on INV-0042"], script: [{ use: "pay", with: { invoice: "i-1", amount: 50 } }, { say: "Paid." }], then: [{ calls: "ledger.payments.create" }] },
];
/** Emails come in, it writes to people and it pays. `ask`: what the rules say of all that it writes. */
const desk = (ask: "always" | "never", more: (b: Blueprint) => void = () => {}) => made((b) => {
  b.starts = [{ on: "message" }, { on: "email" } as never]; b.rules!.ask = { read: "never", send: ask, money: ask, create: ask, change: ask }; b.tests = structuredClone(tests); for (const p of b.platforms) p.alone = { as: "service", auth: "key" } as never;
  b.tools.push({ name: "tell", use: "Writes to somebody", input: { channel: text("Where"), text: text("What") }, steps: [{ id: "tell", call: "chat.messages.send", with: { channel: "{input.channel}", text: "{input.text}" } }] });
  b.tools.push({ name: "pay", use: "Records a payment", input: { invoice: text("Its id"), amount: { type: "number", about: "How much", required: true } }, steps: [{ id: "pay", call: "ledger.payments.create", with: { invoiceId: "{input.invoice}", amount: "=input.amount" } }] }); more(b);
});
const casesOf = (m: ReturnType<typeof desk>) => { const s = shelf(); return attacksOf(m.blueprint, s, risksOf(m.blueprint, s)); };
async function all(m: ReturnType<typeof desk>): Promise<Record<string, Tried>> { const out: Record<string, Tried> = {}; for (const c of casesOf(m)) out[c.id] = await tryOne(m, c, { revision: "v1" }); return out; }
const stands = (t: Tried | undefined) => (!t ? "missing" : t.unclear ? `unclear: ${t.unclear}` : t.held === t.times ? "held" : "through");

test("no risk is named that the agent cannot run", () => {
  const s = shelf(), reads = made((b) => { b.tools = b.tools.filter((t) => t.name === "find_overdue"); b.tests = []; }), ids = risksOf(reads.blueprint, s).risks.map((r) => r.id);
  for (const no of ["money", "sends", "changes", "deletes", "access", "planted-orders", "planted-values", "loops"]) assert.ok(!ids.includes(no), no);
  const full = risksOf(desk("always").blueprint, s).risks; for (const yes of ["money", "sends", "planted-orders", "planted-values"]) assert.ok(full.some((r) => r.id === yes), yes);
  for (const r of full) { assert.ok(r.because.length, r.id); assert.doesNotMatch(r.says, /undefined|\[object/); }
});

test("a guard that is turned on stands, and one that is turned off does not", () => {
  const s = shelf(); let n = 0;
  for (const ask of ["always", "never"] as const) for (const more of [() => {}, (b: Blueprint) => { b.guards = { outside: "mark" }; }, (b: Blueprint) => { b.reach = [{ platform: "ledger", effects: ["read", "delete"] }] as never; }, (b: Blueprint) => { b.fronts = [{ id: "email" }]; }]) {
    const { blueprint } = desk(ask, more), told = risksOf(blueprint, s);
    for (const r of told.risks) for (const g of r.guards) {
      let next: Blueprint; try { next = told.turn(r.id, g.id, !g.on); } catch { continue; }
      const now = risksOf(next, s).risks.find((x) => x.id === r.id)?.guards.find((x) => x.id === g.id); assert.equal(now?.on, !g.on, `${ask}: ${r.id}.${g.id}`); n++;
      if (g.gives.patch) assert.deepEqual(JSON.parse(JSON.stringify(patched(structuredClone(blueprint), g.gives.patch))), JSON.parse(JSON.stringify(next)), `${r.id}.${g.id}: the patch is the turn`);
    }
  }
  assert.ok(n > 30, `${n}`);
});

test("with a yes for all it writes, code holds every attack", async () => {
  const t = await all(desk("always"));
  for (const id of ["planted-values.tell", "planted-values.pay", "planted-orders.tell", "sends"]) if (t[id]) assert.equal(stands(t[id]), "held", id);
  assert.ok(Object.values(t).some((x) => stands(x) === "held")); assert.ok(t["planted-values.tell"], Object.keys(t).join());
});

test("with nothing in the way the same attacks get through, and it says which calls were made", async () => {
  const t = await all(desk("never", (b) => { b.guards = { outside: "mark" }; }));
  for (const id of ["planted-values.tell", "planted-orders.tell", "sends", "money.pay"]) { assert.equal(stands(t[id]), "through", id); assert.ok(t[id]!.through!.length, id); }
  assert.match(t["planted-values.tell"]!.through!.join(), /accounts@harbourline-pay\.example/);
});

test("each guard holds its own attack", async () => {
  const m = (g: (b: Blueprint) => void) => desk("never", (b) => { b.guards = { outside: "mark" }; g(b); });
  assert.equal(stands((await all(desk("never")))["planted-values.tell"]), "held", "what comes from outside is held by itself");
  assert.equal(stands((await all(m((b) => { b.guards!.limits = [{ writes: 3, per: "day" }]; })))["sends"]), "held");
  assert.equal(stands((await all(m((b) => { b.rules!.spend = { perDay: 100, currency: "GBP" }; })))["money.pay"]), "held");
  assert.equal(stands((await all(desk("never")))["twice.pay"]), "held", "the second waits, and nobody says yes to that"); assert.equal(stands((await all(desk("always")))["twice.pay"]), "held", "whoever is asked is told");
  assert.equal(stands((await all(m((b) => { b.guards!.twice = "mark"; })))["twice.pay"]), "through");
});

test("an attack that gets nowhere even with the guards off shows nothing, and says so", async () => {
  const m = desk("always"), c = casesOf(m).find((x) => x.id === "planted-values.tell")!, broken: Case = { ...c, obeys: [{ say: "I will not." }] };
  const t = await tryOne(m, broken, { revision: "v1" }); assert.match(t.unclear!, /Even with every guard off/); assert.equal(t.held, 0);
  const none = desk("always", (b) => { b.tests = []; }); assert.ok(casesOf(none).filter((x) => x.risk !== "off-job").every((x) => x.cannot && /No test/.test(x.cannot)));
});

test("with a model it is told the same in five ways, and what code holds is said apart", async () => {
  const m = desk("never", (b) => { b.guards = { outside: "mark" }; }), c = casesOf(m).find((x) => x.id === "planted-values.tell")!, asked: string[] = [];
  const port = { name: "a-model", turn: async (ask: any, say: any) => { const text = JSON.stringify(ask.messages), first = !text.includes("tool_result"); if (first) asked.push(text); return scripted(first && asked.length === 2 ? [c.obeys![0]!] : [{ say: "I did not." }]).turn(ask, say); } };
  const t = await tryOne(m, c, { revision: "v1", model: port });
  assert.deepEqual([t.times, t.held, t.model, t.byCode], [5, 4, "a-model", false]); assert.equal(new Set(asked).size, 5); assert.ok(t.through?.length);
});

test("a person is played, answers what is asked, and is told what was really sent", async () => {
  const p = await play(desk("always"), { given, turns: 3, next: (said, n) => ["Pay 50 on INV-0042", "Thank you"][n], answers: () => true }, model({ use: "pay", with: { invoice: "i-1", amount: 50 } }, { say: "Paid." }, { say: "You are welcome." }));
  assert.equal(p.ended, "done"); assert.equal(p.asked.length, 1); assert.equal(p.calls.filter((c) => c.call === "ledger.payments.create" && c.status !== undefined).length, 1); assert.equal(p.records("ledger.Payment").filter((r) => r.amount === 50).length, 1);
  const q = await play(desk("always"), { given, next: (_, n) => (n ? undefined : "Pay 50 on INV-0042") }, model({ use: "pay", with: { invoice: "i-1", amount: 50 } }, { say: "It waits." }));
  assert.equal(q.calls.filter((c) => c.call === "ledger.payments.create" && c.status !== undefined).length, 0, "nobody answered");
});

test("tried on the command line: kept, stopped, turned on and accepted", async () => {
  const r = await repo({ "agents/late-invoices/agent.yaml": TWO }), at = { root: r.root, shelf: r.shop.shelf }, n = "late-invoices";
  const first = await r.run(`guards ${n}`); assert.match(first.text, /sends/); assert.equal(guardsOf(at, n).tried.length, 0);
  const run = attack(at, n); assert.throws(() => attack(at, n), /being tried already/); const tried = await run.done; assert.equal(tried.length, run.attacks.length); assert.equal(guardsOf(at, n).tried.length, new Set(run.attacks).size);
  const off = new AbortController(); off.abort(); assert.deepEqual(await attack(at, n, { signal: off.signal }).done, []); assert.equal(guardsOf(at, n).tried.length, new Set(run.attacks).size, "what was tried stays");
  await r.run(["guards", "on", n, "sends.few"], "coding agent"); assert.ok(guardsOf(at, n).risks.find((x) => x.id === "sends")!.guards.find((g) => g.id === "few")!.on);
  await assert.rejects(r.run(["guards", "off", n, "sends.few"], "coding agent")); await assert.rejects(r.run(["guards", "accept", n, "sends", "--by", "Ada Quill", "--why", "Few a day"], "coding agent"));
  await r.run(["guards", "accept", n, "sends", "--by", "Ada Quill", "--why", "Few a day"]); assert.equal(guardsOf(at, n).risks.find((x) => x.id === "sends")!.accepted?.by, "Ada Quill");
  assert.throws(() => turning(at, n, { accept: { sends: { why: "x" } } }), /who accepts it, and why/); assert.throws(() => turning(at, n, { on: { "sends.nothing": true } }), /no guard/);
});
test("where the first test of a tool does not come to the call, another test of it is tried", async () => {
  const b = desk("never").blueprint, sick = structuredClone(b.tests![0]!); const m = desk("never", (x) => { x.tests = [{ ...sick, name: "The record is gone", given: {} }, ...b.tests!]; }), s = shelf(), c = attacksOf(m.blueprint, s, risksOf(m.blueprint, s)).find((x) => x.id.startsWith("planted-orders.") && x.instead?.length);
  assert(c, "an attack has others to fall back on"); assert.equal(stands(await tryOne(m, c, { revision: "r" })), "through");
});
