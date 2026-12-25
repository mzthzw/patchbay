// What the checker says of settings, look-ups and knowledge bases is true, and is said once.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { stringify } from "yaml";
import { inspectAgent, openAgent } from "../../src/blueprint/agents.ts";
import { EXAMPLES } from "../../src/blueprint/samples.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { patched } from "../../src/blueprint/file.ts";
import { buildAt } from "../../src/knowledge/work.ts";
import { REAL, repo } from "../help/repo.ts";

const { shop, root } = await repo(); cpSync(join(REAL, EXAMPLES), root, { recursive: true });
const like = (name: string, from: string, change: (b: any) => void, files: Record<string, string> = {}) => {
  const b = structuredClone(openAgent(root, from).sheet.blueprint) as Blueprint; b.name = name; change(b);
  const at = join(root, "agents", name); rmSync(at, { recursive: true, force: true }); mkdirSync(join(at, "code"), { recursive: true });
  writeFileSync(join(at, "agent.yaml"), stringify(b)); for (const [f, t] of Object.entries(files)) writeFileSync(join(at, f), t);
  return () => inspectAgent(root, name, shop.shelf).problems;
};
const says = (all: { at: string; says: string }[], what: RegExp) => all.filter((p) => what.test(`${p.at}: ${p.says}`)).map((p) => `${p.at}: ${p.says}`);
const page = (more: object[]) => (b: any) => {
  b.platforms = [{ id: "confluence", as: "service", auth: "key", where: { "your-domain": "larkmoor" } }]; b.settings = { space: { about: "The space", type: "text", value: "BAKERY" } }; b.rules = { ask: { create: "always", change: "always" } }; delete b.knowledge; delete b.reach; b.tests = [];
  b.tools = [{ name: "publish", use: "Puts a page up", input: { title: { type: "text", required: true } }, steps: more }];
};
const look = { id: "space", call: "confluence.spaces.list", with: { keys: "= [setting.space]" } }, make = { id: "made", call: "confluence.pages.create", with: { spaceId: "= steps.space.results[0].id", status: "current", title: "= input.title" } };

test("a setting that only code reads is in use, and one that nothing reads is not", () => {
  const code = { "code/a.ts": 'import { b } from "./b.ts";\nexport default (g: any) => b(g) + g.setting.first;\n', "code/b.ts": 'export const b = ({ setting }: any) => { const { second } = setting; return second + setting["third"]; };\n' };
  const add = (b: any) => { b.settings = { ...b.settings, ...Object.fromEntries(["first", "second", "third", "fourth"].map((n) => [n, { about: n, type: "text", value: "x" }])) }; b.tools[0].steps.push({ id: "sum", code: "code/a.ts" }); };
  assert.deepEqual(says(like("by-code", "stock-lookup", add, code)(), /nothing uses it/), ["settings.fourth: nothing uses it"]);
  // Which one it reads is only known when it runs, so nothing is said.
  assert.deepEqual(says(like("by-code", "stock-lookup", add, { ...code, "code/b.ts": "export const b = (g: any) => g.setting[g.input.which];\n" })(), /nothing uses it/), []);
});

test("a setting that only a rule book reads is in use", () => {
  writeFileSync(join(root, "rules", "cap.yaml"), "patchbay: 1\nname: cap\ntitle: Cap\nabout: What may be paid\ncurrency: GBP\nfacts:\n  amount: { type: number, about: What is paid, at: \"Payments[0].Amount\" }\nrules:\n  - { id: C-1, says: No more than the cap., on: xero.accounting.payments.create-put, when: amount > setting.cap, then: { do: stop, tell: Over the cap. } }\n");
  const all = like("by-rule", "supplier-bills", (b) => { b.rules.books.push("cap"); b.settings.cap = { about: "The most", type: "number", value: 900 }; b.settings.spare = { about: "Spare", type: "number", value: 1 }; })();
  assert.deepEqual(says(all, /nothing uses it/), ["settings.spare: nothing uses it"]);
});

