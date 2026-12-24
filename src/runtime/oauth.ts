// Getting a sign-in from a vendor, and a new one before it runs out: a code with PKCE, a code typed on another page, an
// application of its own, a signed statement. Nothing here keeps anything, and no error it throws has a secret in it.
import { createHash, createPrivateKey, randomBytes, sign } from "node:crypto";

export type Net = (url: string, init: { method: string; headers: Record<string, string>; body?: string | Uint8Array; signal?: AbortSignal | undefined }) => Promise<Response>;
/** The vendor said no, in its own words. `code`: "invalid_grant". */
export class Turned extends Error { readonly code: string; readonly status: number; constructor(says: string, code = "", status = 0) { super(says); this.code = code; this.status = status; } }
export interface App { id: string; secret?: string | undefined }
export interface Tokens {
  token: string; refresh?: string;
  /** When it runs out, in milliseconds. Absent: the vendor did not say. */
  until?: number;
  scopes?: string[];
  /** What else came with it: { instance_url, realmId }. No secrets. */
  more: Record<string, string>;
}

/** Only over https, or to this machine itself. No redirects: what is sent holds a secret. */
export function netOf(near = (host: string) => host === "localhost" || host === "127.0.0.1" || host === "[::1]"): Net {
  return async (url, init) => {
    const u = new URL(url); if (u.protocol !== "https:" && !(u.protocol === "http:" && near(u.hostname))) throw new Turned(`${u.origin} is not a safe address: it has to begin with https`);
    if (u.username || u.password) throw new Turned("An address may not have a name or a password in it");
    return fetch(u, { ...init, redirect: "manual", signal: AbortSignal.any([AbortSignal.timeout(30_000), ...(init.signal ? [init.signal] : [])]) } as RequestInit);
  };
}

