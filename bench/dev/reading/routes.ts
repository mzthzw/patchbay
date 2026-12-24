// The new agent and reading screens' share of the stand-in. One line in dev/server.ts mounts it.
//   /new/refund-desk          read and waiting for a person
//   /new/refund-desk-live     begins to be read when it is opened, and again if opened a minute after it was done
import { readdirSync, readFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Decide, Found, LearnEvent, Line, OnCase, Reading, Source } from "../../../src/learn/types.ts";
import type { Brought, Heard, JobRow, Jobs, ReadingRow } from "../../src/reading/shapes.ts";
import { calls } from "./calls.ts";
import { found, open } from "./found.ts";
import { policy, sheet } from "./policy.ts";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const papers: { source: Source; lines: Line[] }[] = [
  { source: { id: "policy", file: "refunds-and-claims.docx", title: "Refunds and claims", kind: "policy", on: "2026-03-02", state: "waiting", parts: { of: "pages", n: 3 } }, lines: policy },
  { source: { id: "sheet", file: "refund-desk-short-version.pdf", title: "Refund desk: the short version", kind: "procedure", on: "2026-01-19", state: "waiting", parts: { of: "pages", n: 1 } }, lines: sheet },
];
const firm = [...papers, ...calls], texts = new Map(firm.map((x) => [x.source.id, x.lines]));
interface Held extends Reading { own: Map<string, Line[]>; doneAt?: number; busy?: boolean }
const start = (name: string, title: string, asked?: string): Held => ({ patchbay: 1, name, title, begun: new Date().toISOString(), ...(asked ? { asked } : {}), state: "waiting", sources: [], cases: [], found: [], open: [], reader: { by: "api", name: "Stand-in" }, used: [], own: new Map() });
const read = (s: Source): Source => ({ ...s, state: "read" });
const all = new Map<string, Held>();
all.set("refund-desk", { ...start("refund-desk", "Refund desk"), begun: "2026-12-24T09:12:00.000Z", state: "done", sources: firm.map((x) => read(x.source)), cases: calls.map((c) => c.made), found: structuredClone(found), open: structuredClone(open) });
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
  for (const [i, x] of firm.entries()) { const s = x.source; put(s.id, { state: "reading" }); await wait(i < 2 ? 1500 : 240); put(s.id, { state: "read" }); got.add(s.id); const c = calls.find((c) => c.source.id === s.id); if (c) { r.cases.push(c.made); tell({ type: "case", reading: name, case: c.made }); } tell({ type: "learn", reading: name, part: "reading", state: "running", done: i + 1, of }); if (i < 4 || i % 5 === 0) await find(false); }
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