test("a look-up in an earlier step is seen, and a page that is only being made has no version to read", () => {
  assert.deepEqual(says(like("pages", "stock-lookup", page([look, make]))(), /first$/), []);
  const without = says(like("pages", "stock-lookup", page([{ ...make, with: { ...make.with, spaceId: "= input.title" } }]))(), /first$/);
  assert.equal(without.length, 1); assert.match(without[0]!, /The space must be looked up to get its id\. Nothing here does that first$/);
  // Changing one needs its number, so there it is still said.
  const change = { id: "put", call: "confluence.pages.update", with: { id: "= input.title", status: "current", title: "= input.title", body: { representation: "storage", value: "x" }, version: { number: 2 } } };
  assert.equal(says(like("pages", "stock-lookup", page([look, change]))(), /version\.number.*first$/).length, 1);
  assert.deepEqual(says(like("pages", "stock-lookup", page([look, { id: "was", call: "confluence.pages.get", with: { id: "= input.title" } }, change]))(), /version\.number.*first$/), []);
});

test("the same value to confirm is said once, with its places, and one setting then goes in all of them", () => {
  const name = "many", post = (id: string) => ({ name: id, use: "Tells the team", input: { text: { type: "text", required: true } }, steps: [{ id: "post", call: "slack.chat.post-message", with: { channel: "C0BILLS009", text: "= input.text" } }] });
  const all = like(name, "supplier-bills", (b) => { b.tools.push(post("tell_one"), post("tell_two"), post("tell_three")); })();
  const said = all.filter((p) => /C0BILLS009/.test(p.says));
  assert.equal(said.length, 1); assert.match(said[0]!.says, /only their own account can confirm\. The same in tools\.tell_two, tools\.tell_three$/);
  const next = patched(openAgent(root, name).sheet.blueprint, said[0]!.fixes![0]!.patch) as any;
  assert.deepEqual(next.tools.slice(-3).map((t: any) => t.steps[0].with.channel), Array(3).fill("= setting.channel").map((x) => next.tools.at(-1).steps[0].with.channel)); assert.match(next.tools.at(-1).steps[0].with.channel, /setting\.channel/);
});

test("the key of a key and its value is a name the writer picks, and nobody has to confirm it", () => {
  const all = like("keyed", "supplier-bills", (b) => { b.platforms.push({ id: "jira", as: "service", auth: "key", where: { "your-domain": "larkmoor" } }); b.tools.push({ name: "keep", use: "Keeps a note", input: { issue: { type: "text", required: true } }, steps: [{ id: "put", call: "jira.issue.update", with: { issueIdOrKey: "= input.issue", properties: [{ key: "bills", value: { paid: true } }] } }] }); })();
  assert.deepEqual(says(all, /"bills"/), []);
});

test("what is wrong in a knowledge base's own file is said where an agent uses it", async () => {
  const at = join(root, "knowledge", "returns", "base.yaml"), run = like("asks", "stock-lookup", (b) => { b.knowledge = [{ base: "returns" }]; }), of = () => says(run(), /^knowledge/);
  const good = "patchbay: 1\nname: returns\ntitle: Returns\nabout: What may be sent back\nsources:\n  - { id: files, from: folder, path: files }\n";
  assert.deepEqual(says(like("only-asks", "stock-lookup", (b) => { b.platforms = []; delete b.tools; b.tests = []; b.knowledge = [{ base: "returns" }]; })(), /^platforms/), []);
  assert.equal(says(like("only-asks", "stock-lookup", (b) => { b.platforms = []; delete b.tools; b.tests = []; })(), /^platforms: pick at least one/).length, 1);
  writeFileSync(at, good); rmSync(join(root, "knowledge", "returns", ".built"), { recursive: true, force: true });
  assert.match(of().join("\n"), /has not been read yet.*patchbay kb build returns/);
  await buildAt(root, "returns", {}); assert.deepEqual(of(), []);
  writeFileSync(at, `${good}colour: blue\n`); assert.match(of().join("\n"), /knowledge\/returns\/base\.yaml:7  colour: there is no "colour" here/);
  writeFileSync(at, ""); assert.match(of().join("\n"), /base\.yaml/);
  writeFileSync(at, good.replace("path: files", "path: papers")); assert.match(of().join("\n"), /there is nothing at knowledge\/returns\/papers/);
  writeFileSync(at, good.replace(/sources:[^]*/, "sources: []\n")); assert.match(of().join("\n"), /there is nothing in returns yet/);
});

