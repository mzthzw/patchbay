// A reading, from files to an agent: files in, personal details out, cases read, rules found and held against cases, and what a
// person keeps made into an agent. Whoever reads (a model, the coding agent, or only plain patterns), all that is said of a finding
// is worked out here in the same way: its quotes looked up, its cases counted, its trial on the calls that were kept back.
import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { AGENT_NAME, agentsIn, makeAgent } from "../blueprint/agents.ts";
import type { Blueprint } from "../blueprint/types.ts";
import type { Catalogue } from "../catalogue/index.ts";
import { Mistake } from "../cli/types.ts";
import { cap, cut, lead, slug, uniq } from "../guide/words.ts";
import { caseIn, documentOf, planted, putRight, rulesFrom, sheetOf, laid, type Doubted, type Refused, type Heard } from "./ask.ts";
import { keyOf, piecesOf, settle, type Kept, type Piece, type Settled } from "./bring.ts";
import { rowsOf, sheets, undoubled, unsaid } from "./cases.ts";
import { bookOf, freeName, givenOf, highest, keptOf, openOf, testsOf, untakenOf, writeBase, writeBook } from "./give.ts";
import { induce } from "./induce.ts";
import { judge, UNSETTLED, went } from "./judge.ts";
import { answersIn, document, limitsSaid, sentencesOf, type Claim } from "./patterns.ts";
import { limitsOf, meet } from "./meet.ts";
import { talksOf } from "./talk.ts";
import { against, borne, changed, doubtOf, joined, ordered, stood, wins, type Proof, type Stood } from "./prove.ts";
import { api, every, price, reader, tokensOf, Unread, Waiting, type Send } from "./reader.ts";
import { begin, keyFor, names, Shelf } from "./store.ts";
import type { Case, Found, LearnEvent, OnCase, Opened, Price, Reader, Reading, Sheet, Source, Work } from "./types.ts";

export { misquoted } from "./ask.ts";
export { broughtFor } from "./brought.ts";
export { begin, names, rowOf, Shelf, Moved } from "./store.ts";
/** Over this many dollars a person is asked first. */
export const LARGE = 1;
export const PLAIN = "Plain patterns, with no model: limits of money and time, who has to agree, never and always, lists of decisions";

export interface Who { by: Reader["by"]; name: string; send?: Send }
export const nobody: Who = { by: "patterns", name: PLAIN };
export const byHand = (name = "The coding agent"): Who => ({ by: "by hand", name });
export const withKey = (key: string | undefined, base?: string): Who => ({ by: "api", name: "A model, with the key kept on this machine", send: api(key, base) });
export interface Around { /** Dollars above which a person is asked first; LARGE when nothing is said. */ large?: number; catalogue: Pick<Catalogue, "named" | "platform">; tell?: (e: LearnEvent) => void; signal?: AbortSignal | undefined; staff?: string[] }

/** What stands beside an ordinary word when a product is meant by it: its whole name ("monday.com"), or being worked in, and no number, street or day after it. */
export function asProduct(name: string, s: string): boolean {
  const word = name.replace(/\.\w+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), cap = `${word[0]!.toUpperCase()}${word.slice(1)}`, tail = /\.\w+$/.exec(name)?.[0];
  if (tail && s.toLowerCase().includes(name.toLowerCase())) return true;
  if (new RegExp(`(?<![\\p{L}\\p{N}])${cap} (?:app|account|tool|system|software|login|dashboard|workspace|ticket|inbox|record|project|integration|api)s?(?![\\p{L}])`, "u").test(s)) return true;
  return new RegExp(`(?<![\\p{L}])(?:in|into|via|through|using|uses?|used|inside|log(?:ged)? (?:in to|into)) (?:our |the )?${cap}(?=$|[.;:)!?]|, (?!\\p{Lu}|\\d)| (?!\\p{Lu}|\\d|of\\b|morning|afternoon|evening|night|to\\b(?= \\p{Lu})))`, "u").test(s);
}

