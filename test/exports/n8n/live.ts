// A real n8n on this machine with a written agent in it, put there by the agent's own set-up: the practice platforms in place
// of the live ones, a script in place of the model, and somebody who reads Slack and answers.
//   N8N_BIN=/path/to/n8n/bin/n8n N8N_NODE=/path/to/node N8N_HOME=/an/empty/folder
// Nothing leaves this machine: hook.cjs turns every platform's address to the practice one and refuses the rest.
import { spawn, type ChildProcess } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import type { Test } from "../../../src/blueprint/types.ts";
import { n8n } from "../../../src/exports/n8n/index.ts";
import { alwaysOf } from "../../../src/exports/service/always.ts";
import { tokenFor, type Practice } from "../../../src/practice/index.ts";
import { scripted } from "../../../src/runtime/model.ts";
import type { Whole } from "../../../src/exports/types.ts";

const { N8N_BIN = "", N8N_NODE = process.execPath, N8N_HOME = "" } = process.env;
if (!N8N_BIN || !N8N_HOME) { console.error("Set N8N_BIN and N8N_HOME."); process.exit(1); }
export const HOME = N8N_HOME, URL_ = "http://127.0.0.1:5698", CHANNEL = "C0CREDITMG", SIGNING = "practice-signing-key", CALLER = "practice-caller", log = (x: string) => { console.log(x); };
const PORT = 5698, HERE = 5801, SIGN = 5803, KEY = "practice-key", SECRET = "practice-secret-practice-secret-practice", placeOf = (name: string) => join(N8N_HOME, "written", name);
mkdirSync(N8N_HOME, { recursive: true });

export interface Now { practice: Practice; url: string; test: Test; script: ReturnType<typeof scripted>; /** What thinking steps give back, which may come between the turns of a conversation. */ gives?: ReturnType<typeof scripted>; said: string[]; /** How often the second reader was asked. */ judged?: number; asked: { text: string; to?: string; yes?: string; no?: string }[]; /** What whoever reads that channel answers. Absent: as the test says, whichever channel it is. */ reads?(to: string): "yes" | "no" | undefined; /** Links to the page where a flow's question is answered, with the message. */ questions: { text: string; link: string }[]; sent: { method: string; path: string; query: Record<string, string>; body: any; status?: number }[]; results: Record<string, unknown>; system?: string; told: unknown[]; systems: string[]; /** The last thing said to the model, each time. */ heard?: string[] }
/** What is going on, for whoever stands in for the platforms, the model and the people. */
export const stage: { now?: Now } = {};
export const me = (t: Test) => (t.person as any) ?? { id: "jo.hale", name: "Jo Hale", email: "jo.hale@brightwater.example" };
export const until = async (what: string, ok: () => Promise<boolean>, most = 300_000) => { const end = Date.now() + most; while (!(await ok().catch(() => false))) { if (Date.now() > end) throw new Error(`${what} took longer than ${most / 1000} seconds`); await new Promise((d) => setTimeout(d, 500)); } };

/** Somebody writes to it in Slack, which Slack passes on with its signature. */
export async function write(hook: string, user: string, text: string, channel: string, n = 0): Promise<void> {
  const ts = `${1781514000 + (sent += 1)}.000100`, body = JSON.stringify({ type: "event_callback", event_id: `Ev${Date.now()}${n}`, team_id: "T0BRAMWELL", event: { type: "message", channel_type: "im", channel, user, text, ts, event_ts: ts } });
  const at = String(Math.floor(Date.now() / 1000)), sign = `v0=${createHmac("sha256", "practice").update(`v0:${at}:${body}`).digest("hex")}`;
  const post = () => fetch(`${URL_}/webhook/${hook}/webhook`, { method: "POST", headers: { "content-type": "application/json", "x-slack-request-timestamp": at, "x-slack-signature": sign }, body });
  // n8n starts to listen a moment after it says a workflow is published.
  let r = await post(); await until("listening", async () => r.status !== 404 || (r = await post()).status !== 404, 60_000).catch(() => {});
  if (!r.ok) throw new Error(`the message was not taken: ${r.status} ${(await r.text()).slice(0, 300)}`);
}
let sent = 0;

