// Adds a platform the catalogue does not have, from a description you hold. Everything stays in own/ and catalogue/local/, which git ignores.
//   node tools/own.ts --id oak-ledger --name "Oak Ledger" --file own/oak-ledger/description.yaml [--host https://api.oak-ledger.com]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { hasBlank } from "../src/catalogue/names.ts";
import { words } from "../src/catalogue/words.ts";
import type { Auth, Platform } from "../src/catalogue/types.ts";
import { filled, ownReadings, realOrigin } from "./compile.ts";
import { OWN, ownPlatforms, platforms } from "./raw.ts";
import { load } from "./read/openapi.ts";
import { isObject, type Json, type Reading } from "./read/kit.ts";
import { sniff } from "./read/index.ts";

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The address most of the calls go to, with a blank for what the customer has to say. */
export function hostIn(reading: Reading, as: Platform): string | undefined {
  const count = new Map<string, number>();
  for (const d of reading.operations) {
    const at = /^[a-z]+:\/\/[^/]+/i.exec(filled(d, as))?.[0], real = at && (realOrigin(at, as) ?? (/^[a-z]+:\/\/\{[^{}]+\}(:\d+)?$/i.test(at) ? at : undefined));
    if (real) count.set(real, (count.get(real) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** Ways to sign in that the description states. */
export function signIn(text: string, kind: string): Auth[] {
  const out: Auth[] = [], bearer: Auth = { kind: "key", in: "header", name: "Authorization", prefix: "Bearer " };
  if (!["openapi", "swagger", "postman", "discovery"].includes(kind)) return out;
  const doc: Json = load(text);
  if (kind === "postman") {
    const auth = (isObject(doc.collection) ? doc.collection : doc).auth, of = (k: string) => (Array.isArray(auth?.[auth.type]) ? auth[auth.type].find((x: Json) => x?.key === k)?.value : undefined);
    if (auth?.type === "bearer" || auth?.type === "oauth2") out.push(bearer);
    if (auth?.type === "basic") out.push({ kind: "basic", user: "user name", secret: "password" });
    if (auth?.type === "apikey" && typeof of("key") === "string") out.push({ kind: "key", in: of("in") === "query" ? "query" : "header", name: of("key") });
    return out;
  }
  const schemes = Object.values((doc.components?.securitySchemes ?? doc.securityDefinitions ?? {}) as Json).filter(isObject);
  for (const s of schemes) {
    const type = String(s.type).toLowerCase(), address = (v: unknown): v is string => typeof v === "string" && /^https:\/\//.test(v);
    if (type === "apikey" && (s.in === "header" || s.in === "query") && typeof s.name === "string") out.push({ kind: "key", in: s.in, name: s.name });
    else if (type === "basic" || (type === "http" && /^basic$/i.test(s.scheme))) out.push({ kind: "basic", user: "user name", secret: "password" });
    else if (type === "http" && /^bearer$/i.test(s.scheme)) out.push(bearer);
    else if (type === "oauth2") {
      const flows: Json = isObject(s.flows) ? s.flows : { [{ accessCode: "authorizationCode", application: "clientCredentials" }[String(s.flow)] ?? "other"]: s };
      const code = flows.authorizationCode, client = flows.clientCredentials;
      if (address(code?.tokenUrl) && address(code.authorizationUrl)) out.push({ kind: "oauth-code", authorize: code.authorizationUrl, token: code.tokenUrl, pkce: false, refresh: true });
      if (address(client?.tokenUrl)) out.push({ kind: "oauth-client", token: client.tokenUrl });
    }
  }
  if (kind === "discovery" && doc.auth?.oauth2) out.push({ kind: "oauth-code", authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token", pkce: true, refresh: true });
  const seen = new Set<string>();
  return out.filter((a) => { const k = JSON.stringify(a); return seen.has(k) ? false : !!seen.add(k); });
}

function main(): string | undefined {
  const given = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
  const id = given("id") ?? "", name = given("name") ?? "", file = resolve(given("file") ?? "");
  if (!/^[a-z\d]+(-[a-z\d]+)*$/.test(id)) return "The id has to be small letters, digits and hyphens, for example oak-ledger.";
  if (!name.trim()) return "It needs a name.";
  if (platforms().some((p) => p.id === id)) return `${id} is in the catalogue already. Put your file in own/${id}/ and run: npm run compile -- --only ${id}`;
  if (!file.startsWith(join(OWN, id) + sep) || !existsSync(file)) return `The file has to be in own/${id}/.`;
  const text = readFileSync(file, "utf8"), kind = sniff(text);
  if (!kind) return "This is not a kind of description that can be read. OpenAPI, Swagger, Postman, WSDL, GraphQL, OData and Google discovery files can.";

  const said = given("host")?.replace(/\/+$/, "");
  if (said !== undefined && !/^https?:\/\/[^/\s]+(\/\S*)?$/.test(said)) return `${said} is not an address. It should begin with https://`;
  const draft: Platform = { id, name: name.trim(), vendor: name.trim(), category: "Other", does: "Added from a file of your own", site: said ?? "", host: said ?? "https://{host}", blanks: [], auth: [] };
  const list = ownReadings(draft), calls = list.reduce((n, l) => n + l.reading.operations.length, 0);
  if (!calls) return `No calls could be read from it${list[0]?.reading.skipped[0] ? `: ${list[0].reading.skipped[0].why}` : ""}.`;
  const host = said ?? hostIn(list[0]!.reading, draft);
  // Not known: asked for when an agent is connected, as for every platform people run themselves.
  draft.host = host ?? "https://{host}";
  draft.blanks = [...new Set(hasBlank(draft.host))].map((b) => ({ name: b, label: b === "host" ? `Your ${draft.name} server` : `Your ${draft.name} ${words(b).join(" ")}`, example: b === "host" ? "api.northwind.example" : "northwind" }));
  draft.site = /\{/.test(draft.host) ? "" : draft.host;
  const auth = signIn(text, kind);
  if (!auth.length) console.log(`The file does not say how to sign in, so a token in the Authorization header is taken. To change it, see ${id} in own/platforms.json.`);
  draft.auth = auth.length ? auth : [{ kind: "key", in: "header", name: "Authorization", prefix: "Bearer " }];
  if (!host) console.log("The file does not say its address. You will be asked for it when you connect.");
  const at = join(OWN, "platforms.json");
  mkdirSync(dirname(at), { recursive: true });
  const before = ownPlatforms();
  writeFileSync(at, JSON.stringify([...before.filter((p) => p.id !== id), draft].sort((a, b) => (a.id < b.id ? -1 : 1)), null, 1) + "\n");
  const run = spawnSync(process.execPath, [join(import.meta.dirname, "compile.ts"), "--only", id], { encoding: "utf8" });
  if (run.status !== 0) { writeFileSync(at, JSON.stringify(before, null, 1) + "\n"); return run.stdout.trim().split("\n").at(-1) || upper(run.stderr.trim().split("\n").find((l) => /Error/.test(l)) ?? "it could not be put together"); }
  console.log(`${draft.name}: ${calls} calls`);
}
if (import.meta.main) { const wrong = main(); if (wrong) { console.log(wrong); process.exitCode = 1; } }
