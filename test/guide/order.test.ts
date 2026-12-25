// A yes stands before what it is for, "keep" is no time, an agent that could do nothing is not made without asking, and a file is
// saved only by a call that takes what is in it.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test } from "node:test";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { FRONTS as N8N } from "../../src/exports/n8n/main.ts";
import { besideOf } from "../../src/exports/standing/carries.ts";
import { isFor, leaves } from "../../src/guide/clauses.ts";
import { lay, plan, where } from "../../src/guide/index.ts";
import { FRONTS, UNWRITTEN, WRITTEN } from "../../src/guide/known.ts";
import { whole } from "../../src/guide/lay.ts";
import { local } from "../../src/guide/local.ts";
import { Session } from "../../src/guide/session.ts";
import { open } from "../../src/guide/terminal.ts";
import { holds } from "../../src/guide/tools.ts";
import type { Plan } from "../../src/guide/types.ts";
import { completed } from "../../src/guide/words.ts";

const root = new URL("../../", import.meta.url).pathname.replace(/%20/g, " "), shelf = shelfAt(root), zone = "Europe/London";
const BRANCH = "We're shutting a branch in the spring. Work out who actually uses it, who'll struggle - cash businesses, the old, people with someone acting for them - write to them, sort their alternatives and prove to the regulator we did.";
const made = (p: Plan) => { const base = whole({ name: "desk", asked: p.asked } as Partial<Blueprint>); return patched(base, lay(p, shelf, { base, zone, now: "2026-01-05" })) as Blueprint; };
const steps = (p: Plan) => (p.flow ?? []).flatMap((f) => (f.step ? [f.step] : []));
/** Each yes with a change before it that it is for. */
const late = (p: Plan) => steps(p).flatMap((yes, i, all) => (yes.is === "ask" ? all.slice(0, i).filter((s) => (s.is === "do" || s.is === "again") && leaves(s as never) && (isFor(yes.words, s.words) || !all.slice(i + 1).some((x) => leaves(x as never)))).map((s) => `${s.words} | ${yes.words}`) : []));

