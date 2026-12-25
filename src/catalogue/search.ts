// Ranked search over every call: BM25 across title, record, path, name and note, with word stems, a short list of work
// words that mean the same, and the platform read out of the sentence. The table is made once by tools/compile.ts.
import type { Effect } from "./types.ts";
import type { PlatformFile } from "./store.ts";
import { singular, stem, words } from "./words.ts";

const EFFECTS: Effect[] = ["read", "create", "change", "delete", "send", "money", "access"];
const K = 1.2;
/** Field weights, and how much a long field counts against itself. */
const FIELDS = { action: [2.2, 0.2], record: [3.2, 0.75], title: [2, 0.5], path: [1.3, 0.6], alias: [0.8, 0.6], note: [0.5, 0.75] } as const;
const USUAL = { action: 1, record: 1.8, title: 5, path: 5, alias: 4, note: 22 } as const;

/** Words that stand for the same thing at work. The first is what the others are filed under. */
const SAME: string[][] = [
  ["supplier", "vendor", "payee", "creditor"], ["employee", "worker", "staff", "teammate", "colleague"], ["bill", "supplier invoice", "vendor bill", "purchase invoice", "vendor invoice"], ["leave", "time off", "absence", "holiday", "vacation", "pto"],
  ["ticket", "incident", "case", "issue"], ["customer", "client", "account", "company", "debtor", "organization", "organisation", "org"], ["contact", "person", "people"], ["deal", "opportunity"],
  ["message", "dm", "chat"], ["email", "mail"], ["folder", "directory"], ["file", "document", "attachment"], ["meeting", "event", "appointment"], ["calendar", "schedule"], ["repository", "repo", "project"], ["pull request", "pr", "merge request"],
  ["job", "requisition", "vacancy", "position", "opening"], ["candidate", "applicant"], ["expense", "expense report", "claim"], ["payment", "pay"], ["payslip", "pay slip", "paystub", "pay stub", "payrun"], ["payroll", "pay run"], ["purchase order", "po"], ["sales order", "so"],
  ["product", "item", "sku"], ["stock", "inventory"], ["price", "rate"], ["account", "ledger account", "gl account"], ["journal", "journal entry", "gl entry"], ["quote", "estimate", "proposal", "quotation"], ["subscription", "plan"], ["comment", "note", "reply"], ["group", "team"], ["channel", "conversation", "room"],
  ["user", "member", "person", "people"], ["subscriber", "member"], ["email", "message"], ["file", "content"], ["share", "permission"], ["availability", "free busy", "freebusy"], ["row", "value", "record"], ["reaction", "react", "emoji"], ["status", "transition", "stage"], ["signature", "envelope"], ["audience", "list"], ["bulk", "ingest", "batch"],
  ["knowledge", "article", "kb"], ["field", "property", "attribute", "column"], ["list", "table"], ["report", "statement"], ["salary", "compensation", "pay"], ["department", "supervisory organization", "org unit"], ["timesheet", "time entry", "time block", "hour"], ["task", "todo", "to do", "action item"], ["branch", "ref"], ["workflow", "automation", "flow", "action"], ["photo", "picture", "image", "avatar"], ["phone", "telephone", "mobile"], ["address", "location"], ["bank feed", "bank statement"], ["credit note", "credit memo", "supplier credit"],
];
/** What people say for each kind of doing. The first of each is the class. */
const DO: string[][] = [
  ["list", "list", "find", "search", "show", "get", "see", "look", "fetch", "read", "view", "query", "retrieve", "check", "which", "what", "who", "browse", "lookup", "describe", "all"],
  ["search", "search", "find", "look", "lookup"],
  ["create", "create", "add", "new", "make", "raise", "log", "open", "submit", "insert", "register", "enter", "record", "post", "put", "start", "book", "import", "set up", "hire", "write", "append", "schedule", "load", "request"],
  ["update", "update", "change", "edit", "modify", "amend", "set", "correct", "rename", "patch", "replace", "move", "adjust", "mark", "put", "transition", "upsert", "complete", "finish"],
  ["delete", "delete", "remove", "destroy", "erase", "purge", "clear", "drop"],
  ["send", "send", "email", "notify", "post", "publish", "message", "reply", "forward", "share", "invite"],
  ["approve", "approve", "accept", "authorise", "authorize", "sign off", "confirm"], ["reject", "reject", "decline", "deny", "refuse"], ["cancel", "cancel", "void", "stop", "abort", "withdraw", "close"],
  ["pay", "pay", "transfer", "payout", "settle", "charge"], ["refund", "refund", "return"], ["assign", "assign", "allocate", "give", "attach", "associate", "link"], ["upload", "upload", "attach"], ["download", "download", "export"], ["merge", "merge", "combine"], ["archive", "archive", "close"], ["grant", "grant", "give", "allow"], ["disable", "disable", "suspend", "deactivate", "block", "lock"], ["enable", "enable", "activate", "unlock", "unsuspend"], ["run", "run", "execute", "trigger", "start", "launch", "dispatch"],
];
const STOP = new Set("a an the of in on at to for from my our your his her their its this that these those with by and or is are be it me i we you into as using via please can could would should want need up out new some any one someone somebody something".split(" "));

