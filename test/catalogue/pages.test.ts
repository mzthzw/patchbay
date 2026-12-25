// The readers of pages written for people, on made-up pages in the same form.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readBullhorn } from "../../tools/read/bullhorn.ts";
import { readCanvas } from "../../tools/read/canvas.ts";
import { readDataverse } from "../../tools/read/dynamics-365-sales.ts";
import { readErpnext } from "../../tools/read/erpnext.ts";
import type { Files, Reading } from "../../tools/read/kit.ts";
import { readQuickbooks } from "../../tools/read/quickbooks-online.ts";
import { readReference } from "../../tools/read/reference.ts";
import { readTelegram } from "../../tools/read/telegram.ts";
import { readWordpress } from "../../tools/read/wordpress.ts";
import { source } from "./kit.ts";

const files = (pages: Record<string, string>): Files => ({ main: Object.keys(pages)[0]!, text: (u) => pages[u], all: () => Object.keys(pages) });
const page = (html: string) => files({ "https://docs.acorn-crm.com/api": html });
const call = (r: Reading, method: string, path: string) => { const o = r.operations.find((o) => o.method === method && o.path === path); assert.ok(o, `${method} ${path} is not among ${r.operations.map((o) => `${o.method} ${o.path}`).join(", ")}`); return o; };
const keys = (s?: { fields?: object }) => Object.keys(s?.fields ?? {});
const table = (head: string[], ...rows: string[][]) => `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;

test("reference: a heading, an address and a table make a call", () => {
  const r = readReference(page(`<h2>Create a nut</h2><pre>POST /nuts</pre><p>Puts a nut in the store for the winter.</p>${table(["Attribute", "Type", "Description"], ["name", "string (required)", "What it is called"], ["weight", "number", "In grams"], ["shell[colour]", "string", "Brown or green"], ["made_at", "datetime", "Read-only"])}
    <h2>Get a nut</h2><pre>GET /nuts/:id</pre>`), source("reference"));
  const make = call(r, "POST", "/nuts");
  assert.deepEqual(keys(make.body), ["name", "weight", "shell", "made_at"]);
  assert.deepEqual(make.body!.required, ["name"]);
  assert.deepEqual(keys(make.body!.fields!.shell), ["colour"]);
  assert.equal(make.body!.fields!.weight!.type, "number");
  assert.equal(make.body!.fields!.made_at!.readOnly, true);
  assert.deepEqual(call(r, "GET", "/nuts/{id}").params.map((p) => [p.name, p.in]), [["id", "path"]]);
});

test("reference: a table of values is not a table of what goes in", () => {
  const r = readReference(page(`<h2>Create a nut</h2><pre>POST /nuts</pre>${table(["Attribute", "Type", "Description"], ["stage", "number", "Where it is"])}<p>Stages</p>${table(["Stage", "Value"], ["Picked", "1"], ["Stored", "2"])}<p>More</p>${table(["From", "To"], ["Picked", "Stored"])}<p>And</p>${table(["Parameter", "Type", "Description"], ["note", "string", "Said of it"])}`), source("reference"));
  assert.deepEqual(keys(call(r, "POST", "/nuts").body), ["stage", "note"]);
});

test("reference: a body from an example is marked as only seen", () => {
  const r = readReference(page(`<h2>Create a nut</h2><pre>POST /nuts</pre><pre>curl -X POST -d '{"name": "Hazel", "tags": ["a"]}' https://api.acorn-crm.com/nuts</pre>`), source("reference"));
  const body = call(r, "POST", "/nuts").body!;
  assert.deepEqual([keys(body), body.seen, body.fields!.tags!.type], [["name", "tags"], true, "array"]);
});

test("reference: the same call said again under its heading is one call, and a shared start of the address is left off", () => {
  const r = readReference(page(`<h2>List nuts</h2><pre>GET /v1/nuts</pre><p>Those of one tree:</p><p>GET /v1/nuts?tree=12</p>`), source("reference", { base: "/v1" }));
  assert.equal(r.operations.length, 1);
  assert.deepEqual(call(r, "GET", "/nuts").params.map((p) => p.name), ["tree"]);
});

test("reference: Markdown is read as HTML is, and a page without calls says so", () => {
  const r = readReference(page("## Create a nut\n\n```\nPOST /nuts\n```\n\n| Name | Type | Description |\n|---|---|---|\n| kind | string | Which |\n\n| Kind | Means |\n|---|---|\n| hazel | round |\n"), source("reference"));
  assert.deepEqual(keys(call(r, "POST", "/nuts").body), ["kind"]);
  assert.throws(() => readReference(page("<h1>Nothing</h1><p>here</p>"), source("reference")), /no calls/);
});

