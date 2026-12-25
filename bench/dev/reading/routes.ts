// The new agent and reading screens' share of the stand-in. One line in dev/server.ts mounts it.
//   /new/refund-desk          read and waiting for a person
//   /new/refund-desk-live     begins to be read when it is opened, and again if opened a minute after it was done
import { readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { Catalogue, named as meant } from "../../../src/catalogue/index.ts";
import type { Decide, Found, LearnEvent, Line, OnCase, Reading, Source } from "../../../src/learn/types.ts";
import { overlap } from "../../../src/blueprint/versions.ts";
import type { Heard, Brought, Decided, Logo, ReadingRow } from "../../src/reading/shapes.ts";
import { calls } from "./calls.ts";
import { found, open } from "./found.ts";
import { inWords, type Names } from "../../../src/guide/heard.ts";
import { job, library, like } from "./library.ts";
import { policy, sheet } from "./policy.ts";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const papers: { source: Source; lines: Line[] }[] = [
  { source: { id: "policy", file: "refunds-and-claims.docx", title: "Refunds and claims", kind: "policy", on: "2026-03-02", state: "waiting", parts: { of: "pages", n: 3 } }, lines: policy },
  { source: { id: "sheet", file: "refund-desk-short-version.pdf", title: "Refund desk: the short version", kind: "procedure", on: "2026-01-19", state: "waiting", parts: { of: "pages", n: 1 } }, lines: sheet },
];
const firm = [...papers, ...calls], texts = new Map(firm.map((x) => [x.source.id, x.lines]));
/** `log`: who changed what at which version. `met`: in the reading made for trying it, what somebody else has already decided a moment before. */
interface Held extends Reading { rev: number; log: { rev: number; what: Decide }[]; met?: Set<string>; own: Map<string, Line[]>; doneAt?: number; busy?: boolean }
const start = (name: string, title: string, asked?: string): Held => ({ patchbay: 1, name, title, begun: new Date().toISOString(), ...(asked ? { asked } : {}), state: "waiting", sources: [], cases: [], found: [], open: [], reader: { by: "api", name: "Stand-in" }, used: [], rev: 1, log: [], own: new Map() });
const read = (s: Source): Source => ({ ...s, state: "read" });
const all = new Map<string, Held>();
all.set("refund-desk", { ...start("refund-desk", "Refund desk"), begun: "2026-12-24T09:12:00.000Z", state: "done", sources: firm.map((x) => read(x.source)), cases: calls.map((c) => c.made), found: structuredClone(found), open: structuredClone(open) });
/** What the real server gives for a sound file, and what it asks before a model reads for more than a dollar. */
const RECORDING: Source = { id: "other-1", file: "calls/2026-03-28 1140.mp3", title: "28 March, 11:40", kind: "other", state: "failed", says: "It is a recording, and a transcript is needed. The tool it was recorded with may have one already. Save it as .vtt, .srt, .docx or .txt and bring that." };
const PRICE = { id: "price", says: "Let a model read all of it, for about 1.80 dollars?", why: "So far only plain patterns were looked for. A model finds far more. It would be asked 52 times.", choices: ["Yes, go on", "No, this is enough"] };
// Every first decision here meets somebody else's: one time on the same finding, the next on another.
all.set("refund-desk-two", { ...all.get("refund-desk")!, name: "refund-desk-two", found: structuredClone(found), sources: [...firm.map((x) => read(x.source)), RECORDING], open: [PRICE, ...structuredClone(open)], log: [], met: new Set() });
all.set("refund-desk-live", start("refund-desk-live", "Refund desk"));

type Tell = (e: LearnEvent) => void;
/** What can be said of a finding when only some of the calls have been read. */
function sofar(f: Found, got: Set<string>, last: boolean): Found | undefined {
  if (last) return structuredClone(f); if (f.kind === "test") return undefined; const at = (list: Found["done"]) => list.filter((p) => got.has(p.source)), done = at(f.done), otherwise = at(f.otherwise), now = calls.filter((c) => !c.source.held).map((c) => c.source.id), n = (list: Found["done"]) => list.filter((p) => now.includes(p.source)).length;
  if (!done.length && !(f.written.length && got.has(f.written[0]!.source))) return undefined; const { tested: _, count: __, ask, ...rest } = f; const both = n(done) + n(otherwise);
  return { ...structuredClone(rest), done, otherwise, ...(f.count && done.length ? { count: { kept: n(done), of: both } } : {}), stands: !done.length ? "written only" : f.stands === "not followed" && done.length < 2 ? "agreed" : f.stands, ...(ask && done.length > 1 ? { ask } : {}) };
}
async function run(r: Held, tell: Tell) {
  if (r.busy) return; r.busy = true; r.state = "running"; const name = r.name, got = new Set<string>(), said = new Map<string, string>(), of = firm.length;
  for (const x of firm) { const s = structuredClone(x.source); r.sources.push(s); tell({ type: "source", reading: name, source: s }); }
  const put = (id: string, s: Partial<Source>) => { const i = r.sources.findIndex((x) => x.id === id); r.sources[i] = { ...r.sources[i]!, ...s }; tell({ type: "source", reading: name, source: r.sources[i]! }); };
  const find = async (last: boolean) => { for (const f of found) { const now = sofar(f, got, last); if (!now) continue; const was = r.found.findIndex((x) => x.id === f.id), key = JSON.stringify([now.count, now.tested, now.stands, now.done.length]); if (said.get(f.id) === key) continue; const fresh = !said.has(f.id); said.set(f.id, key); const mine = was < 0 ? undefined : r.found[was]; const next = mine?.decided ? { ...now, says: mine.says, gives: mine.gives, decided: mine.decided } : now; if (was < 0) r.found.push(next); else r.found[was] = next; tell({ type: "found", reading: name, found: next }); if (fresh) await wait(380); } };
  tell({ type: "learn", reading: name, part: "reading", state: "running", done: 0, of });
  for (const [i, x] of firm.entries()) { const s = x.source; put(s.id, { state: "reading" }); await wait(i < 2 ? 1500 : 240); put(s.id, { state: "read" }); got.add(s.id); const c = calls.find((c) => c.source.id === s.id); if (c) { r.cases.push(c.made); tell({ type: "case", reading: name, case: c.made }); } r.rev++; tell({ type: "learn", reading: name, part: "reading", state: "running", done: i + 1, of }); if (i < 4 || i % 5 === 0) await find(false); }
  tell({ type: "learn", reading: name, part: "reading", state: "done", done: of, of }); tell({ type: "learn", reading: name, part: "testing", state: "running", says: "Trying each rule on 8 calls that were kept back" }); await wait(2200); await find(true); tell({ type: "learn", reading: name, part: "testing", state: "done" });
  r.open = structuredClone(open); r.state = "done"; r.busy = false; r.doneAt = Date.now(); tell({ type: "learn", reading: name, part: "tests", state: "done" });
}
function decide(r: Held, d: Decide) {
  for (const [id, how] of Object.entries(d.found ?? {})) {
    const i = r.found.findIndex((f) => f.id === id), f = r.found[i]; if (!f) continue; const plain = found.find((x) => x.id === id)!; if (!how) { const { decided: _, ...rest } = f; r.found[i] = { ...rest, says: plain.says, gives: structuredClone(plain.gives) }; continue; }
    const pick = how.choice === undefined ? undefined : f.ask?.choices[how.choice]; const next: Found = { ...f, decided: { by: "person", is: how.is, ...(how.why ? { why: how.why } : {}) } }; if (pick) { next.gives = structuredClone(pick.gives); next.says = pick.gives.rule?.says ?? f.says; } if (how.says) next.says = how.says; if (how.when && next.gives.rule) next.gives = { ...next.gives, rule: { ...next.gives.rule, when: how.when } }; r.found[i] = next;
  }
  for (const [id, how] of Object.entries(d.sources ?? {})) r.sources = r.sources.map((s) => s.id === id ? { ...s, ...how } as Source : s);
  for (const [id, says] of Object.entries(d.open ?? {})) r.open = r.open.map((o) => { if (o.id !== id) return o; const { answer: _, ...rest } = o; return says === null ? rest : { ...rest, answer: says }; });
  if (d.title) r.title = d.title;
}
function tryOn(r: Held, id: string, name: string): OnCase | undefined {
  const f = r.found.find((x) => x.id === id), c = calls.find((x) => x.made.id === name || x.source.id === name); if (!f || !c) return; const yes = f.done.some((p) => p.source === c.source.id), no = f.otherwise.some((p) => p.source === c.source.id);
  const short = f.id === "asked" && f.gives.rule?.when?.includes("> 14"), same = short ? no : yes; if (!yes && !no) return { is: "not", saw: c.made.facts, would: "Nothing: this call is about something else", did: c.made.end, same: null };
  return { is: "applies", saw: c.made.facts, would: short ? "turned down" : f.id === "asked" ? "postage refunded" : f.says, did: c.made.end, same };
}

// Products by the names people use, with their own marks where they have one apart from their platform's.
const MARKS = JSON.parse(readFileSync(new URL("../../../catalogue/logos/logos.json", import.meta.url), "utf8")) as Record<string, Logo>, products = new Catalogue().products();
const names: Names = { products, meant: (say) => meant(say) }, marked = (name: string): Logo | undefined => { const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), m = MARKS[id] ?? MARKS[id.replace(/^(microsoft|google|amazon)-/, "")]; return m && { colour: m.colour, ...(m.file ? { file: m.file } : {}), ...(m.dark ? { dark: m.dark } : {}), ...(m.tile ? { tile: m.tile } : {}) }; };
const heard = (say: string): Heard[] => inWords(say, names).map((h) => { const logo = h.kind === "platform" ? marked(h.says) : undefined; return { ...h, ...(logo ? { logo } : {}) } as Heard; });

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
function automation(name: string, text: string, shelf: { id: string; name: string }[]): Brought | string {
  let d: any; try { d = JSON.parse(text); } catch { return `${name} is not an automation that can be read. n8n and Make give theirs as a .json file.`; }
  const known = (t: string) => shelf.find((p) => plain(p.name) === plain(t) || plain(p.id) === plain(t))?.id, flat = (m: any[]): any[] => m.flatMap((x) => [x, ...(x.routes ?? []).flatMap((r: any) => flat(r.flow ?? []))]);
  if (Array.isArray(d.nodes)) { const kinds = d.nodes.map((n: any) => String(n.type ?? "").split(".").pop()!.replace(/Trigger$|Tool$/, "")); return { from: "n8n", name: d.name ?? name.replace(/\.json$/, ""), steps: d.nodes.length, platforms: [...new Set<string>(kinds.map(known).filter(Boolean))], patch: {}, left: [] }; }
  if (Array.isArray(d.flow)) { const mods = flat(d.flow); return { from: "Make", name: d.name ?? name.replace(/\.json$/, ""), steps: mods.length, platforms: [...new Set<string>(mods.map((m) => known(String(m.module ?? "").split(":")[0]!)).filter((x): x is string => !!x))], patch: {}, left: [] }; }
  return `${name} is a .json file, and not one that n8n or Make writes.`;
}

