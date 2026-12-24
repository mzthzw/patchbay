// Writes what must go with the catalogue, from the lists beside it:
//   catalogue/NOTICE.md   the notices of the descriptions whose words are shipped
//   catalogue/missing.md  vendors without a public file, and which file of your own to put in own/<platform>/
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoLicence, repoOf, type RepoLicence } from "./licence.ts";
import type { Missing } from "./merge.ts";
import { CATALOGUE, platforms, readJson, sources } from "./raw.ts";

const names = new Map(platforms().map((p) => [p.id, p.name]));
const at = join(CATALOGUE, "licences.json"), repos: Record<string, RepoLicence> = existsSync(at) ? JSON.parse(readFileSync(at, "utf8")) : {};
const byName = (a: string, b: string) => { const [x, y] = [a.toLowerCase(), b.toLowerCase()]; return x < y ? -1 : x > y ? 1 : 0; };

const shipped = sources().filter((s) => s.redistribute), groups = new Map<string, { licence: string; platforms: Set<string>; notice: string[]; at?: string; from: string }>();
for (const s of shipped) {
  const repo = repoOf(s.url);
  if (repo && !repos[repo]) { repos[repo] = await repoLicence(repo, s.licenceUrl); writeFileSync(at, JSON.stringify(Object.fromEntries(Object.entries(repos).sort(([a], [b]) => (a < b ? -1 : 1))), null, 1) + "\n"); }
  const key = repo ?? new URL(s.url).host, known = repo ? repos[repo] : undefined;
  const g = groups.get(key) ?? { licence: s.licence, platforms: new Set(), notice: known?.notice ?? [], ...((known?.url ?? s.licenceUrl) ? { at: (known?.url ?? s.licenceUrl)! } : {}), from: repo ? `https://github.com/${repo}` : s.docs };
  g.platforms.add(names.get(s.platform) ?? s.platform);
  groups.set(key, g);
}
const closed = new Set(sources().filter((s) => !s.redistribute).map((s) => s.platform)).size;
const list = [...groups].sort(([a], [b]) => byName(a, b));
writeFileSync(join(CATALOGUE, "NOTICE.md"), `# Notices

The files in \`catalogue/data/\` are made from descriptions their vendors publish. Names of products and companies belong to
their owners; none of them has a part in this project.

The descriptions listed here are under open licences, and some of their words are kept in the catalogue, shortened. They
were changed: read, renamed, cut and put in one shape by \`tools/compile.ts\`. For every other source only facts are kept
(addresses, names of parameters and fields, types), with titles written by rule; that goes for some or all of the calls of
${closed} platforms. \`redistribute\` in \`sources.json\` says which is which, one by one.

${list.map(([key, g]) => `## ${key}\n\n${[...g.platforms].sort(byName).join(", ")}. ${g.licence}${g.at ? `, [text](${g.at})` : ""}. From ${g.from}\n${g.notice.length ? `\n${g.notice.map((n) => `    ${n}`).join("\n")}\n` : ""}`).join("\n")}`);

const missing = existsSync(join(CATALOGUE, "missing.json")) ? readJson<Missing[]>("missing.json") : [];
/** Platforms whose fullest description comes from the customer's own copy. */
const own = existsSync(join(CATALOGUE, "own.json")) ? readJson<{ platform: string; file: string; where: string; docs?: string }[]>("own.json") : [];
const line = (s: string) => s.replace(/\s+/g, " ").trim().replace(/\.$/, "");
writeFileSync(join(CATALOGUE, "missing.md"), `# What is not in the catalogue

A description you may read yourself can be added on your machine. Put the file in \`own/<platform>/\` (git leaves that
folder out) and run \`npm run compile -- --only <platform>\`. OpenAPI, Swagger, WSDL, OData, GraphQL, Google discovery, Smithy
and Postman files are known by what is in them.

## Fuller descriptions from your own account

${own.map((o) => `- **${names.get(o.platform) ?? o.platform}**: put ${line(o.file)} in \`own/${o.platform}/\`. ${line(o.where)}.${o.docs ? ` [Docs](${o.docs})` : ""}`).join("\n")}

## Vendors with no public file

${missing.length} looked for and not found, or not free to fetch, with what they do offer.

${missing.map((m) => `- **${m.name}**: ${line(m.offers)}.${m.docs ? ` [Docs](${m.docs})` : ""}`).join("\n")}
`);
console.log(`NOTICE.md: ${list.length} open sources behind ${shipped.length} descriptions. missing.md: ${own.length} from your own account, ${missing.length} without a public file.`);
