// The standing program, written out for a sample and used as people use it: they talk to it, sign in at a pretend sign-in
// page, answer a question by its link, and a platform sends it an event. The platforms are the practice ones.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { standing } from "../../src/exports/standing/write.ts";
import { Practice, tokenFor } from "../../src/practice/index.ts";
import { sample } from "./sample.ts";

const { whole } = sample("late-invoices"), b = whole.blueprint, dir = mkdtempSync(join(tmpdir(), "standing-")), first = b.tests[0]!;
const ada = { id: "U0ADA00001", name: "Ada Moss", email: "ada@bramwell.example" }, ben = { id: "U0BEN00001", name: "Ben Ford", email: "ben@bramwell.example" };
const KEY = "k".repeat(40), SECRET = "s".repeat(40), told: any[] = [];
const practice = new Practice({ uses: b.platforms, platforms: Object.values(whole.platforms), operations: Object.values(whole.calls), facts: whole.facts, today: "2026-06-15", now: () => Date.parse("2026-06-15T09:00:00Z"), person: ada, people: [ada, ben], given: first.given! });
/** Whose account is signed in to on the pretend page, and whom its codes are for. */
let who = ada, hears: Server, on: any, at = "", env: Record<string, string>, serve: (o: object) => Promise<any>;
const inSlack: URLSearchParams[] = [];
const net = async (url: string, init: { body?: string }) => {
  const u = new URL(url), f = new URLSearchParams(init.body);
  if (u.hostname === "slack.com") { if (u.pathname.endsWith("users.info")) return new Response(JSON.stringify({ ok: true, user: { real_name: ada.name, profile: { email: ada.email } } })); inSlack.push(f); return new Response('{"ok":true}'); }
  assert.equal(u.hostname, new URL((whole.platforms.xero!.auth[0] as { token: string }).token).hostname); assert.ok(f.get("code_verifier") || f.get("refresh_token")); return new Response(JSON.stringify({ access_token: tokenFor(who.id), refresh_token: "r", expires_in: 1800, token_type: "Bearer" }), { status: 200, headers: { "content-type": "application/json" } }); };
