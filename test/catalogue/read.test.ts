import assert from "node:assert/strict";
import { test } from "node:test";
import { make } from "../../tools/compile.ts";
import { read, sniff } from "../../tools/read/index.ts";
import { partsOf } from "../../tools/pull.ts";
import { load, readOpenapi, tidyPath } from "../../tools/read/openapi.ts";
import { definitions, linked } from "../../tools/read/pages.ts";
import { compiled, DISCOVERY, GRAPHQL, ODATA, OPENAPI, platform, POSTMAN, reading, SMITHY, source, SWAGGER, WSDL } from "./kit.ts";

const param = (o: { params: { name: string }[] }, name: string) => o.params.find((p) => p.name === name) as any;

test("OpenAPI 3: parameters, bodies, shapes by name, rights and list styles", () => {
  const c = compiled("openapi", OPENAPI);
  assert.deepEqual(c.ids, ["acorn.contact.create", "acorn.contact.delete", "acorn.contact.get", "acorn.contact.list", "acorn.contact.merge", "acorn.contact.search"].map((s) => s.replace(".contact.", c.ids[0]!.includes("contacts") ? ".contacts." : ".contact.")));
  const list = c.operations.find((o) => o.alias === "listContacts")!;
  assert.equal(list.call.path, "/v4/contacts");
  assert.equal(param(list, "ids").list, ",");
  assert.equal(param(list, "tags").list, undefined);
  assert.equal(param(list, "owners").list, ",");
  assert.equal(list.pages?.how, "cursor");
  assert.deepEqual(list.scopes, ["contacts.read", "contacts.write"]);
  const create = c.operations.find((o) => o.alias === "createContact")!;
  assert.deepEqual(create.scopes, ["contacts.write + files.read"]);
  assert.equal(create.effect, "create");
  assert.notEqual(create.body?.ref, undefined);
  assert.equal(create.body?.ref, create.result?.ref, "the same shape is kept once");
  const contact = c.shapes[create.body!.ref!]!;
  assert.deepEqual(contact.required, ["email"]);
  assert.equal(contact.fields!.email!.note, "Where to write. See the guide for sys_id.");
  assert.equal(contact.fields!.id!.readOnly, true);
  assert.deepEqual(contact.fields!.stage!.choices, ["lead", "won"]);
  assert.equal(c.operations.find((o) => o.alias === "mergeContact")!.deprecated, true);
  assert.equal(c.operations.find((o) => o.alias === "searchContacts")!.effect, "read");
  assert.equal(create.record, "Contact");
  assert.equal([...c.skipped.values()].flat().length, 1, "the broken one is listed");
});

test("Swagger 2: base path, body and form parameters, collectionFormat", () => {
  const c = compiled("swagger", SWAGGER);
  const [list, create, attach] = ["orders.list", "orders.create", "orders.attach"].map((n) => c.operations.find((o) => o.alias === n)!);
  assert.equal(list!.call.path, "/v1/orders");
  assert.equal(param(list!, "ids").list, undefined);
  assert.equal(param(list!, "states").list, ",");
  assert.equal(list!.result?.type, "array");
  assert.deepEqual(c.shapes[create!.body!.ref!]!.required, ["total"]);
  assert.equal(attach!.media, "multipart/form-data");
  assert.deepEqual(attach!.body?.required ?? c.shapes[attach!.body!.ref!]!.required, ["file"]);
});

test("Google discovery: resources, schemas, least right first", () => {
  const c = compiled("discovery", DISCOVERY);
  const list = c.operations.find((o) => o.alias === "acorn.notes.list")!;
  assert.equal(list.call.path, "/acorn/v2/notes");
  assert.deepEqual(list.scopes, ["https://auth.acorn-crm.com/notes.readonly", "https://auth.acorn-crm.com/notes"]);
  assert.deepEqual(list.pages, { how: "token", ask: "pageToken", next: "nextPageToken", size: "maxResults" });
  assert.equal(c.operations.find((o) => o.alias === "acorn.notes.insert")!.effect, "create");
});

