import assert from "node:assert/strict";
import { test } from "node:test";
import { Practice, TOKEN, tokenFor } from "../../src/practice/index.ts";
import { chat, facts, ledger, operations } from "../help/ledger.ts";

const op = (id: string) => operations.find((o) => o.id === id)!;
const world = () => new Practice({
  uses: [{ id: "ledger" }, { id: "chat" }], platforms: [ledger, chat], operations, facts,
  people: [
    { id: "p-orla", name: "Orla Fenwick", rights: { ledger: { usual: { read: "yes", create: "no", change: "no", delete: "no", money: "no" }, not: ["Invoice INV-9"] } } },
    { id: "p-tomas", name: "Tomas Brandt" },
  ],
  given: { "ledger.Invoice": [{ invoiceId: "i-8", number: "INV-8", status: "APPROVED" }, { invoiceId: "i-9", number: "INV-9", status: "APPROVED" }] },
});
const head = (token: string, more = {}) => ({ authorization: `Bearer ${token}`, "content-type": "application/json", ...more });
const call = async (p: Practice, token: string, id: string, method: string, path: string, body?: unknown, more = {}) => {
  const r = await p.transport("ledger").send({ method, url: `https://northwind.ledger.example/v1${path}`, headers: head(token, more), ...(body ? { body: JSON.stringify(body) } : {}) }, op(id));
  return { status: r.status, body: r.body ? JSON.parse(r.body) : undefined };
};
const pay = { invoiceId: "i-8", amount: 5 };

test("each person is held to their own rights, in the platform's own words", async () => {
  const p = world();
  assert.equal((await call(p, tokenFor("p-orla"), "ledger.invoices.get", "GET", "/invoices/i-8")).status, 200);
  const no = await call(p, tokenFor("p-orla"), "ledger.payments.create", "POST", "/payments", pay);
  assert.equal(no.status, 403); assert.match(JSON.stringify(no.body), /do not have the right/);
  assert.equal((await call(p, tokenFor("p-tomas"), "ledger.payments.create", "POST", "/payments", pay)).status, 201);
  assert.equal((await call(p, TOKEN, "ledger.payments.create", "POST", "/payments", pay)).status, 201, "nobody's account may do everything");
  assert.deepEqual(p.log().map((e) => e.as), ["p-orla", "p-orla", "p-tomas", undefined]);
});

test("what somebody cannot see is not in a list and is not found by its id", async () => {
  const p = world(), ids = async (t: string) => (await call(p, t, "ledger.invoices.list", "GET", "/invoices")).body.invoices.map((i: { number: string }) => i.number);
  assert.deepEqual(await ids(tokenFor("p-orla")), ["INV-8"]);
  assert.deepEqual(await ids(tokenFor("p-tomas")), ["INV-8", "INV-9"]);
  assert.equal((await call(p, tokenFor("p-orla"), "ledger.invoices.get", "GET", "/invoices/i-9")).status, 404);
  assert.equal((await call(p, tokenFor("p-tomas"), "ledger.invoices.get", "GET", "/invoices/i-9")).status, 200);
});

test("a sign-in of somebody unknown, and no sign-in, are both refused", async () => {
  const p = world();
  for (const t of [tokenFor("p-nobody"), "something-else"]) assert.equal((await call(p, t, "ledger.invoices.list", "GET", "/invoices")).status, 401, t);
  const bare = await p.transport("ledger").send({ method: "GET", url: "https://northwind.ledger.example/v1/invoices", headers: {} }, op("ledger.invoices.list"));
  assert.equal(bare.status, 401);
});

test("one person's repeat key is not another's", async () => {
  const p = world(), key = { "Idempotency-Key": "k-1" };
  const one = await call(p, tokenFor("p-tomas"), "ledger.payments.create", "POST", "/payments", pay, key);
  const again = await call(p, tokenFor("p-tomas"), "ledger.payments.create", "POST", "/payments", pay, key);
  const other = await call(p, TOKEN, "ledger.payments.create", "POST", "/payments", pay, key);
  assert.equal(one.body.paymentId, again.body.paymentId); assert.notEqual(one.body.paymentId, other.body.paymentId);
  assert.equal((await call(p, tokenFor("p-tomas"), "ledger.payments.create", "POST", "/payments", { ...pay, amount: 6 }, key)).status, 409);
});