/** `still`: the day of the tests in place of today, which is `day`. Runs that wait need a clock that goes. `edit`: a last change to a workflow. */
export async function live(whole: Whole, o: { still: boolean; day?: string; settings?: Record<string, unknown>; edit?(path: string, text: string): string }, run: (on: { api(path: string, body?: unknown): Promise<any>; out: string }) => Promise<boolean>): Promise<void> {
const b = whole.blueprint, out = placeOf(b.name), DAY = `${o.day ?? "2026-06-15"}T09:00:00Z`;
// ---- what is written, with the day of the test in place of today
const written = await n8n.write(whole);
const ids = existsSync(join(out, "n8n-ids.json")) ? readFileSync(join(out, "n8n-ids.json"), "utf8") : undefined;
rmSync(out, { recursive: true, force: true });
for (const f of written.files) {
  let { text } = f;
  if (f.path.startsWith("workflows/")) {
    const w = JSON.parse(text);
    if (o.still) for (const n of w.nodes) if (n.parameters.jsCode) n.parameters.jsCode = n.parameters.jsCode.replace(/new Date\(\)/g, `new Date("${DAY}")`).replace(/Date\.now\(\)/g, `Date.parse("${DAY}")`).replace(`?? new Date(Date.parse("${DAY}") +`, "?? new Date(Date.now() +")
      // n8n waits by the real clock, so a question stands as long from now as the rule gives from the day of the test.
      .replace("until: ask.until ??", `until: ask.until ? new Date(Date.parse(ask.until) + ${Date.now() - Date.parse(DAY)}).toISOString() :`);
    if (f.path.endsWith("settings.json")) for (const a of w.nodes.flatMap((n: any) => n.parameters.assignments?.assignments ?? [])) { if (a.name.startsWith("setting.asked.")) a.value = CHANNEL; if (a.name === "setting.sign_in_service") a.value = `http://127.0.0.1:${SIGN}`; if (o.settings && a.name in o.settings) a.value = o.settings[a.name]; }
    text = JSON.stringify(w); if (o.edit) text = o.edit(f.path, text);
  }
  mkdirSync(dirname(join(out, f.path)), { recursive: true }); writeFileSync(join(out, f.path), text);
}
if (ids) writeFileSync(join(out, "n8n-ids.json"), ids);

// ---- the model, Slack where people write, and the practice platforms
const read = async (q: IncomingMessage) => { let s = ""; for await (const c of q) s += c; return s; };
const json = (r: ServerResponse, v: unknown, status = 200) => { r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v)); };
async function model(q: IncomingMessage, r: ServerResponse) {
  const body = JSON.parse(await read(q)), t = stage.now!, last = body.messages.at(-1);
  // The second reader, who is asked of each rule that is a sentence: here it finds them all kept, and is counted.
  const asks = typeof last.content === "string" ? last.content : last.content.map((x: any) => x.text ?? "").join("\n");
  if (asks.startsWith("You check one thing against rules.")) {
    t.judged = (t.judged ?? 0) + 1; const ids = [...asks.split("The thing:")[0]!.matchAll(/^([\w-]+): /gm)].map((m) => m[1]!);
    return json(r, { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [{ type: "text", text: JSON.stringify(ids.map((id) => ({ id, found: "kept", why: "It is." }))) }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
  }
  t.system = typeof body.system === "string" ? body.system : body.system?.map((x: any) => x.text).join("\n");
  const uses = new Map(body.messages.flatMap((m: any) => (Array.isArray(m.content) ? m.content.filter((c: any) => c.type === "tool_use").map((c: any) => [c.id, c.name]) : [])));
  for (const c of Array.isArray(last.content) ? last.content : []) if (c.type === "tool_result") {
    const text = typeof c.content === "string" ? c.content : c.content.map((x: any) => x.text).join(""); t.told.push(text);
    let v: any = text; try { v = JSON.parse(text); } catch { /* words */ }
    if (Array.isArray(v) && v.length === 1) [v] = v;
    // What was not done has no result, here as in the engine's own runs.
    if (v?.["not done"] === undefined) t.results[String(uses.get(c.tool_use_id))] = v?.result ?? v;
  }
  t.systems.push(t.system ?? ""); (t.heard ??= []).push(typeof last.content === "string" ? last.content : last.content.map((x: any) => x.text ?? "").join("\n"));
  // Fields are given back through a tool that n8n adds for them.
  const format = body.tools?.find((x: any) => x.name === "format_final_json_response"), thinks = format || /Answer with JSON only/.test(t.heard.at(-1)!), from = t.gives && (thinks || !t.script.left().length) ? t.gives : t.script, a = await from.turn({ results: t.results, ...(from === t.gives ? { gives: { fields: {} } } : {}) } as never, () => {});
  if (format && a.content[0]?.type === "text") { const give = JSON.parse(a.content[0].text); a.content = [{ type: "tool_use", id: "use_format", name: format.name, input: format.input_schema.properties?.output ? { output: give } : give } as never]; a.stop = "tool_use"; }
  json(r, { id: "msg_1", type: "message", role: "assistant", model: body.model, content: a.content, stop_reason: a.stop, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
}
async function slack(q: IncomingMessage, r: ServerResponse, path: string): Promise<boolean> {
  const t = stage.now!, p = t.practice as unknown as { me?: unknown }; void p;
  if (path.endsWith("/users.info")) { const id = new URL(q.url!, "http://x").searchParams.get("user") ?? new URLSearchParams(await read(q)).get("user"), who = [me(t.test), ...Object.values(t.test.people ?? {})].find((x: any) => x?.id === id) as any; json(r, { ok: true, user: { id, name: who?.name, real_name: who?.name, profile: { real_name: who?.name, email: who?.email } } }); return true; }
  return false;
}
const server = createServer(async (q, r) => {
  try {
    const now = stage.now, url = new URL(q.url ?? "/", "http://x"), name = url.pathname.split("/")[1]!;
    if (!now) return json(r, { ok: false, error: "no test is running" }, 503);
    if (name === "anthropic") return await model(q, r);
    if (name === "slack" && await slack(q, r, url.pathname)) return;
    let text = await read(q);
    let body: any; try { body = text ? JSON.parse(text) : undefined; } catch { body = Object.fromEntries(new URLSearchParams(text)); }
    if (name === "slack" && url.pathname.endsWith("/chat.postMessage")) {
      const links = [...JSON.stringify(body).matchAll(/http:\/\/127\.0\.0\.1:5698\/webhook-waiting\/[^"\\|> ]+/g)].map((m) => m[0].replaceAll("&amp;", "&"));
      if (links.length) { now.asked.push({ text: JSON.stringify(body.blocks ?? body.text), to: String(body.channel), ...(links.find((l) => /approved=true/.test(l)) ? { yes: links.find((l) => /approved=true/.test(l))! } : {}), ...(links.find((l) => /approved=false/.test(l)) ? { no: links.find((l) => /approved=false/.test(l))! } : {}) }); setTimeout(answer, 1500, now, now.asked.at(-1)); return json(r, { ok: true, channel: body.channel, ts: "1.2", message: { text: "" } }); }
      const page = /http:\/\/127\.0\.0\.1:5698\/webhook\/[\w-]+\/answer\?q=\w+/.exec(String(body.text)); if (page) { now.questions.push({ text: body.text, link: page[0] }); return json(r, { ok: true, channel: body.channel, ts: "1.4", message: { text: "" } }); }
      if (String(body.channel).startsWith("D")) { now.said.push(body.text); return json(r, { ok: true, channel: body.channel, ts: "1.3", message: { text: body.text } }); }
    }
    // Slack is only where people are asked, and none of the platforms the agent works in.
    if (name === "slack" && !now.practice.platforms.includes("slack")) return json(r, { ok: true, channel: body?.channel, ts: "1.5", message: { text: "" } });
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
  const said = t.reads ? t.reads(a?.to ?? "") : t.test.approve === "wait" ? undefined : t.test.approve === "no" ? "no" : "yes";
  if (!a || !said) return;
  await fetch(a[said] ?? "", { headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15" } }).catch(() => {});
}

// ---- n8n and the sign-in service
const children: ChildProcess[] = [], stop = () => { for (const c of children) c.kill("SIGTERM"); };
process.on("exit", stop); process.on("SIGINT", () => process.exit(1)); process.on("SIGTERM", () => process.exit(1));
const hook = join(import.meta.dirname, "hook.cjs"), HOSTS = JSON.stringify({ "api.anthropic.com": `http://127.0.0.1:${HERE}/anthropic`, "slack.com": `http://127.0.0.1:${HERE}/slack`, ...Object.fromEntries(b.platforms.map((u) => [new URL(whole.platforms[u.id]!.host.replace(/^(?!https?:)/, "https://").replace(/\{\+?[^{}]+\}/g, "x")).host.replace(/^x\./, "*."), `http://127.0.0.1:${HERE}/${u.alias ?? u.id}`])) });
const base = { PATH: process.env.PATH ?? "", HOME: N8N_HOME, PATCHBAY_HOSTS: HOSTS, PATCHBAY_LOG: join(N8N_HOME, "refused.log") };
const start = (name: string, bin: string, args: string[], env: Record<string, string>) => { const c = spawn("nice", ["-n", "10", bin, ...args], { env: { ...base, ...env }, stdio: ["ignore", "pipe", "pipe"] }); children.push(c); for (const s of [c.stdout!, c.stderr!]) s.on("data", (d) => appendFileSync(join(N8N_HOME, `${name}.log`), d)); return c; };

// Sign-ins as the service keeps them, for everybody in the tests.
const derive = (of: string) => Buffer.from(hkdfSync("sha256", SECRET, "", of, 32));
const seal = (value: unknown, line: string) => { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", derive("sign-ins"), iv).setAAD(Buffer.from(line)); return [iv, Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]), c.getAuthTag()].map((x) => x.toString("base64")).join("."); };
const people = [...new Set(b.tests.map((t) => me(t).id as string))], kept = Object.fromEntries(b.platforms.flatMap((u) => [...people.map((id) => [`person:${id}`, tokenFor(id)]), ["alone", tokenFor()]].map(([who, token]) => { const line = createHmac("sha256", derive("links")).update(`${u.alias ?? u.id}\n${who}`).digest("hex"); return [line, seal({ token, forever: true, always: Object.fromEntries(alwaysOf(whole.facts[u.id], "https://nowhere.example").map((h) => [h.name.toLowerCase(), "1"])) }, line)]; })));
writeFileSync(join(N8N_HOME, "sign-ins.json"), JSON.stringify(kept));
// What its own list of settings leaves empty: the client of each app, and the names that stand in the addresses.
const asks = Object.fromEntries([...(written.files.find((f) => f.path === "sign-in/.env.example")?.text ?? "").matchAll(/^([A-Z0-9_]+)=$/gm)].map((m) => [m[1]!, "practice"]).filter(([k]) => !/^(KEY|SECRET)$/.test(k!)));
start("sign-in", process.execPath, ["--require", hook, join(out, "sign-in/server.mjs")], { KEY, SECRET, ADDRESS: `http://127.0.0.1:${SIGN}`, PORT: String(SIGN), DATA: join(N8N_HOME, "sign-ins.json"), ...asks });
if (await fetch(`${URL_}/healthz`).then(() => true, () => false)) { log(`something is already listening on ${PORT}`); process.exit(1); }
// What a run that was stopped left behind is no part of this one.
const database = join(N8N_HOME, ".n8n/database.sqlite");
if (existsSync(database)) {
  const db = new DatabaseSync(database), tables = db.prepare("select name from sqlite_master where type = 'table' and name like 'data_table_user_%'").all().map((x) => String(x.name));
  for (const t of tables) db.exec(`delete from "${t}"`);
  db.exec("update execution_entity set status = 'canceled', stoppedAt = datetime('now'), waitTill = null where status in ('waiting', 'running', 'new')"); db.close();
}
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
  for (const [name, type, data] of [["Anthropic", "anthropicApi", { apiKey: "practice", header: false }], ["Slack", "slackApi", { accessToken: tokenFor(), signatureSecret: "practice", notice: "" }], ["Sign-in service", "httpHeaderAuth", { name: "x-key", value: KEY }], ["Key for the agent's address", "httpHeaderAuth", { name: "x-key", value: CALLER }], ["Xero signing key", "crypto", { hmacSecret: SIGNING }], ["Twilio", "twilioApi", { authType: "authToken", accountSid: "practice", authToken: tokenFor() }], ["Microsoft Teams", "microsoftTeamsOAuth2Api", { clientId: "practice", clientSecret: "practice", oauthTokenData: { access_token: tokenFor(), token_type: "Bearer" } }]] as const) if (!there.some((c) => c.name === name)) await api("/credentials", { name, type, data });
  const set = start("set-up", process.execPath, [join(out, "set-up.mjs")], { N8N_URL: URL_, N8N_API_KEY: apiKey }), code = await new Promise((d) => set.on("exit", d));
  log(`its own set-up ended with ${code}`);
  if (code) throw new Error(readFileSync(join(N8N_HOME, "set-up.log"), "utf8").slice(-1500));

  process.exitCode = await run({ api, out }) ? 0 : 1;
} catch (e) { log(`stopped: ${(e as Error).message}`); process.exitCode = 1; } finally {
  // n8n takes a while to close, and the next run needs its port and its data.
  stop(); server.close(); await Promise.race([Promise.all(children.filter((c) => c.exitCode === null && c.signalCode === null).map((c) => new Promise((d) => c.once("exit", d)))), new Promise((d) => setTimeout(d, 60_000))]);
  for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill("SIGKILL");
  process.exit();
}
}
