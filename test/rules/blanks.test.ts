// Values put into what a rule asks for: filled in as in a tool, or refused, and never sent as they are written.
import { test } from "node:test";
import assert from "node:assert/strict";
import { helpersFor, valueJs } from "../../src/exports/code/js.ts";
import { memoryStore } from "../../src/flows/store.ts";
import { check, type Finding } from "../../src/rules/check.ts";
import { readBook } from "../../src/rules/file.ts";
import { openKeeper, type RuleMoment } from "../../src/rules/judge.ts";
import { knownCall } from "../../src/rules/known.ts";
import type { Operation } from "../../src/catalogue/types.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { needsFor } from "../../src/runtime/who.ts";

const text = { type: "string" }, number = { type: "number" };
const op = (id: string, record: string, effect: string, body?: object, result?: object, params: object[] = []) => knownCall({ id, record, effect, params, ...(body ? { body: { type: "object", ...body } } : {}), ...(result ? { result: { type: "object", fields: result } } : {}) } as unknown as Operation);
const calls = [
  op("post.letters.send", "Letter", "send", { fields: { client: text, words: text, size: number, status: text, note: text }, required: ["client", "words"] }),
  op("books.invoices.list", "Invoice", "read", undefined, { owed: number }, [{ name: "where", in: "query", type: "string" }]),
];
const read = (yaml: string, faulty = false): RuleBook => { const f = readBook(`patchbay: 1\nname: b\ntitle: B\nabout: x\ncurrency: GBP\n${yaml}`, "b"); if (!faulty) assert.deepEqual(f.faults, []); return f.book!; };
const says = (yaml: string): Finding[] => check([read(yaml)], { today: "2026-06-15", calls, whole: true }).findings;
const rule = (when: string, then = "{ do: stop, tell: They owe too much. }", on = "post.letters.send") => `rules:\n  - { id: B-1, says: Not that., on: ${on}, when: '${when}', then: ${then} }\n`;
const owes = (where: string) => `facts:\n  owed: { type: number, about: What they owe, read: { call: books.invoices.list, with: { where: '${where}' }, give: owed } }\n${rule("owed > 50000")}`;
/** The platform gives what is owed only for a client it knows, and nothing owed for any other words, as the real one does. */
const asked = (yaml: string) => {
  const sent: unknown[] = [], keeper = openKeeper([read(yaml, true)], { store: memoryStore(), read: async (_, given) => { sent.push(given); return { owed: JSON.stringify(given).includes("c-9") ? 61250 : 0 }; } });
  return { sent, keeper, judge: (fields: Record<string, unknown>) => keeper.judge({ on: { call: "post.letters.send", platform: "post", record: "Letter", effect: "send" }, fields, agent: "a", conversation: "c", person: { id: "p", name: "Ada Finch" }, today: "2026-06-15", before: [] } as RuleMoment) };
};

