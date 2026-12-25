// How well the search finds what is asked, on questions written from the documents alone by somebody who had not seen it.
//
//   node test/knowledge/score/measure.ts <questions.json> [--out <details.json>]
//
// A question: { base, question, answeredBy: { file, words } | null, kind }. The bases are those in examples/*/knowledge as they
// were when the questions were written, whatever has been changed in them since. They are read anew, and each question is asked as an agent's look_up asks it. What is counted was settled before the first run:
// - A piece is right when it is of the named file and holds the named words, whatever the marks, spaces and capitals between
//   them. Where no one piece holds them all, those that hold at least half of their runs of three words are right.
// - "first" and "first three": where the first right piece stands among those given. One that is not given is not found.
// - "not here": the search says that the base does not say. "In part" is not that, and is counted by itself.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileOf, askBase, buildAt, insideOf } from "../../../src/knowledge/work.ts";

interface Question { base: string; question: string; answeredBy: { file: string; words: string } | null; kind: string }
interface Row { i: number; base: string; kind: string; question: string; answered: boolean; how: string; found: string; /** Where the first right piece stands, from 1; 0 where it is not given. */ place: number; right: string[]; given: { id: string; quote?: string }[] }
/** The commit whose examples the questions were written from. */
const DOCS = "3ba1ac8";
const REPO = join(import.meta.dirname, "../../.."), [from, , to] = process.argv.slice(2);
if (!from) { console.error("node test/knowledge/score/measure.ts <questions.json> [--out <details.json>]"); process.exit(2); }
const all = JSON.parse(readFileSync(from, "utf8")) as Question[];
const tokens = (s: string) => s.normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [], runs = (t: string[]) => new Set(t.length < 3 ? [t.join(" ")] : t.slice(2).map((_, i) => t.slice(i, i + 3).join(" ")));

const root = mkdtempSync(join(tmpdir(), "patchbay-score-"));
try {
  mkdirSync(join(root, "knowledge")); mkdirSync(join(root, "then"));
  execFileSync("tar", ["-x", "-C", join(root, "then")], { input: execFileSync("git", ["-C", REPO, "archive", DOCS, "examples"], { maxBuffer: 1e9 }) });
  for (const x of readdirSync(join(root, "then/examples"))) { const at = join(root, "then/examples", x, "knowledge"); if (existsSync(at)) cpSync(at, join(root, "knowledge"), { recursive: true }); }
  const names = readdirSync(join(root, "knowledge")).sort(), held = new Map<string, { id: string; doc: string; text: string[] }[]>(); let pieces = 0;
  for (const n of names) { await buildAt(root, n, {}); const { docs, pieces: ps } = await insideOf(fileOf(root, n)), of = new Map(docs.map((d) => [d.id, d])); pieces += ps.length; held.set(n, ps.map((p) => ({ id: p.id, doc: p.doc, text: tokens([of.get(p.doc)!.title, ...p.heads, p.text].join("\n")) }))); }

  const rows: Row[] = [];
  for (const [i, q] of all.entries()) {
    const base = names.find((n) => n === q.base) ?? names.find((n) => q.base.endsWith(`/${n}`)); if (!base) throw new Error(`question ${i}: there is no base ${q.base}`);
    let right: string[] = [], how = "none";
    if (q.answeredBy) {
      const file = q.answeredBy.file.split("/").at(-1)!, own = held.get(base)!.filter((p) => p.doc.split("/").at(-1) === file), want = tokens(q.answeredBy.words), line = ` ${want.join(" ")} `, parts = runs(want);
      if (!own.length) throw new Error(`question ${i}: ${base} has no file ${file}`);
      right = own.filter((p) => ` ${p.text.join(" ")} `.includes(line)).map((p) => p.id); how = "whole";
      if (!right.length) { how = "half"; right = own.filter((p) => { const has = runs(p.text); return [...parts].filter((r) => has.has(r)).length * 2 >= parts.size; }).map((p) => p.id); }
      if (!right.length) how = "nowhere";
    }
    const got = await askBase(root, base, { ask: q.question }), place = got.pieces.findIndex((p) => right.includes(p.id)) + 1;
    rows.push({ i, base, kind: q.kind, question: q.question, answered: !!q.answeredBy, how, found: got.found, place, right, given: got.pieces.map((p) => ({ id: p.id, quote: p.quote })) });
  }
  const tell = (what: string, of: Row[]) => {
    const yes = of.filter((r) => r.answered), no = of.filter((r) => !r.answered), n = (l: unknown[]) => l.length;
    console.log(`${what}: ${[...(yes.length ? [`first ${n(yes.filter((r) => r.place === 1))} of ${n(yes)}`, `first three ${n(yes.filter((r) => r.place > 0 && r.place <= 3))} of ${n(yes)}`, `wrongly "not here" ${n(yes.filter((r) => r.found === "no"))}`] : []), ...(no.length ? [`rightly "not here" ${n(no.filter((r) => r.found === "no"))} of ${n(no)} (in part ${n(no.filter((r) => r.found === "partly"))}, as if it were there ${n(no.filter((r) => r.found === "yes"))})`] : [])].join(", ")}`);
  };
  const git = (...a: string[]) => execFileSync("git", ["-C", REPO, ...a], { encoding: "utf8" }).trim();
  console.log(`${new Date().toISOString().slice(0, 10)}, commit ${git("rev-parse", "--short", "HEAD")}${git("status", "--short", "src/knowledge") ? " with changes to src/knowledge that are not committed" : ""}, documents of ${DOCS}, by words alone, ${names.length} bases, ${pieces} pieces, ${all.length} questions`);
  tell("all", rows); for (const b of names) tell(`  ${b}`, rows.filter((r) => r.base === b)); for (const k of [...new Set(rows.map((r) => r.kind))].sort()) tell(`  kind ${k}`, rows.filter((r) => r.kind === k));
  console.log(`passages: in one piece ${rows.filter((r) => r.how === "whole").length}, over several ${rows.filter((r) => r.how === "half").length}, in none ${rows.filter((r) => r.how === "nowhere").length}`);
  if (to) writeFileSync(to, JSON.stringify(rows, null, 1));
} finally { rmSync(root, { recursive: true, force: true }); }
