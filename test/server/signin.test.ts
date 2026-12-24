import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import type { Shelf } from "../../src/blueprint/shelf.ts";
import type { Facts } from "../../src/catalogue/facts.ts";
import type { Operation, Platform } from "../../src/catalogue/types.ts";
import type { Told } from "../../src/cli/types.ts";
import { hereFor, shopAt } from "../../src/cli/engine.ts";
import { connect } from "../../src/server/commands.ts";
import { netOf } from "../../src/runtime/oauth.ts";
import { SignIns } from "../../src/server/signin.ts";
import { Vault, type Keychain } from "../../src/server/vault.ts";
import { APP, vendor, type Vendor } from "../help/vendor.ts";

let v: Vendor, home: string, told: Told[], vault: Vault, s: SignIns, platforms: Platform[], facts: Record<string, Facts>;
const chain = (): Keychain => { let k: string | undefined; return { name: "a test", get: async () => k, set: async (x) => { k = x; } }; };
const way = (auth: Facts["ways"][number]["auth"], more: Partial<Facts["ways"][number]> = {}): Facts["ways"][number] => ({ auth, name: auth, as: auth === "oauth-code" ? "person" : "service", make: "https://ledgerly.example/apps", from: "https://ledgerly.example/docs", fields: [{ name: "client_id", label: "Client ID", secret: false, find: "" }, { name: "client_secret", label: "Client secret", secret: true, find: "" }], ...more });
const op = (id: string, method: string, path: string, effect: Operation["effect"], more: Partial<Operation> = {}): Operation => ({ id, source: "", title: id, record: "Bill", effect, call: { protocol: "rest", method, path }, params: [], ...more });
before(async () => { v = await vendor(); });
after(async () => { await v.close(); });
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "patchbay-in-")); told = []; vault = new Vault(home, chain()); for (const k of Object.keys(v.how)) delete (v.how as Record<string, unknown>)[k]; v.seen.length = 0; v.revoked.length = 0;
  const base = { vendor: "Ledgerly", category: "Finance and ERP" as const, does: "", site: "https://ledgerly.example", host: v.at, blanks: [] };
  platforms = [
    { ...base, id: "ledgerly", name: "Ledgerly", auth: [{ kind: "oauth-code", authorize: `${v.at}/authorize`, token: `${v.at}/token`, pkce: true, refresh: true }, { kind: "oauth-client", token: `${v.at}/token` }, { kind: "key", in: "header", name: "X-Api-Key" }, { kind: "basic", user: "Email", secret: "Password" }, { kind: "jwt", token: `${v.at}/token`, note: "" }] },
    { ...base, id: "plainly", name: "Plainly", auth: [{ kind: "key", in: "header", name: "X-Api-Key" }] },
  ];
  facts = { ledgerly: { platform: "ledgerly", read: "2026-12-01", before: [{ id: "admin", says: "An administrator allows it", who: "admin", from: "" }], holds: [], hello: { method: "GET", path: "/me", name: "Who am I", from: "" }, always: [{ in: "header", name: "Tenant-Id", value: "tenantId from GET /tenants", from: "" }], ways: [
    way("oauth-code", { back: "http-localhost" }), way("oauth-client"), way("key", { fields: [{ name: "key", label: "API key", secret: true, find: "" }] }), way("basic", { fields: [{ name: "username", label: "Email", secret: false, find: "" }, { name: "password", label: "Password", secret: true, find: "" }] }),
    way("jwt", { fields: [{ name: "key", label: "Key file", secret: true, find: "" }] }), way("oauth-code", { back: "device" }), way("oauth-code", { back: "https-only" }) ] } as Facts };
  const calls = [op("plainly.api.me.get", "GET", "/me", "read"), op("ledgerly.api.bills.list", "GET", "/bills", "read", { scopes: ["bills.read"] })];
  const shelf = { platform: (id: string) => platforms.find((p) => p.id === id), platforms: () => platforms, facts: (id: string) => facts[id], calls: (id: string) => calls.filter((c) => c.id.startsWith(`${id}.`)), get: (id: string) => calls.find((c) => c.id === id) } as unknown as Shelf;
  s = new SignIns({ root: home, shelf, vault, tell: (e) => { told.push(e); }, wait: async () => {} }); s.back = "http://localhost:8800/connect/back";
});
const USE = { id: "ledgerly", as: "person", auth: "oauth-code" } as const;
/** At the terminal, where a person types and a coding agent looks on. */
async function terminal(caller: "person" | "coding agent", typed: string[], g: Record<string, unknown>) {
  const root = mkdtempSync(join(tmpdir(), "patchbay-t-")); mkdirSync(join(root, "agents")); symlinkSync(join(import.meta.dirname, "../../catalogue"), join(root, "catalogue")); const shop = await shopAt(root, { vault }); shop.signins = s;
  const said: string[] = [], here = await hereFor(shop, { caller }), r = await connect(g, here, typed.length ? { ask: async (l) => { said.push(l); return typed.shift() ?? ""; }, say: (l) => { said.push(l); if (l.startsWith(v.at)) void v.approve(l).then((u) => fetch(u, { redirect: "manual" })); } } : undefined);
  return { ...r, said };
}
const app = { client_id: APP.id, client_secret: APP.secret };
const begin = async (more: object = {}) => { const r = await s.start("ledgerly", { way: "oauth-code-0", to: "live", fields: app, ...more }); assert.ok("open" in r); return r.open; };
const signIn = async () => { const back = await v.approve(await begin()); const page = await s.came(back.searchParams); assert.equal(page.ok, true, page.says); return s.list({ platform: "ledgerly" })[0]!; };
const mine = () => s.logins("live").get(USE, { person: "owner" });

