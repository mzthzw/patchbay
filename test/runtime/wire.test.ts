import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import type { Operation, Platform } from "../../src/catalogue/types.ts";
import { signed } from "../../src/runtime/signed.ts";
import { soapAnswer, soapRequest } from "../../src/runtime/soap.ts";
import { answer, blanksOf, build, nextPage } from "../../src/runtime/wire.ts";
import { originOf } from "../../src/runtime/live.ts";
import { breaks, taught } from "../../src/runtime/facts.ts";
import { facts, ledger, operations } from "../help/ledger.ts";

const get = (id: string) => operations.find((o) => o.id === id)!;
const where = { site: "northwind" };
const T = { type: "string" } as const;
const op = (more: Partial<Operation>): Operation => ({ id: "x.y.z", source: "x", title: "X", record: "Thing", effect: "read", params: [], call: { protocol: "rest", method: "GET", path: "/things" }, ...more }) as Operation;
const at: Platform = { ...ledger, id: "x", host: "https://x.example", blanks: [] };

test("a call goes to its own address, with each value in its place", () => {
  assert.equal(build(get("ledger.invoices.get"), ledger, { invoiceId: "a/b c" }, { where }).url, "https://northwind.ledger.example/v1/invoices/a%2Fb%20c");
  assert.equal(build(get("ledger.invoices.list"), ledger, { status: "PAID", limit: 5 }, { where }).url, "https://northwind.ledger.example/v1/invoices?status=PAID&limit=5");
  const made = build(get("ledger.payments.create"), ledger, { invoiceId: "i", amount: 2 }, { where });
  assert.equal(made.method, "POST"); assert.deepEqual(JSON.parse(made.body as string), { invoiceId: "i", amount: 2 });
});
test("a key that stands in the address is put there only as it is sent", () => {
  const bot: Platform = { ...at, host: "https://bots.example/bot{token}", auth: [{ kind: "key", in: "path", name: "token" }] }, send = op({ effect: "send", call: { protocol: "rest", method: "POST", path: "/sendMessage" } });
  const wire = build(send, bot, {}); assert.equal(wire.url, "https://bots.example/bot%7Btoken%7D/sendMessage"); assert.deepEqual(blanksOf(send, bot), []); assert.equal(originOf(send, bot), "https://bots.example");
  assert.equal(signed(wire, bot.auth[0], { token: "7100:AAx-y_z" }).url, "https://bots.example/bot7100:AAx-y_z/sendMessage");
  for (const token of ["a/../../steal", "..", "a?b=c", "a b"]) assert.throws(() => signed(wire, bot.auth[0], { token }), /cannot stand in an address/);
  assert.throws(() => signed({ ...wire, url: "https://bots.example/sendMessage" }, bot.auth[0], { token: "a" }), /no place for the key/);
});
test("nothing climbs out of its place in the address, and nothing is sent half filled in", () => {
  for (const id of ["..", "."]) assert.throws(() => build(get("ledger.invoices.get"), ledger, { invoiceId: id }, { where }), /cannot be/);
  assert.throws(() => build(get("ledger.invoices.get"), ledger, {}, { where }), /needs "invoiceId"/);
  assert.throws(() => build(get("ledger.invoices.list"), ledger, {}, { where: { site: "evil.example/" } }), /part of an address/);
  assert.throws(() => build(get("ledger.invoices.list"), ledger, {}, {}), /site name/);
  assert.throws(() => build(get("ledger.invoices.list"), ledger, { nope: 1 }, { where }), /takes no "nope"/);
  assert.throws(() => build(op({ call: { protocol: "rest", method: "GET", path: "/files/{+path}" }, params: [{ name: "path", in: "path", required: true, type: "string" }] }), at, { path: "a/../../b" }), /cannot be/);
});
test("lists, forms, files and GraphQL are written the way each service reads them", () => {
  const list = (how?: string) => new URL(build(op({ params: [{ name: "ids", in: "query", required: false, type: "string[]", ...(how ? { list: how } : {}) } as never] }), at, { ids: ["a", "b"] }).url).search;
  assert.equal(list(), "?ids=a&ids=b"); assert.equal(decodeURIComponent(list(",")), "?ids=a,b"); assert.equal(decodeURIComponent(list("[]")), "?ids[]=a&ids[]=b");
  const post = { protocol: "rest", method: "POST", path: "/things" } as const;
  assert.equal(decodeURIComponent(build(op({ call: post, media: "application/x-www-form-urlencoded", body: { type: "object", fields: { card: { type: "object" } } } }), at, { card: { month: 5 } }).body as string), "card[month]=5");
  const up = build(op({ call: post, media: "multipart/form-data", body: { type: "object", fields: { file: T, note: T } } }), at, { note: "hi", file: { name: 'a"\r\nX: y', data: "text" } });
  const sent = new TextDecoder().decode(up.body as Uint8Array); assert.match(sent, /filename="a___X: y"/); assert.match(sent, /name="note"\r\n\r\nhi/);
  const gql = build(op({ call: { protocol: "graphql", method: "POST", path: "/graphql", action: "issues" }, body: { type: "object", fields: { state: { type: "string", choices: ["OPEN"] }, who: T } }, result: { type: "object", fields: { nodes: { type: "array", items: { type: "object", fields: { id: T, title: T } } } } } }), at, { state: "OPEN", who: 'a"b' });
  const { query } = JSON.parse(gql.body as string); assert.match(query, /state: OPEN/); assert.match(query, /who: "a\\"b"/); assert.match(query, /nodes/);
});
test("SOAP goes out and comes back, with a fault in its own words", () => {
  const o = op({ call: { protocol: "soap", method: "POST", path: "/hr", element: "{urn:hr}Get_Worker_Request" }, body: { type: "object", fields: { Name: T, Tag: { type: "array", items: T } } }, result: { type: "object", fields: { Name: T, Tag: { type: "array", items: T } } } });
  const xml = soapRequest(o, { Name: "A & <b>", Tag: ["x", "y"] }); assert.match(xml, /A &amp; &lt;b&gt;/);
  const back = soapAnswer(o, '<e:Envelope xmlns:e="http://schemas.xmlsoap.org/soap/envelope/"><e:Body><r xmlns="urn:hr"><Name>A &amp; b</Name><Tag>x</Tag></r></e:Body></e:Envelope>');
  assert.deepEqual(back, { value: { Name: "A & b", Tag: ["x"] } });
  assert.match(JSON.stringify(soapAnswer(o, '<e:Envelope xmlns:e="http://schemas.xmlsoap.org/soap/envelope/"><e:Body><e:Fault><faultcode>e:Client</faultcode><faultstring>No such worker</faultstring></e:Fault></e:Body></e:Envelope>')), /No such worker/);
});
test("answers: a list, a no inside a 200, how long to wait, and the reason given", () => {
  const o = get("ledger.invoices.list"), json = { "content-type": "application/json" };
  assert.equal(answer(o, { status: 200, headers: json, body: '{"ok":false,"error":"channel_not_found"}' }).ok, false);
  const wait = answer(o, { status: 429, headers: { ...json, "Retry-After": "7" }, body: "{}" }); assert.equal(!wait.ok && wait.wait, 7);
  const no = answer(o, { status: 400, headers: json, body: '{"error":{"message":"Bad date"}}' }, "error.message"); assert.equal(!no.ok && no.says, "Bad date");
  assert.equal(answer(o, { status: 200, headers: json, body: "{oops" }).ok, false);
  assert.deepEqual(nextPage(o, { limit: 2 }, { value: { invoices: [1, 2], next: "c2" } }, 2), { given: { limit: 2, cursor: "c2" } });
  assert.equal(nextPage(o, { limit: 2 }, { value: { invoices: [1] } }, 1), undefined);
});
test("AWS signing gives the signature AWS publishes for its first example", () => {
  const s = signed({ method: "GET", url: "https://example.amazonaws.com/", headers: {} }, { kind: "signed", scheme: "AWS SigV4" } as never, { user: "AKIDEXAMPLE", secret: "wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY", region: "us-east-1", service: "service" }, Date.parse("2015-08-30T12:36:00Z"));
  assert.match(s.headers.Authorization!, /SignedHeaders=host;x-amz-date, Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31$/);
});
test("OAuth 1 signing agrees with the method as it is written down", () => {
  const url = "https://1.example/rest/x?b=2&a=1%201", s = signed({ method: "GET", url, headers: {} }, { kind: "signed", scheme: "OAuth 1.0a" } as never, { consumer_key: "ck", consumer_secret: "cs", token_id: "ti", token_secret: "ts", realm: "123_SB1" }, 1_700_000_000_000);
  const p = Object.fromEntries([...s.headers.Authorization!.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1]!, decodeURIComponent(m[2]!)]));
  assert.equal(p.realm, "123_SB1"); assert.equal(p.oauth_timestamp, "1700000000");
  const e = encodeURIComponent, all = Object.entries({ a: "1 1", b: "2", oauth_consumer_key: "ck", oauth_nonce: p.oauth_nonce!, oauth_signature_method: "HMAC-SHA256", oauth_timestamp: "1700000000", oauth_token: "ti", oauth_version: "1.0" }).map(([k, v]) => `${e(k)}=${e(v)}`).join("&");
  assert.equal(p.oauth_signature, createHmac("sha256", "cs&ts").update(`GET&${e("https://1.example/rest/x")}&${e(all)}`).digest("base64"));
});
test("a platform's facts are held to, and a lesson changes the description", () => {
  assert.match(breaks(facts.ledger, get("ledger.invoices.create"), { customerId: "c", lines: [] })[0]!.says, /reference/);
  assert.equal(breaks(facts.ledger, get("ledger.invoices.create"), { customerId: "c", lines: [], reference: "r" }).length, 0);
  const o = taught(get("ledger.invoices.get"), [{ call: "ledger.invoices.get", differs: "field missing", where: "result.dueDate", described: "string", found: "nothing" }, { call: "ledger.invoices.get", differs: "field added", where: "result.colour", described: "nothing", found: "string" }]);
  assert.equal(o.result!.fields!.dueDate, undefined); assert.equal(o.result!.fields!.colour!.type, "string");
});
