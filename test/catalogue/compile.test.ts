import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fold, make, ownReadings, place, realOrigin } from "../../tools/compile.ts";
import { faultsIn, mustFaults } from "../../tools/faults.ts";
import { kindWords } from "../../tools/record.ts";
import { fromExtensions, fromSecurity, either, fromWords, leastFirst } from "../../tools/scopes.ts";
import { enough, scopesFor } from "../../src/catalogue/scopes.ts";
import { pack } from "../../src/catalogue/store.ts";
import { compiled, OPENAPI, platform, reading, source, SWAGGER, WSDL } from "./kit.ts";

test("the same input gives the same bytes", () => {
  const once = () => { const c = compiled("openapi", OPENAPI); return pack({ shapes: c.shapes, operations: c.operations }).toString("base64"); };
  assert.equal(once(), once());
});

test("made-up addresses become blanks, real ones stay", () => {
  const p = platform({ host: "https://{site}.acorn-crm.com", blanks: [{ name: "site", label: "Your site", example: "oak" }] });
  assert.equal(realOrigin("https://your-domain.acorn-crm.com", p), "https://{site}.acorn-crm.com");
  assert.equal(realOrigin("https://<tenantHostname>", p), undefined);
  assert.equal(realOrigin("https://api.example.com", p), undefined);
  assert.equal(realOrigin("http://localhost:8080", p), undefined);
  assert.equal(realOrigin("https://files.acorn-crm.com", p), "https://files.acorn-crm.com");
  assert.equal(realOrigin("https://api.domain.com.au", p), "https://api.domain.com.au");
});

test("a server's own path is part of the call; another host is its base", () => {
  const p = platform(), d = (server: string, path: string) => ({ name: "", protocol: "rest", method: "GET", path, server, summary: "", note: "", params: [] }) as any;
  assert.deepEqual(place(d("https://api.acorn-crm.com/v4/", "/a"), source("openapi"), p), { path: "/v4/a" });
  assert.deepEqual(place(d("/v4", "/a"), source("openapi"), p), { path: "/v4/a" });
  assert.deepEqual(place(d("https://files.acorn-crm.com", "/a"), source("openapi"), p), { path: "/a", base: "https://files.acorn-crm.com" });
  assert.deepEqual(place(d("https://api.staging.acorn-crm.com/v4", "/a"), source("openapi"), p), { path: "/v4/a" }, "the place to try things is the platform's own");
  assert.deepEqual(place(d("https://sandbox.pay.acorn-crm.com", "/a"), source("openapi"), p), { path: "/a", base: "https://sandbox.pay.acorn-crm.com" }, "no address is made up");
  assert.deepEqual(place(d("https://acorn.com/api", "/a"), source("openapi"), platform({ host: "https://acorn.com/api" })), { path: "/a" });
});

test("what the vendor always puts in a server's blanks is filled in; what is the customer's to say stays open", () => {
  const at = (server: string, usual: object, more = {}) => place({ name: "", protocol: "rest", method: "GET", path: "/a", server, usual, summary: "", note: "", params: [] } as any, source("openapi"), platform(more));
  const own = { host: "https://{host}:9000/api", blanks: [{ name: "host", label: "Your server", example: "crm.oak.example" }] };
  assert.deepEqual(at("{protocol}://{host}:{port}/api", { protocol: { value: "https" }, host: { value: "localhost" }, port: { value: "80" } }, own), { path: "/a" });
  assert.deepEqual(at("https://api.acorn-crm.com/{basePath}", { basePath: { value: "api/v1" } }), { path: "/api/v1/a" });
  assert.deepEqual(at("https://{site}.acorn.com/{version}", { site: { value: "site" }, version: { value: "v3" } }), { path: "/v3/a", base: "https://{site}.acorn.com" });
  assert.deepEqual(at("https://api-{region}.acorn.com", { region: { value: "eu", choices: ["eu", "us"] } }), { path: "/a", base: "https://api-{region}.acorn.com" }, "a place in the world is not chosen for anyone");
});

