// Stands in for src/server while it is being written. Keeps to src/server/api.ts, answers with the made-up session.
//   node dev/server.ts [--port 8802] [--more <folder of platform lists>] [--fill 800]
// GET /api/dev/drop?for=8   the server goes away for 8 seconds
// GET /api/dev/slow?by=900  every answer waits
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { AgentFull, AgentRow, Event, Logo, Part, Parts, PlatformRow, StepId } from "../../src/server/api.ts";
import type { Category, Operation } from "../../src/catalogue/types.ts";
import { app } from "./app/routes.ts";
import { basic } from "./basic/routes.ts";
import { callsOf, count } from "./calls.ts";
import { access, call as callOf, counts, docsOf, found, made, shelf, tried } from "./shelf.ts";
import { answer as settle, patchOf, plan, where, type Settled } from "./guide.ts";
import { knowledge } from "./knowledge.ts";
import { LIST } from "./platforms.ts";
import { paths } from "./path/routes.ts";
import { PEOPLE } from "./app/world.ts";
import { reading } from "./reading/routes.ts";
import { books } from "./rules.ts";
import { talking } from "./talk/routes.ts";
import { ahead, chaser, files, history, look, next, others, parts, secrets, suggest } from "./session.ts";
import { proofOf } from "./proof.ts";
import { guards } from "./guards/routes.ts";
import { outputs } from "./outputs/routes.ts";

const { values: args } = parseArgs({ options: { port: { type: "string", default: "8802" }, more: { type: "string" }, fill: { type: "string" } } });
const REPO = fileURLToPath(new URL("../../", import.meta.url)), LOGOS = join(REPO, "catalogue/logos");
type Mark = Logo & { tile?: boolean };
const read = <T>(file: string, otherwise: T): T => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return otherwise; } };

// Platforms and their marks. Read again whenever asked, since both are still being gathered.
type Known = { id: string; name: string; vendor: string; category: Category; does: string; colour?: string; auth?: { kind: string }[] };
const marks = () => read<Record<string, Mark>>(join(LOGOS, "logos.json"), {});
const mark = (id: string, colour: string, all = marks()): Mark => { const m = all[id]; return m ? { ...(m.file ? { file: m.file } : {}), colour: m.colour ?? colour, ...(m.dark ? { dark: m.dark } : {}), ...(m.tile ? { tile: true } : {}) } : { colour }; };
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function platforms(): Known[] {
  const all = new Map<string, Known>(LIST.map((p) => [p.id, p as Known]));
  const add = (list: Known[]) => { for (const p of list) { if (!p.name || !p.category || p.id === "oracle") continue; const same = [...all.values()].find((x) => plain(x.name) === plain(p.name)); if (same && same.id !== p.id) all.delete(same.id); all.set(p.id, { ...all.get(p.id), ...p }); } };
  const kept = read<Known[] | { platforms: Known[] }>(join(REPO, "catalogue/platforms.json"), []); add(Array.isArray(kept) ? kept : kept.platforms ?? []);
  if (args.more && existsSync(args.more)) for (const f of readdirSync(args.more)) if (f.endsWith(".json")) { const d = read<{ platforms?: Known[] }>(join(args.more, f), {}); if (Array.isArray(d.platforms)) add(d.platforms); }
  const out = [...all.values()]; const most = Number(args.fill ?? 0); const real = out.length;
  for (let i = 0; out.length < most; i++) { const p = out[i % real]!; out.push({ ...p, id: `${p.id}--${2 + Math.floor(i / real)}`, name: `${p.name} ${2 + Math.floor(i / real)}` }); }
  return out;
}
let cache: { at: number; list: Known[] } = { at: 0, list: [] };
const list = () => { if (Date.now() - cache.at > 5000) cache = { at: Date.now(), list: platforms() }; return cache.list; };
const one = (id: string) => list().find((p) => p.id === id);
const row = (p: Known, all: Record<string, Mark>): PlatformRow => ({ id: p.id, name: p.name, vendor: p.vendor, category: p.category, does: p.does, logo: mark(p.id.replace(/--\d+$/, ""), p.colour ?? "#6b6b6b", all), calls: counts(p.id) ?? count(callsOf(p)), auth: p.auth?.map((a) => a.kind) ?? ["oauth-code"], ...(p.id === "sap-s4hana" ? { need: "pull" as const } : {}) });

