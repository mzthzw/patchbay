import assert from "node:assert/strict";
import { test } from "node:test";
import { connect } from "../dev/app/connect.ts";

const names: Record<string, string> = { stripe: "Stripe", docusign: "DocuSign", slack: "Slack", xero: "Xero" };
test("the stand-in signs in, goes away and comes back, and forgets", async () => {
  const events: string[] = [], it = connect({ none: true, users: () => [], uses: () => ["stripe"], nameOf: (id) => names[id], tell: (e) => { if (e.type === "connection") events.push(e.connection.state); } });
  const ask = async (path: string, method = "GET", body: unknown = {}, q = "") => { let got: any; await it.answer(`/api/connections${path}`, new URLSearchParams(q), method, body, (b) => { got = b; }); return got; };
  const [c] = await ask("", "GET", {}, "platform=stripe"), key = c.ways.find((w: { kind: string }) => w.kind === "key"), app = c.ways.find((w: { kind: string }) => w.kind === "app"); assert.equal(c.state, "practice"); assert.equal(c.ways[0].kind, "mcp");
  assert.match((await ask("/stripe/start", "POST", { way: key.id, to: "sandbox", whose: "service", fields: { key: "wrong" } })).error, /Stripe did not take that/);
  const few = await ask("/stripe/start", "POST", { way: key.id, to: "sandbox", whose: "service", fields: { key: "sk_test_few" } }); assert.equal(few.connection.missing.length, 1); assert.deepEqual(few.connection.saved.map((s: { name: string }) => s.name), ["key"]); assert.doesNotMatch(JSON.stringify(few), /sk_test_few/);
  assert.match((await ask("/stripe/start", "POST", { way: app.id, to: "live", whose: "person", fields: {} })).open, /pretend/); await ask("/stripe/pretend", "POST", { yes: true });
  assert.deepEqual(events, ["connected", "waiting", "connected"]); assert.equal(it.list().length, 2); assert.equal((await ask("/stripe", "DELETE", {}, "whose=person")).length, 1);
});
