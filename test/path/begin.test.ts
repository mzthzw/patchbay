import assert from "node:assert/strict";
import test from "node:test";
import { parse, stringify } from "yaml";
import { LATE, repo } from "../help/repo.ts";

test("a test that cannot begin is said in words, with no way drawn for it", async () => {
  const b = parse(LATE) as { tests: { script?: unknown }[] }; delete b.tests[0]!.script;
  const r = await repo({ "agents/late-invoices/agent.yaml": stringify(b) }), out = await r.run("path play late-invoices");
  assert.equal(out.ok, false); assert.match(out.text, /It has no `script`[\s\S]*It did not begin/);
});
