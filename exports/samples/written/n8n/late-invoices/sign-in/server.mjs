// The sign-in service. A tool such as n8n keeps one login and uses it for everybody; this holds each person's own instead,
// and makes the calls as them. It needs Node 22 or later and nothing else.
//
//   GET/POST ... /<platform>/<path>   a call, passed on with the sign-in of the person named in x-person
//                                     (x-write names the call where the platform speaks XML or takes files: JSON comes in and goes back)
//   GET /sign-in?for=...              where a person signs in; the link is given in the answer to a call that needs it
//   GET /health                       whether it is up
//
// Only the calls listed below are passed on. Sign-ins are kept in one file, each sealed with SECRET.
import { createServer } from "node:http";
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

/** What this agent uses, and no more: where each platform is, how people sign in to it, and the calls that are passed on. */
const agent = {
  "title": "Late invoice chaser",
  "platforms": {
    "xero": {
      "title": "Xero",
      "base": "https://api.xero.com",
      "as": "person",
      "alone": true,
      "auth": {
        "kind": "oauth-code",
        "authorize": "https://login.xero.com/identity/connect/authorize",
        "token": "https://identity.xero.com/connect/token",
        "pkce": true,
        "refresh": true
      },
      "scopes": [
        "accounting.contacts",
        "accounting.contacts.read",
        "accounting.transactions",
        "accounting.transactions.read",
        "offline_access"
      ],
      "always": [
        {
          "name": "Xero-tenant-id",
          "find": "/connections",
          "give": "tenantId"
        }
      ],
      "calls": [
        ["GET", "/api.xro/2.0/Invoices"],
        ["GET", "/api.xro/2.0/Contacts/{ContactID}"],
        ["POST", "/api.xro/2.0/Invoices/{InvoiceID}/Email"],
        ["PUT", "/api.xro/2.0/Invoices/{InvoiceID}/History"],
        ["GET", "/api.xro/2.0/Invoices/{InvoiceID}"]
      ]
    }
  }
};

const env = (name, need = true) => { const v = process.env[name]; if (!v && need) { console.error(`${name} is not set. See .env.example.`); process.exit(1); } return v ?? ""; };
const KEY = env("KEY"), SECRET = env("SECRET"), ADDRESS = env("ADDRESS").replace(/\/$/, ""), PORT = Number(env("PORT", false) || 8787), HOST = env("HOST", false) || "127.0.0.1", FILE = resolve(env("DATA", false) || "sign-ins.json");
if (SECRET.length < 32) { console.error("SECRET is too short: use 32 characters or more, made at random."); process.exit(1); }
if (!/^https:/.test(ADDRESS) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(ADDRESS)) { console.error("ADDRESS must begin with https:// unless it is this machine."); process.exit(1); }
const sealing = Buffer.from(hkdfSync("sha256", SECRET, "", "sign-ins", 32)), signing = Buffer.from(hkdfSync("sha256", SECRET, "", "links", 32));
const setting = (platform, field) => process.env[`${platform}_${field.replace(new RegExp(`^${platform}\\W+`, "i"), "")}`.replace(/\W+/g, "_").toUpperCase()] ?? "";

// ---- what is kept

/** Whose sign-in a line is, without their name in the file. */
const lineOf = (platform, who) => createHmac("sha256", signing).update(`${platform}\n${who}`).digest("hex");
function seal(value, line) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", sealing, iv).setAAD(Buffer.from(line));
  return [iv, Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]), c.getAuthTag()].map((b) => b.toString("base64")).join(".");
}
function unseal(text, line) {
  const [iv, body, tag] = text.split(".").map((s) => Buffer.from(s, "base64")), d = createDecipheriv("aes-256-gcm", sealing, iv, { authTagLength: 16 }).setAAD(Buffer.from(line)).setAuthTag(tag);
  return JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8"));
}
let kept = existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {};
function keep(line, value) {
  if (value) kept[line] = seal(value, line); else delete kept[line];
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(`${FILE}.new`, JSON.stringify(kept), { mode: 0o600 }); renameSync(`${FILE}.new`, FILE); chmodSync(FILE, 0o600);
}
const held = (line) => { try { return kept[line] && unseal(kept[line], line); } catch { return undefined; } };

