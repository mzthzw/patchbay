// The stand-in's knowledge bases. The papers are invented; they are read, cut, compared and searched by the real parts in
// src/knowledge, so what the page shows is what they find. Kept in memory.
import type { From, Base, Built, Piece } from "../../src/knowledge/types.ts";
import { readAnswers, type Agreed } from "../../src/knowledge/answers.ts";
import { cut, cutOf, naming } from "../../src/knowledge/cut.ts";
import { cannot, read } from "../../src/knowledge/read/index.ts";
import { copies, disagreements } from "../../src/knowledge/report.ts";
import { matcher, labels, named, readersFor, labelsOf } from "../../src/knowledge/readers.ts";
import { csvRows } from "../../src/knowledge/read/sheet.ts";
import { search } from "../../src/knowledge/search.ts";
import { fileStore } from "../../src/knowledge/store/file.ts";
import type { KeptDoc, KeptPiece, KeptTable, KnowledgeStore } from "../../src/knowledge/store/types.ts";
import { wordsOf } from "../../src/knowledge/words.ts";

type Row = Base & { revision: string; built?: Built };
interface Held { base: Base; revision: number; files: Map<string, Uint8Array>; built?: Built; store: KnowledgeStore; busy?: boolean }
const enc = new TextEncoder(), bytes = (s: string) => enc.encode(s);

const PAPERS: Record<string, string> = {
  "papers/Credit control policy.md": `---
changed: 2026-04-02
---
# Credit control policy

## Payment terms
Trade customers must pay within 30 days of the invoice date. Retail customers pay a deposit of 40% before work starts, and the rest on the day of fitting.

## Reminders
Send the first reminder 7 days after the due date, by email, to the person who placed the order. Send the second 14 days after the due date and copy the office. After the third reminder, somebody rings.

## Interest on late payment
We may charge interest at 8% a year over the bank's base rate. We do not charge it to a customer who has a complaint open.

## Disputes
When a customer says the work is not right, stop the reminders the same day, tell the site manager, and note the reason on the invoice. Reminders start again only when the site manager says so.

## Payment plans
The office may agree up to three monthly payments for amounts below 2,000 pounds. Anything larger needs a yes from a director.
`,
  "papers/Terms of sale 2024.md": `---
changed: 2024-09-16
---
# Terms of sale 2024

## Payment terms
Trade customers must pay within 14 days of the invoice date.

## Disputes
When a customer says the work is not right, stop the reminders the same day, tell the site manager, and note the reason on the invoice. Reminders start again only when the site manager says so.

## Ownership
Goods belong to us until they are paid for in full.

## Returns
Made to measure joinery cannot be returned. Stock doors and fittings may be returned within 28 days, unopened.
`,
  "papers/directors/Accounts to watch.md": `---
changed: 2026-06-11
---
# Accounts to watch

## Harrowgate Lettings
Paid late four times this year. No new work until the balance is below 1,000 pounds.

## Pellam and Rudge
Asked for 60 days. A director agreed it until the end of the year.
`,
  "papers/Signed terms, Pellam and Rudge.heic": "photograph", "papers/Old price list.numbers": "sheet", "papers/Reminder letters.md": `# Reminder letters

## First letter
Thank the customer for their order, say which invoice is open and for how much, and give the payment link. Do not mention interest.

## Second letter
Say how many days late it is. Give the payment link again and the office's number.

## Last letter before we ring
Say that somebody will ring in the week, and that interest may be charged from now on.
`,
};
const ANSWERS = `answers:
  - question: Can I pay by card?
    answer: Yes, by card or bank transfer. The link in the email takes both. We do not take cheques.
    also: [Do you take cards?, How can I pay?]
  - question: Can I have a copy of the invoice?
    answer: Yes. I can send it to the email address on the account now.
  - question: Who do I speak to about the work itself?
    answer: The site manager for your job. Their number is on the fitting note, and I can ask them to ring you.
`;
const RATES = `Customer type,Discount,Days to pay
Trade,12%,30
Housing association,15%,45
Retail,0%,0
`;
const FIT = `# Care of oiled oak

## Cleaning
Wipe with a damp cloth. Do not use spray polish: it leaves a film the next coat of oil will not take to.

## Oiling
Oil worktops every 3 months in the first year, then twice a year. Doors and stairs need it once every two years.

## Water marks
Rub lightly along the grain with fine steel wool and oil the place again the same day.
`;

