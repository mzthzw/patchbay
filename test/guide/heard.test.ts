import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { heard, inWords, namesOf } from "../../src/guide/heard.ts";

const root = new URL("../../", import.meta.url).pathname.replace(/%20/g, " "), shelf = shelfAt(root), names = namesOf(shelf);
const asks: { id: string; ask: string }[] = readdirSync(`${root}trials/asks`).flatMap((f) => JSON.parse(readFileSync(`${root}trials/asks/${f}`, "utf8")));

test("a sentence is heard in its own words, by the names it uses", () => {
  const got = heard("Every morning at 8, find customers in Xero with late invoices and send each one a reminder in Outlook, but ask me first over £500", shelf);
  assert.deepEqual(got.map((h) => [h.id, h.says]), [["starts.1", "Every morning at 8"], ["actions.find", "Find customers with late invoices"], ["platforms.xero", "Xero"], ["actions.send", "Send each one a reminder"], ["platforms.microsoft-graph", "Outlook"], ["rules.1", "Ask me first over £500"]]);
  assert.deepEqual(got[1]!.at, [[20, 34], [43, 61]]); assert.match(got[1]!.call!, /^xero\..*invoices\.list$/);
});
test("two products of one platform are two things", () => {
  assert.deepEqual(heard("Put the Excel sheet in SharePoint, then read Excel again", shelf).filter((h) => h.kind === "platform").map((h) => [h.id, h.says, h.at.length]), [["platforms.microsoft-graph", "Excel", 2], ["platforms.microsoft-graph.sharepoint", "SharePoint", 1]]);
});
test("ids stay while a phrase is typed", () => {
  const say = "Every Friday send the rota to all staff"; for (let i = say.indexOf("rota"); i <= say.length; i++) assert.deepEqual(inWords(say.slice(0, i), names).map((h) => h.id).slice(0, 2), ["starts.1", "actions.send"], say.slice(0, i));
});
test("no two things claim the same words, in any of the asks", () => {
  for (const a of asks) { const at = inWords(a.ask, names).flatMap((h) => h.at).sort((x, y) => x[0] - y[0]); at.forEach(([from, to], i) => { assert.ok(to > from && to <= a.ask.length, a.id); if (i) assert.ok(from >= at[i - 1]![1], a.id); }); }
});
