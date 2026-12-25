// From a folder to an agent, on the full screen and line by line, with no model.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { pathsIn, reads } from "../../src/guide/files.ts";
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
