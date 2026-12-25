// Takes in platforms and descriptions that others have found, after checking each one again.
//   npm run merge -- <folder> [--files <folder>] [--again]
// The folder holds <group>.json files: { "platforms": [Platform], "sources": [Source and "sha256", "operations"], "missing": [{ "name", "offers", "docs" }] }.
// --files  downloads already made, named by the first 24 letters of their sha256; anything else is pulled later
// --again  takes platforms that an earlier merge brought in afresh
// Prints everything it refuses, with the reason.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { licenceOf, OPEN, repoLicence, TooMany, repoOf, saidLicence, type RepoLicence } from "./licence.ts";
import { pullOne, writeSources } from "./pull.ts";
import { CATALOGUE, held, platforms, sources } from "./raw.ts";
import { canRead } from "./read/index.ts";
import { mayFetch } from "./robots.ts";
import type { Auth, Category, Platform, Source } from "../src/catalogue/types.ts";
import { kebab } from "../src/catalogue/words.ts";

/** Entered and checked by hand. A merge never changes these. */
export const BY_HAND = new Set(["xero", "workday", "salesforce", "oracle-fusion", "netsuite", "stripe", "github", "slack", "microsoft-graph", "servicenow", "hubspot", "jira"]);
const CATEGORIES = new Set<Category>(["HR and payroll", "Finance and ERP", "CRM and sales", "Service desk", "Work management", "Messages and meetings", "Documents and files", "Commerce", "Payments and banking", "Marketing", "Recruiting", "Identity and security", "Developer tools", "Cloud", "Data", "Signing and contracts", "Travel and expenses", "Support", "Other"]);
const DISCOVER = new Set(["salesforce-describe", "odata-metadata", "graphql-introspection", "servicenow-tables", "workday-wql", "netsuite-metadata", "openapi"]);
const ID = /^[a-z\d]+(-[a-z\d]+)*$/;
const MOST = 320;

export interface Found extends Source { operations?: number; sha256?: string; robots?: string }
export interface Missing { name: string; offers: string; docs: string }
export interface Group { name: string; platforms: Platform[]; sources: Found[]; missing: Missing[] }
export interface Refused { what: string; why: string }