// Agents, kept in memory.
const settled = new Map<string, Settled>(); const kept_ = (name: string) => { let s = settled.get(name); if (!s) settled.set(name, s = new Map(name === "invoice-chaser" ? [["rules.send", { by: "person", value: true }], ["fronts", { by: "person", value: ["teams", "email"] }], ["host", { by: "guide", value: "azure-container-apps", why: "Next to Teams, and asleep when idle." }]] : [])); return s; };
interface Held { blueprint: Blueprint; revision: number; changed: number; written?: string; tests?: { passed: number; of: number } }
const agents = new Map<string, Held>(); const T0 = Date.now();
[chaser, ...others].forEach((b, i) => agents.set(b.name, { blueprint: structuredClone(b), revision: 1, changed: T0 - [4 * 60e3, 26 * 3600e3, 3 * 86400e3, 12 * 86400e3][i]!, ...(i ? { written: `out/${b.name}`, tests: { passed: 4, of: 4 } } : {}) }));
const full = (h: Held): AgentFull => { const { list: problems, ...state } = look(h.blueprint, h.written, h.tests); return { blueprint: h.blueprint, revision: String(h.revision), problems, state, files: Object.entries(files(h.blueprint)).map(([path, text]) => ({ path, bytes: Buffer.byteLength(text) })) }; };
const asRow = (h: Held): AgentRow => { const { list: _, ...state } = look(h.blueprint, h.written, h.tests); const b = h.blueprint; return { name: b.name, title: b.title, job: b.job, platforms: b.platforms.map((p) => p.id), fronts: b.fronts.map((f) => f.id), host: b.host.id, changed: new Date(h.changed).toISOString(), state }; };
const company = app({ bases: () => bases.rows() as never, tell: (e) => tell(e), save: (name, b) => { const h = agents.get(name)!; Object.assign(h, { blueprint: b, revision: h.revision + 1, changed: Date.now() }); delete h.tests; tell({ type: "changed", agent: name, revision: String(h.revision), by: "page", paths: [""] }); return full(h); }, problems: (b) => look(b).problems, agents, chaser, workers: () => parts.workers, calls: (id) => { const p = one(id); return p ? callsOf(p) : []; }, shelf: () => ({ platforms: list().length, calls: list().reduce((n, p) => n + Object.values(row(p, {}).calls).reduce((a, b) => a + b, 0), 0) }) });
const path_ = paths({ agents, call: (id) => callOf(one, id), name: (id) => one(id)?.name ?? id });
const named = (x: any): string | undefined => x && typeof x === "object" ? x.alias ?? x.name ?? x.id ?? x.agent ?? x.base : undefined;
const merge = (into: any, patch: any): any => { if (Array.isArray(into) && patch && typeof patch === "object" && !Array.isArray(patch)) { const out = [...into]; for (const [k, v] of Object.entries(patch)) { const i = out.findIndex((x) => named(x) === k); if (v === null) { if (i >= 0) out.splice(i, 1); } else if (i >= 0) out[i] = merge(out[i], v); else out.push(merge({}, v)); } return out; } if (patch === null || typeof patch !== "object" || Array.isArray(patch)) return patch; const out = into && typeof into === "object" && !Array.isArray(into) ? { ...into } : {}; for (const [k, v] of Object.entries(patch)) if (v === null) delete out[k]; else out[k] = merge(out[k], v); return out; };

