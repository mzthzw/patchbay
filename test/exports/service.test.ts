// The sign-in service that is written beside a workflow, run as people run it: a pretend platform and a pretend sign-in page
// on this machine, two people, and calls that are none of the agent's.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import type { Auth, Operation, Platform } from "../../src/catalogue/types.ts";
import type { Blueprint, PlatformUse } from "../../src/blueprint/types.ts";
import { service } from "../../src/exports/service/write.ts";
import type { Whole } from "../../src/exports/types.ts";
import { signed } from "../../src/runtime/signed.ts";

const text = { type: "string" as const }, folder = mkdtempSync(join(tmpdir(), "sign-in-"));
const heard: { method: string; url: string; headers: IncomingMessage["headers"]; body: string }[] = [], tokens: URLSearchParams[] = [];
let site: Server, run: ChildProcess, at = "", here = "", old = "", dir = "", vars: Record<string, string> = {};
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });

const op = (id: string, call: Partial<Operation["call"]>, more: Partial<Operation> = {}) => ({ id, title: id, record: "Order", effect: "read", params: [], call: { protocol: "rest", method: "GET", ...call }, ...more }) as unknown as Operation;
const inPath = [{ name: "id", in: "path", required: true, type: "string" }] as never;
const calls = [
  op("shop.orders.get", { path: "/api/orders/{id}" }, { params: inPath }),
  op("shop.orders.create", { path: "/api/orders", method: "POST" }, { effect: "create", body: { type: "object", fields: { note: text } } as never }),
  op("books.entry.add", { path: "/soap", method: "POST", protocol: "soap", action: "AddEntry" } as never, { effect: "create", body: { type: "object", fields: { Memo: text, Lines: { type: "array", items: { type: "object", fields: { Amount: text } } } } } as never, result: { type: "object", fields: { EntryId: text } } as never }),
  op("post.letter.send", { path: "/letters/{id}", method: "PUT" }, { params: inPath, effect: "send", media: "multipart/form-data", body: { type: "object", fields: { title: text, file: { type: "string" } } } as never }),
  op("store.items.list", { path: "/items", method: "POST", action: "Store.List", protocol: "rpc" } as never, { media: "application/x-amz-json-1.1", body: { type: "object", fields: { table: text } } as never }),
  op("maps.places.get", { path: "/places" }),
  op("post.note.send", { path: "/notes", method: "POST" }, { effect: "send", body: { type: "object", fields: { body: { type: "object", fields: { content: text } }, importance: text } } as never }),
  op("post.sheet.put", { path: "/sheets", method: "PUT" }, { effect: "create", media: "text/csv", body: { type: "string" } as never }),
  op("post.file.put", { path: "/files/{id}/content", method: "PUT" }, { params: inPath, effect: "create", media: "text/csv", body: { type: "string" } as never }),
  op("till.sales.list", { path: "/sales" }),
];
const auths = (): Record<string, Auth> => ({
  shop: { kind: "oauth-code", authorize: `${at}/authorize`, token: `${at}/token`, scopes: {}, pkce: true } as unknown as Auth, books: { kind: "basic", user: "User", secret: "Password" } as Auth,
  post: { kind: "key", in: "header", name: "X-Token" } as Auth, store: { kind: "signed", scheme: "AWS Signature Version 4" }, maps: { kind: "jwt", token: `${at}/token`, note: "" },
  till: { kind: "oauth-code", authorize: `${at}/authorize`, token: `${at}/token`, scopes: {}, pkce: true } as unknown as Auth,
});
function made(): Whole {
  const a = auths(), platforms: PlatformUse[] = Object.keys(a).map((id) => ({ id, as: id === "shop" || id === "till" ? "person" : "service", auth: a[id]!.kind }) as PlatformUse);
  const tools = calls.map((c, i) => ({ name: `t${i}`, use: "", input: {}, steps: [{ id: "s", call: c.id, with: {} }] }));
  return { blueprint: { name: "orders", title: "Orders", platforms, tools, starts: [], rules: { ask: {} }, tests: [] } as unknown as Blueprint, books: [], bases: [], team: [], code: {}, facts: { till: { always: [{ in: "header", name: "X-Till-Access-Token", value: "the token from the exchange, not the client secret" }] } } as never, calls: Object.fromEntries(calls.map((c) => [c.id, c])), platforms: Object.fromEntries(Object.entries(a).map(([id, auth]) => [id, { id, name: id[0]!.toUpperCase() + id.slice(1), host: at, blanks: [], auth: [auth] } as unknown as Platform])) };
}
const start = async () => { run = spawn(process.execPath, [join(dir, "server.mjs")], { env: { PATH: process.env.PATH!, ...vars }, stdio: ["ignore", "pipe", "inherit"] }); await new Promise<void>((ok, no) => { run.stdout!.once("data", () => ok()); run.once("exit", (c) => no(new Error(`it ended with ${c}`))); }); };
const ask = (path: string, who: unknown, init: RequestInit = {}, key = vars.KEY!) => fetch(`${here}${path}`, { ...init, headers: { "x-key": key, ...(who ? { "x-person": encodeURIComponent(JSON.stringify(who)) } : {}), ...init.headers } });
const jo = { id: "u1", name: "Jo Hale", email: "jo@bramwell.example" }, ines = { id: "u2", name: "Ines Roy", email: "ines@bramwell.example" };