test("Telegram: records, calls, lists, and a file or its name", () => {
  const h = (name: string, rest: string) => `<h4><a class="anchor" name="${name.toLowerCase()}" href="#x"><i></i></a>${name}</h4>${rest}`, link = (n: string) => `<a href="#${n.toLowerCase()}">${n}</a>`;
  const r = readTelegram(page(`<h3>Types</h3>${h("Nut", `<p>This object is a nut.</p>${table(["Field", "Type", "Description"], ["nut_id", "Integer", "Its number"], ["owner", link("Squirrel"), "<em>Optional</em>. Who has it"], ["parts", `Array of ${link("Squirrel")}`, "All"]) }`)}${h("Squirrel", `<p>One.</p>${table(["Field", "Type", "Description"], ["name", "String", "Called"])}`)}
    ${h("Update", `<p>One.</p>${table(["Field", "Type", "Description"], ["update_id", "Integer", "n"], ["nut_dropped", link("Nut"), "<em>Optional</em>. Fell"])}`)}<h3>Methods</h3>
    ${h("sendNut", `<p>Use this method to send a nut. On success, the sent ${link("Nut")} is returned.</p>${table(["Parameter", "Type", "Required", "Description"], ["chat_id", "Integer or String", "Yes", "Where to"], ["photo", "InputFile or String", "Optional", "Of it"])}`)}
    ${h("getNuts", `<p>Use this method to get nuts. Returns an Array of ${link("Nut")} objects.</p>${table(["Parameter", "Type", "Required", "Description"], ["limit", "Integer", "Optional", "How many"])}`)}${h("banNutEater", "<p>Use this method to ban one. Returns <em>True</em> on success.</p>")}`));
  assert.deepEqual(r.shapes.Nut!.required, ["nut_id", "parts"]);
  assert.deepEqual(r.shapes.Nut!.fields!.parts, { type: "array", items: { type: "object", ref: "Squirrel" }, note: "All" });
  const send = call(r, "POST", "/sendNut");
  assert.deepEqual([send.noun, send.verb, send.media, send.body!.required], [["nuts"], "send", "multipart/form-data", ["chat_id"]]);
  assert.equal(send.body!.fields!.chat_id!.or, true, "a number or a name");
  assert.deepEqual(send.result!.fields!.result, { type: "object", ref: "Nut" });
  const list = call(r, "GET", "/getNuts");
  assert.deepEqual([list.verb, list.effect, list.params.map((p) => p.in), list.result!.fields!.result!.type], ["list", "read", ["query"], "array"]);
  assert.equal(call(r, "POST", "/banNutEater").effect, "access");
  assert.deepEqual(r.events, ["nut_dropped"]);
});

test("Canvas: objects from samples, names written as a form is sent, the right for each call", () => {
  const url = "https://docs.acorn-crm.com/resources/nuts.md";
  const r = readCanvas(files({ [url]: `# Nuts\n\n#### A Nut object looks like:\n\n\`\`\`js\n{\n  // its number\n  "id": 4,\n  "name": "Hazel"\n}\n\`\`\`\n\n## [List nuts](#a)\n\n#### \`GET /api/v1/nuts\`\n\n**Scope:** \`url:GET|/api/v1/nuts\`\n\nReturns a list of [Nut](#nut) objects.\n\n## [Create a nut](#b)\n\n#### \`POST /api/v1/trees/:tree_id/nuts\`\n\n**Scope:** \`url:POST|/api/v1/trees/:tree_id/nuts\`\n\nPuts a new nut on the tree that is named.\n\n#### Request Parameters:\n\n| Parameter | Type | Description |\n| --- | --- | --- |\n| \`nut[name]\` | Required \`string\` | Its name |\n| \`nut[kinds][]\` | \`string\` | Allowed values: \`hazel\`, \`wal\` |\n| \`tree_id\` | \`integer\` | Which tree |\n` }));
  assert.deepEqual(keys(r.shapes.Nut), ["id", "name"]);
  const list = call(r, "GET", "/api/v1/nuts"), make = call(r, "POST", "/api/v1/trees/{tree_id}/nuts");
  assert.deepEqual([list.scopes, list.pages?.how, list.result!.type], [["url:GET|/api/v1/nuts"], "link", "array"]);
  assert.deepEqual(make.params.map((p) => p.name), ["tree_id"]);
  assert.deepEqual(make.body!.fields!.nut!.required, ["name"]);
  assert.deepEqual([make.body!.fields!.nut!.fields!.kinds!.type, make.body!.fields!.nut!.fields!.kinds!.items!.choices], ["array", ["hazel", "wal"]]);
});