const ask = async (path: string, body?: object, key = KEY) => { const r = await fetch(at + path, { method: body ? "POST" : "GET", headers: { "x-key": key, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }); return { code: r.status, body: await r.json() as any }; };
const count = (call: string) => practice.log().filter((e) => e.call === call).length;
/** The agent with these turns to play. */
async function up(play: object[]) { await on?.close(); writeFileSync(join(dir, "script.json"), JSON.stringify(play)); on = await serve({ env, net, clock: false, line: (n: string) => practice.transport(n) }); at = `http://127.0.0.1:${on.port}`; }

before(async () => {
  for (const f of standing(whole, { folder: "" }).files) { const to = join(dir, f.path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, f.text); }
  hears = createServer(async (req, res) => { const parts: Buffer[] = []; for await (const c of req) parts.push(c as Buffer); const { id, ...rest } = JSON.parse(Buffer.concat(parts).toString()); assert.deepEqual(Object.keys(rest), ["kind"]); res.end("{}"); told.push((await ask(`/told/${id}`)).body); });
  await new Promise<void>((ok) => hears.listen(0, "127.0.0.1", ok));
  env = { KEY, SECRET, ADDRESS: "http://localhost:8787", PORT: "0", DATA: join(dir, "data"), TELL: `http://127.0.0.1:${(hears.address() as AddressInfo).port}/`, TELL_KEY: "t", MODEL_SCRIPT: join(dir, "script.json"), XERO_CLIENT_ID: "app", XERO_CLIENT_SECRET: "word", XERO_TENANT_ID: "1", SLACK_TOKEN: tokenFor(undefined), SLACK_BOT_TOKEN: "bot", SLACK_WEBHOOK_KEY: "signs" };
  ({ serve } = await import(pathToFileURL(join(dir, "server.mjs")).href)); await up(first.script!);
});
after(async () => { await on?.close(); hears?.close(); rmSync(dir, { recursive: true, force: true }); });

/** A link, opened on the port that this one really has. */
const here = (link: string) => at + new URL(link).pathname + new URL(link).search;
async function signIn(link: string) {
  assert.match(await (await fetch(here(link))).text(), /Xero/);
  const to = await fetch(here(link), { method: "POST", redirect: "manual" }), there = new URL(to.headers.get("location")!), cookie = to.headers.get("set-cookie")!.split(";")[0]!;
  assert.equal(there.searchParams.get("client_id"), "app"); assert.equal(there.searchParams.get("code_challenge_method"), "S256");
  return { again: await fetch(here(link), { method: "POST", redirect: "manual" }), back: await fetch(`${at}/back?code=c&state=${there.searchParams.get("state")}`, { headers: { cookie } }) };
}

test("it is up, and nobody gets further without the key", async () => {
  assert.equal((await ask("/health")).body.agent, b.title);
  assert.equal((await ask("/say", { text: "hello" }, "wrong")).code, 401); assert.equal((await ask("/runs", undefined, "wrong")).code, 401);
});
test("a person signs in as themselves, is asked, says yes, and it is done once", async () => {
  const one = await ask("/say", { text: (first.say as string[])[0], person: ada, talk: "t1" }), link = /https?:\/\/\S+\/sign-in\?for=[\w.-]+/.exec(JSON.stringify(one.body))?.[0];
  assert.ok(link, JSON.stringify(one.body)); assert.equal(count("xero.accounting.invoices.email"), 0);
  const { again, back } = await signIn(link); assert.equal(again.status, 400); assert.equal(back.status, 200);
  await until(() => told.find((x) => x.kind === "question"));
  const q = told.find((x) => x.kind === "question"); assert.equal(q.who, "Ada Moss"); assert.equal(count("xero.accounting.invoices.email"), 0);
  // The link in general carries nobody's name, so it opens nothing here; Ada's own does.
  assert.equal((await fetch(here(q.link))).status, 400);
  assert.deepEqual(q.people.map((p: any) => p.id), [ada.id]);
  const link2 = here(q.people[0].link), page = await fetch(link2), html = await page.text(); assert.equal(page.status, 200); assert.match(html, /You answer as <b>Ada Moss<\/b>/); assert.match(html, /INV-0042|6f0f5a7e/);
  const mark = /name="_as" value="([^"]+)"/.exec(html)![1]!, yes = () => fetch(link2, { method: "POST", body: new URLSearchParams({ _as: mark, _yes: "yes", _says: "" }) });
  const [r1, r2] = await Promise.all([yes(), yes()]); assert.ok([r1.status, r2.status].includes(200));
  await until(() => told.find((x) => x.kind === "settled"));
  assert.equal(count("xero.accounting.invoices.email"), 1); assert.equal(count("slack.chat.post-message"), 1);
  assert.equal((await fetch(link2)).status, 410); assert.equal((await ask("/waiting")).body.waiting.length, 0);
  // Made with Ada's own sign-in in Xero, and with the one account that everybody has in Slack.
  assert.match(String(practice.log().find((e) => e.call === "xero.accounting.invoices.email")!.as), /U0ADA00001|Ada|ada@/); assert.doesNotMatch(String(practice.log().find((e) => e.call === "slack.chat.post-message")!.as), /ada@|U0ADA/);
  const run = (await ask("/runs")).body.runs[0]; assert.equal(run.state, "done"); assert.doesNotMatch(JSON.stringify(run), new RegExp(tokenFor(ada.id)));
});
test("what is kept is sealed, and somebody else has to sign in for themselves", async () => {
  const kept = readFileSync(join(dir, "data/sign-ins.json"), "utf8"); assert.ok(!kept.includes(tokenFor(ada.id)) && !kept.includes(ada.email) && !kept.includes(ada.id));
  await up(b.tests[1]!.script!); told.length = 0;
  const r = await ask("/say", { text: "Send a reminder for INV-0042", person: ben, talk: "t2" }); assert.match(JSON.stringify(r.body), /sign-in\?for=/);
  await up(b.tests[1]!.script!);
  const own = await ask("/say", { text: "Send a reminder for INV-0042", person: ada, talk: "t3" }); assert.doesNotMatch(JSON.stringify(own.body), /sign-in\?for=/); assert.equal(own.body.waiting.length, 1); assert.equal(own.body.waiting[0].who, "Ada Moss"); assert.ok(own.body.waiting[0].link);
  const html = await (await fetch(here(own.body.waiting[0].link))).text(), no = await fetch(here(own.body.waiting[0].link), { method: "POST", body: new URLSearchParams({ _as: /name="_as" value="([^"]+)"/.exec(html)![1]!, _yes: "no" }) });
  assert.equal(no.status, 200); assert.equal(count("xero.accounting.invoices.email"), 1);
});
test("somebody writes in Slack: the signature is held, a message sent twice is answered once, in its thread", async () => {
  await up([{ say: "Two are late." }]); inSlack.length = 0;
  const body = JSON.stringify({ type: "event_callback", event_id: "E1", event: { type: "app_mention", user: ada.id, text: "<@UAGENT> what is late?", channel: "C1", ts: "17.1" } }), t = String(Math.floor(Date.now() / 1000)), to = here(on.eventAddress("slack"));
  const send = (key: string, when = t) => fetch(to, { method: "POST", body, headers: { "content-type": "application/json", "x-slack-request-timestamp": when, "x-slack-signature": `v0=${createHmac("sha256", key).update(`v0:${when}:${body}`).digest("hex")}` } });
  assert.equal((await send("other")).status, 401); assert.equal((await send("signs", String(Number(t) - 900))).status, 401); assert.equal(inSlack.length, 0);
  assert.equal((await send("signs")).status, 200); assert.equal((await send("signs")).status, 200);
  await until(() => inSlack.length); assert.deepEqual(Object.fromEntries(inSlack[0]!), { channel: "C1", text: "Two are late.", thread_ts: "17.1" }); assert.equal(inSlack.length, 1);
});
/** Waits for something another part of the program does by itself. */
async function until<T>(what: () => T | undefined | false): Promise<T> { for (let i = 0; i < 200; i++) { const v = what(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error("it did not happen"); }
test("a model somewhere else uses its tools: shown what it may do, held to the same checks, and heard before it answers", async () => {
  await up([]); told.length = 0;
  const shown = (await ask("/agent?person=" + encodeURIComponent(JSON.stringify(ada)))).body; assert.ok(shown.system.length > 100); assert.deepEqual(shown.tools.map((t: any) => t.name).filter((n: string) => b.tools.some((t) => t.name === n)).sort(), b.tools.map((t) => t.name).sort());
  const tool = b.tools.find((t) => !t.steps.some((s) => "call" in s && whole.calls[s.call]?.effect !== "read")) ?? b.tools[0]!;
  const input = Object.fromEntries(Object.entries(tool.input ?? {}).map(([k, f]) => [k, (f as any).type === "number" ? 1 : "INV-0042"]));
  const r = await ask(`/tools/${tool.name}`, { input, talk: "elsewhere", person: ada, said: ["What is owed?"] }); assert.equal(r.code, 200, JSON.stringify(r.body)); assert.equal(typeof r.body.text, "string");
  assert.equal((await ask("/tools/no-such-tool", { input: {}, talk: "elsewhere", person: ada })).body.error, true);
  const may = await ask("/answer", { talk: "elsewhere", person: ada, text: "Two invoices are late." }); assert.equal(may.code, 200); assert.equal(may.body.text, "Two invoices are late.", JSON.stringify(may.body));
  assert.ok(Array.isArray((await ask("/news", { talk: "elsewhere", person: ada })).body.news)); assert.ok((await ask("/runs")).body.runs.length);
});
test("a platform that wants the token of a sign-in under a name of its own gets it there", async () => {
  const to = mkdtempSync(join(tmpdir(), "token-")), facts = { ...whole.facts, xero: { ...whole.facts.xero!, always: [...(whole.facts.xero!.always ?? []), { in: "header", name: "X-Ledger-Access-Token", value: "the token from the exchange, not the client secret" }] } } as typeof whole.facts;
  try {
    for (const f of standing({ ...whole, facts }, { folder: "" }).files) { mkdirSync(dirname(join(to, f.path)), { recursive: true }); writeFileSync(join(to, f.path), f.text); }
    const { signIns } = await import(pathToFileURL(join(to, "sign-ins.mjs")).href), s = signIns({ secret: SECRET, folder: join(to, "data"), address: "http://localhost:8787", env, net }), use = b.platforms.find((p) => p.id === "xero")!;
    who = ada; const { mark, to: page } = s.begin("xero", ada); assert.ok(await s.finish(new URL(page).searchParams.get("state"), mark, "c"));
    const got = await s.logins.get(use, { person: ada.id }); assert.deepEqual(got.auth, { kind: "key", in: "header", name: "X-Ledger-Access-Token" }); assert.equal(got.credential.token, tokenFor(ada.id));
  } finally { rmSync(to, { recursive: true, force: true }); }
});