test("in none of the asks collected does a yes stand after the change it is for", () => {
  let n = 0, yes = 0; const bad: string[] = [];
  for (const f of readdirSync(join(root, "trials/asks")).filter((x) => x.endsWith(".json"))) for (const x of JSON.parse(readFileSync(join(root, "trials/asks", f), "utf8")) as { id: string; ask: string }[]) {
    // As it was asked, and with a yes told last.
    for (const s of [x.ask, `${x.ask} It is all in Salesforce, Outlook and Xero. My manager approves the letters and payments.`]) { const p = plan(s, shelf, { zone }); n++; yes += steps(p).filter((t) => t.is === "ask").length; bad.push(...late(p).map((w) => `${x.id}: ${w}`)); }
  }
  assert.ok(n >= 1264, `${n}`); assert.ok(yes > 100, `${yes}`); assert.deepEqual(bad, []);
});
test("the branch closure, with its platforms: the yes comes before the letters, in the flow that is made too, and keeping something sets off nothing", () => {
  for (const s of [`${BRANCH} Accounts are in Salesforce and letters go by Outlook. The branch director approves the wording of the letters. Keep the assessment in Google Drive.`, "Find who uses the branch in Salesforce, write to each of them by Outlook, then sort their alternatives and keep the assessment. The branch director approves the letters."]) {
    const p = plan(s, shelf, { zone }), told = steps(p), yes = told.findIndex((t) => t.is === "ask"), write = told.findIndex((t) => /write/i.test(t.words) && t.is === "do"); assert.ok(yes >= 0 && write > yes, JSON.stringify(told)); assert.deepEqual(p.starts.filter((x) => x.start.on === "schedule"), [], s);
    const flow = made(p).flows!.find((f) => f.id === "the_work")!.steps, at = flow.findIndex((x) => "ask" in x); assert.ok(at >= 0 && at < flow.findIndex((x) => "think" in x && /write/i.test(x.think)));
  }
});
test("where nothing can be laid out, that is said and what is missing is asked; the answers lay it out", () => {
  const p = plan(BRANCH, shelf, { zone }); assert.deepEqual(p.missing!.map((m) => m.id), ["where", "who", "when"]);
  const q = plan(completed(BRANCH, { where: "Salesforce and Outlook", who: "the branch director", when: "by the end of March" }), shelf, { zone }); assert.equal(q.missing, undefined); assert.ok(q.actions.some((a) => a.platform === "salesforce") && q.actions.some((a) => a.platform === "microsoft-graph")); assert.deepEqual(late(q), []); assert.ok(steps(q).some((t) => t.is === "ask"));
  assert.equal(plan(completed("Translate what I paste into French.", { where: "none" }), shelf, { zone }).missing, undefined);
  assert.equal(plan("Every morning, list late invoices in Xero and email me.", shelf, { zone }).missing, undefined);
  // One that was made some other way asks as well, and nobody settles it for the person.
  const w = where({ blueprint: made(p), zone }, shelf, { level: "basic" }); assert.equal(w.next!.id, "platforms"); assert.equal(w.next!.pick, undefined);
});
test("line by line and on the full screen it is asked before anything is made", async () => {
  const at = () => { const r = mkdtempSync(join(tmpdir(), "guide-gap-")); mkdirSync(join(r, "agents")); return r; }, until = async (what: () => boolean, says: string) => { for (let i = 0; i < 1500; i++) { if (what()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail(`it never said ${says}`); };
  const one = at(), s = new Session(local(one, { shelf }), { zone }), input = new PassThrough(), output = new PassThrough(); let said = ""; output.on("data", (d) => { said += String(d); });
  const done = open(s, { input: input as unknown as NodeJS.ReadStream, output: output as unknown as NodeJS.WriteStream, plain: true, env: {} }); input.write(`${BRANCH}\n`); await until(() => /Nothing can be laid out[\s\S]*Which systems does it work in\?/.test(said), "what is missing"); assert.deepEqual(readdirSync(join(one, "agents")), []);
  input.write("Salesforce and Outlook\n"); await until(() => /Who has to agree/.test(said), "who agrees"); input.write("the branch director\n"); await until(() => /by when/.test(said), "by when"); input.write("\n"); await until(() => /Salesforce[\s\S]*Enter makes it/.test(said), "the plan"); input.write("q\n"); input.end(); await done; assert.deepEqual(readdirSync(join(one, "agents")), []);

  const two = at(), t = new Session(local(two, { shelf }), { zone }), keys = Object.assign(new PassThrough(), { isTTY: true, setRawMode() {} }), out = Object.assign(new PassThrough(), { isTTY: true, columns: 100, rows: 34 }); let drawn = ""; out.on("data", (d) => { drawn += String(d); }); const seen = () => drawn.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, " "), press = (k: string) => { drawn = ""; keys.write(k); };
  const shut = open(t, { input: keys as unknown as NodeJS.ReadStream, output: out as unknown as NodeJS.WriteStream, env: { TERM: "xterm-256color", NO_COLOR: "1" } }); await until(() => drawn.length > 100, "anything"); keys.write(`\x1b[200~${BRANCH}\x1b[201~`); press("\r"); await until(() => /Which systems does it work in/.test(seen()), "what is missing");
  keys.write("Salesforce and Outlook"); press("\r"); await until(() => /Who has to agree/.test(seen()), "who agrees"); press("\r"); await until(() => /by when/.test(seen()), "by when"); press("\r"); await until(() => /Works in Salesforce/.test(seen()), "the plan"); assert.deepEqual(readdirSync(join(two, "agents")), []); press("\x03"); await shut;
});
test("saving a file is offered only where the call takes what is in it", () => {
  for (const [name, id] of [["Google Drive", "google-drive"], ["OneDrive", "microsoft-graph"], ["Dropbox", "dropbox"], ["Box", "box"]] as const) {
    const saves = plan(`Every Friday, write the weekly report and save the file in ${name}.`, shelf, { zone }).actions.filter((a) => a.platform === id && /save/i.test(a.says)); for (const a of saves) assert.ok(holds(shelf.get(a.call)!), a.call); assert.deepEqual(saves.map((a) => a.call), ({ "google-drive": [], "microsoft-graph": ["microsoft-graph.drives.items.content.update"], dropbox: ["dropbox.files.upload"], box: ["box.platform.files.content.create"] })[id]);
  }
  assert.equal(holds(shelf.get("google-drive.files.copy")!), false); assert.equal(holds(shelf.get("dropbox.files.upload")!), true);
});
test("a front end that no output writes is said to be a setting, in the plan and where it is chosen", () => {
  const b = { ...made(plan("Answer questions from our staff about orders in Shopify.", shelf, { zone })), platforms: [], tools: [], fronts: FRONTS.map((f) => ({ id: f.id })) } as unknown as Blueprint;
  // What Make's program says of each, and what n8n has parts for.
  const beside = besideOf({ blueprint: b, bases: [], books: [], code: {}, calls: {}, platforms: {}, facts: {}, team: [] } as never, "Make", () => undefined), make = FRONTS.filter((f) => beside.some((c) => c.at === `fronts.${f.id}` && c.how !== "not")).map((f) => f.id);
  assert.deepEqual([...WRITTEN].sort(), [...new Set([...Object.keys(N8N), ...make])].sort());
  const p = plan("People text us by SMS to book a table; answer them from our Google Calendar.", shelf, { zone }), sms = p.fronts.find((f) => f.front.id === "sms")!; assert.match(sms.says, /written as a setting; you connect it yourself/);
  assert.doesNotMatch(plan("Answer our staff in Slack about orders in Shopify.", shelf, { zone }).fronts[0]!.says, /setting/);
  const q = where({ blueprint: { ...b, fronts: [{ id: "web" }] }, zone }, shelf, { level: "advanced", step: "front" }), ask = [q.next, ...q.also, ...q.settled.map((x) => x.ask)].find((a) => a?.id === "front")!;
  for (const c of ask.choices!) assert.equal(c.leads === UNWRITTEN, !WRITTEN.includes(c.id as never), c.id);
});
