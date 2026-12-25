// The catalogue as it stands in this folder, not a made-up one.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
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
