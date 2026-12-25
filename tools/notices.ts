// Writes what must go with the catalogue, from the lists beside it:
//   catalogue/NOTICE.md   the notices of the descriptions whose words are shipped
//   catalogue/left-out.md the platforms whose own words are left out, and the command that fetches them
//   catalogue/missing.md  vendors without a public file, and which file of your own to put in own/<platform>/
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { repoLicence, repoOf, type RepoLicence } from "./licence.ts";
import type { Missing } from "../src/catalogue/absent.ts";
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

// What the licences keep out of git, platform by platform, with the licence each source was found under.
const built = existsSync(join(CATALOGUE, "index.json")) ? readJson<{ platforms: { id: string; name: string; operations: number; sources: { id: string; operations: number }[] }[] }>("index.json").platforms : [];
const shut = new Map(sources().filter((s) => !s.redistribute).map((s) => [s.id, s]));
const left = built.map((p) => { const from = p.sources.filter((s) => shut.has(s.id) && s.operations); return { p, calls: from.reduce((n, s) => n + s.operations, 0), licences: [...new Set(from.map((s) => shut.get(s.id)!.licence.replace(/[|\s]+/g, " ").trim() || "none stated"))].sort(byName) }; })
  .filter((x) => x.calls).sort((x, y) => byName(x.p.name, y.p.name));
writeFileSync(join(CATALOGUE, "left-out.md"), `# What is left out for its licence

These platforms can be searched and built with as they are: every call is here with its address, parameters, fields and
types. What is left out is the vendor's own text about them, because its licence does not let us pass it on, or does not say.

To have that text on your machine, fetch it from the vendor yourself. It is kept in \`catalogue/local/\`, which git leaves out.

    npm run pull -- --only <platform>
    npm run compile -- --only <platform>

The files as the vendors publish them are left out for every platform, open licence or not.

${left.length} platforms, ${left.reduce((n, x) => n + x.calls, 0)} calls.

| Platform | Name to use | Calls without the vendor's text | Of | Licence found |
| --- | --- | ---: | ---: | --- |
${left.map((x) => `| ${x.p.name} | \`${x.p.id}\` | ${x.calls} | ${x.p.operations} | ${x.licences.slice(0, 3).join("; ")}${x.licences.length > 3 ? ` and ${x.licences.length - 3} more` : ""} |`).join("\n")}
`);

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

${missing.map((m) => `- **${m.name}**${m.part ? " (some of it is here)" : ""}: ${line(m.offers)}.${m.file ? ` What you can do: ${line(m.file)}.` : ""}${m.docs ? ` [Docs](${m.docs})` : ""}`).join("\n")}
`);
console.log(`left-out.md: ${left.length} platforms. NOTICE.md: ${list.length} open sources behind ${shipped.length} descriptions. missing.md: ${own.length} from your own account, ${missing.length} without a public file.`);
