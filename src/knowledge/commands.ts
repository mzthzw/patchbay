// `patchbay kb …`: what a person or a coding agent does with knowledge bases while an agent is made.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { changeText } from "../blueprint/file.ts";
import { Mistake, type Command, type Here, type Result } from "../cli/types.ts";
import type { Read } from "../runtime/ports.ts";
import { baseDir, baseNames, basePath, isBaseName, newBase, openBase, readBase, save, standing, type BaseFile } from "./base.ts";
import { reportAt } from "./kept.ts";
import { placeOf } from "./look.ts";
import { cannot, extension, read as readDoc } from "./read/index.ts";
import { matcher, named } from "./readers.ts";
import type { Base, Built, From } from "./types.ts";
import { askBase, buildAt, checkBase, count, fileOf, insideOf, ready, sound, under, type BaseFinding } from "./work.ts";

type On = "practice" | "sandbox" | "live";
const list = (v: unknown): string[] => [...new Set([v].flat().flatMap((x) => (typeof x === "string" ? x.split(",") : [])).map((x) => x.trim()).filter(Boolean))];
const slug = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "");
/** A path the person gave, held inside the repo even where a link leads out of it. */
function inside(root: string, path: string): string {
  const full = resolve(root, path);
  if (!existsSync(full)) throw new Mistake(`There is no file ${path}`);
  const real = realpathSync(full), home = realpathSync(root);
  if (real !== home && !real.startsWith(home + sep)) throw new Mistake(`${path} is outside this folder: copy it in first`);
  return real;
}
const readerOf = (here: Here, on: On): Read => (call, given, _as, options) => here.call(call, given, { on, ...options });

/** Reads a base and tells whoever waits for it how far it is. */
export async function readIt(here: Here, name: string, o: { on?: On; again?: boolean } = {}): Promise<Built> {
  const on = o.on ?? "practice"; let last = "";
  here.tell({ type: "built", base: name, state: "running", done: 0, of: 1 });
  try {
    const built = await buildAt(here.root, name, { read: readerOf(here, on), practice: on === "practice", ...(o.again ? { again: true } : {}), signal: here.signal, step: (done, of, says, pieces) => { here.tell({ type: "built", base: name, state: "running", done, of, says, pieces }); if (says !== last) here.note(`${done + 1} of ${of}  ${last = says}`); } });
    here.tell({ type: "built", base: name, state: "done", built }); return built;
  } catch (e) { here.tell({ type: "built", base: name, state: "failed", says: (e as Error).message.split("\n")[0]! }); throw e; }
}
export function summary(b: Built): string {
  const failed = b.tests.filter((t) => !t.passed), practice = b.sources.filter((s) => s.practice).map((s) => s.id), kept = b.sources.filter((s) => s.kept && s.documents);
  return [
    `${b.base}: ${count(b.pieces, "piece")} from ${count(b.documents, "document")}, read in ${b.seconds} seconds.`,
    ...(practice.length ? [`${practice.join(", ")} came from a practice platform, so what it holds is invented.`] : []),
    ...kept.map((s) => `${s.id} could not be reached (${s.kept}), so what it gave last time still stands.`),
    ...(b.left.length ? [`Not in it:\n${b.left.slice(0, 12).map((x) => `  ${x.what}: ${x.why}`).join("\n")}${b.left.length > 12 ? `\n  and ${b.left.length - 12} more` : ""}`] : []),
    ...(b.against.length ? [`${count(b.against.length, "place")} where two pages disagree.`] : []), ...(b.odd.length ? [`${count(b.odd.length, "place")} ${b.odd.length === 1 ? "reads" : "read"} like an order to a model. It is kept as text.`] : []),
    ...(b.tests.length ? [`${b.tests.length - failed.length} of ${count(b.tests.length, "test question")} passed${b.score ? `; the right piece was among the first five for ${b.score.first5} of ${b.score.of}` : ""}.${failed.slice(0, 5).map((t) => `\n  "${t.ask}": ${t.why}`).join("")}`] : []),
  ].join("\n");
}
const after = (b: Built): string[] => [...(b.against.length || b.left.length || b.odd.length ? [`patchbay kb check ${b.base}`] : []), `patchbay kb ask ${b.base} "..."`];