/** Goes through the pages as a person does in a browser. `mail`: the account they pick there. */
async function signIn(link: string, mail: string): Promise<Response> {
  const page = await fetch(link); assert.equal(page.status, 200); assert.match(await page.text(), /Go on to (Shop|Till)/);
  const to = await fetch(link, { method: "POST", redirect: "manual" }), cookie = to.headers.get("set-cookie")!.split(";")[0]!, there = new URL(to.headers.get("location")!);
  assert.equal(there.pathname, "/authorize"); assert.equal(there.searchParams.get("code_challenge_method"), "S256");
  const code = Buffer.from(JSON.stringify({ mail, check: there.searchParams.get("code_challenge") })).toString("base64url");
  return fetch(`${here}/back?state=${there.searchParams.get("state")}&code=${code}`, { headers: { cookie } });
}

before(async () => {
  site = createServer(async (req, res) => {
    let body = ""; for await (const c of req.setEncoding("latin1")) body += c;
    const say = (code: number, v: unknown, type = "application/json") => res.writeHead(code, { "content-type": type }).end(typeof v === "string" ? v : JSON.stringify(v));
    if (req.url === "/token") {
      const f = new URLSearchParams(body); tokens.push(f);
      if (f.get("grant_type") === "refresh_token") return say(200, { access_token: `${f.get("refresh_token")}-new`, expires_in: 3600 });
      if (f.get("assertion")) return say(200, { access_token: "stated", expires_in: 3600 });
      const { mail, check } = JSON.parse(Buffer.from(f.get("code")!, "base64url").toString()); if (createHash("sha256").update(f.get("code_verifier")!).digest("base64url") !== check) return say(400, { error: "invalid_grant" });
      return say(200, { access_token: `of ${mail}`, refresh_token: `again ${mail}`, expires_in: 3600, id_token: `x.${Buffer.from(JSON.stringify({ email: mail })).toString("base64url")}.x` });
    }
    heard.push({ method: req.method!, url: req.url!, headers: req.headers, body });
    if (old && req.headers.authorization === old) return say(401, { message: "old" });
    if (req.url === "/soap") return say(200, `<e:Envelope xmlns:e="http://schemas.xmlsoap.org/soap/envelope/"><e:Body><AddEntryResponse><EntryId>E-7</EntryId></AddEntryResponse></e:Body></e:Envelope>`, "text/xml");
    return say(200, { ok: true });
  });
  await new Promise<void>((ok) => site.listen(0, "127.0.0.1", ok)); at = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
  const free = createServer(); await new Promise<void>((ok) => free.listen(0, "127.0.0.1", ok)); const port = (free.address() as AddressInfo).port; await new Promise((ok) => free.close(ok));
  here = `http://localhost:${port}`; dir = join(folder, "sign-in"); const w = made();
  const files = service("Orders", w.blueprint.platforms.map((use) => ({ whole: w, use })));
  for (const f of files) { mkdirSync(dirname(join(dir, f.path)), { recursive: true }); writeFileSync(join(dir, f.path), f.text); }
  vars = { KEY: randomBytes(16).toString("hex"), SECRET: randomBytes(32).toString("hex"), ADDRESS: here, HOST: "localhost", PORT: String(port), DATA: join(dir, "kept.json"), SHOP_CLIENT_ID: "c", SHOP_CLIENT_SECRET: "s", TILL_CLIENT_ID: "c", TILL_CLIENT_SECRET: "s", BOOKS_USER: "u", BOOKS_SECRET: "p", POST_TOKEN: "word", STORE_USER: "AK", STORE_SECRET: "SK", STORE_REGION: "eu-west-1", MAPS_CLIENT_ID: "robot@maps.example", MAPS_PRIVATE_KEY: privateKey.replaceAll("\n", "\\n") };
  const example = files.find((f) => f.path === ".env.example")!.text; for (const k of Object.keys(vars)) if (k !== "HOST") assert.match(example, new RegExp(`^(# )?${k}=`, "m"), `${k} is in the example`);
  await start();
});
after(async () => { run?.kill(); site?.closeAllConnections(); site?.close(); rmSync(folder, { recursive: true, force: true }); });

