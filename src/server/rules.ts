// Rule books over HTTP.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { agentsIn, openAgent } from "../blueprint/agents.ts";
import { changeText, revisionOf } from "../blueprint/file.ts";
import { clashOf, shelfOfCopies } from "../blueprint/versions.ts";
import { Stale } from "../blueprint/agents.ts";
import { Mistake } from "../cli/types.ts";
import { checkFiles } from "../rules/commands.ts";
import { bookNames, bookPath, isBookName, newBook, openBook, readBook, save, type BookFile } from "../rules/file.ts";
import type { RuleBook } from "../rules/types.ts";
import type { BookFull } from "./api.ts";
import { nowhere, type Route, type World } from "./route.ts";

const rev = (f: BookFile) => revisionOf({ [f.name]: f.text });
const users = (root: string, book: string) => agentsIn(root).filter((n) => { try { return (openAgent(root, n).sheet.blueprint.rules?.books ?? []).includes(book); } catch { return false; } });
const open = (w: World, name: string) => { const f = openBook(w.root, name); if (!f) throw nowhere(`There is no rule book "${name}"`, ["patchbay rules list"]); return f; };
const whole = (w: World, f: BookFile): BookFull => ({ ...(f.book ?? (f.doc.toJS() as RuleBook)), revision: rev(f), faults: f.faults, agents: users(w.root, f.name) });
export const rowsOf = (root: string) => bookNames(root).map((name) => { const b = openBook(root, name)?.book; return { name, title: b?.title ?? name, about: b?.about ?? "", rules: b?.rules.length ?? 0 }; });

export const rules: Route[] = [
  { at: "GET /api/rules", run: (_, w) => rowsOf(w.root) },
  {
    at: "POST /api/rules", run({ body }, w) {
      const name = String(body.name ?? ""); if (!isBookName(name)) throw new Mistake("A book's name is small letters, figures and dashes"); if (openBook(w.root, name)) throw new Mistake(`There is a rule book "${name}" already`);
      mkdirSync(join(w.root, "rules"), { recursive: true }); save(bookPath(w.root, name), newBook(name, String(body.title ?? name), String(body.about ?? ""))); w.books.stale(); return whole(w, open(w, name));
    },
  },
  { at: "GET /api/rules/:book", apart: "look", run: ({ at }, w) => whole(w, open(w, at.book!)) },
  {
    at: "PATCH /api/rules/:book", apart: "look", run(a, w) {
      const f = open(w, a.at.book!), from = a.from(), now = rev(f), copies = shelfOfCopies(w.root, "rules", f.name), was = f.doc.toJS() as RuleBook;
      if (from !== now) throw new Stale(`rules/${f.name}`, clashOf({ sent: from, now, base: copies.get<RuleBook>(from)?.value, stands: was, patch: a.body, by: copies.all()[0]?.revision === now ? copies.all()[0]!.by : "file" }));
      let text: string; try { text = changeText(f.text, a.body); } catch (e) { throw new Mistake(`rules/${f.name}.yaml: ${(e as Error).message}`); }
      const next = readBook(text, f.name); if (next.faults.length && !f.faults.length) throw new Mistake(next.faults.map((x) => x.says).slice(0, 3).join("; "));
      copies.keep({ revision: now, by: "file", value: was }); save(bookPath(w.root, f.name), text); copies.keep({ revision: rev(next), by: "page", value: next.doc.toJS() }); w.books.stale(); return whole(w, next);
    },
  },
  { at: "POST /api/rules/:book/check", apart: "look", may: "try", run: ({ at }, w) => checkFiles([open(w, at.book!)], w) },
];