test("servers written as words: brackets, an address of the customer's, a version said twice", () => {
  const p = platform({ host: "https://api.acorn-crm.com" });
  const at = (server: string, path = "/a") => place({ name: "", protocol: "rest", method: "GET", path, server, summary: "", note: "", params: [] } as any, source("openapi"), p);
  assert.deepEqual(at("https://api.acorn-crm.com/<tenant-id>/"), { path: "/{tenant-id}/a" });
  assert.deepEqual(at("<local-terminal-IP-address>"), { path: "/a", base: "https://{local-terminal-IP-address}" });
  assert.deepEqual(at("https://api.acorn-crm.com/deals/v3", "/v3/a"), { path: "/deals/v3/a" });
  const call = (path: string, server = "https://api.acorn-crm.com") => ({ name: "", protocol: "rest", method: "GET", path, server, summary: "", note: "", params: [{ name: "id|name", in: "path", required: true, type: "string" }] }) as any;
  const made = make(p, [{ source: source("openapi"), reading: { operations: [call("/b/{id|name}"), call("/list", "https://acorn-crm.com/{callback URL}"), call("/c/i>/c/d")], shapes: {}, skipped: [] } }], "shippable");
  assert.deepEqual(made.operations.map((o) => [o.call.path, o.params[0]?.name]), [["/b/{id_name}", "id_name"]]);
  assert.equal([...made.skipped.values()].flat().length, 2);
});

test("shapes that say the same are kept once, those nothing uses are left out", () => {
  const shapes: any[] = [{ type: "object", fields: { a: { type: "object", ref: 2 } } }, { type: "object", fields: { a: { type: "object", ref: 3 } } }, { type: "string" }, { type: "string" }, { type: "integer" }];
  const operations: any[] = [{ body: { type: "object", ref: 1 }, result: { type: "object", ref: 0 } }];
  const out = fold(shapes, operations);
  assert.equal(out.length, 2);
  assert.equal(operations[0].body.ref, operations[0].result.ref);
  const ring: any[] = [{ type: "object", fields: { me: { type: "object", ref: 0 } } }], one: any[] = [{ body: { type: "object", ref: 0 } }];
  assert.deepEqual(fold(ring, one), ring);
});

test("facts only: none of the vendor's sentences are in what is shipped", () => {
  const doc = structuredClone(OPENAPI) as any;
  doc.paths["/contacts"].get.description = "A sentence of the vendor's own.";
  const closed = compiled("openapi", doc, { redistribute: false }), open = compiled("openapi", doc);
  assert.ok(!JSON.stringify([closed.operations, closed.shapes]).includes("sentence of the vendor"));
  assert.ok(!JSON.stringify([closed.operations, closed.shapes]).includes("Where to write"));
  assert.ok(JSON.stringify(open.operations).includes("sentence of the vendor"));
  assert.deepEqual(closed.ids, open.ids, "ids do not depend on it");
});

test("one call in two files of the same API is kept once", () => {
  const list = [source("openapi", { id: "acorn-a", api: "crm" }), source("openapi", { id: "acorn-b", api: "crm" })].map((s) => ({ source: s, reading: reading("openapi", OPENAPI) }));
  const made = make(platform(), list, "shippable");
  assert.equal(made.per.get("acorn-a"), 6);
  assert.equal(made.per.get("acorn-b"), 0);
  assert.match(made.skipped.get("acorn-b")!.at(-1)!.why, /the same call is in acorn-a/);
  const apart = make(platform(), list.map((l, i) => ({ ...l, source: { ...l.source, api: `v${i}` } })), "shippable");
  assert.equal(apart.operations.length, 12, "two APIs may have the same path");
  assert.equal(new Set(apart.operations.map((o) => o.id)).size, 12);
});

test("records: the vendor's shapes name them, and one kind has one name", () => {
  const c = compiled("openapi", OPENAPI);
  assert.deepEqual([...new Set(c.operations.map((o) => o.record))], ["Contact"]);
  assert.deepEqual(c.stated, { scopes: 2, kinds: 6, words: 0, records: 1 });
  assert.deepEqual(kindWords("3 pull-request-simple"), ["pull", "request"]);
  assert.deepEqual(kindWords("microsoft.graph.driveItem"), ["drive", "item"]);
  assert.deepEqual(kindWords("ListOrdersResponse"), ["order"]);
});

