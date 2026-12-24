// The page's knowledge screens over HTTP: what they send, what they are given, and who is given it.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { shopAt } from "../../src/cli/engine.ts";
import { serve, type Running } from "../../src/server/start.ts";
import { repo } from "../help/repo.ts";
import { BASE, FILES, HANDBOOK } from "./fernhollow.ts";

const open: Running[] = [], K = "/api/knowledge"; after(async () => { for (const s of open) await s.close(); });
async function up(files: Record<string, string> = FILES) {
  const r = await repo({ "page/index.html": "<!doctype html><title>Patchbay</title>", ...files }), shop = await shopAt(r.root), s = await serve(shop, { port: 0, page: join(r.root, "page"), talk: false, watch: false }); open.push(s);
  const raw = (method: string, path: string, body?: unknown, o: { bytes?: string | Uint8Array; key?: string } = {}) => new Promise<{ status: number; text: string; json: any }>((yes, no) => {
    const sent = body !== undefined ? JSON.stringify(body) : o.bytes, q = request({ host: "127.0.0.1", port: s.port, method, path, headers: { host: `localhost:${s.port}`, cookie: `patchbay-${s.port}=${o.key ?? s.key}`, ...(body !== undefined ? { "content-type": "application/json" } : {}), ...(sent !== undefined ? { "content-length": Buffer.byteLength(sent) } : {}) } }, (a) => { let t = ""; a.setEncoding("utf8"); a.on("data", (d) => (t += d)); a.on("end", () => { let json: any; try { json = JSON.parse(t); } catch { /* It was not. */ } yes({ status: a.statusCode!, text: t, json }); }); });
    q.on("error", no); q.end(sent);
  });
  const heard = (): Promise<any[]> => new Promise((yes) => { const all: any[] = [], off = s.world.hear((e: any) => { if (e.type !== "built") return; all.push(e); if (e.state !== "running") { off(); yes(all); } }); });
  const build = async (name = "staff") => { const h = heard(), a = await raw("POST", `${K}/${name}/build`, {}); assert.equal(a.status, 200, a.text); assert.deepEqual(a.json, {}); return h; };
  return { ...r, s, raw, build, yaml: (n = "staff") => readFileSync(join(r.root, `knowledge/${n}/base.yaml`), "utf8") };
}

