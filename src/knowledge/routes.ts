// Knowledge bases over HTTP, for the page: each base with what its last reading found, changes to it, its files, its agreed
// answers, reading it again and asking it. What a base says is open here to the owner of this Patchbay and to nobody else.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { stringify } from "yaml";
import { changeText } from "../blueprint/file.ts";
import { hereFor } from "../cli/engine.ts";
import { Mistake } from "../cli/types.ts";
import { nowhere, Refusal, type Ask, type Route, type World } from "../server/route.ts";
import { readAnswers, type Agreed } from "./answers.ts";
import { baseDir, baseNames, basePath, isBaseName, newBase, openBase, ownPath, readBase, revisionOfBase, save, standing, type BaseFile } from "./base.ts";
import { readIt } from "./commands.ts";
import { reportAt } from "./kept.ts";
import { decode, Unreadable } from "./read/index.ts";
import type { Base, Built, From } from "./types.ts";
import { askBase, filesOf, under } from "./work.ts";

const open = (w: World, name: string): BaseFile => { const f = openBase(w.root, name); if (!f) throw nowhere(`There is no knowledge base "${name}"`, ["patchbay kb list"]); return f; };
type Row = Base & { revision: string; stands: string; built?: Built; faults?: BaseFile["faults"] };
/** A base as the page shows it. To anybody but the owner only what it is called: where pages disagree, what was left out and
 * how its tests went all quote pages that may be kept from them. */
