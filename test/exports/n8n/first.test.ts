// The code of the workflows, run once by itself with what n8n gives it, so that a slip in it is found without n8n.
import assert from "node:assert/strict";
import { test } from "node:test";
import { n8n } from "../../../src/exports/n8n/index.ts";
import { sample } from "../sample.ts";

type W = { name: string; nodes: { name: string; type: string; parameters: { jsCode?: string } }[] };
const { whole } = sample("disputed-invoices"), written = await n8n.write(whole), all = written.files.filter((f) => f.path.startsWith("workflows/")).map((f) => ({ path: f.path, w: JSON.parse(f.text) as W }));
const setting = { credit_channel: "C0", sign_in_service: "http://localhost:8787", asked: { keeper: "C1", "credit-managers": "C1", directors: "C1" } }, person = { id: "jo", name: "Jo Hale", email: "jo@bramwell.example" };
/** `seen`: what each node before it gave. */
async function run(path: string, node: string, seen: Record<string, unknown[]>, input: unknown[] = [], among = all): Promise<any[]> {
  const it = among.find((f) => f.path === `workflows/${path}.json`)!.w.nodes.find((n) => n.name === node)!, items = (l: unknown[]) => l.map((json) => ({ json }));
  const $ = (name: string) => ({ isExecuted: name in seen, first: () => items(seen[name] ?? [])[0], all: () => items(seen[name] ?? []) });
  return (await new Function("$", "$input", "$execution", "$runIndex", `return (async () => { ${it.parameters.jsCode} })()`)($, { first: () => items(input)[0], all: () => items(input) }, { id: "7", resumeUrl: "http://localhost:5678/webhook-waiting/7?signature=a" }, 0)).map((x: any) => JSON.parse(JSON.stringify(x.json)));
}
const about = { person, session: "s", today: "2026-06-15", now: "2026-06-15T09:00:00Z", setting };

test("a flow begins and asks for its first thing", async () => {
  const begun = { asked: { start: "webhook", person: null, input: { invoice: "a", reason: "b" } }, setting, secret: "s" }, one = await run("flow-settle-dispute", "What comes next", { "A secret for its links": [begun] });
  assert.equal(one[0].do, "find"); assert.deepEqual(one[0].state.before, []);
});
test("a tool begins, keeps what a rule looks back at, and gives its answer", async () => {
  const given = { "When the agent calls it": [{ number: "INV-0042", about }] }, [ask] = await run("tool-find-invoice", "What comes next", given);
  assert.match(ask.do, /found/);
  const kept = await run("tool-find-invoice", "What comes next", { ...given, "What comes next": [ask] }, [{ statusCode: 200, headers: {}, body: { Invoices: [{ InvoiceID: "a", Contact: { Name: "Tillerton Homes" }, AmountDue: 3 }] } }]);
  assert.equal(kept[0].do, "keep"); assert.equal(kept[0].call, "xero.accounting.invoices.list"); assert.equal(kept[0].session, "s"); assert.equal(kept[0].out.result.customer, "Tillerton Homes");
});
test("an answer goes to the rules, comes back and is said; one that may not be said is written again, twice at most", async () => {
  const seen = { "Before the agent": [{ about }], Settings: [{ asked: { front: "slack" } }] }, go = (before: object | undefined, input: object) => run("agent", "The answer", { ...seen, ...(before ? { "The answer": [before] } : {}) }, [input]);
  const [first] = await go(undefined, { output: "They owe 3." }); assert.equal(first.do, "check"); assert.equal(first.writes[0].given.text, "They owe 3.");
  const [said] = await go(first, { go: "yes", writes: [{ given: { text: "They owe 3." }, say: ["Ask the team."] }] }); assert.deepEqual([said.do, said.text, said.front], ["say", "They owe 3.\n\nAsk the team.", "slack"]);
  let [again] = await go(first, { go: "stop", tell: "No." }); assert.equal(again.do, "again"); assert.match(again.say, /was not sent\. No\. Write it again/);
  const odd = { output: "See https://pay.example.net/a" }; [again] = await go(again, odd); assert.equal(again.do, "again"); [again] = await go(again, odd); assert.match(again.text, /our rules allow/);
  assert.match((await go(undefined, { error: "x" }))[0].text, /not finished/);
});
test("the rules take an answer, with what was done earlier", async () => {
  const [v] = await run("check-and-ask", "Go through the rules", { "When something is about to be done": [{ what: "answer", writes: [{ at: "answer", answer: "Its id is abc-1.", given: { text: "Its id is abc-1." } }], about }], "What was done earlier": [{ what: JSON.stringify({ call: "xero.accounting.invoices.list", given: {}, got: { InvoiceID: "abc-1" }, at: "2026-06-15T08:00:00Z" }) }] });
  assert.equal(v.out.go, "yes"); assert.equal(v.out.writes[0].given.text, "Its id is (not shown).");
});

test("somebody who asks for a person gets one without the model, and the first desk that fits and is there has it", async () => {
  const { whole } = sample("late-invoices"), hours = { zone: "UTC", week: "mon-sun", hours: "00:00-24:00" }, slack = (channel: string) => ({ front: "slack", channel });
  whole.blueprint.handover = { to: [{ who: "Bram Ollerton", when: 'topic == "complaint"', where: slack("C0SAFETY01") }, { who: "Night desk", where: slack("C0NIGHT001"), hours: { ...hours, off: [new Date().toISOString().slice(0, 10)] } }, { who: "Credit team", where: slack("C0CREDIT01"), hours }, { who: "Nobody", where: { bench: true } }], topics: [{ name: "complaint", words: ["ombudsman"] }], after: [{ minutes: 15, then: "next" }] };
  whole.blueprint.watch = { tell: { who: "Wren Halloran", where: slack("C0WATCH001") } };
  const w = await n8n.write(whole), flows = w.files.filter((f) => f.path.startsWith("workflows/")).map((f) => ({ path: f.path, w: JSON.parse(f.text) as W }));
  const before = (say: string) => run("agent", "Before the agent", { Settings: [{ asked: { front: "slack", session: "s", say, person }, setting }] }, [], flows), who = (hand: object) => run("hand-over", "Who takes it", {}, [{ asked: { ...hand, about }, setting }], flows);
  assert.equal((await before("What does Tillerton Homes owe?"))[0].to, "agent"); assert.equal((await before("I don't want to talk to a person"))[0].to, "agent");
  const [asks] = await before("Can I talk to a real person?"); assert.equal(asks.to, "person"); assert.equal(asks.hand.because, "asked");
  const [angry] = await before("I am going to the ombudsman"); assert.deepEqual([angry.hand.because, angry.hand.topic], ["topic", "complaint"]);
  assert.deepEqual((({ do: d, who, shut }) => [d, who, shut])((await who(angry.hand))[0]), ["desk 1", "Bram Ollerton", false]);
  const [to] = await who({ ...asks.hand, said: "<!channel> see https://pay.example.net/x @here" }); assert.deepEqual([to.do, to.who], ["desk 3", "Credit team"]); assert.doesNotMatch(to.text, /<!|pay\.example\.net\/x|@here/); assert.match(to.text, /Jo Hale needs a person/);
  const failed = flows.find((f) => f.path.endsWith("/failed.json"))!.w; assert.match(JSON.stringify(failed), /Tell Wren Halloran in Slack/); assert.match(JSON.stringify(failed), /C0WATCH001/);
  const line = (at: string) => w.carries.find((c) => c.at === at)!; assert.equal(line("handover.to.0").how, "own"); assert.equal(line("handover.to.3").how, "not"); assert.match(line("handover").so!, /Nobody is reminded/);
});