test("ERPNext: a kind of record that is submitted gets that call, a line of one gets none", () => {
  const at = (n: string) => `https://docs.acorn-crm.com/${n}.json`, doc = (name: string, more: object, fields: object[]) => JSON.stringify({ doctype: "DocType", name, fields, ...more });
  const r = readErpnext(files({
    [at("a")]: doc("Nut Order", { is_submittable: 1 }, [{ fieldname: "squirrel", fieldtype: "Link", options: "Squirrel", label: "Squirrel", reqd: 1 }, { fieldname: "items", fieldtype: "Table", options: "Nut Order Item" }, { fieldname: "s", fieldtype: "Section Break" }, { fieldname: "total", fieldtype: "Currency", read_only: 1 }]),
    [at("b")]: doc("Nut Order Item", { istable: 1 }, [{ fieldname: "nut", fieldtype: "Data" }]),
  }));
  assert.deepEqual(r.operations.map((o) => o.verb), ["list", "get", "create", "update", "delete", "submit", "cancel"]);
  assert.deepEqual(keys(r.shapes["Nut Order"]), ["squirrel", "items", "total"]);
  assert.deepEqual(r.shapes["Nut Order"]!.required, ["squirrel"]);
  assert.equal(r.shapes["Nut Order"]!.fields!.items!.items!.ref, "Nut Order Item");
  assert.equal(r.operations[2]!.path, "/api/resource/Nut%20Order");
});

test("Bullhorn: PUT makes a record, POST changes one, and an entity's table gives its fields", () => {
  const main = "https://docs.acorn-crm.com/api", beside = "https://docs.acorn-crm.com/entityref";
  const r = readBullhorn(files({
    [main]: `<h2>GET /ping</h2><code class="prettyprint">{corpToken}/ping</code><p>The following entity types support the search operation:</p><ul><li>Nut</li></ul>`,
    [beside]: `<h1 id="nut">Nut</h1><p>A nut.</p>${table(["Field", "Type", "Description", "Required", "Read-only"], ["id", "Integer", "Its number", "X", "X"], ["name", "String (100)", "Called", "X", ""], ["tree", "To-one association", "Where from", "", ""], ["leaves", "To-many association", "Beside it", "", ""])}`,
  }), source("reference", { also: [beside], base: "https://rest.acorn-crm.com/rest-services/{corpToken}" }));
  const make = call(r, "PUT", "/entity/Nut"), change = call(r, "POST", "/entity/Nut/{entityId}");
  assert.deepEqual([make.effect, change.effect], ["create", "change"]);
  assert.deepEqual(make.body!.required, ["name"]);
  assert.deepEqual(make.body!.fields!.tree!.required, ["id"]);
  assert.equal(make.body!.fields!.leaves!.readOnly, true, "a set is joined on by a call of its own");
  assert.equal(call(r, "GET", "/search/Nut").params[0]!.name, "query");
});

test("QuickBooks Online: fields from the schemas, what may be done from the list of tools", () => {
  const xsd = "https://docs.acorn-crm.com/Finance.xsd", tools = "https://docs.acorn-crm.com/index.ts", doc = (t: string) => `<xs:annotation><xs:documentation>${t}</xs:documentation></xs:annotation>`;
  const r = readQuickbooks(files({
    [xsd]: `<xs:schema xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:complexType name="ReferenceType"><xs:simpleContent><xs:extension base="xs:string"/></xs:simpleContent></xs:complexType><xs:complexType name="Invoice"><xs:sequence><xs:element name="Id" type="xs:string"/><xs:element name="CustomerRef" type="ReferenceType">${doc("Product: ALL Description: Who pays Required: ALL")}</xs:element><xs:element name="DeskOnly" type="xs:string">${doc("Product: QBW Description: Not here")}</xs:element><xs:element name="Total" type="xs:decimal"/></xs:sequence></xs:complexType></xs:schema>`,
    [tools]: `import "./tools/create-invoice.tool.js";\nimport "./tools/get-invoice.tool.js";\nimport "./tools/update-invoice.tool.js";`,
  }));
  assert.deepEqual(r.operations.map((o) => `${o.method} ${o.path} ${o.verb}`), ["GET /invoice/{id} get", "GET /query search", "POST /invoice create", "POST /invoice?operation=update update", "POST /invoice?include=void void"]);
  assert.ok(!keys(r.shapes.Invoice).includes("DeskOnly"));
  assert.equal(r.operations.at(-1)!.effect, "money");
  assert.deepEqual(r.operations.find((o) => o.verb === "update")!.body!.required, ["Id", "SyncToken"]);
});

