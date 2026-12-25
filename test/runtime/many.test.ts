// A call with a list changes as many records as the list holds, and one with a filter changes nobody knows how many.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Blueprint, Tool } from "../../src/blueprint/types.ts";
import type { Effect, Operation } from "../../src/catalogue/types.ts";
import { manyOf } from "../../src/runtime/many.ts";
import { shelf } from "../help/ledger.ts";
import { made, model, on, uses } from "../help/play.ts";

const op = (id: string, record: string, effect: Effect, path: string, params: [name: string, at: string][] = []) => ({ id: `acme.${id}`, title: id, record, effect, call: { protocol: "rest", method: "POST", path }, params: params.map(([name, at]) => ({ name, in: at, required: false, type: "string" })) }) as unknown as Operation;
const n = (o: Operation, given: object) => manyOf(o, given as Record<string, unknown>).n, why = (o: Operation, given: object) => manyOf(o, given as Record<string, unknown>).cannot;

describe("how many records a call changes", () => {
  it("is what its list holds, however the list is written", () => {
    const bulk = op("invoices.bulk-update", "Invoice", "change", "/invoices/bulk");
    assert.equal(n(bulk, { invoices: [{ id: "1" }, { id: "2" }, { id: "3" }] }), 3); assert.deepEqual(manyOf(bulk, { invoices: [{ id: "1" }, { invoiceId: "2" }] }).ids, ["1", "2"]);
    assert.equal(n(op("contacts.batch.create", "Contact", "create", "/contacts/batch"), { inputs: [{}, {}] }), 2);
    assert.equal(n(op("contacts.delete", "Contact", "delete", "/contacts", [["ids", "query"]]), { ids: "1,2,3,4" }), 4);
    assert.equal(n(op("contacts.delete", "Contact", "delete", "/contacts/{ids}", [["ids", "path"]]), { ids: "1,2" }), 2);
    assert.equal(n(op("vendors.bulk-update", "Vendor", "change", "/vendors/bulk"), { vendors: { a: { name: "x" }, b: { name: "y" } } }), 2);
    assert.equal(n(op("rows.bulk", "Row", "change", "/rows/bulk"), { values: [["a", "b"], ["c", "d"]] }), 2);
  });
  it("is one where the list is a part of one record", () => {
    assert.equal(n(op("invoices.update", "Invoice", "change", "/invoices/{invoiceId}", [["invoiceId", "path"]]), { invoiceId: "1", lines: [{}, {}], items: [{}, {}] }), 1);
    assert.equal(n(op("invoices.create", "Invoice", "create", "/invoices"), { lines: [{}, {}, {}], labelIds: ["1", "2"] }), 1);
    assert.equal(n(op("invoices.list", "Invoice", "read", "/invoices"), { ids: "1,2" }), 1);
  });
  it("is not known where a filter, a query or \"all\" says which, and the reason names it", () => {
    assert.match(why(op("contacts.delete-by-query", "Contact", "delete", "/contacts/_delete"), { query: { city: "Oslo" } })!, /how many contact records it changes is not known before it is done: "query" says which/);
    assert.match(why(op("contacts.update", "Contact", "change", "/contacts"), { filter: "city eq 'Oslo'" })!, /"filter" says which/);
    assert.match(why(op("contacts.delete", "Contact", "delete", "/contacts"), { all: true })!, /it takes all of them/);
    assert.ok(why(op("contacts.delete-all", "Contact", "delete", "/contacts"), {}));
    assert.ok(why(op("contacts.update", "Contact", "change", "/contacts"), { ids: ["1", "2"], selectAll: true }));
    assert.match(why(op("campaigns.send", "Campaign", "send", "/campaigns/{id}/send", [["id", "path"]]), { id: "1" })!, /how many people it reaches is not known/);
  });
  it("is known where the filter belongs to the one record that is changed", () => {
    assert.equal(why(op("reports.update", "Report", "change", "/reports/{id}", [["id", "path"]]), { id: "1", filter: "x" }), undefined);
    assert.equal(why(op("views.update", "Saved view", "change", "/views"), { query: "x" }), undefined);
    assert.equal(why(op("contacts.update", "Contact", "change", "/contacts"), { ids: ["1", "2"], query: "note" }), undefined);
  });
});