export interface Table {
  /** Number of documents, and one entry each of the arrays below. */
  id: string[]; title: string[]; effect: string; platform: number[]; old: number[]; depth: string;
  platforms: string[];
  terms: string[];
  /** Postings: for each term its documents as gaps and a weight, packed and written as base64. */
  posts: string; at: number[];
  /** Local table only: hash of the shared one it was made beside. */
  beside?: string;
}

const terms = (text: string) => words(text).filter((w) => !STOP.has(w)).map(stem);
const verbClass = new Map<string, string[]>();
for (const [name, ...all] of DO) for (const w of all) { const k = words(w).map(stem).join(" "); verbClass.set(k, [...(verbClass.get(k) ?? []), stem(name!)]); }

interface Doc { id: string; title: string; note?: string; record: string; alias?: string; path: string; effect: Effect; platform: string; old: boolean; action?: string }
const docsOf = (file: PlatformFile): Doc[] => file.operations.map((o) => ({ id: o.id, title: o.title, ...(o.note ? { note: o.note } : {}), record: o.record, ...(o.alias ? { alias: o.alias } : {}), path: o.id.split(".").slice(1, -1).join(" ") + " " + o.call.path, effect: o.effect, platform: file.platform, old: !!o.deprecated }));

/** Everything the search needs, small enough to load at once. */
export function searchTable(files: Iterable<PlatformFile>): Table {
  const id: string[] = [], title: string[] = [], platform: number[] = [], old: number[] = [], platforms: string[] = [];
  let effect = "", depth = "";
  const posts = new Map<string, [number, number][]>();
  for (const file of files) {
    const p = platforms.push(file.platform) - 1;
    for (const d of docsOf(file)) {
      const n = id.push(d.id) - 1;
      title.push(d.title); platform.push(p); if (d.old) old.push(n);
      effect += EFFECTS.indexOf(d.effect); depth += Math.min(9, d.id.split(".").length - 2);
      const action = d.id.split(".").at(-1)!.replace(/-(by|in)-.*$/, "");
      const weigh = new Map<string, number>();
      const field = (name: keyof typeof FIELDS, list: string[]) => {
        if (!list.length) return;
        const [w, b] = FIELDS[name], norm = 1 - b + b * (list.length / USUAL[name]);
        for (const t of list) weigh.set(t, (weigh.get(t) ?? 0) + w / norm);
      };
      field("action", terms(action)); field("record", terms(d.record)); field("title", terms(d.title)); field("path", [...new Set(terms(d.path.replace(/\{[^}]*\}/g, " ")))]); field("alias", d.alias ? [...new Set(terms(d.alias))] : []); field("note", d.note ? terms(d.note) : []);
      for (const [t, w] of weigh) { let list = posts.get(t); if (!list) posts.set(t, (list = [])); list.push([n, Math.max(1, Math.min(255, Math.round(w * 16)))]); }
    }
  }
  return { id, title, effect, platform, old, depth, platforms, ...packed(posts) };
}
function packed(posts: Map<string, [number, number][]>): Pick<Table, "terms" | "posts" | "at"> {
  const all = [...posts.keys()].sort((a, b) => (a < b ? -1 : 1));
  const out: number[] = [], at: number[] = [];
  for (const t of all) { at.push(out.length); let last = -1; for (const [n, w] of posts.get(t)!) { let gap = n - last; last = n; while (gap > 127) { out.push((gap & 127) | 128); gap >>= 7; } out.push(gap, w); } }
  return { terms: all, posts: Buffer.from(out).toString("base64"), at: at.map((x, i) => (i ? x - at[i - 1]! : x)) };
}