// What a sentence says, by its words alone.
const VERBS: [RegExp, NonNullable<Heard["effect"]>][] = [
  [/\b(find|look up|look for|check|read|list|watch|collect|compare|search|pull|get|see|sort|match|answer|work out)\b/gi, "read"], [/\b(send|email|text|remind|write to|reply to|tell|post|message|ring|call|let|chase|warn|ask|notify)\b/gi, "send"],
  [/\b(pay|refund|charge|reimburse)\b/gi, "money"], [/\b(create|open|add|book|raise|draft|make|note|log|record|file|set up|write)\b/gi, "create"], [/\b(update|change|move|close|mark|assign|approve|put|fix|rename)\b/gi, "change"], [/\b(delete|remove|cancel|void)\b/gi, "delete"],
];
const WHEN = /\b(every (?:other )?(?:\w+day|day|morning|evening|night|week|month|quarter|hour|year)(?: (?:at|by) \d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)?)?|each (?:morning|evening|day|week|month|\w+day)|on \w+days?|at \d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)?|daily|weekly|monthly|overnight|once a (?:day|week|month)|as soon as [^,.;]{3,40}|when(?:ever)? (?:an? |the |someone |somebody |a customer |new )[^,.;]{3,40})/gi;
const WHO = /\b((?:the |our |my )?(?:\w+ )?(?:team|manager|managers|customers|customer|suppliers|supplier|staff|colleagues|approver|director|accountant|landlord|tenants|guests|parents|patients|candidates|drivers|warehouse|branch|office))\b/gi;
const STOP = /[,.;:!?\n]|\b(?:and|then|but|so|if|when|before|after|unless|that|who|which|from|to|in|on|at|with|for|by|once|as)\b/i;
function heard(say: string, shelf: { id: string; name: string }[]): Heard[] {
  const out = new Map<string, Heard>(), put = (h: Omit<Heard, "at">, at: [number, number]) => { const was = out.get(h.id); if (was) was.at.push(at); else out.set(h.id, { ...h, at: [at] }); }, taken: [number, number][] = [], free = (a: number, b: number) => taken.every(([x, y]) => b <= x || a >= y);
  for (const p of [...shelf].sort((a, b) => b.name.length - a.name.length)) for (const name of new Set([p.name, p.name.replace(/^(Microsoft|Google|Amazon) /, "")])) { if (name.length < 3) continue; const re = new RegExp(`(?<![\\w-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w-])`, /^[a-z]+$/i.test(name) && name.length < 6 ? "g" : "gi"); for (const m of say.matchAll(re)) { const at: [number, number] = [m.index, m.index + m[0].length]; if (!free(...at)) continue; taken.push(at); put({ id: `platforms.${p.id}`, kind: "platform", says: p.name, platform: p.id, sure: "said" }, at); } }
  for (const m of say.matchAll(WHEN)) { const at: [number, number] = [m.index, m.index + m[0].length]; if (!free(...at)) continue; taken.push(at); put({ id: `starts.${out.size}`, kind: "when", says: m[0][0]!.toUpperCase() + m[0].slice(1), sure: "said" }, at); }
  for (const [re, effect] of VERBS) for (const m of say.matchAll(re)) { const from = m.index, rest = say.slice(from + m[0].length), stop = rest.search(STOP), words = rest.slice(0, stop < 0 ? 60 : stop).trim().split(/\s+/).slice(0, 5).join(" "), to = from + m[0].length + (words ? rest.indexOf(words.split(" ")[0]!) + words.length : 0), at: [number, number] = [from, Math.min(say.length, to)]; if (!free(from, from + m[0].length)) continue; let end = at[1]; for (const [x] of taken) if (x > from && x < end) end = x; at[1] = from + say.slice(from, end).trimEnd().length; if (at[1] - at[0] < m[0].length) at[1] = at[0] + m[0].length; taken.push(at); const says = say.slice(...at); put({ id: `actions.${says.toLowerCase().replace(/\W+/g, "-")}`, kind: "action", says: says[0]!.toUpperCase() + says.slice(1), effect, sure: words ? "said" : "likely" }, at); }
  for (const m of say.matchAll(WHO)) { const at: [number, number] = [m.index, m.index + m[0].length]; if (!free(...at)) continue; taken.push(at); put({ id: `people.${m[0].toLowerCase().replace(/\W+/g, "-")}`, kind: "who", says: m[0][0]!.toUpperCase() + m[0].slice(1), sure: "likely" }, at); }
  return [...out.values()].sort((a, b) => a.at[0]![0] - b.at[0]![0]);
}

