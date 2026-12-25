import assert from "node:assert/strict";
import { request } from "node:http";
import { after, before, test } from "node:test";
import { Practice, TOKEN } from "../../src/practice/index.ts";
import { routesOf, servePractice } from "../../src/practice/serve.ts";
import { soapRequest } from "../../src/runtime/soap.ts";
import type { Operation } from "../../src/catalogue/types.ts";
import { chat, facts, ledger, operations } from "../help/ledger.ts";

const practice = new Practice({ uses: [{ id: "ledger" }, { id: "chat" }], platforms: [ledger, chat], operations, facts, given: { "ledger.Invoice": [{ invoiceId: "i-1", number: "INV-1", status: "APPROVED" }] } });
const H = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
let at: Awaited<ReturnType<typeof servePractice>>;
before(async () => { at = await servePractice(practice); });
after(() => at.close());

test("a plain request over HTTP is answered as the platform would", async () => {
  const one = await fetch(`${at.url}/ledger/invoices/i-1`, { headers: H });
  assert.equal(one.status, 200); assert.equal((await one.json()).number, "INV-1");
  const list = await fetch(`${at.url}/ledger/invoices?status=APPROVED`, { headers: H });
  assert.equal((await list.json()).invoices.length, 1);
  const paid = await fetch(`${at.url}/ledger/payments`, { method: "POST", headers: H, body: JSON.stringify({ invoiceId: "i-1", amount: 3 }) });
  assert.equal(paid.status, 201); assert.equal(practice.records("ledger.Payment").at(-1)!.data.amount, 3);
});

test("a wrong platform or address says what there is", async () => {
  const p = await fetch(`${at.url}/other/x`, { headers: H }); assert.equal(p.status, 404); assert.match((await p.json()).error, /\/ledger, \/chat/);
  const a = await fetch(`${at.url}/ledger/nothing`, { headers: H }); assert.equal(a.status, 404); assert.match((await a.json()).error, /GET \/nothing/);
  assert.equal((await fetch(`${at.url}/ledger/invoices`)).status, 401);
});

test("a request that names another host is refused", async () => {
  const status = await new Promise<number>((done, no) => { request({ host: "127.0.0.1", port: at.port, path: "/ledger/invoices", headers: { ...H, host: "elsewhere.example" } }, (r) => { r.resume(); done(r.statusCode!); }).on("error", no).end(); });
  assert.equal(status, 403);
});

test("a line that drops drops here too", async () => {
  practice.trouble("ledger", { times: 1 });
  await assert.rejects(fetch(`${at.url}/ledger/invoices`, { headers: H }));
  assert.equal((await fetch(`${at.url}/ledger/invoices`, { headers: H })).status, 200);
});

test("one address with many calls is told apart by what the body asks for", () => {
  const T = { type: "string" } as const;
  const soap = (name: string): Operation => ({ id: `hr.${name}`, source: "x", title: name, record: "Worker", effect: "read", params: [], body: { type: "object", fields: { Id: T } }, call: { protocol: "soap", method: "POST", path: "/hr", element: `{urn:hr}${name}_Request`, action: name } }) as unknown as Operation;
  const gql = (name: string): Operation => ({ id: `gl.${name}`, source: "x", title: name, record: "Issue", effect: "read", params: [], call: { protocol: "graphql", method: "POST", path: "/graphql", action: name } }) as unknown as Operation;
  const ops = [soap("Get_Workers"), soap("Get_Worker"), gql("issues"), gql("issue")], find = routesOf(ops), q = new URLSearchParams();
  assert.equal(find("POST", "/hr", q, soapRequest(ops[1]!, { Id: "1" }))?.id, "hr.Get_Worker");
  assert.equal(find("POST", "/hr", q, soapRequest(ops[0]!, { Id: "1" }))?.id, "hr.Get_Workers");
  assert.equal(find("POST", "/graphql", q, JSON.stringify({ query: "query { issue(id: 1) { id } }" }))?.id, "gl.issue");
  // By the first thing it asks for, and not by a name further in.
  const two = routesOf([gql("customer"), gql("order"), gql("refundCreate")]), said = (query: string) => two("POST", "/graphql", q, JSON.stringify({ query }))?.id;
  assert.equal(said("query { order(id: 1) { id customer { id } } }"), "gl.order"); assert.equal(said("query customer($id: ID! = \"{\") { found: order(id: $id) { customer { id } } }"), "gl.order");
  assert.equal(said("mutation refundCreate($input: RefundInput!) { refundCreate(input: $input) { order { id } } }"), "gl.refundCreate"); assert.equal(said("{ customer(id: 1) { id } }"), "gl.customer"); assert.equal(said("{ shop { order } }"), undefined);
  assert.equal(find("GET", "/hr", q, ""), undefined);
});

test("of two addresses that fit, the one written out wins", () => {
  const rest = (id: string, path: string): Operation => ({ id, source: "x", title: id, record: "User", effect: "read", params: [], call: { protocol: "rest", method: "GET", path } }) as unknown as Operation;
  const find = routesOf([rest("a.get", "/users/{id}"), rest("a.me", "/users/me")]), q = new URLSearchParams();
  assert.equal(find("GET", "/users/me", q, "")?.id, "a.me"); assert.equal(find("GET", "/users/7", q, "")?.id, "a.get");
});
