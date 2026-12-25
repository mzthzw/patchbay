import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { patched } from "../../src/blueprint/file.ts";
import type { Blueprint, Test, Tool } from "../../src/blueprint/types.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import type { RunFull, RunStep } from "../../src/runtime/run.ts";
import { forbid, mayDo, type Line } from "../../src/basic/may.ts";
import { tell } from "../../src/basic/sentences.ts";
import { came, deeds, letter, missed, print, seen, wrongs } from "../../src/basic/tries.ts";
import { partsIn, text, type Act, type Known } from "../../src/basic/types.ts";
import { technical } from "../../src/basic/words.ts";

const f = JSON.parse(readFileSync(new URL("./sixty.json", import.meta.url), "utf8")) as { names: Record<string, string>; ops: Record<string, Act>; made: { id: string; from: string; b: Blueprint }[] };
const k: Known = { call: (id) => f.ops[id], platform: (id) => f.names[id] };
const OPS: Record<string, Act> = { "xero.invoices.list": { id: "xero.invoices.list", title: "List invoices", record: "Invoice", effect: "read" }, "gmail.messages.send": { id: "gmail.messages.send", title: "Send a message", record: "Message", effect: "send" }, "stripe.refunds.create": { id: "stripe.refunds.create", title: "Create a refund", record: "Refund", effect: "money" } };
const k2: Known = { call: (id) => OPS[id], platform: (id) => ({ xero: "Xero", gmail: "Gmail", stripe: "Stripe" })[id] };
const tool = (name: string, call: string, more: Partial<Tool> = {}): Tool => ({ name, use: "", input: {}, steps: [{ id: "it", call }], ...more });
const small = (more: Partial<Blueprint> = {}): Blueprint => ({ ...f.made[0]!.b, name: "small", flows: [], knowledge: [], guards: {}, starts: [{ on: "message" }], platforms: [{ id: "xero", as: "person", auth: "key" }, { id: "gmail", as: "person", auth: "key" }, { id: "stripe", as: "person", auth: "key" }], tools: [tool("list_invoices", "xero.invoices.list"), tool("send_mail", "gmail.messages.send", { ask: "always" }), tool("pay_back", "stripe.refunds.create", { input: { amount: { type: "number", about: "How much" } }, ask: { over: 250, field: "input.amount", currency: "GBP" } })], rules: { ask: {} }, reach: [], tests: [], ...more }) as unknown as Blueprint;
const all = (m: { own: Line[]; asks: Line[]; never: Line[] }) => [...m.own, ...m.asks, ...m.never];