export interface Ask { req: IncomingMessage; path: string; q: URLSearchParams; method: string; send(body: unknown, status?: number): void; tell: (e: never) => void; shelf(): { id: string; name: string }[] }
/** True when the address was one of these. */
export async function reading({ req, path, q, method, send, tell: raw, shelf }: Ask): Promise<boolean> {
  const mine = /^\/api\/(heard|readings|library\/jobs|new\/automation)(?:\/|$)/.test(path); if (!mine) return false; const tell = raw as unknown as Tell, yes = (body: unknown, status = 200) => { send(body, status); return true; };
  const bits: Buffer[] = []; if (method !== "GET") for await (const b of req) bits.push(b as Buffer); const whole = Buffer.concat(bits), json = () => whole.length ? JSON.parse(whole.toString()) : {};
  if (path === "/api/heard") return yes(heard(String(json().say ?? "").slice(0, 8000)));
  if (path === "/api/library/jobs") { const all = library(q.get("q") ?? "", q.get("area") ?? "", Number(q.get("limit") ?? 24)), say = q.get("like"); if (!say) return yes(all); const jobs = like(say, heard(say).flatMap((h) => h.platform ?? [])); return yes({ ...all, jobs, of: jobs.length }); }
  if (path.startsWith("/api/library/jobs/")) { const j = job(path.slice(18)); return j ? yes(j) : yes({ error: "No such job in the library" }, 404); }
  if (path === "/api/new/automation") { const b = json(), got = automation(String(b.name), String(b.text), shelf()); return typeof got === "string" ? yes({ error: got }, 400) : yes(got); }
  if (path === "/api/readings") {
    if (method === "GET") return yes([...all.values()].filter((r) => !/-(live|two)$/.test(r.name)).map((r): ReadingRow => ({ name: r.name, title: r.title, begun: r.begun, state: r.state, sources: r.sources.length, found: r.found.length, undecided: r.found.filter((f) => !f.decided).length, ...(r.agent ? { agent: r.agent } : {}) })));
    const b = json(), title = String(b.title || "New agent"); let name = plain(title) || "reading", n = 2; while (all.has(name)) name = `${plain(title)}-${n++}`; const r = start(name, title, b.asked); all.set(name, r); return yes(show(r), 201);
  }
  const [, , , name = "", verb, ...rest] = path.split("/"), r = all.get(name); if (!r) return yes({ error: `Nothing is being read under the name ${name}` }, 404);
  if (!verb && method === "GET") { if (name === "refund-desk-live" && !r.busy && (!r.doneAt || Date.now() - r.doneAt > 60e3)) { all.set(name, start(name, r.title)); void wait(700).then(() => run(all.get(name)!, tell)); return yes(show(all.get(name)!)); } return yes(show(r)); }
  if (!verb && method === "PATCH") {
    const what = json() as Decide, from = req.headers["if-match"]; if (!from) return yes({ error: "Say in If-Match which version this was made from." }, 428); if (r.met) other(r, what, tell);
    if (Number(from) !== r.rev) { const theirs = r.log.filter((x) => x.rev > Number(from)).reduce<Decide>((a, x) => ({ ...a, ...x.what, found: { ...a.found, ...x.what.found }, sources: { ...a.sources, ...x.what.sources }, open: { ...a.open, ...x.what.open } }), {}), both = overlap(what, theirs).filter((p) => p.includes(".") || p === "title"); return yes({ error: "This was changed since.", clash: { sent: from, now: String(r.rev), yours: { says: [], patch: what }, theirs: { says: [], patch: theirs, by: "page" }, both } }, 409); }
    change(r, what, tell); return yes({ found: r.found, sources: r.sources, open: r.open, revision: String(r.rev) }); }
  if (verb === "sources") { const lines = r.own.get(rest[0]!) ?? texts.get(rest[0]!); await wait(60); return lines ? yes({ source: rest[0], lines }) : yes({ error: "No such file in this reading" }, 404); }
  if (verb === "files" && method === "PUT") { const file = rest.join("/"), id = `own-${r.own.size + 1}`, text = whole.subarray(0, 200_000).toString(), ok = !text.includes("\u0000"); const lines: Line[] = ok ? text.split(/\n+/).filter((l) => l.trim()).slice(0, 4000).map((words, i) => ({ at: `line ${i + 1}`, kind: "text", words })) : [{ at: "", kind: "text", words: "The stand-in reads plain text only." }]; r.own.set(id, lines); const s: Source = { id, file, title: file.split("/").pop()!.replace(/\.\w+$/, ""), kind: "other", state: "read", parts: { of: "rows", n: lines.length } }; r.sources.push(s); if (r.own.size === 1) void wait(900).then(() => run(r, tell)); return yes(s, 201); }
  if (verb === "try") { const b = json(), got = tryOn(r, b.found, b.case); await wait(120); return got ? yes(got) : yes({ error: "No such call in this reading" }, 404); }
  if (verb === "agent") {
    const base = `http://${req.headers.host}/api/agents`, post = async (at: string, method: string, body?: unknown) => (await fetch(at, { method, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>; const kept = r.found.filter((f) => f.decided && f.decided.is !== "left out"), job = kept.find((f) => f.kind === "job")?.says ?? r.asked ?? r.title;
    const made = await post(base, "POST", { job }), id = made.blueprint.name as string; await post(`${base}/${id}`, "PATCH", { title: r.title, instructions: kept.filter((f) => f.kind === "manner" || f.kind === "step").map((f) => f.says).join("\n") }); r.agent = id; return yes({ agent: await post(`${base}/${id}`, "GET"), plan: await post(`${base}/${id}/plan`, "GET") });
  }
  return yes({ error: "No such address" }, 404);
}
const show = ({ own: _, doneAt: __, busy: ___, log: ____, met: _____, rev, ...r }: Held) => ({ ...r, revision: String(rev) });
const change = (r: Held, what: Decide, tell: Tell) => { decide(r, what); r.log.push({ rev: ++r.rev, what }); (tell as unknown as (e: Decided) => void)({ type: "decided", reading: r.name, revision: String(r.rev) }); };
/** Somebody else, a moment before: the other way about, on the same finding or on the next. */
function other(r: Held, what: Decide, tell: Tell) { const id = Object.keys(what.found ?? {}).find((x) => !r.met!.has(x)); if (!id) return; const same = r.met!.size % 2 === 0; r.met!.add(id); const on = same ? id : r.found.find((f) => !f.decided && f.id !== id)?.id; if (on) change(r, { found: { [on]: what.found![id]?.is === "left out" ? { is: "kept" } : { is: "left out", why: "We stopped doing this in the spring" } } }, tell); }
