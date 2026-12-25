// `patchbay rules …`: what a person or a coding agent does with rule books while an agent is made.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { Mistake, type Command, type Here, type Result } from "../cli/types.ts";
import { read as readDoc } from "../knowledge/read/index.ts";
import { memory } from "./memory.ts";
import { check, type Checked, type Finding } from "./check.ts";
import { clauses, next, refuse, type Clause, type Draft } from "./draft.ts";
import { bookNames, bookPath, isBookName, newBook, openBook, readBook, save, withMore, type BookFile } from "./file.ts";
import { holding, onText } from "./holding.ts";
import { written } from "./book.ts";
import { openKeeper, type Past, type RuleVerdict } from "./judge.ts";
import { blankFor, callsFor, knownCall } from "./known.ts";
import { modelReader } from "./reader.ts";
import type { Moment } from "../runtime/ports.ts";
import type { Act, Rule, RuleBook, Who } from "./types.ts";
import { whatIf } from "./whatif.ts";
import { why } from "./why.ts";

const today = () => new Date().toISOString().slice(0, 10);
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** Facts a person gives by hand, by the names the books have for them. */
function factsOf(given: Record<string, unknown>, books: RuleBook[]): Record<string, unknown> {
  const names = books.flatMap((b) => Object.keys(b.facts ?? {}));
  for (const k of Object.keys(given)) if (!names.includes(k)) throw new Mistake(`There is no fact "${k}" in ${books.map((b) => b.name).join(" or ")}. ${names.length ? `There are: ${names.join(", ")}` : "It has none"}. What the call itself is given goes in --given.`);
  let out = given; for (const b of books) out = written(b, out);
  for (const b of books) for (const [k, f] of Object.entries(b.facts ?? {})) if (f.type === "money" && k in out && (typeof out[k] !== "object" || out[k] === null)) throw new Mistake(`"${k}" is an amount: write it with its currency, as "25.00 GBP"`);
  return out;
}
/** A path the person gave, held inside the repo even where a link leads out of it. */
function inside(root: string, path: string): string {
  const full = resolve(root, path);
  if (!existsSync(full)) throw new Mistake(`There is no file ${path}`);
  const real = realpathSync(full), home = realpathSync(root);
  if (real !== home && !real.startsWith(home + sep)) throw new Mistake(`${path} is outside this folder: copy it in first`);
  return real;
}
function file(root: string, name: string): BookFile {
  const f = openBook(root, name);
  if (f) return f;
  const all = bookNames(root);
  throw new Mistake(`There is no rule book "${name}".${all.length ? ` There ${all.length === 1 ? "is" : "are"}: ${all.join(", ")}` : " There are none yet."}`, all.length ? ["patchbay rules list"] : ["patchbay rules draft <policy file> --book <name>"]);
}
const sound = (f: BookFile): RuleBook => { if (f.book) return f.book; throw new Mistake(`rules/${f.name}.yaml cannot be used yet:\n${f.faults.map((x) => `  line ${x.line ?? "?"}: ${x.says}`).join("\n")}`, [`patchbay rules check ${f.name}`]); };
const names = (v: unknown): string[] => [...new Set([v].flat().flatMap((x) => (typeof x === "string" ? x.split(",") : [])).map((x) => x.trim()).filter(Boolean))];
function json(v: unknown, what: string): any { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch (e) { throw new Mistake(`${what} is not JSON: ${(e as Error).message}`); } }