test("every thing it can do stands in one list, and nothing twice", () => {
  for (const { id, b } of f.made) {
    const said = tell(b, k), m = mayDo(b, k, [], said), rows = all(m), ids = [...rows, ...m.bounds, ...(m.who ? [m.who] : [])].flatMap((l) => partsIn(l).filter((p) => p.edit).map((p) => p.id));
    assert.equal(new Set(ids).size, ids.length, `${id}: ${ids.filter((x, i) => ids.indexOf(x) !== i)}`); assert.equal(new Set(rows.map((r) => r.id)).size, rows.length, id);
    const told = new Set(rows.flatMap((r) => r.tells ?? [])); for (const s of said) if (s.about === "reads" || s.about === "does" && !s.id.startsWith("reach")) for (const t of s.tells ?? []) assert.ok(told.has(t), `${id}: ${t} is in no list`);
  }
});
test("nothing on the page speaks of insides", () => {
  const bad: string[] = [];
  for (const { id, b } of f.made) { const m = mayDo(b, k); for (const l of all(m)) for (const bits of [l.bits, ...l.shows]) { const s = bits.filter((x) => typeof x === "string" || "id" in x && !x.own && !x.platform).map((x) => typeof x === "string" ? x : (x as { says: string }).says).join("").replace(/“[^”]*”/g, ""); if (technical(s).length || /undefined|\(\)/.test(s)) bad.push(`${id}: ${s}`); } }
  assert.deepEqual(bad, []);
});
test("an amount is shown from both sides of the line", () => {
  const m = mayDo(small(), k2), line = m.asks.concat(m.own).find((l) => /Stripe/.test(text(l)))!, says = line.shows.map((bits) => text({ bits })).join(" ");
  assert.match(says, /£150 goes by itself\. One of £400 waits for a yes/);
  // The words that say what it does offer the same choices as those that say whether it asks.
  for (const p of partsIn(line)) if (p.edit?.kind === "one") assert.ok(p.edit.options.some((o) => o.id === (p.edit as { value: unknown }).value), p.id);
});
test("a rule of the company stands at what it watches, in the company's words", () => {
  const books = [{ name: "house", title: "House rules", about: "", rules: [{ id: "R1", says: "No customer hears from us twice in one week.", on: "send", then: { do: "ask" } }] }] as unknown as RuleBook[];
  const has = (b: Blueprint) => all(mayDo(b, k2, books)).filter((l) => l.shows.some((x) => /twice in one week/.test(text({ bits: x })))).map(text);
  assert.equal(has(small()).length, 0); const on = has(small({ rules: { ask: {}, books: ["house"] } as Blueprint["rules"] })); assert.equal(on.length, 1); assert.match(on[0]!, /Gmail/);
});
test("one more thing it must never do is written down once", () => {
  const b = small(), p = forbid(b, "  Write to a customer   after six ")!, after = patched(b, p) as Blueprint; assert.deepEqual(after.rules.never, ["Write to a customer after six"]);
  assert.equal(forbid(after, "write to a customer after six"), null); assert.equal(forbid(b, " "), null); const line = mayDo(after, k2).never.find((l) => /after six/.test(text(l)))!; assert.equal(line.held, "told");
});
test("a name of somebody's own is told without a bracket, and what it comes to is kept for when it is opened", () => {
  const b = small({ tools: [tool("chase_late_payers", "gmail.messages.send")] }), s = tell(b, k2).find((x) => x.about === "does")!, p = partsIn(s).find((x) => x.means);
  assert.doesNotMatch(text(s), /\(/); assert.ok(p, text(s)); assert.match(p.means!, /^sends /);
});

const step = (s: Partial<RunStep>): RunStep => ({ id: "s", at: "2026-06-15T09:00:00.000Z", state: "done", ...s }) as RunStep;
const run = (steps: Partial<RunStep>[]) => [{ id: "r", steps: [step({ id: "s1", kind: "person", says: "Please", as: "Jo Hale" }), ...steps.map((s, i) => step({ id: `s${i + 2}`, ...s }))] } as unknown as RunFull];
const sent = (asked?: RunStep["asked"], state: RunStep["state"] = "done") => run([{ kind: "tool", tool: "send_mail", send: { to: "ines.falk@harrowmere.example", subject: "June", text: "Dear Ines" }, state, ...(asked ? { asked } : {}) } as Partial<RunStep>, { kind: "agent", says: "Done." }]);
const yes = { who: "Jo Hale", answer: "yes", by: "Jo Hale", at: "" } as NonNullable<RunStep["asked"]>;
test("what was sent is told as a letter, with whose yes it had", () => {
  const b = small(), [did, said] = seen(b, k2, sent(yes)); assert.ok(did?.kind === "did" && said?.kind === "said");
  assert.equal(did.says, "was sent once the person asking had said yes"); assert.deepEqual(did.letter, { facts: [{ name: "To", is: "ines.falk@harrowmere.example" }, { name: "Subject", is: "June" }], words: "Dear Ines" });
  const no = seen(b, k2, sent({ ...yes, answer: "no" }, "asking"))[0]!; assert.ok(no.kind === "did" && no.went === "refused"); assert.match(no.says, /was not sent, because the person asking said no/);
  const waits = seen(b, k2, sent({ who: "Finance", answer: "waiting" } as RunStep["asked"], "asking")); assert.match(came(waits), /waits for a yes from Finance/); assert.match(came(seen(b, k2, sent())), /was sent without asking/);
});
test("what the record leaves out comes from the example, and else is said to be left out", () => {
  assert.equal(letter({ to: "[email]" }, { to: "ines.falk@harrowmere.example" }).facts[0]!.is, "ines.falk@harrowmere.example"); assert.equal(letter({ to: "[email]" }).facts[0]!.is, "Kept out of the record"); assert.deepEqual(letter({ contact_id: "a1", threadId: "x" }).facts, []);
});
test("what was wrong changes the agent and every example that did the same", () => {
  const t = (name: string, more: Partial<Test> = {}): Test => ({ name, say: ["Please"], script: [{ use: "send_mail" }, { say: "Done." }], then: [{ asks: true }, { calls: "gmail.messages.send", times: 1 }], ...more }), b = small({ tests: [t("one"), t("no", { approve: "no", then: [{ asks: true }, { never: "gmail.messages.send" }] })] }), ways = wrongs(b, k2, seen(b, k2, sent(yes)));
  const after = (id: string) => { const w = ways.find((x) => x.id.startsWith(id))!; assert.ok("patch" in w); return patched(b, w.patch) as Blueprint; };
  const free = after("free"); assert.equal(free.tools[1]!.ask, "never"); assert.deepEqual(free.tests.map((x) => x.name), ["one"]); assert.deepEqual(free.tests[0]!.then, [{ calls: "gmail.messages.send", times: 1 }]);
  const never = after("never"); assert.match(mayDo(never, k2).never.map(text).join(), /Gmail/); assert.deepEqual(never.tests[0]!.then, [{ never: "gmail.messages.send" }]);
  const first = wrongs(b, k2, seen(b, k2, sent())).find((x) => x.id.startsWith("ask"))!; assert.ok("patch" in first); assert.deepEqual((patched(b, first.patch) as Blueprint).tests[0]!.then, [{ asks: true }, { calls: "gmail.messages.send", times: 1 }]);
  const words = ways.find((x) => x.id === "words")!; assert.ok("put" in words); assert.equal(words.put("  "), null); assert.ok((patched(b, words.put("Write shorter letters")) as Blueprint).instructions.endsWith("Write shorter letters.\n"));
});
test("what an example missed is said without a name from the inside", () => {
  const says = missed(small(), k2, [{ then: { asks: true }, ok: false, says: "" }, { then: { calls: "gmail.messages.send", times: 2 }, ok: false, says: "" }, { then: { never: "stripe.refunds.create" }, ok: false, says: "" }, { then: { calls: "xero.invoices.list" }, ok: true, says: "" }]);
  assert.equal(says.length, 3); for (const s of says) assert.deepEqual(technical(s), [], s); assert.match(says[1]!, /2 times/);
});
test("the same outcome has the same print, another one another", () => { const b = small(); assert.equal(print(seen(b, k2, sent(yes))), print(seen(b, k2, sent(yes)))); assert.notEqual(print(seen(b, k2, sent(yes))), print(seen(b, k2, sent()))); });

test("words that stand in the example count for nothing in what came of it", () => {
  const said = { kind: "said", id: "a", says: "Nobody is late." } as const, looked = { kind: "looked", id: "b", says: "It looked in Xero", went: "done", names: [] } as unknown as Parameters<typeof came>[0][number];
  assert.match(came([looked, said]), /answered/); assert.doesNotMatch(came([looked, said], true), /answered/); assert.equal(came([said], true), "Nothing was looked up or changed.");
});

test("the same deeds in other words are the same to whoever called them right, and another amount is not", () => {
  const sent = (to: string, subject: string, words: string, is = "£640") => [{ kind: "did", id: "a", what: "An email", says: "was sent", went: "done", asked: true, letter: { facts: [{ name: "To", is: to }, { name: "Subject", is: subject }, { name: "Amount", is }], words } }, { kind: "said", id: "b", says: words }] as Parameters<typeof deeds>[0], of = (x: Parameters<typeof deeds>[0]) => print(deeds(x));
  assert.equal(of(sent("a@b.example", "Invoice 412", "Hello")), of(sent("a@b.example", "About invoice 412", "Good morning"))); assert.notEqual(of(sent("a@b.example", "x", "y")), of(sent("c@b.example", "x", "y"))); assert.notEqual(of(sent("a@b.example", "x", "y")), of(sent("a@b.example", "x", "y", "£650")));
});
