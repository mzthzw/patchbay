// The real catalogue: a sample of every platform's calls, each sent a request made only from its description.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { check } from "../../src/blueprint/check.ts";
import { Practice, TOKEN } from "../../src/practice/index.ts";
import { answer, build } from "../../src/runtime/wire.ts";
import { sweep } from "../help/sweep.ts";

const root = join(import.meta.dirname, "../.."), shelf = existsSync(join(root, "catalogue/index.json")) ? shelfAt(root) : undefined;
const compiled = (id: string) => !!shelf && !!shelf.calls(id)?.length;
// All of them take four minutes: PATCHBAY_ALL=1, or a few by name with PATCHBAY_ONLY=xero,slack. Otherwise one platform in twelve, and those people use most.
const ONLY = (process.env.PATCHBAY_ONLY ?? "").split(",").filter(Boolean), ALL = process.env.PATCHBAY_ALL === "1", SAMPLE = ALL || ONLY.length ? 40 : 15;
const ALWAYS = new Set(["github", "hubspot", "jira", "microsoft-graph", "netsuite", "salesforce", "shopify", "slack", "stripe", "workday", "xero", "zendesk"]);

test("every platform answers its own calls from their descriptions", { skip: !shelf && "the catalogue is not compiled" }, async () => {
  const bad: string[] = [];
  let calls = 0, answered = 0;
  for (const [n, p] of shelf!.platforms().entries()) {
    if (ONLY.length ? !ONLY.includes(p.id) : !ALL && n % 12 !== 0 && !ALWAYS.has(p.id)) continue;
    const all = shelf!.calls(p.id) ?? [];
    if (!all.length) continue;
    const some = all.filter((_, i) => i % Math.ceil(all.length / SAMPLE) === 0).map((o) => shelf!.get(o.id)!);
    const got = await sweep(p, some, shelf!.facts(p.id));
    calls += got.calls; answered += got.answered;
    for (const t of got.threw) bad.push(`${t.id} threw: ${t.says.slice(0, 200)}`);
    if (got.answered / got.calls < 0.85) bad.push(`${p.id}: ${got.answered} of ${got.calls}, such as ${got.refused.slice(0, 3).map((r) => `${r.id} ${r.says.slice(0, 120)}`).join(" | ")}`);
  }
  assert.deepEqual(bad, []);
  assert.ok(answered / calls > 0.92, `${answered} of ${calls}`);
});

const agent = (platform: string, call: string, given: object) => ({ patchbay: 1, name: "look-up", title: "Look up", job: "Looks things up.", instructions: "Look things up when asked.", model: { id: "claude-opus-5-6", effort: "medium", through: "anthropic" }, starts: [{ on: "message" }], platforms: [{ id: platform, as: "person", auth: "oauth-code" }], tools: [{ name: "look", use: "Looks it up for the person", input: {}, steps: [{ id: "a", call, with: given }], give: { got: "steps.a" } }], rules: { ask: { read: "never" } }, fronts: [{ id: "web" }], host: { id: "docker" }, tests: [] }) as never;
for (const [platform, call, given, wrong] of [
  ["xero", "xero.accounting.invoices.list", { page: 1 }, "pge"],
  ["slack", "slack.conversations.list", { limit: 20 }, "limt"],
  ["hubspot", "hubspot.contacts.list", { limit: 10 }, "limitt"],
] as const) test(`${platform}: the checker and the practice platform agree about one call`, { skip: !compiled(platform) && "not compiled" }, async (t) => {
  const op = shelf!.get(call);
  if (!op) return t.skip(`${call} is not in the catalogue as compiled now`);
  assert.deepEqual(check(agent(platform, call, given), shelf!).filter((p) => p.level === "stop" && p.at.startsWith("tools")), []);
  const off = check(agent(platform, call, { [wrong]: 1 }), shelf!).find((p) => p.at.endsWith(wrong));
  assert.equal(off?.level, "stop"); assert.ok(off!.fixes?.length, "says the nearest right name");
  const p = shelf!.platform(platform)!, practice = new Practice({ uses: [{ id: platform }], platforms: [p], operations: [op], facts: { [platform]: shelf!.facts(platform) } });
  const facts = shelf!.facts(platform), always = (facts?.always ?? []).map((a) => ({ in: a.in, name: a.name, value: "1" }));
  const wire = build(op, p, { ...given, ...Object.fromEntries(op.params.filter((x) => x.in === "header" && x.required).map((x) => [x.name, "1"])) }, { where: Object.fromEntries(p.blanks.map((b) => [b.name, b.example])), always });
  const got = answer(op, await practice.transport(platform).send({ ...wire, headers: { ...wire.headers, authorization: `Bearer ${TOKEN}` } }, op));
  assert.equal(got.ok, true, JSON.stringify(got)); assert.ok(Object.keys((got as { value: object }).value).length);
});