test("a sign-in in the browser: state, PKCE and the address back, then who it is and which company", async () => {
  const c = await signIn();
  assert.equal(c.state, "connected"); assert.equal(c.as, "ana.reyes@northwind.example"); assert.equal(c.account, "Northwind Office Supplies"); assert.equal(c.renews, true); assert.deepEqual(c.saved?.map((x) => x.name), ["client_secret"]); assert.match(c.says ?? "", /reaches 2 accounts/);
  const login = await mine(); assert.deepEqual(login?.base?.always, [{ in: "header", name: "Tenant-Id", value: "t-1" }]);
  const states = told.flatMap((e) => (e.type === "connection" ? [e.connection.state] : [])); assert.deepEqual(states, ["waiting", "connected"]);
});
test("a state nobody began, one used already and one that comes twice are turned away", async () => {
  const back = await v.approve(await begin()), wrong = new URLSearchParams(back.searchParams); wrong.set("state", "made-up");
  assert.equal((await s.came(wrong)).ok, false); assert.equal(v.seen.some((x) => x.path === "/token"), false);
  assert.equal((await s.came(back.searchParams)).ok, true); const again = await s.came(back.searchParams); assert.equal(again.ok, false); assert.match(again.says, /used already/);
  assert.equal(s.list({ platform: "ledgerly" })[0]!.state, "connected");
});
test("a code that belongs to another sign-in is refused in its words, and nothing is kept", async () => {
  const back = await v.approve(await begin()), other = await v.approve(await begin()); const mixed = new URLSearchParams(other.searchParams); mixed.set("code", back.searchParams.get("code")!);
  const page = await s.came(mixed); assert.equal(page.ok, false); assert.match(page.says, /verifier is wrong/); assert.deepEqual(await vault.names("login/"), []); assert.equal(s.list({ platform: "ledgerly" })[0]!.state, "broken");
});
test("an answer from another sign-in server is not used", async () => {
  v.how.iss = "https://other.example"; const back = await v.approve(await begin()), page = await s.came(back.searchParams); assert.equal(page.ok, false); assert.match(page.says, /another sign-in \(other\.example\)/); assert.equal(v.seen.some((x) => x.path === "/token"), false);
});
test("saying no at the vendor leaves the one that worked as it was", async () => {
  await signIn(); v.how.denies = true; const page = await s.came((await v.approve(await begin())).searchParams); assert.equal(page.ok, false); assert.equal(s.list({ platform: "ledgerly" })[0]!.state, "connected"); assert.ok(await mine());
});
test("a token is renewed before it runs out, once however many calls ask, and each refresh token is used once", async () => {
  v.how.life = 30; await signIn(); delete v.how.life; const n = () => v.seen.filter((x) => x.form.grant_type === "refresh_token").length, all = await Promise.all([mine(), mine(), mine()]);
  assert.equal(n(), 1); assert.equal(new Set(all.map((l) => l!.credential.token)).size, 1); await mine(); assert.equal(n(), 1);
});
test("a token that dies in the middle of the work is renewed once; when that is refused, the sign-in is broken and says so", async () => {
  await signIn(); const old = (await mine())!; v.kill(); const fresh = await s.logins("live").renew!(USE, { person: "owner" }, old); assert.ok(fresh); assert.notEqual(fresh.credential.token, old.credential.token);
  v.refreshes.clear(); assert.equal(await s.logins("live").renew!(USE, { person: "owner" }, fresh), undefined);
  const c = s.list({ platform: "ledgerly" })[0]!; assert.equal(c.state, "broken"); assert.equal(c.fix, "Sign in again"); assert.match(c.says!, /used already/);
});
test("a vendor that cannot be reached for a new token does not end the sign-in", async () => {
  await signIn(); const old = (await mine())!; v.how.down = true; assert.equal(await s.logins("live").renew!(USE, { person: "owner" }, old), undefined); assert.equal(s.list({ platform: "ledgerly" })[0]!.state, "connected");
});
test("a person's sign-in is for that person alone, and for the kind of account it was made on", async () => {
  await signIn(); const l = s.logins("live"); assert.ok(await l.get(USE, { person: "owner" }));
  for (const w of [{ person: "somebody else" }, "alone", "service"] as const) assert.equal(await l.get(USE, w), undefined); assert.equal(await s.logins("sandbox").get(USE, { person: "owner" }), undefined);
});
test("an address changed after signing in gets nothing", async () => { await signIn(); platforms[0]!.host = "https://elsewhere.example"; assert.equal(await mine(), undefined); assert.match(s.list({ platform: "ledgerly" })[0]!.says!, /address of Ledgerly was changed/); });
test("a typed code, a key, a name and password, an application of its own and a signed statement", async () => {
  const d = await s.start("ledgerly", { way: "oauth-code-5", to: "live", fields: app }); assert.deepEqual(d, { code: "KTRN-4827", at: `${v.at}/activate` }); while (s.list({ platform: "ledgerly" })[0]!.state === "waiting") await new Promise((r) => setTimeout(r, 5)); assert.equal(s.list({ platform: "ledgerly" })[0]!.state, "connected");
  for (const [way, fields] of [["key-2", { key: APP.key }], ["basic-3", { username: "ana.reyes@northwind.example", password: APP.password }], ["oauth-client-1", app], ["jwt-4", { key: JSON.stringify({ client_email: "robot@northwind.example", private_key: v.pem, private_key_id: "k1" }) }]] as const) {
    const r = await s.start("ledgerly", { way, to: "live", whose: "service", fields }); assert.ok("connection" in r, way); assert.equal(r.connection.state, "connected"); assert.ok(r.connection.apart); assert.ok(await s.logins("live").get(USE, "service"));
  }
});
test("a client secret wanted in the header instead of the form is sent there", async () => { v.how.basicOnly = true; assert.equal((await signIn()).state, "connected"); });
test("what is wrong or missing is named, and a wrong key is not kept", async () => {
  await assert.rejects(s.start("ledgerly", { way: "oauth-code-0", fields: { client_id: APP.id } }), (e: any) => e.status === 422 && /Client secret/.test(e.message) && e.more.fields[0] === "client_secret");
  await assert.rejects(s.start("ledgerly", { way: "key-2", fields: { key: "wrong-key-55120" } }), (e: any) => e.status === 422 && /not valid/.test(e.message) && !e.message.includes("wrong-key-55120"));
  await assert.rejects(s.start("ledgerly", { way: "oauth-code-6", fields: app }), /https address/); await assert.rejects(s.start("ledgerly", { way: "nope" }), /no way in/); assert.deepEqual(await vault.names(), []);
  // What is kept already need not be typed again.
  await signIn(); assert.ok("open" in (await s.start("ledgerly", { way: "oauth-code-0", to: "live", fields: {} })));
});
test("a platform nobody wrote about is proved by a read of its own, and its needs are ticked off", async () => {
  const r = await s.start("plainly", { way: "key-0", to: "live", fields: { token: APP.key } }); assert.ok("connection" in r); assert.equal(r.connection.account, "Northwind Office Supplies");
  assert.equal(s.confirm("ledgerly", "admin", true)[0]!.needs[0]!.done, "yes"); assert.throws(() => s.confirm("ledgerly", "nope", true), /nothing called/);
});
test("rights the calls need and were not given are named", async () => { v.how.scopes = "profile"; const c = await signIn(); assert.deepEqual(c.missing, ["bills.read"]); });
test("forgetting gives the token back and leaves nothing", async () => { await signIn(); const [c] = await s.forget("ledgerly"); assert.equal(c!.state, "practice"); assert.equal(v.revoked.length, 1); assert.deepEqual(await vault.names(), []); assert.equal(await mine(), undefined); });
test("check asks the platform again", async () => { await signIn(); assert.equal((await s.check("ledgerly"))[0]!.state, "connected"); v.kill(); v.refreshes.clear(); assert.equal((await s.check("ledgerly"))[0]!.state, "broken"); });