test("rights: alternatives, several at once, extensions, prose", () => {
  assert.deepEqual(fromSecurity([{ oauth: ["b", "a"] }, { oauth: ["c"] }, { key: [] }], new Set(["oauth"])), ["a + b", "c"]);
  assert.deepEqual(fromExtensions({ "x-required-scopes": ["orders.read"] }), ["orders.read"]);
  assert.deepEqual(fromExtensions({ "x-permissions": ["orders:read", "orders:manage"] }), ["orders:read", "orders:manage"], "two strengths of one right: either will do");
  assert.deepEqual(fromExtensions({ "x-permissions": ["orders:read", "people:read"] }), ["orders:read + people:read"]);
  assert.deepEqual(fromExtensions({ "x-permissions": [["a:read", "b:read"], ["c:admin"]] }), ["a:read + b:read", "c:admin"]);
  assert.deepEqual(fromExtensions({ "x-permission": { operator: "OR", permissions: ["a:read", "b:read"] } }), ["a:read", "b:read"]);
  assert.deepEqual(fromExtensions({ "x-required-permissions": { Orders: "View" } }), ["Orders: View"]);
  assert.deepEqual(fromExtensions({ "x-ms-permission": "x:y" }), []);
  assert.deepEqual(fromWords("Nothing about rights here."), []);
  assert.equal(leastFirst(["orders.write", "orders.read"], "read", "order")[0], "orders.read");
  assert.equal(leastFirst(["orders.read", "orders.write"], "create", "order")[0], "orders.write");
  assert.ok(enough(["a + b", "c"], new Set(["c"])) && !enough(["a + b"], new Set(["a"])));
  assert.deepEqual(scopesFor([{ scopes: ["a", "b"] }, { scopes: ["b"] }, {}]), ["b"]);
});

test("the four faults are found if they come back", () => {
  const c = compiled("openapi", OPENAPI), good = { format: 1 as const, platform: "acorn", shapes: c.shapes, operations: c.operations };
  assert.deepEqual(faultsIn(good, platform()), []);
  const broken = structuredClone(good);
  broken.operations[0]!.params.push({ name: "sys\\_id", in: "query", required: false, type: "string" });
  broken.operations[1]!.call.base = "https://your-domain.acorn-crm.com";
  assert.ok(faultsIn(broken, platform()).length >= 2, faultsIn(broken, platform()).join("\n"));
  const spaced = structuredClone(good);
  spaced.operations[0]!.call.path += "\n";
  spaced.shapes.find((s) => s.required)!.required!.push("@odata.type");
  const said = faultsIn(spaced, platform()).join("\n");
  assert.match(said, /a path with a space/);
  assert.match(said, /a note about the record/);
  assert.deepEqual(mustFaults({ "acorn.x.list": { params: ["q"] } }, () => undefined).length, 1);
  assert.equal(mustFaults({ "a.b.list": { params: ["q"], lists: { ids: "," } } }, () => ({ id: "a.b.list", params: [{ name: "ids", in: "query", required: false, type: "string[]" }] }) as any).length, 2);
});

test("files people put in own/<platform>/ are read by what is in them", () => {
  const dir = mkdtempSync(join(tmpdir(), "patchbay-"));
  try {
    mkdirSync(join(dir, "more"));
    writeFileSync(join(dir, "leave.wsdl"), WSDL);
    writeFileSync(join(dir, "more/orders.yaml"), SWAGGER);
    writeFileSync(join(dir, "notes.txt"), "not read");
    const list = ownReadings(platform(), dir);
    assert.deepEqual(list.map((l) => [l.source.api, l.source.kind, l.reading.operations.length]), [["leave", "wsdl", 2], ["more-orders", "swagger", 3]]);
    assert.ok(list.every((l) => !l.source.redistribute));
  } finally { rmSync(dir, { recursive: true }); }
});

test("a right beside its own read-only twin: either for a read, the wider one for a write", () => {
  assert.deepEqual(leastFirst(["acorn.orders + acorn.orders.read"], "read", "order"), ["acorn.orders.read", "acorn.orders"]);
  assert.deepEqual(leastFirst(["acorn.orders + acorn.orders.read"], "create", "order"), ["acorn.orders"]);
  assert.deepEqual(either("orders.read + orders.write", "create"), ["orders.read + orders.write"]);
  assert.deepEqual(either("orders.read + people.read", "read"), ["orders.read + people.read"]);
  assert.deepEqual(either("orders + orders.read + people.read", "read"), ["orders.read + people.read", "orders + people.read"]);
});