const ASKS = fileURLToPath(new URL("../../../trials/asks/", import.meta.url)); let asks: JobRow[] | undefined;
const jobs = () => asks ??= readdirSync(ASKS).filter((f) => f.endsWith(".json")).flatMap((f) => (JSON.parse(readFileSync(join(ASKS, f), "utf8")) as { asks?: { id: string; area: string; ask: string; who: string; size: string; platforms: { id: string }[] }[] } | []) as unknown as { id: string; area: string; ask: string; who: string; size: string; platforms: { id: string }[] }[]).map((a) => ({ id: a.id, area: a.area, ask: a.ask, who: a.who, size: a.size, platforms: [...new Set(a.platforms.map((p) => p.id))] }));
const SMALL = new Set("the a an and or to of in on for with when it is are be we our us my i me them they their by at from that this as if so not no any all each every up out".split(" "));
const stems = (s: string) => [...new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SMALL.has(w)).map((w) => w.replace(/(ing|ies|es|s|ed)$/, "")))];
function library(q: string, area: string, limit: number): Jobs {
  const want = stems(q), list = jobs().filter((j) => !area || j.area === area), scored = want.length ? list.map((j) => { const has = new Set(stems(`${j.ask} ${j.who} ${j.platforms.join(" ")}`)); return { j, n: want.filter((w) => has.has(w)).length / Math.sqrt(8 + has.size) }; }).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.j) : list;
  const n = new Map<string, number>(); for (const j of jobs()) n.set(j.area, (n.get(j.area) ?? 0) + 1); return { jobs: (scored.length ? scored : area ? list : []).slice(0, limit), areas: [...n].map(([id, k]) => ({ id, n: k })), of: scored.length };
}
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
  if (path === "/api/heard") return yes(heard(String(json().say ?? "").slice(0, 8000), shelf()));
  if (path === "/api/library/jobs") return yes(library(q.get("q") ?? "", q.get("area") ?? "", Number(q.get("limit") ?? 24)));
  if (path.startsWith("/api/library/jobs/")) { const j = jobs().find((x) => x.id === path.slice(18)); return j ? yes(j) : yes({ error: "No such job in the library" }, 404); }
  if (path === "/api/new/automation") { const b = json(), got = automation(String(b.name), String(b.text), shelf()); return typeof got === "string" ? yes({ error: got }, 400) : yes(got); }
  if (path === "/api/readings") {
    if (method === "GET") return yes([...all.values()].filter((r) => r.name !== "refund-desk-live").map((r): ReadingRow => ({ name: r.name, title: r.title, begun: r.begun, state: r.state, sources: r.sources.length, found: r.found.length, undecided: r.found.filter((f) => !f.decided).length, ...(r.agent ? { agent: r.agent } : {}) })));
    const b = json(), title = String(b.title || "New agent"); let name = plain(title) || "reading", n = 2; while (all.has(name)) name = `${plain(title)}-${n++}`; const r = start(name, title, b.asked); all.set(name, r); return yes(show(r), 201);
  }
  const [, , , name = "", verb, ...rest] = path.split("/"), r = all.get(name); if (!r) return yes({ error: `Nothing is being read under the name ${name}` }, 404);
  if (!verb && method === "GET") { if (name === "refund-desk-live" && !r.busy && (!r.doneAt || Date.now() - r.doneAt > 60e3)) { all.set(name, start(name, r.title)); void wait(700).then(() => run(all.get(name)!, tell)); return yes(show(all.get(name)!)); } return yes(show(r)); }
  if (!verb && method === "PATCH") { decide(r, json() as Decide); return yes({ found: r.found, sources: r.sources, open: r.open }); }
  if (verb === "sources") { const lines = r.own.get(rest[0]!) ?? texts.get(rest[0]!); await wait(60); return lines ? yes({ source: rest[0], lines }) : yes({ error: "No such file in this reading" }, 404); }
  if (verb === "files" && method === "PUT") { const file = rest.join("/"), id = `own-${r.own.size + 1}`, text = whole.subarray(0, 200_000).toString(), ok = !text.includes("\u0000"); const lines: Line[] = ok ? text.split(/\n+/).filter((l) => l.trim()).slice(0, 4000).map((words, i) => ({ at: `line ${i + 1}`, kind: "text", words })) : [{ at: "", kind: "text", words: "The stand-in reads plain text only." }]; r.own.set(id, lines); const s: Source = { id, file, title: file.split("/").pop()!.replace(/\.\w+$/, ""), kind: "other", state: "read", parts: { of: "rows", n: lines.length } }; r.sources.push(s); if (r.own.size === 1) void wait(900).then(() => run(r, tell)); return yes(s, 201); }
  if (verb === "try") { const b = json(), got = tryOn(r, b.found, b.case); await wait(120); return got ? yes(got) : yes({ error: "No such call in this reading" }, 404); }
  if (verb === "agent") {
    const base = `http://${req.headers.host}/api/agents`, post = async (at: string, method: string, body?: unknown) => (await fetch(at, { method, ...(body ? { body: JSON.stringify(body) } : {}) })).json() as Promise<any>; const kept = r.found.filter((f) => f.decided && f.decided.is !== "left out"), job = kept.find((f) => f.kind === "job")?.says ?? r.asked ?? r.title;
    const made = await post(base, "POST", { job }), id = made.blueprint.name as string; await post(`${base}/${id}`, "PATCH", { title: r.title, instructions: kept.filter((f) => f.kind === "manner" || f.kind === "step").map((f) => f.says).join("\n") }); r.agent = id; return yes({ agent: await post(`${base}/${id}`, "GET"), plan: await post(`${base}/${id}/plan`, "GET") });
  }
  return yes({ error: "No such address" }, 404);
}
const show = ({ own: _, doneAt: __, busy: ___, ...r }: Held): Reading => r;