const BASES: { base: Base; files: Record<string, string>; built: boolean }[] = [
  { built: true, files: { ...PAPERS, "answers.yaml": ANSWERS, "terms.csv": RATES }, base: { patchbay: 1, name: "credit-policy", title: "Credit policy", about: "Payment terms, reminders, disputes, payment plans and what may be agreed with a customer.", sources: [{ id: "papers", from: "folder", path: "papers" }, { id: "answers", from: "answers", path: "answers.yaml" }, { id: "terms", from: "table", path: "terms.csv", key: ["Customer type"], title: "Terms by kind of customer" }],
    readers: [{ group: "everyone", sources: ["papers", "answers", "terms"] }, { group: "directors", sources: ["papers/directors"] }], refresh: { every: "1 day" }, answers: { cite: "always", only: true }, tests: [{ ask: "How long do trade customers have to pay?", finds: ["30 days"] }, { ask: "When do we stop sending reminders?", finds: ["stop the reminders"] }, { ask: "Can a customer pay in instalments?", finds: ["three monthly payments"] }, { ask: "What interest do we charge?", finds: ["8%"] }, { ask: "Is Harrowgate Lettings a good customer?", as: "sales", finds: [], never: ["Harrowgate"] }, { ask: "What do we give for a bank holiday?", finds: [] }] } },
  { built: true, files: { "papers/Care of oiled oak.md": FIT }, base: { patchbay: 1, name: "product-care", title: "Product care", about: "How to look after timber, finishes and fittings after they are in.", sources: [{ id: "papers", from: "folder", path: "papers" }], tests: [{ ask: "How often should I oil a worktop?", finds: ["every 3 months"] }] } },
  { built: false, files: {}, base: { patchbay: 1, name: "site-rules", title: "Site rules", about: "What each builder asks of people on their sites.", sources: [{ id: "site", from: "site", start: "https://harrowgate-lettings.example/contractors/" }], readers: "everyone", tests: [] } },
];
const store = () => { const at = new Map<string, Uint8Array>(); return fileStore({ read: async (n) => at.get(n), write: async (n, d) => void at.set(n, d) }); };