// Events.
type Body<T> = T extends unknown ? Omit<T, "n" | "at"> : never;
let n = 0; const kept: Event[] = []; const open = new Set<ServerResponse>();
const wire = (e: Event) => `id: ${e.n}\ndata: ${JSON.stringify(e)}\n\n`;
function tell(e: Body<Event>, at = Date.now()) { const event = { n: ++n, at, ...e } as Event; kept.push(event); if (kept.length > 2000) kept.shift(); for (const r of open) r.write(wire(event)); }
function change(name: string, patch: unknown, by: "page" | "terminal" | "file") { const h = agents.get(name)!; h.blueprint = merge(h.blueprint, patch); h.revision++; h.changed = Date.now(); delete h.tests; tell({ type: "changed", agent: name, revision: String(h.revision), by, paths: Object.keys(patch as object) }); return h; }
const easy = basic({ agents, change, full, tell: (e) => tell(e) });

// The coding agent at work.
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let runs = 0; const running = new Map<string, { run: string; stop: boolean }>();
async function work(agent: string, say: string | undefined, script: typeof history, pace = 1) {
  const old = running.get(agent); if (old) { tell({ type: "line", agent, run: old.run, kind: "say", text: say ?? "" }); return old.run; }
  const run = `run-${++runs}`, me = { run, stop: false }; running.set(agent, me); tell({ type: "work", agent, run, state: "started", ...(say ? { says: say } : {}) });
  void (async () => {
    for (const [kind, text] of script) {
      await wait((kind === "output" ? 160 : kind === "say" ? 1900 : 1200) * pace * (.7 + Math.random() * .6)); if (me.stop) return;
      tell({ type: "line", agent, run, kind, text });
      if (kind === "file") { const h = agents.get(agent); if (h && agent === "invoice-chaser" && !h.blueprint.tools.some((t) => t.name === "close_payment_link") && script === ahead) change(agent, { tools: [...h.blueprint.tools, { name: "close_payment_link", use: "Stop a payment link once its invoice is paid.", input: { id: { type: "text", about: "The link's id", required: true } }, steps: [{ id: "closed", call: "stripe.payments.payment-links.deactivate", with: { id: "input.id" } }] }] }, "terminal"); }
    }
    await wait(1500); if (me.stop) return; running.delete(agent); tell({ type: "work", agent, run, state: "done", says: "Finished. 7 actions on 4 platforms, 4 of them ask first." });
  })();
  return run;
}

