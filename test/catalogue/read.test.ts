import assert from "node:assert/strict";
import { test } from "node:test";
import { sniff } from "../../tools/read/index.ts";
import { compiled, DISCOVERY, GRAPHQL, ODATA, OPENAPI, POSTMAN, reading, SMITHY, SWAGGER, WSDL } from "./kit.ts";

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