test("no secret is in a file, an event, an error, an address or anything shown", async () => {
  v.how.says = `the client ${APP.id} with ${APP.secret} is not known`; const heard: string[] = [];
  await signIn(); const token = (await mine())!.credential.token!; v.kill(); v.refreshes.clear(); await s.logins("live").renew!(USE, { person: "owner" }, (await mine())!); await s.start("ledgerly", { way: "key-2", whose: "service", fields: { key: "wrong-key-55120" } }).catch((e: Error & { more?: object }) => heard.push(e.message, JSON.stringify(e.more ?? {})));
  heard.push(JSON.stringify(told), JSON.stringify(s.list()), JSON.stringify(s.list({ platform: "ledgerly" })), await begin());
  for (const f of readdirSync(home)) heard.push(readFileSync(join(home, f), "latin1")); const refresh = v.seen.find((x) => x.form.refresh_token)!.form.refresh_token!;
  for (const x of [APP.secret, token, refresh, "wrong-key-55120"]) for (const h of heard) { assert.equal(h.includes(x), false, h.slice(0, 300)); assert.equal(h.includes(Buffer.from(x).toString("base64")), false); }
  if (process.platform !== "win32") for (const f of ["secrets", "connections.json"]) assert.equal(statSync(join(home, f)).mode & 0o077, 0, f); rmSync(home, { recursive: true });
});
test("connect at the terminal goes to the browser and back; a coding agent sees how things stand and no secret", async (t) => {
  process.env.PATCHBAY_WINDOW = "none"; t.after(() => { delete process.env.PATCHBAY_WINDOW; });
  let r; try { r = await terminal("person", [APP.id, APP.secret], { platform: "ledgerly", way: "oauth-code-0", to: "live" }); } catch (e) { if (/has port 8800/.test((e as Error).message)) return t.skip("port 8800 is taken on this machine"); throw e; }
  assert.equal(r.ok, true); assert.match(r.text, /signed in to the real one as Northwind Office Supplies, ana\.reyes/); assert.ok(r.said.some((l) => l.includes("Redirect address: http://localhost:8800/connect/back"))); assert.equal(JSON.stringify([r.said, r.data, r.text]).includes(APP.secret), false);
  const agent = await terminal("coding agent", [], { platform: "ledgerly" }), all = JSON.stringify(agent), token = (await mine())!.credential.token!; assert.match(agent.text, /signed in/); for (const x of [APP.secret, token]) assert.equal(all.includes(x), false);
  await assert.rejects(terminal("coding agent", [], { platform: "ledgerly", forget: true }), /Only a person/);
});
test("a sign-in is only sent over https, or to this machine", async () => { await assert.rejects(netOf()("http://ledgerly.example/token", { method: "POST", headers: {} }), /begin with https/); });