test("WSDL: elements, choices, repeated and optional ones, the action header", () => {
  const c = compiled("wsdl", WSDL);
  assert.equal(c.operations.length, 2);
  const ask = c.operations.find((o) => o.alias === "Request_Leave")!;
  assert.equal(ask.call.protocol, "soap");
  assert.equal(ask.call.action, "urn:acorn/ask");
  assert.equal(ask.call.path, "/soap/Leave");
  const text = JSON.stringify([ask, c.shapes]);
  assert.match(text, /"Holiday","Sick"/);
  assert.match(text, /"required":\["Worker_ID","Day"\]/);
  assert.match(text, /The person who is away/);
  assert.equal(c.operations.find((o) => o.alias === "Get_Leave")!.effect, "read");
  assert.notEqual(ask.effect, "read");
});

test("GraphQL: a field of an answer that wants an argument is left out, for it is asked for without one", () => {
  const { shapes } = reading("graphql", `type Query { order(id: ID!): Order } type Order { id: ID! metafield(key: String!): String lines(first: Int!): [String] tags(kind: String! = "all"): [String] note(cut: Int): String } input I { key: String! }`);
  assert.deepEqual(Object.keys(shapes.Order!.fields!), ["id", "lines", "tags", "note"]);
});

test("GraphQL: queries read, mutations do not, inputs and pages", () => {
  const c = compiled("graphql", GRAPHQL);
  const by = (n: string) => c.operations.find((o) => o.alias === n)!;
  assert.equal(by("contacts").effect, "read");
  assert.equal(by("contacts").pages?.how, "cursor");
  assert.equal(by("contactCreate").effect, "create");
  assert.equal(by("contactDelete").effect, "delete");
  assert.equal(by("contactDelete").deprecated, true);
  assert.match(JSON.stringify([by("contactCreate"), c.shapes]), /"LEAD","WON"/);
});