test("each person signs in once, and calls are made as them", async () => {
  const no = await ask("/shop/api/orders/7", jo), { sign_in: link } = await no.json() as { sign_in: string }; assert.equal(no.status, 401); assert.ok(link.startsWith(`${here}/sign-in?for=`));
  assert.equal((await signIn(link, "ines@bramwell.example")).status, 403, "another account is not kept"); assert.equal((await ask("/shop/api/orders/7", jo)).status, 401);
  assert.equal((await fetch(link)).status, 400, "a link is good once");
  const second = (await (await ask("/shop/api/orders/7", jo)).json() as { sign_in: string }).sign_in; assert.equal((await signIn(second, jo.email)).status, 200);
  assert.equal((await ask("/shop/api/orders/7?x=1", jo)).status, 200); assert.equal(heard.at(-1)!.headers.authorization, `Bearer of ${jo.email}`); assert.equal(heard.at(-1)!.url, "/api/orders/7?x=1");
  for (const k of ["x-key", "x-person"]) assert.equal(heard.at(-1)!.headers[k], undefined, `${k} stays here`);
  assert.equal((await ask("/shop/api/orders/7", ines)).status, 401, "nobody works as somebody else"); assert.equal((await ask("/shop/api/orders/7", undefined)).status, 401);
});
test("only the agent's own calls, and only with the key", async () => {
  const n = heard.length;
  assert.equal((await ask("/shop/api/orders/7", jo, {}, "wrong")).status, 401); assert.equal((await ask("/shop/api/orders/7", jo, { method: "DELETE" })).status, 403); assert.equal((await ask("/shop/api/people", jo)).status, 403);
  assert.equal((await ask("/shop/api/orders/%2e%2e", jo)).status, 403); assert.equal((await ask("/shop/api/orders/a%2Fb", jo)).status, 403); assert.equal((await ask("/toString/x", jo)).status, 404); assert.equal(heard.length, n);
});
test("a sign-in that has run out is renewed once, and is still there after a restart", async () => {
  old = `Bearer of ${jo.email}`; const all = await Promise.all([ask("/shop/api/orders/7", jo), ask("/shop/api/orders/7", jo)]); assert.ok(all.every((r) => r.status === 200)); assert.equal(heard.at(-1)!.headers.authorization, `Bearer again ${jo.email}-new`);
  assert.equal(tokens.filter((t) => t.get("grant_type") === "refresh_token").length, 1);
  run.kill(); await new Promise((ok) => run.once("exit", ok)); await start();
  assert.equal((await ask("/shop/api/orders", jo, { method: "POST", body: '{"note":"a"}', headers: { "content-type": "application/json" } })).status, 200); assert.equal(heard.at(-1)!.headers.authorization, `Bearer again ${jo.email}-new`); assert.equal(heard.at(-1)!.body, '{"note":"a"}');
});
const json = (call: string, body: unknown, method = "POST") => ({ method, body: JSON.stringify(body), headers: { "content-type": "application/json", "x-write": call } });
test("a call in SOAP: JSON goes in, and JSON comes back", async () => {
  const r = await ask("/books/soap", undefined, json("books.entry.add", { Memo: "Doors & hinges", Lines: [{ Amount: "10" }, { Amount: "20" }] })); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { EntryId: "E-7" });
  const h = heard.at(-1)!; assert.match(h.headers["content-type"]!, /^text\/xml/); assert.match(h.body, /<\w+:Envelope/); assert.match(h.body, /Doors &amp; hinges/); assert.match(h.body, /10[\s\S]*20/); assert.equal(h.headers.authorization, `Basic ${Buffer.from("u:p").toString("base64")}`); assert.equal(h.headers["x-write"], undefined);
  const n = heard.length; assert.equal((await ask("/books/soap", undefined, json("books.entry.remove", {}))).status, 403); assert.equal((await ask("/books/soap", undefined, { method: "POST", body: "<x/>" })).status, 403); assert.equal(heard.length, n, "what is not named is not sent");
});
test("a call that takes a file", async () => {
  const r = await ask("/post/letters/9", undefined, json("post.letter.send", { title: "Reminder", file: { name: "letter.txt", type: "text/plain", data: "Dear all" } }, "PUT")); assert.equal(r.status, 200);
  const h = heard.at(-1)!; assert.match(h.headers["content-type"]!, /^multipart\/form-data; boundary=/); assert.match(h.body, /name="title"\r\n\r\nReminder/); assert.match(h.body, /filename="letter\.txt"\r\nContent-Type: text\/plain\r\n\r\nDear all/); assert.equal(h.headers["x-token"], "word");
});
test("a body with a field of that name goes as it was given, and so does a plain text", async () => {
  const note = { body: { content: "The jars are held." }, importance: "high" };
  assert.equal((await ask("/post/notes", undefined, json("post.note.send", note))).status, 200); assert.deepEqual(JSON.parse(heard.at(-1)!.body), note);
  assert.equal((await ask("/post/sheets", undefined, json("post.sheet.put", "lot,jars\nL1,24", "PUT"))).status, 200); assert.equal(heard.at(-1)!.body, "lot,jars\nL1,24"); assert.match(heard.at(-1)!.headers["content-type"]!, /^text\/csv/);
});
test("a file named by where it lies is that file and nothing past it", async () => {
  const put = async (at: string) => (await ask(`/post/files/${encodeURIComponent(at)}/content`, undefined, json("post.file.put", "a", "PUT"))).status;
  assert.equal(await put("root:/Recalls/L1/Who got it.csv:"), 200); assert.equal(heard.at(-1)!.url, `/files/${encodeURIComponent("root:/Recalls/L1/Who got it.csv:")}/content`);
  const n = heard.length; for (const no of ["root:/Recalls:/permissions:", "root:/../x:", "root:/a/../../x:", "root:/a//b:", "a/b", "root:/a\\b:", "root:/a/.:"]) assert.equal(await put(no), 403, no); assert.equal(heard.length, n);
});
test("a platform that wants the token under a name of its own gets it there", async () => {
  const { sign_in } = await (await ask("/till/sales", jo)).json() as { sign_in: string }; assert.equal((await signIn(sign_in, jo.email)).status, 200);
  assert.equal((await ask("/till/sales", jo)).status, 200); const h = heard.at(-1)!.headers; assert.equal(h["x-till-access-token"], `of ${jo.email}`); assert.equal(h.authorization, undefined);
});
test("a request that has to be signed", async () => {
  const r = await ask("/store/items", undefined, { method: "POST", body: '{"table":"a"}', headers: { "content-type": "application/x-amz-json-1.1", "x-amz-target": "Store.List" } }); assert.equal(r.status, 200);
  const h = heard.at(-1)!, names = /SignedHeaders=([^,]+)/.exec(h.headers.authorization!)![1]!.split(";"), stamp = String(h.headers["x-amz-date"]); assert.equal(h.headers["x-amz-target"], "Store.List");
  const again = signed({ method: "POST", url: `${at}/items`, headers: Object.fromEntries(names.filter((n) => n !== "host" && n !== "x-amz-date").map((n) => [n, String(h.headers[n])])), body: h.body }, { kind: "signed", scheme: "AWS Signature Version 4" }, { user: "AK", secret: "SK", region: "eu-west-1" }, Date.parse(stamp.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z")));
  assert.equal(h.headers.authorization, again.headers.Authorization);
});
test("a statement signed with a key of its own", async () => {
  assert.equal((await ask("/maps/places", undefined)).status, 200); assert.equal((await ask("/maps/places", undefined)).status, 200); assert.equal(heard.at(-1)!.headers.authorization, "Bearer stated");
  const all = tokens.filter((t) => t.get("assertion")); assert.equal(all.length, 1, "asked for once"); assert.equal(JSON.parse(Buffer.from(all[0]!.get("assertion")!.split(".")[1]!, "base64url").toString()).iss, "robot@maps.example");
});
