// Who somebody is. People sign in with the company's own sign-in (PEOPLE_ISSUER in .env), and a program that speaks MCP is
// let in as the person who said yes to it, for as long as it keeps renewing.
import { createHash, randomBytes } from "node:crypto";
import { engine } from "./agent.mjs";
import { same } from "./sign-ins.mjs";

const HOUR = 3_600_000, once = () => randomBytes(12).toString("base64url"), hash = (s) => createHash("sha256").update(s).digest("base64url");

export function people({ address, title, sign, open, store, env = process.env, net = engine.netOf() }) {
  const issuer = env.PEOPLE_ISSUER?.replace(/\/$/, ""), client = { id: env.PEOPLE_CLIENT_ID ?? "", secret: env.PEOPLE_CLIENT_SECRET }, begun = new Map();
  if (issuer && /\/(common|organizations|consumers)(\/|$)/.test(issuer)) throw new Error("PEOPLE_ISSUER has to be your own company's, not one that takes anybody.");
  let server;
  const at = async () => (server ??= await engine.serverAt(net, issuer)) ?? (() => { throw new Error(`${issuer} does not say how people sign in there`); })();
  /** Something that may be used once, in every copy of this service. */
  const first = (v) => store.set(`used/${v.once}`, 1, { if: null, keep: Math.ceil(Math.max(1000, v.until - Date.now()) / 1000) });

  return {
    known: !!issuer,
    session: (cookie) => { const v = open(/(?:^|;\s*)person=([\w.-]+)/.exec(cookie ?? "")?.[1], "session"); return v?.person; },
    sessionFor: (person) => sign({ kind: "session", person, until: Date.now() + 8 * HOUR }),
    async begin(then) {
      const s = await at(), p = engine.pkce(), state = engine.random(), mark = engine.random(), nonce = engine.random();
      for (const [k, v] of begun) if (v.until < Date.now()) begun.delete(k);
      begun.set(state, { then, mark, nonce, verifier: p.verifier, until: Date.now() + 10 * 60_000 });
      const to = new URL(s.authorize);
      for (const [k, v] of Object.entries({ response_type: "code", client_id: client.id, redirect_uri: `${address}/person/back`, scope: "openid profile email", state, nonce, code_challenge: p.challenge, code_challenge_method: "S256" })) to.searchParams.set(k, v);
      return { to: to.href, mark };
    },
    async finish(state, mark, code) {
      const s = begun.get(state); begun.delete(state);
      if (!s || !code || s.until < Date.now() || !same(mark ?? "", s.mark)) return undefined;
      const r = await net((await at()).token, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: `${address}/person/back`, code_verifier: s.verifier, client_id: client.id, ...(client.secret ? { client_secret: client.secret } : {}) }).toString() });
      const got = await r.json().catch(() => ({})); if (!r.ok || !got.id_token) throw new Error(`the company's sign-in answered ${r.status}`);
      // It came straight from the sign-in server over https, in answer to a code only this service had.
      const c = JSON.parse(Buffer.from(got.id_token.split(".")[1], "base64url").toString("utf8")), aud = [c.aud].flat();
      if (c.iss?.replace(/\/$/, "") !== issuer || !aud.includes(client.id) || (aud.length > 1 && c.azp !== client.id) || !(c.exp * 1000 > Date.now()) || !same(c.nonce ?? "", s.nonce)) throw new Error("the company's sign-in gave something that is not for this service");
      const email = c.email_verified === false ? undefined : c.email ?? (String(c.preferred_username ?? "").includes("@") ? c.preferred_username : undefined);
      return { person: { id: String(c.sub), name: String(c.name ?? email ?? c.sub).slice(0, 200), ...(email ? { email: String(email) } : {}), ...(Array.isArray(c.groups) ? { groups: c.groups.map(String).slice(0, 200) } : {}) }, then: s.then };
    },

    // ---- programs that speak MCP: each is told its name, asks the person, and is given a key of theirs
    says: () => ({ issuer: address, authorization_endpoint: `${address}/authorize`, token_endpoint: `${address}/token`, registration_endpoint: `${address}/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] }),
    resource: () => ({ resource: `${address}/mcp`, resource_name: title, authorization_servers: [address], bearer_methods_supported: ["header"] }),
    register(b) {
      const back = Array.isArray(b?.redirect_uris) ? b.redirect_uris.map(String) : [], fine = (u) => { try { const x = new URL(u); return !x.hash && !x.username && (x.protocol === "https:" || (x.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(x.hostname))); } catch { return false; } };
      if (!back.length || back.length > 10 || !back.every(fine)) return undefined;
      const name = String(b.client_name ?? "A program").slice(0, 80);
      return { client_id: sign({ kind: "program", name, back, until: Date.now() + 3650 * 24 * HOUR }), client_name: name, redirect_uris: back, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
    },
    /** What a program asks for, or why it is not listened to. */
    asked(q) {
      const c = open(q.get("client_id"), "program"), back = q.get("redirect_uri") ?? (c?.back.length === 1 ? c.back[0] : undefined);
      if (!c || !back || !c.back.includes(back)) return { no: "This program is not known here." };
      if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256" || !/^[\w-]{43}$/.test(q.get("code_challenge") ?? "")) return { no: "This program does not sign in the way that is asked for here." };
      if (q.get("resource") && q.get("resource").replace(/\/$/, "") !== `${address}/mcp`) return { no: "This program asked for something else than this agent." };
      return { name: c.name, back, client: hash(q.get("client_id")), challenge: q.get("code_challenge"), state: q.get("state") };
    },
    codeFor(a, person) { const to = new URL(a.back); to.searchParams.set("code", sign({ kind: "code", person, client: a.client, back: a.back, challenge: a.challenge, once: once(), until: Date.now() + 60_000 })); if (a.state) to.searchParams.set("state", a.state); return to.href; },
    async token(form) {
      const give = (person, client) => ({ access_token: sign({ kind: "access", person, until: Date.now() + HOUR }), token_type: "Bearer", expires_in: 3600, refresh_token: sign({ kind: "again", person, client, once: once(), until: Date.now() + 30 * 24 * HOUR }) });
      const client = hash(form.get("client_id") ?? "");
      if (form.get("grant_type") === "authorization_code") { const c = open(form.get("code"), "code"); return c && c.client === client && c.back === (form.get("redirect_uri") ?? c.back) && same(hash(form.get("code_verifier") ?? ""), c.challenge) && await first(c) ? give(c.person, client) : undefined; }
      if (form.get("grant_type") === "refresh_token") { const c = open(form.get("refresh_token"), "again"); return c && c.client === client && await first(c) ? give(c.person, client) : undefined; }
      return undefined;
    },
    bearer: (header) => open(/^Bearer ([\w.-]+)$/i.exec(header ?? "")?.[1], "access")?.person,
  };
}
