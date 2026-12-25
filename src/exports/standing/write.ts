// The agent as a small program that stands by itself: Patchbay's own engine carried whole, with this one agent written into it.
// Targets that cannot hold rules, questions or each person's own sign-in ask it for every tool, and so does the project.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative } from "node:path";
import type { PlatformUse } from "../../blueprint/types.ts";
import { blanksOf, hostOf } from "../../runtime/wire.ts";
import { SIGNED } from "../events.ts";
import { every, groupsOf } from "../flows.ts";
import { callsOn, scopesOf } from "../scopes.ts";
import { alwaysOf, envName, tokenIn } from "../service/always.ts";
import { READS } from "../tool.ts";
import type { Login, Whole, Written } from "../types.ts";

const nameOf = (u: PlatformUse) => u.alias ?? u.id, own = (file: string) => readFileSync(join(import.meta.dirname, file), "utf8");

const SRC = join(import.meta.dirname, "../.."), ENTRY = ["runtime/agent", "runtime/settle", "runtime/starts", "runtime/stores", "runtime/live", "runtime/oauth", "runtime/model", "runtime/claude", "runtime/trial", "runtime/doing", "runtime/prompt", "runtime/memory", "practice/serve"], KNOWS = ["knowledge/index"];
const engines = new Map<boolean, { path: string; text: string }[]>();
/** The engine as it is in src/runtime, src/rules, src/flows and src/practice, file by file, types taken out. `knows`: with what looks things up. */
export function engineFiles(knows = false): { path: string; text: string }[] {
  const had = engines.get(knows), entry = [...ENTRY, ...(knows ? KNOWS : [])]; if (had) return had;
  const out = new Map<string, string>(), plain = (s: string) => s.replace(/\.ts$/, ".mjs");
  const add = (id: string) => {
    if (out.has(id)) return;
    out.set(id, "");
    const at = join(SRC, id), text = stripTypeScriptTypes(readFileSync(at, "utf8"), { mode: "strip" }).replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n");
    out.set(id, text.replace(/(\bfrom\s*|\bimport\s*\(\s*|^import\s*)"(\.{1,2}\/[^"]+\.ts)"/gm, (_, before: string, s: string) => { add(relative(SRC, join(dirname(at), s))); return `${before}"${plain(s)}"`; }));
  };
  for (const e of entry) add(`${e}.ts`);
  const index = `// Patchbay's engine, as it was when this was written: the loop, the rules, the limits, the questions, the flows, the record, and\n// the practice platforms that tests.mjs runs on. Nothing here knows of this one agent: agent.json does.\n${entry.map((e) => `import * as ${e.replace("/", "_")} from "./${e}.mjs";`).join("\n")}\nexport default { ${entry.map((e) => `...${e.replace("/", "_")}`).join(", ")} };\n`;
  const files = [{ path: "engine/index.mjs", text: index }, ...[...out].map(([id, text]) => ({ path: `engine/${plain(id)}`, text }))];
  engines.set(knows, files); return files;
}

const family = (whole: Whole): Whole[] => [whole, ...whole.team];
const usesOf = (whole: Whole) => [...new Map(family(whole).flatMap((w) => w.blueprint.platforms.map((use) => [nameOf(use), { whole: w, use }] as const))).entries()];
/** Every event something starts on or waits for, by the platform's own id. */
export function eventsIn(whole: Whole): { platform: string; as: string; event: string }[] {
  const out = family(whole).flatMap((w) => {
    const b = w.blueprint, of = (name: string, event: string) => { const u = b.platforms.find((p) => nameOf(p) === name) ?? b.platforms.find((p) => p.id === name); return u ? [{ platform: u.id, as: nameOf(u), event }] : []; };
    return [...[...b.starts, ...(b.flows ?? []).flatMap((f) => f.starts)].flatMap((s) => (s.on === "event" ? of(s.platform, s.event) : [])), ...(b.flows ?? []).flatMap((f) => every(f.steps)).flatMap((s) => ("wait" in s && "event" in s.wait ? of(s.wait.event.slice(0, s.wait.event.indexOf(".")), s.wait.event.slice(s.wait.event.indexOf(".") + 1)) : []))];
  });
  return [...new Map(out.map((e) => [`${e.as} ${e.event}`, e])).values()];
}

/** One agent with what it may call. What it may look up by itself comes whole; for the rest, only what it uses. */
function one(whole: Whole): Record<string, unknown> {
  const { tests: _, host: __, guide: ___, ...blueprint } = whole.blueprint as Whole["blueprint"] & { guide?: unknown }, all = whole.blueprint.reach?.length ? new Set(whole.blueprint.platforms.filter((p) => whole.blueprint.reach!.some((r) => r.platform === nameOf(p) || r.platform === p.id)).map((p) => p.id)) : new Set<string>();
  const used = new Set(whole.blueprint.platforms.flatMap((u) => callsOn(whole, u).map((c) => c.op.id))), text = JSON.stringify([whole.blueprint, whole.books, whole.bases]);
  const calls = Object.fromEntries(Object.entries(whole.calls).filter(([id, op]) => used.has(id) || all.has(id.split(".")[0]!) || text.includes(`"${op.id}"`)));
  return { blueprint, version: createHash("sha256").update(JSON.stringify([whole.blueprint, whole.books, whole.code])).digest("hex").slice(0, 12), books: whole.books, calls, platforms: whole.platforms, facts: whole.facts, code: Object.keys(whole.code), ...(whole.anew ? { anew: whole.anew } : {}), ...(whole.fixed ? { fixed: whole.fixed } : {}), ...(whole.told ? { told: whole.told } : {}) };
}

const SIGNS: Record<string, [string, string][]> = {
  key: [["token", "Key"]], basic: [["user", "User"], ["secret", "Password"]],
  aws: [["user", "Access key ID"], ["secret", "Secret access key"], ["region", "Region. Leave it empty to take it from the address"]],
  oauth1: [["consumer_key", "Consumer key"], ["consumer_secret", "Consumer secret"], ["token_id", "Token"], ["token_secret", "Token secret"]],
  jwt: [["client_id", "Client ID or issuer"], ["subject", "User it acts as. Leave it empty where it acts as itself"], ["private_key", "Private key, on one line with \\n where the lines end"]],
  "oauth-client": [["client_id", "Client ID"], ["client_secret", "Client secret"]], "oauth-code": [["client_id", "Client ID"], ["client_secret", "Client secret"]],
};

export interface Standing { files: Written["files"]; logins: Login[]; /** Where things are asked, for the text of an output. */ reads: string[] }
/** `folder`: where it goes inside the output. `who`: what calls it, for the notes beside the settings. */
export function standing(whole: Whole, { folder = "agent", who = "What people meet it through", elsewhere = [], asked = "" }: { folder?: string; who?: string; /** Starts that something else begins, by their key. */ elsewhere?: string[]; /** What is told that somebody asked. */ asked?: string } = {}): Standing {
  const b = whole.blueprint, env: string[] = [], logins: Login[] = [], scopes: Record<string, string[]> = {}, always: Record<string, unknown> = {}, tokens: Record<string, { name: string; prefix?: string }> = {}, base: Record<string, string> = {}, blanks: Record<string, string[]> = {};
  for (const [name, { whole: w, use }] of usesOf(whole)) {
    const p = w.platforms[use.id]!, mine = callsOn(w, use), auth = p.auth.find((a) => a.kind === use.auth) ?? p.auth[0], origin = /^https?:\/\/[^/]+/.exec((mine[0] ? hostOf(mine[0].op, p) : p.host).replace(/\{\+?([^{}]+)\}/g, (all, n: string) => use.where?.[n] ?? all))?.[0] ?? p.host;
    scopes[name] = scopesOf(w, use); base[name] = origin; always[name] = alwaysOf(w.facts[use.id], origin); const under = tokenIn(auth, w.facts[use.id]); if (under) tokens[name] = under;
    blanks[name] = [...new Set(mine.flatMap((c) => blanksOf(c.op, p)))].filter((n) => use.where?.[n] === undefined);
    env.push("", `# ${p.name}${use.alias ? ` (${use.alias})` : ""}`);
    const kindOf = (a: typeof auth) => (a?.kind !== "signed" ? a?.kind ?? "key" : /aws|sigv4/i.test(a.scheme) ? "aws" : "oauth1"), kind = kindOf(auth), fields = (k: string, at: string) => { for (const [f, says] of SIGNS[k] ?? SIGNS.key!) env.push(`# ${says}`, `${envName(at, f)}=`); };
    if (kind === "oauth-code") { env.push(`# Your own ${p.name} app. Its redirect address is ADDRESS with /back after it`); fields(kind, name); } else if (use.as === "service") fields(kind, name); else env.push("# Each person gives their own when they first need it.");
    const other = use.alone && p.auth.find((a) => a.kind === use.alone!.auth);
    if (use.as === "person" && other && other.kind !== "oauth-code") { env.push("# The account for work that begins by itself"); fields(kindOf(other), `${name}_alone`); }
    for (const n of blanks[name]!) env.push(`# ${p.blanks.find((x) => x.name === n)?.label ?? `The "${n}" in its address`}`, `${envName(name, n)}=`);
    for (const a of alwaysOf(w.facts[use.id], origin)) if ("ask" in a) env.push(`# ${a.name}: ${a.ask}`, `${envName(name, a.name)}=`); else if ("find" in a) env.push(`# ${a.name}: the first one found is used, unless it is set here`, `# ${envName(name, a.name)}=`);
    logins.push({ platform: name, name: `${p.name}${use.alias ? ` (${use.alias})` : ""}`, kind: kind === "oauth-code" ? "an app of your own, and each person's sign-in" : kind, scopes: scopes[name]!, where: `${folder}/.env`, whose: use.as === "person" ? "each person" : "one for all" });
  }
  const events = eventsIn(whole), slack = b.fronts.some((f) => f.id === "slack"), ids = [...new Set([...events.map((e) => e.platform), ...(slack ? ["slack"] : [])])];
  for (const id of ids) if (SIGNED[id]) env.push("", `# The word ${whole.platforms[id]?.name ?? id} signs what it sends with`, `${envName(id, "webhook_key")}=`);
  if (slack) env.push("# The bot token of the Slack app people write to. It may read who somebody is: users:read and users:read.email", "SLACK_BOT_TOKEN=");
  const settings = Object.entries(b.settings ?? {}).filter(([, s]) => s.value === undefined);
  if (settings.length) env.push("", "# Settings", ...settings.flatMap(([k, s]) => [`# ${s.about}`, `SETTING_${k.replace(/\W+/g, "_").toUpperCase()}=`]));
  const effect = (id: string) => whole.calls[id]?.effect ?? Object.values(whole.calls).find((o) => id.endsWith(o.id.slice(o.id.indexOf("."))))?.effect, callsIn = (steps: unknown): string[] => [...JSON.stringify(steps).matchAll(/"call":"([^"]+)"/g)].map((m) => m[1]!), reads = b.tools.filter((t) => callsIn(t.steps).every((c) => effect(c) === "read")).map((t) => t.name);
  const agent = { ...one(whole), scopes, always, ...(Object.keys(tokens).length ? { tokens } : {}), base, blanks, events, signed: Object.fromEntries(ids.filter((id) => SIGNED[id]).map((id) => [id, SIGNED[id]])), groups: groupsOf(whole), reads, ...(elsewhere.length ? { elsewhere } : {}), ...(whole.team.length ? { team: whole.team.map(one) } : {}) };
  const code = family(whole).flatMap((w, i) => Object.entries(w.code).map(([f, text]) => ({ path: `${i ? `team/${w.blueprint.name}/` : ""}${f.replace(/\.ts$/, ".mjs")}`, text: stripTypeScriptTypes(text, { mode: "strip" }).replace(/[ \t]+$/gm, "").replace(READS, (line) => line.replace(/\.ts(["'])$/, ".mjs$1")) })));
  const tests = family(whole).flatMap((w) => (w.blueprint.tests.length ? [{ agent: w.blueprint.name, tests: w.blueprint.tests }] : []));
  const bases = [...new Map(family(whole).flatMap((w) => w.bases.map((x) => [x.name, { base: x, w }] as const))).values()], anew = bases.some((x) => x.base.refresh);
  return {
    logins, reads,
    files: [
      ...["server.mjs", "agent.mjs", "sign-ins.mjs", "people.mjs", "pages.mjs", "tests.mjs"].map((f) => ({ path: f, text: own(f) })),
      ...engineFiles(bases.length > 0), ...bases.flatMap(({ base, w }) => { const data = w.built?.(base.name); return data ? [{ path: `knowledge/${base.name}.txt`, text: `${Buffer.from(data).toString("base64")}\n` }] : []; }), { path: "agent.json", text: `${JSON.stringify(agent, null, 1)}\n` }, { path: "tests.json", text: `${JSON.stringify(tests, null, 1)}\n` }, ...code,
      { path: "package.json", text: `${JSON.stringify({ name: b.name, private: true, type: "module", engines: { node: ">=22.13" }, scripts: { start: "node --env-file=.env server.mjs", test: "node tests.mjs" }, ...(anew ? { dependencies: { parse5: needs("parse5"), yaml: needs("yaml") } } : {}), optionalDependencies: { "@anthropic-ai/sdk": needs("@anthropic-ai/sdk") } }, null, 2)}\n` },
      { path: "Dockerfile", text: `FROM node:22-alpine\nWORKDIR /agent\nCOPY package.json ./\nRUN npm install --omit=dev\nCOPY . .\nRUN mkdir -p /data && chown node /data\nUSER node\nENV HOST=0.0.0.0 DATA=/data\nVOLUME /data\nEXPOSE 8787\nCMD ["node", "server.mjs"]\n` },
      { path: ".dockerignore", text: ".env\ndata\nnode_modules\n" }, { path: ".gitignore", text: ".env\ndata/\nnode_modules/\n" },
      { path: ".env.example", text: `# Copy this to .env and fill it in. Never put .env where others can read it.

# ${who} sends this word with every call. Make one with: openssl rand -hex 32
KEY=
# Seals the sign-ins that are kept. Make another one the same way, and never change it: a new one makes everybody sign in again.
SECRET=
# Where people reach this from their browser. Anything but this machine has to begin with https://
ADDRESS=http://localhost:8787
PORT=8787
DATA=data

# Where another program holds the conversation: the address that is told when somebody asked, or something began${asked ? `. ${asked}` : ""}
ASKED=
# The address that is told of questions, failures and starts that were missed. Empty: they are only in the log and on their pages
TELL=
TELL_KEY=
# Who hears of failures, and of questions where nobody is known by name: email addresses, with a comma between them
NEWS_TO=

# How people sign in as themselves: your company's own sign-in, such as https://login.microsoftonline.com/<tenant>/v2.0 or https://accounts.google.com
# Its redirect address is ADDRESS with /person/back after it. Without it, questions are answered through links made for one person each
PEOPLE_ISSUER=
PEOPLE_CLIENT_ID=
PEOPLE_CLIENT_SECRET=

# A model of its own, for what it does without anybody: starts, steps of flows that think, rules that somebody has to read
MODEL_KEY=
${env.join("\n")}
` },
    ].map((f) => ({ ...f, path: folder ? `${folder}/${f.path}` : f.path })),
  };
}
const PACKAGES = (JSON.parse(readFileSync(join(import.meta.dirname, "../../../package.json"), "utf8")) as { dependencies?: Record<string, string> }).dependencies ?? {}, needs = (name: string) => PACKAGES[name] ?? "*";
