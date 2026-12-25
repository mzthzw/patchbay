// The agent, standing by itself. Whatever people meet it through (a workflow, a voice platform, a chat, another agent) asks
// here for its tools, and here every rule, limit, question and sign-in is held. It needs Node 22 or later and nothing else.
//
//   POST /tools/<name>        one tool: { input, person, talk, said }. Gives { text }, and { waiting } or { sign_in } where it waits
//   POST /answer              what is about to be said: { text, person, talk }. Gives { text } to say, or { again } with why not.
//                             With ?last=1 it is the end of what was asked, and { text } is what may be said
//   POST /starts/<key>        something that begins by itself: { event }. Gives { text } to begin with, { done } or { stop }
//                             With ?later=1 it answers at once, and says it failed the way it says everything that did
//   POST /say                 the whole conversation, with a model of its own: { text, person, talk }. Needs MODEL_KEY
//   GET  /agent               what a model is told, and its tools
//   POST /mcp                 the same tools for a program that speaks MCP
//   POST /events/...          a platform says that something happened
//   GET  /ask/<id>            a question, and its answer; GET /sign-in, where a person signs in to a platform
//   GET  /waiting, /runs      what waits for somebody, and the record of what was done
//   GET  /asked/<id>          what somebody asked, or what began by itself: the address in ASKED is told the id and nothing else
//   GET  /told/<id>           a question, a failure or a start that was missed: the address in TELL is told the id and nothing else
//   GET  /health              whether it is up
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { engine, modelOf, standing, written } from "./agent.mjs";
import { closed, lets, over, page, question, safe, signIn } from "./pages.mjs";
import { people } from "./people.mjs";
import { same, signIns, uses } from "./sign-ins.mjs";

const { Busy, NotTheirs, TooLate, happened, begun, straight, startsOf, folderStore } = engine;
class Wrong extends Error { constructor(code, says) { super(says); this.code = code; } }