test("a blank inside a text of a read is filled in, so a client who owes is not taken for one who does not", async () => {
  const book = owes('Contact == Guid("{client}") and Size == {size}'), one = asked(book);
  assert.deepEqual(says(book).filter((f) => f.level === "stop"), []);
  const v = await one.judge({ client: "c-9", size: 2, words: "x" });
  assert.deepEqual(one.sent, [{ where: 'Contact == Guid("c-9") and Size == 2' }]); assert.equal(v.go, "stop"); assert.match(v.tell!, /owe too much/);
});
test("a blank that nothing fills is never sent: nothing is looked up, and the call stops and says which", async () => {
  for (const [where, fields, why] of [['Guid("{client}")', { words: "x" }, /client is not there/], ['Guid("{client}")', { client: "" }, /client is not there/], ['Guid("{lines}")', { lines: [{ a: 1 }] }, /lines/], ["Guid({ client: 1 })", { client: "c-9" }, /could not be read/], ["{}", { client: "c-9" }, /could not be read/]] as const) {
    const one = asked(owes(where)), v = await one.judge(fields); assert.deepEqual(one.sent, [], where); assert.equal(v.go, "stop"); assert.match(v.tell!, why);
  }
});
test("figures side by side in a text stay as they are written, and are not added up", async () => {
  const one = asked(owes("{client}0-{size}")); await one.judge({ client: "2026", size: 5 }); assert.deepEqual(one.sent, [{ where: "20260-5" }]);
});
test("braces that belong to the text are written in quotes after the sign", async () => {
  const one = asked(owes('= "{ client }"')); await one.judge({ client: "c-9" }); assert.deepEqual(one.sent, [{ where: "{ client }" }]);
  assert.match(says(owes("{ boards(limit: 5) }")).find((f) => f.level === "stop")!.says, /cannot be filled in.*in quotes after "="/);
});
test("a blank in what a rule sets, and in the call it wants first, is filled in as well", async () => {
  const set = asked(rule("true", '{ do: set, field: note, to: "For {client}, size {size}" }')), v = await set.judge({ client: "c-9", size: 2 }); assert.deepEqual(v.set, { note: "For c-9, size 2" });
  const deep = asked(rule("true", '{ do: set, field: note, to: { for: "= client", all: ["{size} pages"] } }')); assert.deepEqual((await deep.judge({ client: "c-9", size: 2 })).set, { note: { for: "c-9", all: ["2 pages"] } });
  assert.equal((await set.judge({ size: 2 })).go, "stop");
  const need = asked(rule("true", '{ do: need, call: books.invoices.list, with: { where: "Contact = {client}" }, tell: Look first. }')), m = { on: { call: "post.letters.send", platform: "post", record: "Letter", effect: "send" }, fields: { client: "c-9" }, agent: "a", conversation: "c", person: { id: "p", name: "Ada" }, today: "2026-06-15" };
  const first = (where: string) => need.keeper.judge({ ...m, before: [{ call: "books.invoices.list", given: { where }, got: {}, at: "2026-06-15T09:00:00Z" }] } as unknown as RuleMoment);
  assert.equal((await first("Contact = c-9")).go, "yes"); assert.equal((await first("Contact = {client}")).go, "stop");
});
test("the check reads what is put into a read: names and functions that are not there, and what cannot stand in a text", () => {
  for (const [where, why] of [['= join("a", client)', /join/], ["{join(client)}", /join/], ["{cliant}", /cliant.*client/], ["= cliant", /cliant/], ["{money(size, \"GBP\")}", /money.*only a text or a number/], ["{client", undefined]] as const) {
    const got = says(owes(where)).filter((f) => f.level === "stop"); if (!why) { assert.deepEqual(got, []); continue; }
    assert.equal(got.length, 1, `${where}: ${JSON.stringify(got)}`); assert.match(got[0]!.says, why); assert.deepEqual(got[0]!.at, ["facts", "owed", "read", "with", "where"]);
  }
  assert.ok(says(rule("true", "{ do: set, field: note, to: \"For {cliant}\" }")).some((f) => f.level === "stop" && f.at.join(".") === "rules.B-1.then.to"));
});
test("what people are told is not filled in, and the check says so", () => {
  const got = says(rule("size > 5", '{ do: stop, tell: "{client} owes too much." }')).filter((f) => f.level === "stop"); assert.equal(got.length, 1); assert.match(got[0]!.says, /\{client\} would reach people/);
});
test("a look-up of who has to agree knows only the person, the settings and the day, and is not made with less", async () => {
  const who = (w: string) => rule("size > 5", `{ do: ask, who: { platform: books, call: books.invoices.list, with: { where: '${w}' }, field: owed } }`);
  for (const good of ["= person.manager", "of {person.id}"]) assert.deepEqual(says(who(good)).filter((f) => f.level === "stop"), [], good);
  for (const bad of ["{client}", "= client", "of {client} and {person.id}"]) assert.match(says(who(bad)).find((f) => f.level === "stop")?.says ?? "", /client.*only person, setting and today/, bad);
  for (const where of ["{client}", "= person.manager"]) await assert.rejects(needsFor({ w: {}, person: { id: "p", name: "Ada" }, settings: {}, today: "2026-06-15" } as never, [{ rule: "B-1", says: "x", who: { platform: "books", call: "books.invoices.list", with: { where }, field: "owed" } }]), /where could not be filled in/);
});
test("a rule on a field that may be left out is remarked on, and one that says what stands without it is not", () => {
  const stuck = (yaml: string) => says(yaml).filter((f) => f.kind === "stuck");
  const [f, ...more] = stuck(rule('status == "voided"')); assert.equal(more.length, 0); assert.equal(f!.level, "note"); assert.match(f!.says, /post\.letters\.send may be sent without status, and B-1 then stops it/); assert.deepEqual(f!.at, ["rules", "B-1", "when"]);
  for (const fine of ['client == "c-9"', 'status is not empty and status == "voided"', 'or(status, "open") == "voided"']) assert.deepEqual(stuck(rule(fine)), [], fine);
  const fact = (more: string) => `facts:\n  state: { type: text, about: x, at: status${more} }\n${rule('state == "voided"')}`;
  assert.deepEqual(stuck(fact("")).map((x) => x.at), [["facts", "state"]]); assert.deepEqual(stuck(fact(", else: open")), []);
  assert.equal(stuck(rule('status == "voided" or note == "x" or size > 5')).length, 1);
  assert.deepEqual(check([read(rule('status == "voided"'))], { today: "2026-06-15", calls: calls.map(({ needs: _, ...c }) => c), whole: true }).findings, [], "nothing is said where the platform does not say what it needs");
});
test("a rule on the start that speaks of an event is remarked on: it says nothing where a person writes", () => {
  const got = (when: string) => says(rule(when, undefined, "start")).filter((f) => f.at.at(-1) === "on");
  assert.match(got('event.from == "x"')[0]!.says, /where a person writes.*it says nothing.*person/); assert.equal(got('event.from == "x"')[0]!.level, "note"); assert.deepEqual(got('person.email ends with "@x.example"'), []);
  assert.equal(says(`facts:\n  sender: { type: text, about: x, at: event.from }\n${rule('sender == "x"', undefined, "start")}`).filter((f) => f.at.at(-1) === "on").length, 1);
});
test("the exported code fills in the same, and leaves no blank either", () => {
  const js = valueJs({ where: 'Guid("{client}"){size}0' }, []), run = (at: Record<string, unknown>) => new Function("c", `${helpersFor(js)}\nreturn ${js};`)({ at: (n: string) => at[n] }) as { where: unknown };
  assert.deepEqual(run({ client: "c-9", size: 5 }), { where: 'Guid("c-9")50' }); assert.match((run({ size: 5 }).where as { why: string }).why, /client is not there/); assert.match((run({ client: [1], size: 5 }).where as { why: string }).why, /only a text or a number/);
});