// ---- signing in

const sign = (value) => { const body = Buffer.from(JSON.stringify(value)).toString("base64url"); return `${body}.${createHmac("sha256", signing).update(body).digest("base64url")}`; };
const same = (a, b) => { const x = createHash("sha256").update(String(a)).digest(), y = createHash("sha256").update(String(b)).digest(); return timingSafeEqual(x, y); };
function open(text) {
  const [body, mark] = String(text ?? "").split(".");
  if (!body || !mark || !same(mark, createHmac("sha256", signing).update(body).digest("base64url"))) return undefined;
  const v = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  return v.until > Date.now() ? v : undefined;
}
/** Sign-ins begun and not yet finished, by their state. */
const begun = new Map(), used = new Set();
const linkFor = (platform, person) => `${ADDRESS}/sign-in?for=${sign({ platform, person, once: randomBytes(9).toString("base64url"), until: Date.now() + 15 * 60_000 })}`;

async function ask(url, form, p) {
  const id = setting(p.name, "client_id"), secret = setting(p.name, "client_secret");
  const r = await fetch(url, { method: "POST", redirect: "error", signal: AbortSignal.timeout(20_000), headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", ...(secret ? { authorization: `Basic ${Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString("base64")}` } : {}) }, body: new URLSearchParams({ ...form, ...(secret ? {} : { client_id: id }) }) });
  const got = await r.json().catch(() => ({}));
  if (!r.ok || !(got.access_token ?? got.authed_user?.access_token)) throw Object.assign(new Error(`${p.title} did not give a sign-in (${r.status}${got.error ? `, ${String(got.error).slice(0, 80)}` : ""})`), { ended: r.status === 400 || r.status === 401 });
  return got;
}
const tokensOf = (got, was = {}) => ({ ...was, token: got.access_token ?? got.authed_user.access_token, refresh: got.refresh_token ?? was.refresh, until: Date.now() + (Number(got.expires_in) || 3600) * 1000, forever: !got.expires_in && !got.refresh_token });

/** What is looked up once after signing in, such as which organisation the calls are for. */
async function headersFor(p, token) {
  const out = {};
  for (const h of p.always) {
    if (h.value) out[h.name] = h.value;
    else if (h.ask) { const v = setting(p.name, h.name); if (v) out[h.name] = v; } else {
      const said = setting(p.name, h.name);
      if (said) { out[h.name] = said; continue; }
      const r = await fetch(p.base + h.find, { redirect: "error", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${token}`, accept: "application/json" } }), got = await r.json().catch(() => undefined);
      const v = (Array.isArray(got) ? got[0] : got)?.[h.give];
      if (v) out[h.name] = String(v);
    }
  }
  return out;
}

const renewing = new Map();
/** The sign-in for this person, renewed when it is about to run out. Two calls at once renew it once. */
async function loginOf(p, who, stale) {
  const line = lineOf(p.name, who), have = held(line);
  if (!have || (!stale && (have.forever || have.until > Date.now() + 60_000))) return have;
  if (stale && have.token !== stale) return have;
  if (!have.refresh) return undefined;
  if (!renewing.has(line)) renewing.set(line, ask(p.auth.token, { grant_type: "refresh_token", refresh_token: have.refresh }, p).then((got) => { const v = tokensOf(got, have); keep(line, v); return v; }, (e) => { if (!e.ended) throw e; keep(line); return undefined; }).finally(() => renewing.delete(line)));
  return renewing.get(line);
}
/** One account for everybody, for platforms used so. */
const shared = new Map();
async function sharedLogin(p) {
  if (p.signs === "aws" || p.signs === "oauth1") return { signs: Object.fromEntries(["user", "secret", "region", "consumer_key", "consumer_secret", "token_id", "token_secret"].map((f) => [f, setting(p.name, f) || undefined])), always: await headersFor(p, "") };
  if (p.auth.kind !== "oauth-client" && p.signs !== "jwt") return { token: setting(p.name, "token"), user: setting(p.name, "user"), secret: setting(p.name, "secret"), always: await headersFor(p, setting(p.name, "token")) };
  const have = shared.get(p.name);
  if (have && have.until > Date.now() + 60_000) return have;
  const scope = p.scopes.join(" "), as = setting(p.name, "subject");
  const got = tokensOf(p.signs === "jwt" ? await ask(p.auth.token, { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: statement({ key: setting(p.name, "private_key"), iss: setting(p.name, "client_id"), ...(as ? { sub: as } : {}), aud: p.auth.token, ...(scope ? { scope } : {}) }) }, p) : await ask(p.auth.token, { grant_type: "client_credentials", ...(p.scopes.length ? { scope: p.scopes.join(" ") } : {}) }, p));
  shared.set(p.name, { ...got, always: await headersFor(p, got.token) });
  return shared.get(p.name);
}
function put(p, login, headers, url) {
  if (login.signs) return;
  if (p.auth.kind === "basic") headers.authorization = `Basic ${Buffer.from(`${login.user}:${login.secret}`).toString("base64")}`;
  else if (p.auth.kind === "key" && p.auth.in === "query") url.searchParams.set(p.auth.name, login.token);
  else if (p.auth.kind === "key") headers[p.auth.name.toLowerCase()] = `${p.auth.prefix ? `${p.auth.prefix.trimEnd()} ` : ""}${login.token}`;
  else headers.authorization = `Bearer ${login.token}`;
}

// ---- passing calls on

const PASS = /^(accept|content-type|idempotency-key|if-match|if-none-match|if-modified-since|prefer|x-[\w-]+|[\w-]+-version)$/i;
/** Whether a path is one of those the agent may use. A blank takes one part of it and never a way up or out. */
function allowed(p, method, path) {
  const parts = path.split("/");
  if (parts.some((x) => { let d; try { d = decodeURIComponent(x); } catch { return true; } return d === "." || d === ".." || /[/\\\0]/.test(d); })) return false;
  return p.calls.some(([m, t]) => { if (m !== method) return false; const want = t.split("/"), rest = want.findIndex((x) => /^\{\+/.test(x)); return (rest < 0 ? want.length === parts.length : parts.length >= want.length) && want.every((x, i) => (rest >= 0 && i >= rest) || (/\{/.test(x) ? !!parts[i] && fits(x, parts[i]) : x === parts[i])); });
}
const fits = (want, got) => new RegExp(`^${want.split(/\{[^}]*\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+")}$`).test(got);

async function pass(req, res, p, path, search) {
  const say = (code, body) => res.writeHead(code, { "content-type": "application/json" }).end(JSON.stringify(body));
  if (!allowed(p, req.method, path)) return say(403, { message: `This agent does not use ${req.method} ${path} in ${p.title}.` });
  let person; try { person = JSON.parse(decodeURIComponent(req.headers["x-person"] ?? "{}")); } catch { return say(400, { message: "x-person cannot be read." }); }
  const who = p.as === "service" ? undefined : person?.id ? `person:${person.id}` : "alone";
  if (who === "alone" && !p.alone) return say(401, { message: `${p.title} is used with each person's own sign-in, and nobody is there.` });
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > 25e6) return say(413, { message: "That is too large to pass on." }); chunks.push(c); }
  // A platform that does not speak JSON: only a call that is named is made, as all of them may share one address.
  const speaks = typeof writer === "undefined" ? undefined : writer.speaks(p.name), named = speaks && String(req.headers["x-write"] ?? "");
  if (speaks && !writer.fits(p.name, named, req.method, path)) return say(403, { message: `This agent does not make that call in ${p.title}.` });
  let sent = Buffer.concat(chunks), as = {};
  if (speaks) try { ({ body: sent, headers: as } = writer.write(p.name, named, sent.length ? JSON.parse(sent.toString("utf8")) : undefined)); } catch (e) { return say(400, { message: `This could not be written for ${p.title}: ${e.message}` }); }
  const signIn = () => { const link = linkFor(p.name, who === "alone" ? { id: "alone", name: "whoever looks after it", alone: true } : person); return say(401, { message: `${who === "alone" ? `Nobody has signed in for the work that begins by itself` : `They can sign in here, and then ask again`}: ${link}`, sign_in: link }); };
  let login = who ? await loginOf(p, who) : await sharedLogin(p);
  if (!login) return signIn();
  for (let again = false; ; again = true) {
    const url = new URL(p.base + path + search), headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => PASS.test(k) && !(as["content-type"] && /^(content-type|accept)$/i.test(k)) && !/^x-(person|key|write|forwarded.*|real-ip)$/i.test(k)));
    for (const [k, v] of Object.entries(login.always ?? {})) headers[k.toLowerCase()] = v;
    Object.assign(headers, as); put(p, login, headers, url);
    const go = login.signs ? signed({ method: req.method, url: url.href, headers, ...(sent?.length ? { body: sent } : {}) }, p.auth, login.signs) : { url, headers };
    const r = await fetch(go.url, { method: req.method, headers: go.headers, redirect: "manual", signal: AbortSignal.timeout(60_000), ...(sent?.length ? { body: sent } : {}) });
    if (r.status === 401 && who && !again) { const next = await loginOf(p, who, login.token); if (next) { login = next; continue; } return signIn(); }
    if (speaks) { const got = writer.read(p.name, named, { status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() }); return res.writeHead(got.status, { "content-type": "application/json", ...(r.headers.get("retry-after") ? { "retry-after": r.headers.get("retry-after") } : {}) }).end(got.body); }
    const back = {};
    for (const [k, v] of r.headers) if (!/^(connection|transfer-encoding|content-encoding|content-length|set-cookie|keep-alive)$/i.test(k)) back[k] = v;
    return res.writeHead(r.status, back).end(Buffer.from(await r.arrayBuffer()));
  }
}

// ---- the pages a person sees

const safe = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
function page(res, code, title, body) {
  res.writeHead(code, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'" });
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(title)}</title><style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:32rem;margin:15vh auto;padding:0 1.25rem}h1{font-size:1.5rem;line-height:1.25}button{font:inherit;padding:.6rem 1.1rem;border:1px solid;border-radius:.4rem;background:CanvasText;color:Canvas;cursor:pointer}button:focus-visible{outline:3px solid Highlight;outline-offset:3px}</style><main><h1>${safe(title)}</h1>${body}</main></html>`);
}
const over = (res) => page(res, 400, "This link has run out", "<p>Ask the agent again, and it gives you a new one.</p>");
const cookie = (req) => /(?:^|;\s*)sign_in=([\w-]+)/.exec(req.headers.cookie ?? "")?.[1];

function begin(req, res, url) {
  const asked = open(url.searchParams.get("for")), p = asked && agent.platforms[asked.platform];
  if (!p || p.auth.kind !== "oauth-code" || used.has(asked.once)) return over(res);
  if (req.method !== "POST") return page(res, 200, `Sign in to ${p.title}`, `<p>${asked.person.alone ? `${safe(agent.title)} then uses this account for work that begins by itself.` : `${safe(agent.title)} then works in ${safe(p.title)} as <b>${safe(asked.person.name ?? asked.person.id)}</b>${asked.person.email ? ` (${safe(asked.person.email)})` : ""}, and can do there what that person can.`}</p><p>${asked.person.alone ? "" : "If that is not you, close this page."}</p><form method="post"><button>Go on to ${safe(p.title)}</button></form>`);
  used.add(asked.once); setTimeout(() => used.delete(asked.once), 16 * 60_000).unref();
  const state = randomBytes(24).toString("base64url"), check = randomBytes(32).toString("base64url"), mark = randomBytes(24).toString("base64url");
  begun.set(state, { p, person: asked.person, check, mark, until: Date.now() + 10 * 60_000 });
  for (const [k, v] of begun) if (v.until < Date.now()) begun.delete(k);
  const to = new URL(p.auth.authorize);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: setting(p.name, "client_id"), redirect_uri: `${ADDRESS}/back`, state, ...(p.scopes.length ? { scope: p.scopes.join(" ") } : {}), ...(p.auth.pkce ? { code_challenge: createHash("sha256").update(check).digest("base64url"), code_challenge_method: "S256" } : {}) })) to.searchParams.set(k, v);
  res.writeHead(303, { location: to.href, "set-cookie": `sign_in=${mark}; HttpOnly; SameSite=Lax; Path=/back; Max-Age=600${ADDRESS.startsWith("https") ? "; Secure" : ""}`, "cache-control": "no-store" }).end();
}
async function back(req, res, url) {
  const s = begun.get(url.searchParams.get("state")); begun.delete(url.searchParams.get("state"));
  if (!s || s.until < Date.now() || !same(cookie(req) ?? "", s.mark)) return over(res);
  if (!url.searchParams.get("code")) return page(res, 400, "You are not signed in", `<p>${safe(s.p.title)} said: ${safe((url.searchParams.get("error_description") ?? url.searchParams.get("error") ?? "nothing").slice(0, 200))}</p>`);
  const got = await ask(s.p.auth.token, { grant_type: "authorization_code", code: url.searchParams.get("code"), redirect_uri: `${ADDRESS}/back`, ...(s.p.auth.pkce ? { code_verifier: s.check } : {}) }, s.p);
  // Where the platform says whose account it is, it has to be the person the link was made for.
  let email; try { email = JSON.parse(Buffer.from(got.id_token.split(".")[1], "base64url")).email; } catch { /* it does not say */ }
  if (email && s.person.email && !s.person.alone && email.toLowerCase() !== s.person.email.toLowerCase()) return page(res, 403, "That is another account", `<p>This link was made for ${safe(s.person.email)}, and you signed in as ${safe(email)}. Nothing was kept.</p>`);
  const v = tokensOf(got);
  keep(lineOf(s.p.name, s.person.alone ? "alone" : `person:${s.person.id}`), { ...v, always: await headersFor(s.p, v.token) });
  page(res, 200, `You are signed in to ${s.p.title}`, "<p>Close this page and ask again.</p>");
}

for (const [name, p] of Object.entries(agent.platforms)) { p.name = name; p.base = p.base.replace(/\{(\w+)\}/g, (_, n) => { const v = setting(name, n); if (!/^[\w.-]+$/.test(v)) { console.error(`The address of ${p.title} needs its ${n}. See .env.example.`); process.exit(1); } return v; }); }
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://here");
    if (url.pathname === "/health") return void res.writeHead(200).end("ok");
    if (url.pathname === "/sign-in" && (req.method === "GET" || req.method === "POST")) return begin(req, res, url);
    if (url.pathname === "/back" && req.method === "GET") return await back(req, res, url);
    const [, name] = url.pathname.split("/"), p = Object.hasOwn(agent.platforms, name) ? agent.platforms[name] : undefined;
    if (!same(req.headers["x-key"] ?? "", KEY)) return void res.writeHead(401, { "content-type": "application/json" }).end('{"message":"The key of the sign-in service is not right."}');
    if (!p) return void res.writeHead(404, { "content-type": "application/json" }).end('{"message":"There is no such platform here."}');
    await pass(req, res, p, url.pathname.slice(name.length + 1), url.search);
  } catch (e) {
    console.error(new Date().toISOString(), e instanceof Error ? e.message : e);
    if (!res.headersSent) res.writeHead(502, { "content-type": "application/json" }).end(JSON.stringify({ message: "The platform could not be reached." })); else res.end();
  }
}).listen(PORT, HOST, () => console.log(`The sign-in service of ${agent.title} is at ${ADDRESS}`));
