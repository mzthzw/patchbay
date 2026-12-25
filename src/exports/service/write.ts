// The sign-in service as files: one for the service, with what this agent uses written into it, and one that says what to set.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlatformUse } from "../../blueprint/types.ts";
import type { Auth } from "../../catalogue/types.ts";
import { hostOf } from "../../runtime/wire.ts";
import { callsOn, scopesOf } from "../scopes.ts";
import { bundle } from "../bundle.ts";
import { nameOf, speech } from "../tool.ts";
import { Unwritable } from "../parts.ts";
import type { Whole } from "../types.ts";
import { alwaysOf, envName, tokenIn } from "./always.ts";

/** Whether a platform is spoken to in something else than JSON by any call the agent makes: the service then writes those calls and reads their answers. */
export function speaks(whole: Whole, use: PlatformUse): boolean {
  const known = SPEAKS.get(whole) ?? new Map<PlatformUse, boolean>(); SPEAKS.set(whole, known);
  if (!known.has(use)) known.set(use, callsOn(whole, use).some((c) => speech(c.op)));
  return known.get(use)!;
}
/** How the service signs in where a word in a header will not do: "aws" and "oauth1" sign every request, "jwt" a statement each hour. */
export const signing = (a: Auth | undefined): "aws" | "oauth1" | "jwt" | undefined => (a?.kind === "jwt" ? "jwt" : a?.kind !== "signed" ? undefined : /aws|sigv4/i.test(a.scheme) ? "aws" : /oauth ?1|tba|token.based/i.test(a.scheme) ? "oauth1" : undefined);
/** Every request has to be signed in a way that nothing here can do. */
export const unsigned = (a: Auth | undefined): a is Extract<Auth, { kind: "signed" }> => a?.kind === "signed" && !signing(a);
const SIGNS: Record<string, [string, string][]> = {
  aws: [["user", "Access key ID"], ["secret", "Secret access key"], ["region", "Region. Leave it empty to take it from the address"]],
  oauth1: [["consumer_key", "Consumer key"], ["consumer_secret", "Consumer secret"], ["token_id", "Token"], ["token_secret", "Token secret"]],
  jwt: [["client_id", "Client ID or issuer"], ["subject", "User it acts as. Leave it empty where it acts as itself"], ["private_key", "Private key, on one line with \\n where the lines end"]],
};
const SPEAKS = new WeakMap<Whole, Map<PlatformUse, boolean>>();

/** The part that turns JSON into what such a platform takes, and its answers into JSON: Patchbay's own, with the calls it is for. */
function writer(uses: { whole: Whole; use: PlatformUse }[]): string | undefined {
  const calls: Record<string, Record<string, unknown>> = {};
  for (const { whole, use } of uses) if (speaks(whole, use)) for (const { op } of callsOn(whole, use)) (calls[nameOf(use)] ??= {})[op.id] = { id: op.id, record: op.record, effect: op.effect, params: [], call: op.call, at: hostOf(op, whole.platforms[use.id]!).replace(/^https?:\/\/[^/]+/, "") + op.call.path.replace(/\?.*$/, ""), ...(op.media ? { media: op.media } : {}), ...(op.body ? { body: op.body } : {}), ...(op.result ? { result: op.result } : {}) };
  if (!Object.keys(calls).length) return undefined;
  return `// Writes calls for platforms that do not speak JSON, and reads what they answer. JSON comes in and JSON goes out.
${bundle("wire", ["runtime/wire.ts"])}

/** Each such call: where it goes, and what it takes and gives. */
const calls = ${JSON.stringify(calls)};

const here = { name: "", host: "https://here.invalid", blanks: [], auth: [] };
export const speaks = (platform) => Object.hasOwn(calls, platform);
/** Whether a call that is named is one of the agent's, and goes to its own address. */
export function fits(platform, name, method, path) {
  const op = Object.hasOwn(calls[platform], name) ? calls[platform][name] : undefined; if (!op || op.call.method !== method) return false;
  const want = op.at.split("/"), got = path.split("/"), rest = want.findIndex((x) => /^\\{\\+/.test(x));
  return (rest < 0 ? want.length === got.length : got.length >= want.length) && want.every((x, i) => (rest >= 0 && i >= rest) || (/\\{/.test(x) ? !!got[i] : x === got[i]));
}
/** A call with a field that is itself called "body" is given its fields by name, so that the whole is not taken for that field. */
const named = (op, given) => Object.hasOwn(op.body?.fields ?? {}, "body") && typeof given === "object" && given !== null && !Array.isArray(given);
export function write(platform, name, given) {
  const op = calls[platform][name], { base, ...call } = op.call, { headers, body } = wire.build({ ...op, call: { ...call, path: "/" } }, here, given === undefined ? {} : named(op, given) ? given : { body: given });
  return { body: body === undefined ? undefined : Buffer.from(body), headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) };
}
export function read(platform, name, reply) {
  const got = wire.answer(calls[platform][name], reply);
  return got.ok ? { status: got.status, body: JSON.stringify(got.value ?? null) } : { status: got.status >= 400 ? got.status : 502, body: JSON.stringify({ message: got.says, ...(got.code ? { code: got.code } : {}) }) };
}
`;
}