export function knowledge({ tell, people }: { tell: (e: { type: "built"; base: string; state: "running" | "done" | "failed"; done?: number; of?: number; built?: Built; says?: string }) => void; people: { id: string; email?: string; groups: string[] }[] }) {
  const all = new Map<string, Held>(BASES.map(({ base, files }) => [base.name, { base: structuredClone(base), revision: 1, files: new Map(Object.entries(files).map(([k, v]) => [k, bytes(v)])), store: store() }]));
  const row = (h: Held): Row => ({ ...h.base, revision: String(h.revision), ...(h.built ? { built: h.built } : {}) }), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function build(h: Held, slow: boolean) {
    const b = h.base, t0 = Date.now(), at = new Date().toISOString(), docs: KeptDoc[] = [], pieces: KeptPiece[] = [], tables: KeptTable[] = [], left: Built["left"] = [], may = readersFor(b), dropped = (b.settled ?? []).map((s) => s.drop);
    const inside = (s: From): [string, Uint8Array][] => s.from === "folder" ? [...h.files].filter(([p]) => p.startsWith(`${s.path}/`)) : s.from === "answers" || s.from === "table" ? [...h.files].filter(([p]) => p === s.path) : [], of = b.sources.reduce((n, s) => n + Math.max(1, inside(s).length), 0); let done = 0; const bySource = new Map<string, { n: number; p: number; days: string[]; readers: Set<string>; kept?: string }>();
    const add = (s: From, path: string, title: string, changed: string | undefined, made: { heads: string[]; text: string; line?: number; page?: number; kind?: "answer"; also?: string[] }[], who = may(s, path)) => {
      const id = s.from === "answers" ? s.id : `${s.id}/${path}`, name = naming(id); if (dropped.some((d) => matcher(d)(id))) return; docs.push({ id, source: s.id, title, readers: who, mark: "1", ...(changed ? { changed } : {}) }); let n = 0;
      for (const m of made) { const pid = name({ heads: m.heads, text: m.text }); if (dropped.includes(pid)) continue; n++; pieces.push({ id: pid, doc: id, sum: pid, ...m }); } const got = bySource.get(s.id) ?? { n: 0, p: 0, days: [], readers: new Set() }; got.n++; got.p += n; if (changed) got.days.push(changed); for (const r of named(who)) got.readers.add(r); bySource.set(s.id, got);
    };
    for (const s of b.sources) {
      if (s.from === "site" || s.from === "platform") { const what = s.from === "site" ? s.start : s.call; if (slow) { tell({ type: "built", base: b.name, state: "running", done, of, says: what }); await wait(700); } done++; bySource.set(s.id, { n: 0, p: 0, days: [], readers: new Set(named(may(s, ""))), kept: s.from === "site" ? "The address did not answer." : "Not signed in, so nothing could be read." }); left.push({ what, why: s.from === "site" ? "the address did not answer" : "it is not signed in to" }); continue; }
      for (const [path, data] of inside(s)) {
        const short = s.from === "folder" ? path.slice(s.path.length + 1) : path; if (slow) { tell({ type: "built", base: b.name, state: "running", done, of, says: short }); await wait(260 + Math.random() * 240); } done++;
        try {
          if (s.from === "answers") { const got = readAnswers(new TextDecoder().decode(data), path); left.push(...got.left); add(s, path, "Agreed answers", got.changed, got.answers.map((a) => ({ heads: [a.question], text: a.answer, kind: "answer" as const, ...(a.also.length ? { also: a.also } : {}) }))); continue; }
          if (s.from === "table") { const { rows } = csvRows(new TextDecoder().decode(data)), [head = [], ...rest] = rows; tables.push({ source: s.id, title: s.title ?? path, key: s.key, head, rows: rest, readers: may(s, path), path }); bySource.set(s.id, { n: 1, p: rest.length, days: [], readers: new Set(named(may(s, path))) }); continue; }
          const no = cannot(path); if (no) { left.push({ what: short, why: no }); continue; } const doc = await read(data, short); for (const l of doc.left ?? []) left.push({ what: `${short}, ${l.what}`, why: l.why }); add(s, short, doc.title ?? short.replace(/^.*\//, "").replace(/\.\w+$/, ""), doc.changed, cut(doc, cutOf(b)));
        } catch (e) { left.push({ what: short, why: e instanceof Error ? e.message : String(e) }); }
      }
    }
    const by = new Map(docs.map((d) => [d.id, d])), words = pieces.map((p) => wordsOf(p.text).map((w) => w.word)), same = copies(pieces, words), against = disagreements(pieces, by, b.language ?? "en", b.words); for (const [x, y] of same) { (pieces[x]!.same ??= []).push(pieces[y]!.id); (pieces[y]!.same ??= []).push(pieces[x]!.id); }
    const { tests: _, ...rest } = b, size = await h.store.put({ format: 1, base: rest, at, tables }, docs, pieces); const tests: Built["tests"] = []; let first = 0, five = 0, asked = 0;
    h.built = { base: b.name, at, documents: docs.length, pieces: pieces.length + tables.reduce((n, t) => n + t.rows.length, 0), bytes: size.bytes, sources: b.sources.map((s) => { const g = bySource.get(s.id) ?? { n: 0, p: 0, days: [], readers: new Set<string>() }, d = g.days.toSorted(); return { id: s.id, documents: g.n, pieces: g.p, readers: [...g.readers], ...(d.length ? { newest: d.at(-1)!, oldest: d[0]! } : {}), ...(g.kept ? { kept: g.kept } : {}) }; }), left, same: same.map(([x, y]) => ({ a: pieces[x]!.id, b: pieces[y]!.id })), against, odd: [], tests, read: { again: docs.length, same: 0, gone: 0 }, seconds: Math.round((Date.now() - t0) / 100) / 10 };
    for (const t of b.tests) { const got = await ask(h, t.ask, t.as), text = (p: Piece) => `${p.title}\n${p.heads.join("\n")}\n${p.text}`.toLowerCase(), i = t.finds.length ? got.pieces.findIndex((p) => t.finds.every((f) => text(p).includes(f.toLowerCase()))) : -1, bad = got.pieces.find((p) => t.never?.some((n) => text(p).includes(n.toLowerCase()))), ok = !bad && (t.finds.length ? i >= 0 && i < 5 : got.found !== "yes"); if (t.finds.length) { asked++; if (i === 0) first++; if (i >= 0 && i < 5) five++; }
      tests.push({ ask: t.ask, passed: ok, found: got.pieces.slice(0, 5).map((p) => p.id), ...(i >= 0 ? { place: i + 1 } : {}), ...(ok ? {} : { why: bad ? `It gave ${bad.title}, which must not be given here.` : t.finds.length ? `No piece given holds “${t.finds.join("” and “")}”.` : `It gave ${got.pieces[0]?.title ?? "something"}, and there is no answer to give.` }) }); }
    if (asked) h.built.score = { first5: five, first, of: asked, by: "words" }; return h.built;
  }
  const who = (as?: string | string[]) => { const list = as === undefined ? [] : [as].flat(), out = labelsOf({ groups: [] }); for (const x of list) { const p = people.find((p) => p.id === x || p.email === x); for (const l of p ? labelsOf({ groups: p.groups, ...(p.email ? { email: p.email } : {}) }) : labels(x)) out.add(l); } return out; };
  async function ask(h: Held, q: string, as?: string | string[]) {
    const head = await h.store.head(); if (!head) return { found: "no", pieces: [] as Piece[], says: "It has not been read yet." }; const got = await search([{ name: h.base.name, store: h.store, head }], { ask: q, who: who(as), give: h.base.search?.give ?? 5, today: new Date().toISOString().slice(0, 10) });
    const pieces: Piece[] = [...got.rows, ...got.given.map((g): Piece => ({ id: g.piece.id, base: h.base.name, source: g.doc.source, title: g.doc.title, heads: g.piece.heads, text: g.piece.text, at: { ...(g.piece.page ? { page: g.piece.page } : {}), ...(g.piece.line ? { line: g.piece.line } : {}), ...(g.doc.link ? { link: g.doc.link } : {}) }, ...(g.doc.changed ? { changed: g.doc.changed } : {}), score: g.score, ...(g.piece.kind ? { kind: g.piece.kind } : {}) }))];
    const read_ = got.read.map(([a, b]) => `“${a}” was read as “${b}”.`), says = [...read_, ...got.lists, ...(got.found === "no" ? ["The answer is not in it."] : got.found === "partly" ? ["Only part of the question is answered here."] : [])].join(" "); return { found: got.found as string, pieces, ...(says ? { says } : {}) };
  }
  const merge = (a: any, p: any): any => { if (p === null || typeof p !== "object" || Array.isArray(p)) return p; if (Array.isArray(a)) { const out = [...a]; for (const [k, v] of Object.entries(p)) { const i = out.findIndex((x) => x?.id === k); if (v === null) { if (i >= 0) out.splice(i, 1); } else if (i < 0) out.push(v); else out[i] = merge(out[i], v); } return out; } const out = { ...a }; for (const [k, v] of Object.entries(p)) if (v === null) delete out[k]; else out[k] = merge(out[k], v); return out; };
  const start = (h: Held) => { if (h.busy) return; h.busy = true; tell({ type: "built", base: h.base.name, state: "running", done: 0, of: 1 }); void build(h, true).then((built) => tell({ type: "built", base: h.base.name, state: "done", built }), (e) => tell({ type: "built", base: h.base.name, state: "failed", says: String(e?.message ?? e) })).finally(() => { h.busy = false; }); };
  const ready = Promise.all(BASES.filter((b) => b.built).map((b) => build(all.get(b.base.name)!, false)));

  return { rows: () => [...all.values()].map(row), async answer(path: string, method: string, take: () => Promise<any>, raw: () => Promise<Uint8Array>, send: (body: unknown, status?: number) => void): Promise<boolean> {
    if (path !== "/api/knowledge" && !path.startsWith("/api/knowledge/")) return false; await ready; if (path === "/api/knowledge") {
      if (method === "GET") { send([...all.values()].map(row)); return true; } const { title = "", about = "", sources = [] } = await take(); if (!String(title).trim()) { send({ error: "It needs a name." }, 400); return true; }
      const name = String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "base"; if (all.has(name)) { send({ error: `There is a base called ${title} already.` }, 409); return true; } const h: Held = { base: { patchbay: 1, name, title: String(title).trim(), about, sources, tests: [] }, revision: 1, files: new Map(), store: store() }; all.set(name, h); send(row(h)); return true;
    }
    const [, , , name_ = "", verb = "", ...rest] = path.split("/").map(decodeURIComponent), h = all.get(name_); if (!h) { send({ error: `No base called ${name_}` }, 404); return true; } const more = rest.join("/");
    if (!verb && method === "GET") { send(row(h)); return true; } if (!verb && method === "DELETE") { all.delete(name_); send({}); return true; }
    if (!verb && method === "PATCH") { h.base = merge(h.base, await take()); h.revision++; send(row(h)); return true; }
    if (verb === "build") { start(h); send({}); return true; }
    if (verb === "ask") { const { ask: q, as } = await take(); send(await ask(h, String(q ?? ""), as)); return true; }
    if (verb === "files" && method === "GET") { send([...h.files].map(([path, d]) => ({ path, bytes: d.length }))); return true; }
    if (verb === "files" && method === "PUT") { const d = await raw(); h.files.set(more, d); send({ path: more, bytes: d.length }); return true; } if (verb === "files" && method === "DELETE") { h.files.delete(more); send({}); return true; }
    if (verb === "answers") { const s = h.base.sources.find((x) => x.id === more); if (s?.from !== "answers") { send({ error: `No answers called ${more}` }, 404); return true; } if (method === "PUT") { const list = await take() as Agreed[]; h.files.set(s.path, bytes(`answers: ${JSON.stringify(list.map(({ question, answer, also }) => ({ question, answer, ...(also?.length ? { also } : {}) })))}`)); } send(h.files.has(s.path) ? readAnswers(new TextDecoder().decode(h.files.get(s.path)!), s.path).answers : []); return true; }
    send({ error: "No such address" }, 404); return true;
  } };
}