function row(f: BaseFile, owner: boolean): Row {
  const b = f.raw, built = reportAt(f.dir), stands = f.base ? standing(f) : "unread", whole = { ...b, patchbay: 1 as const, name: f.name, title: b.title ?? f.name, about: b.about ?? "", sources: Array.isArray(b.sources) ? b.sources : [], tests: Array.isArray(b.tests) ? b.tests : [], revision: revisionOfBase(f), stands };
  if (owner) return { ...whole, ...(built ? { built } : {}), ...(f.faults.length ? { faults: f.faults } : {}) };
  return { patchbay: 1, name: whole.name, title: whole.title, about: whole.about, sources: whole.sources.map((s) => ({ id: s.id, from: s.from }) as From), tests: [], revision: whole.revision, stands, ...(built ? { built: { base: built.base, at: built.at, documents: built.documents, pieces: built.pieces, bytes: built.bytes, sources: [], left: [], same: [], against: [], odd: [], tests: [], read: built.read, seconds: built.seconds } } : {}) };
}
const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
const wrong = (f: BaseFile) => new Mistake(f.faults.map((x) => x.says).slice(0, 3).join("; "));
/** A file of a base, by its path from the base's folder. Never base.yaml, nothing hidden, and nothing a link leads out to. */
function fileAt(f: BaseFile, path: string): string {
  if (!ownPath(path) || path === "base.yaml" || path.endsWith("/")) throw new Mistake(`"${path}" is not a place for a file in a knowledge base`);
  const at = under(f.dir, path); if (!at) throw new Mistake(`"${path}" leads out of the base's own folder`); return at;
}
const answersOf = (f: BaseFile, id: string) => { const s = f.raw.sources?.find((x) => x.id === id); if (s?.from !== "answers") throw nowhere(`"${f.name}" has no agreed answers called "${id}"`); return { path: s.path, at: fileAt(f, s.path) }; };
const read = (at: string, path: string): Agreed[] => { if (!existsSync(at)) return []; try { return readAnswers(decode(readFileSync(at)), path).answers; } catch (e) { if (e instanceof Unreadable) throw new Mistake(`${path} cannot be read: ${e.message}`); throw e; } };
const csv = (all: string[][]) => all.map((r) => r.map((v) => (/[",\n\r]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)).join(",")).join("\n") + "\n";

/** The answers as they are to be written. The page sends the words alone, so who may have each, and until when, is kept from
 * the file: by its question, by its answer, or by its place where none was added or taken away. */
function kept(sent: unknown, was: Agreed[]): Agreed[] {
  if (!Array.isArray(sent)) throw new Mistake("Send a list of questions with their answers");
  const all = sent.map((x, i) => { const question = String(x?.question ?? "").replace(/\s+/g, " ").trim(), answer = String(x?.answer ?? "").trim(); if (!question || !answer) throw new Mistake(`Number ${i + 1} has no ${question ? "answer" : "question"}`); return { ...x, question, answer, also: (Array.isArray(x.also) ? x.also : []).map((y: unknown) => String(y).replace(/\s+/g, " ").trim()).filter(Boolean) } as Agreed; });
  const left = new Set(was), of = all.map((x) => { const o = was.find((o) => o.question === x.question); if (o) left.delete(o); return o; });
  all.forEach((x, i) => { if (of[i]) return; const o = [...left].find((o) => o.answer === x.answer) ?? (all.length === was.length && left.has(was[i]!) ? was[i] : undefined); if (o) { left.delete(o); of[i] = o; } });
  return all.map((x, i) => { const o = of[i], pick = <K extends "readers" | "until" | "changed" | "link">(k: K) => { const v = k in x ? x[k] : o?.[k]; return v === undefined || v === null || (Array.isArray(v) && !v.length) ? {} : { [k]: v }; }; return { question: x.question, answer: x.answer, also: x.also, ...pick("readers"), ...pick("until"), ...pick("changed"), ...pick("link") } as Agreed; });
}

export const routes: Route[] = [
  { at: "GET /api/knowledge", run: ({ who }, w) => baseNames(w.root).map((n) => row(open(w, n), who.owner)) },
  {
    at: "POST /api/knowledge", run({ body, who }, w) {
      const title = String(body.title ?? "").trim(), name = slug(String(body.name ?? title)) || "base"; if (!title) throw new Mistake("It needs a name.");
      if (!isBaseName(name)) throw new Mistake("Name it with letters and figures"); if (existsSync(basePath(w.root, name))) throw new Refusal(409, `There is a base called ${title} already.`);
      const text = newBase({ name, title, about: String(body.about ?? "").trim(), sources: Array.isArray(body.sources) ? body.sources : [], ...(body.readers ? { readers: body.readers } : {}) }), f = readBase(text, name, baseDir(w.root, name)); if (f.faults.length) throw wrong(f);
      mkdirSync(f.dir, { recursive: true }); save(basePath(w.root, name), text); w.books.stale(); return row(f, who.owner);
    },
  },
  { at: "GET /api/knowledge/:base", run: ({ at, who }, w) => row(open(w, at.base!), who.owner) },
  {
    at: "PATCH /api/knowledge/:base", run({ at, body, who }, w) {
      const f = open(w, at.base!); let text: string; try { text = changeText(f.text, body); } catch (e) { throw new Mistake(`knowledge/${f.name}/base.yaml: ${(e as Error).message}`); }
      let next = readBase(text, f.name, f.dir);
      // A source that is taken away goes out of what each group may see as well, or the rest could not be read.
      const gone = (f.raw.sources ?? []).map((s) => s.id).filter((id) => !next.raw.sources?.some((s) => s.id === id)), readers = next.raw.readers;
      if (gone.length && Array.isArray(readers) && !("readers" in body)) { text = changeText(text, { readers: readers.map((r) => ({ ...r, sources: r.sources.filter((s) => !gone.includes(s.split("/")[0]!)) })).filter((r) => r.sources.length) }); next = readBase(text, f.name, f.dir); }
      if (next.faults.length && !f.faults.length) throw wrong(next);
      save(basePath(w.root, f.name), text); w.books.stale(); return row(next, who.owner);
    },
  },
  {
    // Put aside and not destroyed: papers that were only ever here would be gone for good.
    at: "DELETE /api/knowledge/:base", run({ at }, w) {
      const f = open(w, at.base!), aside = join(w.root, "knowledge", ".deleted"); mkdirSync(aside, { recursive: true }); writeFileSync(join(aside, ".gitignore"), "*\n");
      const to = `${f.name}-${new Date().toISOString().slice(0, 19).replace(/\D/g, "")}`; let n = 1; while (existsSync(join(aside, n > 1 ? `${to}-${n}` : to))) n++;
      const name = n > 1 ? `${to}-${n}` : to; renameSync(f.dir, join(aside, name)); w.books.stale(); return { kept: `knowledge/.deleted/${name}` };
    },
  },
  {
    // It goes on by itself. The event "built" tells how far it is and what came of it, a failure as well.
    at: "POST /api/knowledge/:base/build", apart: "work", async run({ at, body }, w) {
      const f = open(w, at.base!); if (!f.base) throw wrong(f);
      void readIt(await hereFor(w, { caller: "person", signal: w.signal }), f.name, { again: body?.again === true }).catch(() => {}); return {};
    },
  },
  {
    at: "POST /api/knowledge/:base/ask", apart: "look", may: "owner", async run({ at, body }, w) {
      const f = open(w, at.base!), as = [body.as ?? []].flat().map(String).map((x) => x.trim()).filter(Boolean), here = await hereFor(w, { caller: "person", signal: w.signal });
      return askBase(w.root, f.name, { ask: String(body.ask ?? ""), as, read: (call, given, who, o) => here.call(call, given, { ...(who?.email ? { as: who.email } : {}), ...o }) });
    },
  },
  { at: "GET /api/knowledge/:base/files", may: "owner", run: ({ at }, w) => filesOf(open(w, at.base!)) },
  {
    at: "PUT /api/knowledge/:base/files/*path", may: "owner", most: 60_000_000, run({ at, bytes }: Ask, w) {
      const f = open(w, at.base!), to = fileAt(f, at.path!); mkdirSync(dirname(to), { recursive: true }); save(to, bytes); return { path: at.path!, bytes: bytes.length };
    },
  },
  { at: "DELETE /api/knowledge/:base/files/*path", may: "owner", run({ at }, w) { const f = open(w, at.base!), to = fileAt(f, at.path!); if (!filesOf(f).some((x) => x.path === at.path)) throw nowhere(`There is no file ${at.path}`); rmSync(to); return {}; } },
  { at: "GET /api/knowledge/:base/answers/:source", may: "owner", run({ at }, w) { const s = answersOf(open(w, at.base!), at.source!); return read(s.at, s.path); } },
  {
    at: "PUT /api/knowledge/:base/answers/:source", may: "owner", run({ at, bytes }, w) {
      const s = answersOf(open(w, at.base!), at.source!); let sent: unknown; try { sent = JSON.parse(bytes.toString("utf8")); } catch { throw new Mistake("That is not JSON"); }
      const all = kept(sent, read(s.at, s.path)); let text: string;
      if (/\.ya?ml$/i.test(s.path)) text = stringify({ answers: all.map(({ also, ...x }) => ({ ...x, ...(also.length ? { also } : {}) })) }, { lineWidth: 0 });
      else if (/\.csv$/i.test(s.path)) text = csv([["question", "answer", "also", "readers", "until", "changed", "link"], ...all.map((x) => [x.question, x.answer, x.also.join("; "), (x.readers ?? []).join("; "), x.until ?? "", x.changed ?? "", x.link ?? ""])]);
      else throw new Mistake(`These answers are kept in ${s.path}: change them in that file`);
      // Read back before it is saved: what an agent will say is what was sent.
      const back = readAnswers(text, s.path).answers; if (back.length !== all.length || back.some((b, i) => b.answer !== all[i]!.answer || b.question !== all[i]!.question || JSON.stringify(b.readers ?? []) !== JSON.stringify(all[i]!.readers ?? []))) throw new Mistake("One of these cannot be written in that file as it stands");
      mkdirSync(dirname(s.at), { recursive: true }); save(s.at, text); return read(s.at, s.path);
    },
  },
];
