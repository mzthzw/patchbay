// Two records of one name on one platform: Datadog's downtimes of the first and of the second version differ.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { kindsOf } from "../../src/practice/kinds.ts";

test("each of two records of a name is found by its own key", () => {
  const shelf = shelfAt(join(import.meta.dirname, "../..")), kinds = kindsOf("datadog", shelf.calls("datadog").map((o) => shelf.get(o.id)!).filter((o) => /downtime/i.test(o.id)));
  const twins = [...kinds.all.keys()].filter((k) => k.includes("@")); assert(twins.length, "none here any more, so take another platform");
  for (const k of twins) assert.equal(kinds.get(k)?.key, k);
});