/** The table with one platform's calls put in, or in place of those it had: the same table as made anew, in a small part of the time. `file` undefined: taken out. */
export function withPlatform(table: Table, name: string, file: PlatformFile | undefined): Table {
  const one = searchTable(file ? [file] : []), had = table.platforms.indexOf(name), next = table.platforms.findIndex((p) => p > name);
  const place = had >= 0 ? had : next < 0 ? table.platforms.length : next, taken = had >= 0 ? 1 : 0, added = file ? 1 : 0;
  // Calls stand in the order of their platforms.
  const from = table.platform.findIndex((p) => p >= place), start = from < 0 ? table.id.length : from, after = table.platform.findIndex((p) => p >= place + taken), end = after < 0 ? table.id.length : after;
  const shift = one.id.length - (end - start), splice = <T>(list: T[], more: T[]): T[] => [...list.slice(0, start), ...more, ...list.slice(end)];
  const posts = new Map<string, [number, number][]>();
  const walk = (t: Table, each: (term: string, n: number, w: number) => void) => {
    const bytes = Buffer.from(t.posts, "base64");
    let i = 0;
    t.terms.forEach((term, k) => {
      const stop = k + 1 < t.at.length ? i + t.at[k + 1]! : bytes.length;
      for (let doc = -1; i < stop;) { let gap = 0, by = 0, b = bytes[i++]!; while (b > 127) { gap |= (b & 127) << by; by += 7; b = bytes[i++]!; } doc += gap | (b << by); each(term, doc, bytes[i++]!); }
    });
  };
  const put = (term: string, n: number, w: number) => { const l = posts.get(term); if (l) l.push([n, w]); else posts.set(term, [[n, w]]); };
  walk(table, (t, n, w) => { if (n < start) put(t, n, w); });
  walk(one, (t, n, w) => put(t, n + start, w));
  walk(table, (t, n, w) => { if (n >= end) put(t, n + shift, w); });
  return {
    id: splice(table.id, one.id), title: splice(table.title, one.title), effect: table.effect.slice(0, start) + one.effect + table.effect.slice(end), depth: table.depth.slice(0, start) + one.depth + table.depth.slice(end),
    platform: [...table.platform.slice(0, start), ...one.platform.map(() => place), ...table.platform.slice(end).map((p) => p - taken + added)],
    old: [...table.old.filter((n) => n < start), ...one.old.map((n) => n + start), ...table.old.filter((n) => n >= end).map((n) => n + shift)],
    platforms: [...table.platforms.slice(0, place), ...(file ? [name] : []), ...table.platforms.slice(place + taken)], ...packed(posts),
  };
}

export interface Filter { platforms?: string[]; effects?: Effect[]; limit?: number }
export interface Hit { id: string; platform: string; effect: Effect; title: string; score: number; deprecated?: true }

/** A platform, or a part of one, by a name people use for it: Outlook is part of Microsoft 365. */
export interface Product {
  platform: string;
  /** Its own name, to show to people. */
  name: string;
  says: string[];
  /** Start of the ids of its calls, after the platform's: "me.messages". Absent: all of the platform. */
  in?: string[];
}
interface Form { words: string[]; plain: boolean; product: Product }
const IN = /^(in|from|via|using|into)$/, TO = /^(in|on|from|to|via|with|using|into|through|over)$/, DAY = /^(on|by|every|each|next|last|this|until|till|since|before|after|and|or)$/;

const capital = (list: string[], spelt: string) => new RegExp(`[a-z,] ${list.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("\\W+")}\\b`).test(spelt);