/** What a path or an address becomes in the base, with a patch for base.yaml. Files are copied in, so the base is whole by itself. */
async function bring(here: Here, f: BaseFile, g: Record<string, any>): Promise<{ patch: Record<string, unknown>; says: string; what: string }> {
  const b = f.raw as Base, sources = Array.isArray(b.sources) ? b.sources : [], what = String(g.what).trim(), as = g.as as string | undefined;
  const fresh = (want: string) => { let id = want || "pages", n = 2; while (sources.some((s) => s.id === id)) id = `${want}-${n++}`; return id; };
  if (/^https?:\/\//i.test(what)) {
    let u: URL; try { u = new URL(what); } catch { throw new Mistake(`${what} is not an address`); }
    // A machine's own address, or the one a cloud keeps its keys at, is a person's to give.
    if (here.caller !== "person" && /^(localhost|.*\.localhost|.*\.internal|127\..*|0\.0\.0\.0|10\..*|192\.168\..*|172\.(1[6-9]|2\d|3[01])\..*|169\.254\..*|\[.*\])$/i.test(u.hostname)) throw new Mistake(`${u.hostname} is not on the open web, so a person has to add it`, ["Ask them to run it"]);
    u.hash = ""; const had = sources.find((s) => s.from === "site" && s.start === u.href); if (had) return { patch: {}, says: `${u.href} is in it already, as ${had.id}`, what: had.id };
    const most = g.pages === undefined ? 1 : Math.max(1, Math.round(g.pages)), id = fresh(slug(u.hostname.replace(/^www\./, "")));
    return { patch: { sources: { [id]: { id, from: "site", start: u.href, ...(most === 1 ? { within: u.href } : {}), most } } }, says: most === 1 ? `The page ${u.href} is in it as ${id}` : `Up to ${most} pages from ${u.href} are in it as ${id}`, what: id };
  }
  const op = !existsSync(resolve(here.root, what)) && /^[a-z0-9-]+\./.test(what) ? here.catalogue.get(what) : undefined;
  if (op) {
    if (op.effect !== "read") throw new Mistake(`"${what}" is not a read, so a base cannot be made from it`);
    const text = list(g.text); if (!g.title || !text.length) throw new Mistake(`Say which field of ${what} is the title and which hold the words: --title name --text body`, [`patchbay show ${what}`]);
    if (!g.readers) throw new Mistake(`Say who may see what comes from ${op.id.split(".")[0]}: --readers source, everyone, or groups`);
    const id = fresh(slug(`${op.id.split(".")[0]}-${op.record}`));
    return { patch: { sources: { [id]: { id, from: "platform", call: op.id, title: g.title, text } } }, says: `What ${op.id} gives is in it as ${id}`, what: id };
  }
  const full = inside(here.root, what), dir = statSync(full).isDirectory(), kind = as ?? "papers", name = basename(full), home = realpathSync(f.dir); let own = relative(home, full).split(sep).join("/"); const there = !own.startsWith("..") && !own.startsWith("/");
  if (full === realpathSync(here.root) || home.startsWith(full + sep) || full === home) throw new Mistake(`${what} holds the base itself: name a folder of papers`);
  const put = (from: string, to: string) => { if (/(^|\/)\./.test(to)) throw new Mistake(`${what} is a hidden file, so it is not taken`); const at = under(f.dir, to); if (!at) throw new Mistake(`${to} leads out of the base's own folder`); mkdirSync(dirname(at), { recursive: true }); cpSync(from, at); };
  if (kind === "answers" || kind === "table") {
    if (dir) throw new Mistake(`${what} is a folder: give the one file that holds the ${kind === "table" ? "list" : "answers"}`);
    const key = list(g.key); if (kind === "table" && !key.length && !sources.some((s) => s.from === "table" && s.path === (there ? own : name))) throw new Mistake("Say which columns pick out a row: --key Country,Grade");
    if (!there) { own = name; if (existsSync(join(f.dir, own)) && !g.over) throw new Mistake(`knowledge/${f.name} has a file ${own} already: --over puts this one in its place`); put(full, own); }
    const had = sources.find((s) => "path" in s && s.path === own && s.from === kind); if (had) return { patch: {}, says: `${own} is in it as ${had.id}`, what: had.id };
    const id = fresh(slug(own.replace(/^.*\//, "").replace(/\.\w+$/, "")) || kind); return { patch: { sources: { [id]: { id, from: kind, path: own, ...(kind === "table" ? { key } : {}) } } }, says: `${own} is in it as ${id}`, what: id };
  }
  // Papers go together in one folder, each where a person would look for it.
  const files: [from: string, to: string][] = [], no: string[] = [];
  const walk = (at: string, to: string) => { for (const e of readdirSync(at, { withFileTypes: true })) { if (e.name.startsWith(".") || e.name.startsWith("~$") || e.name === "node_modules") continue; const x = join(at, e.name), t = `${to}/${e.name}`; if (e.isDirectory()) walk(x, t); else if (e.isFile()) { const why = cannot(e.name); if (why) no.push(`  ${relative(full, x)}: ${why}`); else files.push([x, t]); } else no.push(`  ${relative(full, x)}: it is a link`); } };
  const papers = sources.find((s): s is Extract<From, { from: "folder" }> => s.from === "folder" && (there ? own === s.path || own.startsWith(`${s.path}/`) : s.path === "papers")) ?? { id: fresh("papers"), from: "folder" as const, path: there ? (dir ? own : dirname(own) === "." ? own : dirname(own)) : "papers" };
  if (dir) { walk(full, name); if (!files.length) throw new Mistake(`There is nothing in ${what} that can be read${no.length ? `:\n${no.slice(0, 8).join("\n")}` : ""}`); }
  else {
    const why = cannot(name); if (why) throw new Mistake(`${what} cannot be read: ${why}`);
    try { await readDoc(readFileSync(full), name); } catch (e) { throw new Mistake(`${what} cannot be read: ${(e as Error).message}`); }
    files.push([full, name]);
  }
  if (!there) {
    const clash = files.filter(([, to]) => existsSync(join(f.dir, papers.path, to))); if (clash.length && !g.over) throw new Mistake(`knowledge/${f.name}/${papers.path} has ${clash.length === 1 ? `a file ${clash[0]![1]}` : `${clash.length} of these files`} already: --over puts ${clash.length === 1 ? "this one in its place" : "these in their place"}`);
    for (const [from, to] of files) put(from, `${papers.path}/${to}`);
  }
  const place = there ? own.slice(papers.path.length).replace(/^\//, "") : name, whole = place ? `${papers.id}/${place}` : papers.id, tip = !dir && /^(csv|tsv|xlsx)$/.test(extension(name)) ? ". It is searched like any page; to have each row looked up exactly, add it with --as table --key <column>" : "";
  return { patch: sources.some((s) => s.id === papers.id) ? {} : { sources: { [papers.id]: papers } }, says: `${dir ? count(files.length, "file") : name} ${dir && files.length !== 1 ? "are" : "is"} in it as ${whole}${tip}${no.length ? `\nLeft out:\n${no.slice(0, 8).join("\n")}${no.length > 8 ? `\n  and ${no.length - 8} more` : ""}` : ""}`, what: whole };
}
/** `readers` with one part kept to these groups. What nobody had spoken of stays as it was. */
export function keptTo(b: Partial<Base>, what: string, groups: string[]): Base["readers"] {
  const was = Array.isArray(b.readers) ? b.readers : (b.sources ?? []).filter((s) => s.from !== "platform").map((s) => ({ group: "everyone", sources: [s.id] })), next = was.map((r) => ({ ...r, sources: r.sources.filter((s) => s !== what) })).filter((r) => r.sources.length);
  for (const g of groups) { const has = next.find((r) => r.group === g); if (has) has.sources.push(what); else next.push({ group: g, sources: [what] }); }
  return next;
}

const base = { name: "base", about: "Name of the base: knowledge/<name>/", type: "text" as const, place: true, required: true };
const on = { name: "on", about: "Where platforms are read: practice, with invented records, unless said", type: "text" as const, choices: ["practice", "sandbox", "live"] };
const findingText = (f: BaseFinding) => `${f.level === "stop" ? "wrong" : "note "}  ${f.base}${f.line ? `:${f.line}` : ""}  ${f.says}`;

export const commands: Command[] = [
  {
    name: "kb list", about: "Which knowledge bases there are, what each holds, and whether it has been read", args: [], does: "read",
    async run(_, here) {
      const all = baseNames(here.root).map((n) => { const f = openBase(here.root, n)!, built = reportAt(f.dir), b = f.raw; return { name: n, title: b.title ?? n, about: b.about ?? "", sources: (Array.isArray(b.sources) ? b.sources : []).map((s) => s?.id), stands: f.base ? standing(f) : "unread" as const, ...(built ? { documents: built.documents, pieces: built.pieces, at: built.at, against: built.against.length, left: built.left.length } : {}), ...(f.base ? {} : { faults: f.faults.length }) }; });
      return { text: all.length ? all.map((b) => `${b.name}: ${b.title}, ${b.faults ? `cannot be read (${count(b.faults, "mistake")})` : b.stands === "never" ? "not read yet" : `${count(b.documents!, "document")}, read ${b.at!.slice(0, 10)}${b.stands === "changed" ? ", changed since" : ""}`}`).join("\n") : "There are no knowledge bases yet.", data: all, next: all.length ? [`patchbay kb show ${all[0]!.name}`] : ["patchbay kb new <name>"] };
    },
  },
  {
    name: "kb new", about: "Makes an empty knowledge base that agents can look things up in; then add files, folders or web pages to it", does: "files",
    args: [base, { name: "title", about: "What people call it", type: "text" }, { name: "about", about: "What is in it and when to look there. A model chooses by this", type: "text" }],
    async run({ base: name, title, about }, here) {
      if (!isBaseName(name)) throw new Mistake("Name the base with lowercase letters, digits and dashes, e.g. hr-policies");
      if (existsSync(basePath(here.root, name))) throw new Mistake(`There is a knowledge base "${name}" already`, [`patchbay kb show ${name}`]);
      const says = title?.trim() || name.replace(/-/g, " ").replace(/^./, (c: string) => c.toUpperCase()), text = newBase({ name, title: says, about: about?.trim() ?? "" });
      mkdirSync(baseDir(here.root, name), { recursive: true }); save(basePath(here.root, name), text);
      return { text: `knowledge/${name}/base.yaml is made. It has nothing in it yet.${about?.trim() ? "" : ' Say in "about" what it is for: a model chooses by that.'}`, data: readBase(text, name).base, next: [`patchbay kb add ${name} <file, folder or web page>`] };
    },
  },
  {
    name: "kb add", about: "Puts a file, a folder, a web page or a read of a platform in a knowledge base, and reads it. Says what cannot be read and why", does: "files",
    args: [base, { name: "what", about: "A file or folder in this repo, a web address, or a read such as zendesk.help-center.articles.list", type: "text", place: true, required: true }, { name: "as", about: "papers, searched by what they say; answers, given word for word; table, looked up exactly", type: "text", choices: ["papers", "answers", "table"] }, { name: "key", about: "For a table: the columns that pick out a row", type: "list" }, { name: "readers", about: "Only these groups may see it. For a platform also: source, as it allows there", type: "list" }, { name: "pages", about: "For a web address: follow its links to this many pages. One page unless said", type: "number" }, { name: "title", about: "For a platform: the field that is the title", type: "text" }, { name: "text", about: "For a platform: the fields that hold the words", type: "list" }, { name: "over", about: "Put it in the place of a file of the same name", type: "yes/no" }, on],
    async run(g, here) {
      const f = fileOf(here.root, g.base); sound(f);
      const got = await bring(here, f, g), readers = list(g.readers); let text = f.text;
      if (Object.keys(got.patch).length) text = changeText(text, got.patch);
      if (readers.length) { const now = readBase(text, f.name, f.dir).raw; text = changeText(text, { readers: readers.length === 1 && (readers[0] === "source" || (readers[0] === "everyone" && !Array.isArray(now.readers))) ? readers[0] : keptTo(now, got.what, readers) }); }
      // Readers are a list already, and this is not named in it: said, so that nobody wonders where it went.
      const next = readBase(text, f.name, f.dir); if (!next.base) throw new Mistake(next.faults.map((x) => x.says).slice(0, 3).join("; "));
      const unseen = Array.isArray(next.base.readers) && !next.base.readers.some((r) => r.sources.some((s) => matcher(s)(got.what))) ? `\nNobody may see it yet: "readers" names what each group may see, and not this. Add it with --readers` : "";
      if (text !== f.text) save(basePath(here.root, f.name), text);
      const built = await readIt(here, f.name, { on: g.on });
      return { text: `${got.says}.${unseen}\n${summary(built)}`, data: { added: got.what, built }, next: after(built) };
    },
  },
  {
    name: "kb show", about: "What a knowledge base holds: its sources, its pages and who may see each; or one page with its pieces", does: "read",
    args: [base, { name: "page", about: "One page, by its id or a part of its title", type: "text", place: true }],
    async run({ base: name, page }, here) {
      const f = fileOf(here.root, name), b = sound(f), built = reportAt(f.dir), { docs, pieces } = await insideOf(f), of = (id: string) => pieces.filter((p) => p.doc === id);
      if (page) {
        const low = String(page).toLowerCase(), exact = docs.filter((d) => d.id === page), hits = exact.length ? exact : docs.filter((d) => d.id.toLowerCase().includes(low) || d.title.toLowerCase().includes(low));
        if (hits.length !== 1) throw new Mistake(hits.length ? `"${page}" is in more than one: ${hits.slice(0, 8).map((d) => d.id).join(", ")}` : `"${name}" has no page "${page}"`, [`patchbay kb show ${name}`]);
        const d = hits[0]!, own = of(d.id);
        return { text: `${d.title}\n${d.id}, seen by ${named(d.readers).join(", ")}${d.changed ? `, changed ${d.changed}` : ""}\n\n${own.map((p) => `[${p.id}]${p.page ? ` page ${p.page}` : ""}${p.line ? ` line ${p.line}` : ""}\n${p.heads.join(" > ")}\n${p.text}`).join("\n\n")}`, data: { ...d, pieces: own } };
      }
      const rows = docs.map((d) => ({ id: d.id, title: d.title, pieces: of(d.id).length, readers: named(d.readers), ...(d.changed ? { changed: d.changed } : {}) }));
      return { text: `${b.title}\n${b.about}\n\nSources: ${b.sources.map((s) => `${s.id} (${s.from === "site" ? s.start : s.from === "platform" ? s.call : s.path})`).join(", ") || "none yet"}\n${rows.slice(0, 60).map((d) => `  ${d.id}: ${d.title}, ${count(d.pieces, "piece")}, seen by ${d.readers.join(", ")}`).join("\n")}${rows.length > 60 ? `\n  and ${rows.length - 60} more` : ""}${built ? `\n\n${summary(built)}` : "\nIt has not been read yet."}`, data: { ...b, stands: standing(f), pages: rows, ...(built ? { built } : {}) }, next: built ? [`patchbay kb ask ${name} "..."`] : [b.sources.length ? `patchbay kb build ${name}` : `patchbay kb add ${name} <file, folder or web page>`] };
    },
  },
  {
    name: "kb ask", about: "Asks a knowledge base a question and gives the words that answer it with their page, or says that it does not say", does: "read",
    args: [base, { name: "ask", about: "The question", type: "text", place: true, required: true }, { name: "as", about: "Ask as somebody in these groups, or with this address. Nobody named: somebody in no group", type: "list" }, { name: "give", about: "Pieces to give at most", type: "number" }],
    async run({ base: name, ask, as, give }, here) {
      const got = await askBase(here.root, name, { ask, as: list(as), ...(give ? { give } : {}), read: (call, given, who, options) => here.call(call, given, { ...(who?.email ? { as: who.email } : {}), ...options }) });
      return { text: [...got.pieces.map((p) => `"${(p.quote ?? p.text).replace(/\n/g, "\n ")}"\n  ${placeOf(p)} [${p.id}]${p.old ? `\n  ${p.old}` : ""}`), ...(got.says ? [got.says] : [])].join("\n"), data: got, next: got.found === "no" ? [`patchbay kb show ${name}`] : [] };
    },
  },
  {
    name: "kb check", about: "Finds pages that disagree, are out of date or answer nothing, pages nobody may see, words that read like orders, and test questions that fail", does: "read",
    args: [{ ...base, name: "bases", about: "Bases to look through; all of them if left out", type: "list", required: false }],
    async run({ bases }, here) {
      const all = list(bases).length ? list(bases) : baseNames(here.root); if (!all.length) throw new Mistake("There are no knowledge bases yet.", ["patchbay kb new <name>"]);
      const got = []; for (const n of all) got.push(await checkBase(here.root, n));
      const found = got.flatMap((x) => x.findings).sort((a, b) => (a.level === b.level ? 0 : a.level === "stop" ? -1 : 1)), stops = found.filter((x) => x.level === "stop").length, against = found.find((x) => x.kind === "disagree");
      return { ok: !stops, data: { findings: found, built: got.flatMap((x) => (x.built ? [x.built] : [])) }, text: `${found.map(findingText).join("\n")}${found.length ? "\n\n" : ""}${count(all.length, "base")}: ${stops ? `${stops} to put right` : "nothing wrong"}${found.length - stops ? `, ${count(found.length - stops, "note")}` : ""}.${against ? `\nWhere two pages disagree an agent gives both. Once somebody has said which counts, put it in base.yaml:\n  settled:\n    - { keep: "${against.pieces![0]}", drop: "${against.pieces![1]}", because: "..." }` : ""}` };
    },
  },
  {
    name: "kb build", about: "Reads the sources of a knowledge base again. Only what changed is read", does: "files", args: [base, on, { name: "again", about: "Read everything, changed or not", type: "yes/no" }],
    async run({ base: name, on: to, again }, here) { const built = await readIt(here, fileOf(here.root, name).name, { on: to, again }); return { text: summary(built), data: built, next: after(built) }; },
  },
  {
    name: "kb test", about: "Puts the test questions of a knowledge base to it and says where the right piece came", does: "files", args: [base],
    async run({ base: name }, here): Promise<Result> {
      const f = fileOf(here.root, name), b = sound(f); if (!b.tests.length) throw new Mistake(`"${name}" has no test questions. Write some in base.yaml: tests: [{ ask: "...", finds: ["..."] }]`);
      if (standing(f) !== "built") ready(here.root, name);
      const built = await readIt(here, name), failed = built.tests.filter((t) => !t.passed);
      return { ok: !failed.length, text: `${built.tests.map((t) => `${t.passed ? "yes" : "no "}  ${t.ask}${t.place ? `, ${t.place === 1 ? "first" : `in place ${t.place}`}` : ""}${t.why ? `: ${t.why}` : ""}`).join("\n")}\n\n${built.tests.length - failed.length} of ${built.tests.length} passed.${built.score ? ` The right piece was among the first five for ${built.score.first5} of ${built.score.of}, and first for ${built.score.first}, found by ${built.score.by}.` : ""}`, data: { tests: built.tests, score: built.score } };
    },
  },
];
