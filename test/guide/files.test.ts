// From a folder to an agent, on the full screen and line by line, with no model.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { anyKept, pathsIn, reads, shown, type Reads } from "../../src/guide/files.ts";
import type { Reading } from "../../src/learn/types.ts";
import { local } from "../../src/guide/local.ts";
import { Session } from "../../src/guide/session.ts";
import { open } from "../../src/guide/terminal.ts";
import { files } from "../learn/firm.ts";

const repo = new URL("../../", import.meta.url).pathname.replace(/%20/g, " "), shelf = shelfAt(repo);
function there() {
  const root = mkdtempSync(join(tmpdir(), "guide-")), from = join(mkdtempSync(join(tmpdir(), "guide-from-")), "Refund desk"); mkdirSync(join(root, "agents"));
  for (const f of files()) { const at = join(from, f.name); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, f.text); }
  return { root, from, s: new Session(local(root, { shelf, files: reads(root, shelf) }), { zone: "Europe/London" }) };
}
/** Waits for a screen to say something. */
const until = async (what: () => boolean, says: string) => { for (let i = 0; i < 1500; i++) { if (what()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail(`it never said ${says}`); };

test("a path is known by its shape, however a terminal drops it, and a word is a word", () => {
  const at = mkdtempSync(join(tmpdir(), "guide-path-")), dir = join(at, "my files"); mkdirSync(dir); mkdirSync(join(at, "orders"));
  for (const t of [dir, `${dir} `, dir.replace(/ /g, "\\ "), `'${dir}'`, `"${dir}"`]) assert.deepEqual(pathsIn(t), { paths: [dir], words: "" }, t);
  assert.deepEqual(pathsIn("orders", at), { paths: [], words: "orders" }); assert.deepEqual(pathsIn("./orders", at).paths, [join(at, "orders")]);
  assert.deepEqual(pathsIn(`Answer refunds the way '${dir}' says.`), { paths: [dir], words: "Answer refunds the way says." });
  assert.equal(pathsIn("/nowhere/at/all").gone, "/nowhere/at/all"); assert.equal(pathsIn("Read orders and/or returns, don't chase anybody's").gone, undefined); assert.equal(pathsIn("Post /help in Slack when asked").gone, undefined);
});

test("line by line: findings are kept or left out, their lines are shown, and the agent has a rule book of what was kept", async () => {
  const { root, from, s } = there(), input = new PassThrough(), output = new PassThrough(); let said = ""; output.on("data", (d) => { said += String(d); });
  const done = open(s, { input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, plain: true, env: {} });
  input.write(`${from}\n`); await until(() => /1 of \d+\./.test(said), "its first finding");
  input.write("l\n"); await until(() => /(Written|Done)/.test(said.split("1 of ")[1] ?? ""), "the lines"); input.write("a\n");
  // What is left has two sayings, or was seen once: the first choice, or a yes.
  for (let last = -1; !/Enter makes it\./.test(said); ) { await until(() => said.length > last && said.endsWith("> "), "the next thing"); if (/Enter makes it\./.test(said)) break; last = said.length; const now = said.slice(said.lastIndexOf("\n\n")); input.write(/^1\. /m.test(now) && !/Enter leaves it open/.test(now) ? "1\n" : /Enter leaves it open/.test(now) ? "\n" : "y\n"); }
  assert.match(said, /rules? from your files go(es)? into a rule book/); input.write("\n"); await until(() => /Kept in agents\//.test(said), "that it is kept"); input.write("q\n"); await done;
  const book = readdirSync(join(root, "rules")); assert.equal(book.length, 1); assert.match(readFileSync(join(root, "rules", book[0]!), "utf8"), /30 days/);
  assert.match(readFileSync(join(root, "agents", s.name, "agent.yaml"), "utf8"), /books:/); assert.ok(!s.shop.files!.waiting().length);
});

test("on the full screen: a folder is dropped, findings arrive, one key each, and Enter shows the lines", async () => {
  const { from, s, root } = there(), input = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} }), output = Object.assign(new PassThrough(), { isTTY: true, columns: 110, rows: 34 }); let said = ""; output.on("data", (d) => { said += String(d); });
  const seen = () => said.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, " "), press = (k: string) => { said = ""; input.write(k); };
  const done = open(s, { input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, env: { TERM: "xterm-256color", NO_COLOR: "1" } });
  await until(() => /drop a folder/.test(seen()), "that a folder can be dropped"); input.write(`\x1b[200~${from}\x1b[201~`); press("\r");
  await until(() => /Look for plain patterns/.test(seen()), "who reads"); assert.deepEqual(readdirSync(root), ["agents"]); press("\r");
  await until(() => /to look at/.test(seen()) && s.shop.files!.waiting().length > 0 && s.shop.files!.now(s.shop.files!.waiting()[0]!.name).state === "done", "findings");
  const name = s.shop.files!.waiting()[0]!.name, now = () => s.shop.files!.now(name); press("\r"); await until(() => /(Written|Done)/.test(seen()), "the lines"); press("n"); await until(() => now().found.some((f) => f.decided === "left out"), "what is left out");
  press("A"); await until(() => now().found.filter((f) => f.decided === "kept").length > 2, "what is kept"); assert.ok(now().found.filter((f) => f.ask).every((f) => !f.decided), "what is said two ways waits for a person");
  await until(() => /still wants? a look|All of it/.test(seen()), "what is left"); press("g"); await until(() => /rule book of its own/.test(seen()), "the plan"); press("\r"); await until(() => !!s.name, "an agent"); await until(() => /Kept in agents/.test(seen()), "that it is kept"); press("\x03"); await done;
});