/** `uses`: each platform, with each agent that uses it: those of one team share a sign-in. */
export function service(title: string, uses: { whole: Whole; use: PlatformUse }[]): { path: string; text: string }[] {
  const env: string[] = [];
  const platforms = Object.fromEntries([...new Map(uses.map((x) => [nameOf(x.use), x])).entries()].map(([name, { whole, use: u }]) => {
    const all = uses.filter((x) => nameOf(x.use) === name), odd = all.find((x) => x.use.id !== u.id || x.use.as !== u.as || x.use.auth !== u.auth);
    if (odd) throw new Unwritable(`"${name}" means one thing in ${whole.blueprint.title} and another in ${odd.whole.blueprint.title}`, [{ at: `platforms.${name}`, step: "write", level: "stop", says: `${whole.blueprint.title} and ${odd.whole.blueprint.title} sign in to it in different ways. Give one of them another name.` }]);
    const p = whole.platforms[u.id]!, mine = all.flatMap((x) => callsOn(x.whole, x.use)), auth = p.auth.find((a) => a.kind === u.auth) ?? p.auth[0]!, bases = [...new Set(mine.map((c) => hostOf(c.op, p)))];
    // Every part of an address up to the path is fixed here, so a call can never be sent to another place.
    const base = (bases[0] ?? p.host).replace(/\{\+?([^{}]+)\}/g, (all, n: string) => u.where?.[n] ?? all), origin = base.startsWith("http") ? /^https?:\/\/[^/]+/.exec(base)![0] : base;
    const always = alwaysOf(whole.facts[u.id], origin), named = tokenIn(auth, whole.facts[u.id]);
    env.push("", `# ${p.name}`);
    if (auth.kind.startsWith("oauth")) env.push(`# The client of your own ${p.name} app.${auth.kind === "oauth-code" ? " Its redirect address is ADDRESS with /back after it." : ""}`, `${envName(name, "client_id")}=`, `${envName(name, "client_secret")}=`);
    else if (signing(auth)) for (const [f, says] of SIGNS[signing(auth)!]!) env.push(`# ${says}`, `${envName(name, f)}=`);
    else if (auth.kind === "basic") env.push(`# ${auth.user || "User"}`, `${envName(name, "user")}=`, `# ${auth.secret || "Password"}`, `${envName(name, "secret")}=`);
    else env.push(`${envName(name, "token")}=`);
    for (const [, n] of origin.matchAll(/\{(\w+)\}/g)) env.push(`# ${p.blanks.find((x) => x.name === n)?.label ?? `The "${n}" in the address`}`, `${envName(name, n!)}=`);
    for (const a of always) if ("ask" in a) env.push(`# ${a.name}: ${a.ask}`, `${envName(name, a.name)}=`); else if ("find" in a) env.push(`# ${a.name}: the first one found is used, unless it is set here`, `# ${envName(name, a.name)}=`);
    const calls = [...new Map(mine.map((c) => { const path = hostOf(c.op, p).replace(/^https?:\/\/[^/]+/, "") + c.op.call.path.replace(/\?.*$/, ""); return [`${c.op.call.method} ${path}`, [c.op.call.method, path]] as const; })).values()];
    return [name, { title: p.name + (u.alias ? ` (${u.alias})` : ""), base: origin, as: u.as, ...(all.some((x) => x.use.alone) ? { alone: true } : {}), auth, ...(named ? { token: named } : {}), ...(signing(auth) ? { signs: signing(auth) } : {}), scopes: [...new Set(all.flatMap((x) => scopesOf(x.whole, x.use)))], always, calls }];
  }));
  const config = `/** What this agent uses, and no more: where each platform is, how people sign in to it, and the calls that are passed on. */\nconst agent = ${JSON.stringify({ title, platforms }, null, 2).replace(/\[\n\s+("(?:GET|POST|PUT|PATCH|DELETE)"),\n\s+("[^"]*")\n\s+\]/g, "[$1, $2]")};`;
  const also = writer(uses), signs = Object.values(platforms).some((p) => p.signs);
  return [
    { path: "server.mjs", text: readFileSync(join(import.meta.dirname, "server.mjs"), "utf8").replace("/* CONFIG */", () => config).replace("/* SPEAKS */\n", () => (also ? "import * as writer from \"./writer.mjs\";\n" : "") + (signs ? "import { signed, statement } from \"./signs.mjs\";\n" : "")) },
    ...(signs ? [{ path: "signs.mjs", text: `// Signs requests and statements for platforms that ask for that.\nimport * as crypto from "node:crypto";\n${bundle("signs", ["runtime/signed.ts", "runtime/oauth.ts"], { instead: { "node:crypto": "return crypto;" } })}\nexport const { signed, statement } = signs;\n` }] : []),
    ...(also ? [{ path: "writer.mjs", text: also }] : []),
    { path: ".env.example", text: `# Copy this to .env and fill it in. Never put .env where others can read it.\n\n# The word n8n sends with every call, in the login "Sign-in service". Make one with: openssl rand -hex 32\nKEY=\n# Seals the sign-ins that are kept. Make another one the same way, and never change it: a new one makes everybody sign in again.\nSECRET=\n# Where people reach this service from their browser.\nADDRESS=http://localhost:8787\nPORT=8787\nDATA=sign-ins.json\n${env.join("\n")}\n` },
  ];
}
