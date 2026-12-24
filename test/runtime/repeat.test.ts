// A write is sent a second time only where the service will know it for the same, and a key goes only where a call has room for it.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Facts } from "../../src/catalogue/facts.ts";
import type { Effect, Operation, Platform } from "../../src/catalogue/types.ts";
import { PracticePlatform, TOKEN } from "../../src/practice/platform.ts";
import { send, Stopped } from "../../src/runtime/doing.ts";
import { keyed, repeatOf, type RepeatRule } from "../../src/runtime/repeat.ts";
import { keyOf } from "../../src/runtime/steps.ts";
import { blanksOf, build, type Transport, type Wire } from "../../src/runtime/wire.ts";
import type { World } from "../../src/runtime/world.ts";
import { ask } from "../help/sweep.ts";

const root = join(import.meta.dirname, "../.."), shelf = existsSync(join(root, "catalogue/index.json")) ? shelfAt(root) : undefined;
const KEY = keyOf("one piece of work"), UUID = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const world = (platform: Platform, op: Operation, facts: Facts | undefined, line: Transport, where: Record<string, string> = {}): World => ({
  on: "practice", clock: { now: Date.now, wait: async () => {} }, line: () => line, blueprint: { platforms: [{ id: platform.id }] },
  calls: { get: () => op, platform: () => platform, facts: () => facts, calls: () => [op] },
  logins: { get: async () => ({ auth: platform.auth[0], credential: { token: TOKEN, user: TOKEN, secret: TOKEN }, base: { where, always: (facts?.always ?? []).filter((a) => a.in !== "path").map((a) => ({ in: a.in, name: a.name, value: "1" })) }, as: "ana" }), secrets: () => [] },
}) as unknown as World;
const go = (platform: Platform, op: Operation, facts: Facts | undefined, line: Transport, given: Record<string, unknown>, where?: Record<string, string>) => send({ w: world(platform, op, facts, line, where), person: { id: "ana", name: "Ana Reyes" }, settings: {} }, op, { id: platform.id, as: "service", auth: "key" }, given, { key: KEY });

