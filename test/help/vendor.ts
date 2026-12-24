// A vendor of our own to sign in to: it holds to the rules real ones hold to, and refuses what they refuse.
import { createHash, generateKeyPairSync, randomBytes, verify } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export interface Vendor { at: string; seen: { method: string; path: string; auth: string; headers: Record<string, unknown>; form: Record<string, string> }[]; /** What to do wrong, or differently, from now on. */ how: { life?: number; iss?: string; denies?: boolean; down?: boolean; scopes?: string; keepsRefresh?: boolean; basicOnly?: boolean; pendingFor?: number; says?: string }; kill(token?: string): void; tokens: Map<string, { until: number; who: string }>; refreshes: Set<string>; revoked: string[]; approve(url: string): Promise<URL>; close(): Promise<void>; pem: string }
export const APP = { id: "app-4471", secret: "sec-7hQ2vWm9LrT4", key: "key-93bXkPz71QdM", password: "pass-Wn5cRy28Ltq" };

export async function vendor(): Promise<Vendor> {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), codes = new Map<string, { challenge: string; back: string; client: string; scope: string }>(), devices = new Map<string, number>(), tokens: Vendor["tokens"] = new Map(), refreshes = new Set<string>(), revoked: string[] = [], how: Vendor["how"] = {}, seen: Vendor["seen"] = [];
  const word = (n = 18) => randomBytes(n).toString("base64url");
  const give = (r: ServerResponse, status: number, v: unknown) => { r.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v)); };
  const mint = (who: string, refresh: boolean, scope?: string) => { const t = `tok-${word()}`, life = how.life ?? 3600, f = `ref-${word()}`; tokens.set(t, { until: Date.now() + life * 1000, who }); if (refresh) refreshes.add(f); return { access_token: t, token_type: "Bearer", expires_in: life, ...(refresh ? { refresh_token: f } : {}), ...(scope ?? how.scopes ? { scope: how.scopes ?? scope } : {}), region_name: "north" }; };
  const server = createServer((q: IncomingMessage, r: ServerResponse) => {
    const parts: Buffer[] = []; q.on("data", (d: Buffer) => parts.push(d)); q.on("end", () => {
      const url = new URL(q.url ?? "/", at), body = Buffer.concat(parts).toString("utf8"), form = Object.fromEntries(new URLSearchParams(/x-www-form/.test(String(q.headers["content-type"])) ? body : "")), auth = String(q.headers.authorization ?? "");
      seen.push({ method: q.method!, path: url.pathname + url.search, auth, headers: q.headers, form });
      if (how.down) { q.socket.destroy(); return; }
      if (url.pathname === "/.well-known/oauth-authorization-server") return give(r, 200, { issuer: how.iss ?? at, authorization_endpoint: `${at}/authorize`, token_endpoint: `${at}/token`, device_authorization_endpoint: `${at}/device`, revocation_endpoint: `${at}/revoke`, registration_endpoint: `${at}/register`, code_challenge_methods_supported: ["S256"], authorization_response_iss_parameter_supported: true });
      if (url.pathname === "/authorize") {
        const p = url.searchParams, back = new URL(p.get("redirect_uri")!); back.searchParams.set("state", p.get("state")!); back.searchParams.set("iss", how.iss ?? at);
        if (how.denies) back.searchParams.set("error", "access_denied"); else { const code = `code-${word()}`; codes.set(code, { challenge: p.get("code_challenge")!, back: p.get("redirect_uri")!, client: p.get("client_id")!, scope: p.get("scope") ?? "" }); back.searchParams.set("code", code); }
        r.writeHead(302, { location: back.href }).end(); return;
      }
      if (url.pathname === "/device") { const d = `dev-${word()}`; devices.set(d, how.pendingFor ?? 1); return give(r, 200, { device_code: d, user_code: "KTRN-4827", verification_uri: `${at}/activate`, interval: 1, expires_in: 600 }); }
      if (url.pathname === "/revoke") { revoked.push(form.token ?? ""); refreshes.delete(form.token ?? ""); return give(r, 200, {}); }
      if (url.pathname === "/token") {
        const no = (error: string, says: string, status = 400) => give(r, status, { error, error_description: how.says ?? says }), basic = auth.startsWith("Basic ") ? Buffer.from(auth.slice(6), "base64").toString().split(":").map(decodeURIComponent) : undefined, id = basic?.[0] ?? form.client_id, secret = basic?.[1] ?? form.client_secret;
        if (form.grant_type === "urn:ietf:params:oauth:grant-type:jwt-bearer") {
          const [h, b, s] = form.assertion!.split("."), c = JSON.parse(Buffer.from(b!, "base64url").toString()) as Record<string, unknown>; if (!verify("sha256", Buffer.from(`${h}.${b}`), publicKey, Buffer.from(s!, "base64url"))) return no("invalid_grant", "the signature is wrong"); if (c.aud !== `${at}/token`) return no("invalid_grant", "wrong audience");
          return give(r, 200, mint(String(c.sub), false));
        }
        if (how.basicOnly && !basic) return no("invalid_client", "send the client in the header", 401);
        if (id !== APP.id || (form.grant_type !== "urn:ietf:params:oauth:grant-type:device_code" && secret !== APP.secret && form.grant_type !== "authorization_code") || (secret !== undefined && secret !== APP.secret)) return no("invalid_client", `the client secret ${secret} is not right`, 401);
        if (form.grant_type === "authorization_code") { const c = codes.get(form.code!); codes.delete(form.code!); if (!c) return no("invalid_grant", "the code was used already"); if (c.back !== form.redirect_uri) return no("invalid_grant", "another redirect address"); if (createHash("sha256").update(form.code_verifier ?? "").digest("base64url") !== c.challenge) return no("invalid_grant", "the verifier is wrong"); return give(r, 200, mint("ana.reyes@northwind.example", true, c.scope)); }
        if (form.grant_type === "refresh_token") { if (!refreshes.has(form.refresh_token!)) return no("invalid_grant", "that refresh token was used already"); if (!how.keepsRefresh) refreshes.delete(form.refresh_token!); return give(r, 200, mint("ana.reyes@northwind.example", !how.keepsRefresh)); }
        if (form.grant_type === "client_credentials") return give(r, 200, mint("service", false));
        const left = devices.get(form.device_code!); if (left === undefined) return no("expired_token", "no such code"); if (left > 0) { devices.set(form.device_code!, left - 1); return no("authorization_pending", "not yet"); } devices.delete(form.device_code!); return give(r, 200, mint("ana.reyes@northwind.example", true));
      }
      const t = auth.startsWith("Bearer ") ? tokens.get(auth.slice(7)) : undefined, key = q.headers["x-api-key"] === APP.key, pair = auth.startsWith("Basic ") && Buffer.from(auth.slice(6), "base64").toString() === `ana.reyes@northwind.example:${APP.password}`;
      if (!key && !pair && (!t || t.until < Date.now())) return give(r, 401, { message: `the token ${auth.replace(/^\w+ /, "") || String(q.headers["x-api-key"])} is not valid` });
      if (url.pathname === "/me") return give(r, 200, { email: t?.who ?? "ana.reyes@northwind.example", company: { name: "Northwind Office Supplies" } });
      if (url.pathname === "/tenants") return give(r, 200, [{ tenantId: "t-1", tenantName: "Northwind Office Supplies" }, { tenantId: "t-2", tenantName: "Harbour Tea" }]);
      if (url.pathname === "/file") { r.writeHead(302, { location: `http://127.0.0.1:${(server.address() as AddressInfo).port}/away` }).end(); return; }
      if (url.pathname === "/bills" && q.method === "GET") return give(r, 200, { bills: [{ id: "B-1", total: 120, supplier: "Harbour Tea" }] });
      if (url.pathname === "/bills") return give(r, 201, { id: "B-2", ...(JSON.parse(body || "{}") as object) });
      return give(r, 404, { message: "no such address" });
    });
  });
  await new Promise<void>((d) => server.listen(0, "localhost", d)); const at = `http://localhost:${(server.address() as AddressInfo).port}`;
  return {
    at, seen, how, tokens, refreshes, revoked, pem: privateKey.export({ type: "pkcs8", format: "pem" }) as string, kill(token) { for (const [k, t] of tokens) if (!token || k === token) t.until = 0; },
    /** What a person pressing "Allow" does: where they are sent back to. */
    async approve(url) { const r = await fetch(url, { redirect: "manual" }); return new URL(r.headers.get("location")!); },
    async close() { server.closeAllConnections(); await new Promise((d) => server.close(d)); },
  };
}
