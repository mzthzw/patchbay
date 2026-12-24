// The readers written for one vendor, on made-up files in the same form.
import assert from "node:assert/strict";
import { test } from "node:test";
import { rightsOf } from "../../tools/read/slack.ts";
import { rightsList } from "../../tools/read/microsoft-graph.ts";
import { compiled, OPENAPI } from "./kit.ts";

test("Slack: rights from the head of a call's page, any one enough", () => {
  const page = `---\nname: chat.nod\nscopes:\n  bot: ["chat:write"]\n  user: ["chat:write:user", "chat:write:bot"]\nother: ["x"]\n---\n# chat.nod\n"not:this"`;
  assert.deepEqual(rightsOf(page), ["chat:write", "chat:write:bot", "chat:write:user"]);
  assert.deepEqual(rightsOf("# no head"), []);
  assert.deepEqual(rightsOf(`---\nscopes:\n  bot: []\n---\n`), []);
});

test("Slack: calls and shapes from the client, pages joined to calls", () => {
  const list = "https://docs.acorn-crm.com/methods.md", page = "https://docs.acorn-crm.com/methods/chat.nod.md";
  const main = `import type { ChatNodArguments } from './request';\nimport type { ChatNodResponse } from './response';\nclass M { chat = {\n /** Nods at a message. */\n nod: bindApiCall<ChatNodArguments, ChatNodResponse>(this, 'chat.nod'),\n }; }\nexport interface ChatNodArguments { token?: string; channel: string; many?: boolean }\nexport interface ChatNodResponse { ok: boolean; ts?: string }`;
  const c = compiled("typescript", main, { id: "slack", also: [list] }, {}, { [list]: `- [chat.nod](${page})`, [page]: `---\nscopes:\n  bot: ["chat:write"]\n---\n` });
  const nod = c.operations[0]!;
  assert.equal(nod.call.path, "/chat.nod");
  assert.deepEqual(nod.scopes, ["chat:write"]);
  const body = nod.body!.fields ?? c.shapes[nod.body!.ref!]!.fields!;
  assert.deepEqual(Object.keys(body), ["channel", "many"], "the token is not part of the body");
});

const PERMISSIONS = JSON.stringify({ permissions: {
  "Contacts.ReadWrite": { schemes: { DelegatedWork: { privilegeLevel: 3 } }, pathSets: [{ schemeKeys: ["DelegatedWork"], methods: ["GET"], paths: { "/contacts": "" } }, { schemeKeys: ["DelegatedWork"], methods: ["POST"], paths: { "/contacts": "least=DelegatedWork" } }] },
  "Contacts.Read": { schemes: { DelegatedWork: { privilegeLevel: 2 } }, pathSets: [{ schemeKeys: ["DelegatedWork"], methods: ["GET"], paths: { "/contacts": "least=DelegatedWork", "/contacts/{id}": "least=DelegatedWork;AlsoRequires=Files.Read" } }] },
  "All.Read.All": { schemes: { Application: { privilegeLevel: 4 } }, pathSets: [{ schemeKeys: ["Application"], methods: ["GET"], paths: { "/contacts": "" } }] },
} });
test("Microsoft Graph: rights by path, the least first, two together where both are needed", () => {
  const by = rightsList(PERMISSIONS);
  assert.deepEqual(by.get("GET /contacts"), ["Contacts.Read", "Contacts.ReadWrite", "All.Read.All"]);
  assert.deepEqual(by.get("GET /contacts/{id}"), ["Contacts.Read + Files.Read"]);
  const list = "https://files.acorn-crm.com/permissions.json", doc = { ...OPENAPI, servers: [{ url: "https://api.acorn-crm.com/v1.0" }] };
  const c = compiled("openapi", doc, { id: "microsoft-graph", also: [list] }, {}, { [list]: PERMISSIONS });
  assert.deepEqual(c.operations.find((o) => o.alias === "listContacts")!.scopes, ["Contacts.Read", "Contacts.ReadWrite", "All.Read.All"]);
  assert.deepEqual(c.operations.find((o) => o.alias === "getContact")!.scopes, ["Contacts.Read + Files.Read"]);
});