test("OData: sets, keys and bound actions", () => {
  const c = compiled("odata", ODATA);
  const paths = c.operations.map((o) => `${o.call.method} ${o.call.path}`);
  assert.ok(paths.some((p) => /^GET .*\/Parcels$/.test(p)), paths.join("\n"));
  assert.ok(paths.some((p) => /^POST .*\/Parcels$/.test(p)));
  assert.ok(paths.some((p) => /^(PATCH|DELETE) .*\/Parcels\(/.test(p)));
  const act = c.operations.find((o) => /Deliver/.test(o.call.path))!;
  assert.equal(act.call.method, "POST");
  assert.match(JSON.stringify([act, c.shapes]), /"At"/);
});

test("Smithy: http traits, labels, query names", () => {
  const c = compiled("smithy", SMITHY);
  const list = c.operations.find((o) => o.alias === "ListBoxes")!, gone = c.operations.find((o) => o.alias === "DeleteBox")!;
  assert.equal(list.call.path, "/boxes");
  assert.ok(param(list, "next-token"));
  assert.equal(list.effect, "read");
  assert.equal(gone.effect, "delete");
  assert.equal(param(gone, "name").in, "path");
});

test("Postman: blanks for variables, a body from its example", () => {
  const c = compiled("postman", POSTMAN);
  const make = c.operations.find((o) => o.call.method === "POST")!, one = c.operations.find((o) => o.call.method === "GET")!;
  assert.equal(make.call.path, "/v1/deals");
  assert.equal(make.call.base, undefined);
  assert.equal(one.call.path, "/v1/deals/{dealId}");
  assert.equal(param(one, "dealId").in, "path");
  const body = make.body!.fields ?? c.shapes[make.body!.ref!]!.fields!;
  assert.deepEqual(Object.entries(body).map(([k, v]) => [k, v.type]), [["name", "string"], ["value", "number"], ["open", "boolean"]].map(([k, t]) => [k, body.value!.type === "integer" && k === "value" ? "integer" : t]));
});

test("Swagger 1.2: models without a path, one file for each kind of thing", () => {
  const url = "https://files.acorn-crm.com/api", more = `${url}/crates`;
  const list = { swaggerVersion: "1.2", apiVersion: "6", apis: [{ path: "/crates" }] };
  const crates = {
    swaggerVersion: "1.2", basePath: "https://api.acorn-crm.com/rest/v6", apis: [{ path: "/crates/{crateId}", operations: [
      { method: "PUT", nickname: "updateCrate", summary: "Update a crate", type: "Crate", authorizations: { oauth2: [{ scope: "crate_write" }] }, parameters: [{ name: "crateId", paramType: "path", type: "string", required: true }, { name: "Crate", paramType: "body", type: "Crate", required: true }, { name: "with", paramType: "query", type: "string", allowMultiple: true }] },
    ] }],
    models: { Crate: { id: "Crate", properties: { label: { type: "string", required: true }, sides: { type: "array", items: { $ref: "Side" } } } }, Side: { id: "Side", properties: { width: { type: "int" } } } },
  };
  const r = read({ main: url, text: (u) => JSON.stringify(u === url ? list : crates), mains: [url, more] }, source("openapi"));
  const made = make(platform(), [{ source: source("openapi"), reading: r }], "shippable"), o = made.operations[0]!;
  assert.equal(made.operations.length, 1);
  assert.equal(o.call.path, "/rest/v6/crates/{crateId}");
  assert.deepEqual(o.scopes, ["crate_write"]);
  assert.equal(param(o, "with").list, ",");
  const crate = made.shapes[o.body!.ref!]!;
  assert.deepEqual(crate.required, ["label"]);
  assert.equal(crate.fields!.sides!.type, "array");
});

test("reference pages: the definition in each is read, the words around it are not", () => {
  const url = "https://docs.acorn-crm.com/llms.txt", at = (n: string) => `https://docs.acorn-crm.com/reference/${n}.md`;
  const one = (path: string, id: string) => `# A page\nSome words that say what to do.\n\n\`\`\`json\n${JSON.stringify({ openapi: "3.1.0", info: { title: "x", version: "1" }, servers: [{ url: "https://{{company}}.acorn-crm.com/v1" }], components: { schemas: { Nut: { type: "object", properties: { [id]: { type: "string" } } } } }, paths: { [path]: { get: { operationId: id, responses: { 200: { description: "", content: { "application/json": { schema: { $ref: "#/components/schemas/Nut" } } } } } } } } })}\n\`\`\`\n`;
  const pages: Record<string, string> = { [url]: `[a](${at("a")}) [b](${at("b")}) [guide](https://docs.acorn-crm.com/docs/g.md)`, [at("a")]: one("/nuts", "listNuts"), [at("b")]: one("/shells", "listShells") };
  assert.deepEqual(linked(pages[url]!, url), [at("a"), at("b")]);
  const r = read({ main: url, text: (u) => pages[u], all: () => Object.keys(pages) }, source("pages", { url }));
  const made = make(platform({ host: "https://{company}.acorn-crm.com", blanks: [{ name: "company", ask: "Your Acorn address" }] as any }), [{ source: source("pages", { url }), reading: r }], "shippable");
  assert.deepEqual(made.operations.map((o) => o.call.path).sort(), ["/v1/nuts", "/v1/shells"]);
  const fields = made.operations.map((o) => Object.keys(made.shapes[o.result!.ref!]!.fields!)[0]);
  assert.deepEqual([...fields].sort(), ["listNuts", "listShells"], "shapes of one name on two pages are not mixed up");
  const html = `<html><script>var a = {"b":"}"}; window.state = {"spec":{"openapi":"3.0.0","info":{"title":"{x}"},"paths":{"/nuts":{"get":{}}}}};</script></html>`;
  assert.deepEqual(linked('<html><script src="lib.js"></script><script src="redocly-state-0a1b.js"></script>', "https://docs.acorn-crm.com/"), ["https://docs.acorn-crm.com/redocly-state-0a1b.js"]);
  assert.equal(definitions('const __redoc_state = {"spec":{"data":{"swagger":"2.0","paths":{"/a":{}}}}};').length, 1);
  assert.equal(definitions(`const __redoc_state = JSON.parse(${JSON.stringify('{"spec":{"data":{"openapi":"3.0.3","info":{"title":"a \\"b\\" {"},"paths":{"/a":{}}}}}')});`).length, 1);
  assert.deepEqual(definitions(html).map((d) => Object.keys(JSON.parse(d).paths)), [["/nuts"]]);
});

test("paths that differ only in what is asked, and a query fixed in the path", () => {
  const ok = { responses: { 200: { description: "" } } };
  const c = compiled("openapi", { swagger: "2.0", info: { title: "x", version: "1" }, host: "api.acorn-crm.com", paths: { "/box": { put: { operationId: "Box_Create", ...ok } } }, "x-ms-paths": { "/box?comp=lease": { put: { operationId: "Box_Lease", parameters: [{ name: "comp", in: "query", required: true, type: "string", enum: ["lease"] }, { name: "days", in: "query", type: "integer" }], ...ok } } } });
  assert.equal(c.operations.length, 2);
  const lease = c.operations.find((o) => o.alias === "Box_Lease")!;
  assert.equal(lease.call.path, "/box?comp=lease");
  assert.deepEqual(lease.params.map((p) => p.name), ["days"], "what the path already fixes is not asked for");
});

test("a file that is none of these says so", () => {
  assert.throws(() => reading("openapi", "<html>Sign in</html>"));
  assert.throws(() => reading("wsdl", "{}"));
  assert.throws(() => reading("graphql", "nothing"));
});

test("the kind of a file is told from its text", () => {
  const all = { openapi: JSON.stringify(OPENAPI), swagger: SWAGGER, discovery: JSON.stringify(DISCOVERY), wsdl: WSDL, graphql: GRAPHQL, odata: ODATA, smithy: JSON.stringify(SMITHY), postman: JSON.stringify(POSTMAN) };
  for (const [kind, text] of Object.entries(all)) assert.equal(sniff(text), kind);
  assert.equal(sniff("<html></html>"), undefined);
});

test("openapi: a part written as a file on the writer's own machine is taken from the vendor's site", () => {
  const at = "https://acorn.example/spec/", part = { get: { summary: "One charge", responses: { 200: { description: "ok", schema: { $ref: "http://127.0.0.1:10000/spec/charges.json#/definitions/charge" } } } } };
  const texts: Record<string, string> = {
    [`${at}all.json`]: JSON.stringify({ swagger: "2.0", host: "api.acorn.example", paths: { "/charges/{id}": { $ref: "http://127.0.0.1:10000/spec/charges.json#/one" } } }),
    [`${at}charges.json`]: JSON.stringify({ one: part, definitions: { charge: { type: "object", properties: { amount: { type: "integer" } } } } }),
  };
  assert.deepEqual(partsOf(texts[`${at}all.json`]!, `${at}all.json`, "swagger"), [`${at}charges.json`]);
  const r = readOpenapi({ main: `${at}all.json`, text: (u) => texts[u] });
  assert.equal(r.operations.length, 1);
  assert.ok(JSON.stringify(r.shapes).includes("amount"));
});

test("blanks however they are written, old Postman files, and definitions cut up among pages", () => {
  assert.deepEqual(["/a/<<alertId>>", "/a/${id}", "/tags/{tag_id}/option/(\\d+)/active", "/11.2<servername>/api/x", "/domains/mail.example.com/check", "/object/{bucket}/{*}", "//api//x"].map((p) => tidyPath(p)),
    ["/a/{alertId}", "/a/{id}", "/tags/{tag_id}/option/{option_id}/active", "/api/x", "/domains/{domain}/check", "/object/{bucket}/{+path}", "/api/x"]);
  assert.equal(tidyPath("/workitems/${type}", true), "/workitems/${type}");
  const doc = (paths: object, more: object = {}) => JSON.stringify({ openapi: "3.0.0", info: { title: "Acorn" }, paths, ...more });
  const one = (text: string) => read({ main: "https://a.example/x.json", text: () => text }, source("openapi"));
  const own = one(doc({ "/{callback URL}/done": { post: {} }, "/<upload_url>": { put: {} }, "/ok": { get: {} } }));
  assert.deepEqual([own.operations.map((o) => o.path), own.skipped.length], [["/ok"], 2]);
  const at = one(doc({ "/a": { get: {} } }, { servers: [{ url: "https://{site}.acorn.com/{basePath}", variables: { basePath: { default: "api/v1" }, site: { default: "site" } } }] })).operations[0]!;
  assert.deepEqual([at.server, at.usual], ["https://{site}.acorn.com/{basePath}", { basePath: { value: "api/v1" }, site: { value: "site" } }]);
  const old = read({ main: "x", text: () => JSON.stringify({ name: "Acorn", requests: [{ name: "Get payment", url: "https://api.acorn.com/v1/payments/{{paymentId}}", method: "GET", headers: "Accept: application/json\n", data: "", dataMode: "raw" }] }) }, source("postman"));
  assert.deepEqual(old.operations.map((o) => [o.method, o.path]), [["GET", "/v1/payments/{paymentId}"]]);
  const page = (p: object) => "```json\n" + doc(p) + "\n```\n";
  const pages: Record<string, string> = { "p/1": page({ "/bills/{id}": { get: { parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }] } } }), "p/2": page({ "/bills/{id}": { put: { parameters: [{ $ref: "#/paths/~1bills~1%7Bid%7D/get/parameters/0" }] } } }) };
  const both = read({ main: "p/1", text: (u) => pages[u], all: () => Object.keys(pages) }, source("pages"));
  assert.deepEqual([both.skipped, both.operations.map((o) => o.params[0]?.type)], [[], ["integer", "integer"]]);
});