/** Finds products in a sentence, longest names first, so that "Jira Service Management" is not Jira. */
export class Names {
  #by = new Map<string, Form[]>();
  constructor(products: Product[]) {
    for (const product of products) for (const say of new Set(product.says.map((s) => words(s).join(" ")))) {
      const list = say.split(" "), first = list[0]!;
      if (first) this.#by.set(first, [...(this.#by.get(first) ?? []), { words: list, plain: PLAIN.has(say), product }]);
    }
    for (const list of this.#by.values()) list.sort((a, b) => b.words.length - a.words.length);
  }
  /** Every product named, in the order they stand, and where. An ordinary word such as "front" counts after "in", or with a capital. `spelt`: the sentence as written, in which a capital tells Teams from teams. */
  find(said: string[], spelt = ""): { product: Product; at: number; length: number }[] {
    const out: { product: Product; at: number; length: number }[] = [];
    for (let i = 0; i < said.length; i++) {
      const before = said[i - 1] ?? "";
      const forms = this.#by.get(said[i]!)?.filter((f) => {
        if (!f.words.every((w, k) => said[i + k] === w)) return false;
        const end = i + f.words.length === said.length;
        if (f.plain && said[i + f.words.length] === "of") return false;
        if (!f.plain || said.length <= f.words.length + 1 || IN.test(before) || (end && TO.test(before) && f.words[0] !== "monday")) return true;
        return capital(f.words, spelt) && !(f.words[0] === "monday" && DAY.test(before));
      }) ?? [];
      const longest = forms.filter((f) => f.words.length === forms[0]!.words.length);
      for (const f of longest) out.push({ product: f.product, at: i, length: f.words.length });
      if (longest.length) i += longest[0]!.words.length - 1;
    }
    return out;
  }
}

/** A number for each call, most of them none. Kept from one search to the next, for a new one of every size takes longer than the search. */
class Sums {
  at: Float64Array; seen: Int32Array; n = 0;
  constructor(size: number) { this.at = new Float64Array(size); this.seen = new Int32Array(size); }
  most(doc: number, s: number) { const had = this.at[doc]!; if (had === 0) { this.seen[this.n++] = doc; this.at[doc] = s; } else if (had < s) this.at[doc] = s; }
  add(doc: number, s: number) { if (this.at[doc] === 0) this.seen[this.n++] = doc; this.at[doc]! += s; }
  clear() { for (let i = 0; i < this.n; i++) this.at[this.seen[i]!] = 0; this.n = 0; }
}

export class Search {
  #spare: Sums[] = [];
  #sums(): Sums { return this.#spare.pop() ?? new Sums(this.#t.id.length); }
  #done(s: Sums) { s.clear(); this.#spare.push(s); }
  #t: Table; #posts: Buffer; #start: Uint32Array; #term: Map<string, number>; #old: Set<number>;
  #names: Names;
  #same = new Map<string, string[][]>();