// The conversation.
const waiting = new Map<string, (yes: boolean) => void>(); let ids = 0;
const late = [["INV-2041", "Pellwick Studios", "1 Dec 2026", "£4,180.00", "23"], ["INV-2046", "Harrowmere Hotels", "8 Dec 2026", "£12,650.00", "16"], ["INV-2049", "Dunfell & Sons", "11 Dec 2026", "£960.00", "13"], ["INV-2052", "Quillstone Cafes", "15 Dec 2026", "£2,315.50", "9"]];
const effectOf = (id: string) => callsOf(one(id.split(".")[0]!) ?? list()[0]!).find((o) => o.id === id)?.effect ?? "read";
async function talk(agent: string, conversation: string, text: string) {
  const b = agents.get(agent)?.blueprint ?? chaser; const has = (id: string) => b.platforms.some((p) => p.id === id);
  const call = async (id: string, send: unknown, got: unknown, ms: number) => {
    const platform = id.split(".")[0]!; if (!has(platform)) return true; const cid = `call-${++ids}`, effect = effectOf(id), base = { type: "call" as const, agent, conversation, id: cid, call: id, platform, effect, send };
    tell({ ...base, state: "running" }); await wait(ms); tell({ ...base, state: "done", got, ms }); return true;
  };
  const asked = async (id: string, part: Extract<Part, { kind: "approval" }>, send: unknown, got: unknown, ms: number) => {
    const platform = id.split(".")[0]!, cid = part.id, base = { type: "call" as const, agent, conversation, id: cid, call: id, platform, effect: effectOf(id), send };
    tell({ ...base, state: "asking" }); tell({ type: "part", agent, conversation, id: `part-${++ids}`, part });
    const yes = await new Promise<boolean>((r) => waiting.set(cid, r)); waiting.delete(cid);
    if (!yes) { tell({ ...base, state: "refused", says: "You said no" }); return false; }
    tell({ ...base, state: "running" }); await wait(ms); tell({ ...base, state: "done", got, ms }); return true;
  };
  const say = async (words: string) => { const id = `say-${++ids}`; let so = ""; for (const w of words.split(/(?<= )/)) { so += w; tell({ type: "say", agent, conversation, id, text: so, done: false }); await wait(28); } tell({ type: "say", agent, conversation, id, text: so, done: true }); };
  await wait(350); const t = text.toLowerCase();
  if (agent !== "invoice-chaser") { const first = b.tools.flatMap((x) => x.steps).find((s) => "call" in s); if (first && "call" in first) await call(first.call, {}, { items: [{ id: "a1" }, { id: "a2" }] }, 240); await say("Two things came back. Tell me which one to work on."); return; }
  if (/void|delete/.test(t)) return say("I'm not allowed to void or delete invoices. I can move the due date, or you can void it in Xero yourself.");
  if (/remind|write|chase|send/.test(t)) {
    await call("xero.accounting.invoices.list", { where: "contact == \"Pellwick Studios\" and status == \"AUTHORISED\"" }, { invoices: [{ number: "INV-2041", contact: "Pellwick Studios", due: "2026-12-01", amount: 4180, currency: "GBP" }] }, 214);
    await call("hubspot.crm.notes.list", { where: "on == \"Pellwick Studios\"" }, { notes: [{ at: "2026-11-20", body: "Marta said payment run is on the 5th." }] }, 162);
    await call("stripe.payments.payment-links.create", { amount: 4180, currency: "GBP", about: "INV-2041", reference: "INV-2041" }, { id: "plink_7Qd2", url: "https://pay.tarnbrook.example/7Qd2" }, 305);
    await say("Pellwick Studios owes £4,180.00 on INV-2041, 23 days late. Nothing on their record says they have longer. Here is the reminder.");
    const yes = await asked("microsoft-graph.mail.messages.send", { kind: "approval", id: `ask-${++ids}`, about: "Send this reminder", platform: "microsoft-graph", effect: "send", facts: [{ name: "To", value: "marta.quennell@pellwick.example" }, { name: "Subject", value: "Invoice INV-2041, due 1 December" }, { name: "Message", value: "Hello Marta, INV-2041 for £4,180.00 was due on 1 December and we have not seen it come through. You can pay it here: pay.tarnbrook.example/7Qd2. If something is holding it up, reply and I will sort it out. Isla" }] }, { to: ["marta.quennell@pellwick.example"], subject: "Invoice INV-2041, due 1 December", body: "Hello Marta, INV-2041 for £4,180.00 was due on 1 December…" }, { id: "AAMk-51c", sent: "2026-12-24T08:32:10Z" }, 388);
    if (!yes) return say("Not sent. Tell me what to change and I will write it again.");
    await call("hubspot.crm.notes.create", { on: "Pellwick Studios", body: "Reminder for INV-2041 sent to Marta Quennell." }, { id: "note-8831" }, 190);
    tell({ type: "part", agent, conversation, id: `part-${++ids}`, part: { kind: "done", about: "Reminder sent to Marta Quennell and noted on Pellwick Studios" } }); return;
  }
  await call("xero.accounting.invoices.list", { where: "status == \"AUTHORISED\" and due < today", order: "due" }, { invoices: late.map(([number, contact, due, amount]) => ({ number, contact, due, amount })), pages: 1 }, 214);
  await call("hubspot.crm.notes.list", { where: "on in contacts" }, { notes: [{ on: "Harrowmere Hotels", at: "2026-12-11", body: "Agreed they can pay on 9 January." }] }, 176);
  await say("Four customers are late, £20,105.50 in all. Harrowmere Hotels has until 9 January, so I have left them out.");
  tell({ type: "part", agent, conversation, id: `part-${++ids}`, part: { kind: "table", title: "Late invoices", columns: [{ name: "Invoice" }, { name: "Customer" }, { name: "Due" }, { name: "Owed", align: "right" }, { name: "Days", align: "right" }], rows: late.filter((r) => r[1] !== "Harrowmere Hotels") } });
  tell({ type: "part", agent, conversation, id: `part-${++ids}`, part: { kind: "choice", id: `choice-${ids}`, about: "Who should I remind?", many: true, choices: [{ value: "Pellwick Studios", label: "Pellwick Studios", note: "23 days late" }, { value: "Dunfell & Sons", label: "Dunfell & Sons", note: "13 days late" }, { value: "Quillstone Cafes", label: "Quillstone Cafes", note: "9 days late" }] } });
}
async function test(agent: string) { const h = agents.get(agent)!; let passed = 0; for (const t of h.blueprint.tests) tell({ type: "test", agent, name: t.name, state: "running" }); for (const t of h.blueprint.tests) { await wait(500 + Math.random() * 900); const ok = !/Leaves alone/.test(t.name) || h.revision > 1; if (ok) passed++; tell({ type: "test", agent, name: t.name, state: ok ? "passed" : "failed", ...(ok ? {} : { says: "It wrote to Harrowmere Hotels, who have until 9 January." }) }); } h.tests = { passed, of: h.blueprint.tests.length }; tell({ type: "changed", agent, revision: String(h.revision), by: "file", paths: [] }); }

