import assert from "node:assert/strict";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { exchange } from "../src/lib/exchange.ts";
import { chaser, others } from "../dev/session.ts";

const effect: Record<string, "send" | "read"> = { "microsoft-graph.me.send-mail": "send", "xero.accounting.invoices.list": "read" }, k = { call: (id: string) => effect[id] ? { id, title: "T", record: "Message", effect: effect[id]! } : undefined, platform: () => undefined } as never;
test("what it asks a yes for comes from its own test", () => {
  const e = exchange(chaser, k); assert.equal(e.says, "Remind Pellwick Studios"); assert.equal(e.ask?.platform, "microsoft-graph"); assert.equal(e.ask!.about, "Send reminder"); assert.deepEqual(e.ask!.facts.map((x) => x.is), ["marta.quennell@pellwick.example", "Invoice INV-2041"]); assert.match(e.ask!.words!, /£4,180/); assert.equal(e.answer, "Sent to Marta Quennell at Pellwick Studios.");
  const bare = structuredClone(chaser); for (const t of bare.tests) delete t.script; assert.deepEqual(exchange(bare, k).ask!.facts, []); assert.equal(exchange(bare, { call: () => undefined, platform: () => undefined } as never).ask, undefined, "a call not looked up yet is never taken for one that asks");
  const full: Blueprint = structuredClone(chaser); full.tests[1]!.script = [{ use: "send_reminder", with: { to: "sam@pellwick.example", subject: "Invoice INV-0042", body: "It fell due on 1 December." } }, { say: "Sent to {{results.x}}." }, { say: "It is sent." }];
  const f = exchange(full, k); assert.deepEqual(f.ask!.facts.map((x) => x.is), ["sam@pellwick.example", "Invoice INV-0042"]); assert.equal(f.ask!.words, "It fell due on 1 December."); assert.equal(f.answer, "It is sent.");
});
test("with no tests it says what it can do, and nobody speaks first to one that begins by itself", () => {
  const e = exchange(others[1]!, k); assert.equal(e.says, "What can you do?"); assert.match(e.answer!, /^Read new support tickets.*\n• /s);
  const alone = exchange({ ...others[1]!, starts: [{ on: "schedule", cron: "0 8 * * 1", zone: "Europe/London", do: "x" } as never] }, k); assert.equal(alone.says, undefined); assert.ok(alone.answer);
});