test("a script is held to what the tool takes, as a model would be", () => {
  const all = (value: unknown) => says(like("typed", "stock-lookup", (b) => {
    b.tools[0].input.sold = { type: "yes/no", about: "Whether it is sold out" }; b.tests = [{ name: "a look", say: ["x"], script: [{ use: "find_lamp", with: { name: "Brindle", sold: value } }, { say: "ok" }], then: [] }];
  })(), /^tests.*sold/);
  assert.match(all("no").join(), /for "find_lamp", "sold" must be true or false, not "no"/); assert.deepEqual(all(false), []); assert.deepEqual(all("{results.find_lamp.lamps}"), []); assert.deepEqual(all("results.find_lamp.lamps"), []); assert.deepEqual(all("= results.find_lamp.lamps"), []);
});

test("a member of a team with no name is told so", () => {
  assert.ok(says(like("crew", "stock-lookup", (b) => { b.team = { how: "lead", members: [{ bogus: 1 }] }; })(), /^team.*"agent" is needed/).length);
});

test("a file with a slip in every line gives one stop, not hundreds", () => {
  const run = like("tabs", "stock-lookup", () => {}); writeFileSync(join(root, "agents/tabs/agent.yaml"), `name: tabs\n${"\t- { a: 1\n".repeat(400)}`);
  const all = run(); assert.equal(all.length, 1, JSON.stringify(all).slice(0, 2000)); assert.ok(all[0]!.line && all[0]!.says.length < 400);
});

