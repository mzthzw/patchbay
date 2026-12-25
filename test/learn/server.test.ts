// The Reading page's whole way on the real server, with no key on the machine: files go up, reading begins by itself, a person
// decides, and an agent is made that passes its check. Then the same from the terminal, and what a coding agent may not do.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import type { Found, Reading } from "../../src/learn/types.ts";
import type { Event } from "../../src/server/api.ts";
import { serve, type Running } from "../../src/server/start.ts";
import { repo } from "../help/repo.ts";
import { files } from "./firm.ts";

for (const k of ["ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) delete process.env[k];
const open: Running[] = []; after(async () => { for (const s of open) await s.close(); });
async function up() {
  const r = await repo({ "page/index.html": "<!doctype html><title>Patchbay</title>" }), s = await serve(r.shop, { port: 0, page: join(r.root, "page"), talk: false, watch: false }), told: Event[] = []; open.push(s); r.shop.hear((e) => told.push(e as Event));
  const raw = (method: string, path: string, { body, bytes, from, key = s.key }: { body?: unknown; bytes?: string; from?: string; key?: string | null } = {}) => new Promise<{ status: number; json: any }>((yes, no) => {
    const sent = body !== undefined ? JSON.stringify(body) : bytes, q = request({ host: "127.0.0.1", port: s.port, method, path, headers: { host: `localhost:${s.port}`, ...(key ? { cookie: `patchbay-${s.port}=${key}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : { "content-type": "application/octet-stream" }), ...(from ? { "if-match": from } : {}), ...(sent !== undefined ? { "content-length": String(Buffer.byteLength(sent)) } : {}) } }, (a) => { let t = ""; a.setEncoding("utf8").on("data", (d) => (t += d)).on("end", () => { let json; try { json = JSON.parse(t); } catch { json = t; } yes({ status: a.statusCode!, json }); }); }); q.on("error", no); q.end(sent);
  });
  /** Resolves when the reading has come to its end; asked for before the files are sent. */
  const read = () => new Promise<void>((yes) => { const off = r.shop.hear((e) => { const x = e as { type: string; part?: string; state?: string }; if (x.type === "learn" && x.part === "tests" && x.state === "done") { off(); yes(); } }); });
  return { ...r, s, raw, told, read };
}
const is = (r: Reading, re: RegExp): Found => { const f = r.found.find((x) => re.test(x.says)); assert.ok(f, r.found.map((x) => x.says).join(" | ")); return f; };

test("from uploaded files to a made agent", async () => {
  const { raw, read, told, root, run } = await up(), made = await raw("POST", "/api/readings", { body: { title: "Refund desk", asked: "Deal with refunds for lost and broken parcels" } }); assert.equal(made.status, 200, JSON.stringify(made.json)); const R = `/api/readings/${made.json.name}`, done = read();
  for (const f of files()) { const got = await raw("PUT", `${R}/files/${f.name.split("/").map(encodeURIComponent).join("/")}`, { bytes: f.text }); assert.equal(got.status, 200, JSON.stringify(got.json)); assert.equal(got.json.file, f.name); }
  await done; let r = (await raw("GET", R)).json as Reading & { revision: string }; assert.equal(r.state, "done"); assert.equal(r.cases.length, 20); assert.equal((await raw("GET", "/api/readings")).json[0].name, r.name); assert.ok(told.some((e) => e.type === "learn"));
  // A finding leads back to its line.
  const days = is(r, /14 days/), p = days.done[0]!, src = (await raw("GET", `${R}/sources/${p.source}`)).json; assert.ok(src.lines.find((l: { at: string; words: string }) => l.at === p.at).words.includes(p.words));
  assert.equal((await raw("POST", `${R}/try`, { body: { found: days.id, case: r.cases[0]!.id } })).status, 200);
  // Two people decide at once.
  const pounds = is(r, /£100/), never = is(r, /^Never promise/), answer = r.found.find((f) => f.kind === "answer")!, D = (body: unknown, from?: string) => raw("PATCH", R, { body, ...(from ? { from } : {}) });
  assert.equal((await D({ found: { [pounds.id]: { is: "kept" } } })).status, 428);
  const [one, two] = await Promise.all([D({ found: { [pounds.id]: { is: "kept" } } }, r.revision), D({ found: { [pounds.id]: { is: "left out" } } }, r.revision)]), won = one.status === 200 ? one : two, lost = won === one ? two : one; assert.equal(won.status, 200); assert.equal(lost.status, 409); assert.deepEqual(lost.json.clash.both, [`found.${pounds.id}`]); assert.equal(lost.json.clash.now, won.json.revision);
  const all = await D({ found: { [pounds.id]: { is: "kept" }, [days.id]: { is: "changed", choice: 0 }, [never.id]: { is: "kept" }, [answer.id]: { is: "kept" }, ...Object.fromEntries(r.found.filter((f) => f.kind === "test" || f.kind === "job").map((f) => [f.id, { is: "kept" }])) } }, won.json.revision); assert.equal(all.status, 200, JSON.stringify(all.json));
  const agent = await raw("POST", `${R}/agent`, { body: {} }); assert.equal(agent.status, 200, JSON.stringify(agent.json)); const name = agent.json.agent.blueprint.name as string, plan = agent.json.plan;
  assert.ok(existsSync(join(root, "agents", name, "agent.yaml"))); const book = readdirSync(join(root, "rules")).map((f) => readFileSync(join(root, "rules", f), "utf8")).join("\n"); assert.match(book, /30 days/); assert.match(book, /team leaders/); assert.doesNotMatch(book, /14 days/);
  const base = readdirSync(join(root, "knowledge")); assert.equal(base.length, 1); assert.ok(plan.kept?.length, "what was kept is in the plan"); assert.ok(agent.json.agent.may === "owner");
  const again = (await raw("GET", `/api/agents/${name}`)).json; /* What it does and where it works is for the plan, which is given with it. */ const left = again.problems.filter((x: { level: string }) => x.level === "stop").map((x: { at: string }) => x.at); assert.deepEqual(left.filter((x: string) => !["instructions", "platforms", "starts", "tools"].includes(x)), []); assert.match(JSON.stringify([again.blueprint, plan]), /Never promise/);
  const sound = await run(`rules check ${readdirSync(join(root, "rules")).find((f) => f.endsWith(".yaml"))!.replace(".yaml", "")}`); assert.ok(sound.ok !== false, sound.text);
  assert.equal((await raw("GET", R)).json.agent, name); assert.ok(told.some((e) => e.type === "changed"));
});

test("what the reading's addresses refuse", async () => {
  const { raw } = await up(), n = (await raw("POST", "/api/readings", { body: { title: "Calls" } })).json.name as string; assert.equal((await raw("GET", "/api/readings", { key: null })).status, 401); assert.equal((await raw("GET", "/api/readings/no-such")).status, 404); assert.equal((await raw("GET", "/api/readings/..%2f..%2fagents")).status, 400);
  for (const path of ["..%2f..%2fout.txt", "%2e%2e/out.txt"]) { const g = await raw("PUT", `/api/readings/${n}/files/${path}`, { bytes: "Agent: hello\nCaller: hello" }); assert.ok([200, 400, 404].includes(g.status)); if (g.status === 200) assert.ok(!/\.\./.test(g.json.file), g.json.file); }
  const sound = await raw("PUT", `/api/readings/${n}/files/call.mp3`, { bytes: "ID3\u0004" }); assert.match(JSON.stringify(sound.json), /transcript/i); assert.equal((await raw("POST", `/api/readings/${n}/agent`, { body: {} })).status >= 400, true);
});

test("the same from the terminal, and what a coding agent may not do", async () => {
  const { root, run } = await repo(); mkdirSync(join(root, "drop/calls"), { recursive: true }); for (const f of files()) writeFileSync(join(root, "drop", f.name), f.text); writeFileSync(join(root, ".home/secret.txt"), "Agent: x");
  const got = await run(["learn", "refunds", join(root, "drop/refund-policy.md"), join(root, "drop/calls"), "--by", "plain"]); assert.ok(got.ok !== false, JSON.stringify(got).slice(0, 600)); assert.match(JSON.stringify(got), /14 days/);
  const list = readdirSync(join(root, "learn/.readings")); assert.ok(list.includes("refunds")); const shown = await run("learn show refunds"); assert.match(JSON.stringify(shown), /not followed/);
  const id = (await run("learn show refunds --json")) as unknown as { data?: Reading }, r = id.data!; assert.ok(r?.found?.length, JSON.stringify(id).slice(0, 400));
  await assert.rejects(async () => { const g = await run(["learn", "keep", "refunds", r.found[0]!.id], "coding agent" as never); if (g.ok === false) throw new Error("refused"); });
  await assert.rejects(async () => { const g = await run(["learn", "refunds", join(root, ".home/secret.txt")], "coding agent" as never); if (g.ok === false) throw new Error("refused"); });
  assert.ok((await run(["learn", "keep", "refunds", is(r, /£100/).id])).ok !== false); const m = await run("learn make refunds"); assert.ok(m.ok !== false, JSON.stringify(m).slice(0, 600)); const made = readdirSync(join(root, "agents")).filter((x) => !x.startsWith(".")); assert.equal(made.length, 1, made.join());
});
