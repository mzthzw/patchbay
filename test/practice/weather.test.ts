import assert from "node:assert/strict";
import { test } from "node:test";
import { Practice, TOKEN } from "../../src/practice/index.ts";
import { chat, facts, ledger, operations } from "../help/ledger.ts";

const op = (id: string) => operations.find((o) => o.id === id)!;
const H = { "x-key": TOKEN, authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
const world = () => new Practice({ uses: [{ id: "ledger" }, { id: "chat" }], platforms: [ledger, chat], operations, facts });
const get = (p: Practice, path = "/invoices", id = "ledger.invoices.list") => p.transport("ledger").send({ method: "GET", url: `https://northwind.ledger.example/v1${path}`, headers: H }, op(id));
const say = (p: Practice, more: Record<string, string> = {}) => p.transport("chat").send({ method: "POST", url: "https://api.chat.example/messages", headers: { ...H, ...more }, body: JSON.stringify({ channel: p.records("chat.Channel")[0]!.id, text: "Hello there, all" }) }, op("chat.messages.send"));

test("slow: the answer is right and took 45 seconds by the test's clock", async () => {
  const p = world(); p.weather({ platform: "ledger", does: "is slow" });
  const r = await get(p); assert.equal(r.status, 200); assert.equal(r.took, 45_000);
  p.weather({ platform: "ledger", does: "is well" }); assert.equal((await get(p)).took, undefined);
});
test("down: the line drops, then it says so, and nothing is done", async () => {
  const p = world(); p.weather({ platform: "chat", does: "is down", times: 2 });
  await assert.rejects(say(p), /fetch failed/); assert.equal((await say(p)).status, 503);
  assert.ok((await say(p)).status < 300, "it is back after two");
  assert.equal((await get(p)).status, 200, "the other platform was never down");
});
test("says no, for one call only and from the second time on", async () => {
  const p = world(); p.weather({ platform: "ledger", does: "says no", call: "ledger.invoices.*", from: 2 });
  assert.equal((await get(p)).status, 200); assert.equal((await get(p)).status, 403); assert.equal((await get(p, "/customers", "ledger.customers.list")).status, 200);
});
test("answers twice: a write is done though its answer is lost, and a key keeps the second try from doing it again", async () => {
  const count = (p: Practice) => p.records("chat.Message").filter((r) => r.made).length;
  const bare = world(); bare.weather({ platform: "chat", does: "answers twice" });
  await assert.rejects(say(bare), /fetch failed/); await say(bare); assert.equal(count(bare), 2);
  const keyed = new Practice({ uses: [{ id: "chat" }], platforms: [chat], operations: operations.filter((o) => o.id.startsWith("chat.")), facts: { chat: { platform: "chat", read: "2026-06-01", before: [], ways: [], holds: [], ...(facts as Record<string, object>).chat, repeat: { header: "Idempotency-Key", on: { methods: ["POST"] }, says: "", from: "" } } as never } }); keyed.weather({ platform: "chat", does: "answers twice" });
  await assert.rejects(say(keyed, { "idempotency-key": "k1" }), /fetch failed/); await say(keyed, { "idempotency-key": "k1" }); assert.equal(count(keyed), 1);
  const p = world(); const once = JSON.parse((await get(p)).body).invoices; p.weather({ platform: "ledger", does: "answers twice" });
  const twice = JSON.parse((await get(p)).body).invoices; assert.equal(twice.length, once.length + 1); assert.deepEqual(twice[0], twice[1]);
});
test("leaves out fields: those named, or every second one not promised, and never what is", async () => {
  const p = world(), whole = JSON.parse((await get(p)).body).invoices[0];
  p.weather({ platform: "ledger", does: "leaves out fields", fields: ["dueDate"] });
  const named = JSON.parse((await get(p)).body).invoices[0]; assert.ok("dueDate" in whole && !("dueDate" in named)); assert.equal(Object.keys(named).length, Object.keys(whole).length - 1);
  const q = world(); q.weather({ platform: "ledger", does: "leaves out fields" });
  const some = JSON.parse((await get(q)).body).invoices[0]; assert.ok(Object.keys(some).length < Object.keys(whole).length); assert.ok("customerId" in some && "invoiceId" in some && "lines" in some);
});
test("limits: 429 twice, saying how long to wait", async () => {
  const p = world(); p.weather({ platform: "ledger", does: "limits" });
  const r = await get(p); assert.equal(r.status, 429); assert.equal(r.headers["Retry-After"], "30"); assert.equal((await get(p)).status, 429); assert.equal((await get(p)).status, 200);
});
