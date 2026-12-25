// Whose sign-in a call is made with. A person's own is used for that person and nobody else. Each is sealed with SECRET
// before it is written down.
import { createCipheriv, createDecipheriv, createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { engine, written } from "./agent.mjs";

const nameOf = (use) => use.alias ?? use.id;
const everyUse = [written, ...(written.team ?? [])].flatMap((a) => a.blueprint.platforms.map((use) => ({ use, platform: a.platforms[use.id] })));
export const uses = new Map(everyUse.map((x) => [nameOf(x.use), x]));
export const same = (a, b) => timingSafeEqual(createHash("sha256").update(String(a)).digest(), createHash("sha256").update(String(b)).digest());

export function signIns({ secret, folder, address, env = process.env, net = engine.netOf() }) {
  const file = join(folder, "sign-ins.json"), key = (of) => Buffer.from(hkdfSync("sha256", secret, "", of, 32)), sealing = key("sign-ins"), signing = key("links");
  const set = (platform, field) => env[`${platform}_${field.replace(new RegExp(`^${platform}\\W+`, "i"), "")}`.replace(/\W+/g, "_").toUpperCase()] || undefined;

  // ---- what is kept
  const lineOf = (platform, who) => createHmac("sha256", signing).update(`${platform}\n${who}`).digest("hex");
  let kept = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  const keep = (line, value) => {
    if (value) { const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", sealing, iv).setAAD(Buffer.from(line)); kept[line] = [iv, Buffer.concat([c.update(JSON.stringify(value), "utf8"), c.final()]), c.getAuthTag()].map((b) => b.toString("base64")).join("."); } else delete kept[line];
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeFileSync(`${file}.new`, JSON.stringify(kept), { mode: 0o600 }); renameSync(`${file}.new`, file); chmodSync(file, 0o600);
  };
  const seen = new Set();
  const held = (line) => {
    if (!kept[line]) return undefined;
    try { const [iv, body, tag] = kept[line].split(".").map((s) => Buffer.from(s, "base64")), d = createDecipheriv("aes-256-gcm", sealing, iv, { authTagLength: 16 }).setAAD(Buffer.from(line)).setAuthTag(tag), v = JSON.parse(Buffer.concat([d.update(body), d.final()]).toString("utf8")); note(v); return v; } catch { return undefined; }
  };
  /** What must never be written down is known as soon as it is used. */
  const note = (v) => { for (const s of [v.token, v.secret, v.refresh, v.token_secret, v.consumer_secret]) if (s) seen.add(s); if (seen.size > 2000) seen.delete(seen.values().next().value); return v; };

  // ---- links, each good once and for a quarter of an hour
  const sign = (value) => { const body = Buffer.from(JSON.stringify(value)).toString("base64url"); return `${body}.${createHmac("sha256", signing).update(body).digest("base64url")}`; };
  const open = (text, kind) => { const [body, mark] = String(text ?? "").split("."); if (!body || !mark || !same(mark, createHmac("sha256", signing).update(body).digest("base64url"))) return undefined; const v = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); return v.kind === kind && v.until > Date.now() ? v : undefined; };
  const link = (platform, person) => `${address}/sign-in?for=${sign({ kind: "sign in", platform, person, once: randomBytes(9).toString("base64url"), until: Date.now() + 15 * 60_000 })}`;

  // ---- a sign-in, ready to use
  const authOf = ({ use, platform }, whose) => { const kind = whose === "alone" ? use.alone?.auth ?? use.auth : use.auth; return platform.auth.find((a) => a.kind === kind) ?? platform.auth[0]; };
  const app = (name) => ({ id: set(name, "client_id") ?? "", ...(set(name, "client_secret") ? { secret: set(name, "client_secret") } : {}) });
  const scopesOf = (name) => written.scopes[name] ?? [];
  async function always(name, token) {
    const out = [];
    for (const h of written.always[name] ?? []) {
      let v = h.value ?? set(name, h.name);
      if (!v && h.find) { const r = await net(written.base[name] + h.find, { method: "GET", headers: { ...(written.tokens?.[name] ? { [written.tokens[name].name]: `${written.tokens[name].prefix ?? ""}${token}` } : { authorization: `Bearer ${token}` }), accept: "application/json" } }).catch(() => undefined), got = await r?.json().catch(() => undefined); v = (Array.isArray(got) ? got[0] : got)?.[h.give]; }
      if (v) out.push({ in: "header", name: h.name, value: String(v) });
    }
    return out;
  }
  const where = (name, use) => { const out = { ...use.where }; for (const n of written.blanks[name] ?? []) { const v = set(name, n); if (v) out[n] ??= v; } return out; };
  const FIELDS = ["token", "user", "secret", "region", "consumer_key", "consumer_secret", "token_id", "token_secret"];
  const renewing = new Map(), shared = new Map();
  const once = (line, work) => { if (!renewing.has(line)) renewing.set(line, work().finally(() => renewing.delete(line))); return renewing.get(line); };

  async function stored(x, name, line, stale) {
    const have = held(line), auth = authOf(x, line === lineOf(name, "alone") ? "alone" : undefined);
    if (!have || (!stale && (!have.until || have.until > Date.now() + 60_000))) return have;
    if (stale && have.token !== stale) return have;
    if (!have.refresh || !auth.token) { if (stale) keep(line); return stale ? undefined : have; }
    return once(line, async () => {
      try { const t = await engine.renew(net, { by: "refresh", at: auth.token, app: app(name), refresh: have.refresh }), v = { ...have, token: t.token, refresh: t.refresh, until: t.until }; keep(line, v); return note(v); }
      catch (e) { if (e instanceof engine.Turned && (e.code === "invalid_grant" || e.status === 400 || e.status === 401)) { keep(line); return undefined; } throw e; }
    });
  }
  /** One account whoever asks, from .env. */
  async function account(x, name, alone, stale) {
    const auth = authOf(x, alone ? "alone" : undefined), at = alone && x.use.as === "person" ? `${name}_alone` : name, line = `${at} ${auth.kind}`;
    if (auth.kind !== "oauth-client" && auth.kind !== "jwt") { const c = Object.fromEntries(FIELDS.flatMap((f) => { const v = set(at, f); return v ? [[f, v]] : []; })); return Object.keys(c).length ? note({ ...c, always: await always(name, c.token) }) : undefined; }
    const have = shared.get(line);
    if (have && have.token !== stale && (!have.until || have.until > Date.now() + 60_000)) return have;
    if (!set(at, "client_id")) return undefined;
    return once(line, async () => {
      const t = await engine.renew(net, auth.kind === "jwt" ? { by: "jwt", at: auth.token, key: set(at, "private_key") ?? "", iss: set(at, "client_id"), ...(set(at, "subject") ? { sub: set(at, "subject") } : {}), scopes: scopesOf(name) } : { by: "client", at: auth.token, app: app(at), scopes: scopesOf(name) });
      const v = note({ token: t.token, until: t.until, always: await always(name, t.token) }); shared.set(line, v); return v;
    });
  }
  async function get(use, whose, stale) {
    const name = nameOf(use), x = uses.get(name); if (!x) return undefined;
    const person = typeof whose === "object" ? whose.person : undefined, auth = authOf(x, whose);
    const v = person !== undefined ? await stored(x, name, lineOf(name, `person:${person}`), stale) : whose === "alone" && auth.kind === "oauth-code" ? await stored(x, name, lineOf(name, "alone"), stale) : await account(x, name, whose === "alone", stale);
    if (!v) return undefined;
    const { always: more, as, until, refresh, ...credential } = v;
    // Some platforms want the token of a sign-in under a name of their own.
    const under = /^oauth-/.test(auth.kind) && written.tokens?.[name];
    return { auth: under ? { kind: "key", in: "header", ...under } : auth, credential, base: { where: { ...where(name, use), ...v.where }, ...(more?.length ? { always: more } : {}) }, as: as ?? person ?? `the ${x.platform.name} account` };
  }

  // ---- signing in
  const begun = new Map();
  return {
    logins: {
      get: (use, whose) => get(use, whose), renew: (use, whose, old) => get(use, whose, old.credential.token),
      link: async (use, person) => (uses.has(nameOf(use)) ? link(nameOf(use), { id: person.id, name: person.name, email: person.email }) : undefined),
      secrets: () => seen.values(),
    },
    link, sign, open,
    /** What a sign-in needs: a way to the platform's own page, or a key that the person types. */
    wants: (name, person) => { const x = uses.get(name), auth = x && authOf(x, person.alone ? "alone" : undefined); return x && { title: x.platform.name, auth }; },
    begin(name, person) {
      const x = uses.get(name), auth = authOf(x, person.alone ? "alone" : undefined), p = engine.pkce(), state = engine.random(), mark = engine.random();
      for (const [k, v] of begun) if (v.until < Date.now()) begun.delete(k);
      begun.set(state, { name, person, verifier: p.verifier, mark, until: Date.now() + 10 * 60_000 });
      return { mark, to: engine.authorizeAt(auth.authorize, { client: app(name).id, back: `${address}/back`, state, challenge: p.challenge, scopes: scopesOf(name) }) };
    },
    async finish(state, mark, code) {
      const s = begun.get(state); begun.delete(state);
      if (!s || s.until < Date.now() || !same(mark ?? "", s.mark)) return undefined;
      const x = uses.get(s.name), auth = authOf(x, s.person.alone ? "alone" : undefined), who = { title: x.platform.name, name: s.name, person: s.person };
      if (!code) return { ...who, no: "It gave no sign-in." };
      const t = await engine.askToken(net, auth.token, { grant_type: "authorization_code", code, redirect_uri: `${address}/back`, code_verifier: s.verifier }, app(s.name)); note({ token: t.token, refresh: t.refresh });
      // Where the platform says whose account it is, it has to be the person the link was made for.
      if (t.more.email && s.person.email && !s.person.alone && t.more.email.toLowerCase() !== s.person.email.toLowerCase()) return { ...who, no: `The link was made for ${s.person.email}, and you signed in as ${t.more.email}. Nothing was kept.` };
      keep(lineOf(s.name, s.person.alone ? "alone" : `person:${s.person.id}`), { token: t.token, refresh: t.refresh, until: t.until, as: s.person.email ?? s.person.name, always: await always(s.name, t.token) });
      return who;
    },
    async typed(name, person, fields) { const v = Object.fromEntries(FIELDS.flatMap((f) => (fields[f] ? [[f, fields[f]]] : []))); note(v); keep(lineOf(name, `person:${person.id}`), { ...v, as: person.email ?? person.name, always: await always(name, v.token) }); },
    forget: (name, person) => keep(lineOf(name, `person:${person.id}`)),
  };
}