const url64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
export const random = (n = 32) => randomBytes(n).toString("base64url");
export function pkce(): { verifier: string; challenge: string } { const verifier = random(48); return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") }; }
export function authorizeAt(authorize: string, o: { client: string; back?: string | undefined; state: string; challenge: string; scopes?: string[]; ask?: Record<string, string> | undefined }): string {
  const u = new URL(authorize);
  for (const [k, v] of Object.entries({ response_type: "code", client_id: o.client, ...(o.back ? { redirect_uri: o.back } : {}), ...(o.scopes?.length ? { scope: o.scopes.join(" ") } : {}), state: o.state, code_challenge: o.challenge, code_challenge_method: "S256", ...o.ask })) u.searchParams.set(k, v);
  return u.href;
}

const HIDDEN = /token|secret|password|assertion|code|signature|key$/i;
const wipe = (s: string, secrets: (string | undefined)[]) => secrets.filter((x): x is string => !!x && x.length > 3).reduce((t, x) => t.replaceAll(x, "[secret]").replaceAll(encodeURIComponent(x), "[secret]"), s);
async function read(r: Response): Promise<Record<string, unknown>> {
  const t = (await r.text()).slice(0, 200_000); try { const v = JSON.parse(t) as unknown; if (typeof v === "object" && v && !Array.isArray(v)) return v as Record<string, unknown>; } catch { /* A form, or a page. */ }
  return /^[\w.-]+=/.test(t) ? Object.fromEntries(new URLSearchParams(t)) : t.trim() && !t.trimStart().startsWith("<") ? { error_description: t.trim().slice(0, 300) } : {};
}
const word = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");

/** Asks a token address. The id and secret go in the form; where the vendor wants them in the header instead, they are sent so once. */
export async function askToken(net: Net, at: string, form: Record<string, string | undefined>, app?: App, now = Date.now(), signal?: AbortSignal): Promise<Tokens> {
  const secrets = [...Object.entries(form).filter(([k]) => HIDDEN.test(k)).map(([, v]) => v), app?.secret];
  const send = async (basic: boolean) => {
    const q = new URLSearchParams(); for (const [k, v] of Object.entries(form)) if (v !== undefined) q.set(k, v);
    if (app && !basic) { q.set("client_id", app.id); if (app.secret) q.set("client_secret", app.secret); }
    let r: Response; try { r = await net(at, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", ...(basic && app ? { authorization: `Basic ${Buffer.from(`${encodeURIComponent(app.id)}:${encodeURIComponent(app.secret ?? "")}`).toString("base64")}` } : {}) }, body: q.toString(), signal }); }
    catch (e) { if (e instanceof Turned) throw e; throw new Turned(`${new URL(at).host} could not be reached`, "unreached"); }
    return { r, v: await read(r) };
  };
  let { r, v } = await send(false);
  if (app?.secret && (r.status === 401 || /^invalid_client$/.test(word(v.error)))) ({ r, v } = await send(true));
  if (r.status >= 300 && r.status < 400) throw new Turned(`${new URL(at).host} sent the request to another address, which was not followed`, "", r.status);
  const user = typeof v.authed_user === "object" && v.authed_user ? (v.authed_user as Record<string, unknown>) : undefined, token = word(v.access_token) || word(user?.access_token) || word(v.token);
  if (!r.ok || !token || v.error) {
    const said = typeof v.error === "object" && v.error ? word((v.error as Record<string, unknown>).message) : "", says = word(v.error_description) || said || word(v.message) || word(v.error) || `it answered ${r.status}`;
    throw new Turned(wipe(says, secrets).slice(0, 300), word(v.error), r.status);
  }
  const left = Number(v.expires_in), scope = v.scope ?? v.scopes;
  return {
    token, ...(word(v.refresh_token) ? { refresh: word(v.refresh_token) } : {}), ...(Number.isFinite(left) && left > 0 ? { until: now + left * 1000 } : {}),
    ...(typeof scope === "string" && scope ? { scopes: scope.split(/[\s,]+/).filter(Boolean) } : Array.isArray(scope) ? { scopes: scope.map(String) } : {}),
    more: Object.fromEntries(Object.entries(v).filter(([k, x]) => (typeof x === "string" || typeof x === "number") && !HIDDEN.test(k) && !/^(expires_in|scope|scopes|ok)$/.test(k)).map(([k, x]) => [k, String(x).slice(0, 500)])),
  };
}

/** One of its own for each hour, signed with the key that only this machine has. */
export function statement(o: { key: string; kid?: string | undefined; iss: string; sub?: string | undefined; aud: string; scope?: string | undefined; now?: number }): string {
  let key; try { key = createPrivateKey(o.key.includes("\\n") && !o.key.includes("\n") ? o.key.replaceAll("\\n", "\n") : o.key); } catch { throw new Turned("The private key could not be read. It begins with -----BEGIN and is taken whole."); }
  const ec = key.asymmetricKeyType === "ec", at = Math.floor((o.now ?? Date.now()) / 1000);
  const head = url64(JSON.stringify({ alg: ec ? "ES256" : key.asymmetricKeyType === "ed25519" ? "EdDSA" : "RS256", typ: "JWT", ...(o.kid ? { kid: o.kid } : {}) })), body = url64(JSON.stringify({ iss: o.iss, sub: o.sub ?? o.iss, aud: o.aud, ...(o.scope ? { scope: o.scope } : {}), iat: at, exp: at + 3000, jti: random(12) }));
  return `${head}.${body}.${url64(sign(key.asymmetricKeyType === "ed25519" ? null : "sha256", Buffer.from(`${head}.${body}`), ec ? { key, dsaEncoding: "ieee-p1363" } : key))}`;
}

/** What it takes to get another without the person. Kept with the sign-in, and copied with it into a written project. */
export type Renewal =
  | { by: "refresh"; at: string; app: App; refresh: string; ask?: Record<string, string> }
  | { by: "client"; at: string; app: App; scopes?: string[]; ask?: Record<string, string> }
  | { by: "jwt"; at: string; key: string; kid?: string; iss: string; sub?: string; scopes?: string[] };
export async function renew(net: Net, r: Renewal, now = Date.now(), signal?: AbortSignal): Promise<Tokens> {
  if (r.by === "refresh") { const t = await askToken(net, r.at, { grant_type: "refresh_token", refresh_token: r.refresh, ...r.ask }, r.app, now, signal); return { refresh: r.refresh, ...t }; }
  if (r.by === "client") return askToken(net, r.at, { grant_type: "client_credentials", ...(r.scopes?.length ? { scope: r.scopes.join(" ") } : {}), ...r.ask }, r.app, now, signal);
  const scope = r.scopes?.join(" "), assertion = statement({ key: r.key, kid: r.kid, iss: r.iss, sub: r.sub, aud: r.at, scope, now });
  return askToken(net, r.at, { grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }, undefined, now, signal);
}

/** What a sign-in server says of itself. */
export interface Server { issuer: string; authorize?: string; token: string; register?: string; device?: string; revoke?: string; pkce: boolean; says?: boolean; document?: boolean }
export async function serverAt(net: Net, issuer: string, signal?: AbortSignal): Promise<Server | undefined> {
  const u = new URL(issuer), path = u.pathname.replace(/\/+$/, "");
  for (const at of [`${u.origin}/.well-known/oauth-authorization-server${path}`, `${u.origin}/.well-known/openid-configuration${path}`, `${u.origin}${path}/.well-known/openid-configuration`]) {
    let v: Record<string, unknown>; try { const r = await net(at, { method: "GET", headers: { accept: "application/json" }, signal }); if (!r.ok) continue; v = await read(r); } catch { continue; }
    if (!word(v.token_endpoint) || !word(v.issuer)) continue;
    // Another server's own words about itself would let it take the place of this one.
    if (word(v.issuer).replace(/\/+$/, "") !== issuer.replace(/\/+$/, "")) throw new Turned(`${u.host} says it is ${word(v.issuer).slice(0, 120)}, so it was not used`, "issuer");
    return { issuer: word(v.issuer), token: word(v.token_endpoint), ...(word(v.authorization_endpoint) ? { authorize: word(v.authorization_endpoint) } : {}), ...(word(v.registration_endpoint) ? { register: word(v.registration_endpoint) } : {}), ...(word(v.device_authorization_endpoint) ? { device: word(v.device_authorization_endpoint) } : {}), ...(word(v.revocation_endpoint) ? { revoke: word(v.revocation_endpoint) } : {}), pkce: Array.isArray(v.code_challenge_methods_supported) && v.code_challenge_methods_supported.includes("S256"), ...(v.authorization_response_iss_parameter_supported === true ? { says: true } : {}), ...(v.client_id_metadata_document_supported === true ? { document: true } : {}) };
  }
  return undefined;
}

export interface Device { code: string; show: string; at: string; every: number; until: number }
export async function deviceCode(net: Net, at: string, client: string, scopes: string[], now = Date.now()): Promise<Device> {
  const r = await net(at, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams({ client_id: client, ...(scopes.length ? { scope: scopes.join(" ") } : {}) }).toString() }), v = await read(r);
  if (!r.ok || !word(v.device_code) || !word(v.user_code)) throw new Turned((word(v.error_description) || word(v.error) || `it answered ${r.status}`).slice(0, 300), word(v.error), r.status);
  return { code: word(v.device_code), show: word(v.user_code), at: word(v.verification_uri_complete) || word(v.verification_uri) || word(v.verification_url), every: Math.max(1, Number(v.interval) || 5), until: now + (Number(v.expires_in) || 900) * 1000 };
}
/** Asks until the person has typed it, said no, or run out of time. */
export async function devicePoll(net: Net, at: string, d: Device, app: App, wait: (ms: number) => Promise<void>, signal?: AbortSignal): Promise<Tokens> {
  for (let every = d.every; ; ) {
    await wait(every * 1000); if (signal?.aborted) throw new Turned("It was stopped", "stopped"); if (Date.now() > d.until) throw new Turned("The code ran out before it was typed", "expired_token");
    try { return await askToken(net, at, { grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: d.code }, app, Date.now(), signal); }
    catch (e) { if (!(e instanceof Turned)) throw e; if (e.code === "slow_down") every += 5; else if (e.code !== "authorization_pending") throw e; }
  }
}
