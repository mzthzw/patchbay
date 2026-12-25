// Every platform that is offered as an answer is in the catalogue, and one that somebody names and is not there is told with why.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { absentOf } from "../../src/guide/absent.ts";
import { plan } from "../../src/guide/index.ts";
import { NAMES, SYSTEMS, WORK } from "../../src/guide/known.ts";

const shelf = shelfAt(new URL("../../", import.meta.url).pathname.replace(/%20/g, " "));

test("every platform offered for a kind of system is in the catalogue", () => {
  assert.deepEqual(SYSTEMS.flatMap((s) => s.from.filter((id) => !shelf.platform(id)).map((id) => `${s.id}: ${id}`)), []); assert.ok(WORK.every((w) => SYSTEMS.some((s) => s.id === w.in)));
});
test("every product known by name is in the catalogue, or was looked for and is told with why", () => {
  assert.deepEqual(NAMES.filter((n) => !shelf.platform(n.id) && !absentOf(shelf, `We keep it in ${n.name}.`).length).map((n) => n.id), []);
});
test("one that is not there is told once, with the reason, and BigQuery is found inside Google Cloud", () => {
  const p = plan("Chase late invoices in Sage by email.", shelf, { zone: "Europe/London" }), sage = p.platforms.filter((x) => /sage/i.test(x.name)); assert.equal(sage.length, 1); assert.match(sage[0]!.missing!, /^Sage is not in the catalogue\. .+developer\.sage\.com/);
  const q = plan("Every morning, query the sales table in BigQuery and post the total in Slack.", shelf, { zone: "Europe/London" }); assert.ok(q.platforms.some((x) => x.platform === "google-cloud" && !x.missing), JSON.stringify(q.platforms));
});
