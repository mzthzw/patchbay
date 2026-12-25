// Agents as they stand in a repo, through the commands a person types: a flow of three weeks with a promise on the clock and
// rules inside it, and a team that passes the conversation to it.
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { repo } from "../help/repo.ts";

const { root, run } = await repo(); cpSync(join(import.meta.dirname, "repairs"), root, { recursive: true });
const TICKET = JSON.stringify({ issue: { key: "HOME-9", fields: { summary: "9 Tarn Side" } } });

test("both pass the check, which says how the flow is started", async () => {
  const r = await run(["check", "repairs"]); assert.ok(r.ok, r.text);
  assert.match(r.text, /flow damp: The model starts it, by its name damp, .* It starts by itself: an issue is created in Jira\./);
  const f = await run(["check", "front-door"]); assert.ok(f.ok, f.text);
});
test("their own tests pass: every way through the flow, and the team that hands over to it", async () => {
  for (const [a, n] of [["repairs", 6], ["front-door", 1]] as const) { const r = await run(["test", a]); assert.match(r.text, new RegExp(`${n} of ${n} tests? pass`), r.text); }
});
test("a try starts it by its own start, answers with a form, and lets the weeks pass", async () => {
  const r = await run(["try", "repairs", "--start", "damp.0", "--event", TICKET, "--approve", "yes", "--form", '{"found":"A broken gutter","cost":300}', "--after", "4 weeks"]);
  assert.ok(r.ok, r.text); assert.match(r.text, /purchase-orders\.create/); assert.match(r.text, /4 weeks later[\s\S]*9 Tarn Side should be dry/);
});
test("a try that has ended by then still shows what happened", async () => {
  const r = await run(["try", "repairs", "--start", "damp.0", "--event", TICKET, "--approve", "no", "--after", "4 days"]);
  assert.match(r.text, /answered no/); assert.match(r.text, /4 days later: nothing changed/); assert.doesNotMatch(r.text, /purchase-orders/);
});
test("with no model signed in, a flow is offered and started by the words of its title", async () => {
  const r = await run(["try", "repairs", "What can you do?"]); assert.match(r.text, /I can do this:\n- See a damp home through/);
  const s = await run(["try", "repairs", 'See a damp home through, ticket HOME-7, home "4 Quay Row"']); assert.match(s.text, /waiting for surveyors/, s.text);
});
test("a team's test may name only what somebody in it does", async () => {
  const { readFileSync, writeFileSync } = await import("node:fs"), at = join(root, "agents/front-door/agent.yaml"), was = readFileSync(at, "utf8");
  writeFileSync(at, was.replace("use: damp", "use: dump").replace("purchase-orders.create", "invoices.create"));
  const r = await run(["check", "front-door"]); writeFileSync(at, was);
  assert.match(r.text, /there is no tool "dump"/); assert.match(r.text, /nothing it does makes "xero\.accounting\.invoices\.create"/);
});
