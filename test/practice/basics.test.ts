import assert from "node:assert/strict";
import { test } from "node:test";
import { Practice, TOKEN, type World } from "../../src/practice/index.ts";
import { chat, facts, ledger, operations } from "../help/ledger.ts";

const op = (id: string) => operations.find((o) => o.id === id)!;
const world = (more: Partial<World> = {}) => new Practice({ uses: [{ id: "ledger" }, { id: "chat" }], platforms: [ledger, chat], operations, facts, ...more });
const H = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
const call = async (p: Practice, id: string, path: string, body?: unknown, more = {}) => {
  const o = op(id), r = await p.transport(id.split(".")[0]!).send({ method: o.call.method, url: `https://northwind.ledger.example/v1${path}`, headers: { ...H, ...more }, ...(body ? { body: JSON.stringify(body) } : {}) }, o);
  return { status: r.status, headers: r.headers, body: r.body ? JSON.parse(r.body) : undefined };
};

test("the same seed gives the same records, another gives others", async () => {
  const list = async (seed?: string) => JSON.stringify((await call(world(seed ? { seed } : {}), "ledger.invoices.list", "/invoices")).body);
  assert.equal(await list(), await list()); assert.notEqual(await list(), await list("other"));
});

test("records agree with each other: an invoice's customer can be read", async () => {
  const p = world(), { invoices } = (await call(p, "ledger.invoices.list", "/invoices")).body;
  assert.ok(invoices.length >= 5);
  for (const i of invoices) assert.equal((await call(p, "ledger.customers.get", `/customers/${i.customerId}`)).status, 200);
});

test("made, read back, changed and taken away", async () => {
  const p = world(), { customers } = (await call(p, "ledger.customers.list", "/customers")).body;
  const made = await call(p, "ledger.invoices.create", "/invoices", { customerId: customers[0].customerId, reference: "PO-7", lines: [{ description: "Paint", quantity: 2, unitAmount: 15 }] });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  const at = `/invoices/${made.body.invoiceId}`;
  assert.equal((await call(p, "ledger.invoices.get", at)).body.reference, "PO-7");
  assert.equal((await call(p, "ledger.invoices.update", at, { dueDate: "2026-07-01" })).body.dueDate, "2026-07-01");
  assert.equal((await call(p, "ledger.invoices.delete", at)).status < 300, true);
  assert.equal((await call(p, "ledger.invoices.get", at)).status, 404);
});

test("what breaks the description is refused, with the field named", async () => {
  const p = world();
  const none = await call(p, "ledger.invoices.create", "/invoices", { reference: "x" });
  assert.equal(none.status, 400); assert.match(JSON.stringify(none.body), /customerId/);
  const odd = await call(p, "ledger.invoices.list", "/invoices?status=LATE");
  assert.equal(odd.status, 400); assert.match(JSON.stringify(odd.body), /APPROVED/);
});