let gone = 0, slow = 0;
const TYPES: Record<string, string> = { ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json" };
async function answer(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://x"), path = decodeURIComponent(url.pathname), q = url.searchParams, method = req.method ?? "GET";
  const send = (body: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body)); };
  if (path === "/api/dev/drop") { gone = Date.now() + Number(q.get("for") ?? 8) * 1000; for (const r of open) r.destroy(); open.clear(); return send({ gone: true }); }
  if (Date.now() < gone) return void req.socket.destroy();
  if (path === "/api/dev/slow") { slow = Number(q.get("by") ?? 0); return send({ slow }); }
  if (path.startsWith("/logos/")) { const file = normalize(join(LOGOS, path.slice(7))); if (!file.startsWith(LOGOS) || !existsSync(file)) return send({ error: "No such mark" }, 404); res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "max-age=600" }); return void res.end(readFileSync(file)); }
  if (path === "/api/events") {
    const after = Number(req.headers["last-event-id"] ?? q.get("after") ?? 0); res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" }); res.write(": here\n\n");
    for (const e of kept) if (e.n > after) res.write(wire(e)); open.add(res); return void req.on("close", () => open.delete(res));
  }
  if (slow) await wait(slow);
  if (chat(req, res)) return;
  if (await reading({ req, path, q, method, send, tell, shelf: list })) return;
  if (await bases.answer(path, method, async () => { let raw = ""; for await (const part of req) raw += part; return raw ? JSON.parse(raw) : {}; }, async () => { const all: Buffer[] = []; for await (const part of req) all.push(part as Buffer); return Buffer.concat(all); }, send)) return;
  // A file comes as its own bytes, and is kept only for as long as this runs.
  const up = method === "PUT" && path.match(/^\/api\/agents\/([^/]+)\/files\/(.+)$/); if (up) { const all: Buffer[] = []; for await (const part of req) all.push(part as Buffer); const file = Buffer.concat(all); return send({ path: `files/${decodeURIComponent(up[2]!)}`, bytes: file.length }); }
  let raw = ""; if (method !== "GET") for await (const part of req) raw += part; const body = raw ? JSON.parse(raw) as any : {};
  const proof = method === "GET" && path.match(/^\/api\/agents\/([^/]+)\/proof$/); if (proof) { const h = agents.get(proof[1]!); if (!h) return send({ error: `No agent named ${proof[1]}` }, 404); let all: unknown = []; await company({ path: "/api/connections", q: new URLSearchParams({ agent: proof[1]! }), method, body: {}, send: (x: unknown) => { all = x; } }); return send(proofOf(h.blueprint, all as never, (id) => callOf(one, id), h.tests, h.changed)); }
  if (await easy({ path, q, method, body, send })) return;
  if (books_({ path, method, body, send, from: String(req.headers["if-match"] ?? "") || undefined })) return;
  if (await company({ path, q, method, body, send })) return;
  if (await guards_(req, res, path, async () => body)) return;
  if (await outs_(req, res, path, async () => body)) return;
  if (path_({ path, q, method, body, send })) return;
  if (path === "/api/platforms") { const all = marks(); return send(list().map((p) => row(p, all))); }
  if (path === "/api/parts") { const all = marks(); const withMark = <T extends { logo: { mark: string; colour: string } }>(x: T) => ({ ...x, logo: mark(x.logo.mark, x.logo.colour, all) }); return send({ fronts: parts.fronts.map(withMark), hosts: parts.hosts.map(withMark), models: parts.models.map(withMark), workers: parts.workers } satisfies Parts); }
  if (path === "/api/find") return send(found(one, agents.get(q.get("agent") ?? "")?.blueprint, q.get("q") ?? "", (q.get("platforms") ?? "").split(",").filter(Boolean), (q.get("effects") ?? "").split(",").filter(Boolean), Number(q.get("limit") ?? 20)));
  if (path.startsWith("/api/calls/")) { const id = path.slice(11), op: Operation | undefined = callOf(one, id); return op ? send({ ...op, ...(docsOf(op) ? { docs: docsOf(op) } : {}) }) : send({ error: `No call named ${id}` }, 404); }
  if (path === "/api/own" && method === "POST") { tell({ type: "catalogue", platforms: [String(body.name ?? "own")], state: "pulling", done: 0, of: 1 }); await wait(1400); tell({ type: "catalogue", platforms: [String(body.name ?? "own")], state: "ready", done: 1, of: 1 }); return send({ platform: String(body.name ?? "own"), calls: 24 }); }
  if (path === "/api/agents") {
    if (method === "GET") return send([...agents.values()].sort((x, y) => y.changed - x.changed).map(asRow));
    const job = String(body.job ?? "").trim(); if (!job) return send({ error: "Say what the agent is for." }, 400);
    const title = job.replace(/[^\w\s]/g, "").split(/\s+/).slice(0, 3).join(" "); let name = title.toLowerCase().replaceAll(" ", "-") || "agent"; while (agents.has(name)) name += "-2";
    agents.set(name, { blueprint: { ...structuredClone(chaser), name, title: title[0]!.toUpperCase() + title.slice(1), job, instructions: "", platforms: [], tools: [], fronts: [], host: { id: "local" }, tests: [], starts: [{ on: "message" }], rules: { ask: {} } }, revision: 1, changed: Date.now() }); tell({ type: "changed", agent: name, revision: "1", by: "page", paths: ["job"] }); return send(full(agents.get(name)!), 201);
  }
  const m = path.match(/^\/api\/agents\/([^/]+)(?:\/(suggest|work|stop|say|test|write|files|plan|guide|access|try|tool)(?:\/(.+))?)?$/); if (!m) return send({ error: "No such address" }, 404);
  const [, name = "", verb, rest] = m, held = agents.get(name); if (!held) return send({ error: `No agent named ${name}` }, 404);
  if (!verb) { if (method === "GET") return send(full(held)); if (method === "PATCH") return send(full(change(name, body, "page"))); if (method === "DELETE") { agents.delete(name); tell({ type: "changed", agent: name, revision: "0", by: "page", paths: [] }); return send({ removed: name }); } }
  if (verb === "files") { const text = files(held.blueprint)[rest ?? ""]; return text === undefined ? send({ error: "No such file" }, 404) : send({ path: rest, text }); }
  if (verb === "plan") { if (method === "GET") { await wait(500); return send(plan(held.blueprint)); } change(name, patchOf(plan(held.blueprint), body.without ?? []), "page"); return send({ agent: full(held), where: where(held.blueprint, kept_(name)), did: [] }); }
  if (verb === "guide") { if (method === "GET") return send(where(held.blueprint, kept_(name), q.get("step") ?? undefined)); const done = settle(held.blueprint, kept_(name), body); if (typeof done === "string") return send({ error: done }, 404); if (Object.keys(done.patch).length) change(name, done.patch, "page"); return send({ agent: full(held), where: where(held.blueprint, kept_(name)), did: done.did }); }
  if (verb === "access") { try { return send(access(one, held.blueprint, rest ?? "", { ...(q.has("record") ? { record: q.get("record")! } : {}), ...(q.has("q") ? { q: q.get("q")! } : {}) })); } catch (e) { return send({ error: (e as Error).message }, 404); } }
  if (verb === "tool") { const tool = made(one, held.blueprint, String(body.call ?? "")); return tool ? send(tool) : send({ error: `No call named ${body.call}` }, 404); }
  if (verb === "try") { try { const got = await tried(one, String(body.call ?? ""), body.with ?? {}); return got ? send(got) : send({ error: `No call named ${body.call}` }, 404); } catch (e) { return send({ error: (e as Error).message }, 400); } }
  if (verb === "suggest") { await wait(260); return send(suggest(held.blueprint, body.step as StepId)); }
  if (verb === "work") return send({ run: await work(name, body.say, running.has(name) ? [] : ahead) });
  if (verb === "stop") { const r = running.get(name); if (r) { r.stop = true; running.delete(name); tell({ type: "work", agent: name, run: r.run, state: "stopped" }); } return send({}); }
  if (verb === "say") { const conversation = String(body.conversation ?? `talk-${++ids}`); if (body.approve) { waiting.get(body.approve)?.(!!body.yes); return send({ conversation }); } void talk(name, conversation, String(body.text ?? "")); return send({ conversation }); }
  if (verb === "test") { void test(name); return send({}); }
  if (verb === "write") {
    void (async () => { const f = Object.entries(files(held.blueprint)); const run = `run-${++runs}`; tell({ type: "work", agent: name, run, state: "started", says: "Write the project" }); for (const [path] of f) { await wait(60); tell({ type: "line", agent: name, run, kind: "file", text: `out/${name}/${path}` }); } held.written = `out/${name}`; tell({ type: "wrote", agent: name, path: held.written, files: f.map(([path, text]) => ({ path, bytes: Buffer.byteLength(text) })), next: next(held.blueprint), secrets: secrets(held.blueprint) }); tell({ type: "work", agent: name, run, state: "done", says: `Wrote ${f.length} files to ${held.written}` }); tell({ type: "changed", agent: name, revision: String(held.revision), by: "file", paths: [] }); })();
    return send({});
  }
  return send({ error: "No such address" }, 404);
}