/** The piece of work on one reading. One for each reading in a process, so that files, decisions and the run meet in one place. */
export class Learner {
  readonly shelf: Shelf; readonly root: string; #at: Around; #r: Reading; #read = new Map<string, { sum: string; pieces: Piece[] }>(); #busy: Promise<Reading> | undefined; #more = false;
  constructor(root: string, name: string, at: Around) { this.root = root; this.shelf = new Shelf(root, name); this.#at = at; this.#r = this.shelf.made(); }
  get busy(): boolean { return !!this.#busy; }
  #tell(e: LearnEvent): void { this.#at.tell?.(e); }
  #keep(): void { this.shelf.keep(this.#r); }
  /** As another process may have left it, where this one is not at work on it. */
  #fresh(): void { if (!this.#busy) this.#r = this.shelf.made(); }

  // ---- files
  async #pieces(name: string, data: Uint8Array): Promise<Piece[]> { const sum = createHash("sha256").update(data).digest("hex"), had = this.#read.get(name); if (had?.sum === sum) return had.pieces; const pieces = await piecesOf({ name, data }); this.#read.set(name, { sum, pieces }); return pieces; }
  #kept(): Kept { const said = this.shelf.said(); return new Map(this.#r.sources.map((s) => { const how = said[s.id], held = how?.held ?? (s.state === "read" ? s.held : undefined); return [keyOf(s), { id: s.id, ...(how?.kind ? { kind: how.kind } : {}), ...(how?.speakers ? { speakers: how.speakers } : {}), ...(held === undefined ? {} : { held }) }]; })); }
  /** Takes a file in. It is known what it is at once; reading it comes after. */
  async add(name: string, data: Uint8Array): Promise<Source[]> {
    this.shelf.put(name, data); const pieces = await this.#pieces(name, data); this.#fresh();
    const kept = this.#kept(), got = settle(pieces, kept, { staff: this.#at.staff ?? [] }), out: Source[] = [];
    for (const { source: s, opened } of got) { this.shelf.keepText(opened); const { held: _, ...fresh } = s, i = this.#r.sources.findIndex((x) => x.id === s.id); if (i < 0) this.#r.sources.push(fresh); else this.#r.sources[i] = fresh; out.push(fresh); }
    this.#more = true; this.#keep(); for (const source of out) this.#tell({ type: "source", reading: this.#r.name, source }); return out;
  }

  /** Reads what is there. Called again while it is at work, it goes round once more at the end. */
  read(who: Who = nobody, o: { yes?: boolean } = {}): Promise<Reading> {
    this.#more = true; return (this.#busy ??= (async () => { const done = this.shelf.hold(); try { this.#r = this.shelf.made(); let r = this.#r; while (this.#more) { this.#more = false; r = await this.#once(who, !!o.yes); if (r.state === "waiting") break; } return r; } finally { this.#busy = undefined; done(); } })());
  }

  async #texts(): Promise<Settled[]> {
    const order = new Map(this.#r.sources.map((s, i) => [s.file, i])), files = this.shelf.files().sort((a, b) => (order.get(a.name) ?? 1e9) - (order.get(b.name) ?? 1e9)), pieces: Piece[] = []; for (const f of files) pieces.push(...(await this.#pieces(f.name, f.data)));
    return settle(pieces, this.#kept(), { staff: this.#at.staff ?? [] });
  }
  #source(id: string, how: Partial<Source>): void { const i = this.#r.sources.findIndex((s) => s.id === id); if (i < 0) return; this.#r.sources[i] = { ...this.#r.sources[i]!, ...how }; this.#tell({ type: "source", reading: this.#r.name, source: this.#r.sources[i]! }); }

  async #once(who: Who, yes: boolean): Promise<Reading> {
    const r = this.#r, name = r.name, part = (p: Extract<LearnEvent, { type: "learn" }>["part"], state: "running" | "done" | "failed", more: { done?: number; of?: number; says?: string } = {}) => this.#tell({ type: "learn", reading: name, part: p, state, ...more });
    r.state = "running"; this.#keep(); let step: Parameters<typeof part>[0] = "reading"; part("reading", "running", { done: 0, of: r.sources.length });
    try {
      const all = await this.#texts(), was = new Map(r.sources.map((s) => [s.id, s])), late = r.sources.filter((s) => !all.some((x) => x.source.id === s.id));
      // A line that gives orders to a machine is a line nobody said: nothing is found in it, and no model is sent it.
      const good = all.filter((s) => s.source.state !== "failed"), clean = new Map<string, Opened>();
      for (const s of all) { const bad = s.opened.lines.filter(planted); this.shelf.keepText(s.opened); clean.set(s.source.id, bad.length ? { ...s.opened, lines: s.opened.lines.filter((l) => !bad.includes(l)) } : s.opened); if (bad.length) s.source.says = `${bad.length === 1 ? "One line gives" : `${bad.length} lines give`} orders to a machine (${bad.slice(0, 3).map((l) => l.at || "with no place").join(", ")}). Nothing was taken from ${bad.length === 1 ? "it" : "them"}.`; }
      r.sources = [...all.map((s) => ({ ...s.source, state: s.source.state === "failed" ? "failed" as const : was.get(s.source.id)?.state === "read" ? "read" as const : "waiting" as const })), ...(this.#more ? late : [])];
      if (!good.length) { r.state = r.sources.length ? "failed" : "waiting"; this.#keep(); part("reading", r.sources.length ? "failed" : "done", { says: r.sources.length ? "None of the files could be read" : "No files yet" }); return r; }
      const isTalk = (s: Settled) => s.opened.lines.some((l) => l.kind === "turn"), listed = (plain: boolean) => new Map(good.filter((s) => s.columns && !isTalk(s)).flatMap((s) => { const t = rowsOf(s, plain); return t ? [[s, t] as const] : []; })), rows = listed(true), talks = good.filter(isTalk), docs = good.filter((s) => !isTalk(s) && !rows.has(s)), text = (s: Settled) => ({ source: s.source, opened: s.opened }), pure = (s: Settled) => ({ source: s.source, opened: clean.get(s.source.id)! });

      let by = who, dear: Price | undefined, why = "";
      if (who.by !== "patterns") { const p = priceOf(docs.map(text), talks.map(text), who.name); if (who.by === "api" && p.cost > (this.#at.large ?? LARGE) && !yes && this.shelf.now().open.find((o) => o.id === "price")?.answer !== GO) { dear = p; by = nobody; } else if (p.cost && who.by === "api") part("reading", "running", { done: 0, of: good.length, says: `About ${dollars(p.cost)} to read all of it` }); }
      const run = async (w: Who) => {
        const lists = w.by === "patterns" ? rows : listed(false), model = w.by === "patterns" ? undefined : reader(w.by, w.name, this.shelf, w.send ?? (async () => { throw new Unread("there is nobody to ask"); }), this.#at.signal ? { signal: this.#at.signal } : {});
        try { return { model, ...(await (model ? this.#withModel(model, docs.map(text), talks.map(text), [...lists.values()], [...lists.keys()].map(text), part, clean, r.sources) : this.#plain(docs.map(pure), talks.map(pure), [...rows.values()], part))) }; }
        finally { if (model) r.used = model.used(); }
      };
      let got: Awaited<ReturnType<typeof run>>;
      try { got = await run(by); }
      catch (e) { if (!(e instanceof Unread) || by.by !== "api") throw e; why = cap(`${e.message}, so only plain patterns were looked for.`); part("reading", "running", { says: why }); by = nobody; r.sources = r.sources.map((s) => (s.state === "failed" && was.has(s.id) && all.find((x) => x.source.id === s.id)?.source.state !== "failed" ? { ...s, state: "waiting" } : s)); got = await run(by); }
      r.reader = { by: by.by, name: why ? `${why} ${PLAIN}` : by.name }; if (by.by === "patterns" && !why) r.used = [];

      step = "rules"; part("rules", "running"); const cases = got.cases.map((c) => borne(c, clean)); r.cases = cases; r.sheet = got.sheet;
      const proof: Proof = { sheet: got.sheet, cases, texts: clean, sources: r.sources, said: limitsSaid(talks.filter((s) => !s.source.held).map(pure)) };
      const back = cases.filter((c) => c.held).length; step = "testing"; part("rules", "done"); part("testing", "running", back ? { says: `Trying each rule on ${back} ${back === 1 ? "case" : "cases"} that ${back === 1 ? "was" : "were"} kept back` } : { says: "Too few cases to keep any back" });
      const claims = [...got.claims, ...this.#platforms([...docs, ...talks].map(pure))], held = claims.map((c) => ({ c, s: stood(c, proof) })), { all: stands, torn } = wins(against(ordered(joined(changed(held.flatMap((x) => x.s ?? []), proof), proof), proof), proof), proof);
      // Whatever the reader offered is a finding by now, or inside one, or it is told here with why not.
      const seen = new Set(stands.flatMap(function inside(s: Stood): Claim[] { return [s.claim, ...(s.other ? [s.other] : []), ...(s.also ?? []).flatMap(inside)]; }));
      const refused: Refused[] = [...got.untaken, ...held.filter((x) => x.c.offered && !seen.has(x.c)).map((x) => ({ claim: x.c, why: doubtOf(x.c, proof) ?? "nothing in the files bears it out", by: "code" as const }))], before = this.shelf.now().untaken ?? [];
      const said = new Map(this.shelf.now().found.map((f) => [f.id, f.decided])), had = this.shelf.made().found.map((f): Found => ({ ...f, ...(said.get(f.id) ? { decided: said.get(f.id)! } : {}) })); r.found = [...givenOf(stands, { sheet: got.sheet, title: r.title, sources: r.sources, had: had.filter((f) => f.kind !== "test"), asked: r.asked, above: highest(before) })];
      r.untaken = untakenOf(refused, { sheet: got.sheet, title: r.title, cases, had: before, above: highest([...r.found, ...had]) }).map(({ decided: _, ...u }) => u); if (!r.untaken.length) delete r.untaken;
      part("testing", "done"); step = "tests"; part("tests", "running");
      const tests = testsOf({ cases, sheet: got.sheet, sources: r.sources }, clean); r.found.push(...tests, ...had.filter((f) => f.kind === "test" && f.decided && !tests.some((t) => t.id === f.id)));
      // As the reader found it. What people decided is laid over it by the shelf.
      r.found = r.found.map(({ decided: _, ...f }) => f);
      r.found.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
      r.open = openOf({ found: r.found, sources: r.sources, sheet: got.sheet }, clean, [...torn.sort((a, b) => b.of - a.of).slice(0, 2).map((t) => ({ says: `Which comes first: “${t.a.claim.says}” or “${t.b.claim.says}”?`, why: `Both speak of the same ${t.of} cases. ${t.went[0]} ended as the first says and ${t.went[1]} as the second.`, choices: [t.a.claim.says, t.b.claim.says] })), ...got.open]); if (dear) r.open.unshift({ id: "price", says: `Let a model read all of it, for about ${dollars(dear.cost)}?`, why: `So far only plain patterns were looked for. A model finds far more. It would be asked ${dear.calls} times.`, choices: [GO, "No, this is enough"] });
      r.sources = r.sources.map((s) => (s.state === "waiting" && all.some((x) => x.source.id === s.id) ? { ...s, state: "read" } : s)); r.state = "done"; this.#keep();
      const now = this.shelf.now(); for (const found of now.found) this.#tell({ type: "found", reading: name, found }); part("tests", "done"); return r;
    } catch (e) {
      if (e instanceof Waiting) { r.state = "waiting"; this.#keep(); part("reading", "running", { says: `${e.work.length} ${e.work.length === 1 ? "piece waits" : "pieces wait"} for ${who.name.toLowerCase()} to read` }); return r; }
      r.state = "failed"; this.#keep(); part(step, "failed", { says: e instanceof Unread || e instanceof Mistake ? cap(e.message) : (e as Error).name === "AbortError" ? "It was stopped" : "Something went wrong while it was read" }); throw e;
    }
  }

  // ---- with no model
  async #plain(docs: Text[], talks: Text[], tables: Rows[], part: Part): Promise<Got> {
    const of = docs.length + talks.length + tables.length, made: Case[] = [], claims: Claim[] = []; let done = 0;
    for (const d of docs) { this.#source(d.source.id, { state: "reading" }); claims.push(...document(d)); this.#source(d.source.id, { state: "read" }); part("reading", "running", { done: ++done, of }); }
    await new Promise((r) => setImmediate(r)); const heard = talksOf(talks); for (const [i, c] of heard.cases.entries()) { made.push(c); this.#source(talks[i]!.source.id, { state: "read" }); this.#tell({ type: "case", reading: this.#r.name, case: c }); part("reading", "running", { done: ++done, of }); if (done % 20 === 0) await new Promise((r) => setImmediate(r)); }
    for (const t of tables) { made.push(...t.cases); done++; } part("reading", "done", { done, of });
    const sheet = sheets(heard.sheet, ...tables.map((t) => t.sheet)), met = meet(claims, docs, sheet, made.filter((c) => !c.held)), said = both(numbers(limitsSaid(talks.filter((t) => !t.source.held))), limitsOf(met, sheet)), seen = induce(made.filter((c) => !c.held && !c.aside), sheet, said);
    for (const x of seen) met.push({ kind: "rule", says: spoken(x.when, x.then, sheet, x.rest), written: [], done: [], when: x.when, then: x.then, rivals: x.rivals, ...(x.rest ? { rest: true as const } : {}) });
    return { sheet, cases: made, claims: [...met, ...answersIn(talks)], open: [], untaken: [] };
  }

  // ---- with a model
  async #withModel(m: Reader, docs: Text[], talks: Text[], tables: Rows[], tableTexts: Text[], part: Part, clean: Map<string, Opened>, sources: Source[]): Promise<Got> {
    const of = docs.length + talks.length + tables.length, open = talks.filter((t) => !t.source.held), sample = spread(open, 14), key = keyFor("sheet", m.by, [...docs, ...sample, ...tableTexts].map((t) => laid(t))); let done = 0;
    let top = this.shelf.answer(key) as Awaited<ReturnType<typeof sheetOf>> | undefined;
    if (!top) { const had = this.#r.reader.by !== "patterns" ? this.#r.sheet : undefined; top = await sheetOf(m, [...docs, ...tableTexts.map((t) => ({ ...t, opened: { ...t.opened, lines: t.opened.lines.slice(0, 25) } }))], sample, had, tables.length ? sheets(...tables.map((t) => t.sheet)) : undefined); this.shelf.keepAnswer(key, top); }
    const cols = tables.length ? sheets(...tables.map((t) => t.sheet)) : undefined, sheet = sheets(cols ? undoubled(top.sheet, cols) : top.sheet, cols), lost = (e: Error, t: Text): undefined => { if (!(e instanceof Unread) || /key was refused|could not be reached|asked too much/.test(e.message)) throw e; this.#source(t.source.id, { state: "failed", says: `${cap(e.message)}.` }); return undefined; };
    const on = (t: Text) => this.#source(t.source.id, { state: "reading" }), off = (t: Text) => { this.#source(t.source.id, { state: "read" }); part("reading", "running", { done: ++done, of }); };
    // Both are asked together, so that work for the coding agent is handed out in one go.
    const waiting: Work[] = [], hold = <T>(p: Promise<T>) => p.catch((e) => { if (e instanceof Waiting) { waiting.push(...e.work); return undefined; } throw e; });
    const [said, heard] = await Promise.all([hold(every(docs, async (d) => { on(d); const c = await documentOf(m, d, sheet); off(d); return c; }, lost)), hold(every(talks, async (t) => { on(t); const c = await caseIn(m, t, sheet); off(t); this.#tell({ type: "case", reading: this.#r.name, case: c.made }); return c; }, lost))]);
    if (waiting.length) throw new Waiting(waiting);
    part("reading", "done", { done: of, of }); part("cases", "running"); const read = (heard ?? []).filter((x) => !!x), made = unsaid([...read.map((x) => x.made), ...tables.flatMap((t) => t.cases)].map((c) => borne(c, clean)), sheet), open_ = made.filter((c) => !c.held), usable = open_.filter((c) => !c.aside), every_ = open_.filter((c) => !c.aside || c.aside === UNSETTLED);
    const written = (said ?? []).flatMap((x) => x ?? []), limits = numbers(limitsSaid(open)), all = induce(usable, sheet, limits), seen = every_.length === usable.length ? all : [...all.filter((x) => x.then.end !== undefined), ...induce(every_.map((c) => ({ ...c, aside: "" })), sheet, limits).filter((x) => x.then.step !== undefined)];
    const kept = new Set(talks.filter((t) => t.source.held).map((t) => t.source.id)), answers: Heard[] = read.filter((x) => !kept.has(x.made.source)).flatMap((x) => x.answers);
    const more = usable.length >= 3 ? await rulesFrom(m, sheet, written, seen, every_, answers) : { claims: [], open: [] };
    // What cannot be taken as it was offered goes back once, with why. What then still does not hold is told and not dropped.
    const proof: Proof = { sheet, cases: made, texts: clean, sources, said: {} }, doubt = (c: Claim) => (c.offered ? doubtOf(c, proof) : undefined), good: Claim[] = [], doubted: Doubted[] = []; for (const c of [...written, ...more.claims]) { const why = doubt(c); if (why) doubted.push({ claim: c, why }); else good.push(c); }
    const again = doubted.length ? await putRight(m, sheet, doubted, every_, doubt) : { claims: [], untaken: [] }; part("cases", "done");
    const claims: Claim[] = [...good, ...again.claims]; if (top.job && !claims.some((c) => c.kind === "job")) claims.unshift({ kind: "job", says: top.job, written: this.#firstLine(docs), done: this.#firstLine(talks) });
    return { sheet, cases: made, claims: [...claims, ...stepsOf(sheet, every_)], open: more.open, untaken: again.untaken };
  }
  #firstLine(l: Text[]) { return l.slice(0, 3).flatMap((t) => { const x = t.opened.lines.find((x) => x.at && x.kind !== "columns" && x.who !== "customer" && x.words.split(" ").length > 3 && !planted(x)); return x ? [{ source: t.source.id, at: x.at, words: sentencesOf(x.words)[0] ?? x.words }] : []; }); }

  /** Products the files name, by the names people use. Said by staff or written down: a customer's own bank is nothing to the agent. */
  #platforms(texts: Text[]): Claim[] {
    const out = new Map<string, Claim>(), plain = new Map<string, boolean>();
    // A name that is an ordinary word as well (Unit, Front, Monday) is one the catalogue does not take for a product in small letters.
    const ordinary = (name: string) => { const had = plain.get(name); if (had !== undefined) return had; const is = !name.includes(" ") && !this.#at.catalogue.named(`so ${name.toLowerCase().replace(/\.\w+$/, "")} thing`).length; plain.set(name, is); return is; };
    for (const { source, opened } of texts) for (const l of opened.lines) {
      if (!l.at || l.who === "customer" || l.who === "unknown" || !/[A-Z]/.test(l.words.slice(1))) continue;
      for (const s of sentencesOf(l.words)) for (const n of this.#at.catalogue.named(s)) {
        const last = n.name.split(" ").pop()!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), said = new RegExp(`(?<![\\p{L}])${last}`, "u").test(s) || /\b(in|on|through|via|using|from)\b/.test(s); if (!said || (l.kind === "turn" && !/\b(in|on|through|via|using|from|with|by) (?:the |our |my )?[A-Z]/.test(s))) continue;
        if (ordinary(n.name) && !asProduct(n.name, s)) continue;
        const c = out.get(n.platform) ?? { kind: "platform" as const, says: `${n.name} is used.`, written: [], done: [], platform: n.platform }; (l.kind === "turn" ? c.done : c.written).push({ source: source.id, at: l.at, words: s }); out.set(n.platform, c);
      }
    }
    // One word in one call may be anything. A document, or two calls, may be believed.
    return [...out.values()].filter((c) => c.written.length || uniq(c.done, (p) => p.source).length > 1).map((c) => ({ ...c, says: `${c.says.replace(/ is used\.$/, "")} is used: ${lead(cut((c.written[0] ?? c.done[0])!.words.replace(/[.\s]+$/, ""), 160))}.`, written: uniq(c.written, (p) => `${p.source}${p.at}`).slice(0, 12), done: uniq(c.done, (p) => p.source).slice(0, 12) }));
  }

  // ---- one finding on one case
  tryOn(found: string, on: string): OnCase | undefined {
    const r = this.shelf.now(), f = r.found.find((x) => x.id === found), c = r.cases.find((x) => x.id === on) ?? r.cases.find((x) => x.source === on); if (!f || !c || !r.sheet) return undefined;
    const end = r.sheet.ends.find((e) => e.id === c.end)?.says ?? c.end, then = f.tells?.then, when = f.gives.rule ? f.gives.rule.when : f.tells?.when, said = then && [then.end ?? then.step].flat().map((x) => r.sheet!.ends.find((e) => e.id === x)?.says ?? r.sheet!.steps.find((e) => e.id === x)?.says ?? String(x)).join(" or ");
    if (!then) { const line = [...f.done, ...f.otherwise].some((p) => p.source === c.source); return { is: line ? "applies" : null, saw: c.facts, would: f.says, did: end, same: line ? f.done.some((p) => p.source === c.source) : null }; }
    const j = judge(when, r.sheet), is = typeof j === "string" ? null : j.on(c); return { is: is === null ? null : is ? "applies" : "not", saw: c.facts, would: is === false ? "Nothing: it does not apply here" : then.not ? `Not: ${lead(said!)}` : said!, did: end, same: is ? went(then, c) : null };
  }

  // ---- an agent
  /** Makes the agent of what was kept, once. Asked again, it gives the one that was made. */
  agent(known: Parameters<typeof bookOf>[2]): string {
    if (this.#busy) throw new Mistake("It is still being read. Make the agent when that is done."); this.#fresh(); const r = this.shelf.now(); if (r.agent && agentsIn(this.root).includes(r.agent)) return r.agent;
    const kept = keptOf(r); if (!kept.length) throw new Mistake("Nothing is kept yet. Keep what the agent should go by first.");
    const base = slug(r.title).slice(0, 44).replace(/-+$/, ""), taken = new Set(agentsIn(this.root)), name = freeName(this.root, AGENT_NAME.test(base) ? base : "agent", (n) => taken.has(n)), book = bookOf(r, name, known), job = kept.find((f) => f.kind === "job")?.says ?? firstOf(r.asked) ?? r.title;
    if (book) writeBook(this.root, book.book); const answers = writeBase(this.root, r, name);
    makeAgent(this.root, name, { patchbay: 1, title: r.title, job, asked: askedOf(r, job), instructions: "", model: { id: "claude-opus-5-6", through: "anthropic" }, starts: [], platforms: [], tools: [], ...(answers ? { knowledge: [{ base: answers, when: "Questions people ask again and again" }] } : {}), rules: { ask: {}, ...(book ? { books: [name] } : {}) }, fronts: [], host: { id: "docker" }, tests: [] } as unknown as Partial<Blueprint>, "page");
    this.#r.agent = name; this.#keep(); return name;
  }
}
const GO = "Yes, go on", dollars = (n: number) => (n < 0.01 ? "one cent" : `${n.toFixed(2)} dollars`), ORDER: Found["kind"][] = ["job", "rule", "never", "person", "step", "answer", "word", "manner", "platform", "setting", "test"];
type Text = { source: Source; opened: Opened }; type Rows = { cases: Case[]; sheet: Sheet }; type Part = (p: Extract<LearnEvent, { type: "learn" }>["part"], state: "running" | "done" | "failed", more?: { done?: number; of?: number; says?: string }) => void;
interface Got { sheet: Sheet; cases: Case[]; claims: Claim[]; open: { says: string; why: string; choices: string[] }[]; untaken: Refused[] }
const numbers = (s: ReturnType<typeof limitsSaid>) => Object.fromEntries(Object.entries(s).map(([k, l]) => [k, l.map((x) => x.n)]));
const firstOf = (s?: string) => (s ? sentencesOf(s)[0] : undefined);
/** Some of them, from the whole length of the list. */
const spread = <T>(l: T[], n: number): T[] => (l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]!));
/** A condition as a sentence, for a reader who has no model to word it. */
const both = (a: Record<string, number[]>, b: Record<string, number[]>) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, [...(a[k] ?? []), ...(b[k] ?? [])]]));
/** A condition in words: "bill total is over 5000 and there is no photo". */
function inPlain(when: string, sheet: Sheet): string {
  const about = (k: string) => lead((sheet.facts[k]?.about ?? k.replace(/_/g, " ")).replace(/[.:].*$/, "").replace(/,(?! in per cent).*$/, "")), so = (k: string, not: boolean) => { const w = about(k).replace(/^whether /i, ""), f = w === about(k) ? `${w} is so` : w; return !not ? f : /\bthere is an? /.test(f) ? f.replace(/\bthere is an? /, "there is no ") : f.replace(/\b(is|are|has|have|was|were)\b/, "$1 not"); };
  return when.split(" and ").map((p) => {
    const bare = /^(not )?(\w+)$/.exec(p), m = /^(\w+) (>=|<=|>|<|==|!=|in) (.+)$/.exec(p); if (bare && sheet.facts[bare[2]!]?.type === "yes/no") return so(bare[2]!, !!bare[1]); if (!m) return p;
    const [, k = "", op = "", v = ""] = m, value = v.replace(/^\[|\]$/g, "").replace(/"/g, "").replace(/, /g, " or ").replace(/_/g, " "), apart = /^how far (.+) is above (.+), in per cent$/i.exec(about(k)); if (apart) return `${apart[1]} is ${op[0] === ">" ? "more than" : "at most"} ${value}% above ${apart[2]}`;
    return `${k === "wanted" ? "what was asked for" : about(k)} ${({ ">": "is over", ">=": "is at least", "<": "is under", "<=": "is at most", "!=": "is not" } as Record<string, string>)[op] ?? "is"} ${value}`;
  }).join(" and ");
}
const spoken = (when: string, then: { end?: string; step?: string }, sheet: Sheet, rest = false) => `${rest ? "In all other cases" : `When ${inPlain(when, sheet)}`}: ${lead(sheet.ends.find((e) => e.id === then.end)?.says ?? sheet.steps.find((e) => e.id === then.step)?.says ?? then.end ?? then.step ?? "")}.`;
/** Steps seen in enough of the calls, in the order they usually come. */
function stepsOf(sheet: Sheet, cases: Case[]): Claim[] {
  const n = cases.filter((c) => c.did.length).length; if (n < 2) return [];
  return sheet.steps.map((s) => ({ s, at: cases.flatMap((c) => { const i = c.did.findIndex((d) => d.step === s.id); return i < 0 ? [] : [{ c, place: i / Math.max(1, c.did.length - 1) }]; }) })).filter((x) => x.at.length >= Math.max(2, n * 0.25)).sort((a, b) => mean(a.at.map((x) => x.place)) - mean(b.at.map((x) => x.place)))
    .map(({ s, at }, place) => ({ kind: "step" as const, says: cap(s.says), written: [], done: at.map(({ c }) => c.did.find((d) => d.step === s.id)!.at), place }));
}
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
/** What the agent was asked to be, with the questions a person answered put to it as said. */
const askedOf = (r: Reading, job: string) => [r.asked?.trim() || job, ...r.open.filter((o) => o.answer && o.id !== "price").map((o) => `${o.says.replace(/\?$/, "")}: ${o.answer}`)].join("\n");
export function priceOf(docs: Text[], talks: Text[], by: string): Price {
  const open = talks.filter((t) => !t.source.held), size = (t: Text) => tokensOf(laid(t)), parts = (d: Text) => { const n = d.opened.lines.reduce((n, l) => n + l.words.length + 12, 0), k = Math.ceil(n / 22_000); return Array.from({ length: k }, () => ({ hard: "find" as const, tokens: tokensOf("x".repeat(Math.round(n / k))) + 3000 })); };
  return price([{ hard: "find", tokens: Math.min(80_000, docs.reduce((n, d) => n + size(d), 0)) + spread(open, 14).reduce((n, t) => n + size(t), 0) }, ...docs.flatMap(parts), ...talks.map((t) => ({ hard: "read" as const, tokens: size(t) + 3500 })), ...(open.length >= 3 ? [{ hard: "find" as const, tokens: 4000 + open.length * 220 }, { hard: "find" as const, tokens: 6000 }] : [])], by);
}

/** For the coding agent: takes the answer to a piece of work, and says what does not fit it. */
export { misfit } from "./reader.ts";
export const readBytes = (path: string): Uint8Array => { if (!existsSync(path)) throw new Mistake(`There is no file ${path}`); return new Uint8Array(readFileSync(path)); };

/** One learner for each reading in this process: the page's routes and a command run from the page meet in it. */
const learners = new Map<string, Learner>();
export function learnerOf(root: string, name: string, at: Around): Learner { const key = `${root}\n${name}`; let l = learners.get(key); if (!l) learners.set(key, (l = new Learner(root, name, at))); return l; }
/** Whoever can read with no person or coding agent: a model where a key is kept here, or else nobody. */
export async function whoCan(models: { keyFor(who: "anthropic"): Promise<string | undefined> }, env: NodeJS.ProcessEnv = process.env): Promise<Who> { const key = await models.keyFor("anthropic").catch(() => undefined); return key || env.ANTHROPIC_AUTH_TOKEN ? withKey(key) : nobody; }
export const GO_ON = GO;
