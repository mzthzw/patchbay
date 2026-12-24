import assert from "node:assert/strict";
import { test } from "node:test";
import { oneForAll, partsOf, unsaid } from "../../src/exports/parts.ts";
import type { Carry, Whole } from "../../src/exports/types.ts";

const whole: Whole = {
  books: [{ patchbay: 1, name: "payables", title: "Payables", about: "", rules: [{ id: "PAY-04", says: "Two people for large bills", on: "write", then: { do: "stop", tell: "no" } }] }],
  bases: [], team: [], calls: {}, platforms: {}, facts: {}, code: {},
  blueprint: {
    patchbay: 1, name: "bills", title: "Bills", job: "Pays bills", instructions: "Pay bills.", model: { id: "claude-opus-5-6", through: "anthropic" },
    starts: [{ on: "message" }], platforms: [{ id: "xero", as: "person", auth: "oauth-code" }, { id: "slack", as: "service", auth: "key", alias: "chat" }],
    tools: [{ name: "pay", use: "Pays", input: {}, steps: [{ id: "all", each: "input.bills", most: 5, do: [{ id: "put", call: "xero.x.y.create" }] }] }],
    flows: [{ id: "month", title: "", about: "", starts: [], input: {}, stuck: "person", steps: [{ id: "both", title: "", need: "all", together: [[{ id: "a", title: "", stop: "x" }], [{ id: "b", title: "", stop: "y" }]] }] }],
    rules: { ask: {} }, fronts: [{ id: "web" }], host: { id: "docker" }, tests: [{ name: "pays", then: [] }],
  },
};
const one = { name: "Example", each: { how: "not" as const, says: "one login" } }, own = { name: "Example", each: { how: "own" as const, says: "each their own" } };
const said = (change: (c: Carry) => Carry = (c) => c): Carry[] => partsOf(whole).map((p) => change({ at: p.at, says: p.says, how: "own" }));

test("every part has a name of its own, down to steps inside loops and side by side", () => {
  const at = partsOf(whole).map((p) => p.at);
  assert.equal(new Set(at).size, at.length);
  for (const x of ["tools.pay.steps.all.do.put", "flows.month.steps.both.together.b", "rules.books.payables.PAY-04", "platforms.xero.rights", "platforms.chat", "tests.pays"]) assert.ok(at.includes(x), x);
  assert.ok(!at.includes("platforms.chat.rights"), "a service login has no person's rights to lose");
});

test("a part knows its platform by the catalogue's name, also through an alias", () => {
  const by = new Map(partsOf(whole).map((p) => [p.at, p.platform]));
  assert.equal(by.get("tools.pay.steps.all.do.put"), "xero");
  assert.equal(by.get("platforms.chat"), "slack");
  assert.equal(by.get("tools.pay"), undefined);
});

test("a part with no line is told", () => {
  assert.deepEqual(unsaid(whole, said(), own), []);
  assert.deepEqual(unsaid(whole, said().filter((c) => c.at !== "tests.pays"), own).map((p) => p.at), ["tests.pays"]);
  assert.equal(unsaid(whole, said((c) => (c.at === "starts.0" ? { ...c, how: "not" } : c)), own).length, 1, "not, with nothing to do instead");
});

test("one login in place of each person's own never passes in silence", () => {
  const at = "platforms.xero.rights";
  // Claimed as carried, where the target has one login for all.
  assert.deepEqual(unsaid(whole, said(), one).map((p) => p.at), [at]);
  // Said to be lost, without saying what that means.
  assert.ok(unsaid(whole, said((c) => (c.at === at ? { ...c, how: "not" } : c)), one).some((p) => /whose rights/.test(p.says)));
  assert.deepEqual(unsaid(whole, said((c) => (c.at === at ? oneForAll("xero", "Xero", "Example") : c)), one), []);
  // Each their own, with one shared login beside it for work that starts by itself.
  const login = { platform: "xero", name: "Xero", kind: "oauth-code", scopes: [], where: "", whose: "one for all" as const };
  assert.deepEqual(unsaid(whole, said(), own, [login]).map((p) => p.at), [at]);
});