export async function serve({ env = process.env, line, net, clock = true } = {}) {
  const need = (name) => { if (!env[name]) throw new Error(`${name} is not set. See .env.example.`); return env[name]; };
  const KEY = need("KEY"), secret = need("SECRET"), address = need("ADDRESS").replace(/\/$/, ""), port = Number(env.PORT ?? 8787), host = env.HOST || "127.0.0.1", folder = resolve(env.DATA || join(import.meta.dirname, "data"));
  if (secret.length < 32 || KEY.length < 32) throw new Error("KEY and SECRET have to be 32 characters or more, made at random.");
  if (!/^https:/.test(address) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(address)) throw new Error("ADDRESS has to begin with https:// unless it is this machine.");
  const b = written.blueprint, store = folderStore(join(folder, "kept")), model = await modelOf(b, env), alone = model.name !== "none";
  const gate = signIns({ secret, folder, address, env, ...(net ? { net } : {}) }), who = people({ address, title: b.title, sign: gate.sign, open: gate.open, store, env, ...(net ? { net } : {}) });
  const settings = Object.fromEntries(Object.entries(b.settings ?? {}).flatMap(([k, s]) => { const v = env[`SETTING_${k.replace(/\W+/g, "_").toUpperCase()}`]; return v === undefined || v === "" ? [] : [[k, /number|whole|money/.test(s.type ?? "") ? Number(v) : v]]; }));

  // ---- telling people
  const askLink = (id, person) => `${address}/ask/${id}${person ? `?as=${gate.sign({ kind: "ask", id, person, until: Date.now() + 30 * 86_400_000 })}` : ""}`;
  /** Everybody whose yes would do, where they are known by name. */
  const knownAs = (label) => (written.groups[label] ?? (/@/.test(label) ? label.split(" or ") : [])).map((x) => ({ id: x, name: x, ...(x.includes("@") ? { email: x } : {}) }));
  const talkers = new Map(), inTalk = (talk, person) => { if (person) { talkers.delete(talk); talkers.set(talk, person); if (talkers.size > 5000) talkers.delete(talkers.keys().next().value); } };
  const out = (o) => {
    if (o.type === "waiting") { const w = o.waiting, me = talkers.get(w.conversation), to = me?.name === w.who ? [me] : knownAs(w.who); return void news({ kind: "question", id: w.id, talk: w.conversation ?? "", says: w.says, who: w.who, asker: w.asker, ...(w.until ? { until: w.until } : {}), link: askLink(w.id), people: to.map((p) => ({ ...p, link: askLink(w.id, p) })) }); }
    if (o.type === "run" && o.run.state === "failed" && !o.step) return void news({ kind: "failed", run: o.run.id, says: o.run.says, start: o.run.start.says });
  };
  const post = async (to, body) => { const r = await fetch(to, { method: "POST", redirect: "error", signal: AbortSignal.timeout(170_000), headers: { "content-type": "application/json", ...(env.TELL_KEY ? { "x-key": env.TELL_KEY } : {}) }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`it answered ${r.status}`); return r; };
  const DAY = 86_400, keep = async (kind, value, days = 1) => { const id = randomUUID(); await store.set(`${kind}/${id}`, value, { if: null, keep: days * DAY }); return id; }, kept = async (kind, id) => (/^[\w-]{36}$/.test(id ?? "") ? (await store.get(`${kind}/${id}`))?.value : undefined);
  /** Whoever is told gets an id, and asks for the rest with the key: an address that others may know gives nothing away and takes no lies. */
  async function news(what) {
    if (!what.people?.length) what.people = String(env.NEWS_TO ?? "").split(",").map((x) => x.trim()).filter((x) => /^\S+@\S+$/.test(x)).map((email) => { const p = { id: email, name: email, email }; return { ...p, ...(what.kind === "question" ? { link: askLink(what.id, p) } : {}) }; });
    const title = { question: `${b.title} has a question`, failed: `${b.title} could not finish something`, missed: `${b.title} did not begin something`, settled: `${b.title}: ${what.answer === "yes" ? "somebody said yes" : "somebody said no"}` }[what.kind] ?? b.title, slackTalk = what.kind === "question" && talkers.get(what.talk)?.id, plain = (p) => [what.says, ...(p.link ? [`Answer it here: ${p.link}`] : [])].join("\n");
    // Whoever is known in Slack hears it there, from the app itself. Somebody who asked there has the link in the answer already.
    if (env.SLACK_BOT_TOKEN && what.kind !== "settled") for (const p of what.people) try {
      const id = /^[UW][A-Z0-9]{6,}$/.test(p.id) ? p.id : p.email ? (await slackSays("users.lookupByEmail", { email: p.email }).catch(() => undefined))?.user?.id : undefined; if (!id) continue;
      if (!(id === slackTalk && what.talk.startsWith("slack/"))) await slackSays("chat.postMessage", { channel: id, text: `*${title}*\n${plain(p)}`.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]), unfurl_links: "false" }); p.told = "slack";
    } catch (e) { console.error(new Date().toISOString(), `${p.name} could not be written to in Slack: ${e.message}`); }
    Object.assign(what, { title, people: what.people.map((p) => ({ ...p, html: `<p>${safe(what.says).replaceAll("\n", "<br>")}</p>${p.link ? `<p><a href="${safe(p.link)}">Answer it here</a></p>` : ""}` })) });
    if (!env.TELL) return void console.log(new Date().toISOString(), what.kind, what.says, what.kind === "question" ? `${what.who}: ${address}/ask/${what.id}` : "");
    try { await post(env.TELL, { id: await keep("told", { agent: b.title, ...what }, 30), kind: what.kind }); }
    catch (e) { console.error(new Date().toISOString(), `nobody could be told of "${what.says}": ${e.message}`); }
  }
  // ---- where another program holds the conversation
  const head = `You are ${b.title}. ${b.job}\n\n${b.instructions.trim()}`;
  /**
   * Tells it that there is something to answer, and waits until the answer is handed to /answer. The id is the word for this one
   * turn: tools are used by it as the person who asked, and it is worth nothing once the turn is over. What a model still knows
   * of an earlier turn in the same conversation, from somebody else, opens nothing.
   */
  const passing = new Map(), ends = new Map(), LONG = 15 * 60_000;
  async function pass(o) {
    if (!env.ASKED) throw new Wrong(409, "It has no model of its own and nobody to pass this to: set MODEL_KEY or ASKED.");
    const turn = (passing.get(o.talk) ?? Promise.resolve()).then(async () => {
      const id = await keep("asked", o); inTalk(o.talk, o.person);
      let timer; const answer = new Promise((done, no) => { ends.set(id, done); timer = setTimeout(() => no(new Wrong(504, "No answer came within 15 minutes.")), LONG); });
      answer.catch(() => {});
      try { await post(env.ASKED, { id }); return await answer; } finally { clearTimeout(timer); ends.delete(id); await store.delete(`asked/${id}`); }
    });
    const quiet = turn.catch(() => {}); passing.set(o.talk, quiet); void quiet.then(() => { if (passing.get(o.talk) === quiet) passing.delete(o.talk); });
    return turn;
  }
  const agent = await standing({ logins: gate.logins, store, model, tell: out, settings, env, ...(line ? { line } : {}) });
  // What begins by itself, and has something to be thought about, goes the same way.
  if (!alone) agent.begin = async (o) => {
    const talk = `start/${randomUUID()}`, r = await agent.begun({ ...o, talk }); if (r.stop) return { text: r.stop, waiting: [], parts: [], run: undefined };
    return { text: await pass({ talk, text: r.text, start: o.start.says, ...(o.event !== undefined ? { event: o.event } : {}) }), waiting: [], parts: [], run: undefined };
  };

  // ---- one thing at a time in each conversation
  const queue = new Map();
  const inTurn = (talk, work) => { const next = (queue.get(talk) ?? Promise.resolve()).catch(() => {}).then(work); queue.set(talk, next); next.catch(() => {}).finally(() => { if (queue.get(talk) === next) queue.delete(talk); }); return next; };
  const personOf = (p) => { if (p === undefined || p === null || p === "") return undefined; const v = typeof p === "string" ? JSON.parse(p) : p; if (!v?.id) return undefined; return { id: String(v.id), name: String(v.name ?? v.email ?? v.id).slice(0, 200), ...(v.email ? { email: String(v.email) } : {}), ...(Array.isArray(v.groups) ? { groups: v.groups.map(String) } : {}) }; };

  /** One tool, for a model that is not ours. */
  async function useTool(name, { input, person, talk, said, id, front, event }) {
    const r = await inTurn(talk, () => agent.use({ talk, id: id ?? randomUUID(), name, input: input ?? {}, ...(person ? { person } : {}), ...(front ? { front } : {}), ...(said ? { said: [said].flat().map(String) } : {}), ...(event !== undefined ? { event } : {}) }, out));
    const use = r.signIn && uses.get(r.signIn)?.use, sign_in = use && person ? await gate.logins.link(use, person) : undefined;
    const own = r.waiting && person && r.waiting.who === person.name ? askLink(r.waiting.id, person) : undefined;
    return { text: [r.text, ...(sign_in && !r.text.includes(sign_in) ? [`They can sign in here: ${sign_in}`] : []), ...(own ? [`They can answer it here: ${own}`] : [])].join("\n"), ...(r.error ? { error: true } : {}), ...(r.waiting ? { waiting: { id: r.waiting.id, says: r.waiting.says, who: r.waiting.who, ...(own ? { link: own } : {}) } } : {}), ...(sign_in ? { sign_in } : {}) };
  }

  // ---- MCP
  const SPOKEN = ["2025-11-25", "2025-06-18", "2025-03-26"];
  async function mcp(m, person, session) {
    const no = (code, message) => ({ jsonrpc: "2.0", id: m?.id ?? null, error: { code, message } }), yes = (result) => ({ jsonrpc: "2.0", id: m.id, result });
    if (!m || typeof m.method !== "string") return no(-32600, "not a request");
    if (m.id === undefined) return undefined;
    const { system, tools } = agent.shown(person);
    if (m.method === "initialize") return yes({ protocolVersion: SPOKEN.includes(m.params?.protocolVersion) ? m.params.protocolVersion : SPOKEN[0], capabilities: { tools: {} }, serverInfo: { name: b.name, title: b.title, version: written.version }, instructions: system });
    if (m.method === "ping") return yes({});
    if (m.method === "tools/list") return yes({ tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.input_schema, annotations: { readOnlyHint: written.reads.includes(t.name) } })) });
    if (m.method === "tools/call") { if (!tools.some((t) => t.name === m.params?.name)) return no(-32602, `there is no tool "${m.params?.name}"`); const talk = `mcp/${person?.id ?? "nobody"}/${session}`; inTalk(talk, person); const r = await useTool(m.params.name, { input: m.params.arguments, person, talk, id: `${session}/${typeof m.id}/${m.id}`, front: "mcp" }); return yes({ content: [{ type: "text", text: r.text }], ...(r.error ? { isError: true } : {}) }); }
    return no(-32601, `"${m.method}" is not something this agent does`);
  }

  // ---- what platforms send
  function truly(platform, raw, headers) {
    const s = written.signed[platform], key = env[`${platform.replace(/\W+/g, "_").toUpperCase()}_WEBHOOK_KEY`];
    if (!s || !key) return !s && !key;
    const mac = (text, how) => createHmac("sha256", key).update(text).digest(how), old = (t) => Math.abs(Date.now() / 1000 - Number(t)) > 300;
    if (s.how === "slack") { const t = headers["x-slack-request-timestamp"]; return !old(t) && same(headers["x-slack-signature"] ?? "", `v0=${mac(Buffer.concat([Buffer.from(`v0:${t}:`), raw]), "hex")}`); }
    if (s.how === "stripe") { const h = String(headers["stripe-signature"] ?? "").split(",").map((x) => x.split("=")), t = h.find(([k]) => k === "t")?.[1]; return !old(t) && h.some(([k, v]) => k === "v1" && same(v ?? "", mac(Buffer.concat([Buffer.from(`${t}.`), raw]), "hex"))); }
    return same(headers[s.header] ?? "", (s.before ?? "") + mac(raw, s.encoding));
  }
  const plain = (s) => String(s).replace(/[^\p{L}\d]+/gu, " ").trim().toLowerCase();
  /** One call may hold several things that happened. */
  const taken = (platform, body) => (platform === "xero" && Array.isArray(body?.events) ? body.events.map((e) => ({ name: `${e.eventCategory} ${e.eventType}d`, body: e, once: `${e.resourceId}/${e.eventDateUtc ?? ""}` })) : platform === "slack" && body?.event ? [{ name: body.event.type === "message" && body.event.channel_type ? `message.${{ channel: "channels", group: "groups", im: "im", mpim: "mpim" }[body.event.channel_type]}` : body.event.type, body: body.event, once: body.event_id }] : [{ name: undefined, body, once: body?.id && typeof body.id === "string" ? body.id : undefined }]);
  async function event(platform, name, body) {
    let n = 0;
    for (const e of taken(platform, body)) { const of = written.events.filter((x) => x.platform === platform && (e.name ? plain(x.event) === plain(e.name) : !name || plain(x.event) === plain(name))); for (const x of of) { n++; await happened(agent, x.as, x.event, e.body, e.once && `${x.event}/${e.once}`, out); } }
    return n;
  }

  // ---- people who write to it in Slack
  async function slackSays(method, body) { const r = await (await (net ?? fetch)(`https://slack.com/api/${method}`, { method: "POST", headers: { authorization: `Bearer ${env.SLACK_BOT_TOKEN}`, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() })).json(); if (!r.ok) throw new Error(`Slack said ${r.error} to ${method}`); return r; }
  async function slack({ event: m, event_id }) {
    if (m.bot_id || m.subtype || !m.user || !m.text) return;
    if (!(await store.set(`once/slack/${event_id}`, 1, { if: null, keep: 7 * DAY }))) return;
    const u = env.SLACK_BOT_TOKEN ? (await slackSays("users.info", { user: m.user })).user : undefined; if (u?.is_bot) return;
    const person = { id: m.user, name: u?.profile?.real_name || u?.real_name || m.user, ...(u?.profile?.email ? { email: u.profile.email } : {}) }, thread = m.channel_type === "im" ? m.thread_ts : m.thread_ts ?? m.ts, talk = `slack/${m.channel}/${thread ?? ""}`, text = m.text.replace(/^\s*<@[\w]+>\s*/, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    // The answer is posted from here whoever thought of it, so that it comes from the app they wrote to.
    const r = alone ? await inTurn(talk, () => { inTalk(talk, person); return agent.say({ talk, text, person, front: "slack" }, out); }) : { text: await pass({ talk, text, person, front: "slack" }) };
    if (r.text) await slackSays("chat.postMessage", { channel: m.channel, text: r.text, ...(thread ? { thread_ts: thread } : {}) });
  }

  const read = async (req, most = 5e6) => { const parts = []; let n = 0; for await (const c of req) { n += c.length; if (n > most) throw new Wrong(413, "That is too large."); parts.push(c); } return Buffer.concat(parts); };
  const json = (raw) => { if (!raw.length) return {}; try { return JSON.parse(raw.toString("utf8")); } catch { throw new Wrong(400, "That is not JSON."); } };
  const cookie = (name, value, path, age) => `${name}=${value}; HttpOnly; SameSite=Lax; Path=${path}; Max-Age=${age}${address.startsWith("https") ? "; Secure" : ""}`;
  const cookieOf = (req, name) => new RegExp(`(?:^|;\\s*)${name}=([\\w.-]+)`).exec(req.headers.cookie ?? "")?.[1];

  async function handle(req, res) {
    const url = new URL(req.url, "http://here"), [, part, ...rest] = url.pathname.split("/").map(decodeURIComponent), get = req.method === "GET", sent = req.method === "POST";
    const say = (code, body, headers = {}) => void res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store", ...headers }).end(JSON.stringify(body)), go = (to, headers = {}) => void res.writeHead(303, { location: to, "cache-control": "no-store", ...headers }).end();
    const form = async () => new URLSearchParams((await read(req, 1e5)).toString("utf8"));
    if (part === "health") return say(200, { ok: true, agent: b.title, version: written.version });

    // ---- pages
    if (part === "sign-in" && (get || sent)) {
      const asked = gate.open(url.searchParams.get("for"), "sign in"), x = asked && gate.wants(asked.platform, asked.person); if (!x?.auth) return over(res);
      if (get) return signIn(res, b.title, x, asked.person);
      if (!(await store.set(`used/${asked.once}`, 1, { if: null, keep: 1000 }))) return over(res);
      if (x.auth.kind === "oauth-code") { const s = gate.begin(asked.platform, asked.person); return go(s.to, { "set-cookie": cookie("sign_in", s.mark, "/back", 600) }); }
      await gate.typed(asked.platform, asked.person, Object.fromEntries(await form())); after(asked.person, asked.platform);
      return page(res, 200, `Your ${x.title} sign-in is kept`, "<p>Close this page and go on where you were.</p>");
    }
    if (part === "back" && get) {
      const got = await gate.finish(url.searchParams.get("state"), cookieOf(req, "sign_in"), url.searchParams.get("code")); if (!got) return over(res);
      if (got.no) return page(res, 403, "You are not signed in", `<p>${got.no.replace(/[&<>]/g, "")}</p>`);
      after(got.person, got.name); return page(res, 200, `You are signed in to ${got.title}`, "<p>Close this page and go on where you were.</p>");
    }
    if (part === "person" && rest[0] === "back" && get) {
      const got = who.known && await who.finish(url.searchParams.get("state"), cookieOf(req, "who"), url.searchParams.get("code")); if (!got) return over(res);
      return go(got.then, { "set-cookie": cookie("person", who.sessionFor(got.person), "/", 28_800) });
    }
    const person = async (then) => { const p = who.session(req.headers.cookie); if (p) return p; const s = await who.begin(then); go(s.to, { "set-cookie": cookie("who", s.mark, "/person/back", 600) }); return undefined; };
    if (part === "ask" && rest.length === 1 && (get || sent)) {
      const f = sent ? await form() : undefined, mark = f?.get("_as") ?? url.searchParams.get("as"), as = gate.open(mark, "ask"), w = (await agent.waiting()).find((x) => x.id === rest[0]);
      if (!w) return closed(res);
      if (!as || as.id !== w.id) { if (sent || !who.known) return over(res); const p = await person(`/ask/${w.id}`); return p && go(askLink(w.id, p).slice(address.length)); }
      if (get) return question(res, w, as.person, mark);
      const yes = f.get("_yes") === "yes", was = Object.fromEntries([...f].filter(([k]) => !/^_(as|yes)$/.test(k))), given = {};
      for (const [k, x] of Object.entries(w.form ?? {})) { const v = was[k]?.trim(); if (!v) { if (yes && x.required) return question(res, w, as.person, mark, `${x.about ?? k}: fill this in.`, was); continue; } given[k] = /number|whole|money/.test(x.type) ? Number(v.replace(/[, ](?=\d{3})/g, "")) : x.type === "yes or no" ? v === "true" : v; if (Number.isNaN(given[k])) return question(res, w, as.person, mark, `${x.about ?? k}: this has to be a number.`, was); }
      try {
        const r = await agent.answer(w.id, { person: as.person, yes, ...(was._says?.trim() ? { says: was._says.trim() } : {}), ...(w.form ? { form: given } : {}) }, out);
        void news({ kind: "settled", id: w.id, says: r.text || w.says, answer: yes ? "yes" : "no", by: as.person.name, asker: w.asker, ...(w.conversation ? { talk: w.conversation } : {}) });
        return page(res, 200, yes ? "Thank you. It goes on." : "Thank you. It is not done.", r.waiting.length ? "<p>Somebody else has to say yes as well.</p>" : "<p>You can close this page.</p>");
      } catch (e) { if (e instanceof NotTheirs) return question(res, w, as.person, mark, e.message, was); if (e instanceof TooLate) return e.waiting ? question(res, e.waiting, as.person, mark, e.message) : closed(res, e.message); throw e; }
    }

    // ---- programs that speak MCP
    if (part === ".well-known" && get && who.known) { if (rest[0] === "oauth-protected-resource") return say(200, who.resource()); if (rest[0] === "oauth-authorization-server" || rest[0] === "openid-configuration") return say(200, who.says()); }
    if (part === "register" && sent && who.known) { const c = who.register(json(await read(req, 1e5))); return c ? say(201, c) : say(400, { error: "invalid_redirect_uri" }); }
    if (part === "token" && sent && who.known) { const t = await who.token(await form()); return t ? say(200, t) : say(400, { error: "invalid_grant" }); }
    if (part === "authorize" && who.known && (get || sent)) {
      const a = who.asked(url.searchParams); if (a.no) return page(res, 400, "This cannot go on", `<p>${a.no}</p>`);
      const p = await person(url.pathname + url.search); if (!p) return;
      if (get) return lets(res, b.title, a.name, p, gate.sign({ kind: "let", person: p.id, until: Date.now() + 600_000 }));
      const ok = gate.open((await form()).get("_as"), "let"); return ok?.person === p.id ? go(who.codeFor(a, p)) : over(res);
    }
    const trusted = same(req.headers["x-key"] ?? /^Bearer (.+)$/i.exec(req.headers.authorization ?? "")?.[1] ?? "", KEY);
    if (part === "mcp") {
      const p = trusted ? personOf(req.headers["x-person"] ? decodeURIComponent(req.headers["x-person"]) : env.PERSON) : who.known ? who.bearer(req.headers.authorization) : undefined;
      if (!trusted && !p) return say(401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Sign in first." } }, who.known ? { "www-authenticate": `Bearer resource_metadata="${address}/.well-known/oauth-protected-resource/mcp"` } : {});
      if (!sent) return void res.writeHead(405, { allow: "POST" }).end();
      if (req.headers.origin && req.headers.origin !== new URL(address).origin) return say(403, { jsonrpc: "2.0", id: null, error: { code: -32000, message: "Not from this page." } });
      const m = json(await read(req)), session = /^[\w-]{8,64}$/.test(req.headers["mcp-session-id"] ?? "") ? req.headers["mcp-session-id"] : randomUUID(), back = await mcp(m, p, session);
      return back ? say(200, back, m.method === "initialize" ? { "mcp-session-id": session } : {}) : void res.writeHead(202).end();
    }

    // ---- platforms
    if (part === "events" && sent && rest.length >= 2) {
      const [platform, mark, name] = rest, raw = await read(req);
      if (!same(mark, createHmac("sha256", secret).update(`events ${platform}`).digest("base64url").slice(0, 32)) || !truly(platform, raw, req.headers)) return say(401, { message: "This was not signed as it should be." });
      const body = json(raw); if (body?.type === "url_verification" && platform === "slack") return say(200, { challenge: body.challenge });
      if (platform === "slack" && b.fronts.some((f) => f.id === "slack") && (body?.event?.type === "app_mention" || (body?.event?.type === "message" && body.event.channel_type === "im"))) { say(200, { taken: true }); return void slack(body).catch((e) => news({ kind: "failed", says: e.message, start: "somebody wrote in Slack" })); }
      // They want an answer within seconds, and the work may take longer.
      say(200, { taken: true }); return void event(platform, name, body).catch((e) => news({ kind: "failed", says: e.message, start: `${platform} sent something` }));
    }

    // ---- whoever holds the conversation
    if (!trusted) return say(401, { message: "The key is not right." });
    if (part === "agent" && get) return say(200, { name: b.name, title: b.title, about: b.job, ...agent.shown(personOf(url.searchParams.get("person"))) });
    if (part === "waiting" && get) return say(200, { waiting: await agent.waiting() });
    if (part === "runs" && get) { const keys = (await store.list(`run/${b.name}/`)).slice(-Math.min(Number(url.searchParams.get("last")) || 50, 500)); return say(200, { runs: (await Promise.all(keys.map((k) => store.get(k)))).flatMap((x) => (x ? [x.value] : [])).reverse() }); }
    if (part === "asked" && get) { const a = await kept("asked", rest[0]); if (!a) throw new Wrong(404, "Nothing was asked by that name."); const { system } = agent.shown(a.person), memory = b.memory?.length ? await engine.memoryOf(b, store, Date.now).about(a.person) : undefined;
      const more = [system.startsWith(head) ? system.slice(head.length).trim() : system, engine.around({ today: engine.todayOf(agent.w), zone: engine.zoneOf(agent.w), person: a.person, ...(memory ? { memory } : {}) }), `The word for this turn is ${rest[0]}. Give it in "asked" with every tool you use. One from an earlier turn opens nothing.`].join("\n\n");
      return say(200, { id: rest[0], text: a.text, talk: a.talk, system, more, ...(a.start ? { start: a.start } : {}) }); }
    if (part === "told" && get) { const t = await kept("told", rest[0]); if (!t) throw new Wrong(404, "Nothing was told by that name."); return say(200, t); }
    if (!sent) return say(404, { message: "There is nothing at this address." });
    // Plain text is what the part before it gave: an answer, or a mail. What goes with it is in the address.
    const raw = await read(req), text = /^text\/plain/.test(req.headers["content-type"] ?? "") ? raw.toString("utf8") : undefined, more = Object.fromEntries(url.searchParams), form_ = text === undefined ? json(raw) : undefined, { asked: inside, ...input } = part === "tools" && form_ && !("input" in form_) ? form_ : {}, word = req.headers["x-asked"] ?? inside, was = await kept("asked", word);
    // A model that lost the word is told so, and nothing is done for it.
    if ((word !== undefined || (part === "tools" && !("input" in (form_ ?? {})))) && !was) { if (part === "tools") return say(200, { text: "Not done: the word for this turn is missing or belongs to another one. Use the one in your instructions.", error: true }); throw new Wrong(404, "Nothing was asked by that name."); }
    const { once: mark, last: end, later, ...of } = more, g = { ...(text !== undefined ? (part === "answer" ? { text } : { event: { ...of, text } }) : was && part === "tools" ? { input } : form_), ...(mark ? { once: mark } : {}), ...(was ? { person: was.person, talk: was.talk, front: was.front, said: was.start ? [] : [was.text], ...(was.event !== undefined ? { event: was.event } : {}) } : {}) }, given = { ...g, person: personOf(g.person), talk: String(g.talk || randomUUID()).slice(0, 300) };
    inTalk(given.talk, given.person);
    if (part === "tools") return say(200, await useTool(rest[0], given));
    if (part === "answer") { const r = await inTurn(given.talk, () => agent.may({ talk: given.talk, text: String(g.text ?? ""), ...(given.person ? { person: given.person } : {}) })); if (!end) return say(200, r); const text = r.again ? `I have an answer and may not give it as it stands: ${r.again}` : r.text; ends.get(word)?.(text); return say(200, { text }); }
    if (part === "news") return say(200, { news: await inTurn(given.talk, () => agent.news(given.talk, given.person)) });
    if (part === "starts") {
      const way = startsOf(b).find((x) => x.key === rest[0]); if (!way || way.start.on === "message") throw new Wrong(404, "There is no such start.");
      const work = engine.beginStart(agent, way.key, { event: g.event, ...(g.once ? { once: String(g.once) } : {}) }, out);
      // Whoever sends it may not wait as long as the work takes.
      if (later) { work.catch((e) => news({ kind: "failed", says: e.message, start: way.start.do || way.key })); return say(202, { begun: true }); }
      const r = await work; return say(200, r ? { done: true, text: r.text } : { stop: "There was no reason to start, or it was begun already." });
    }
    if (part === "say") { if (!alone) return say(200, { text: await pass({ talk: given.talk, text: String(g.text ?? ""), ...(given.person ? { person: given.person } : {}), ...(g.front ? { front: g.front } : {}) }), talk: given.talk, parts: [], waiting: [] }); const r = await inTurn(given.talk, () => agent.say({ talk: given.talk, text: String(g.text ?? ""), ...(given.person ? { person: given.person } : {}), ...(g.front ? { front: g.front } : {}) }, out)); return say(200, { text: r.text, talk: given.talk, parts: r.parts, waiting: r.waiting.map((w) => ({ id: w.id, says: w.says, who: w.who, ...(given.person && w.who === given.person.name ? { link: askLink(w.id, given.person) } : {}) })) }); }
    return say(404, { message: "There is nothing at this address." });
  }
  /** Whatever waited for this sign-in goes on. */
  const after = (person, platform) => void agent.signedIn(person, platform, out).catch((e) => console.error(new Date().toISOString(), e.message));

  const server = createServer((req, res) => { handle(req, res).catch((e) => {
    const code = e instanceof Wrong ? e.code : e instanceof Busy ? 429 : e instanceof URIError ? 400 : 500;
    if (code === 500) console.error(new Date().toISOString(), e.message);
    if (!res.headersSent) res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify({ message: code === 500 ? "It could not be done. The log of the service says why." : e.message })); else res.end();
  }); });
  await new Promise((done, no) => { server.once("error", no); server.listen(port, host, done); });

  // ---- time
  let going = false, timer;
  const lookAround = async () => { if (going) return; going = true; try { const { missed } = await begun(agent, out, (way) => !written.elsewhere?.includes(way.key)); for (const m of missed) void news({ kind: "missed", says: `${m.says}: ${m.why ?? "it did not begin"}`, due: m.due }); await agent.goOn(out); await agent.late(out); await agent.lookAfter(out); void agent.w.knowledge?.tick(new Date()).catch((e) => console.error(new Date().toISOString(), `the knowledge was not read anew: ${e.message}`)); } catch (e) { console.error(new Date().toISOString(), e.message); } finally { going = false; } };
  if (clock) { timer = setInterval(lookAround, 30_000); void lookAround(); }
  return { agent, address, port: server.address().port, lookAround, eventAddress: (platform) => `${address}/events/${platform}/${createHmac("sha256", secret).update(`events ${platform}`).digest("base64url").slice(0, 32)}`, close: () => { clearInterval(timer); server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  try {
    const on = await serve();
    console.log(`${written.blueprint.title} is at ${on.address}`);
    for (const p of [...new Set(written.events.map((e) => e.platform))]) console.log(`Events of ${p} go to ${on.eventAddress(p)}`);
    for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => void on.close().then(() => process.exit(0)));
  } catch (e) { console.error(e.message); process.exit(1); }
}