test("a list that a call leaves out is told as such from a later step of a flow too, with no other field put in its place", () => {
  const all = like("left-out", "first-days", (b) => {
    b.platforms.push({ id: "shopify", as: "service", auth: "key" });
    b.flows[0].steps.unshift(
      { id: "look", title: "Find the order", do: [{ id: "orders", call: "shopify.admin.orders.list", with: { first: 1 } }] },
      { id: "tell", title: "Say what was in it", do: [{ id: "post", call: "slack.chat.post-message", with: { channel: "C0YARD0001", text: "{steps.look.orders.nodes[0].lineItems.nodes}" } }] },
    );
  })().filter((p) => /lineItems/.test(p.says));
  assert.equal(all.length, 1, JSON.stringify(all)); assert.match(all[0]!.says, /does not ask for "nodes\.lineItems.*Open each by itself with shopify\.admin\.order\.get/); assert.equal(all[0]!.fixes?.length ?? 0, 0);
});

test("an agent with only a knowledge base needs no platform and no tool; with nothing at all it is told both", () => {
  const bare = (name: string, knowledge?: object[]) => like(name, "first-days", (b) => { for (const k of Object.keys(b)) if (!["patchbay", "name", "title", "job", "instructions", "model"].includes(k)) delete b[k]; b.starts = [{ on: "message" }]; b.fronts = [{ id: "web" }]; b.rules = { ask: { send: "always" } }; b.host = { id: "docker" }; if (knowledge) b.knowledge = knowledge; })().filter((p) => p.level === "stop");
  assert.deepEqual(bare("only-reads", [{ base: "yard-safety" }]).map((p) => `${p.at}: ${p.says}`), []);
  assert.deepEqual(bare("does-nothing").map((p) => p.at).sort(), ["platforms", "tools"]);
});

test("a test may give what the customer added: a field, a record, and a table that only a statement reaches", () => {
  const given = (name: string, id: string, call: string, sent: object, records: object) => says(like(name, "first-days", (b) => {
    b.platforms.push({ id, as: "service", auth: "oauth-code" }); b.tools.push({ name: "look", use: "Looks it up", steps: [{ id: "got", call, with: sent }] });
    b.tests = [{ name: "it looks", say: ["Look it up"], given: records, script: [{ use: "look", with: {} }, { say: "Done" }], then: [{ calls: call }] }];
  })(), /tests\.0?.*(has no|records)/);
  const soql = { q: "SELECT Id FROM Contact" }, one = "salesforce.contact.get";
  assert.deepEqual(given("own-field", "salesforce", one, { id: "003A" }, { "salesforce.Contact": [{ Id: "003A", LastName: "Oake", Customer_Number__c: "C-104" }], "salesforce.Branch__c": [{ Id: "a01", Name: "Falmouth" }] }), []);
  assert.equal(given("own-slip", "salesforce", one, { id: "003A" }, { "salesforce.Contact": [{ Id: "003A", LastNam: "Oake" }] }).length, 1);
  assert.deepEqual(given("own-table", "snowflake", "snowflake.sqlapi.statements.submit", { statement: "select * from BRANCH_USE" }, { "snowflake.BRANCH_USE": [{ BRANCH: "Falmouth", VISITS: 12 }] }), []);
  assert.deepEqual(given("own-query", "netsuite", "netsuite.suiteql.query", { q: "SELECT id FROM branchuse" }, { "netsuite.branchuse": [{ id: 1 }] }), []);
  assert.equal(given("no-query", "netsuite", "netsuite.suiteql.query", { q: "SELECT id FROM branchuse" }, { "netsuite.branchuses": [{ id: 1 }] }).length, 1);
});

test("nobody is told to take paging out: a call that has pages is told as such, with the one that can be read to the end", () => {
  const on = (name: string, id: string, call: string, sent: object) => like(name, "first-days", (b) => { if (!b.platforms.some((p: any) => p.id === id)) b.platforms.push({ id, as: "service", auth: "key" }); b.tools.push({ name: "look", use: "Looks it up", steps: [{ id: "got", call, with: sent, pages: 5 }] }); })().filter((p) => p.at.endsWith(".pages") || /page/.test(p.says));
  const jira = on("paged-jira", "jira", "jira.search.jql.search", { jql: "project = IT", maxResults: 100 });
  assert.equal(jira.length, 1); assert.match(jira[0]!.says, /only the first page of jira\.search\.jql\.search is read.*nextPageToken.*jira\.search\.jql\.list reads the same/);
  assert.deepEqual(jira[0]!.fixes?.map((f) => f.label), ["Use jira.search.jql.list"]); assert.match(JSON.stringify(jira[0]!.fixes![0]!.patch), /"call":"jira\.search\.jql\.list"/);
  assert.deepEqual(on("paged-twin", "jira", "jira.search.jql.list", { jql: "project = IT" }), []);
  const other = on("paged-hubspot", "hubspot", "hubspot.calls.search", { limit: 10 }).filter((p) => p.at.endsWith(".pages"));
  assert.match(other[0]!.says, /only the first page/); assert.doesNotMatch(JSON.stringify(other), /Leave it out|null/);
});

test("a tool may give back a link put together or fixed words, and what is said of words that read nothing can be done", () => {
  const give = (name: string, x: string) => like(name, "stock-lookup", (b) => { b.tools[0].give = { ...b.tools[0].give, x }; })().filter((p) => p.at.endsWith(".give.x"));
  const own = openAgent(root, "stock-lookup").sheet.blueprint.tools![0]!.steps!.at(-1)!.id;
  for (const [i, ok] of [`https://lamps.example/list/{steps.${own}}`, '= "agree"', `= "https://lamps.example/" + steps.${own}`].entries()) assert.deepEqual(give(`gives-${i}`, ok), [], ok);
  assert.match(give("gives-slip", "https://lamps.example/{steps.nowhere.id}")[0]!.says, /no earlier step is called "nowhere"/);
  for (const [i, bad] of ["agree_assessment", '"agree_assessment"', `'https://lamps.example/' + steps.${own}`].entries()) {
    const said = give(`gives-bad-${i}`, bad); assert.equal(said.length, 1, bad); assert.match(said[0]!.says, /reads nothing\. To /);
    const now = (said[0]!.fixes![0]!.patch as any).tools; assert.deepEqual(give(`gives-mended-${i}`, Object.values<any>(now)[0].give.x), [], bad);
  }
});
