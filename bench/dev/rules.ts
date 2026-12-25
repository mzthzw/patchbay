// The stand-in's rule books: the one in dev/books, and those in the repository's own rules folder. They are read, changed
// and checked by the real parts in src/rules, and kept in memory, so nothing here is written to a file.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { changeText, revisionOf } from "../../src/blueprint/file.ts";
import type { Catalogue } from "../../src/catalogue/index.ts";
import { checkFiles } from "../../src/rules/commands.ts";
import { isBookName, newBook, readBook, type BookFile } from "../../src/rules/file.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import type { Shelf } from "../../src/blueprint/shelf.ts";

interface World { agents: () => Iterable<Blueprint>; shelf: () => Shelf }
const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), rev = (f: BookFile) => revisionOf({ [f.name]: f.text }).slice(0, 12);

export function books(w: World) {
  const all = new Map<string, BookFile>(), copies = new Map<string, RuleBook>();
  for (const dir of [at("books/"), at("../../rules/")]) if (existsSync(dir)) for (const file of readdirSync(dir)) if (file.endsWith(".yaml") && !file.startsWith(".")) { const name = file.slice(0, -5); if (!all.has(name)) all.set(name, readBook(readFileSync(dir + file, "utf8"), name)); }
  const body = (f: BookFile) => f.book ?? (f.doc.toJS() as RuleBook), full = (f: BookFile) => ({ ...body(f), revision: rev(f), faults: f.faults, agents: [...w.agents()].filter((b) => b.rules.books?.includes(f.name)).map((b) => b.name) });
  const catalogue = () => { const s = w.shelf(); return { platform: s.platform, get: s.get, operations: s.calls } as unknown as Catalogue; };
  const checked = new Map<string, unknown>();
  return ({ path, method, body: given, from, send }: { path: string; method: string; body: any; from: string | undefined; send: (body: unknown, status?: number) => void }): boolean => {
    const m = path.match(/^\/api\/rules(?:\/([^/]+)(\/check)?)?$/); if (!m) return false; const [, name, check] = m;
    if (!name) {
      if (method === "GET") { send([...all.values()].map((f) => { const b = body(f); return { name: f.name, title: b.title ?? f.name, about: b.about ?? "", rules: b.rules?.length ?? 0 }; }).sort((a, b) => a.title.localeCompare(b.title))); return true; }
      const n = String(given.name ?? ""); if (!isBookName(n)) send({ error: "A book's name is small letters, figures and dashes" }, 400); else if (all.has(n)) send({ error: `There is a rule book "${n}" already` }, 400); else { const f = readBook(newBook(n, String(given.title ?? n), String(given.about ?? "")), n); all.set(n, f); send(full(f)); } return true;
    }
    const f = all.get(name); if (!f) { send({ error: `There is no rule book "${name}"` }, 404); return true; }
    if (check) { const key = `${name} ${rev(f)}`; let got = checked.get(key); if (!got) checked.set(key, got = checkFiles([f], { catalogue: catalogue() })); send(got); return true; }
    if (method === "GET") { send(full(f)); return true; }
    if (!from) { send({ error: "Say which copy this change was made from" }, 428); return true; }
    if (from !== rev(f)) { send({ error: `rules/${name} was changed since` }, 409); return true; }
    let text: string; try { text = changeText(f.text, given); } catch (e) { send({ error: (e as Error).message }, 400); return true; }
    const next = readBook(text, name); if (next.faults.length && !f.faults.length) { send({ error: next.faults.map((x) => x.says).slice(0, 3).join("; ") }, 400); return true; }
    copies.set(rev(f), body(f)); all.set(name, next); send(full(next)); return true;
  };
}
