// Puts a sign-in on a request. Where the tokens come from is in signin.ts.
import { createHash, createHmac, randomUUID } from "node:crypto";
import type { Auth } from "../catalogue/types.ts";
import { placeOf, type Wire } from "./wire.ts";

/** What signing needs. `token` for all but basic and signed. */
export interface Credential { token?: string; user?: string; secret?: string; [more: string]: string | undefined }

const base64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const strict = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

export function signed(wire: Wire, auth: Auth | undefined, c: Credential, now = Date.now()): Wire {
  if (!auth) return wire;
  const url = new URL(wire.url), headers = { ...wire.headers };
  if (auth.kind === "key") {
    if (!c.token) throw new Error("there is no key to sign in with");
    if (auth.in === "path") {
      if (!/^[\w.~:%@!$&'()*+,;=-]+$/.test(c.token) || /^\.+$/.test(c.token)) throw new Error("the key holds signs that cannot stand in an address, so it was not sent");
      if (!url.pathname.includes(placeOf(auth.name))) throw new Error("the address has no place for the key");
      url.pathname = url.pathname.replace(placeOf(auth.name), () => encodeURIComponent(c.token!).replaceAll("%3A", ":"));
    } else if (auth.in === "query") url.searchParams.set(auth.name, c.token);
    else headers[auth.name] = `${auth.prefix ? auth.prefix.trimEnd() + (/[\s=:]$/.test(auth.prefix) || !/\w$/.test(auth.prefix) ? auth.prefix.slice(auth.prefix.trimEnd().length) : " ") : ""}${c.token}`;
  } else if (auth.kind === "basic") headers.Authorization = `Basic ${base64(`${c.user ?? ""}:${c.secret ?? ""}`)}`;
  else if (auth.kind === "signed" && /oauth ?1|tba|token.based|hmac-sha256$/i.test(auth.scheme) && !/aws|sigv4/i.test(auth.scheme)) headers.Authorization = oauth1(wire, url, c, now);
  else if (auth.kind === "signed" && /aws|sigv4/i.test(auth.scheme)) return aws(wire, url, c, now);
  else { if (!c.token) throw new Error("there is no token to sign in with"); headers.Authorization = `Bearer ${c.token}`; }
  return { ...wire, url: url.href, headers };
}

/** OAuth 1.0a with HMAC-SHA256, as NetSuite's token based sign-in asks for. */
function oauth1(wire: Wire, url: URL, c: Credential, now: number): string {
  const own: Record<string, string> = { oauth_consumer_key: c.consumer_key ?? c.user ?? "", oauth_token: c.token_id ?? c.token ?? "", oauth_signature_method: "HMAC-SHA256", oauth_timestamp: String(Math.floor(now / 1000)), oauth_nonce: randomUUID().replaceAll("-", ""), oauth_version: "1.0" };
  const all = [...url.searchParams, ...Object.entries(own)].map(([k, v]) => [strict(k), strict(v)] as const).sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : 1) : a[0] < b[0] ? -1 : 1));
  const base = [wire.method.toUpperCase(), strict(url.origin + url.pathname), strict(all.map(([k, v]) => `${k}=${v}`).join("&"))].join("&");
  own.oauth_signature = createHmac("sha256", `${strict(c.consumer_secret ?? c.secret ?? "")}&${strict(c.token_secret ?? "")}`).update(base).digest("base64");
  return `OAuth ${c.realm ? `realm="${strict(c.realm)}", ` : ""}${Object.entries(own).map(([k, v]) => `${k}="${strict(v)}"`).join(", ")}`;
}

function aws(wire: Wire, url: URL, c: Credential, now: number): Wire {
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, ""), day = stamp.slice(0, 8);
  const parts = url.hostname.split("."), service = c.service ?? parts[0]!, region = c.region ?? (parts.length > 3 ? parts[1]! : "us-east-1");
  const hash = (v: string | Uint8Array) => createHash("sha256").update(v).digest("hex");
  const headers: Record<string, string> = { ...wire.headers, host: url.host, "x-amz-date": stamp, ...(c.session ? { "x-amz-security-token": c.session } : {}) };
  const low = Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v.trim().replace(/\s+/g, " ")] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const names = low.map(([k]) => k).join(";"), body = hash(wire.body ?? "");
  const query = [...url.searchParams].map(([k, v]) => `${strict(k)}=${strict(v)}`).sort().join("&");
  const path = url.pathname.split("/").map((p) => (service === "s3" ? p : strict(p))).join("/") || "/";
  const asked = [wire.method.toUpperCase(), path, query, ...low.map(([k, v]) => `${k}:${v}`), "", names, body].join("\n"), scope = `${day}/${region}/${service}/aws4_request`;
  const key = [day, region, service, "aws4_request"].reduce<string | Buffer>((k, v) => createHmac("sha256", k).update(v).digest(), `AWS4${c.secret ?? ""}`);
  const { host: _, ...sent } = headers;
  return { ...wire, url: url.href, headers: { ...sent, Authorization: `AWS4-HMAC-SHA256 Credential=${c.user ?? ""}/${scope}, SignedHeaders=${names}, Signature=${createHmac("sha256", key).update(["AWS4-HMAC-SHA256", stamp, scope, hash(asked)].join("\n")).digest("hex")}` } };
}
