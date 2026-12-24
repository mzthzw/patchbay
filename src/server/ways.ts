// The ways into a platform, best first, worked out from what its vendor writes: catalogue/facts where there are some, and
// the kinds of sign-in in its description where there are none. Nothing here is about any one platform.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Facts, Way } from "../catalogue/facts.ts";
import type { Auth, Platform } from "../catalogue/types.ts";
import type { SignIn } from "./connect.ts";

type Field = SignIn["fields"][number];
/** What a way in needs behind the page. */
export interface WayIn extends SignIn { how?: Auth | undefined; back?: Way["back"] | undefined }
export interface OwnServer { url: string; auth: string; register: string; page: string; public?: { kind: "pkce" | "device"; page: string } }

const RANK: SignIn["kind"][] = ["mcp", "public", "device", "app", "account", "key"];
const SAYS: Record<SignIn["kind"], string> = {
  mcp: "One press. Nothing to set up first.", public: "Sign in in the browser. No secret is needed.", device: "A short code, typed on their page.",
  app: "An application of your own, made once. After that it is one press.", account: "An account of its own, with nobody signed in. For work that runs by itself.", key: "A key or a password, pasted once.",
};
export const bare = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, "");
/** The name an address or a request knows a field by: "tenant_id" fills {tenant}. */
export function fits(names: readonly string[], field: string): string | undefined {
  const f = bare(field), short = f.replace(/(id|name|url)$/, "");
  return names.find((n) => bare(n) === f) ?? names.find((n) => bare(n).replace(/(id|name|url)$/, "") === short);
}
const ID = (f: string) => /^(client|app|application|consumer)(id|key)$/.test(bare(f)), SECRET = (f: string) => /^(client|app|consumer)secret$/.test(bare(f));
export const isId = ID, isSecret = SECRET;