const RULE = { id: "late", kind: "rule", says: "A return after 30 days is refused.", written: [{ source: "s", at: "line 4", words: "No returns after 30 days." }], done: [], otherwise: [], stands: "agreed", gives: {}, notes: ["These records cannot show how late 2 of them were"], after: [{ id: "faulty", says: "Faulty goods are always taken back", kept: 5, of: 6 }], also: [{ says: "Old returns are refused", when: "days > 30" }] };
const READING = { patchbay: 1, name: "desk", title: "Desk", begun: "2026-01-05", state: "done", sources: [{ id: "s", file: "policy.md", state: "read" }], cases: [], found: [RULE], open: [], reader: { by: "by hand", name: "nobody" }, used: [], untaken: [{ id: "untaken-loyal", says: "Loyal customers are let off", why: "Only one case shows it.", by: "code" }] } as unknown as Reading;
const read_ = (): Reads => { let r = structuredClone(READING); const now = () => shown(r); return { who: async () => ({ model: false, name: "" }), add: async () => now(), again: async () => now(), now, decide(_, id, is) { r = { ...r, found: r.found.map((f) => (f.id === id ? { ...f, decided: { by: "person", is: is ?? "left out" } } : f)), untaken: r.untaken!.map((u) => { const { decided: _d, ...rest } = u; return u.id !== id ? u : is ? { ...rest, decided: { by: "person", is } } : rest; }) }; return now(); }, answer: now, brought: () => ({ asked: "", brought: { found: [], sources: [] }, rules: 0 }), make: () => "", waiting: () => [], stop() {} }; };
test("what comes before a finding, what else was offered for it and how it was counted are told in the page's words", () => {
  const f = shown(READING); assert.deepEqual(f.found[0]!.more, ["These records cannot show how late 2 of them were.", "Comes after: Faulty goods are always taken back. Where both speak of a case, that one was followed in 5 of 6.", "Also offered as: Old returns are refused, when days > 30."]);
  assert.deepEqual(f.untaken, [{ id: "untaken-loyal", says: "Loyal customers are let off", why: "Only one case shows it." }]);
  // Readings made before these were kept have none of them.
  const { untaken: _, ...old } = READING, { notes: _n, after: _a, also: _o, ...bare } = RULE, g = shown({ ...old, found: [bare] } as unknown as Reading); assert.deepEqual([g.untaken, g.found[0]!.more], [[], []]);
});
test("both terminal faces show them, and what was not taken stays closed until it is asked for", async () => {
  const { root, from } = there(), s = new Session(local(root, { shelf, files: read_() }), { zone: "Europe/London" }), input = new PassThrough(), output = new PassThrough(); let said = ""; output.on("data", (d) => { said += String(d); });
  const done = open(s, { input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, plain: true, env: {} });
  input.write(`${from}\n`); await until(() => /1 of 1\./.test(said), "its finding"); input.write("l\n"); await until(() => /Comes after: Faulty goods/.test(said) && /policy\.md/.test(said), "what comes before it"); input.write("n\n");
  await until(() => /Offered and not taken: 1 thing/.test(said), "that something was not taken"); assert.doesNotMatch(said, /Loyal/); input.write("l\n"); await until(() => /Loyal customers are let off\. Not taken: only one case shows it/.test(said), "which, and why"); input.write("7\n"); await until(() => /Give the number of one/.test(said), "that there is no seventh"); input.write("1\n"); await until(() => /Taken in: Loyal/.test(said), "that it is taken in"); assert.equal(s.shop.files!.now("desk").untaken[0]!.is, "kept"); input.write("\n"); await until(() => /Enter makes it/.test(said), "the plan"); input.write("q\n"); input.write("q\n"); input.end(); await done;

  const t = new Session(local(there().root, { shelf, files: read_() }), { zone: "Europe/London" }), keys = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} }), out = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 30 }); let drawn = ""; out.on("data", (d) => { drawn += String(d); }); const seen = () => drawn.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, " "), press = (k: string) => { drawn = ""; keys.write(k); };
  const shut = open(t, { input: keys as unknown as NodeJS.ReadStream, output: out as unknown as NodeJS.WriteStream, env: { TERM: "xterm-256color", NO_COLOR: "1" } });
  await until(() => /drop a folder/.test(seen()), "that a folder can be dropped"); keys.write(`\x1b[200~${from}\x1b[201~`); press("\r"); await until(() => /Look for plain patterns/.test(seen()), "who reads"); press("\r");
  await until(() => /1 thing offered and not taken: press v/.test(seen()), "that something was not taken"); press("v"); await until(() => /Loyal customers/.test(seen()) && /Only one case shows it/.test(seen()), "which, and why"); press("y"); await until(() => /✓ Loyal/.test(seen()), "that it is taken in"); press("u"); await until(() => /· Loyal/.test(seen()), "that it is neither"); press("\x1b"); await until(() => /to look at/.test(seen()), "the findings again");
  press("\r"); await until(() => /Comes after: Faulty goods/.test(seen()) && /Also offered as/.test(seen()), "what comes before it"); press("\x03"); await shut;
});
test("what is taken in anyway goes with what was kept into the agent, by the real shelf", async () => {
  const { root, from } = there(), all = reads(root, shelf), got = await all.add([from], { plain: true }, () => {}), at = join(root, "learn", ".readings", got.name, "reading.json"), r = JSON.parse(readFileSync(at, "utf8")) as Reading;
  writeFileSync(at, JSON.stringify({ ...r, untaken: [{ id: "untaken-loyal", kind: "manner", says: "Loyal customers get a warmer answer", why: "Only one case shows it.", by: "code" }] })); const fresh = reads(root, shelf);
  assert.equal(anyKept(fresh.now(got.name)), false); const now = fresh.decide(got.name, "untaken-loyal", "kept"); assert.equal(now.untaken[0]!.is, "kept"); assert.ok(anyKept(now));
  assert.ok(fresh.brought(got.name).brought.found.some((f) => f.says === "Loyal customers get a warmer answer")); assert.equal(fresh.decide(got.name, "untaken-loyal", null).untaken[0]!.is, undefined);
});