test("Dataverse: a column that points at a record is set by its address", () => {
  const pairs = (...rows: string[][]) => table(["Property", "Value"], ...rows);
  const html = `<h2 id="messages">Messages</h2>${table(["Message", "Web API"], ["Create", "POST /nuts"], ["Retrieve", "GET /nuts"])}<h2 id="properties">Properties</h2>${pairs(["EntitySetName", "nuts"], ["PrimaryIdAttribute", "nutid"])}
    <h2 id="writable-columnsattributes">Writable columns/attributes</h2><h3 id="name">Name</h3>${pairs(["Description", "Called"], ["LogicalName", "name"], ["RequiredLevel", "SystemRequired"], ["Type", "String"])}<h3 id="treeid">TreeId</h3>${pairs(["Description", "Its tree"], ["LogicalName", "treeid"], ["RequiredLevel", "None"], ["Type", "Lookup"])}<h3 id="nutid">NutId</h3>${pairs(["LogicalName", "nutid"], ["RequiredLevel", "SystemRequired"], ["Type", "Uniqueidentifier"])}
    <h2 id="many-to-one-relationships">Many</h2><h3 id="a">tree_nuts</h3>${pairs(["ReferencedEntity", "tree"], ["ReferencingAttribute", "treeid"], ["ReferencingEntityNavigationPropertyName", "treeid"])}`;
  const r = readDataverse(files({ "https://docs.acorn-crm.com/reference/nut": html }));
  assert.deepEqual(r.operations.map((o) => `${o.method} ${o.path}`), ["GET /nuts", "GET /nuts({nutid})", "POST /nuts"], "only what the page says may be done");
  const body = r.operations.at(-1)!.body!;
  assert.deepEqual(body.required, ["name"]);
  assert.ok(body.fields!["treeid@odata.bind"]);
  assert.equal(body.fields!._treeid_value!.readOnly, true);
});

test("reference: two calls written one after the other share what is said below them", () => {
  const r = readReference(page(`<h2>Update nut links</h2><p>Add links to a nut</p><pre>POST /nuts/:nut/addLinks</pre><p>Remove links from a nut</p><pre>POST /nuts/:nut/removeLinks</pre>${table(["Field", "Type", "Description"], ["links", "Array of strings", "Links to add or remove"])}<h2>Get a nut</h2><pre>GET /nuts/:nut</pre>`), source("reference"));
  assert.deepEqual(r.operations.map((o) => [o.summary, keys(o.body)]), [["Add links to a nut", ["links"]], ["Remove links from a nut", ["links"]], ["Get a nut", []]]);
});

test("WordPress: the schema of a page is what its calls give back, and its types those of what goes in", () => {
  const attr = (n: string, type: string, says = "") => `<tr><td><code>${n}</code></td><td><p>${says}</p><p class="type">JSON data type: ${type}</p></td></tr>`, arg = (n: string, says: string) => `<tr><td><code>${n}</code><br /></td><td><p>${says}</p></td></tr>`;
  const one = `---\n---\n\n# Nuts\n\n<section class="route"><div><h2>Schema</h2><table class="attributes">${attr("id", "integer", "Its number.")}${attr("title", "object", "Called.")}${attr("size", "integer", "In mm.")}</table></div></section>
    <section><h2>List Nuts</h2><h3>Definition</h3><code>GET /wp/v2/nuts</code><h3>Arguments</h3><table>${arg("page", "Which page.")}</table></section>
    <section><h2>Create a Nut</h2><h3>Arguments</h3><table>${arg("title", "Called.")}${arg("size", "In mm.")}${arg("state", "A state. One of: raw, roasted")}</table><h3>Definition</h3><code>POST /wp/v2/nuts</code></section>
    <section><h2>Retrieve a Nut</h2><h3>Definition</h3><code>GET /wp/v2/nuts/&lt;id&gt;?)[\\/\\w%-]+)</code></section>`;
  const two = one.replace("# Nuts", "# Shells").replaceAll("/nuts", "/shells");
  const r = readWordpress(files({ "https://docs.acorn-crm.com/nuts.md": one, "https://docs.acorn-crm.com/shells.md": two }), source("reference", { base: "/wp-json" }));
  assert.equal(r.operations.length, 6, "each page is read once");
  assert.equal(call(r, "GET", "/wp/v2/nuts").result!.items!.ref, "nut");
  assert.equal(call(r, "GET", "/wp/v2/nuts/{id}").result!.ref, "nut");
  const body = call(r, "POST", "/wp/v2/nuts").body!.fields!;
  assert.deepEqual([body.size!.type, body.title!.or, body.state!.choices], ["integer", true, ["raw", "roasted"]]);
});