test("a create, a change and a delete on every platform with a rule for repeats fit the vendor's description", { skip: !shelf && "the catalogue is not compiled" }, async () => {
  const bad: string[] = []; let tried = 0, keys = 0; const none: string[] = [];
  for (const p of shelf!.platforms()) {
    const facts = shelf!.facts(p.id); if (!facts?.repeat) continue;
    const all = shelf!.calls(p.id).filter((c) => c.effect !== "read").map((c) => shelf!.get(c.id)!);
    // Of each kind: some that take a key, and some that do not.
    const picked = (["create", "change", "delete", "send", "money"] as Effect[]).flatMap((e) => { const of = all.filter((o) => o.effect === e), k = of.filter((o) => repeatOf(o, facts)); return [...k.slice(0, 4), ...of.filter((o) => !k.includes(o)).slice(0, 4)]; });
    if (!picked.length) { none.push(p.id); continue; }
    const where = Object.fromEntries([...p.blanks.map((b) => [b.name, b.example.replace(/^https?:\/\//, "")]), ...picked.flatMap((o) => blanksOf(o, p)).filter((n) => !p.blanks.some((b) => b.name === n)).map((n) => [n, "northwind"])]);
    const plain = { ...facts, holds: [] } as Facts;
    for (const op of picked) {
      const fresh = () => new PracticePlatform({ platform: p, operations: picked, facts: plain, now: Date.now }), one = fresh(), given = ask(op, one), { repeat: _, ...without } = plain;
      const wires: Wire[] = [], line = (to: PracticePlatform): Transport => ({ send: (w, o) => { wires.push(w); return to.send(w, o); } }), said = async (f: Facts, o: Operation) => { try { await go(p, o, f, line(fresh()), given, where); return ""; } catch (e) { return (e as Error).message; } };
      const before = await said(without as Facts, op), r = repeatOf(op, plain); if (before && !r) continue; tried++;
      const after = await said(plain, op); if (after && after !== before) bad.push(`${op.id}: ${after.slice(0, 200)}`);
      const sent = JSON.stringify(wires.at(-1)), key = r?.key(KEY); if (r) { keys++; if (!wires.length || !sent.includes(key!)) { if (!(r.in === "given" && r.at.reduce<any>((v, k) => v?.[k], given) !== undefined)) bad.push(`${op.id}: its key was not sent`); } } else if (sent.includes(KEY) || sent.includes(KEY.replace(/-/g, ""))) bad.push(`${op.id}: a key was sent and it takes none`);
    }
  }
  assert.deepEqual(bad, []); assert.ok(tried > 100, `${tried} calls`); assert.ok(keys > 30, `${keys} with a key`);
});

const LEDGER = { id: "ledgerly", name: "Ledgerly", host: "https://api.ledgerly.example", auth: [{ kind: "key", in: "header", name: "X-Api-Key" }], blanks: [] } as unknown as Platform;
const op = (more: Partial<Operation> = {}): Operation => ({ id: "ledgerly.bills.create", source: "", title: "Create a bill", record: "Bill", effect: "create", call: { protocol: "rest", method: "POST", path: "/bills" }, params: [], body: { type: "object", fields: { total: { type: "number" } } }, ...more });
const facts = (repeat?: RepeatRule) => ({ platform: "ledgerly", read: "2026-12-01", before: [], ways: [], holds: [], ...(repeat ? { repeat: { says: "", from: "", ...repeat } } : {}) }) as unknown as Facts;
/** Takes what it is sent and does not answer. */
const silent = (after = Infinity) => { const wires: Wire[] = []; return { wires, line: { send: async (w: Wire) => { wires.push(w); if (wires.length <= after) throw new TypeError("fetch failed"); return { status: 201, headers: {}, body: "{\"id\":\"B-1\"}" }; } } as Transport }; };

test("a write with no key is never sent twice after no answer", async () => {
  for (const [o, f] of [[op(), facts()], [op(), facts({ field: "requestId" })], [op(), facts({ header: "Idempotency-Key" })], [op({ effect: "change" }), facts({ header: "Idempotency-Key", on: { effects: ["create"] } })], [op({ body: { type: "object", fields: { performUpsert: { type: "object" } } } }), facts({ field: "performUpsert", names: true })]] as const) {
    const s = silent(); await assert.rejects(go(LEDGER, o, f, s.line, {}), (e: Stopped) => e.kind === "not known"); assert.equal(s.wires.length, 1, JSON.stringify(f.repeat)); assert.equal(JSON.stringify(s.wires).includes(KEY), false);
  }
  const read = silent(1); await go(LEDGER, op({ effect: "read", call: { protocol: "rest", method: "GET", path: "/bills" } }), facts(), read.line, {}); assert.equal(read.wires.length, 2);
});
test("a write with a key is sent again with the same one, in the header, the field or one level down", async () => {
  const nested = op({ body: { type: "object", fields: { input: { type: "object", fields: { id: { type: "string" }, total: { type: "number" } } } } } });
  for (const [o, f, given, at] of [
    [op(), facts({ header: "Idempotency-Key", on: { methods: ["POST"] } }), {}, (w: Wire) => w.headers["Idempotency-Key"]],
    [op({ params: [{ name: "X-Idempotency-Key", in: "header", type: "string" }] as never }), facts(), {}, (w: Wire) => w.headers["X-Idempotency-Key"]],
    [nested, facts({ field: "input.id", on: { effects: ["create"] } }), { input: { total: 4 } }, (w: Wire) => { const b = JSON.parse(String(w.body)); assert.equal(b.input.total, 4); return b.input.id; }],
  ] as const) { const s = silent(1); await go(LEDGER, o, f, s.line, given); assert.equal(s.wires.length, 2); assert.match(String(at(s.wires[0]!)), UUID); assert.equal(at(s.wires[0]!), at(s.wires[1]!)); }
});
test("a field called id is the caller's to give only where the facts say so", () => {
  const change = op({ effect: "change", body: { type: "object", fields: { id: { type: "string" } } } }), create = { ...change, effect: "create" as const };
  assert.equal(repeatOf(change, facts({ field: "id" })), undefined); assert.equal(repeatOf(create, facts({ field: "id" })), undefined); assert.equal(repeatOf(create, facts({ field: "id", on: { calls: ["ledgerly.bills.*"] } }))?.in, "given");
  assert.deepEqual(keyed(create, { id: "mine" }, repeatOf(create, facts({ field: "id", on: { effects: ["create"] } })), KEY), { id: "mine" });
});
test("a key has the shape the vendor takes, and a directive goes where GraphQL has it", () => {
  const shaped = (key: RepeatRule["key"]) => repeatOf(op(), facts({ header: "K", on: {}, key }))!.key(KEY);
  assert.match(shaped({ like: "hex" }), /^[\da-f]{32}$/); assert.match(shaped({ starts: "client-" }), /^client-[\da-f]{8}-/); assert.equal(shaped({ most: 30 }).length, 30);
  const g = op({ call: { protocol: "graphql", method: "POST", path: "/graphql", action: "refundCreate" }, body: { type: "object", fields: { input: { type: "object" } } } }), r = repeatOf(g, facts({ directive: "idempotent", on: { effects: ["create"] } }));
  assert.equal(r?.in, "directive"); assert.match(JSON.parse(String(build(g, LEDGER, { input: { id: "1" } }, {}, `@idempotent(key: "k")`).body)).query, /refundCreate\(input: \{id: "1"\}\) @idempotent\(key: "k"\)/);
});
test("refused as a repeat after a second sending is told as most likely done", async () => {
  let n = 0; const line: Transport = { send: async () => { if (n++) return { status: 409, headers: {}, body: "{\"message\":\"already used\"}" }; throw new TypeError("fetch failed"); } };
  await assert.rejects(go(LEDGER, op(), facts({ header: "K", on: { methods: ["POST"] } }), line, {}), (e: Stopped) => e.kind === "not known" && /most likely done the first time/.test(e.message));
});