const who = (w: Who): string => (Array.isArray(w) ? w.map(who).join(", then ") : w === "person" ? "the person" : "group" in w ? w.group : "table" in w ? `whoever ${w.table} names` : `whoever ${w.call} gives`);
/** Who has to agree, by when, and what follows where nobody answers. */
function agree(a: NonNullable<RuleVerdict["ask"]>[number]): string {
  const late = a.late as { do?: string; who?: Who } | undefined, not = (a as { not?: string[] }).not;
  return `${a.rule} asks ${who(a.who)}${a.within ? `, within ${a.within}` : ""}.${not?.length ? ` The yes of ${not.join(" and ")} does not count.` : ""}${late?.do === "ask" && late.who ? ` If nobody answers it asks ${who(late.who)}.` : a.within ? " If nobody answers it is not done." : ""}`;
}
/** Calls that went before the one tried: [{ call, given, got }]. */
function earlier(v: unknown, here: Pick<Here, "catalogue">, at: string): Moment["before"] {
  const list = json(v ?? "[]", "--before");
  if (!Array.isArray(list) || list.some((x) => typeof x?.call !== "string")) throw new Mistake("--before is a list of the calls made before it", [`--before '[{"call":"xero.accounting.invoices.get","given":{"InvoiceID":"1"},"got":{"Status":"DRAFT"}}]'`]);
  return list.map((x) => { const o = here.catalogue.get(x.call); if (!o) throw new Mistake(`--before: there is no call "${x.call}"${here.catalogue.near(x.call).length ? `. Nearest: ${here.catalogue.near(x.call).join(", ")}` : ""}`); return { call: o.id, given: x.given ?? x.with ?? {}, got: x.got ?? {}, at: x.at ?? at }; });
}
const act = (t: Act): string => { switch (t.do) { case "stop": return `stop: ${t.tell}`; case "allow": return "go ahead with no yes"; case "ask": return `ask ${who(t.who)}${t.within ? ` within ${t.within}` : ""}`; case "need": return `first ${t.call}${t.that ? `, with ${t.that}` : ""}`; case "limit": return `at most ${t.most}${t.currency ? ` ${t.currency}` : ""} of ${t.of} a ${[t.per].flat().join(" and ")}`; case "set": return `set ${t.field} to ${JSON.stringify(t.to)}`; case "hide": return `hide ${t.fields.join(", ")}`; case "only": return `only ${t.list} where ${t.where}`; case "look": return `by the table ${t.table}`; case "say": return `say: ${t.text}`; } };
const ruleText = (r: Rule): string => [`${r.id}  ${r.says}`, `    on ${onText(r)}${r.when ? `, when ${r.when}` : ""}`, `    then ${act(r.then)}`, ...(r.from ? [`    from ${r.from.file}, ${r.from.at}${r.from.quote ? `: "${r.from.quote}"` : ""}`] : []), ...(r.starts || r.ends ? [`    ${r.starts ? `from ${r.starts} ` : ""}${r.ends ? `until ${r.ends}` : ""}`.trimEnd()] : []), ...(r.beats?.length ? [`    beats ${r.beats.join(", ")}`] : [])].join("\n");

const findingText = (f: Finding): string => `${f.level === "stop" ? "wrong" : "note "}  ${f.book}${f.line ? `:${f.line}` : ""}  ${f.says}${f.pointed ? `\n${f.pointed.split("\n").map((l) => `         ${l}`).join("\n")}` : ""}${f.fixes?.length ? `\n         try: ${f.fixes.slice(0, 3).join("  or  ")}` : ""}`;
/** The books held against each other and the catalogue, with a line for every finding. */
export function checkFiles(files: BookFile[], here: Pick<Here, "catalogue">, more: { tools?: string[]; lead?: string[] } = {}): Checked {
  const good = files.filter((f) => f.book), books = good.map((f) => f.book!), calls = callsFor(books, here.catalogue);
  const got = check(books, { today: today(), whole: true, ...(calls ? { calls, blank: blankFor(books, here.catalogue) } : {}), ...more });
  for (const f of got.findings) { const at = good.find((x) => x.book!.name === f.book), line = f.line ?? at?.line(f.at); if (line !== undefined) f.line = line; }
  const unread = files.flatMap((f) => f.faults.map((x): Finding => ({ kind: "unread", level: "stop", book: f.name, at: x.at ? x.at.split(".") : [], says: x.says, ...(x.line === undefined ? {} : { line: x.line }) })));
  return { ...got, findings: [...unread, ...got.findings] };
}

/** What agents of this repo that keep to these books lack for it. A book by itself cannot know what those that use it may call. */
async function lacking(here: Here, books: string[]): Promise<Finding[]> {
  const { agentsIn, inspectAgent, openAgent } = await import("../blueprint/agents.ts"), out: Finding[] = [];
  const uses = agentsIn(here.root).flatMap((name) => { try { const b = openAgent(here.root, name).sheet.blueprint, mine = [b?.rules?.books ?? []].flat(); return mine.some((x) => books.includes(x)) ? [{ name, mine }] : []; } catch { return []; } });
  if (!uses.length) return out;
  const { shelf } = await (await import("../cli/engine.ts")).shopOf(here);
  for (const { name, mine } of uses) for (const p of inspectAgent(here.root, name, shelf).problems) {
    const book = p.level === "stop" ? mine[Number(/^rules\.books\.(\d+)$/.exec(p.at)?.[1])] : undefined;
    if (book && books.includes(book)) out.push({ kind: "unknown", level: "stop", book, at: [], says: `The agent ${name} cannot keep to it: ${p.says}` });
  }
  return out;
}

