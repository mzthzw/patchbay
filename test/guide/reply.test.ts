// A sentence it does not understand changes nothing, and it says so. Sixty of them against one agent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { patched } from "../../src/blueprint/file.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { lay, plan, reply } from "../../src/guide/index.ts";
import { whole } from "../../src/guide/lay.ts";
import { SENTENCES, type Said } from "./sentences.ts";

const shelf = shelfAt(new URL("../../", import.meta.url).pathname.replace(/%20/g, " ")), ASKED = "When a ticket comes in to Zendesk, look the customer up in Xero, email them from Microsoft 365 with what they owe, and tell the team in Slack.";
const agent = (() => { const empty = whole({ name: "desk", title: "Ticket desk", job: "", asked: ASKED } as Partial<Blueprint>), p = plan(ASKED, shelf, { zone: "Europe/London" }); return patched(empty, lay(p, shelf, { base: empty, zone: "Europe/London", now: "2026-01-05T09:00:00Z" })) as Blueprint; })();

/** The parts of the file a sentence changed. The marks of who put what in follow the parts, and are left out. */
export function changed(s: string): { parts: string[]; says: string; understood: boolean } {
  const r = reply(s, { blueprint: agent, zone: "Europe/London" }, {}, shelf);
  return { parts: Object.keys(r.patch ?? {}).filter((k) => k !== "guide"), says: r.says, understood: r.understood };
}
/** What is wrong with what it did, or nothing. */
export function wrong(x: Said): string | undefined {
  const { parts, says, understood } = changed(x.say);
  if (!x.may) return parts.length ? `changed ${parts.join(", ")}: ${says}` : x.says ? (x.says.test(says) ? undefined : `said: ${says}`) : understood && !/nothing (was |is )?changed/i.test(says) ? `did not say that it changed nothing: ${says}` : undefined;
  const beside = parts.filter((p) => !x.may!.test(p)); return beside.length ? `also changed ${beside.join(", ")}: ${says}` : undefined;
}

test("sixty sentences: none changes what it should not, and what is not understood is said", () => {
  const bad = SENTENCES.flatMap((x) => { const w = wrong(x); return w ? [`${x.say}\n    ${w}`] : []; });
  assert.deepEqual(bad, []);
});
test("what can be done is done", () => {
  const missed = SENTENCES.filter((x) => x.may).flatMap((x) => { const c = changed(x.say); return c.parts.length || /already|as it is/.test(c.says) ? [] : [`${x.say}\n    ${c.says}`]; });
  assert.deepEqual(missed, []);
});
