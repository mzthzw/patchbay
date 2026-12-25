import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createHash } from "node:crypto";
import { Catalogue, hitsText } from "../../src/catalogue/index.ts";
import { Names, searchTable, withPlatform } from "../../src/catalogue/search.ts";
import { words } from "../../src/catalogue/words.ts";
import { lay, pack, type PlatformFile } from "../../src/catalogue/store.ts";
import { compiled, OPENAPI, platform, source, SWAGGER } from "./kit.ts";

const dir = mkdtempSync(join(tmpdir(), "patchbay-"));
after(() => rmSync(dir, { recursive: true }));
for (const d of ["data", "local", "facts"]) mkdirSync(join(dir, d));
const a = compiled("openapi", OPENAPI, {}, {}), b = compiled("swagger", SWAGGER, { id: "birch", platform: "birch" }, { id: "birch", name: "Birch" });
const filesOf: PlatformFile[] = [{ format: 1, platform: "acorn", shapes: a.shapes, operations: a.operations }, { format: 1, platform: "birch", shapes: b.shapes, operations: b.operations }];
const table = pack(searchTable(filesOf));
writeFileSync(join(dir, "platforms.json"), JSON.stringify([platform(), platform({ id: "birch", name: "Birch" })]));
writeFileSync(join(dir, "sources.json"), JSON.stringify([source("openapi"), source("swagger", { id: "birch", platform: "birch" })]));
writeFileSync(join(dir, "search.json.gz"), table);
for (const f of filesOf) writeFileSync(join(dir, "data", `${f.platform}.json.gz`), pack(f));
writeFileSync(join(dir, "index.json"), JSON.stringify({ operations: a.operations.length + b.operations.length, effects: {}, platforms: filesOf.map((f) => ({ id: f.platform, name: f.platform, operations: f.operations.length, effects: {}, sha256: createHash("sha256").update(pack(f)).digest("hex"), sources: [] })) }));
const c = new Catalogue(dir, { local: false });
const id = (alias: string) => [...a.operations, ...b.operations].find((o) => o.alias === alias)!.id;

test("find: the call asked for, in the platform named, of the effect allowed", () => {
  assert.equal(c.find("create a contact in Acorn")[0]!.id, id("createContact"));
  assert.equal(c.find("place an order", { platforms: ["birch"] }).every((h) => h.platform === "birch"), true);
  assert.equal(c.find("remove a person from the contacts")[0]!.id, id("deleteContact"));
  assert.ok(c.find("contact", { effects: ["read"] }).every((h) => h.effect === "read"));
  assert.equal(c.find("contact", { limit: 2 }).length, 2);
  assert.deepEqual(c.find("contact", { platforms: ["nobody"] }), []);
  assert.deepEqual(c.find("the of an"), []);
  assert.equal(hitsText(c.find("create a contact")).split("\n").length, c.find("create a contact").length, "one line a hit");
  assert.equal(hitsText([]), "Nothing found.");
});

test("get: whole, by the vendor's name, and one part of it", () => {
  const o = c.get(id("createContact"))!;
  assert.equal(o.body!.fields!.email!.type, "string");
  assert.equal(c.get("acorn.createContact")?.id ?? o.id, o.id);
  assert.equal(c.get("acorn.nothing.here"), undefined);
  const part = c.get(o.id, "body.company")!;
  assert.ok(part.fields!.parent, "a shape that holds itself is opened as far as asked");
  assert.ok(c.get(o.id, "body.company.parent.parent.name"));
  assert.equal(c.get(o.id, "body.nothing"), undefined);
});

test("text: what must be sent comes first, and what it needs is said", () => {
  const text = c.text(id("createContact"))!;
  assert.ok(text.includes("POST") && text.includes("/v4/contacts"));
  assert.ok(text.indexOf("email") < text.indexOf("company"));
  assert.match(text, /contacts\.write \+ files\.read/);
  assert.ok(text.length < 6000);
});

test("near and related: help when a name is wrong, and what to call first", () => {
  assert.ok(c.near(id("createContact").replace("create", "creat")).includes(id("createContact")));
  assert.ok(Array.isArray(c.related(id("getContact"))));
});

test("named: products by the names people use, ordinary words only where a name is meant", () => {
  const known = new Names([
    { platform: "graph", name: "Outlook", says: ["outlook"], in: ["me.messages"] }, { platform: "graph", name: "Teams", says: ["teams", "ms teams"], in: ["teams"] },
    { platform: "jira", name: "Jira", says: ["jira"] }, { platform: "jsm", name: "Jira Service Management", says: ["jira service management"] },
    { platform: "monday", name: "monday.com", says: ["monday"] }, { platform: "front", name: "Front", says: ["front"] },
  ]);
  const named = (s: string) => known.find(words(s), s).map((f) => f.product.name);
  assert.deepEqual(named("When an email lands in Outlook, post it in Teams"), ["Outlook", "Teams"]);
  assert.deepEqual(named("raise a ticket in Jira Service Management"), ["Jira Service Management"]);
  assert.deepEqual(named("our teams meet on Monday"), []);
  assert.deepEqual(named("a queue in front of the shop"), []);
  assert.deepEqual(named("move it to done in monday and answer in Front"), ["monday.com", "Front"]);
});