const draftPath = (root: string, book: string) => join(root, "rules/.draft", `${book}.json`);
async function openDraft(here: Here, path: string, book: string): Promise<{ draft: Draft; fresh: number }> {
  const full = inside(here.root, path), data = readFileSync(full), sha = createHash("sha256").update(data).digest("hex"), name = relative(realpathSync(here.root), full);
  const had: Draft | undefined = existsSync(draftPath(here.root, book)) ? JSON.parse(readFileSync(draftPath(here.root, book), "utf8")) : undefined;
  if (had && had.file !== name) { const left = next(had); if (left) throw new Mistake(`"${book}" is still being drafted from ${had.file}, at ${left.at}. Finish that first, or use another book.`, [`patchbay rules draft ${had.file} --book ${book}`]); }
  if (had?.file === name && had.sha === sha) return { draft: had, fresh: 0 };
  let doc;
  try { doc = await readDoc(data, basename(full)); } catch (e) { throw new Mistake(`${name} cannot be read: ${(e as Error).message}`); }
  const all = clauses(doc);
  if (!all.length) throw new Mistake(`${name} has no text in it. A scan has to be read into text first.`);
  // The document changed: what was decided stands where the words of the clause are the same.
  const done: Draft["done"] = {};
  if (had?.file === name) for (const c of all) { const old = had.clauses.find((x) => x.at === c.at && x.text === c.text); if (old && had.done[c.at]) done[c.at] = had.done[c.at]!; }
  return { draft: { file: name, sha, book, clauses: all, done }, fresh: had?.file === name ? all.filter((c) => !done[c.at]).length : 0 };
}
function keep(root: string, d: Draft): void { mkdirSync(join(root, "rules/.draft"), { recursive: true }); save(draftPath(root, d.book), JSON.stringify(d, null, 1)); }
function nextClause(d: Draft, c: Clause | undefined, before: string): Result {
  const done = Object.keys(d.done).length, begin = `patchbay rules draft ${d.file} --book ${d.book}`;
  if (!c) {
    const made = Object.values(d.done).flatMap((x) => ("rules" in x ? x.rules : [])), none = Object.entries(d.done).filter(([, x]) => "none" in x) as [string, { none: string }][];
    return { text: `${before}All ${count(d.clauses.length, "clause")} of ${d.file} are dealt with: ${count(made.length, "rule")} made.${none.length ? `\nNo rule from:\n${none.map(([at, x]) => `  ${at}: ${x.none}`).join("\n")}` : ""}`, data: { done: true, clauses: d.clauses.length, rules: made, none: Object.fromEntries(none.map(([k, x]) => [k, x.none])) }, next: [`patchbay rules check ${d.book}`] };
  }
  return { text: `${before}${d.file}, clause ${c.at}${c.under ? ` (${c.under})` : ""}. ${done} of ${d.clauses.length} done.\n\n${c.text}\n\nGive back the rules this clause makes, each with from.quote in its own words, or say why it makes none.`, data: { done: false, clause: c, of: d.clauses.length, finished: done }, next: [`${begin} --clause "${c.at}" --give '[{"id":"…","says":"…","from":{"quote":"…"},"on":"…","when":"…","then":{…}}]'`, `${begin} --clause "${c.at}" --none "<why it makes no rule>"`] };
}

