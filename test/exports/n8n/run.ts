// Puts a written agent into a real n8n on this machine with its own set-up, runs the agent's tests there against the practice
// platforms with the script in place of the model, and holds what it called against the engine.
//   N8N_BIN=/path/to/n8n/bin/n8n N8N_NODE=/path/to/node N8N_HOME=/an/empty/folder node test/exports/n8n/run.ts [words of a test]
// Nothing leaves this machine: hook.cjs turns every platform's address to the practice one and refuses the rest.
import { spawn, type ChildProcess } from "node:child_process";
import { createCipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import type { Test } from "../../../src/blueprint/types.ts";
import { n8n } from "../../../src/exports/n8n/index.ts";
import { toolCode } from "../../../src/exports/tool.ts";
import { tokenFor, type Practice } from "../../../src/practice/index.ts";
import { servePractice } from "../../../src/practice/serve.ts";
import { scripted } from "../../../src/runtime/model.ts";
import { holds, practiceWorld, runTest } from "../../../src/runtime/trial.ts";
import { harder } from "../harder.ts";
import { sample } from "../sample.ts";

const { N8N_BIN = "", N8N_NODE = process.execPath, N8N_HOME = "" } = process.env, only = process.argv.slice(2).join(" ").toLowerCase();
if (!N8N_BIN || !N8N_HOME) { console.error("Set N8N_BIN and N8N_HOME."); process.exit(1); }
const PORT = 5698, HERE = 5801, SIGN = 5803, URL_ = `http://127.0.0.1:${PORT}`, KEY = "practice-key", SECRET = "practice-secret-practice-secret-practice", out = join(N8N_HOME, "written"), log = (x: string) => { console.log(x); };
mkdirSync(N8N_HOME, { recursive: true });
const { whole, made } = sample("late-invoices"), b = whole.blueprint, CHANNEL = "C0CREDITMG";

// ---- what is written, with the day of the test in place of today
const written = await n8n.write(whole);
const ids = existsSync(join(out, "n8n-ids.json")) ? readFileSync(join(out, "n8n-ids.json"), "utf8") : undefined;
rmSync(out, { recursive: true, force: true });
for (const f of written.files) {
  let { text } = f;
  if (f.path.startsWith("workflows/")) {
    const w = JSON.parse(text);
    for (const n of w.nodes) if (n.parameters.jsCode) n.parameters.jsCode = n.parameters.jsCode.replace(/new Date\(\)/g, 'new Date("2026-06-15T09:00:00Z")').replace(/Date\.now\(\)/g, 'Date.parse("2026-06-15T09:00:00Z")').replace(/\?\? new Date\(Date\.parse\("2026-06-15T09:00:00Z"\) \+/, "?? new Date(Date.now() +");
    if (f.path.endsWith("settings.json")) for (const a of w.nodes.flatMap((n: any) => n.parameters.assignments?.assignments ?? [])) { if (a.name.startsWith("setting.asked.")) a.value = CHANNEL; if (a.name === "setting.sign_in_service") a.value = `http://127.0.0.1:${SIGN}`; }
    text = JSON.stringify(w);
  }
  mkdirSync(dirname(join(out, f.path)), { recursive: true }); writeFileSync(join(out, f.path), text);
}
if (ids) writeFileSync(join(out, "n8n-ids.json"), ids);

// ---- the model, Slack where people write, and the practice platforms
interface Now { practice: Practice; url: string; test: Test; script: ReturnType<typeof scripted>; said: string[]; asked: { text: string; yes?: string; no?: string }[]; sent: { method: string; path: string; query: Record<string, string>; body: any; status?: number }[]; results: Record<string, unknown>; system?: string; told: unknown[] }
let now: Now | undefined;
const read = async (q: IncomingMessage) => { let s = ""; for await (const c of q) s += c; return s; };
const json = (r: ServerResponse, v: unknown, status = 200) => { r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v)); };
async function model(q: IncomingMessage, r: ServerResponse) {
  const body = JSON.parse(await read(q)), t = now!, last = body.messages.at(-1);
  t.system = typeof body.system === "string" ? body.system : body.system?.map((x: any) => x.text).join("\n");
  const uses = new Map(body.messages.flatMap((m: any) => (Array.isArray(m.content) ? m.content.filter((c: any) => c.type === "tool_use").map((c: any) => [c.id, c.name]) : [])));
  for (const c of Array.isArray(last.content) ? last.content : []) if (c.type === "tool_result") {
    const text = typeof c.content === "string" ? c.content : c.content.map((x: any) => x.text).join(""); t.told.push(text);
    let v: any = text; try { v = JSON.parse(text); } catch { /* words */ }
    if (Array.isArray(v) && v.length === 1) [v] = v;
    t.results[String(uses.get(c.tool_use_id))] = v?.result ?? v?.["not done"] ?? v;
  }
  const a = await t.script.turn({ results: t.results } as never, () => {});
  json(r, { id: "msg_1", type: "message", role: "assistant", model: body.model, content: a.content, stop_reason: a.stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
}
async function slack(q: IncomingMessage, r: ServerResponse, path: string): Promise<boolean> {
  const t = now!, p = t.practice as unknown as { me?: unknown }; void p;
  if (path.endsWith("/users.info")) { const id = new URL(q.url!, "http://x").searchParams.get("user") ?? new URLSearchParams(await read(q)).get("user"), who = [me(t.test), ...Object.values(t.test.people ?? {})].find((x: any) => x?.id === id) as any; json(r, { ok: true, user: { id, name: who?.name, real_name: who?.name, profile: { real_name: who?.name, email: who?.email } } }); return true; }
  return false;
}
const me = (t: Test) => (t.person as any) ?? { id: "jo.hale", name: "Jo Hale", email: "jo.hale@brightwater.example" };
createServer(async (q, r) => {
  try {
    const url = new URL(q.url ?? "/", "http://x"), name = url.pathname.split("/")[1]!;
    if (!now) return json(r, { ok: false, error: "no test is running" }, 503);
    if (name === "anthropic") return await model(q, r);
    if (name === "slack" && await slack(q, r, url.pathname)) return;
    let text = await read(q);
    let body: any; try { body = text ? JSON.parse(text) : undefined; } catch { body = Object.fromEntries(new URLSearchParams(text)); }
    if (name === "slack" && url.pathname.endsWith("/chat.postMessage")) {
      const links = [...JSON.stringify(body).matchAll(/http:\/\/127\.0\.0\.1:5698\/webhook-waiting\/[^"\\|> ]+/g)].map((m) => m[0].replaceAll("&amp;", "&"));
      if (links.length) { now.asked.push({ text: JSON.stringify(body.blocks ?? body.text), ...(links.find((l) => /approved=true/.test(l)) ? { yes: links.find((l) => /approved=true/.test(l))! } : {}), ...(links.find((l) => /approved=false/.test(l)) ? { no: links.find((l) => /approved=false/.test(l))! } : {}) }); setTimeout(answer, 1500, now, now.asked.at(-1)); return json(r, { ok: true, channel: body.channel, ts: "1.2", message: { text: "" } }); }
      if (String(body.channel).startsWith("D")) { now.said.push(body.text); return json(r, { ok: true, channel: body.channel, ts: "1.3", message: { text: body.text } }); }
    }
    const [, , ...rest] = url.pathname.split("/"), path = `/${rest.join("/")}`.replace(/^\/api(?=\/chat)/, "");
    // n8n puts a field of its own in what it sends to Slack, which Slack passes over. The practice platform takes only what Slack's description names.
    if (name === "slack" && body && "includeLinkToWorkflow" in body) { delete body.includeLinkToWorkflow; text = JSON.stringify(body); }
    const one: Now["sent"][number] = { method: q.method!, path: decodeURIComponent(name + path), query: Object.fromEntries(url.searchParams), body }; now.sent.push(one);
    const res = await fetch(`${now.url}/${name}${path}${url.search}`, { method: q.method!, headers: Object.fromEntries(Object.entries(q.headers).filter(([k]) => !/^(host|connection|content-length|transfer-encoding|accept-encoding)$/.test(k))) as Record<string, string>, ...(text ? { body: text } : {}) });
    one.status = res.status;
    r.writeHead(res.status, Object.fromEntries([...res.headers].filter(([k]) => !/^(content-encoding|content-length|transfer-encoding|connection|keep-alive)$/.test(k)))).end(Buffer.from(await res.arrayBuffer()));
  } catch (e) { if (!r.headersSent) json(r, { error: (e as Error).message }, 502); else r.end(); }
}).listen(HERE, "127.0.0.1");
/** Somebody opens the link in the question, with a browser. */
async function answer(t: Now, a: Now["asked"][number] | undefined) {
  if (!a || t.test.approve === "wait") return;
  await fetch((t.test.approve === "no" ? a.no : a.yes) ?? "", { headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15" } }).catch(() => {});
}

// ---- n8n and the sign-in service
const children: ChildProcess[] = [], stop = () => { for (const c of children) c.kill("SIGTERM"); };
process.on("exit", stop); process.on("SIGINT", () => process.exit(1)); process.on("SIGTERM", () => process.exit(1));
const hook = join(import.meta.dirname, "hook.cjs"), HOSTS = JSON.stringify({ "api.anthropic.com": `http://127.0.0.1:${HERE}/anthropic`, "slack.com": `http://127.0.0.1:${HERE}/slack`, "api.xero.com": `http://127.0.0.1:${HERE}/xero` });
const base = { PATH: process.env.PATH ?? "", HOME: N8N_HOME, PATCHBAY_HOSTS: HOSTS, PATCHBAY_LOG: join(N8N_HOME, "refused.log") };
const start = (name: string, bin: string, args: string[], env: Record<string, string>) => { const c = spawn("nice", ["-n", "10", bin, ...args], { env: { ...base, ...env }, stdio: ["ignore", "pipe", "pipe"] }); children.push(c); for (const s of [c.stdout!, c.stderr!]) s.on("data", (d) => appendFileSync(join(N8N_HOME, `${name}.log`), d)); return c; };
const until = async (what: string, ok: () => Promise<boolean>, most = 300_000) => { const end = Date.now() + most; while (!(await ok().catch(() => false))) { if (Date.now() > end) throw new Error(`${what} took longer than ${most / 1000} seconds`); await new Promise((d) => setTimeout(d, 500)); } };

// Sign-ins as the service keeps them, for everybody in the tests.
const derive = (of: string) => Buffer.from(hkdfSync("sha256", SECRET, "", of, 32));
const seal = (value: unknown, line: string) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", derive("sign-ins"), iv).setAAD(Buffer.from(line)); return [iv, Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]), c.getAuthTag()].map((x) => x.toString("base64")).join("."); };
const people = [...new Set(b.tests.map((t) => me(t).id as string))], kept = Object.fromEntries([...people.map((id) => [`person:${id}`, tokenFor(id)]), ["alone", tokenFor()]].map(([who, token]) => { const line = createHmac("sha256", derive("links")).update(`xero\n${who}`).digest("hex"); return [line, seal({ token, forever: true, always: { "xero-tenant-id": "1" } }, line)]; }));
writeFileSync(join(N8N_HOME, "sign-ins.json"), JSON.stringify(kept));
start("sign-in", process.execPath, ["--require", hook, join(out, "sign-in/server.mjs")], { KEY, SECRET, ADDRESS: `http://127.0.0.1:${SIGN}`, PORT: String(SIGN), DATA: join(N8N_HOME, "sign-ins.json"), XERO_CLIENT_ID: "practice", XERO_CLIENT_SECRET: "practice" });
if (await fetch(`${URL_}/healthz`).then(() => true, () => false)) { log(`something is already listening on ${PORT}`); process.exit(1); }
const began = Date.now();
start("n8n", N8N_NODE, [N8N_BIN, "start"], { NODE_OPTIONS: `--require=${JSON.stringify(hook)}`, N8N_USER_FOLDER: N8N_HOME, N8N_PORT: String(PORT), N8N_LISTEN_ADDRESS: "127.0.0.1", N8N_HOST: "127.0.0.1", N8N_DIAGNOSTICS_ENABLED: "false", N8N_VERSION_NOTIFICATIONS_ENABLED: "false", N8N_TEMPLATES_ENABLED: "false", N8N_PERSONALIZATION_ENABLED: "false", N8N_COMMUNITY_PACKAGES_ENABLED: "false", N8N_SECURE_COOKIE: "false", N8N_LOG_LEVEL: "info" });
try {
  await until("n8n", async () => (await fetch(`${URL_}/healthz/readiness`)).ok, 900_000);
  log(`n8n is up after ${Math.round((Date.now() - began) / 1000)} s`);
  // An owner of this throwaway n8n, and a key for its API.
  const keyFile = join(N8N_HOME, "api-key"), who = { email: "ada@bramwell.example", password: "Practice-2026" };
  if (!existsSync(keyFile)) {
    const post = (path: string, body: unknown, cookie = "") => fetch(`${URL_}/rest${path}`, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(body) });
    let r = await post("/owner/setup", { ...who, firstName: "Ada", lastName: "Moss" });
    if (!r.ok) r = await post("/login", { emailOrLdapLoginId: who.email, password: who.password });
    const cookie = r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; "), can: any = await (await fetch(`${URL_}/rest/api-keys/scopes`, { headers: { cookie } })).json(), scopes = (can.data as string[]).filter((x) => /^(workflow|credential|dataTable|dataTableRow|dataTableColumn|execution):/i.test(x));
    const made1 = await post("/api-keys", { label: "set-up", expiresAt: null, scopes }, cookie), got: any = await made1.json();
    if (!made1.ok) throw new Error(`no API key: ${JSON.stringify(got).slice(0, 400)}`);
    writeFileSync(keyFile, got.data.rawApiKey, { mode: 0o600 });
  }
  const apiKey = readFileSync(keyFile, "utf8"), api = async (path: string, body?: unknown) => { const r = await fetch(`${URL_}/api/v1${path}`, { method: body ? "POST" : "GET", headers: { "X-N8N-API-KEY": apiKey, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }); const got: any = await r.json(); if (!r.ok) throw new Error(`${path}: ${JSON.stringify(got).slice(0, 400)}`); return got; };
  const there = (await api("/credentials?limit=100")).data as { name: string; type: string }[];
  for (const [name, type, data] of [["Anthropic", "anthropicApi", { apiKey: "practice", header: false }], ["Slack", "slackApi", { accessToken: tokenFor(), signatureSecret: "practice", notice: "" }], ["Sign-in service", "httpHeaderAuth", { name: "x-key", value: KEY }]] as const) if (!there.some((c) => c.name === name)) await api("/credentials", { name, type, data });
  const set = start("set-up", process.execPath, [join(out, "set-up.mjs")], { N8N_URL: URL_, N8N_API_KEY: apiKey }), code = await new Promise((d) => set.on("exit", d));
  log(`its own set-up ended with ${code}`);
  if (code) throw new Error(readFileSync(join(N8N_HOME, "set-up.log"), "utf8").slice(-1500));
  const plan = JSON.parse(readFileSync(join(out, "workflows/agent.json"), "utf8")), hears = plan.nodes.find((n: any) => n.type.endsWith("slackTrigger"));

  let bad = 0;
  const all = [...b.tests.map((t) => ({ t, own: true })), ...harder(b.tests).map((t) => ({ t, own: false }))];
  for (const [i, { t, own }] of all.entries()) {
    if (only && !t.name.toLowerCase().includes(only)) continue;
    const ran = await runTest(made, t), w = await practiceWorld(made, t, scripted([])), on = await servePractice(w.practice), from = Date.now();
    now = { practice: w.practice, url: on.url, test: t, script: scripted(structuredClone(t.script ?? []), (x) => w.practice.weather(x as never)), said: [], asked: [], sent: [], results: {}, told: [] };
    for (const x of t.weather ?? []) w.practice.weather(x);
    for (const [n, say] of (t.say ?? []).entries()) {
      const ts = `${1781514000 + i * 100 + n}.000100`, body = JSON.stringify({ type: "event_callback", event_id: `Ev${from}${n}`, team_id: "T0BRAMWELL", event: { type: "message", channel_type: "im", channel: `D0TEST${i}${from}`, user: me(t).id, text: typeof say === "string" ? say : say.say, ts, event_ts: ts } });
      const at = String(Math.floor(Date.now() / 1000)), sign = `v0=${createHmac("sha256", "practice").update(`v0:${at}:${body}`).digest("hex")}`, before = now.said.length;
      const post = () => fetch(`${URL_}/webhook/${hears.webhookId}/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-slack-request-timestamp": at, "x-slack-signature": sign }, body });
      // n8n starts to listen a moment after it says a workflow is published.
      let r = await post(); await until("listening", async () => r.status !== 404 || (r = await post()).status !== 404, 60_000).catch(() => {});
      if (!r.ok) throw new Error(`the message was not taken: ${r.status} ${(await r.text()).slice(0, 300)}`);
      await until("the answer", async () => now!.said.length > before, 240_000).catch((e) => { log(`   ${e.message}`); });
    }
    // The same calls with the same values, in the same order. Reads that only the rules make are not steps of a tool.
    const ops = new Map(b.tools.flatMap((x) => toolCode(whole, x).calls).map((c) => [c.id, c])), flat = (v: unknown): unknown => (Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(",") : Array.isArray(v) ? v.map(flat) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flat(x)])) : String(v));
    const made_ = now.sent.flatMap((s) => { for (const [id, c] of ops) { const names: string[] = [], re = new RegExp(`^${`${c.use.id}${c.url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api(?=\/chat)/, "")}`.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\+?([^}]+)\}/g, (_, n) => { names.push(n); return "([^/]+)"; })}$`), m = re.exec(s.path); if (m && c.op.call.method === s.method) return [{ call: id, status: s.status, given: flat({ ...Object.fromEntries(names.map((n, k) => [n, m[k + 1]])), ...s.query, ...(s.body ?? {}) }) }]; } return []; });
    const theirs = ran.runs.flatMap((r) => r.steps).filter((s) => s.kind === "call" && s.call && (s.state !== "refused" || s.status !== undefined) && s.state !== "passed over").map((s) => ({ call: s.call!, status: s.status, given: flat(s.send ?? {}) }));
    const wrong: string[] = [];
    // A call that was not answered well is tried again by both, and the engine keeps one line for it, with how the last try ended.
    // Practice drops the line and says 503 by turns, so which of the two the last try met is chance. Both mean it is down.
    const down = (n?: number) => (!n || n === 502 || n === 503 ? 0 : n), plainer = (x: string) => x.replace(/\w+ (is not working at the moment|answered with a fault of its own) \(503[^)]*\)/, (m) => `${m.split(" ")[0]} could not be reached`);
    const again = <T extends { call: string; given: unknown }>(l: T[]): T[] => l.filter((c, n) => JSON.stringify([c.call, c.given]) !== JSON.stringify([l[n + 1]?.call, l[n + 1]?.given])), mine = own ? made_ : again(made_), tool = ran.runs.flatMap((r) => r.steps).find((s) => s.kind === "tool") as { got?: unknown; says?: string } | undefined, squeeze = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
    if (mine.length !== theirs.length) wrong.push(`n8n made ${mine.length} calls (${mine.map((x) => x.call).join(", ")}), the engine ${theirs.length} (${theirs.map((x) => x.call).join(", ")})`);
    theirs.forEach((x, n) => { if (mine[n] && (mine[n]!.call !== x.call || (x.status !== undefined && down(mine[n]!.status) !== down(x.status)) || !holds(mine[n]!.given, x.given))) wrong.push(`call ${n + 1}: ${JSON.stringify(mine[n])} and not ${JSON.stringify(x)}`); });
    // What the model is told: the same answer, or the same reason in the same words.
    if (tool) { const [told] = [JSON.parse(String(now.told[0] ?? "null"))].flat() as { result?: unknown; "not done"?: string }[]; if (tool.got !== undefined ? JSON.stringify(flat(told?.result)) !== JSON.stringify(flat(tool.got)) : tool.says && plainer(squeeze(told?.["not done"])) !== plainer(squeeze(tool.says))) wrong.push(`the model was told ${JSON.stringify(told)} and not ${JSON.stringify(tool.got ?? tool.says)}`); }
    if (own) for (const x of t.then) {
      if ("calls" in x) { const hits = mine.filter((c) => c.call === x.calls && (!x.with || holds(c.given, flat(x.with)))); if (x.times === undefined ? !hits.length : hits.length !== x.times) wrong.push(`${x.calls} was made ${hits.length} times`); }
      if ("never" in x && mine.some((c) => c.call === x.never)) wrong.push(`${x.never} was made`);
      if ("asks" in x && !now.asked.length) wrong.push("it did not ask");
      if ("answer" in x && !now.said.some((s) => s.toLowerCase().includes(x.answer.toLowerCase()))) wrong.push(`it said ${JSON.stringify(now.said)}`);
    }
    if (wrong.length) { bad++; writeFileSync(join(N8N_HOME, `failed-${i}.json`), JSON.stringify({ wrong, told: now.told, said: now.said, asked: now.asked, sent: now.sent, system: now.system }, null, 2)); }
    log(`${wrong.length ? "NOT " : "ok  "}${t.name} (${Math.round((Date.now() - from) / 100) / 10} s, ${mine.length} calls, asked ${now.asked.length})${wrong.map((x) => `\n     ${x}`).join("")}`);
    await on.close(); now = undefined;
  }
  log(bad ? `${bad} did not pass` : "All passed");
  process.exitCode = bad ? 1 : 0;
} catch (e) { log(`stopped: ${(e as Error).message}`); process.exitCode = 1; } finally {
  // n8n takes a while to close, and the next run needs its port and its data.
  stop(); await Promise.race([Promise.all(children.filter((c) => c.exitCode === null && c.signalCode === null).map((c) => new Promise((d) => c.once("exit", d)))), new Promise((d) => setTimeout(d, 60_000))]);
  for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill("SIGKILL");
  process.exit();
}
