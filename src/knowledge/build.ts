// Makes a base from what its sources give: read, cut, told who may see it, compared with the rest, put in the store in one
// step, and then asked its own test questions. Only what changed since the last time is read again. What cannot be read is
// said, with the reason, and never stops the rest.
import { readFileSync } from "node:fs";
import { readFile, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import type { Read } from "../runtime/ports.ts";
import { Unread } from "../runtime/ports.ts";
import { readAnswers } from "./answers.ts";
import { folder, sum } from "./bring/folder.ts";
import { platform } from "./bring/platform.ts";
import { site, type SiteOptions } from "./bring/site.ts";
import { table } from "./bring/table.ts";
import type { Before, Listing, Opened } from "./bring/types.ts";
import { cut, cutOf, naming, type Part } from "./cut.ts";
import { decode, READERS, Unreadable, type Doc } from "./read/index.ts";
import { both, labels, labelsOf, matcher, named, NOBODY, readersFor, ASKED, type Readers } from "./readers.ts";
import { hold } from "./report.ts";
import { search } from "./search.ts";
import { FORMAT } from "./store/file.ts";
import type { Head, KeptDoc, KeptPiece, KeptTable, KnowledgeStore } from "./store/types.ts";
import type { Ask, Base, Built, BuiltSource, From } from "./types.ts";
import { visible } from "./words.ts";

export interface Making {
  /** The base's own folder. Files are read from inside it and nowhere else. */
  dir: string;
  store: KnowledgeStore;
  /** Where what was made of each piece is kept, so that the next build goes through what changed and nothing else. */
  kept?: { read(): Promise<Uint8Array | undefined>; write(data: Uint8Array): Promise<void> };
  /** Reads a platform. Absent: sources of that kind keep what they gave last time. */
  read?: Read;
  /** The platforms read are practice ones, with invented records. */
  practice?: boolean;
  web?: Pick<SiteOptions, "fetch" | "wait" | "least">;
  /** Read everything again, whatever the marks say. */
  again?: boolean;
  signal?: AbortSignal;
  /** How far it is. `says`: what is being read now. */
  step?(done: number, of: number, says: string, /** Those it has by now. */ pieces: number): void;
  now?(): Date;
}

/** The code that decides what words and claims a piece has. When it changes, all of it is made again. */
let code: string | undefined;
const madeBy = (): string => { try { return (code ??= sum(["words", "stem", "claims", "report", "store/file"].map((f) => readFileSync(new URL(`./${f}.ts`, import.meta.url), "utf8")).join("\n")).slice(0, 12)); } catch { return (code = ""); } };
const said = (e: unknown) => (e instanceof Error ? e.message : String(e)).split("\n")[0]!.slice(0, 200);
const title = (path: string) => path.replace(/[?#].*$/, "").replace(/\/$/, "").replace(/^.*\//, "").replace(/\.[a-z\d]{1,5}$/i, "").replace(/[-_]+/g, " ").trim() || path;

export async function build(base: Base, u: Making): Promise<Built> {
  const began = Date.now(), at = (u.now?.() ?? new Date()).toISOString(), how = cutOf(base), may = readersFor(base), prev = u.again ? { docs: [], pieces: [] } as Awaited<ReturnType<KnowledgeStore["all"]>> : await u.store.all(), was = u.again ? undefined : await u.store.head().catch(() => undefined);
  const docs: KeptDoc[] = [], pieces: KeptPiece[] = [], tables: KeptTable[] = [], left: Built["left"] = [], sources: BuiltSource[] = [], against: Built["against"] = [], had = { again: 0, same: 0, gone: 0 };
  const oldDocs = new Map(prev.docs.map((d) => [d.id, d])), under = new Map<string, KeptDoc[]>(), oldPieces = new Map<string, KeptPiece[]>(), taken = new Set<string>();
  for (const p of prev.pieces) { const { same: _, against: __, ...plain } = p, l = oldPieces.get(p.doc); if (l) l.push(plain); else oldPieces.set(p.doc, [plain]); }
  for (const d of prev.docs) for (const k of d.was?.of ? [d.id, String(d.was.of)] : [d.id]) (under.get(k) ?? under.set(k, []).get(k)!).push(d);
  /** Whether any piece is not as it was. */
  let moved = false;
  // A part of a mark that changes when the same file would give other pieces: how it is cut, its source, what was settled in it.
  const drops = (base.settled ?? []).map((s) => s.drop).filter(Boolean), dropped = drops.map((d) => ({ d, fits: matcher(d) })), gone = (id: string) => dropped.some((x) => x.d === id || (!x.d.includes("#") && x.fits(id)));
  const keys = new Map<string, string>(), keyOf = (s: From, id: string) => { const k = JSON.stringify([READERS, how, s, drops.filter((d) => d.startsWith(`${id}#`))]); return keys.get(k) ?? keys.set(k, sum(k).slice(0, 10)).get(k)!; };
  const inside = async (path: string) => {
    const home = await realpath(u.dir), full = await realpath(join(u.dir, path)).catch(() => undefined);
    if (full && full !== home && !full.startsWith(home + sep)) throw new Unreadable(`${path} leads out of this base's own folder`);
    return full;
  };

  const put = (s: From, id: string, name: string, parts: (Part & Partial<KeptPiece>)[], doc: Omit<KeptDoc, "id" | "source" | "title" | "readers">, readers: Readers): boolean => {
    if (gone(id) || taken.has(id)) return false;
    const call = naming(id), own: KeptPiece[] = [];
    for (const p of parts) {
      const pid = call(p); if (drops.includes(pid)) continue;
      const heads = p.heads.map((h) => visible(h)), text = visible(p.text);
      if (!text.trim()) continue;
      own.push({ ...p, id: pid, doc: id, heads, text, sum: sum([name, ...heads, text].join("\n")) });
    }
    if (!own.length) return false;
    moved ||= JSON.stringify(own) !== JSON.stringify(oldPieces.get(id));
    taken.add(id); docs.push({ id, source: s.id, title: visible(name).trim() || title(id), readers, ...doc }); for (const p of own) pieces.push(p);
    return true;
  };
  /** As it was the last time, with whoever may read it now. */
  const keep = (s: From, old: KeptDoc) => {
    if (taken.has(old.id) || gone(old.id)) return;
    taken.add(old.id); docs.push({ ...old, readers: readersOf(s, old.id.slice(s.id.length + 1), old.was?.own ? (JSON.parse(String(old.was.own)) as string[]) : undefined, old.may) });
    for (const p of oldPieces.get(old.id) ?? []) pieces.push(p);
    for (const l of old.left ?? []) left.push(l);
  };
  const readersOf = (s: From, path: string, own: string[] | undefined, asks: Record<string, unknown> | undefined): Readers => {
    let r = may(s, path);
    // Nobody can be asked whether a person may see it, so nobody sees it.
    if (r.some((any) => any.includes(ASKED)) && !asks) r = NOBODY;
    return own?.length ? both(r, [own.flatMap(labels)]) : r;
  };

  let done = 0, of = base.sources.length;
  const step = (says: string) => { u.signal?.throwIfAborted(); u.step?.(done, Math.max(of, done + 1), says, pieces.length); };

  for (const s of base.sources) {
    const from = { docs: docs.length, pieces: pieces.length }, mine = prev.docs.filter((d) => d.source === s.id), seen = new Set<string>(), row: BuiltSource = { id: s.id, documents: 0, pieces: 0, readers: [] };
    let kept: string | undefined, rows = 0;
    try {
      if (s.from === "table") {
        step(s.path); if (!await inside(s.path)) throw new Unreadable("it is not there");
        const got = await table(s, u.dir, may(s, ""));
        if (!gone(s.id)) { tables.push(got.table); against.push(...got.twice); rows = got.table.rows.length; row.readers = named(got.table.readers); if (got.table.changed) row.newest = row.oldest = got.table.changed; }
        done++; had.again++; row.documents = 1; row.pieces = rows; sources.push(row); continue;
      }
      if (s.from === "answers") {
        step(s.path); if (!await inside(s.path)) throw new Unreadable("it is not there yet");
        const data = new Uint8Array(await readFile(join(u.dir, s.path))), got = readAnswers(decode(data), s.path), mark = `${sum(data)}~${keyOf(s, s.id)}`, groups = new Map<string, typeof got.answers>();
        for (const l of got.left) left.push({ what: `${s.path}, ${l.what}`, why: l.why });
        for (const a of got.answers) { const k = JSON.stringify([a.readers?.toSorted() ?? null, a.changed ?? null, a.link ?? null]), l = groups.get(k); if (l) l.push(a); else groups.set(k, [a]); }
        for (const [k, all] of groups) {
          const [own, changed, link] = JSON.parse(k) as [string[] | null, string | null, string | null], id = k === "[null,null,null]" ? s.id : `${s.id}/${sum(k).slice(0, 8)}`, day = changed ?? got.changed; seen.add(id);
          put(s, id, got.title ?? "Agreed answers", all.map((a) => ({ heads: [a.question], text: a.answer, kind: "answer", ...(a.also.length ? { also: a.also } : {}), ...(a.until ? { until: a.until } : {}), ...(a.line ? { line: a.line } : {}) })), { mark, ...(link ? { link } : {}), ...(day ? { changed: day } : {}) }, readersOf(s, s.path, own ?? undefined, undefined));
        }
        if (mine.length && mine.every((d) => d.mark === mark)) had.same++; else had.again++;
        done++;
      } else {
        let list: Listing;
        const before = (path: string): Before | undefined => { const old = oldDocs.get(`${s.id}/${path}`), [mark, key] = old?.mark.split("~") ?? []; return old && key === keyOf(s, old.id) ? { mark: mark!, ...(old.was ? { was: old.was } : {}) } : undefined; };
        step(s.from === "site" ? s.start : s.from === "folder" ? s.path : s.call);
        if (s.from === "folder") { if (!await inside(s.path)) throw new Unreadable("there is nothing in it yet"); list = await folder(s, u.dir); }
        else if (s.from === "site") list = await site(s, { ...u.web, ...(u.signal ? { signal: u.signal } : {}), before });
        else { if (!u.read) throw new Unread("it cannot be reached from here", 0); list = await platform(s, u.read, base.readers === "source"); if (u.practice) row.practice = true; }
        if (Array.isArray(list.items)) of += list.items.length - 1;
        for await (const item of list.items) {
          step(item.path);
          const id = `${s.id}/${item.path}`, old = oldDocs.get(id), was = before(item.path), all = () => under.get(id) ?? [];
          done++; if (seen.has(id)) continue; seen.add(id);
          let got: Opened | undefined;
          if (!(was && item.mark && was.mark === item.mark)) { try { got = await item.open(was); } catch (e) { if (u.signal?.aborted) throw e; got = { is: "left", why: `it cannot be read: ${said(e)}` }; } }
          if (!got || got.is === "same") {
            for (const d of all()) { seen.add(d.id); keep(s, got ? { ...d, mark: `${got.mark}~${keyOf(s, id)}`, was: { ...d.was, ...got.was } } : d); }
            had.same++; continue;
          }
          if (got.is === "gone") continue;
          if (got.is === "left") { left.push({ what: item.path, why: got.why }); if (got.keep && old) for (const d of all()) { seen.add(d.id); keep(s, d); } continue; }
          had.again++;
          const mark = `${got.mark}~${keyOf(s, id)}`, one = (doc: Doc, at: string, of?: string) => {
            const notes = (doc.left ?? []).map((l) => ({ what: `${at.slice(s.id.length + 1)}, ${l.what}`, why: l.why })), asks = got.is === "doc" ? got.may : undefined;
            left.push(...notes);
            const ok = put(s, at, doc.title ?? title(at), cut(doc, how), { mark, ...(doc.link ? { link: doc.link } : {}), ...(doc.changed ? { changed: doc.changed } : {}), ...(asks ? { may: asks } : {}), ...(notes.length ? { left: notes } : {}), was: { ...(got.is === "doc" ? got.was : {}), ...(of ? { of } : {}), ...(doc.readers?.length ? { own: JSON.stringify(doc.readers) } : {}) } }, readersOf(s, at.slice(s.id.length + 1), doc.readers, asks));
            if (!ok && !gone(at)) left.push({ what: at.slice(s.id.length + 1), why: "there are no words in it" });
          };
          one(got.doc, id);
          for (const x of got.inside ?? []) { const at = `${id}/${x.name}`; seen.add(at); one({ ...x.doc, ...(got.doc.readers ? { readers: got.doc.readers } : {}) }, at, id); }
        }
        const whole = list.whole(); left.push(...list.left());
        if (whole !== true) kept = typeof whole === "string" ? whole : "not all of it was listed";
      }
    } catch (e) {
      if (u.signal?.aborted) throw e;
      // What is in this folder is as it is; what is elsewhere may only be out of reach today.
      if (s.from === "site" || s.from === "platform") { kept = said(e); if (!mine.length) left.push({ what: s.from === "site" ? s.start : s.id, why: kept }); }
      else left.push({ what: s.path, why: said(e) });
      done++;
    }
    if (kept) for (const d of mine) if (!seen.has(d.id)) { seen.add(d.id); keep(s, d); }
    had.gone += mine.filter((d) => !taken.has(d.id)).length;
    const own = docs.slice(from.docs), days = own.flatMap((d) => (d.changed ? [d.changed] : [])).sort();
    sources.push({ ...row, documents: own.length, pieces: pieces.length - from.pieces, readers: [...new Set(own.flatMap((d) => named(d.readers)))].sort(), ...(days.length ? { newest: days.at(-1)!, oldest: days[0]! } : {}), ...(kept ? { kept } : {}) });
    if (own.length && own.every((d) => d.readers.some((any) => any.every((l) => l === "-")))) left.push({ what: s.id, why: s.from === "platform" && !base.readers ? 'nobody may see it until "readers" says who may' : base.readers === "source" ? "nobody may see it: it has no read that shows whether a person may" : 'nobody may see it: "readers" does not name it' });
  }

  // ---- held against each other
  step("What was read, held against the rest");
  const language = base.language ?? "en", at_ = new Map(pieces.map((p) => [p.id, p])), code = madeBy();
  const { same, against: apart, odd, kept, read } = hold(pieces, new Map(docs.map((d) => [d.id, d])), language, base.words, { was: u.again ? undefined : await u.kept?.read(), by: code });
  for (const [x, y] of same) { const a = pieces[x]!, b = pieces[y]!; (a.same ??= []).push(b.id); (b.same ??= []).push(a.id); }
  for (const x of apart) {
    against.push(x); const a = at_.get(x.a)!, b = at_.get(x.b)!;
    (a.against ??= []).push({ id: b.id, about: x.about, says: x.says }); (b.against ??= []).push({ id: a.id, about: x.about, says: [x.says[1], x.says[0]] });
  }

  const { tests, ...rest } = base, practice = sources.some((s) => s.practice), head: Head = { format: FORMAT, base: rest, at, ...(practice ? { practice: true as const } : {}), ...(code ? { by: `${code} ${language}` } : {}), tables };
  // Where every piece is as it was, held against the same others, only what is kept once for the base is written.
  const still = !moved && !read && !!u.kept && !!head.by && head.by === was?.by && JSON.stringify(rest.words) === JSON.stringify(was.base.words) && JSON.stringify(docs) === JSON.stringify(prev.docs);
  const { bytes } = (still && await u.store.stamp?.(head)) || await u.store.put(head, docs, pieces);
  await u.kept?.write(kept);
  step("Its test questions");
  const tried = await tryAll(base.name, u.store, head, tests ?? [], at.slice(0, 10));
  return { base: base.name, at, documents: docs.length + tables.length, pieces: pieces.length + tables.reduce((n, t) => n + t.rows.length, 0), bytes, sources, left, same: same.map(([x, y]) => ({ a: pieces[x]!.id, b: pieces[y]!.id })), against, odd, ...tried, read: had, seconds: Math.round((Date.now() - began) / 100) / 10 };
}

/** Whoever a test asks as: a group, several, or an address. Nobody named: somebody in no group. */
export const askedAs = (as: string | string[] | undefined): Set<string> => new Set([...labelsOf({}), ...(as === undefined ? [] : [as].flat()).flatMap(labels)]);

/** The questions of a base put to it, each by whoever the question is for. */
export async function tryAll(name: string, store: KnowledgeStore, head: Head, tests: Ask[], today: string): Promise<Pick<Built, "tests" | "score">> {
  const out: Built["tests"] = [], give = Math.max(5, head.base.search?.give ?? 5); let first = 0, first5 = 0, of = 0;
  for (const t of tests) {
    // Whether a person may see what a platform holds is asked there. Here everything it holds counts as hers.
    const got = await search([{ name, store, head, gate: async () => true }], { ask: t.ask, who: askedAs(t.as), give, today });
    const all = [...got.rows.map((p) => ({ id: p.id, title: p.title, text: `${p.title}\n${p.text}` })), ...got.given.map((g) => ({ id: g.piece.id, title: g.doc.title, text: [g.doc.title, ...g.piece.heads, g.piece.text].join("\n") }))];
    const low = (s: string) => s.toLowerCase().replace(/\s+/g, " "), holds = (text: string, x: string) => low(text).includes(low(x));
    const place = t.finds.length ? all.findIndex((p) => t.finds.every((f) => holds(p.text, f))) + 1 : 0, bad = all.find((p) => t.never?.some((n) => holds(p.text, n)));
    const passed = !bad && (t.finds.length ? place > 0 && place <= 5 : got.found === "no");
    if (t.finds.length) { of++; if (place === 1) first++; if (place > 0 && place <= 5) first5++; }
    out.push({ ask: t.ask, passed, found: all.slice(0, 5).map((p) => p.id), ...(place ? { place } : {}), ...(passed ? {} : { why: bad ? `it gave "${bad.title}", which must not be given here` : t.finds.length ? (place ? `the right piece came ${place}th` : `no piece it gave holds "${t.finds.join('" and "')}"`) : `it gave "${all[0]?.title ?? "something"}", where it should say that it does not know` }) });
  }
  return { tests: out, ...(of ? { score: { first5, first, of, by: "words" as const } } : {}) };
}