tell({ type: "work", agent: "invoice-chaser", run: "run-0", state: "started", says: "Chase customers who are late paying" }, T0 - 9 * 60e3);
history.forEach(([kind, text], i) => tell({ type: "line", agent: "invoice-chaser", run: "run-0", kind, text }, T0 - 9 * 60e3 + i * 9000));
tell({ type: "work", agent: "invoice-chaser", run: "run-0", state: "done", says: "5 of 5 tests pass." }, T0 - 4 * 60e3);
void work("invoice-chaser", "Close payment links once an invoice is paid", ahead, 4);
const chat = talking({ agents, shelf: () => shelf(one), changed: (agent, revision) => tell({ type: "changed", agent, revision, by: "terminal", paths: ["chat"] }) });
const books_ = books({ agents: () => [...agents.values()].map((h) => h.blueprint), shelf: () => shelf(one, { tools: [...agents.values()].flatMap((h) => h.blueprint.tools) } as Blueprint) });
const bases = knowledge({ tell: tell as never, people: PEOPLE });
const guards_ = guards({ agents, change: (name) => change(name, {}, "page"), tell: (e) => tell(e) });
const outs_ = outputs({ agents, call: (id) => { const o = callOf(one, id); return o && "call" in o ? o as Operation : undefined; }, logo: (id) => mark(id, "#8a8a8a"), tell: (e) => tell(e) });
createServer((req, res) => { answer(req, res).catch((e: unknown) => { if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" }); res.end(JSON.stringify({ error: String(e) })); }); }).listen(Number(args.port), "127.0.0.1", () => console.log(`stand-in on http://127.0.0.1:${args.port}, ${list().length} platforms, ${list().filter((p) => marks()[p.id]).length} with marks`));