/** The ledger with a call that takes many invoices, and one that takes a filter. */
const calls = () => {
  const all = shelf(), one = all.get("ledger.invoices.update")!, more = new Map<string, Operation>([
    ["ledger.invoices.bulk-update", { ...structuredClone(one), id: "ledger.invoices.bulk-update", title: "Update many invoices", call: { ...one.call, path: "/invoices/bulk", method: "POST" }, params: [], body: { type: "object", fields: { invoices: { type: "array", items: { type: "object", fields: { invoiceId: { type: "string" }, reference: { type: "string" } } } }, filter: { type: "string" }, reference: { type: "string" } } } } as Operation],
  ]);
  return { ...all, get: (id: string) => more.get(id) ?? all.get(id), calls: (p: string) => [...all.calls(p), ...(p === "ledger" ? more.values() : [])] } as never;
};
const TOOL = { name: "mark", use: "Marks invoices", input: { which: { type: "list", about: "Which" }, filter: { type: "text", about: "Filter" } }, steps: [{ id: "m", call: "ledger.invoices.bulk-update", with: { invoices: "input.which", filter: "input.filter" } }] } as unknown as Tool;
const agent = (more: object = {}, tool: object = {}) => made((b: Blueprint) => { b.tools = [{ ...TOOL, ...tool } as Tool]; b.rules.ask = { ...b.rules.ask, change: "never" }; b.guards = {} as never; Object.assign(b, more); }, { calls: calls() });
const rows = (k: number, from = 1) => Array.from({ length: k }, (_, i) => ({ invoiceId: `i-${from + i}`, reference: "R-1" }));
/** What each use came to: "asked", or what the model was told. */
const play = async (a: ReturnType<typeof agent>, ...given: object[]) => {
  const port = model(...given.flatMap((g) => [uses(["mark", g]), { say: "Done." }])), w = await on(a, port), runs = [];
  for (const [i] of given.entries()) runs.push(await w.say("Mark them", w.me, `t${i}`));
  return { w, steps: runs.map((r) => (r.run.steps as { kind: string; tool?: string; state?: string; says?: string }[]).filter((s) => s.kind === "tool" && s.tool === "mark").at(-1)), waiting: runs.map((r) => r.waiting) };
};
const REFUSED = /changes 3 records at once/;
describe("limits count records", () => {
  it("a limit on changes in one run lets three in one call through where three are allowed, and not four", async () => {
    const three = await play(agent({ limits: { writes: 3 } }), { which: rows(3) }), four = await play(agent({ limits: { writes: 3 } }), { which: rows(4) });
    assert.doesNotMatch(three.steps[0]?.says ?? "", /records at once/); assert.match(four.steps[0]!.says!, /changes 4 records at once, and in this run it may still change 3/); assert.equal(four.w.practice.log().filter((l) => l.call === "ledger.invoices.bulk-update").length, 0);
  });
  it("so does a limit a day on what a call may do", async () => {
    const g = { guards: { limits: [{ writes: 4, per: "day" }] } }, r = await play(agent(g), { which: rows(2) }, { which: rows(3, 5) }); assert.match(r.steps[1]?.says ?? "", REFUSED);
    const at = await play(agent(g), { which: rows(4) }); assert.doesNotMatch(at.steps[0]?.says ?? "", /records at once/);
  });
  it("and how often one record may be changed in a day looks at each in the list", async () => { const r = await play(agent({ limits: { recordDay: 1 } }), { which: rows(2) }, { which: rows(2, 2) }); assert.doesNotMatch(r.steps[0]?.says ?? "", /limit|already/i); assert.match(r.steps[1]?.says ?? "", /not done/); });
});
describe("a number nobody knows", () => {
  it("always asks and says why, whatever the rules and the tool say", async () => {
    for (const tool of [{}, { ask: "never" }]) { const r = await play(agent({}, tool), { filter: "status eq DRAFT" }); assert.equal(r.waiting[0]!.length, 1); assert.match(JSON.stringify(r.waiting[0]![0]!.because), /[Hh]ow many invoice records it changes is not known before it is done: \\"filter\\" says which/); }
    const known = await play(agent(), { which: rows(2) }); assert.equal(known.waiting[0]!.length, 0);
  });
});
