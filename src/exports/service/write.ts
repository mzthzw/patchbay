// The sign-in service as files: one for the service, with what this agent uses written into it, and one that says what to set.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { PlatformUse } from "../../blueprint/types.ts";
import { hostOf } from "../../runtime/wire.ts";
import { callsOn, scopesOf } from "../scopes.ts";
import { nameOf } from "../tool.ts";
import type { Whole } from "../types.ts";
import { alwaysOf, envName } from "./always.ts";

export function service(whole: Whole, uses: PlatformUse[]): { path: string; text: string }[] {
  const env: string[] = [];
  const platforms = Object.fromEntries(uses.map((u) => {
    const p = whole.platforms[u.id]!, name = nameOf(u), mine = callsOn(whole, u), auth = p.auth.find((a) => a.kind === u.auth) ?? p.auth[0]!, bases = [...new Set(mine.map((c) => hostOf(c.op, p)))];
    // Every part of an address up to the path is fixed here, so a call can never be sent to another place.
    const base = (bases[0] ?? p.host).replace(/\{\+?([^{}]+)\}/g, (all, n: string) => u.where?.[n] ?? all), origin = base.startsWith("http") ? /^https?:\/\/[^/]+/.exec(base)![0] : base;
    const always = alwaysOf(whole.facts[u.id], origin);
    env.push("", `# ${p.name}`);
    if (auth.kind.startsWith("oauth")) env.push(`# The client of your own ${p.name} app.${auth.kind === "oauth-code" ? " Its redirect address is ADDRESS with /back after it." : ""}`, `${envName(name, "client_id")}=`, `${envName(name, "client_secret")}=`);
    else if (auth.kind === "basic") env.push(`# ${auth.user || "User"}`, `${envName(name, "user")}=`, `# ${auth.secret || "Password"}`, `${envName(name, "secret")}=`);
    else env.push(`${envName(name, "token")}=`);
    for (const [, n] of origin.matchAll(/\{(\w+)\}/g)) env.push(`# ${p.blanks.find((x) => x.name === n)?.label ?? `The "${n}" in the address`}`, `${envName(name, n!)}=`);
    for (const a of always) if ("ask" in a) env.push(`# ${a.name}: ${a.ask}`, `${envName(name, a.name)}=`); else if ("find" in a) env.push(`# ${a.name}: the first one found is used, unless it is set here`, `# ${envName(name, a.name)}=`);
    const calls = [...new Map(mine.map((c) => { const path = hostOf(c.op, p).replace(/^https?:\/\/[^/]+/, "") + c.op.call.path.replace(/\?.*$/, ""); return [`${c.op.call.method} ${path}`, [c.op.call.method, path]] as const; })).values()];
    return [name, { title: p.name + (u.alias ? ` (${u.alias})` : ""), base: origin, as: u.as, ...(u.alone ? { alone: true } : {}), auth, scopes: scopesOf(whole, u), always, calls }];
  }));
  const config = `/** What this agent uses, and no more: where each platform is, how people sign in to it, and the calls that are passed on. */\nconst agent = ${JSON.stringify({ title: whole.blueprint.title, platforms }, null, 2).replace(/\[\n\s+("(?:GET|POST|PUT|PATCH|DELETE)"),\n\s+("[^"]*")\n\s+\]/g, "[$1, $2]")};`;
  return [
    { path: "server.mjs", text: readFileSync(join(import.meta.dirname, "server.mjs"), "utf8").replace("/* CONFIG */", () => config) },
    { path: ".env.example", text: `# Copy this to .env and fill it in. Never put .env where others can read it.\n\n# The word n8n sends with every call, in the login "Sign-in service". Make one with: openssl rand -hex 32\nKEY=\n# Seals the sign-ins that are kept. Make another one the same way, and never change it: a new one makes everybody sign in again.\nSECRET=\n# Where people reach this service from their browser.\nADDRESS=http://localhost:8787\nPORT=8787\nDATA=sign-ins.json\n${env.join("\n")}\n` },
  ];
}
