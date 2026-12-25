// The long work is done beside the server's thread: whoever asks for something else meanwhile is answered at once.
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { after, test } from "node:test";
import { serve, type Running } from "../../src/server/start.ts";
import { REAL, repo } from "../help/repo.ts";

const open: Running[] = [], DESK = "customer-incident-desk"; after(async () => { for (const s of open) await s.close(); });
async function up() {
  const r = await repo(); cpSync(join(REAL, "examples", DESK), join(r.root, "examples", DESK), { recursive: true }); mkdirSync(join(r.root, "page")); writeFileSync(join(r.root, "page/index.html"), "<!doctype html><title>Patchbay</title>");
  const s = await serve(r.shop, { port: 0, page: join(r.root, "page"), talk: false, watch: false, apart: "plain" }), told: any[] = []; open.push(s); s.world.hear((e) => { told.push(e); });
  const ask = (method: string, path: string, body?: unknown, more: Record<string, string> = {}) => new Promise<{ status: number; json: any }>((yes, no) => {
    const sent = body === undefined ? undefined : JSON.stringify(body), q = request({ agent: false, host: "127.0.0.1", port: s.port, method, path, headers: { host: `localhost:${s.port}`, cookie: `patchbay-${s.port}=${s.key}`, ...(sent ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(sent)) } : {}), ...more } }, (a) => { let t = ""; a.setEncoding("utf8").on("data", (d) => (t += d)).on("end", () => yes({ status: a.statusCode!, json: JSON.parse(t) })); });
    q.on("error", no); q.end(sent);
  });
  /** The longest that a small question asked every 50 ms waited while something else went on. */
  const meanwhile = async <T>(run: () => Promise<T>): Promise<{ got: T; longest: number }> => {
    // The asking is done on the server's own thread, so a question that could not even be asked in time counts as one that waited.
    let longest = 0, last = performance.now(); const all: Promise<void>[] = [], one = () => { const t = performance.now(); longest = Math.max(longest, t - last - 50); last = t; all.push(ask("GET", "/api/me").then((a) => { assert.equal(a.status, 200); longest = Math.max(longest, performance.now() - t); })); };
    one(); const timer = setInterval(one, 50); try { const got = await run(); clearInterval(timer); await Promise.all(all); one(); await all.at(-1); return { got, longest }; } finally { clearInterval(timer); }
  };
  return { ...r, s, ask, meanwhile, told };
}

test("the server answers others while a copy is made and while a base is read", async () => {
  const { ask, meanwhile, told } = await up(); await ask("GET", "/api/library/examples");
  // On a machine that is busy with other things every answer is late, so it is held against how late they are with nothing going on.
  const still = await meanwhile(() => new Promise((y) => setTimeout(y, 1000))), most = Math.max(250, still.longest * 3);
  const copy = await meanwhile(() => ask("POST", `/api/library/examples/${DESK}`, { title: "Service desk" })); assert.equal(copy.got.status, 200, JSON.stringify(copy.got.json)); assert.equal(copy.got.json.name, "service-desk");
  assert(copy.longest <= most, `an answer took ${Math.round(copy.longest)} ms while a copy was made; ${Math.round(most)} at most`);
  // Every step is told, once each, and in the order it happened.
  assert.equal(told.filter((e) => e.type === "changed" && e.agent === "service-desk").length, 1); const built = told.filter((e) => e.type === "built"); assert(built.some((e) => e.state === "running" && e.pieces > 0), "how many pieces were read is told on the way"); assert.equal(built.at(-1).state, "done");
  const base = copy.got.json.read[0].base, read = await meanwhile(() => ask("POST", `/api/knowledge/${base}/build`, {})); assert.equal(read.got.status, 200, JSON.stringify(read.got.json)); assert(read.longest <= most, `an answer took ${Math.round(read.longest)} ms while a base was read; ${Math.round(most)} at most`);
  // The page asks for the copy next: it is there, and a change to it is known to whoever asks after.
  const A = "/api/agents/service-desk", now = (await ask("GET", A)).json, next = await ask("PATCH", A, { title: "Night desk" }, { "if-match": now.revision }); assert.equal(next.status, 200); assert.equal((await ask("GET", A)).json.blueprint.title, "Night desk");
  assert((await ask("GET", "/api/agents")).json.some((a: any) => a.name === "service-desk" && a.title === "Night desk"));
  // What goes wrong over there is answered as it would be here.
  assert.equal((await ask("PATCH", A, { title: "Old desk" }, { "if-match": now.revision })).status, 409); assert.equal((await ask("PATCH", A, { title: "x" })).status, 428); assert.equal((await ask("GET", "/api/agents/nobody")).status, 404);
  const none = await ask("POST", "/api/library/examples/nothing", { title: "Lamp desk" }); assert(none.status >= 400 && none.status < 500, String(none.status)); assert.match(none.json.error, /there is no example "nothing"/i);
});
