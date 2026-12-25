// Two people deciding in one reading at once, over the stand-in's own answers.
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { beforeEach, test } from "node:test";
import { reading as routes } from "../dev/reading/routes.ts";
import { data } from "../src/data/state.ts";
import { met, without } from "../src/reading/both.ts";
import { decide, open, reading, undo } from "../src/reading/state.ts";

const sent: { method: string; from?: string; status: number }[] = [];
/** What a page asks for, answered without a server. */
const call = async (url: string, o: { method?: string; body?: string; headers?: Record<string, string> } = {}): Promise<Response> => {
  const at = new URL(url, "http://x"), method = o.method ?? "GET"; let out: unknown, status = 200;
  const req = Object.assign((async function* () { if (o.body) yield Buffer.from(o.body); })(), { headers: o.headers ?? {} }) as unknown as IncomingMessage;
  await routes({ req, path: at.pathname, q: at.searchParams, method, send: (b, s = 200) => { out = structuredClone(b); status = s; }, tell: () => {}, shelf: () => [] });
  const from = o.headers?.["if-match"]; sent.push({ method, status, ...(from ? { from } : {}) }); return new Response(JSON.stringify(out), { status, headers: { "content-type": "application/json" } });
};
globalThis.fetch = call as unknown as typeof fetch;
/** Somebody else, on another page. */
const other = async (name: string, what: unknown) => { const { revision } = await (await call(`/api/readings/${name}`)).json() as { revision: string }; assert.equal((await call(`/api/readings/${name}`, { method: "PATCH", body: JSON.stringify(what), headers: { "if-match": revision } })).status, 200); };
const until = (ok: () => boolean) => new Promise<void>((done, no) => { const late = setTimeout(() => { off(); no(new Error("Never came")); }, 3000), see = () => { if (ok()) { clearTimeout(late); off(); done(); } }, off = reading.on(see); queueMicrotask(see); });
const quiet = () => until(() => !reading.get().saving && !reading.get().both), f = (id: string) => reading.get().at!.found.find((x) => x.id === id)!, is = (id: string) => f(id).decided?.is;
const NAME = "refund-desk"; let ids: string[] = [];
beforeEach(async () => { await open(NAME, true); ids = reading.get().at!.found.map((x) => x.id); await other(NAME, { found: Object.fromEntries(ids.map((x) => [x, null])) }); await open("", true).catch(() => {}); await open(NAME, true); sent.length = 0; });

test("each save says which version it was made from, one after another", async () => { decide({ found: { [ids[0]!]: { is: "kept" } } }); decide({ found: { [ids[1]!]: { is: "left out" } } }); await quiet(); assert.deepEqual([is(ids[0]!), is(ids[1]!)], ["kept", "left out"]); const n = sent.map((x) => Number(x.from)); assert.deepEqual(sent.map((x) => x.status), [200, 200]); assert.equal(n[1], n[0]! + 1); });
test("what somebody else decided on another finding is kept, and nobody is asked", async () => { await other(NAME, { found: { [ids[1]!]: { is: "left out" } } }); decide({ found: { [ids[0]!]: { is: "kept" } } }); await quiet(); assert.deepEqual([is(ids[0]!), is(ids[1]!)], ["kept", "left out"]); });
test("the same decision twice asks nobody", async () => { await other(NAME, { found: { [ids[0]!]: { is: "kept" } } }); decide({ found: { [ids[0]!]: { is: "kept" } } }); await quiet(); assert.equal(is(ids[0]!), "kept"); });
for (const pick of ["mine", "theirs"] as const) test(`one finding decided twice is asked about: ${pick}`, async () => {
  await other(NAME, { found: { [ids[0]!]: { is: "left out", why: "Not since spring" } } }); decide({ found: { [ids[0]!]: { is: "kept" }, [ids[1]!]: { is: "kept" } } }); decide({ found: { [ids[2]!]: { is: "left out" } } }); await until(() => !!reading.get().both);
  const { all, done } = reading.get().both!; assert.deepEqual(all, [{ place: `found.${ids[0]}`, title: f(ids[0]!).says, mine: "Kept", theirs: "Left out: Not since spring" }]); done(new Set(pick === "mine" ? [] : [all[0]!.place])); await quiet();
  assert.deepEqual([is(ids[0]!), is(ids[1]!), is(ids[2]!)], [pick === "mine" ? "kept" : "left out", "kept", "left out"]); });
test("undo takes back your own, and leaves what somebody else decided since", async () => {
  decide({ found: { [ids[0]!]: { is: "kept" } } }); await quiet(); undo(); await quiet(); assert.equal(is(ids[0]!), undefined);
  decide({ found: { [ids[0]!]: { is: "kept" } } }); await quiet(); await other(NAME, { found: { [ids[0]!]: { is: "left out" } } }); await open(NAME, true); decide({ found: { [ids[1]!]: { is: "kept" } } }); await quiet(); undo(); await quiet(); undo(); await quiet(); assert.equal(is(ids[0]!), "left out"); assert.match(data.get().notice?.says ?? "", /Somebody else/); });
test("a choice and a changed sentence are told in words, and a save is cut down to what was not given back", () => {
  const at = reading.get().at!, ask = at.found.find((x) => x.ask)!, now = { ...at, found: at.found.map((x) => x === ask ? { ...x, gives: ask.ask!.choices[1]!.gives, decided: { by: "person" as const, is: "kept" as const } } : x) }, what = { found: { [ask.id]: { is: "changed" as const, says: "Mine", choice: 0 }, [ids[1]!]: null } };
  const [m] = met(what, now, [`found.${ask.id}.is`]); assert.equal(m!.mine, "Changed to: Mine"); assert.equal(m!.theirs, `Kept: ${ask.ask!.choices[1]!.label}`); assert.deepEqual(without(what, new Set([m!.place])), { found: { [ids[1]!]: null } }); });

test("one that was offered and not taken is taken in, taken back, and asked about when two decide it", async () => {
  const u = (id: string) => reading.get().at!.untaken!.find((x) => x.id === id)!.decided?.is, clear = { untaken: { "u-200": null, "u-collect": null } }, n = reading.get().at!.found.length; await other(NAME, clear); await open(NAME, true);
  decide({ untaken: { "u-200": { is: "kept" } } }); assert.equal(u("u-200"), "kept", "at once"); await quiet(); assert.equal(u("u-200"), "kept"); assert.equal(reading.get().at!.found.length, n, "it does not stand among the findings too"); undo(); await quiet(); assert.equal(u("u-200"), undefined);
  await other(NAME, { untaken: { "u-collect": { is: "left out" } } }); decide({ untaken: { "u-collect": { is: "kept" } } }); await until(() => !!reading.get().both); const [m] = reading.get().both!.all; assert.deepEqual([m!.mine, m!.theirs], ["Taken in", "Left"]); reading.get().both!.done(new Set()); await quiet(); assert.equal(u("u-collect"), "kept"); await other(NAME, clear);
});
