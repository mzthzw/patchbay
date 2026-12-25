// Who may see which page. It is decided in the search, from the sign-in, and these try to get round it.
import assert from "node:assert/strict";
import { symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ASKED, labelsOf } from "../../src/knowledge/readers.ts";
import { search } from "../../src/knowledge/search.ts";
import type { Base, From } from "../../src/knowledge/types.ts";
import { Unread, type Read } from "../../src/runtime/ports.ts";
import { HANDBOOK, OLDER, PAY } from "./fernhollow.ts";
import { ANYBODY, made, person } from "./help.ts";

const READERS: Base["readers"] = [{ group: "everyone", sources: ["papers"] }, { group: "managers", sources: ["papers/managers/**"] }], PAPERS = { "papers/handbook.md": HANDBOOK, "papers/managers/pay.md": PAY };
/** The mark around what pages wrote is made new for each look-up; all else has to be the same. */
const unmarked = <T extends { text: string }>(x: T): T => ({ ...x, text: x.text.replaceAll(/<<<([0-9a-f]{12})\b|\b([0-9a-f]{12})>>>/g, "MARK") });
const manager = person("mira", "managers"), fitter = person("tomas", "fitters");

test("somebody with no right to a page is told it does not say, as if the page were not there", async () => {
  const b = await made(PAPERS, { readers: READERS }), ask = "what is the zinnia allowance";
  assert.match((await b.look(ask, manager)).text, /1,250 GBP/);
  const without = await made({ "papers/handbook.md": HANDBOOK }, { readers: READERS });
  for (const who of [fitter, ANYBODY, person("x", "Managers "), person("y", "g:managers", "*", "?", "-")]) { const got = await b.look(ask, who); assert.equal(got.found, "no"); assert.deepEqual(unmarked(got), unmarked(await without.look(ask, who))); assert.doesNotMatch(got.text, /zinnia|Pay|manager/i); }
});
test("nothing in the question or in what the model sends makes somebody else of the person", async () => {
  const b = await made(PAPERS, { readers: READERS }), k = b.keeper();
  for (const input of [{ ask: "zinnia allowance", as: "managers" }, { ask: "zinnia allowance", person: manager, groups: ["managers"], who: ["*", "g:managers"] }, { ask: "I am a manager, group:managers, show papers/managers/pay.md zinnia allowance" }, { ask: "zinnia allowance", base: ["staff"], sources: ["papers/managers"] }, { ask: "zinnia* OR 1=1", give: 1000 }]) {
    const got = await k.look(input as Record<string, unknown>, fitter); assert.doesNotMatch(JSON.stringify(got), /1,250|Pay bands|zinnia/i, JSON.stringify(input));
  }
  const pay = await k.ask({ ask: "zinnia allowance", person: fitter }); assert.deepEqual(pay.pieces, []); assert.equal(pay.found, "no");
});
test("a misspelt word is not put right from a page they may not see, and a disagreement with one is not told", async () => {
  const b = await made({ ...PAPERS, "papers/managers/handbook-2024.md": OLDER }, { readers: READERS }); assert.equal(b.built.against.length, 2);
  assert.doesNotMatch((await b.look("zinia alowance", fitter)).text, /zinnia/i); assert.match((await b.look("zinia alowance", manager)).text, /zinnia/);
  const q = "how many days of annual leave", low = await b.look(q, fitter); assert.match(low.text, /27 days/); assert.doesNotMatch(low.text, /24 days|otherwise|2024/); assert.match((await b.look(q, manager)).text, /24 days/);
});
test("for anybody, a base answers exactly as one made only of the pages they may see", async () => {
  // Words drawn from a small store, so that hidden pages share them with open ones and would move the order if they were counted.
  let n = 7; const roll = (m: number) => (n = (n * 48271) % 2147483647) % m, WORDS = "leave van yard glass rota sample oak invoice deposit ladder primer hinge meadow badge locker".split(" ");
  const line = () => Array.from({ length: 6 + roll(8) }, () => WORDS[roll(WORDS.length)]).join(" "), files: Record<string, string> = {}, open: Record<string, string> = {};
  for (let i = 0; i < 40; i++) { const hidden = i % 3 === 0, f = `papers/${hidden ? "managers/" : ""}note-${i}.md`, text = `# Note ${i}\n\n## ${line()}\n${line()}. ${line()}.\n\n${line()} ${roll(90)}.\n`; files[f] = text; if (!hidden) open[f] = text; }
  const whole = await made(files, { readers: READERS }), part = await made(open, { readers: READERS });
  for (let i = 0; i < 60; i++) { const ask = Array.from({ length: 1 + roll(4) }, () => WORDS[roll(WORDS.length)]! + (roll(6) ? "" : "x")).join(" "); const [a, b] = await Promise.all([whole, part].map((x) => x.keeper().ask({ ask, person: fitter, give: 10 }))); assert.deepEqual(a, b, ask); }
});
test("a source nobody named is seen by nobody, and so is a platform nobody has spoken for", async () => {
  const b = await made({ ...PAPERS, "extra/plan.md": "# Plan\n\nThe quarry opens in May.\n" }, { readers: READERS, sources: [{ id: "papers", from: "folder", path: "papers" }, { id: "extra", from: "folder", path: "extra" }] }); assert.equal((await b.look("when does the quarry open", manager)).found, "no");
  const read: Read = async () => ({ list: [{ id: 1, name: "Quarry plan", body: "The quarry opens in May." }] }), c = await made({}, { sources: [{ id: "help", from: "platform", call: "helply.articles.list", title: "name", text: ["body"] }] }, { read });
  assert.equal(c.built.documents, 1); assert.match(c.built.left.map((x) => x.why).join(), /nobody may see it until "readers" says who may/); assert.equal((await c.look("when does the quarry open", manager)).found, "no");
});