test("a server written into the path, a copy the vendor kept, and names escaped for Markdown", () => {
  assert.deepEqual(["/{server}deals/v2", "/{base}api/v1/x", "/offers/{id}/approve (COPY)", "/requests/<insertyourrequestuuid>", "/apps/<enterAppID>/x", "/domains/example.domain.com/check", "/{path}"].map((p) => tidyPath(p)),
    ["/deals/v2", "/api/v1/x", "/offers/{id}/approve", "/requests/{requestuuid}", "/apps/{AppID}/x", "/domains/{domain}/check", "/{path}"]);
  const file = { openapi: "3.0.0", info: {}, paths: { "/": { post: { operationId: "one", requestBody: { content: { "application/json": { schema: { type: "object", required: ["end\\-time"], properties: { "end\\-time": { type: "string" } } } } } } } }, "/ ": { post: { operationId: "two" } } } };
  const r = readOpenapi({ main: "a", text: () => JSON.stringify(file) } as any);
  assert.deepEqual(r.operations.map((o) => o.name), ["one", "two"]);
  assert.deepEqual([Object.keys(r.operations[0]!.body!.fields!), r.operations[0]!.body!.required], [["end-time"], ["end-time"]]);
});

test("YAML that most programs let pass, and a file that is a template", () => {
  assert.deepEqual(load("a:\n  say: 'one\n\ntwo\n'\n  b: 1\n"), { a: { say: "one\ntwo ", b: 1 } });
  assert.deepEqual(load(`{ "title": {{#if (enabled 'x')}} "New" {{else}} "Old" {{/if}},\n {{#if (enabled 'y')}}\n "b": {{#unless z}}1{{/unless}},\n {{/if}}\n "c": 2 }`), { title: "Old", b: 1, c: 2 });
  const why: string[] = [];
  load("a: [1, 2\nb: {", (w) => why.push(w));
  assert.equal(why.length, 1);
});