const book = { name: "book", about: "Name of the rule book: rules/<name>.yaml", type: "text" as const, place: true, required: true };
export const commands: Command[] = [
  {
    name: "rules list", about: "Which rule books there are, and how many rules each has", args: [], does: "read",
    async run(_, here) {
      const all = bookNames(here.root).map((n) => { const f = openBook(here.root, n)!; return { name: n, title: f.book?.title ?? n, about: f.book?.about ?? "", rules: f.book?.rules.length ?? 0, ...(f.book ? {} : { unread: f.faults.length }) }; });
      return { text: all.length ? all.map((b) => `${b.name}: ${b.title}, ${b.unread ? `cannot be read (${count(b.unread, "mistake")})` : count(b.rules, "rule")}`).join("\n") : "There are no rule books yet.", data: all, next: all.length ? [`patchbay rules show ${all[0]!.name}`] : ["patchbay rules draft <policy file> --book <name>"] };
    },
  },
  {
    name: "rules show", about: "A rule book in full, or one rule or table of it, with the clause each came from", args: [book, { name: "rule", about: "Only this rule or table", type: "text", place: true }], does: "read",
    async run({ book: name, rule }, here) {
      const f = file(here.root, name), b = sound(f), revision = createHash("sha256").update(f.text).digest("hex").slice(0, 16);
      if (rule) {
        const r = b.rules.find((x) => x.id === rule), t = b.tables?.filter((x) => x.id === rule);
        if (r) return { text: ruleText(r), data: { ...r, line: f.line(["rules", r.id]) } };
        if (t?.length) return { text: t.map((x) => `${x.id}  ${x.about ?? ""} (${x.pick === "first" ? "the first row that fits" : x.pick === "only" ? "one row may fit" : "every row that fits"})\n${x.rows.map((row, i) => `  ${i + 1}. ${Object.entries(row.if).map(([k, v]) => `${k} ${v}`).join(", ") || "anything"}: ${Object.entries(row.then).map(([k, v]) => `${k} ${typeof v === "object" ? JSON.stringify(v) : v}`).join(", ") || "nothing"}`).join("\n")}`).join("\n"), data: t };
        throw new Mistake(`"${name}" has no rule or table "${rule}"`, [`patchbay rules show ${name}`]);
      }
      return { text: `${b.title}\n${b.about ?? ""}\n\n${b.rules.map(ruleText).join("\n\n")}${b.tables?.length ? `\n\nTables: ${[...new Set(b.tables.map((t) => t.id))].join(", ")}` : ""}`, data: { ...b, revision } };
    },
  },
  {
    name: "rules check", about: "Finds rules that disagree, gaps in tables, rules that can never apply and names that are wrong, each with a case that shows it", does: "read",
    args: [{ ...book, name: "books", about: "Rule books to hold against each other; all of them if left out", type: "list", required: false }],
    async run({ books, book: single }, here) {
      const wanted = names(books ?? single), all = wanted.length ? wanted : bookNames(here.root);
      if (!all.length) throw new Mistake("There are no rule books yet.", ["patchbay rules draft <policy file> --book <name>"]);
      const got = checkFiles(all.map((n) => file(here.root, n)), here); got.findings.push(...(await lacking(here, all))); const stops = got.findings.filter((f) => f.level === "stop").length;
      const order = [...got.findings].sort((a, b) => (a.level === b.level ? 0 : a.level === "stop" ? -1 : 1));
      return { ok: !stops, data: got, text: `${order.map(findingText).join("\n")}${order.length ? "\n\n" : ""}${count(got.rules, "rule")} and ${count(got.tables, "table")}: ${stops ? `${stops} to put right` : "nothing wrong"}${order.length - stops ? `, ${count(order.length - stops, "note")}` : ""}. ${count(got.pairs.looked, "pair")} of rules held against each other${got.pairs.unsure ? `, ${got.pairs.unsure} of which it cannot tell` : ""}.` };
    },
  },
  {
    name: "rules try", about: "Judges one call or answer by a rule book and says why it came out so; nothing is sent", does: "read",
    args: [{ ...book, name: "books", type: "list" }, { name: "call", about: "The call, e.g. xero.accounting.payments.create", type: "text" }, { name: "answer", about: "Or an answer to a person", type: "text" }, { name: "given", about: "What the call is given, as JSON", type: "text" }, { name: "facts", about: "Facts to take as known instead of reading them, as JSON: {\"refund\": \"25.01 GBP\", \"supplier.new\": true}", type: "text" }, { name: "before", about: "Calls made before it, for rules that need one, as JSON: [{\"call\": \"...\", \"given\": {}, \"got\": {}}]", type: "text" }, { name: "person", about: "Who is asking, by e-mail", type: "text" }, { name: "groups", about: "Groups they are in", type: "list" }, { name: "today", about: "Another day, as 2026-06-15", type: "text" }],
    async run(g, here) {
      const books = names(g.books ?? g.book).map((n) => sound(file(here.root, n)));
      if (!g.call === !g.answer) throw new Mistake("Give either a call or an answer");
      if (g.today && !/^\d{4}-\d\d-\d\d$/.test(g.today)) throw new Mistake("Write the day as 2026-06-15");
      const o = g.call ? here.catalogue.get(g.call) : undefined;
      if (g.call && !o) throw new Mistake(`There is no call "${g.call}"${here.catalogue.near(g.call).length ? `. Nearest: ${here.catalogue.near(g.call).join(", ")}` : ""}`);
      const day = g.today ?? today(), email = g.person ?? "someone@example.com";
      const keeper = openKeeper(books, { store: memory(), read: (call, given, as, options) => here.call(call, given, { ...(as?.email ? { as: as.email } : {}), ...options }), ...(here.think ? { reader: modelReader(here.think as Parameters<typeof modelReader>[0]) } : {}) });
      const at = g.today ? Date.parse(`${day}T12:00:00Z`) : Date.now(), before = earlier(g.before, here, new Date(at).toISOString());
      const v = await keeper.judge({ on: o ? { call: o.id, platform: o.id.split(".")[0]!, record: o.record, effect: o.effect } : { answer: g.answer }, fields: o ? json(g.given ?? "{}", "--given") : { text: g.answer }, agent: "try", conversation: "try", person: { id: email, name: email.split("@")[0]!, email, groups: names(g.groups) }, today: day, now: at, before, ...(g.facts ? { known: factsOf(json(g.facts, "--facts"), books) } : {}) });
      return { text: [why({ on: o?.id ?? "The answer", ...v }), ...(v.go === "ask" ? v.ask ?? [] : []).map(agree)].join("\n"), data: v };
    },
  },
  {
    name: "rules holds", about: "Which rules can hold at a call, and what each would do, worked out without running it", does: "read",
    args: [{ name: "call", about: "The call, e.g. xero.accounting.payments.create", type: "text", place: true, required: true }, { ...book, name: "books", about: "Only these rule books", type: "list", place: false, required: false }, { name: "given", about: "What is already known to be sent, as JSON", type: "text" }],
    async run({ call, books, given }, here) {
      const o = here.catalogue.get(call);
      if (!o) throw new Mistake(`There is no call "${call}"`);
      const k = knownCall(o), all = holding((names(books).length ? names(books) : bookNames(here.root)).map((n) => sound(file(here.root, n))), { call: k.call, platform: k.platform, record: k.record, effect: k.effect }, { given: json(given ?? "{}", "--given") }, today());
      return { text: all.length ? all.map((h) => `${h.id} ${h.does}${h.always ? " every time" : h.when ? ` when ${h.when}` : ""}: ${h.says} (${h.how})`).join("\n") : `No rule can hold at ${o.id}.`, data: all };
    },
  },
  {
    name: "rules draft", about: "Takes a policy clause by clause: shows the next clause, takes back the rules it makes, and refuses any whose quote is not in the document", does: "files",
    args: [{ name: "file", about: "The policy: PDF, Word, Markdown, web page or text", type: "text", place: true, required: true }, { ...book, place: false }, { name: "clause", about: "The clause being answered, as it was shown", type: "text" }, { name: "give", about: "The rules it makes, as a JSON list", type: "text" }, { name: "none", about: "Or why it makes no rule", type: "text" }, { name: "title", about: "Title of a new book", type: "text" }],
    async run(g, here) {
      if (!isBookName(g.book ?? "")) throw new Mistake("Name the book with lowercase letters, digits and dashes, e.g. --book payables");
      const { draft, fresh } = await openDraft(here, g.file, g.book);
      const news = fresh ? `The document has changed: ${count(fresh, "clause")} to look at again.\n\n` : "";
      if (g.give === undefined && g.none === undefined) { keep(here.root, draft); return nextClause(draft, next(draft), news); }
      if (g.give !== undefined && g.none !== undefined) throw new Mistake("Give either rules or why there are none");
      const at = g.clause ?? next(draft)?.at, clause = draft.clauses.find((c) => c.at === at);
      if (!clause) throw new Mistake(`${draft.file} has no clause "${at}"`, [`patchbay rules draft ${g.file} --book ${g.book}`]);
      if (g.none !== undefined) {
        if (String(g.none).trim().length < 5) throw new Mistake("Say why this clause makes no rule, for whoever checks the book later");
        const had = draft.done[clause.at]; if (had && "rules" in had && had.rules.length) throw new Mistake(`${clause.at} already made ${had.rules.join(", ")}: take them out of rules/${g.book}.yaml first`);
        draft.done[clause.at] = { none: String(g.none).trim() }; keep(here.root, draft);
        return nextClause(draft, next(draft), news);
      }
      const rules = [json(g.give, "--give")].flat() as Rule[];
      if (!rules.length || rules.some((r) => !r || typeof r !== "object")) throw new Mistake("Give a list of at least one rule, or --none with the reason");
      const old = existsSync(bookPath(here.root, g.book)) ? file(here.root, g.book) : readBook(newBook(g.book, g.title ?? g.book, `From ${draft.file}`), g.book);
      const had = sound(old), wrong = refuse(draft, clause, rules, new Set(had.rules.map((r) => r.id)));
      if (wrong.length) throw new Mistake(`Not taken:\n${wrong.map((w) => `  ${w}`).join("\n")}`);
      const whole = rules.map((r): Rule => ({ ...r, from: { file: draft.file, at: clause.at, quote: r.from!.quote! } }));
      const made = readBook(withMore(old, { rules: whole }), g.book);
      // What is wrong with these rules alone is refused; that they disagree with another is told, and settled in the book.
      const ids = new Set(whole.map((r) => r.id)), looked = made.book ? checkFiles([made], here).findings : [];
      const bad = [...made.faults.map((f) => f.says), ...looked.filter((f) => f.level === "stop" && ["unread", "unknown", "kind", "test", "stuck"].includes(f.kind) && (f.rules ?? [f.at[1] ?? ""]).some((id) => ids.has(id))).map((f) => `${f.says}${f.pointed ? `\n${f.pointed}` : ""}${f.fixes?.length ? `\n    try: ${f.fixes[0]}` : ""}`)];
      if (bad.length) throw new Mistake(`Not taken:\n${bad.map((w) => `  ${w}`).join("\n")}`);
      mkdirSync(join(here.root, "rules"), { recursive: true });
      save(bookPath(here.root, g.book), made.text);
      const before = draft.done[clause.at]; draft.done[clause.at] = { rules: [...(before && "rules" in before ? before.rules : []), ...ids] }; keep(here.root, draft);
      const quarrels = looked.filter((f) => f.kind === "disagree" && f.rules?.some((id) => ids.has(id)));
      return nextClause(draft, next(draft), `${news}Taken: ${[...ids].join(", ")}.${quarrels.length ? `\nTo settle:\n${quarrels.map((f) => `  ${f.says}`).join("\n")}` : ""}\n\n`);
    },
  },
  {
    name: "rules whatif", about: "Judges past calls again by a changed rule book and shows which would come out differently", does: "read", thinks: true,
    args: [{ ...book, about: "The rule book as it is" }, { name: "past", about: "The calls, as kept: a file with one JSON object on each line", type: "text", required: true }, { name: "to", about: "The changed book, as a file; without it, the book as it is against what was decided then", type: "text" }],
    async run(g, here) {
      const was = sound(file(here.root, g.book)), to = g.to ? readBook(readFileSync(inside(here.root, g.to), "utf8")) : undefined;
      const past = readFileSync(inside(here.root, g.past), "utf8").split("\n").flatMap((l, i): Past[] => { if (!l.trim()) return []; const p = json(l, `Line ${i + 1} of ${g.past}`); if (!p?.on || !p.fields || !p.at || !p.person) throw new Mistake(`Line ${i + 1} of ${g.past} is not a call as it was kept`); return [{ before: [], readings: [], rulings: [], read: {}, ...p }]; });
      const got = await whatIf(past, [to ? sound({ ...to, name: g.to }) : was], { ...(to ? { was: [was] } : {}), ...(here.think ? { reader: modelReader(here.think as Parameters<typeof modelReader>[0]) } : {}) });
      const n = (way: string) => got.different.filter((d) => d.way === way).length;
      return { data: got, text: `${count(got.looked, "call")} judged again: ${got.same} the same, ${got.different.length} different${got.different.length ? ` (${n("stricter")} stricter, ${n("looser")} looser, ${n("other")} otherwise)` : ""}${got.unsure.length ? `, ${got.unsure.length} that cannot be told` : ""}.${got.different.map((d) => `\n  ${d.at.slice(0, 10)} ${d.on}, ${d.person}: ${d.was}, now ${d.now}${d.by.length ? ` (${d.by.join(", ")})` : ""}`).join("")}${got.unsure.map((u) => `\n  ${u.at.slice(0, 10)} ${u.on}: ${u.why}`).join("")}` };
    },
  },
];
