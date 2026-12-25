// The catalogue as it stands in this folder, not a made-up one.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { check } from "../../src/blueprint/check.ts";
import { shelfOf } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { Catalogue } from "../../src/catalogue/index.ts";
import { unpack, type PlatformFile } from "../../src/catalogue/store.ts";
import type { Platform, Source } from "../../src/catalogue/types.ts";
import { CATALOGUE } from "../../tools/raw.ts";

const json = <T>(name: string) => JSON.parse(readFileSync(join(CATALOGUE, name), "utf8")) as T;

test("every platform that has a source has calls", () => {
  const from = new Set(json<Source[]>("sources.json").map((s) => s.platform)), index = new Map(json<{ platforms: { id: string; operations: number }[] }>("index.json").platforms.map((p) => [p.id, p.operations]));
  const empty = json<Platform[]>("platforms.json").filter((p) => from.has(p.id)).filter((p) => {
    const at = join(CATALOGUE, "data", `${p.id}.json.gz`);
    if (!index.get(p.id) || !existsSync(at)) return true;
    const { operations } = unpack<PlatformFile>(readFileSync(at));
    return !operations.length || operations.length !== index.get(p.id);
  }).map((p) => p.id);
  assert.deepEqual(empty, [], "these have a source and no calls, or not as many as catalogue/index.json says");
});

test("a GraphQL call goes to the address its vendor names, never to the bare root of a host", () => {
  const graph = json<Source[]>("sources.json").filter((s) => s.kind === "graphql"), hosts = new Map(json<Platform[]>("platforms.json").map((p) => [p.id, p.host])), wrong: string[] = [];
  for (const s of graph) if (!s.base || !s.basePage) wrong.push(`${s.id}: sources.json does not say where it is, or which page says so`);
  for (const id of new Set(graph.map((s) => s.platform))) for (const o of unpack<PlatformFile>(readFileSync(join(CATALOGUE, "data", `${id}.json.gz`))).operations) {
    if (o.call.protocol !== "graphql") continue;
    const at = new URL(`${o.call.base ?? hosts.get(id)}${o.call.path}`.replace(/\{[^}]*\}/g, "x"));
    if (at.pathname === "/") wrong.push(`${o.id} goes to ${at.href}`);
  }
  assert.deepEqual(wrong.slice(0, 10), []);
});

test("the platforms asked for most are there with their everyday calls, and an id is kept where a call points with one", () => {
  const calls = (id: string) => unpack<PlatformFile>(readFileSync(join(CATALOGUE, "data", `${id}.json.gz`))).operations.map((o) => o.id);
  for (const id of ["slack.chat.post-message", "slack.conversations.history", "zendesk.support.tickets.create", "xero.accounting.invoices.create"]) assert.ok(calls(id.split(".")[0]!).includes(id), id);
  const service = new Catalogue(CATALOGUE).get("pagerduty.incidents.create", "body.incident.service");
  assert.deepEqual(Object.keys(service?.fields ?? {}).sort(), ["id", "type"]);
});

test("a field of an answer that wants an argument of its own is not asked for, and a platform whose key is in its address asks for nothing else", () => {
  const c = new Catalogue(CATALOGUE), order = JSON.stringify(c.get("shopify.admin.order.get")?.result);
  assert.ok(order.length > 1000 && !order.includes('"metafield"'));
  const telegram = json<Platform[]>("platforms.json").find((p) => p.id === "telegram")!;
  assert.deepEqual([telegram.auth[0], telegram.blanks], [{ ...telegram.auth[0], kind: "key", in: "path", name: "token" }, telegram.blanks]);
  assert.ok(telegram.host.includes("{token}") && !telegram.blanks?.some((b) => b.name === "token"));
});

test("a call read from pages is there once: few ids are told apart only by a number", () => {
  for (const id of ["wordpress", "canvas", "rippling", "freshdesk", "freshservice", "harvest", "lever", "woocommerce", "dentally", "bullhorn", "erpnext", "quickbooks-online", "telegram"]) {
    const { operations } = unpack<PlatformFile>(readFileSync(join(CATALOGUE, "data", `${id}.json.gz`)));
    const said = new Set(operations.map((o) => `${o.call.protocol === "rest" ? o.call.method : ""} ${o.call.path.replace(/\{[^}]*\}/g, "{}")} ${o.title}`));
    assert.ok(said.size >= operations.length * 0.98, `${id}: ${operations.length} calls, ${said.size} different`);
  }
});

test("every way to sign in that a facts file names is one the catalogue has, and check takes it", () => {
  const shelf = shelfOf(new Catalogue(undefined, { local: false }), { facts: join(CATALOGUE, "facts") }), wrong: string[] = [], unknown: string[] = [];
  /** What check has against signing in to it this way. The agent lacks other things, which are not asked about here. */
  const refused = (id: string, auth: string) => check({ patchbay: 1, name: "one-way", title: "One way", job: "Looks at one thing.", platforms: [{ id, as: auth === "oauth-code" ? "person" : "service", auth }], tools: [], starts: [], rules: { ask: {} }, tests: [], fronts: [], model: { id: "none", through: "anthropic" }, host: { id: "docker" } } as unknown as Blueprint, shelf)
    .filter((p) => p.level === "stop" && p.at === `platforms.${id}.auth`).map((p) => p.says);
  assert.equal(refused("paypal", "oauth-code").length, 1, "check says so where there is no such way");
  let tried = 0;
  for (const file of readdirSync(join(CATALOGUE, "facts")).filter((f) => f.endsWith(".json"))) {
    const id = file.slice(0, -5), ways = shelf.facts(id)?.ways ?? [], platform = shelf.platform(id);
    if (!ways.length) continue;
    if (!platform) { unknown.push(id); continue; }
    for (const w of ways) {
      tried++;
      if (!platform.auth.some((a) => a.kind === w.auth)) wrong.push(`${id}: "${w.name}" is ${w.auth}, which its entry in platforms.json lacks`);
      for (const says of refused(id, w.auth)) wrong.push(`${id}, ${w.name}: ${says}`);
    }
  }
  assert.ok(tried > 100, `only ${tried} ways were looked at`);
  assert.deepEqual(wrong, []);
  // No description of Sage Accounting may be used, and BigQuery is reached as one part of google-cloud.
  assert.deepEqual(unknown, ["google-bigquery", "sage-accounting"]);
});

test("Zendesk tells of its events by the names that arrive, each said in words", () => {
  const events = new Catalogue(undefined, { local: false }).events("zendesk"), said = (id: string) => events.find((e) => e.id === `zen:event-type:${id}`)?.says;
  assert.ok(events.length >= 140, `${events.length} events`);
  assert.equal(said("ticket.created"), "A ticket is created");
  assert.equal(said("ticket.type_changed"), "The type of a ticket changed");
  assert.equal(said("user.created"), "A user is created");
  assert.deepEqual(events.filter((e) => /zen|event-type|undefined/i.test(e.says)), []);
});
