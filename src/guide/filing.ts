// Starting from files, on the full screen: a folder is dropped, findings arrive as they are read, each is kept or left out with one
// key, and Enter shows the lines it came from. What is kept is then laid out as a plan, like a sentence.
import { Mistake } from "../cli/types.ts";
import { anyKept, KINDS, type Files, type Finding } from "./files.ts";
import { clean, Field, wrap, type Drawn, type Key, type Line } from "./screen.ts";
import { KeysView, List, type App, type Item, type View } from "./terminal.ts";
import type { Plan } from "./types.ts";
import { cap, plural } from "./words.ts";

const put = (out: Drawn, text: string, w: number, style?: Line[number][1], most = 6) => { for (const l of wrap(clean(text), w).slice(0, most)) out.lines.push([[l, style]]); };
const MARK = { kept: "✓", changed: "✓", "left out": "x" } as const;
type Open = (plan: Plan, rules: number, make: (off: string[]) => Promise<void>) => void;

/** What is about to be read, and by whom: nothing is opened before a person says so. */
export class ReadView implements View {
  full = true; #app: App; #list: List; #says: string; #paths: string[]; #asked: string; #go: Open;
  constructor(app: App, it: { paths: string[]; asked: string; files: number; who: { model: boolean; name: string } }, go: Open) {
    this.#app = app; this.#paths = it.paths; this.#asked = it.asked; this.#go = go; this.#says = `${plural(it.files, "file")} in ${it.paths.join(", ")}`;
    this.#list = new List([...(it.who.model ? [{ id: "model", label: `Let ${it.who.name} read them`, about: "Finds the most. Names and numbers are taken out here first. It costs money, and above a few dollars it asks again with the sum" }] : []), { id: "plain", label: "Look for plain patterns", about: it.who.model ? "Sums, times, must and never. Nothing leaves this machine" : "Sums, times, must and never. Nothing leaves this machine. With a model signed in, far more is found" }]);
  }
  keys(): [string, string][] { return [["Enter", "read them"], ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { const out: Drawn = { lines: [[], [["Start from these files?", "bold"]]] }; put(out, this.#says, w); put(out, "Documents, transcripts, tickets and tables are read. Whatever cannot be is listed.", w, "dim"); out.lines.push([], ...this.#list.draw(w, Math.max(4, h - out.lines.length))); return out; }
  key(k: Key): boolean {
    if (k.name === "escape") { this.#app.shut(); return true; }
    if (k.name === "enter") { const v = new FoundView(this.#app, this.#go); this.#app.shut(); this.#app.open(v); v.read((hear) => this.#app.s.shop.files!.add(this.#paths, { ...(this.#asked ? { asked: this.#asked } : {}), plain: this.#list.now!.id === "plain" }, hear)); return true; }
    return this.#list.key(k);
  }
}

/** The findings. They can be gone through while more arrive. */
export class FoundView implements View {
  full = true; #app: App; #now: Files | undefined; #list = new List([]); #busy = ""; #go: Open;
  constructor(app: App, go: Open, now?: Files) { this.#app = app; this.#go = go; if (now) this.#take(now); }
  keys(): [string, string][] { return [["y", "keep"], ["n", "leave out"], ["Enter", "its lines"], ["A", "keep the rest"], ...(this.#now?.open.length ? [["o", "its questions"] as [string, string]] : []), ...(this.#now?.untaken.length ? [["v", "not taken"] as [string, string]] : []), ["g", "go on"], ["Esc", "back"]]; }
  /** Runs beside the keys: nobody waits for the last file before the first finding can be judged. */
  read(work: (hear: (now: Files, says?: string) => void) => Promise<Files>): void {
    this.#busy = "Reading";
    work((now, says) => { if (says) this.#busy = says; this.#take(now); this.#app.draw(); })
      .then((now) => { this.#busy = ""; this.#take(now); if (!now.found.length) this.#app.note = ["Nothing was found to go by. Say in a sentence what it should do.", "warn"]; }, (e: unknown) => { this.#busy = ""; this.#app.note = [e instanceof Mistake ? `${cap(e.message).replace(/[.]$/, "")}.` : "It could not be read to the end. What was found so far is kept.", "warn"]; })
      .finally(() => this.#app.draw());
  }
  /** Stays on the finding it stood on, wherever the list has grown. */
  #take(now: Files) {
    this.#now = now; const at = this.#list.now?.id, items = now.found.map((f): Item => ({ id: f.id, label: `${f.decided ? MARK[f.decided] : f.ask ? "?" : "·"} ${f.says}`, about: f.ask && !f.decided ? `${f.stands}. ${f.ask.says}` : f.stands, head: KINDS[f.kind], ...(f.decided === "left out" ? { style: "dim" as const } : {}) }));
    const i = items.findIndex((x) => x.id === at); this.#list.items = items; this.#list.at = Math.max(0, i < 0 ? Math.min(this.#list.at, items.length - 1) : i);
  }
  #one(): Finding | undefined { return this.#now?.found.find((f) => f.id === this.#list.now?.id); }
  draw(w: number, h: number): Drawn {
    const n = this.#now, out: Drawn = { lines: [[[n?.title ?? "Files", "bold"]]] }, left = n?.found.filter((f) => !f.decided).length ?? 0, kept = n?.found.filter((f) => f.decided && f.decided !== "left out").length ?? 0;
    put(out, n ? [`${n.read} of ${plural(n.of, "file")} read`, `${plural(n.found.length, "finding")}`, kept ? `${kept} kept` : "", left ? `${left} to look at` : "", n.hidden ? `${plural(n.hidden, "name or number", "names and numbers")} taken out` : ""].filter(Boolean).join(", ") : "Opening the files", w, "dim", 2);
    if (this.#busy) out.lines.push([[`${this.#busy.replace(/[.…]+$/, "")}…`, "accent"]]);
    if (n?.failed.length) put(out, `Not read: ${n.failed.slice(0, 3).map((f) => `${f.file}${f.says ? ` (${f.says.replace(/[.]$/, "")})` : ""}`).join(", ")}${n.failed.length > 3 ? ` and ${n.failed.length - 3} more` : ""}`, w, "warn", 2);
    if (n?.open.length && !this.#busy) out.lines.push([[`${plural(n.open.length, "question")} that the files leave open: press o`, "warn"]]);
    if (n?.untaken.length && !this.#busy) out.lines.push([[`${plural(n.untaken.length, "thing")} offered and not taken: press v`, "dim"]]);
    out.lines.push([]); if (this.#list.items.length) out.lines.push(...this.#list.draw(w, Math.max(4, h - out.lines.length))); return out;
  }
  #decide(is: "kept" | "left out" | null, choice?: number) { const f = this.#one(); if (!f) return; this.#take(this.#app.s.shop.files!.decide(this.#now!.name, f.id, is, choice)); if (is !== null) { const on = this.#now!.found.findIndex((x, i) => i > this.#list.at && !x.decided); if (on >= 0) this.#list.at = on; } }
  key(k: Key): boolean {
    const c = k.name === "text" && !k.alt ? k.text : undefined, files = this.#app.s.shop.files!, n = this.#now;
    if (k.name === "escape") { if (this.#busy) files.stop(); this.#app.shut(); return true; }
    if (c === "h") { this.#app.open(new KeysView(this.#app, [...this.keys(), ["u", "neither keep nor leave out"], ["↑↓", "move"]])); return true; }
    if (!n) return false;
    const f = this.#one(), lines = () => this.#app.open(new LinesView(this.#app, f!, (is, choice) => this.#decide(is, choice)));
    // Two sayings that differ: which holds has to be said, and cannot be passed over with a yes.
    if (c === "y" && f) { if (f.ask && !f.decided) lines(); else this.#decide("kept"); return true; }
    if (c === "n" && f) { this.#decide("left out"); return true; } if (c === "u" && f) { this.#decide(null); return true; }
    if (k.name === "enter" && f) { lines(); return true; }
    if (c === "A") { let now = n; for (const x of n.found) if (!x.decided && !x.ask && x.sure) now = files.decide(n.name, x.id, "kept"); this.#take(now); const rest = now.found.filter((x) => !x.decided).length; this.#app.note = [rest ? `Kept what the files agree on. ${plural(rest, "finding")} still ${rest === 1 ? "wants" : "want"} a look.` : "All of it is looked at.", "ok"]; return true; }
    if (c === "o" && n.open.length) { this.#app.open(new OpenView(this.#app, () => this.#now!, (now) => this.#take(now), (name) => this.read((hear) => files.again(name, hear)))); return true; }
    if (c === "v" && n.untaken.length) { this.#app.open(new UntakenView(this.#app, n, (now) => this.#take(now))); return true; }
    if (c === "g") {
      if (this.#busy) { this.#app.note = ["It is still being read. Go on when that is done.", "warn"]; return true; }
      if (!anyKept(n)) { this.#app.note = ["Nothing is kept yet. y keeps the one you stand on, A all that the files agree on.", "warn"]; return true; }
      const { plan, rules } = this.#app.s.planRead(n.name); this.#go(plan, rules, (off) => this.#app.s.beginRead(n.name, plan, off)); return true;
    }
    return this.#list.key(k);
  }
}

/** One finding with the lines it came from. */
class LinesView implements View {
  full = true; #app: App; #f: Finding; #top = 0; #most = 0; #decide: (is: "kept" | "left out" | null, choice?: number) => void;
  constructor(app: App, f: Finding, decide: (is: "kept" | "left out" | null, choice?: number) => void) { this.#app = app; this.#f = f; this.#decide = decide; }
  keys(): [string, string][] { return [...(this.#f.ask ? [[`1-${this.#f.ask.choices.length}`, "which holds"] as [string, string]] : [["y", "keep"] as [string, string]]), ["n", "leave out"], ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn {
    const f = this.#f, out: Drawn = { lines: [] }; put(out, f.says, w, "bold"); put(out, `${cap(f.stands)}.`, w, "dim"); if (f.ask) { put(out, f.ask.says, w, "warn"); f.ask.choices.forEach((c, i) => put(out, `${i + 1}  ${c}`, w)); }
    const text: Line[] = [...f.more.flatMap((m): Line[] => wrap(clean(m), w).map((l): Line => [[l]])), ...f.lines.flatMap((g): Line[] => [[], [[g.head, "accent"]], ...g.from.flatMap((p): Line[] => [[[`${p.file}${p.at ? `, ${p.at}` : ""}`, "dim"]], ...wrap(clean(p.words), w - 2).map((l): Line => [["  "], [l]])])])], room = Math.max(3, h - out.lines.length);
    this.#most = Math.max(0, text.length - room); this.#top = Math.min(this.#top, this.#most); out.lines.push(...text.slice(this.#top, this.#top + room)); return out;
  }
  key(k: Key): boolean {
    const c = k.name === "text" && !k.alt ? k.text : undefined, done = (is: "kept" | "left out", choice?: number) => { this.#app.shut(); this.#decide(is, choice); return true; };
    if (k.name === "escape") { this.#app.shut(); return true; } if (c === "n") return done("left out"); if (c === "y" && !this.#f.ask) return done("kept");
    if (this.#f.ask && c && Number(c) >= 1 && Number(c) <= this.#f.ask.choices.length) return done("kept", Number(c) - 1);
    const by = k.name === "up" ? -1 : k.name === "down" ? 1 : k.name === "page-up" ? -8 : k.name === "page-down" ? 8 : 0; if (by) this.#top = Math.max(0, Math.min(this.#most, this.#top + by)); return !!by;
  }
}

/** What was offered and is no finding, each with the reason. A person may take one in all the same. */
class UntakenView implements View {
  full = true; #app: App; #list = new List([]); #now: Files; #take: (now: Files) => void;
  constructor(app: App, now: Files, take: (now: Files) => void) { this.#app = app; this.#now = now; this.#take = take; this.#load(); }
  #load() { this.#list.items = this.#now.untaken.map((u, i) => ({ id: u.id ?? `${i}`, label: `${u.is ? MARK[u.is] : "·"} ${u.says}`, about: u.why, ...(u.is === "left out" ? { style: "dim" as const } : {}) })); }
  keys(): [string, string][] { return [...(this.#now.untaken.some((u) => u.id) ? [["y", "take it in anyway"], ["n", "leave it"], ["u", "neither"]] as [string, string][] : []), ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { return { lines: [[["Offered and not taken", "bold"]], [], ...this.#list.draw(w, h - 2)] }; }
  key(k: Key): boolean {
    if (k.name === "escape") { this.#app.shut(); return true; }
    const c = k.name === "text" && !k.alt ? k.text : "", id = this.#now.untaken[this.#list.at]?.id; if (!c || !"ynu".includes(c)) return this.#list.key(k);
    if (id) { this.#now = this.#app.s.shop.files!.decide(this.#now.name, id, c === "y" ? "kept" : c === "n" ? "left out" : null); this.#take(this.#now); this.#load(); } return true;
  }
}

/** What the files do not say, one question after the other. An answer is picked or typed. */
class OpenView implements View {
  full = true; #app: App; #now: () => Files; #take: (now: Files) => void; #again: (name: string) => void; #list: List | undefined; #field = new Field(); #id = ""; #passed = new Set<string>();
  constructor(app: App, now: () => Files, take: (now: Files) => void, again: (name: string) => void) { this.#app = app; this.#now = now; this.#take = take; this.#again = again; this.#load(); }
  #load(): boolean { const o = this.#now().open.find((x) => !this.#passed.has(x.id)); this.#id = o?.id ?? ""; this.#field = new Field(); this.#list = o?.choices?.length ? new List(o.choices.map((c) => ({ id: c, label: c }))) : undefined; return !!o; }
  keys(): [string, string][] { return [["Enter", "take it"], ["Tab", "leave it open"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn {
    const o = this.#now().open.find((x) => x.id === this.#id), out: Drawn = { lines: [[]] }; if (!o) return out;
    put(out, o.says, w, "bold"); put(out, o.why, w, "dim"); out.lines.push([]);
    if (this.#list) out.lines.push(...this.#list.draw(w, Math.max(3, h - out.lines.length))); else { const f = this.#field.lines(w - 3, 1); out.cursor = { row: out.lines.length, col: f.col + 2 }; out.lines.push([["› ", "accent"], [f.lines[0]!]]); } return out;
  }
  key(k: Key): boolean {
    if (k.name === "escape") { this.#app.shut(); return true; }
    if (k.name === "tab") { this.#passed.add(this.#id); if (!this.#load()) this.#app.shut(); return true; }
    if (k.name !== "enter") return this.#list ? this.#list.key(k) : this.#field.key(k);
    const id = this.#id, pick = this.#list ? this.#list.now!.id : this.#field.text.trim(); if (!pick) return true;
    const now = this.#app.s.shop.files!.answer(this.#now().name, id, pick); this.#take(now);
    // A price that was agreed to is for reading: it is read again, now by the model.
    if (id === "price") { this.#app.shut(); if (/^yes/i.test(pick)) this.#again(now.name); return true; }
    if (!this.#load()) this.#app.shut(); return true;
  }
}