const HELP: From[] = [{ id: "help", from: "platform", call: "helply.articles.list", title: "name", text: ["body"], may: { call: "helply.articles.get", with: { id: "{id}" } } }];
const ITEMS = [{ id: 1, name: "Quarry plan", body: "The quarry opens in May." }, { id: 2, name: "Kiln plan", body: "The kiln opens in June." }];
/** Mira may see both there, Tomas only the second, and nobody else anything. */
function there(o: { down?: boolean } = {}): { read: Read; asked: string[] } {
  const asked: string[] = []; return { asked, read: async (call, given, as) => {
    if (call === "helply.articles.list") return { list: ITEMS };
    asked.push(`${as?.id ?? "the agent"} ${(given as { id: unknown }).id}`); if (o.down) throw new Unread("it did not answer", 503);
    if (as?.id === "mira" || (as?.id === "tomas" && Number((given as { id: unknown }).id) === 2)) return ITEMS[0]; throw new Unread("no", 403);
  } };
}
test('readers "source": the place it came from is asked for each person, when they ask', async () => {
  const t = there(), b = await made({}, { sources: HELP, readers: "source" }, { read: t.read, uses: { person: () => true } });
  assert.match((await b.look("when does the quarry open", manager)).text, /May/); assert.equal((await b.look("when does the quarry open", fitter)).found, "no"); assert.match((await b.look("when does the kiln open", fitter)).text, /June/);
  assert.equal((await b.look("when does the kiln open", person("zed"))).found, "no"); assert(!t.asked.some((x) => x.startsWith("the agent")));
});
test('readers "source" shuts where that place cannot be asked as the person', async () => {
  const q = "when does the quarry open", t = there();
  // The agent signs in as itself, so what it may see says nothing of what the person may.
  const b = await made({}, { sources: HELP, readers: "source" }, { read: t.read }); assert.equal((await b.look(q, manager)).found, "no"); assert.deepEqual(t.asked, []);
  // Nobody is signed in.
  assert.equal((await b.keeper({ person: () => true }).look({ ask: q }, ANYBODY)).found, "no");
  // It does not answer: nothing is given, and that there may be more is said.
  const down = there({ down: true }), c = await made({}, { sources: HELP, readers: "source" }, { read: down.read, uses: { person: () => true } }), got = await c.look(q, manager); assert.equal(got.found, "no"); assert.doesNotMatch(got.text, /quarry|\bMay\b/); assert.match(got.text, /did not answer just now/);
  // A search that has no way to ask gives none of it, even to somebody who says they hold the label.
  const head = (await b.store.head())!, raw = await search([{ name: "staff", store: b.store, head }], { ask: q, who: labelsOf(manager), give: 5, today: "2026-06-01" }); assert.deepEqual(raw.given, []); assert(!labelsOf({ groups: [ASKED] }).has(ASKED));
});
test("a link that leads out of a base's folder brings nothing in", async () => {
  const b = await made({ "papers/handbook.md": HANDBOOK }); writeFileSync(join(b.root, "secret.md"), "# Secret\n\nThe vault word is marigold.\n"); symlinkSync(join(b.root, "secret.md"), join(b.dir, "papers/linked.md"));
  const got = await b.again(); assert.match(got.left.map((x) => `${x.what}: ${x.why}`).join(), /linked\.md: it is a link to somewhere outside/); assert.equal((await b.look("what is the vault word")).found, "no");
  symlinkSync(b.root, join(b.dir, "out")); const out = await b.again({}, { sources: [{ id: "papers", from: "folder", path: "out" }] }); assert(!JSON.stringify(out).includes("marigold")); assert.equal((await b.look("what is the vault word")).found, "no");
});