const isText = (v: unknown, most = 300): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= most && !/[\u0000-\u001f]/.test(v);
const isAddress = (v: unknown, http = false): v is string => { if (http && typeof v === "string" && /^\{[\w-]+\}$/.test(v)) return true; if (typeof v !== "string" || !(http ? /^https?:\/\// : /^https:\/\//).test(v)) return false; try { return !!new URL(v.replace(/\{[^{}]+\}/g, "x")); } catch { return false; } };
const blanksIn = (s: string) => [...s.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]!);

function authFault(a: Auth, blanks: Set<string>): string | undefined {
  const address = (name: string, v: unknown) => (!isAddress(v, true) ? `${a.kind}: ${name} is not an address` : blanksIn(v).find((b) => !blanks.has(b)) ? `${a.kind}: ${name} has a blank that is not named` : undefined);
  switch (a?.kind) {
    case "oauth-code": return address("authorize", a.authorize) ?? address("token", a.token) ?? (typeof a.pkce !== "boolean" || typeof a.refresh !== "boolean" ? "oauth-code: pkce and refresh must be true or false" : undefined);
    case "oauth-client": return address("token", a.token);
    case "key": return !["header", "query", "path"].includes(a.in) || !isText(a.name, 80) ? "key: needs a place and a name" : undefined;
    case "basic": return (isText(a.user, 80) || a.user === "") && (isText(a.secret, 80) || a.secret === "") && a.user + a.secret ? undefined : "basic: needs what the user and the secret are called";
    case "jwt": return address("token", a.token) ?? (isText(a.note, 300) ? undefined : "jwt: needs a note");
    case "signed": return isText(a.scheme, 200) ? undefined : "signed: needs a scheme";
    default: return `a way to sign in that is not known: ${String((a as { kind?: unknown })?.kind).slice(0, 30)}`;
  }
}

/** The few forms finders use that say the same as ours. */
export function tidy(p: Platform): Platform {
  if (!p || typeof p.host !== "string" || !Array.isArray(p.auth) || !Array.isArray(p.blanks)) return p;
  const scheme = /^\{(\w*(?:scheme|schema|protocol))\}:\/\//i.exec(p.host), host = scheme ? p.host.replace(scheme[0], "https://") : p.host;
  const auth = p.auth.map((a): Auth => {
    // A token given out at an address on the customer's own copy.
    if ((a.kind === "jwt" || a.kind === "oauth-client") && a.token?.startsWith("/")) return { ...a, token: host.replace(/\/$/, "") + a.token };
    // Signed by the caller with its own key: nobody gives a token out.
    if (a.kind === "jwt" && !a.token && a.note) return { kind: "signed", scheme: a.note.slice(0, 200) };
    return a;
  });
  return { ...p, host, auth, blanks: scheme ? p.blanks.filter((b) => b.name !== scheme[1]) : p.blanks };
}

/** What is wrong with a platform, or nothing. */
export function platformFault(p: Platform): string | undefined {
  if (!isText(p?.id, 40) || !ID.test(p.id)) return "the id must be small letters, digits and dashes";
  for (const k of ["name", "vendor", "does"] as const) if (!isText(p[k], 100)) return `${k} is missing or too long`;
  if (!CATEGORIES.has(p.category)) return `there is no category "${p.category}"`;
  if (!isAddress(p.site, true)) return "site is not an address";
  if (!Array.isArray(p.blanks) || p.blanks.some((b) => !/^[A-Za-z][\w-]*$/.test(b?.name) || !isText(b.label, 120) || typeof b.example !== "string")) return "a blank needs a name, a label and an example";
  const blanks = new Set(p.blanks.map((b) => b.name));
  if (!isAddress(p.host, true) || (p.host.startsWith("http:") && !blanksIn(p.host).length)) return "host is not a secure address";
  // A key may stand in the address itself; it is filled in when the call is sent.
  const loose = blanksIn(p.host).find((b) => !blanks.has(b) && !(Array.isArray(p.auth) && p.auth.some((a) => a.kind === "key" && a.in === "path" && a.name === b)));
  if (loose) return `host has a blank that is not named: ${loose}`;
  if (!Array.isArray(p.auth)) return "it does not say how one signs in";
  for (const a of p.auth) { const f = authFault(a, blanks); if (f) return f; }
  if (p.discover && (!DISCOVER.has(p.discover.how) || !isText(p.discover.path, 200))) return "discover is not a kind that is known";
}

export function sourceFault(s: Found): string | undefined {
  if (!isText(s?.id, 90) || !ID.test(s.id)) return "the id must be small letters, digits and dashes";
  if (!isText(s.name, 200)) return "the name is missing or too long";
  if (!canRead(s)) return `there is no reader for ${s.kind}`;
  if (![s.url, ...(s.files ?? [])].every((u) => isAddress(u) && !blanksIn(u).length)) return "the address is not a secure one";
  if (!isAddress(s.docs, true)) return "docs is not an address";
  if (!isText(s.licence, 200)) return "no word on the licence";
  if (typeof s.redistribute !== "boolean") return "redistribute must be true or false";
  if (s.copied && (!isText(s.copied.by, 80) || !/^\d{4}-\d\d-\d\d$/.test(s.copied.on))) return "a copy needs to say whose it is and from when";
  if (!s.copied && /(^|\/)apis?-?\.?guru\b|api\.apis\.guru/i.test(s.url)) return "a copy others keep, without its date";
}

/** The middle part of the ids, where the source's own id says nothing: a platform with one description needs none. */
export function apiOf(s: Source, alone: boolean): string | undefined {
  if (s.api !== undefined) return s.api;
  const rest = s.id.startsWith(s.platform + "-") ? s.id.slice(s.platform.length + 1) : s.id === s.platform ? "" : s.id;
  if (alone) return "";
  const said = rest.split("-").filter((w) => !/^(api|apis|rest|openapi|swagger|spec|public|reference|v\d+|\d+)$/.test(w)).join("-");
  return said && said !== rest ? said : said ? undefined : "";
}

const PLATFORM_KEYS = ["id", "name", "vendor", "category", "does", "site", "host", "blanks", "auth", "discover", "limits"] as const;
const SOURCE_KEYS = ["id", "platform", "name", "kind", "url", "files", "docs", "licence", "licenceUrl", "redistribute", "api", "root", "records", "base", "scopes", "also", "copied", "most", "pulled"] as const;
const only = <T extends object>(o: T, keys: readonly (keyof T)[]) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) as T;

export interface Picked { platforms: Platform[]; sources: Found[]; missing: Missing[]; refused: Refused[]; twice: Refused[] }
/** Goes through the groups and keeps what holds. Where two groups have the same platform, the one with more calls is taken whole. */
export function pick(groups: Group[], taken: { platforms: Set<string>; urls: Map<string, string>; ids: Set<string> }): Picked {
  const out: Picked = { platforms: [], sources: [], missing: [], refused: [], twice: [] };
  const best = new Map<string, { group: Group; platform: Platform; calls: number }>();
  for (const group of groups) {
    const names = new Set(group.platforms.map((p) => p.id));
    for (const s of group.sources) if (!names.has(s.platform)) out.refused.push({ what: `${group.name}: ${s.id}`, why: `its group has no platform "${s.platform}"` });
    for (const given of group.platforms) {
      const platform = tidy(given), fault = platformFault(platform);
      if (fault) { out.refused.push({ what: `${group.name}: ${platform?.id}`, why: fault }); continue; }
      if (taken.platforms.has(platform.id)) { out.twice.push({ what: `${group.name}: ${platform.id}`, why: "already in the catalogue" }); continue; }
      const calls = group.sources.filter((s) => s.platform === platform.id).reduce((n, s) => n + (s.operations ?? 0), 0), had = best.get(platform.id);
      if (had) { const [win, lose] = calls > had.calls ? [group, had.group] : [had.group, group]; out.twice.push({ what: `${lose.name}: ${platform.id}`, why: `taken from ${win.name}, which has ${Math.max(calls, had.calls)} calls to its ${Math.min(calls, had.calls)}` }); }
      if (!had || calls > had.calls) best.set(platform.id, { group, platform, calls });
    }
    for (const m of group.missing ?? []) if (isText(m?.name, 120) && isText(m.offers, 400) && (!m.docs || isAddress(m.docs, true))) out.missing.push({ name: m.name, offers: m.offers, docs: m.docs ?? "" }); else out.refused.push({ what: `${group.name}: missing ${m?.name}`, why: "needs a name, what they offer and an address" });
  }
  const urls = new Map(taken.urls), ids = new Set(taken.ids);
  for (const [id, { group, platform }] of [...best].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const mine: Found[] = [], bytes = new Map<string, string>();
    for (const s of group.sources.filter((s) => s.platform === id)) {
      const what = `${group.name}: ${s.id}`, fault = sourceFault(s);
      if (fault) { out.refused.push({ what, why: fault }); continue; }
      const same = urls.get(s.url) ?? (s.sha256 && !s.files ? bytes.get(s.sha256) : undefined);
      if (same) { out.twice.push({ what, why: `the same file as ${same}` }); continue; }
      if (ids.has(s.id)) { out.refused.push({ what, why: "another source has this id" }); continue; }
      ids.add(s.id); urls.set(s.url, s.id); if (s.sha256) bytes.set(s.sha256, s.id);
      mine.push({ ...s });
    }
    if (!mine.length) { out.refused.push({ what: `${group.name}: ${id}`, why: "none of its descriptions could be taken" }); continue; }
    for (const s of mine) { const api = apiOf(s, mine.length === 1); if (api !== undefined) s.api = api; if (typeof s.api === "string" && s.api) s.api = s.api.split(".").map(kebab).join("."); }
    out.platforms.push(only(platform, PLATFORM_KEYS));
    out.sources.push(...mine);
  }
  return out;
}

/** The licence of one source checked again. `said`: what its own file states. Only what is plainly open stays shippable. */
export function licenceFault(s: Source, said: ReturnType<typeof saidLicence>, repo: RepoLicence | undefined): { licence: string } | { why: string } {
  const at = new URL(s.url).pathname;
  if (/\/(ee|enterprise)\//.test(at)) return { why: "it lies in a folder with a licence of its own" };
  if (said?.id === "other") return { why: `the file names other terms: ${said.words}` };
  if (repo?.licence && OPEN.has(repo.licence)) return { licence: repo.licence };
  if (said && OPEN.has(said.id)) return { licence: said.id };
  return { why: repo ? (repo.url ? "its repository's licence is not one that is known to be open" : "its repository has no licence file") : "neither the file nor its repository names an open licence" };
}

async function main() {
  const args = process.argv.slice(2), folder = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--files");
  const files = args.includes("--files") ? args[args.indexOf("--files") + 1] : undefined, again = args.includes("--again");
  if (!folder) { console.log("Say where the groups are: npm run merge -- <folder> [--files <folder>] [--again]"); process.exitCode = 1; return; }
  const groups: Group[] = [];
  for (const f of readdirSync(folder).filter((f) => f.endsWith(".json")).sort()) {
    let g; try { g = JSON.parse(readFileSync(join(folder, f), "utf8")); } catch (e) { console.log(`${f} is not JSON: ${(e as Error).message}`); continue; }
    if (Array.isArray(g?.platforms) && Array.isArray(g.sources)) groups.push({ name: f.slice(0, -5), platforms: g.platforms, sources: g.sources, missing: g.missing ?? [] });
    else console.log(`${f} is not a group, left out`);
  }
  // APIs.guru keeps old copies of vendors' files and says when each was last changed.
  if (groups.some((g) => g.sources.some((s) => /\/\/api\.apis\.guru\//.test(s.url) && !s.copied))) {
    const list = (await (await fetch("https://api.apis.guru/v2/list.json", { headers: { "user-agent": "patchbay" } })).json()) as Record<string, { versions: Record<string, { updated?: string; swaggerUrl?: string; swaggerYamlUrl?: string }> }>;
    const on = new Map(Object.values(list).flatMap((a) => Object.values(a.versions).flatMap((v) => [v.swaggerUrl, v.swaggerYamlUrl].map((u) => [u, v.updated?.slice(0, 10)] as const))));
    for (const g of groups) for (const s of g.sources) { const at = on.get(s.url); if (at && !s.copied) s.copied = { by: "APIs.guru", on: at }; }
  }
  // Meta lists the calls under each kind of object in a file of its own: one API, many files.
  for (const g of groups) {
    const parts = g.sources.filter((s) => s.platform === "meta" && s.kind === "list");
    if (parts.length > 1) g.sources = [...g.sources.filter((s) => !parts.includes(s)), { ...parts[0]!, id: "meta-graph", name: "Graph and Marketing API", api: "", files: parts.map((s) => s.url), operations: parts.reduce((n, s) => n + (s.operations ?? 0), 0), base: (g.platforms.find((p) => p.id === "meta")?.auth.flatMap((a) => ("token" in a ? /^(https:\/\/graph\.facebook\.com\/v[\d.]+)\//.exec(a.token)?.[1] ?? [] : []))[0]) ?? parts[0]!.base! }];
  }
  const named = new Set(groups.flatMap((g) => g.platforms.map((p) => p.id)));
  const drop = (id: string) => again && named.has(id) && !BY_HAND.has(id);
  const before = sources(), oldPlatforms = platforms().filter((p) => !drop(p.id)), stay = new Set(oldPlatforms.map((p) => p.id)), oldSources = before.filter((s) => stay.has(s.platform));
  const got = pick(groups, { platforms: new Set(oldPlatforms.map((p) => p.id)), urls: new Map(oldSources.map((s) => [s.url, s.id])), ids: new Set(oldSources.map((s) => s.id)) });

  // Robots rules, read once a site.
  const barred = new Set<string>();
  const each = async <T>(list: T[], at: number, run: (t: T) => Promise<void>) => { const todo = [...list]; await Promise.all(Array.from({ length: at }, async () => { for (let t = todo.shift(); t !== undefined; t = todo.shift()) await run(t); })); };
  await each(got.sources, 6, async (s) => {
    try { if (await mayFetch(s.url, "patchbay")) return; got.refused.push({ what: s.id, why: `robots.txt of ${new URL(s.url).host} rules it out, or cannot be read` }); }
    catch (e) { got.refused.push({ what: s.id, why: `robots.txt of ${new URL(s.url).host} could not be read: ${((e as Error).cause as Error | undefined)?.message ?? (e as Error).message}` }); }
    barred.add(s.id);
  });
  got.sources = got.sources.filter((s) => !barred.has(s.id));

  // Licences, read from the repository and from the file.
  const at = join(CATALOGUE, "licences.json");
  const repos: Record<string, RepoLicence> = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : {};
  const claimed = got.sources.filter((s) => s.redistribute);
  const keepRepos = () => writeFileSync(at, JSON.stringify(Object.fromEntries(Object.entries(repos).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + "\n");
  for (const r of new Set(claimed.flatMap((s) => repoOf(s.url) ?? []))) {
    if (repos[r]) continue;
    try { repos[r] = await repoLicence(r, claimed.find((s) => repoOf(s.url) === r)?.licenceUrl); keepRepos(); }
    catch (e) { if (e instanceof TooMany) { console.log(e.message); process.exitCode = 1; return; } throw e; }
  }
  const kept = (s: Found) => { const f = files && s.sha256 && join(files, s.sha256.slice(0, 24)); return f && existsSync(f) ? f : undefined; };
  const closed: Refused[] = [];
  for (const s of claimed) {
    const f = kept(s), repo = repoOf(s.url);
    const said = f && !s.files ? saidLicence(readFileSync(f, "latin1")) : undefined;
    const r = licenceFault(s, said, repo ? repos[repo] : undefined);
    if ("licence" in r) { s.licence = r.licence; if (repo && repos[repo]?.licence === r.licence) s.licenceUrl = repos[repo]!.url!; }
    else { s.redistribute = false; s.licence = `${s.licence.slice(0, 40)} named, not confirmed`; closed.push({ what: s.id, why: r.why }); }
  }
  keepRepos();

  const last = new Map(before.map((s) => [s.id, s]));
  const list: Source[] = [...oldSources];
  let taken = 0;
  const failed: Refused[] = [];
  for (const s of got.sources) {
    const f = kept(s), size = f ? statSync(f).size : 0, was = last.get(s.id);
    if (size > MOST * 1e6) { got.refused.push({ what: s.id, why: `larger than ${MOST} MB` }); continue; }
    if (size > 80e6) s.most = Math.ceil(size / 1e6) + 20;
    const clean = only<Source>(s, SOURCE_KEYS);
    if (was?.url === s.url && was.pulled && held(s.id)) clean.pulled = was.pulled;
    else if (f && !s.files) {
      const body = readFileSync(f);
      if (createHash("sha256").update(body).digest("hex") !== s.sha256) failed.push({ what: s.id, why: "the download at hand is not the one that was checked" });
      else try { clean.pulled = { ...(await pullOne(clean, (u) => (u === s.url ? body : undefined)))!, at: statSync(f).mtime.toISOString().slice(0, 10) }; taken++; } catch (e) { failed.push({ what: s.id, why: (e as Error).message }); }
    }
    list.push(clean);
  }
  const live = new Set(list.map((s) => s.platform));
  writeFileSync(join(CATALOGUE, "platforms.json"), JSON.stringify([...oldPlatforms, ...got.platforms.filter((p) => live.has(p.id))], null, 1) + "\n");
  writeSources(list);
  const gone = join(CATALOGUE, "missing.json"), known: Missing[] = existsSync(gone) ? JSON.parse(readFileSync(gone, "utf8")) : [];
  const names = new Map([...known, ...got.missing].map((m) => [m.name.toLowerCase(), m]));
  writeFileSync(gone, JSON.stringify([...names.values()].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1)), null, 1) + "\n");

  const show = (title: string, l: Refused[]) => { if (!l.length) return; console.log(`${title}: ${l.length}`); for (const r of l) console.log(`  ${r.what}: ${r.why}`); };
  show("Refused", got.refused);
  show("Found twice", got.twice);
  show("Facts only, though the finder took them for open", closed);
  show("To be pulled again", failed);
  console.log(`${groups.length} groups: ${got.platforms.filter((p) => live.has(p.id)).length} platforms and ${list.length - oldSources.length} descriptions taken in, ${got.refused.length} refused, ${got.twice.length} found twice, ${names.size} vendors without a public file`);
  console.log(`${list.filter((s) => s.redistribute).length} of ${list.length} may be shipped in the vendor's words; ${taken} downloads used, ${list.filter((s) => !held(s.id)).length} still to pull`);
}
if (import.meta.main) await main();