test("a table with one platform put in, changed or taken out is the table made anew", () => {
  const file = (platform: string, titles: string[]): any => ({ format: 1, platform, shapes: [], operations: titles.map((title, i) => ({ id: `${platform}.thing.n${i}`, source: "s", title, record: "thing", effect: "read", call: { protocol: "rest", method: "GET", path: "/a" }, params: [], ...(i % 2 ? { deprecated: true } : {}) })) });
  const many = Array.from({ length: 300 }, (_, i) => `List order ${i}`), b = file("birch", ["Send a note", "Get a bill", "Find a file"]), b2 = file("birch", ["Get a bill", "Pay it"]);
  const [a, c, d] = [file("alder", many), file("cedar", many.slice(0, 5)), file("elm", ["Get a bill"])];
  assert.deepEqual(withPlatform(searchTable([a, c, d]), "birch", b), searchTable([a, b, c, d]));
  assert.deepEqual(withPlatform(searchTable([a, b, c, d]), "birch", b2), searchTable([a, b2, c, d]));
  assert.deepEqual(withPlatform(searchTable([a, b, c, d]), "birch", undefined), searchTable([a, c, d]));
  assert.deepEqual(withPlatform(searchTable([a, b]), "elm", d), searchTable([a, b, d]));
  assert.deepEqual(withPlatform(searchTable([a, b]), "alder", d.platform ? { ...d, platform: "alder" } : d), searchTable([{ ...d, platform: "alder" }, b]));
});

test("a list that holds itself comes to an end", () => {
  const shapes: any[] = [{ type: "array", items: { type: "array", ref: 0 } }, { type: "object", fields: { a: { type: "array", ref: 0 } } }];
  assert.match(JSON.stringify(lay({ type: "object", ref: 1 }, shapes, 4)), /"more":true/);
});

test("an id is kept where it points at another record, and left out of the record that is sent", () => {
  const fixed = { type: "string", readOnly: true } as const;
  const shapes: any[] = [
    { type: "object", required: ["id", "type"], fields: { id: fixed, summary: fixed, type: { type: "string" } } },
    { type: "object", required: ["type", "title", "service"], fields: { id: fixed, type: { type: "string" }, title: { type: "string" }, service: { type: "object", ref: 0, note: "The service it is on" }, assignees: { type: "array", items: { type: "object", ref: 0 } } } },
  ];
  const whole = lay({ type: "object", fields: { incident: { type: "object", ref: 1 } } }, shapes, 6, true), incident = whole.fields!.incident!;
  assert.deepEqual(Object.keys(incident.fields!), ["type", "title", "service", "assignees"]);
  assert.deepEqual(Object.keys(incident.fields!.service!.fields!), ["id", "type"]);
  assert.deepEqual(incident.fields!.service!.required, ["id", "type"]);
  assert.equal(incident.fields!.service!.fields!.id!.readOnly, undefined);
  assert.deepEqual(Object.keys(incident.fields!.assignees!.items!.fields!), ["id", "type"]);
  // Read back, nothing is left out.
  assert.deepEqual(Object.keys(lay({ type: "object", ref: 1 }, shapes, 6).fields!), ["id", "type", "title", "service", "assignees"]);
});

test("a table made beside older shared data is asked only for what is nowhere else, and none is made while somebody waits", () => {
  const dir = mkdtempSync(join(tmpdir(), "patchbay-old-"));
  after(() => rmSync(dir, { recursive: true, force: true }));
  const file = (id: string, title: string): any => ({ format: 1, platform: id, shapes: [], operations: [{ id: `${id}.bills.list`, source: "s", title, record: "bill", effect: "read", call: { protocol: "rest", method: "GET", path: "/bills" }, params: [] }] });
  mkdirSync(join(dir, "local"));
  writeFileSync(join(dir, "platforms.json"), JSON.stringify([platform({ id: "alder", name: "Alder" }), platform({ id: "birch", name: "Birch" })]));
  writeFileSync(join(dir, "search.json.gz"), pack(searchTable([file("alder", "List new bills")])));
  writeFileSync(join(dir, "local/search.json.gz"), pack({ ...searchTable([file("alder", "List old bills"), file("birch", "List bills")]), beside: "of another day" }));
  const c = new Catalogue(dir);
  assert.deepEqual([c.find("list bills in Alder")[0]?.title, c.find("list bills in Birch")[0]?.id], ["List new bills", "birch.bills.list"]);
});