/** What a platform wants with every call beside the sign-in, sorted by where it comes from. */
export interface Extra {
  fixed: { in: "header" | "query"; name: string; value: string }[];
  /** Read with the new sign-in: the first one it reaches. */
  fetch: { in: "header" | "query" | "path"; name: string; field: string; at: string; host?: string }[];
  /** Come back with the person or the token. */
  back: { name: string; host?: true }[];
  ask: (Field & { in: "header" | "query" | "path" })[];
  /** The token goes under another name than the usual. */
  token?: Extract<Auth, { kind: "key" }>;
}
export function extrasOf(platform: Platform, facts: Facts | undefined): Extra {
  const out: Extra = { fixed: [], fetch: [], back: [], ask: [] }, keys = platform.auth.flatMap((a) => (a.kind === "key" ? [bare(a.name)] : []));
  for (const a of facts?.always ?? []) {
    const v = a.value.trim(), sent = /(?:sent|send calls) to the (\w+) returned with the token/i.exec(v), got = /^(\w+) from GET ([^\s;]+?),?(?:[\s;]|$)/.exec(v), such = /version|revision/i.test(a.name) ? /such as (\d[\w.-]*\w)/.exec(v) : null;
    const plain = /^(?:application\/[\w.+-]+(?:; ?[\w=.]+)*|\d[\w.-]*)(?=$| \()/.exec(v)?.[0] ?? (/;/.test(v) ? undefined : such?.[1]), under = /^(\S+) <access token>$/.exec(v);
    if (sent) out.back.push({ name: sent[1]!, host: true });
    else if (/returned (on the sign-in redirect|with the token)/i.test(v)) out.back.push({ name: a.name });
    else if (got) { const host = /call that account's (\w+)/i.exec(v); out.fetch.push({ in: a.in, name: a.name, field: got[1]!, at: got[2]!, ...(host ? { host: host[1]! } : {}) }); }
    else if (under) out.token = { kind: "key", in: "header", name: a.name, prefix: `${under[1]} ` };
    else if (a.in === "header" && /^the (access )?token\b/i.test(v) && !keys.includes(bare(a.name))) out.token = { kind: "key", in: "header", name: a.name };
    else if (a.in !== "path" && plain && bare(a.name) !== "contenttype") out.fixed.push({ in: a.in, name: a.name, value: plain });
    else if (/^(authorization|useragent|ifmatch|contenttype|accept)$/.test(bare(a.name)) || keys.includes(bare(a.name)) || /\b(key|token)\b/i.test(v) || /optional|recommended|without it/i.test(v)) continue;
    else out.ask.push({ in: a.in, name: a.name, label: words(a.name), secret: false, find: `${v.charAt(0).toUpperCase()}${v.slice(1)}`, ...(a.in !== "path" || platform.host.includes(`{${a.name}}`) ? { optional: true as const } : {}) });
  }
  return out;
}
const words = (n: string) => { const s = n.replace(/^X-/i, "").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").toLowerCase().trim(); return s.charAt(0).toUpperCase() + s.slice(1); };

/** Kinds of signature the runtime can make. */
const signs = (scheme: string) => (/aws|sigv4/i.test(scheme) ? "aws" : /oauth ?1|tba|token.based/i.test(scheme) ? "oauth1" : undefined);
function plainFields(a: Auth): Field[] {
  const f = (name: string, label: string, secret: boolean, find = "", more: Partial<Field> = {}): Field => ({ name, label, secret, find, ...more });
  switch (a.kind) {
    case "oauth-code": case "oauth-client": return [f("client_id", "Client ID", false, "On the page of your application"), f("client_secret", "Client secret", true, "Beside the client ID, often shown once")];
    case "key": return [f("token", a.name && !/^authorization$/i.test(a.name) ? words(a.name) : "Key", true, "In the settings of your account, under API or developer")];
    case "basic": return [...(a.user ? [f("username", a.user, a.secret === "", "")] : []), ...(a.secret ? [f("password", a.secret, true, "")] : [])];
    case "jwt": return [f("client_id", "Client ID or issuer", false, a.note), f("subject", "User it acts as", false, "Leave empty where it acts as itself", { optional: true }), f("private_key", "Private key", true, "The whole file, from -----BEGIN")];
    case "signed": return signs(a.scheme) === "aws" ? [f("user", "Access key ID", false), f("secret", "Secret access key", true), f("region", "Region", false, "Leave empty to take it from the address", { optional: true })]
      : [f("consumer_key", "Consumer key", false), f("consumer_secret", "Consumer secret", true), f("token_id", "Token", false), f("token_secret", "Token secret", true)];
  }
}
const NAME: Record<Auth["kind"], string> = { "oauth-code": "Sign in with your own application", "oauth-client": "An application of its own", key: "API key", basic: "Name and password", jwt: "A signed statement", signed: "Signed requests" };
const KIND: Record<Auth["kind"], SignIn["kind"]> = { "oauth-code": "app", "oauth-client": "account", jwt: "account", signed: "key", key: "key", basic: "key" };

let own: { root: string; all: Record<string, OwnServer> } | undefined;
export function ownServer(root: string, id: string): OwnServer | undefined {
  if (own?.root !== root) { const f = join(root, "catalogue/facts/mcp.json"); own = { root, all: existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as Record<string, OwnServer>) : {} }; }
  return own.all[id];
}

export function waysOf(platform: Platform, facts: Facts | undefined, o: { back: string; scopes?: string[]; server?: OwnServer | undefined; to?: "sandbox" | "live" }): WayIn[] {
  const extra = extrasOf(platform, facts), scopes = o.scopes ?? [], name = platform.name, out: WayIn[] = [];
  if (!platform.auth.length && !facts?.ways.length) return [{ id: "open", kind: "key", auth: "key", name: "No sign-in", as: "service", says: `${name} is open to everyone, so there is nothing to give.`, steps: [], fields: platform.blanks.map((b) => blank(b)), from: platform.site }];
  const add = (w: Way | undefined, a: Auth | undefined, i: number) => {
    const auth = (w?.auth ?? a!.kind) as Way["auth"], back = w?.back, how = a;
    let fields: Field[] = (w?.fields ?? plainFields(a!)).map((f) => ({ ...f })); const has = fields.map((f) => f.name);
    // Blanks in its address, and what it wants with every call. Those that come back with the sign-in need not be typed.
    const comes = auth === "oauth-code" && extra.back.length > 0;
    for (const b of platform.blanks) if (!fits(has, b.name)) fields.push({ ...blank(b), ...(comes ? { optional: true as const } : {}) });
    for (const x of extra.ask) if (!fits([...has, ...platform.blanks.map((b) => b.name)], x.name)) { const { in: _, ...f } = x; fields.push(f); }
    const code = auth === "oauth-code", kind: SignIn["kind"] = code && back === "device" ? "device" : KIND[auth], make = w?.make, copy = [...(code && kind === "app" && back !== "paste" ? [{ label: "Redirect address", value: o.back }] : []), ...(scopes.length && auth.startsWith("oauth") ? [{ label: "Rights", value: scopes.join(" ") }] : [])];
    const base = { auth, name: w?.name ?? NAME[auth], as: w?.as ?? (code ? "person" as const : "service" as const), ...(w?.lasts ? { lasts: w.lasts } : {}), from: w?.from ?? platform.site, how, back };
    const steps = (secret: boolean): SignIn["steps"] => [
      ...(code || auth === "oauth-client" || auth === "jwt" ? [{ says: `Make an application at ${name}${secret ? "" : ", as one without a secret"}, and give it these.`, ...(make ? { at: make } : {}), ...(copy.length ? { copy } : {}) }] : make ? [{ says: `Make it at ${name}.`, at: make }] : []),
      { says: `Copy ${list(fields.filter((f) => !f.optional && (secret || !SECRET(f.name))).map((f) => f.label))} here.` },
    ];
    const cannot = back === "https-only" ? `${name} only sends people back to an https address, and this machine has none.` : how === undefined ? `Its description does not say where this sign-in is done.` : how.kind === "signed" && !signs(how.scheme) ? `${name} wants each call signed in a way of its own, which Patchbay cannot do yet: ${how.scheme}.` : undefined;
    const says = back === "unknown" ? `${SAYS[kind]} ${name} does not say whether it sends people back to a machine like this, so it is tried.` : SAYS[kind];
    if (code && o.server?.public && !cannot) {
      const k = o.server.public.kind === "device" ? "device" as const : "public" as const, open = fields.filter((f) => !SECRET(f.name));
      out.push({ ...base, id: `${k}-${i}`, kind: k, name: k === "device" ? "A code on their page" : "Sign in without a secret", says: SAYS[k], steps: [{ says: `Make an application at ${name}, as one without a secret, and give it these.`, ...(make ? { at: make } : {}), ...(copy.length ? { copy } : {}) }, { says: `Copy ${list(open.filter((f) => !f.optional).map((f) => f.label))} here.` }], fields: open, from: o.server.public.page });
    }
    out.push({ ...base, id: `${auth}-${i}`, kind, says, steps: steps(true), fields, ...(cannot ? { cannot } : {}) });
  };
  if (facts?.ways.length) facts.ways.forEach((w, i) => add(w, platform.auth.find((a) => a.kind === w.auth) ?? (w.auth === "key" ? { kind: "key", in: "header", name: "Authorization", prefix: "Bearer " } : w.auth === "basic" ? { kind: "basic", user: "", secret: "" } : undefined), i));
  else platform.auth.forEach((a, i) => { if (a.kind !== "key" || platform.auth.findIndex((x) => x.kind === "key") === i) add(undefined, a, i); });
  return out.sort((a, b) => Number(!!a.cannot) - Number(!!b.cannot) || RANK.indexOf(a.kind) - RANK.indexOf(b.kind));
}
const blank = (b: Platform["blanks"][number]): Field => ({ name: b.name, label: b.label, secret: false, find: "In the address you open it at", example: b.example });
const list = (l: string[]) => (l.length < 2 ? (l[0] ?? "what it gives") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);
export const shownWay = ({ how: _, back: __, ...w }: WayIn): SignIn => w;