test("Meta: a file for each kind of object, fields asked for by name", () => {
  const c = compiled("list", { apis: [{ method: "GET", endpoint: "ads", return: "AdSet", params: [{ name: "status", type: "list<string>", required: false }] }, { method: "POST", endpoint: "", return: "Object", params: [{ name: "budget", type: "unsigned int", required: true }] }, { method: "MOVE", endpoint: "x" }], fields: [{ name: "id", type: "string" }] }, { id: "meta-graph", base: "https://graph.acorn-crm.com/v9" }, { host: "https://graph.acorn-crm.com/v9" });
  assert.deepEqual(c.operations.map((o) => `${o.call.method} ${o.call.path}`).sort(), ["GET /{api_id}/ads", "POST /{api_id}"]);
  const ads = c.operations.find((o) => o.call.method === "GET")!, change = c.operations.find((o) => o.call.method === "POST")!;
  assert.deepEqual(ads.params.map((p) => p.name), ["api_id", "fields", "status", "limit", "after"]);
  assert.deepEqual(change.body!.required, ["budget"]);
  assert.equal(change.effect, "change");
  assert.match([...c.skipped.values()].flat()[0]!.why, /method/);
});

test("ServiceNow: tables of the page, and a call for each everyday table", () => {
  const page = (rows: string, kind: string) => `<table class="${kind}"><tr><td>${rows.split("|")[0]}</td><td>${rows.split("|")[1]}</td></tr></table>`;
  const list = "https://files.acorn-crm.com/api", at = "https://files.acorn-crm.com/table.md";
  const text = `# Table\n\n## Table - GET /now/table/{tableName}\n\nRetrieves records.\n\n### URL format\n\nDefault URL: \`/api/now/table/{tableName}\`\n\n${page("tableName|Name of the table.\n\nData type: String", "rest-api-path-parameters")}\n${page("sys\\_param\\_query|Filter to use.\n\nData type: String", "rest-api-query-parameters")}\n\n## Table - POST /now/table/{tableName}\n\nInserts one record.\n\n### URL format\n\nDefault URL: \`/api/now/table/{tableName}\`\n`;
  const c = compiled("list", `- [Table](table.md)`, { id: "servicenow-rest", url: list }, { id: "acorn" }, { [at]: text });
  const incident = c.operations.find((o) => o.record.toLowerCase() === "incident" && o.effect === "read")!;
  assert.equal(incident.call.path, "/api/now/table/incident");
  assert.deepEqual(incident.params.map((p) => p.name), ["sys_param_query"]);
  const general = c.operations.find((o) => o.call.method === "POST" && o.call.path.includes("{tableName}"))!;
  assert.ok(general.body && general.result);
  assert.ok(!JSON.stringify(c.operations).includes("\\\\"));
});

test("Salesforce: a query and the four calls for each object, what it sets itself never asked for", () => {
  const text = `type Fields$Lead = { Id: string; LastName: string; Company: string | null; IsDeleted: boolean; CreatedDate: DateString; LastModifiedById: string; OwnerId: string; };\ntype Fields$LeadHistory = { Id: string; };\ntype ParentReferences$Lead = { Owner: SObjectDefinition$User };`;
  const c = compiled("typescript", text, { id: "salesforce-objects" });
  assert.deepEqual(c.operations.map((o) => o.call.method).sort(), ["DELETE", "GET", "GET", "PATCH", "POST"]);
  const create = c.operations.find((o) => o.call.method === "POST")!;
  assert.deepEqual(create.body!.required, ["LastName"]);
  assert.equal(c.shapes[create.body!.ref!]!.fields!.CreatedDate!.readOnly, true);
});

test("NetSuite: a page for each record", () => {
  const list = "https://files.acorn-crm.com/api", at = "https://files.acorn-crm.com/invoice.html";
  const html = `<h1>Invoice</h1><p>The REST API Browser includes this record. The record ID for the invoice record is invoice.</p><p>Exposed Elements</p><ul><li>entity (required)</li><li>total (read-only)</li></ul><p>Request Body</p><code>{ "tranDate": 1 }</code>`;
  const c = compiled("list", `<ul><li><p><a href="invoice.html">Invoice</a></p></li></ul>`, { id: "netsuite-rest", url: list }, {}, { [at]: html });
  const paths = c.operations.map((o) => `${o.call.method} ${o.call.path}`);
  for (const p of ["GET /services/rest/record/v1/invoice", "POST /services/rest/record/v1/invoice", "PATCH /services/rest/record/v1/invoice/{id}", "POST /services/rest/query/v1/suiteql"]) assert.ok(paths.includes(p), paths.join("\n"));
  assert.equal(c.operations.find((o) => o.call.path.endsWith("/suiteql"))!.effect, "read");
});