  constructor(table: Table, names?: Names) {
    this.#t = table;
    this.#posts = Buffer.from(table.posts, "base64");
    this.#start = new Uint32Array(table.at.length + 1);
    let sum = 0;
    table.at.forEach((x, i) => { sum += x; this.#start[i] = sum; });
    this.#start[table.at.length] = this.#posts.length;
    this.#term = new Map(table.terms.map((t, i) => [t, i]));
    this.#old = new Set(table.old);
    this.#names = names ?? new Names(table.platforms.map((id) => ({ platform: id, name: id, says: [id] })));
    for (const group of SAME) { const all = group.map((g) => words(g).map(stem)); for (const g of all) { const k = g.join(" "); this.#same.set(k, [...(this.#same.get(k) ?? []), ...all.filter((x) => x.join(" ") !== k)]); } }
  }

  /** Adds up one term over its documents, best way of matching each. */
  #add(term: string, weight: number, into: Sums, idf?: number): void {
    const n = this.#term.get(term);
    if (n === undefined) return;
    let i = this.#start[n]!;
    const end = this.#start[n + 1]!, posts = this.#posts;
    const rare = idf ?? this.#idf(n);
    for (let doc = -1; i < end;) {
      let gap = 0, shift = 0, b = posts[i++]!;
      while (b > 127) { gap |= (b & 127) << shift; shift += 7; b = posts[i++]!; }
      doc += gap | (b << shift);
      const w = posts[i++]! / 16;
      into.most(doc, (weight * rare * (w * (K + 1))) / (w + K));
    }
  }
  #count(n: number): number { let c = 0; for (let i = this.#start[n]!; i < this.#start[n + 1]!; i++) { while (this.#posts[i]! > 127) i++; i++; c++; } return c; }
  #idfs = new Map<number, number>();
  #idf(n: number): number { let v = this.#idfs.get(n); if (v === undefined) { const c = this.#count(n), all = this.#t.id.length; v = Math.log(1 + (all - c + 0.5) / (c + 0.5)); this.#idfs.set(n, v); } return v; }

  find(ask: string, filter: Filter = {}): Hit[] {
    const t = this.#t;
    let said = words(ask);
    let only = filter.platforms ? new Set(filter.platforms.map((p) => t.platforms.indexOf(p)).filter((p) => p >= 0)) : undefined;
    if (filter.platforms && !only!.size) return [];
    // "… in Workday": a platform named in the sentence narrows the search, and its name is not searched for.
    let inside: string[] | undefined;
    if (!only) {
      const all = this.#names.find(said, ask), first = all[0], here = all.filter((n) => n.at === first?.at && t.platforms.includes(n.product.platform));
      if (first && here.length) {
        only = new Set(here.map((n) => t.platforms.indexOf(n.product.platform)));
        if (here.every((n) => n.product.in)) inside = here.flatMap((n) => n.product.in!.map((i) => `${n.product.platform}.${i}.`));
        said = [...said.slice(0, first.at), ...said.slice(first.at + first.length)];
        while (/^(in|on|from|to|via|with|using|into)$/.test(said.at(-1) ?? "")) said.pop();
      }
    }
    // Parts of the sentence: what is done, what it is done to, and by what it is looked up, which counts for less.
    const parts: { words: string[]; weight: number }[] = [];
    let weight = 1;
    let doing: string[] = [];
    for (let i = 0; i < said.length; i++) {
      const w = said[i]!;
      if (/^(by|with|whose|where|using|for|from|to|about|when)$/.test(w) && i > 1) { weight = w === "for" || w === "from" || w === "to" ? 0.6 : 0.35; continue; }
      if (STOP.has(w)) continue;
      const s = stem(w);
      if (i === 0 && verbClass.has(s)) doing = verbClass.get(s)!;
      const two = said[i + 1] ? `${s} ${stem(said[i + 1]!)}` : "";
      if (two && this.#same.has(two)) { parts.push({ words: two.split(" "), weight }); i++; } else parts.push({ words: [s], weight });
    }
    if (!parts.length) return [];

    const total = this.#sums(), hits = this.#sums();
    let whole = 0;
    parts.forEach((part, i) => {
      const verb = i === 0 && doing.length > 0;
      const best = this.#sums();
      const w = part.weight * (verb ? 0.7 : 1);
      whole += part.weight * (verb ? 0.5 : 1);
      const several = (list: string[], weight: number) => {
        if (list.length === 1) { this.#add(list[0]!, weight, best); return; }
        const each = list.map((x) => { const m = this.#sums(); this.#add(x, weight / Math.sqrt(list.length), m); return m; }), one = each[0]!;
        for (let i = 0; i < one.n; i++) { const doc = one.seen[i]!; let sum = one.at[doc]!; for (let k = 1; k < each.length; k++) { const more = each[k]!.at[doc]!; if (!more) { sum = 0; break; } sum += more; } if (sum) best.most(doc, sum); }
        for (const m of each) this.#done(m);
      };
      several(part.words, w);
      if (verb) for (const c of doing) this.#add(c, w * 0.9, best);
      for (const other of this.#same.get(part.words.join(" ")) ?? []) several(other, w * 0.75);
      if (part.words.length > 1) for (const one of part.words) this.#add(one, w * 0.4, best);
      const counts = part.weight * (verb ? 0.5 : 1);
      for (let i = 0; i < best.n; i++) { const doc = best.seen[i]!; if (only && !only.has(t.platform[doc]!)) continue; total.add(doc, best.at[doc]!); hits.add(doc, counts); }
      this.#done(best);
    });
    const effects = filter.effects && new Set(filter.effects.map((e) => String(EFFECTS.indexOf(e))));
    const ranked: [number, number][] = [];
    const limit = filter.limit ?? 10;
    // Only what could still be among the first is put in order, and only those are looked at closely.
    const keep = Math.max(limit, 300);
    let floor = 0;
    const order = () => ranked.sort((a, b) => b[1] - a[1] || t.id[a[0]]!.length - t.id[b[0]]!.length || (t.id[a[0]]! < t.id[b[0]]! ? -1 : 1));
    for (let i = 0; i < total.n; i++) {
      const doc = total.seen[i]!, s = total.at[doc]!;
      if (effects && !effects.has(t.effect[doc]!)) continue;
      const share = hits.at[doc]! / whole;
      let score = s * share * (1 - 0.04 * Number(t.depth[doc]));
      if (this.#old.has(doc)) score *= 0.6;
      if (inside && !inside.some((i) => t.id[doc]!.startsWith(i))) score *= 0.5;
      if (score < floor) continue;
      ranked.push([doc, score]);
      if (ranked.length >= keep * 2) { order(); ranked.length = keep; floor = ranked.at(-1)![1]; }
    }
    this.#done(total); this.#done(hits);
    order();
    ranked.length = Math.min(ranked.length, keep);
    this.#closer(ranked, said, parts, doing, only, effects);
    return order().slice(0, limit).map(([doc, score]) => ({ id: t.id[doc]!, platform: t.platforms[t.platform[doc]!]!, effect: EFFECTS[Number(t.effect[doc])]!, title: t.title[doc]!, score: Math.round(score * 100) / 100, ...(this.#old.has(doc) ? { deprecated: true as const } : {}) }));
  }

  /** What the sum over words cannot tell: "get user" is one user and "list users" many, who asks to read wants nothing changed, and
   *  "a user" is a user before it is the photo of one. */
  #closer(ranked: [number, number][], said: string[], parts: { words: string[]; weight: number }[], doing: string[], only: Set<number> | undefined, effects: Set<string> | undefined): void {
    const t = this.#t, verb = doing.length > 0, near = new Set<string>(), main: Set<string>[] = [], own = parts.filter((_, i) => !(verb && i === 0)).map((p) => p.words);
    parts.forEach((part, i) => {
      const all = new Set([...part.words, ...(this.#same.get(part.words.join(" ")) ?? []).flat()]);
      for (const w of all) near.add(w);
      if (part.weight === 1 && !(verb && i === 0)) main.push(all);
    });
    const looks = verb && doing.includes("list"), named = said.slice(verb ? 1 : 0).filter((w) => !STOP.has(w)), end = named.findIndex((w) => /^(by|with|whose|where|using|for|from|to|about|when)$/.test(w)), thing = (end < 0 ? named : named.slice(0, end)).at(-1) ?? "";
    const one = looks && ONE.test(said[0]!) && !!thing && singular(thing) === thing, by = said.includes("by");
    for (const r of ranked) {
      const path = t.id[r[0]]!.split(".").slice(1).filter((s) => s !== "ref"), action = words(path.pop()!), acts = action.slice(1).map(stem), last = path.length && path.at(-1) !== "me" ? words(path.at(-1)!).map(stem) : [], effect = EFFECTS[Number(t.effect[r[0]])]!;
      const more = last.filter((w) => !near.has(w)).length;
      let k = 1 / (1 + 0.22 * more);
      // "me.send-mail" says what it is about in its last word.
      if (!more && main.length && main.every((m) => last.some((w) => m.has(w)) || acts.some((w) => m.has(w)))) k *= 1.15;
      // The very words asked for go before those that mean the same.
      const all = new Set([...path.flatMap(words).map(stem), ...acts]);
      for (const part of own) if (part.every((w) => all.has(w))) k *= 1.1;
      if (last.length && last.every((w) => own.some((part) => part.includes(w)))) k *= 1.12;
      for (const step of path.slice(1, -1)) if (!/^(me|users)$/.test(step) && !words(step).some((w) => near.has(stem(w)))) k *= 0.94;
      k *= 1 - 0.03 * Math.max(0, path.length - 2);
      const does = action[0] ?? "";
      k *= 1 - 0.06 * Math.min(5, action.slice(1).filter((w) => !near.has(stem(w)) && !STOP.has(w)).length);
      if (verb && looks !== (effect === "read")) k *= 0.5;
      if (verb && effect === "delete" && !doing.some((d) => /^(delet|cancel|disabl|archiv|reject)/.test(d))) k *= 0.5;
      if (looks) {
        const single = /^(get|info|retrieve|read|show)$/.test(does), many = /^(list|search|find|query)$/.test(does);
        if (one ? single : many && !(by && does === "list")) k *= one ? 1.25 : 1.1; else if (one ? many : single) k *= 0.85;
        if ((by || /^(search|find)$/.test(said[0]!)) && /^(search|find|query|lookup)$/.test(does)) k *= 1.2;
      }
      r[1] *= k;
    }
    // One call that searches everything a platform holds answers "search tickets" as well as any list of them.
    if (only && /^(search|find|look)$/.test(said[0]!)) {
      const top = Math.max(0, ...ranked.map((r) => r[1])) || 1, had = new Map(ranked.map((r) => [r[0], r]));
      for (const doc of this.#searches(only)) {
        if (effects && !effects.has(t.effect[doc]!)) continue;
        const s = top * (said[0] === "search" ? 0.96 : 0.7), r = had.get(doc);
        if (r) r[1] = Math.max(r[1], s); else ranked.push([doc, s]);
      }
    }
  }
  #whole = new Map<number, number[]>();
  /** Calls that search a whole platform or a whole API of it: "notion.search", "zendesk.support.search". */
  #searches(platforms: Set<number>): number[] {
    const t = this.#t;
    return [...platforms].flatMap((p) => {
      let list = this.#whole.get(p);
      if (!list) {
        const from = t.platform.indexOf(p), to = t.platform.lastIndexOf(p), under = new Map<string, number>(), at: [number, string][] = [];
        for (let doc = from; from >= 0 && doc <= to; doc++) {
          const steps = t.id[doc]!.split(".");
          if (steps.length > 3) under.set(steps[1]!, (under.get(steps[1]!) ?? 0) + 1);
          if (steps.at(-1) === "search" && steps.length <= 3) at.push([doc, steps.length === 3 ? steps[1]! : ""]);
        }
        // The word between is an API of the platform, not a kind of record, when much lies under it.
        this.#whole.set(p, (list = at.filter(([, api]) => !api || (under.get(api) ?? 0) >= 20).map(([doc]) => doc).slice(0, 5)));
      }
      return list;
    });
  }
}
/** Asked of one thing, unless its word is in the plural. */
const ONE = /^(get|read|show|view|fetch|retrieve|see|open|check|look|describe)$/;
/** Platform names that are also everyday words, so a sentence may hold one without meaning the platform. */
const PLAIN = new Set("abnormal affinity aha airship allegro alpaca apollo asana athena axiom backstage bill bird bob bookings box bridge buffer calendar canvas chat check checkout chef chorus clear clerk clever close clover cohere column compass concord conga connect copper cornerstone crisp customer day defender deputy discord docker docs doppler drift drive element entra excel finch float flow folk forms frame front gem glue gong grain greenhouse guru gusto harvest help honeycomb increase indeed inflow intercom ironclad iterable keep kit knock lambda lark later lattice lever line linear lithic looker loop mail make mercury merge messenger meta mistral mode monday mural neon notion oracle outlook outreach paddle people perk perplexity persona personal pinpoint pitch places plaid plain planner prefect productive proof pulse pylon rally ramp range relay remit remote render replicate resend sage salla sanity search segment sentry sheets signal slate snowflake spot sprout square starling sterling stream switch tabby tableau tasks teams tempo tenable tink tray twist unit ups vault wave weave wise workable workflow x zoom".split(" "));
