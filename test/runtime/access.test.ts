import assert from "node:assert/strict";
import { test } from "node:test";
import { accessCalls, accessTree } from "../../src/blueprint/access.ts";
import type { Access, Allow, Blueprint } from "../../src/blueprint/types.ts";
import { may, rights, scopesFor, seen, sending, shown, stricter, type How } from "../../src/runtime/access.ts";
import { operations, shelf } from "../help/ledger.ts";

const op = (id: string) => operations.find((o) => o.id === id)!;
const list = op("ledger.invoices.list"), make = op("ledger.invoices.create"), pay = op("ledger.payments.create"), change = op("ledger.invoices.update");
const agent = (access?: Access, more: Partial<Blueprint> = {}): Pick<Blueprint, "platforms" | "rules" | "reach"> => ({ platforms: [{ id: "ledger", as: "person", auth: "oauth-code", ...(access ? { access } : {}) }], rules: { ask: {} }, ...more });
const go = (access: Access | undefined, o = make, how: How = {}, more: Partial<Blueprint> = {}) => { const m = may(agent(access, more), o, how); return `${m.go} by ${m.level}`; };

test("with nothing said, reads run and all else asks", () => {
  assert.equal(go(undefined, list), "yes by rules");
  for (const o of operations.filter((x) => x.effect !== "read" && x.id.startsWith("ledger"))) assert.equal(go(undefined, o), "ask by rules", o.id);
  assert.equal(go(undefined, make, {}, { rules: { ask: { create: "never" } } }), "yes by rules");
});
test("every level says yes, ask and no by itself", () => {
  const at: Record<string, (a: Allow) => Access> = { call: (a) => ({ calls: { [make.id]: a } }), record: (a) => ({ records: { Invoice: a } }), "record and effect": (a) => ({ records: { Invoice: { create: a } } }), effect: (a) => ({ usual: { create: a } }) };
  for (const [name, set] of Object.entries(at)) for (const a of ["yes", "ask", "no"] as const) assert.equal(go(set(a)), `${a} by ${name.split(" ")[0]}`, `${name} ${a}`);
  assert.equal(go({ all: "read" }), "no by platform"); assert.equal(go({ all: "read" }, list), "yes by rules");
  assert.equal(go({ all: "none" }, list), "no by platform"); assert.equal(go({ all: "write" }), "ask by rules");
});
test("of any two levels that disagree, the nearer one stands", () => {
  const near: [string, (a: Allow) => Access][] = [["call", (a) => ({ calls: { [make.id]: a } })], ["record", (a) => ({ records: { Invoice: a } })], ["effect", (a) => ({ usual: { create: a } })]];
  for (const [i, [inner, one]] of near.entries()) for (const [, two] of near.slice(i + 1)) for (const a of ["yes", "ask", "no"] as const) for (const b of ["yes", "ask", "no"] as const) assert.equal(go({ ...two(b), ...one(a) }), `${a} by ${inner}`);
  for (const [inner, one] of near) for (const a of ["yes", "ask", "no"] as const) for (const all of ["read", "none"] as const) assert.equal(go({ all, ...one(a) }), `${a} by ${inner}`, `${inner} ${a} over ${all}`);
  for (const [inner, one] of near) assert.equal(go(one("yes"), make, {}, { rules: { ask: { create: "always" } } }), `yes by ${inner}`);
});
test("patterns: the more of the call is written out the nearer, and of two as near the stricter", () => {
  assert.equal(go({ calls: { "ledger.*": "no", "ledger.invoices.*": "yes" } }), "yes by call");
  assert.equal(go({ calls: { "ledger.invoices.*": "no", [make.id]: "ask" } }), "ask by call");
  assert.equal(go({ calls: { "ledger.*.create": "yes", "ledger.invoice*": "no" } }), "no by call");
  assert.equal(go({ calls: { "ledger.payments.*": "no" } }), "ask by rules");
});
test("a call may be named as the vendor names it, and by the platform's name here", () => {
  assert.equal(go({ calls: { "ledger.getInvoices": "no" } }, list), "no by call");
  const two: Pick<Blueprint, "platforms" | "rules"> = { platforms: [{ id: "ledger", alias: "uk", as: "person", auth: "oauth-code", access: { calls: { "uk.invoices.create": "no" } } }, { id: "ledger", alias: "ie", as: "person", auth: "oauth-code", access: { calls: { "ie.invoices.create": "yes" } } }], rules: { ask: {} } };
  assert.equal(may(two, make, { platform: "uk" }).go, "no"); assert.equal(may(two, make, { platform: "ie" }).go, "yes");
  assert.equal(may(two, op("chat.messages.send")).says, "chat is not one of its platforms");
});
test("a tool's own ask stands over record, effect and rules, under the call, and never turns on what is off", () => {
  const tool = { name: "raise", ask: "never" as const };
  assert.equal(go({ records: { Invoice: "ask" } }, make, { tool }), "yes by tool"); assert.equal(go({ calls: { [make.id]: "ask" } }, make, { tool }), "ask by call");
  assert.equal(go({ records: { Invoice: "no" } }, make, { tool }), "no by record"); assert.equal(go({ all: "read" }, make, { tool }), "no by platform");
  const over = { name: "pay", ask: { over: 100, field: "input.amount" } }, scope = (amount: unknown) => ({ input: { amount } }) as never;
  assert.equal(go(undefined, pay, { tool: over, scope: scope(100) }), "yes by tool"); assert.equal(go(undefined, pay, { tool: over, scope: scope(101) }), "ask by tool");
  for (const odd of [undefined, "", "a lot", null]) assert.equal(go(undefined, pay, { tool: over, scope: scope(odd) }), "ask by tool", String(odd));
  assert.equal(go(undefined, pay, { tool: over, scope: scope(-500) }), "ask by tool");
});
test("never is above every setting, and reach holds only for calls it found by itself", () => {
  assert.equal(go({ calls: { [make.id]: "yes" } }, make, {}, { rules: { ask: {}, never: ["ledger.invoices.*"] } }), "no by never");
  assert.equal(go({ calls: { "ledger.getInvoices": "yes" } }, list, {}, { rules: { ask: {}, never: ["ledger.getInvoices"] } }), "no by never");
  const reach = [{ platform: "ledger", effects: ["read" as const, "create" as const], except: ["ledger.customers.*"] }];
  assert.equal(go(undefined, make, { found: true }, { reach }), "ask by rules"); assert.equal(go(undefined, change, { found: true }, { reach }), "no by reach"); assert.equal(go(undefined, change, {}, { reach }), "ask by rules");
  assert.equal(go(undefined, op("ledger.customers.list"), { found: true }, { reach }), "no by reach"); assert.equal(go(undefined, list, { found: true }), "no by reach");
  assert.equal(go({ records: { Invoice: "no" } }, make, { found: true }, { reach }), "no by record"); assert.equal(go({ calls: { [change.id]: "yes" } }, change, { found: true }, { reach }), "no by reach");
});
test("a call nobody can say the effect of asks, unless it is turned on by its own name", () => {
  const odd = { id: "ledger.sync_all", effect: "read" as const, record: "", unsure: true };
  assert.equal(go(undefined, odd as never), "ask by rules"); assert.equal(go({ calls: { "ledger.*": "yes" } }, odd as never), "ask by rules"); assert.equal(go({ calls: { "ledger.sync_all": "yes" } }, odd as never), "yes by call"); assert.equal(go({ all: "read" }, { ...odd, effect: "change" } as never), "no by platform");
});
test("what a company fixed only narrows", () => {
  const all = { calls: { [make.id]: "yes" as const } };
  assert.equal(go(all, make, { fixed: { ask: { create: "always" } } }), "ask by house"); assert.equal(go(all, make, { fixed: { never: ["ledger.invoices.*"] } }), "no by house");
  assert.equal(go(all, make, { fixed: { access: { ledger: { all: "read" } } } }), "no by house"); assert.equal(go({ calls: { [make.id]: "no" } }, make, { fixed: { access: { ledger: { calls: { [make.id]: "yes" } } } } }), "no by call");
  const m = may(agent({ calls: { [make.id]: { allow: "yes", most: { n: 9, per: "day" }, see: { only: ["total", "number"] }, who: ["finance", "sales"] } } }), make, { fixed: { access: { ledger: { calls: { [make.id]: { most: { n: 3, per: "day" }, see: { never: ["total"] }, who: ["finance"], send: { fixed: { currency: "GBP" } } } } } } } });
  assert.deepEqual([m.go, m.most, m.see, m.who, m.send], ["yes", { n: 3, per: "day" }, { only: ["total", "number"], never: ["total"] }, ["finance"], { fixed: { currency: "GBP" } }]);
  for (const a of ["yes", "ask", "no"] as const) for (const b of ["yes", "ask", "no"] as const) assert.equal(stricter(a, b), stricter(b, a));
});
test("only for some people, and details are taken from the nearest that states them", () => {
  const access: Access = { calls: { "ledger.*": { who: ["finance"], see: { never: ["email"] } }, [make.id]: { allow: "yes", who: ["sales"] } } };
  assert.equal(go(access, make, { person: { groups: ["sales"] } }), "yes by call"); assert.equal(go(access, make, { person: { groups: ["finance"] } }), "no by person"); assert.equal(go(access, make, { person: {} }), "no by person");
  assert.deepEqual(may(agent(access), make).see, { never: ["email"] });
});
test("fields left out are in neither the answer nor what the model is shown", () => {
  const got = { invoices: [{ number: "INV-0042", total: 120, contact: { email: "ama@northwind.example", name: "Ama Boateng" } }], next: "p2" };
  assert.deepEqual(seen(got, { never: ["email", "total"] }), { got: { invoices: [{ number: "INV-0042", contact: { name: "Ama Boateng" } }], next: "p2" }, hidden: ["invoices.total", "invoices.contact.email"] });
  assert.deepEqual(seen(got, { only: ["number", "invoices.contact.name"] }).got, { invoices: [{ number: "INV-0042", contact: { name: "Ama Boateng" } }] });
  assert.ok(!JSON.stringify(shown(list, { see: { never: ["amountDue"] } }).result).includes("amountDue"));
  const cut = shown(make, { send: { fixed: { currency: "GBP" }, never: ["reference"] } }); assert.ok(!("currency" in cut.body!.fields!) && !("reference" in cut.body!.fields!) && "lines" in cut.body!.fields!);
});
test("fields it may not send are named, and fixed ones cannot be changed", () => {
  assert.deepEqual(sending({ customerId: "c1", currency: "USD" }, { fixed: { currency: "GBP", "terms.days": 30 } }), { given: { customerId: "c1", currency: "GBP", terms: { days: 30 } }, wrong: [] });
  assert.deepEqual(sending({ customerId: "c1", lines: [{ unitAmount: 5, note: "x" }] }, { never: ["note"] }).wrong, ["lines.note"]);
  assert.deepEqual(sending({ customerId: "c1", number: "7" }, { only: ["customerId"] }).wrong, ["number"]);
  assert.deepEqual(sending({ Currency: "USD" }, { fixed: { currency: "GBP" } }).given, { Currency: "GBP" });
});
test("the least a sign-in can ask for, and where the platform has none that narrow", () => {
  const mine = operations.filter((o) => o.id.startsWith("ledger"));
  assert.deepEqual(scopesFor([list], mine), ["invoices.read"]); assert.deepEqual(scopesFor([list, make], mine), ["invoices"]); assert.deepEqual(scopesFor([list, pay], mine).sort(), ["invoices.read", "payments"]);
  assert.deepEqual(rights("Ledger", [list], mine).wide.filter((w) => w.says.includes("only reads")), []);
  const broad = mine.map((o) => ({ ...o, ...(o.scopes ? { scopes: ["all"] } : {}) }));
  const w = rights("Ledger", [broad.find((o) => o.id === list.id)!], broad).wide; assert.match(w[0]!.says, /has no right that only reads Invoice.*only the settings here stop that/);
});
test("one platform's tree for the page: counts first, then the calls of a record", () => {
  const b = { ...agent({ records: { Invoice: { delete: "no" } }, calls: { [make.id]: "yes" } }), tools: [], reach: [] } as unknown as Blueprint;
  const t = accessTree(b, shelf(), "ledger", { by: new Map([["ledger.customers.list", new Set(["who"])]]) });
  assert.equal(t.calls, 8); assert.deepEqual(t.records.map((r) => r.record), ["Customer", "Invoice", "Payment"]);
  assert.deepEqual(t.records[1]!.effects, { read: { calls: 2, yes: 2, ask: 0, no: 0 }, create: { calls: 1, yes: 1, ask: 0, no: 0 }, change: { calls: 1, yes: 0, ask: 1, no: 0 }, delete: { calls: 1, yes: 0, ask: 0, no: 1 } });
  assert.deepEqual(t.effects.money, { calls: 1, may: "ask", from: "", set: false });
  const calls = accessCalls(b, shelf(), "ledger", { record: "Invoice" }); assert.equal(calls.length, 5); assert.equal(calls.find((c) => c.id === make.id)!.set, "yes"); assert.equal(calls.find((c) => c.effect === "delete")!.may.go, "no");
  assert.throws(() => accessTree(b, shelf(), "xero"), /works in ledger/);
});