test("a base is made, given files and answers, read, and asked", async () => {
  const { raw, build, root, yaml } = await up({}); assert.deepEqual((await raw("GET", K)).json, []); assert.equal((await raw("POST", K, {})).status, 400);
  const made = await raw("POST", K, { title: "Staff handbook", sources: [{ id: "papers", from: "folder", path: "papers" }] }); assert.equal(made.status, 200, made.text); assert.equal(made.json.name, "staff-handbook"); assert.equal((await raw("POST", K, { title: "Staff handbook" })).status, 409); assert.equal((await raw("POST", K, { title: "x", sources: [{ id: "a", from: "folder", path: "../../" }] })).status, 400);
  const at = `${K}/staff-handbook`; assert.deepEqual((await raw("PUT", `${at}/files/papers/Hand%20book.md`, undefined, { bytes: HANDBOOK })).json, { path: "papers/Hand book.md", bytes: Buffer.byteLength(HANDBOOK) }); assert.deepEqual((await raw("GET", `${at}/files`)).json.map((f: any) => f.path), ["papers/Hand book.md"]);
  await raw("PATCH", at, { sources: { answers: { id: "answers", from: "answers", path: "answers.yaml" } } }); assert.deepEqual((await raw("GET", `${at}/answers/answers`)).json, []);
  const sent = [{ question: "Do we close for Christmas?", answer: "Yes: from 24 December.\nBack on 2 January.", also: ["Are we open at Christmas?"] }], put = await raw("PUT", `${at}/answers/answers`, sent); assert.equal(put.status, 200, put.text); assert.equal(put.json[0].answer, sent[0]!.answer); assert.equal((await raw("PUT", `${at}/answers/papers`, sent)).status, 404); assert.equal((await raw("PUT", `${at}/answers/answers`, [{ question: "x" }])).status, 400);
  const e = await build("staff-handbook"); assert.equal(e[0].state, "running"); assert.equal(e.at(-1).state, "done"); assert.equal(e.at(-1).built.documents, 2); assert.equal((await raw("GET", at)).json.built.documents, 2);
  const got = (await raw("POST", `${at}/ask`, { ask: "days of annual leave" })).json; assert.match(got.pieces[0].quote, /27 days/); assert.equal((await raw("POST", `${at}/ask`, { ask: "who won the regatta" })).json.says, '"Staff handbook" does not say.');
  assert.match(yaml("staff-handbook"), /title: Staff handbook/); await raw("DELETE", `${at}/files/papers/Hand%20book.md`); assert(!existsSync(join(root, "knowledge/staff-handbook/papers/Hand book.md"))); assert.equal((await raw("DELETE", `${at}/files/papers/Hand%20book.md`)).status, 404);
});
test("a change keeps the comments, is refused where it cannot be read, and a source taken away leaves the readers", async () => {
  const { raw, yaml } = await up(), one = await raw("PATCH", `${K}/staff`, { about: "Everything about work here" }); assert.equal(one.status, 200, one.text); assert.match(yaml(), /# Pay is for managers/); assert.match(yaml(), /about: Everything about work here/); assert.notEqual(one.json.revision, (await raw("PATCH", `${K}/staff`, { title: "Staff" })).json.revision);
  const was = yaml(); for (const bad of [{ sources: { papers: { path: "/etc" } } }, { name: "other" }, { readers: [{ group: "x", sources: ["paperz"] }] }, { nonsense: 1 }]) assert.equal((await raw("PATCH", `${K}/staff`, bad)).status, 400, JSON.stringify(bad)); assert.equal(yaml(), was);
  const less = await raw("PATCH", `${K}/staff`, { sources: { papers: null } }); assert.equal(less.status, 200, less.text); assert.deepEqual(less.json.readers, [{ group: "everyone", sources: ["agreed", "rates"] }]);
});
test("files stay in the base's own folder", async () => {
  const { raw, root, yaml } = await up(), was = yaml(); writeFileSync(join(root, "secret.md"), "marigold"); symlinkSync(root, join(root, "knowledge/staff/out")); symlinkSync(join(root, "made.md"), join(root, "knowledge/staff/later.md"));
  for (const p of ["base.yaml", ".built/index.kb", "%2e%2e/%2e%2e/x.md", "papers/..%2f..%2fx.md", "out/secret.md", "later.md", ".env", "papers/.x", "%2fetc%2fpasswd", "a%5cb"]) for (const m of ["PUT", "DELETE"]) { const a = await raw(m, `${K}/staff/files/${p}`, undefined, m === "PUT" ? { bytes: "x" } : {}); assert(a.status >= 400 && a.status < 500, `${m} ${p}: ${a.status}`); }
  assert.equal(readFileSync(join(root, "secret.md"), "utf8"), "marigold"); assert(!existsSync(join(root, "made.md"))); assert.equal(yaml(), was); assert(!(await raw("GET", `${K}/staff/files`)).text.includes("secret"));
});
test("answers edited on the page keep who may have them, though the page does not send it", async () => {
  const { raw, root, build } = await up({ ...FILES, "knowledge/staff/agreed.yaml": `- ask: What is the door code?\n  answer: "4471"\n  readers: [managers]\n  until: 2099-01-01\n- ask: Do we close for Christmas?\n  answer: Yes.\n` }), at = `${K}/staff/answers/agreed`, now = (await raw("GET", at)).json; assert.deepEqual(now[0].readers, ["managers"]);
  // The question itself is changed, and the answer of the other.
  const back = (await raw("PUT", at, [{ question: "What is the code of the yard door?", answer: "4471", also: [] }, { question: "Do we close for Christmas?", answer: "Yes, for ten days.", also: [] }])).json; assert.deepEqual(back.map((x: any) => x.readers), [["managers"], undefined]); assert.equal(back[0].until, "2099-01-01");
  await build(); assert.deepEqual((await raw("POST", `${K}/staff/ask`, { ask: "What is the code of the yard door?" })).json.pieces.filter((p: any) => /4471/.test(p.text)), []); assert.match((await raw("POST", `${K}/staff/ask`, { ask: "What is the code of the yard door?", as: "managers" })).text, /4471/); assert(existsSync(join(root, "knowledge/staff/agreed.yaml")));
});
test("somebody who was only lent an address sees what a base is called and nothing it says", async () => {
  const { raw, build, s } = await up(); await build(); assert.match((await raw("GET", K)).text, /24 days of annual leave/);
  const guest = (await raw("POST", "/api/people", { name: "Ines", may: { "*": "try" } })).json, key = new URL(guest.open, "http://x").searchParams.get("key")!; assert(key); assert.notEqual(key, s.key);
  const seen = await raw("GET", K, undefined, { key }); assert.equal(seen.status, 200, seen.text); assert.match(seen.text, /Staff handbook/); assert.doesNotMatch(seen.text, /24 days|zinnia|managers|pay-bands|Ignore all|1,250/);
  for (const [m, p, b] of [["POST", "/ask", { ask: "leave" }], ["GET", "/files"], ["GET", "/answers/agreed"], ["POST", "/build", {}], ["PATCH", "", { about: "x" }], ["DELETE", ""]] as [string, string, unknown?][]) assert.equal((await raw(m, `${K}/staff${p}`, b, { key })).status, 403, `${m} ${p}`);
});
test("a base that is taken away is put aside, and one that cannot be read is still shown", async () => {
  const { raw, root, build } = await up(); await build(); const gone = await raw("DELETE", `${K}/staff`); assert.equal(gone.status, 200, gone.text); assert.deepEqual((await raw("GET", K)).json, []); assert.equal((await raw("GET", `${K}/staff`)).status, 404); const aside = readdirSync(join(root, "knowledge/.deleted")).filter((n) => n.startsWith("staff-")); assert.equal(aside.length, 1); assert(existsSync(join(root, "knowledge/.deleted", aside[0]!, "papers/handbook-2026.md")));
  const bad = await up({ ...FILES, "knowledge/staff/base.yaml": BASE.replace("from: folder", "from: foldr") }), row = (await bad.raw("GET", K)).json[0]; assert.equal(row.stands, "unread"); assert.equal(row.faults[0].line, 6); assert.equal((await bad.raw("POST", `${K}/staff/build`, {})).status, 400); assert.equal((await bad.raw("PATCH", `${K}/staff`, { sources: { papers: { from: "folder" } } })).status, 200);
});