test("the platform's own rules hold: what a new one needs, how a status moves, how long a text is", async () => {
  const p = world({ given: { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-1", status: "PAID" }] } });
  const { customers } = (await call(p, "ledger.customers.list", "/customers")).body, lines = [{ description: "Paint", unitAmount: 1 }];
  assert.match(JSON.stringify((await call(p, "ledger.invoices.create", "/invoices", { customerId: customers[0].customerId, lines })).body), /needs a reference/);
  assert.match(JSON.stringify((await call(p, "ledger.invoices.create", "/invoices", { customerId: customers[0].customerId, lines, reference: "x".repeat(21) })).body), /at most 20/);
  assert.match(JSON.stringify((await call(p, "ledger.invoices.update", "/invoices/i-1", { status: "DRAFT" })).body), /stays paid/);
});

test("lists come in pages, and a filter is held to", async () => {
  const p = world(), seen: string[] = [];
  let next: string | undefined, turns = 0;
  do { const r = (await call(p, "ledger.invoices.list", `/invoices?limit=5${next ? `&cursor=${encodeURIComponent(next)}` : ""}`)).body; seen.push(...r.invoices.map((i: { invoiceId: string }) => i.invoiceId)); next = r.next; } while (next && ++turns < 9);
  assert.equal(new Set(seen).size, seen.length); assert.equal(seen.length, p.records("ledger.Invoice").length);
  const paid = (await call(p, "ledger.invoices.list", "/invoices?status=PAID")).body.invoices;
  assert.ok(paid.every((i: { status: string }) => i.status === "PAID"));
});

test("what a test gives takes the place of the invented records, filled in believably", async () => {
  const p = world({ given: { "ledger.Invoice": [{ number: "INV-0042", status: "APPROVED", amountDue: 120 }] } });
  const { invoices } = (await call(p, "ledger.invoices.list", "/invoices")).body;
  assert.equal(invoices.length, 1); assert.equal(invoices[0].amountDue, 120); assert.ok(invoices[0].customerId);
  assert.equal(p.record("ledger.Invoice INV-0042")?.status, "APPROVED");
});

test("trouble: a dropped line, a server that is away, an answer that is lost", async () => {
  const p = world();
  p.trouble("ledger", { call: "ledger.invoices.list", times: 1 });
  await assert.rejects(call(p, "ledger.invoices.list", "/invoices"), /fetch failed/);
  p.trouble("ledger", { times: 1, status: 503, wait: 2 });
  const away = await call(p, "ledger.invoices.list", "/invoices"); assert.equal(away.status, 503); assert.equal(away.headers["Retry-After"], "2");
  const [i] = p.records("ledger.Invoice"), before = p.records("ledger.Payment").length;
  await call(p, "ledger.invoices.update", `/invoices/${i!.id}`, { status: "APPROVED" });
  p.trouble("ledger", { call: "ledger.payments.create", times: 1, lost: true });
  const send = () => call(p, "ledger.payments.create", "/payments", { invoiceId: i!.id, amount: 1 }, { "Idempotency-Key": "a" });
  await assert.rejects(send(), /fetch failed/); assert.equal((await send()).status, 201);
  assert.equal(p.records("ledger.Payment").length, before + 1, "the repeat made nothing twice");
});

test("one word for two records: the plain name goes to the one most calls work on, and the other gets what fits", async () => {
  const text = { type: "string" } as const, rec = { type: "object" as const, fields: { id: text, properties: { type: "object" as const, other: text } } }, step = { type: "object" as const, fields: { id: text, stepOrder: text, enrolled: text } };
  const o = (id: string, source: string, method: string, path: string, effect: "read" | "create", result: unknown, more = {}) => ({ id: `ledger.${id}`, source, title: id, record: "contact", effect, call: { method, path }, params: [], result, ...more }) as unknown as World["operations"][number];
  const p = new Practice({ uses: [{ id: "ledger" }], platforms: [ledger], operations: [
    o("steps.list", "sequences", "GET", "/sequence-contacts", "read", { type: "object", fields: { contacts: { type: "array", items: step } } }),
    o("contacts.list", "crm", "GET", "/contacts", "read", { type: "object", fields: { contacts: { type: "array", items: rec } } }), o("contacts.create", "crm", "POST", "/contacts", "create", rec, { body: rec }),
  ], given: { "ledger.Contact": [{ properties: { firstname: "Ivo", agreed: "may pay by 30 June" } }], "ledger.Moonbeam": [{ glow: 1 }] } });
  const op = p.on("ledger"), got = JSON.parse((await op.send({ method: "GET", url: "https://northwind.ledger.example/v1/contacts", headers: H }, o("contacts.list", "crm", "GET", "/contacts", "read", { type: "object", fields: { contacts: { type: "array", items: rec } } }))).body);
  assert.equal(got.contacts.length, 1); assert.equal(got.contacts[0].properties.agreed, "may pay by 30 June");
  assert.deepEqual(p.strays({ "ledger.Contact": [], "ledger.Moonbeam": [] }), ["ledger.Moonbeam"]);
});
