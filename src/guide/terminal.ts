// The guide in a terminal: the steps down the side, the agent drawn above and one question beneath it. Everything it does goes
// through a Session, as the page does. In a pipe, or with --plain, plain.ts asks the same questions one line at a time.
import { secretIn } from "./reply.ts";
import type { ReadStream, WriteStream } from "node:tty";
import { Mistake } from "../cli/types.ts";
import type { StepId } from "../server/api.ts";
import { platformName } from "./known.ts";
import { added } from "./parts.ts";
import { picture } from "./picture.ts";
import { plain } from "./plain.ts";
import { clean, Field, lookOf, row, Screen, wide, wrap, type Drawn, type Key, type Line, type Style } from "./screen.ts";
import { fellSays, type Session, type Took } from "./session.ts";
import type { Ask, Choice, Plan } from "./types.ts";
import { forPerson } from "./where.ts";
import { all, askedNext, cap, completed, lead, NOTHING_YET, notPlaced, plural, sent, uniq } from "./words.ts";
import type { Fell, Heard1, Waits } from "./workshop.ts";
import { SettingsView, SettingView, settingItems } from "./settings.ts";
import { AccessView } from "./access.ts";
import { FoundView, ReadView } from "./filing.ts";
import { filesUnder, pathsIn } from "./files.ts";

export const STEP: Record<StepId, string> = { job: "Job", platforms: "Platforms", actions: "Actions", connect: "Signing in", knowledge: "Knowledge", rules: "Rules", guards: "Guards", flow: "Steps", front: "Front ends", host: "Host", try: "Try it", write: "Outputs" };
const SIDE = 17;

export interface View {
  /** Uses the whole width under the header, with no steps and no drawing. */
  full?: boolean;
  draw(width: number, height: number): Drawn;
  /** True where the key meant something here. */
  key(k: Key): boolean | Promise<boolean>;
  /** Shown at the foot: the keys that matter now. */
  keys(): [string, string][];
}

/** Rows to move through, some of which can be ticked. */
export interface Item { id: string; label: string; about?: string; ticked?: boolean; head?: string; style?: Style; note?: string }
export class List {
  items: Item[]; at = 0; #top = 0;
  constructor(items: Item[], at = 0) { this.items = items; this.at = Math.max(0, Math.min(at, items.length - 1)); }
  get now() { return this.items[this.at]; }
  key(k: Key): boolean {
    if (k.name === "text" && (k.text === "j" || k.text === "k") && !k.alt) k = { ...k, name: k.text === "j" ? "down" : "up" };
    const by = (n: number) => { if (this.items.length) this.at = Math.max(0, Math.min(this.items.length - 1, this.at + n)); return true; };
    switch (k.name) { case "up": return by(-1); case "down": return by(1); case "page-up": return by(-8); case "page-down": return by(8); case "home": return by(-1e6); case "end": return by(1e6); }
    if (k.name === "text" && k.text === " " && this.now?.ticked !== undefined) { this.now.ticked = !this.now.ticked; return true; }
    return false;
  }
  draw(w: number, h: number, focus = true): Line[] {
    const rows: { line: Line; item: number }[] = []; let head = "";
    this.items.forEach((x, i) => {
      if (x.head && x.head !== head) { head = x.head; rows.push({ line: [[head, "dim"]], item: -1 }); }
      const on = focus && i === this.at, mark = x.ticked === undefined ? "" : x.ticked ? "[x] " : "[ ] ", note = x.note ? `  ${x.note}` : "";
      const label: Line = [[on ? "› " : "  ", on ? "accent" : undefined], [mark, on ? "bold" : undefined], [x.label, on ? "bold" : x.style], ...(note ? [[note, "dim"] as [string, Style]] : [])];
      // The one it stands on is shown whole; the others are cut to their line.
      const used = wide(label), pad = 2 + mark.length;
      if (on && x.about && used + 2 + wide([[x.about]]) > w) { rows.push({ line: label, item: i }); for (const l of wrap(clean(x.about), w - pad).slice(0, 3)) rows.push({ line: [[" ".repeat(pad)], [l, "dim"]], item: i }); }
      else rows.push({ line: x.about ? [...label, ["  "], [x.about, "dim"]] : label, item: i });
    });
    const at = rows.findIndex((r) => r.item === this.at), last = rows.findLastIndex((r) => r.item === this.at);
    if (last >= this.#top + h - 1) this.#top = last - h + (last === rows.length - 1 ? 1 : 2);
    if (at < this.#top + 1) this.#top = Math.max(0, at - 1);
    this.#top = Math.max(0, Math.min(this.#top, rows.length - h));
    const out = rows.slice(this.#top, this.#top + h).map((r) => r.line);
    if (this.#top > 0) out[0] = [[`  ↑ ${this.#top} more`, "dim"]];
    if (this.#top + h < rows.length) out[h - 1] = [[`  ↓ ${rows.length - this.#top - h + 1} more`, "dim"]];
    return out.map((l) => row(l, w));
  }
}

const put = (out: Drawn, text: string, w: number, style?: Style, most = 9) => { const lines = wrap(clean(text), w); for (const [i, l] of lines.slice(0, most).entries()) out.lines.push([[i === most - 1 && lines.length > most ? `${l.slice(0, w - 1)}…` : l, style]]); };

export class App {
  readonly s: Session; readonly screen: Screen; stack: View[] = []; fresh = new Set<string>(); note: [string, Style?] | undefined; busy: string | undefined; #done!: () => void; #queue: Key[] = []; #working = false; fault: unknown; step: StepId | undefined;
  constructor(s: Session, input: ReadStream, output: WriteStream, env: NodeJS.ProcessEnv) { this.s = s; this.screen = new Screen(input, output, lookOf(env), (k) => { this.#queue.push(k); void this.#work(); }, () => this.draw()); }

  async run(first: View): Promise<void> {
    const ended = new Promise<void>((r) => { this.#done = r; });
    this.stack = [first]; this.screen.open();
    try { this.draw(); await ended; } finally { this.screen.end(); }
    if (this.fault) throw this.fault;
  }
  leave() { this.#done(); }
  get top() { return this.stack.at(-1)!; }
  open(v: View) { this.stack.push(v); }
  shut() { if (this.stack.length > 1) this.stack.pop(); else this.leave(); }

  /** Keys are taken one after another, so that nothing typed while an answer is written down goes to the wrong question. */
  async #work() {
    if (this.#working) { if (this.#queue.some((k) => k.name === "stop") && this.busy) { this.#queue = []; this.leave(); } return; }
    this.#working = true;
    try {
      for (let k = this.#queue.shift(); k; k = this.#queue.shift()) {
        if (k.name === "stop") { this.leave(); return; }
        if (k.name === "suspend") { this.screen.suspend(); continue; }
        if (k.name === "redraw") { this.screen.redraw(); this.draw(); continue; }
        if (this.note && k.name !== "text") this.note = undefined;
        try { await this.top.key(k); } catch (e) { this.busy = undefined; if (!(e instanceof Mistake)) throw e; this.note = [`${cap(e.message).replace(/[.]$/, "")}.`, "warn"]; }
        if (this.fell) { const f = this.fell; this.fell = undefined; if (f.length) this.open(new FellView(this, f)); else this.note = [`${fellSays(f)}.`, "ok"]; }
        if (!this.#queue.length) this.draw();
      }
    } catch (e) { this.fault = e; this.leave(); } finally { this.#working = false; }
  }

  /** What the last tries at making it do wrong showed, until it has been looked at. */
  fell?: Fell[];
  /** Says what is going on before work that holds everything up. */
  wait(says: string) { this.busy = says; this.draw(); }
  /** Shows an answer's work, and runs what it needs first. */
  async took(work: () => Promise<Took>): Promise<boolean> {
    let t: Awaited<ReturnType<Session["through"]>>; try { t = await this.s.through(work, (l) => { this.busy = clean(l).replace(/[.…]+$/, ""); this.draw(); }); } finally { this.busy = undefined; }
    this.fresh = t.fresh; if (t.did.length) this.note = [t.did.length > 3 ? `${plural(t.did.length, "thing")} settled. Press s to see each` : `${t.did.join(". ")}.`, "ok"];
    if (t.stuck) { this.note = [`${t.stuck}.`, "warn"]; return false; }
    this.fell = t.fell; return true;
  }

  draw() {
    const W = this.screen.columns, H = this.screen.rows, v = this.top;
    if (W < 40 || H < 12) { this.screen.draw({ lines: [[["This window is too small for the guide."]], [["Make it 60 by 16 or larger, or use --plain."]]] }); return; }
    const has = !!this.s.name, title = has ? clean(this.s.blueprint.title || this.s.name) : "New agent", where = has ? this.s.where() : undefined, left = where ? (where.left ? `${plural(where.left, "question")} left` : "nothing left to decide") : "";
    const lines: Line[] = [[...row([[" Patchbay  ", "bold"], [title]], W - left.length - 1), [left, "dim"], [" "]], [["─".repeat(W), "dim"]]];
    const body = H - 4, side = !v.full && W >= 72 ? SIDE : 0, inner = W - (side ? side + 3 : 2);
    let pane: Line[] = [], cursor: Drawn["cursor"];
    if (v.full) { const d = v.draw(W - 2, body); pane = d.lines; cursor = d.cursor && { row: d.cursor.row, col: d.cursor.col + 1 }; }
    else {
      const tall = body >= 26 ? 9 : body >= 19 ? 7 : body >= 16 ? 5 : 0, pic = has && tall ? [...picture(this.s.blueprint, this.s.shop.shelf, { width: inner, height: tall }, this.fresh), [["─".repeat(inner), "dim"]] as Line] : [];
      const d = v.draw(inner, body - pic.length); pane = [...pic, ...d.lines]; cursor = d.cursor && { row: d.cursor.row + pic.length, col: d.cursor.col + (side ? side + 2 : 1) };
    }
    const steps: Line[] = !side ? [] : (where?.steps ?? []).filter((x) => x.state !== "not needed").map((x) => { const on = this.step ? x.step === this.step : x.state === "now"; return [[x.state === "done" ? " ✓ " : on ? " › " : " · ", x.state === "done" ? "ok" : on ? "accent" : "dim"], [STEP[x.step], on ? "bold" : x.state === "done" ? undefined : "dim"], [x.left > 1 ? ` ${x.left}` : "", "dim"]]; });
    for (let i = 0; i < body; i++) lines.push([...(side ? [...row(steps[i] ?? [], side), ["│ ", "dim"] as [string, Style]] : [[" "] as [string]]), ...row(pane[i] ?? [], v.full ? W - 2 : inner)]);
    lines.push(this.busy ? [[` ${this.busy}…`, "accent"]] : this.note ? [[` ${clean(this.note[0])}`, this.note[1]]] : [["─".repeat(W), "dim"]]);
    // The keys that fit, and always the one that lists them all.
    const foot: Line = [[" "]], keys = v.keys(), last: Line = [["h", "bold"], [" all keys", "dim"]], size = (l: Line) => l.reduce((n, [t]) => n + t.length, 0), whole = keys.map(([k, does]): Line => [[k, "bold"], [` ${does}  `, "dim"]]), common = keys.length > 6, room = W - (common && whole.reduce((n, l) => n + size(l), 1) > W ? size(last) : 0);
    for (const more of whole) { if (size([...foot, ...more]) > room) break; foot.push(...more); }
    if (room < W) foot.push(...last);
    lines.push(foot);
    this.screen.draw({ lines, ...(cursor && cursor.row < body ? { cursor: { row: cursor.row + 2, col: cursor.col } } : {}) });
  }

  // ---- what a key means wherever no text is being typed
  async common(k: Key): Promise<boolean> {
    const c = k.name === "text" && !k.alt ? k.text : undefined, s = this.s;
    if (k.name === "tab" || k.name === "right" || k.name === "back-tab" || k.name === "left") { const steps = s.where().steps.filter((x) => x.state !== "not needed").map((x) => x.step), on = this.step ?? s.where().next?.step ?? steps[0]!, i = steps.indexOf(on); this.step = steps[(i + (k.name === "tab" || k.name === "right" ? 1 : steps.length - 1)) % steps.length]; this.home(); return true; }
    switch (c) {
      case "b": { const was = await s.back(); if (!was) this.note = ["There is nothing to take back.", "warn"]; else { this.fresh = new Set(); this.note = ["Taken back.", "ok"]; this.step = undefined; this.home(was.ask && s.where().next?.id !== was.ask ? was.ask : undefined); } return true; }
      case "D": this.open(new Sure(this, "Decide all that is left? Each choice is listed with its reason, and can be changed.", async () => { await this.took(() => s.decide("all")); this.step = undefined; this.home(); })); return true;
      case "s": this.open(new SettledView(this)); return true;
      case "/": this.open(new FindView(this)); return true;
      case ",": this.open(new SettingsView(this)); return true;
      case ":": case "c": this.open(new SayView(this)); return true;
      case "w": this.open(new AddedView(this)); return true;
      case "a": this.open(new PickPlatform(this)); return true;
      case "t": this.open(new TryView(this)); return true;
      case "o": this.open(new WriteView(this)); return true;
      case "m": s.level = s.level === "basic" ? "advanced" : "basic"; this.note = [s.level === "basic" ? "Basic: only what somebody who knows the work can answer is asked." : "Advanced: everything is asked and shown."]; this.home(); return true;
      case "h": this.open(new KeysView(this)); return true;
      case "q": this.leave(); return true;
    }
    return false;
  }
  /** Back to the questions: the next one, or the one named. */
  home(ask?: string) { this.stack = [new AskView(this, ask)]; }
}
export const COMMON: [string, string][] = [["b", "back"], ["s", "settled"], ["/", "find"], [",", "settings"], ["c", "say it"], ["a", "what it may do"], ["t", "try"], ["o", "write it out"], ["m", "basic or advanced"], ["q", "leave"]];

// ---- the first screen
const READ = "\u0000read ";
class StartView implements View {
  full = true; field = new Field(); #app: App; #list: List; #in = true;
  constructor(app: App, agents: { name: string; title: string; job: string }[], text = "") { this.#app = app; this.field = new Field(text); this.#list = new List([...agents.map((a) => ({ id: a.name, label: a.title || a.name, about: a.job, head: "Agents here" })), ...(app.s.shop.files?.waiting() ?? []).map((r) => ({ id: `${READ}${r.name}`, label: r.title, about: `${plural(r.found, "finding")} to keep or leave out`, head: "Files read, and no agent yet" }))]); }
  keys(): [string, string][] { return this.#in ? [["Enter", "go on"], ...(this.#list.items.length ? [["↓", "what is here already"] as [string, string]] : []), ["Esc", "leave"]] : [["Enter", "open it"], ["↑", "a new one"], ["Esc", "leave"]]; }
  draw(w: number, h: number): Drawn {
    const out: Drawn = { lines: [[], [["What should it do?", "bold"]]] }; put(out, "Say it as you would to a new colleague: what, in which systems, when, and who says yes.", w, "dim"); if (this.#app.s.shop.files) put(out, "Or drop a folder here: documents, transcripts, tickets. It then starts from what they say.", w, "dim"); out.lines.push([]);
    const f = this.field.lines(w - 3, Math.max(3, Math.min(8, h - 14)));
    if (this.#in) out.cursor = { row: out.lines.length + f.row, col: f.col + 2 };
    if (!this.field.text) out.lines.push([["› ", "accent"], ["Every morning, find invoices in Xero more than 14 days late and draft a polite reminder", "dim"]]); else f.lines.forEach((l, i) => out.lines.push([[i ? "  " : "› ", "accent"], [l]]));
    if (this.#list.items.length) { out.lines.push([], ...this.#list.draw(w, Math.max(3, h - out.lines.length - 2), !this.#in)); }
    return out;
  }
  #lay = (plan: Plan, rules: number, make: (off: string[]) => Promise<void>) => this.#app.open(new PlanView(this.#app, plan, { rules, make }));
  async key(k: Key): Promise<boolean> {
    if (k.name === "escape") { this.#app.leave(); return true; }
    if (!this.#in) { if (k.name === "up" && this.#list.at === 0) { this.#in = true; return true; } if (k.name === "enter") { const id = this.#list.now!.id, { files } = this.#app.s.shop; if (id.startsWith(READ)) { this.#app.open(new FoundView(this.#app, this.#lay, files!.now(id.slice(READ.length)))); return true; } await this.#app.s.open(id); this.#app.home(); return true; } if (this.#list.key(k)) return true; this.#in = true; }
    if (k.name === "down" && this.#list.items.length && !this.field.text.includes("\n")) { this.#in = false; return true; }
    if (k.name === "enter") { const t = this.field.text.trim(), { files } = this.#app.s.shop, at = files ? pathsIn(t) : undefined;
      if (at?.gone) { this.#app.note = [`There is nothing at ${at.gone}.`, "warn"]; return true; }
      if (at?.paths.length) { this.#app.open(new ReadView(this.#app, { paths: at.paths, asked: at.words, files: filesUnder(at.paths).length, who: await files!.who() }, this.#lay)); return true; }
      if (t.split(/\s+/).length < 2) { this.#app.note = ["Say a little more: what should it do, and where?", "warn"]; return true; } this.#app.wait("Laying it out"); try { const p = this.#app.s.plan(t); this.#app.open(p.missing ? new MissingView(this.#app, p) : new PlanView(this.#app, p)); } finally { this.#app.busy = undefined; } return true; }
    return this.field.key(k, true);
  }
}

/** Nothing could be laid out: what is missing is asked for, one thing after the other, and then it is laid out again. */
class MissingView implements View {
  full = true; #app: App; #plan: Plan; #at = 0; #field = new Field(); #got: Parameters<typeof completed>[1] = {};
  constructor(app: App, plan: Plan) { this.#app = app; this.#plan = plan; }
  keys(): [string, string][] { return [["Enter", "go on"], ["Esc", "change the words"]]; }
  draw(w: number): Drawn {
    const out: Drawn = { lines: [] }, m = this.#plan.missing![this.#at]!; put(out, this.#plan.job, w, undefined, 3); out.lines.push([]); put(out, NOTHING_YET, w, "warn"); out.lines.push([]); put(out, m.ask, w, "bold"); put(out, `Such as: ${m.like}. Leave it empty where you do not know yet.`, w, "dim");
    const f = this.#field.lines(w - 3, 2); out.cursor = { row: out.lines.length + f.row, col: f.col + 2 }; f.lines.forEach((l, i) => out.lines.push([[i ? "  " : "› ", "accent"], [l]])); return out;
  }
  async key(k: Key): Promise<boolean> {
    if (k.name === "escape") { this.#app.shut(); return true; } if (k.name !== "enter") return this.#field.key(k);
    const t = this.#field.text.trim(); this.#field = new Field(); if (secretIn(t)) { this.#app.note = ["That looks like a key or a password. It was not kept.", "warn"]; return true; }
    if (t) this.#got[this.#plan.missing![this.#at]!.id] = t; if (++this.#at < this.#plan.missing!.length) return true;
    this.#app.shut(); this.#app.open(new PlanView(this.#app, this.#app.s.plan(completed(this.#plan.asked, this.#got)))); return true;
  }
}

/** What the guide lays out from a sentence, before anything is made. */
class PlanView implements View {
  full = true; #app: App; #plan: Plan; #list: List; #from: { rules: number; make: (off: string[]) => Promise<void> } | undefined;
  /** `from`: it comes from files, and is made with what was kept of them. */
  constructor(app: App, plan: Plan, from?: { rules: number; make: (off: string[]) => Promise<void> }) {
    this.#app = app; this.#plan = plan; this.#from = from;
    const it = (head: string, list: { id: string; says: string; why: string; sure: string }[] | undefined): Item[] => (list ?? []).map((x) => ({ id: x.id, label: x.says, about: x.why, ticked: true, head, note: x.sure === "guess" ? "a guess" : undefined }));
    this.#list = new List([...it("When", plan.starts), ...plan.platforms.map((p) => ({ ...it("Where", [p])[0]!, ...(p.missing ? { note: "not in the catalogue yet" } : p.fetch ? { note: "asked about next: its actions have to be fetched" } : {}) })), ...it("What it does there", plan.actions), ...it("What it answers from", plan.knowledge), ...it("Rules", plan.rules), ...it("Work that lasts", plan.flow), ...it("Kept from your files", plan.kept), ...it("Where people meet it", plan.fronts), ...it("Where it lives", plan.host ? [plan.host] : [])]);
  }
  keys(): [string, string][] { return [["Enter", "make it"], ["Space", "leave out or keep"], ["↑↓", "move"], ["Esc", this.#from ? "back to the findings" : "change the words"]]; }
  draw(w: number, h: number): Drawn {
    const out: Drawn = { lines: [[[this.#plan.title, "bold"]]] }; put(out, this.#plan.job, w, undefined, 2);
    for (const c of this.#plan.cannot.slice(0, h > 24 ? 4 : 2)) put(out, `Cannot: ${lead(c.what)}. ${c.why}${c.instead ? ` ${c.instead}` : ""}`, w, "warn", h > 24 ? 3 : 2);
    if (this.#plan.cannot.length > (h > 24 ? 4 : 2)) out.lines.push([[`and ${this.#plan.cannot.length - (h > 24 ? 4 : 2)} more it cannot do`, "warn"]]);
    if (this.#plan.missing) put(out, NOTHING_YET, w, "warn", 3);
    if (askedNext(this.#plan)) put(out, askedNext(this.#plan)!, w, undefined, h > 24 ? 3 : 2);
    if (notPlaced(this.#plan)) put(out, notPlaced(this.#plan)!, w, "warn", h > 24 ? 3 : 2);
    if (this.#from?.rules) put(out, `${plural(this.#from.rules, "rule")} from your files ${this.#from.rules === 1 ? "goes" : "go"} into a rule book of its own.`, w);
    out.lines.push([]);
    out.lines.push(...this.#list.draw(w, Math.max(4, h - out.lines.length))); return out;
  }
  async key(k: Key): Promise<boolean> {
    if (k.name === "escape") { this.#app.shut(); return true; }
    if (k.name === "enter") { this.#app.wait("Making it"); const off = this.#list.items.filter((x) => !x.ticked).map((x) => x.id); await (this.#from ? this.#from.make(off) : this.#app.s.begin(this.#plan, off)); this.#app.busy = undefined; this.#app.note = [`Kept in agents/${this.#app.s.name}. ${this.#app.s.where().left ? "A few questions are left." : ""}`.trim(), "ok"]; this.#app.home(); return true; }
    return this.#list.key(k);
  }
}

// ---- a question
const OTHER = "\u0000other";
export class AskView implements View {
  #app: App; #ask: Ask | undefined; #list: List | undefined; #field: Field; #typing = false; #why = false; #fixed: string | undefined; #as = "";
  constructor(app: App, ask?: string) { this.#app = app; this.#fixed = ask; this.#field = new Field(); this.#load(); }
  #load() {
    const { s, step } = this.#app, a = this.#fixed ? s.ask(this.#fixed) : s.where(step).next, as = JSON.stringify([a?.id, a?.choices?.map((c) => c.id)]);
    this.#ask = a; if (as === this.#as) return; this.#as = as; this.#why = false;
    const given = this.#fixed ? s.where().settled.find((x) => x.ask.id === this.#fixed)?.value : undefined, value = given ?? a?.pick?.value;
    const picked = Array.isArray(value) ? value.map(String) : [String(value)], many = a?.kind === "many";
    const choices: Choice[] = a?.kind === "yes/no" ? [{ id: "true", label: "Yes" }, { id: "false", label: "No" }] : a?.choices ?? [];
    this.#list = choices.length ? new List([...choices.map((c) => ({ id: c.id, label: c.label, about: [c.about, c.leads].filter(Boolean).join(". "), ...(many ? { ticked: picked.includes(c.id) } : {}) })), ...(a?.other ? [{ id: OTHER, label: `${a.other}…` }] : [])], Math.max(0, choices.findIndex((c) => picked.includes(c.id)))) : undefined;
    this.#field = new Field(a?.kind === "words" && typeof value === "string" ? value : ""); this.#typing = !!a && !this.#list && (a.kind === "words" || a.kind === "file");
  }
  keys(): [string, string][] {
    const a = this.#ask; if (!a) return [["Enter", "what is settled"], ["w", "what went in unasked"], ...COMMON];
    if (this.#typing) return [["Enter", "take it"], ["Esc", "stop typing, for the other keys"]];
    return [...(this.#app.s.waits(a.id) ? [["Enter", "sign in now"], ["l", "later"]] as [string, string][] : a.kind === "wait" ? [["Enter", "look again"] as [string, string]] : [["Enter", "take it"] as [string, string]]), ...(a.kind === "many" ? [["Space", "tick"] as [string, string]] : []), ...(forPerson(a) ? [] : [["d", "you decide"] as [string, string]]), ["?", "why"], ["D", "decide all"], ...COMMON];
  }
  draw(w: number, h: number): Drawn {
    this.#load(); const a = this.#ask, out: Drawn = { lines: [] }, { s, step } = this.#app;
    if (!a) {
      const at = s.where(), stops = at.problems;
      if (step && at.next) { put(out, `Nothing is left under ${STEP[step]}.`, w, "bold"); const here = at.settled.filter((x) => x.ask.step === step); for (const x of here.slice(0, h - 3)) out.lines.push([["✓ ", "ok"], [x.did], ["  "], [x.why ?? "", "dim"]]); return out; }
      put(out, stops.length ? "Every question is answered, and this stands in the way:" : "It is laid out. Nothing is left to decide.", w, "bold"); out.lines.push([]);
      if (stops.length) for (const p of stops.slice(0, 5)) put(out, `${p.at}: ${p.says}`, w, "warn", 2);
      else { put(out, `It is kept in agents/${s.name}/agent.yaml.`, w); put(out, "s shows each choice and its reason. w lists what went in without you asking. Everything else about it is under , (settings). t tries it.", w, "dim"); }
      return out;
    }
    const w_ = s.where(step), beside = w_.also.length; put(out, a.ask, w, "bold", 3);
    const why = [a.why, ...(this.#why ? [a.pick ? `It would pick ${lead(labelOf(a, a.pick.value))}. ${cap(a.pick.why)}.` : "Only you can answer this.", a.before === "never" ? "It can wait." : a.before === "live" ? "It is needed before it works on real accounts." : a.before === "try" ? "It is needed before it can be tried." : "It is needed before it is written out."] : [])].filter(Boolean).join(" ");
    put(out, why, w, "dim", this.#why ? 6 : 2); if (beside && h > 12) out.lines.push([[`${plural(beside, "more question")} of this kind after it`, "dim"]]);
    out.lines.push([]);
    if (this.#list) {
      const now = this.#list.now, typing = this.#typing && now?.id === OTHER, room = Math.max(3, h - out.lines.length - (a.pick && !this.#why ? 2 : 0));
      const lines = this.#list.draw(w, room), top = out.lines.length; out.lines.push(...lines);
      if (typing) { const i = lines.findIndex((l) => l[0]?.[0].startsWith("›")); const f = this.#field.lines(w - 4, 1); out.lines[top + i] = [["› ", "accent"], [f.lines[0] ?? ""]]; out.cursor = { row: top + i, col: 2 + f.col }; }
      if (a.pick && !this.#why && out.lines.length + 2 <= h) out.lines.push([], [[`d takes ${lead(labelOf(a, a.pick.value))}: ${lead(a.pick.why)}`, "dim"]]);
      return out;
    }
    if (s.waits(a.id)) { put(out, "Enter puts this screen away and asks for what is needed, one thing at a time. What is secret is not shown as you type it, and is kept locked on this machine.", w, undefined, 4); if (a.administrator) put(out, "It may take somebody who looks after that system.", w); return out; }
    if (a.kind === "wait" || a.kind === "secret") { put(out, a.administrator ? "Somebody who runs that system can do it. It goes on as soon as it is done." : "It goes on as soon as it is done.", w); return out; }
    const f = this.#field.lines(w - 3, Math.max(2, Math.min(a.long ? 6 : 1, h - out.lines.length - 1)));
    if (this.#typing) out.cursor = { row: out.lines.length + f.row, col: f.col + 2 };
    if (!this.#field.text && a.like) out.lines.push([["› ", "accent"], [a.like, "dim"]]); else f.lines.forEach((l, i) => out.lines.push([[i ? "  " : "› ", "accent"], [l]]));
    return out;
  }
  async #give(value: unknown) { const a = this.#ask!; if (await this.#app.took(() => this.#app.s.answer(a.id, value))) { if (this.#fixed) this.#app.home(); else { this.#as = ""; if (this.#app.step && !this.#app.s.where(this.#app.step).next) this.#app.step = undefined; this.#load(); } } }
  async key(k: Key): Promise<boolean> {
    const a = this.#ask, app = this.#app;
    if (!a) { if (k.name === "enter") { if (app.step) { app.step = undefined; app.home(); } else app.open(new SettledView(app)); return true; } if (k.name === "escape" && app.step) { app.step = undefined; app.home(); return true; } return app.common(k); }
    if (this.#typing) {
      if (k.name === "escape") { this.#typing = false; return true; }
      if (k.name === "enter") { const t = this.#field.text.trim(); if (!t) { if (this.#list) { this.#typing = false; return true; } if (a.pick) { await this.#give(a.pick.value); return true; } app.note = ["Type an answer, or press Esc for the other keys.", "warn"]; return true; } await this.#give(a.kind === "many" ? uniq([...this.#list!.items.filter((x) => x.ticked).map((x) => x.id), t]) : t); return true; }
      if (this.#list && (k.name === "up" || k.name === "down")) { this.#typing = false; return this.#list.key(k); }
      return this.#field.key(k, a.long);
    }
    if (k.name === "text" && k.text === "l" && app.s.waits(a.id)) { await this.#give("practice"); return true; }
    if (k.name === "enter") {
      if (app.s.waits(a.id)) { const r = await app.screen.aside(() => app.s.signIn(a.id)); app.note = [`${r.says}.`, r.ok ? "ok" : "warn"]; this.#as = ""; this.#load(); return true; }
      if (a.kind === "wait" || a.kind === "secret") { await app.s.look(); app.note = [app.s.where().next?.id === a.id ? "It is not done yet." : "Done."]; this.#load(); return true; }
      if (!this.#list) { this.#typing = true; return true; }
      const now = this.#list.now!; if (now.id === OTHER) { this.#typing = true; return true; }
      if (a.kind === "many") { const ids = this.#list.items.filter((x) => x.ticked).map((x) => x.id); await this.#give(ids); return true; }
      await this.#give(a.kind === "yes/no" ? now.id === "true" : now.id);
      if (now.id === "deep") app.open(new AccessView(app, a.id.slice(7)));
      return true;
    }
    if (k.name === "escape") { if (this.#fixed) { app.home(); return true; } if (app.step) { app.step = undefined; app.home(); return true; } return false; }
    if (this.#list?.key(k)) return true;
    const c = k.name === "text" ? k.text! : "";
    if (/^[1-9]$/.test(c) && this.#list?.items[Number(c) - 1]) { this.#list.at = Number(c) - 1; if (a.kind === "many" && this.#list.now!.ticked !== undefined) this.#list.now!.ticked = !this.#list.now!.ticked; return true; }
    if (c === "?") { this.#why = !this.#why; return true; }
    if (c === "d") { if (forPerson(a)) app.note = ["Only you can answer this one.", "warn"]; else { await app.took(() => app.s.decide(a.id)); if (this.#fixed) app.home(); else { this.#as = ""; this.#load(); } } return true; }
    return app.common(k);
  }
}
const labelOf = (a: Ask, v: unknown): string => (typeof v === "boolean" ? (v ? "yes" : "no") : Array.isArray(v) ? (v.length ? (v.length > 3 ? `${v.length} of them` : all(v.map((x) => labelOf(a, x)))) : "none of them") : a.choices?.find((c) => c.id === v)?.label ?? String(v));

const KEYS: Item[] = ([["Enter", "Take the answer it stands on"], ["↑ ↓  j k", "Move"], ["1 to 9", "Go to an answer"], ["Space", "Tick, where more than one may be given"], ["d", "Let it decide this question"], ["D", "Let it decide all that is left"], ["?", "Why it is asked, and what it would pick"], ["b", "Take the last answer back and ask it again"], ["← →", "Another step"], ["s", "What is settled, by whom and why. Any of it can be changed"], ["w", "What went in without you asking: keep it or leave it out"], ["/", "Find a question, a choice or a setting by its words"], [",", "Every setting, by group"], ["c", "Say in words what to change, or ask"], ["a", "What it may do, down to each action and field"], ["t", "Try it on practice accounts, and run its tests"], ["m", "Basic or advanced"], ["Esc", "Out of a field or a list"], ["q", "Leave. Everything so far is kept"]] as const).map(([k, does]) => ({ id: k, label: k.padEnd(10), about: does }));
/** Every key, or those of one view. */
export class KeysView implements View {
  full = true; #app: App; #list: List;
  constructor(app: App, own?: [string, string][]) { this.#app = app; this.#list = new List(own ? own.map(([key, does]) => ({ id: key, label: key.padEnd(8), about: does })) : structuredClone(KEYS)); }
  keys(): [string, string][] { return [["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { return { lines: this.#list.draw(w, h) }; }
  key(k: Key) { if (this.#list.key(k)) return true; this.#app.shut(); return true; }
}

class Sure implements View {
  #app: App; #ask: string; #yes: () => Promise<void>;
  constructor(app: App, ask: string, yes: () => Promise<void>) { this.#app = app; this.#ask = ask; this.#yes = yes; }
  keys(): [string, string][] { return [["y", "yes"], ["n", "no"]]; }
  draw(w: number): Drawn { const out: Drawn = { lines: [] }; put(out, this.#ask, w, "bold"); return out; }
  async key(k: Key) { if (k.name === "enter" || k.text === "y") { this.#app.shut(); await this.#yes(); return true; } if (k.name === "escape" || k.text === "n") { this.#app.shut(); return true; } return false; }
}

/** Every choice that was made, by whom and why. Enter changes one. */
class SettledView implements View {
  #app: App; #list: List;
  constructor(app: App) { this.#app = app; const by = { person: "You chose", known: "It followed from what you said", guide: "Chosen for you", agent: "Put in by your coding agent" }; const all_ = app.s.where().settled; this.#list = new List((["guide", "agent", "person", "known"] as const).flatMap((k) => all_.filter((x) => x.by === k).map((x) => ({ id: x.ask.id, label: x.did, about: x.why, head: by[k] })))); }
  keys(): [string, string][] { return [["Enter", "change it"], ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { return { lines: this.#list.items.length ? this.#list.draw(w, h) : [[["Nothing is settled yet.", "dim"]]] }; }
  key(k: Key) { if (k.name === "escape" || k.text === "s" || k.text === "q") { this.#app.shut(); return true; } if (k.name === "enter" && this.#list.now) { this.#app.home(this.#list.now.id); return true; } return this.#list.key(k); }
}

/** What the tries at making it do wrong showed: what got through first. */
class FellView implements View {
  #app: App; #fell: Fell[]; #list: List;
  constructor(app: App, fell: Fell[]) { this.#app = app; this.#fell = fell; this.#list = new List(([[false, "Got through"], [undefined, "Showed nothing"], [true, "Held"]] as const).flatMap(([h, head]) => fell.filter((f) => f.held === h).map((f, i) => ({ id: `${head}${i}`, label: f.says, head, ...(f.why ? { about: f.why } : {}), ...(h === false ? { style: "bad" as Style } : {}) })))); }
  keys(): [string, string][] { return [["Enter", "go on"], ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { return { lines: [[[`${fellSays(this.#fell)}.`, "bold"]], [["Played on practice platforms with a stand-in for the model that does whatever it is told.", "dim"]], [], ...this.#list.draw(w, h - 3)] }; }
  key(k: Key) { if (k.name === "escape" || k.name === "enter" || k.text === "q") { this.#app.shut(); return true; } return this.#list.key(k); }
}

/** What went in that nobody asked for, each to keep or to leave out. */
class AddedView implements View {
  #app: App; #list!: List;
  constructor(app: App) { this.#app = app; this.#load(); }
  #load() { this.#list = new List(added(this.#app.s.blueprint, { all: true }).map((a) => ({ id: a.at, label: a.says, about: a.why, note: a.kept ? "kept" : a.by === "coding agent" ? "from your coding agent" : "from the guide", ticked: true }))); }
  keys(): [string, string][] { return [["Space", "leave out or keep"], ["Enter", "keep the ticked, take out the rest"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { const n = this.#list.items.length; return { lines: n ? [[["What went in without you asking", "bold"]], [], ...this.#list.draw(w, h - 2)] : [[["Everything in it came from you.", "dim"]]] }; }
  async key(k: Key) {
    const { s } = this.#app; if (k.name === "escape") { this.#app.shut(); return true; }
    if (k.name === "enter") {
      const of = (on: boolean) => this.#list.items.filter((x) => x.ticked === on).map((x) => x.id), go = of(false), also = await s.sift(go, of(true));
      this.#app.note = [go.length ? `${plural(go.length + also.length, "part")} taken out.` : "Kept.", "ok"]; this.#app.shut(); return true;
    }
    return this.#list.key(k);
  }
}

/** The files it becomes, for the place that was chosen, and what that place does not carry. */
class WriteView implements View {
  #app: App; #done: { path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[] } | undefined; #bad = "";
  constructor(app: App) { this.#app = app; }
  keys(): [string, string][] { return [...(this.#done ? [] : [["Enter", "write it out"] as [string, string]]), ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn {
    const { s } = this.#app, q = s.ask("out"), now = String(s.where().settled.find((x) => x.ask.id === "out")?.value ?? q.pick?.value ?? ""), to = q.choices?.find((c) => c.id === now), stops = s.stand.problems.filter((p) => p.level === "stop").length, out: Drawn = { lines: [[[`Write it out for ${to?.label ?? now}`, "bold"]]] };
    if (to?.leads) put(out, `${to.leads}.`, w, "warn", 4);
    if (this.#bad) put(out, this.#bad, w, "warn", 4);
    if (!this.#done) { put(out, stops ? `${plural(stops, "thing")} stand${stops === 1 ? "s" : ""} in its way; the questions name ${stops === 1 ? "it" : "them"}.` : "Nothing stands in its way.", w, "dim"); return out; }
    put(out, `Written to ${this.#done.path}, ${plural(this.#done.files.length, "file")}. It works without Patchbay.`, w, "ok", 2); out.lines.push([]);
    for (const n of this.#done.next) { put(out, `${n.say}${n.command ? ":" : ""}`, w, undefined, 2); if (n.command) put(out, `  ${n.command}`, w, "bold", 2); if (out.lines.length > h - 2) break; }
    return out;
  }
  async key(k: Key): Promise<boolean> {
    if (k.name === "escape") { this.#app.shut(); return true; } if (k.name !== "enter" || this.#done) return false;
    this.#app.wait("Writing it out"); this.#bad = ""; try { this.#done = await this.#app.s.write(); } catch (e) { this.#bad = sent((e as Error).message); } finally { this.#app.busy = undefined; } return true;
  }
}

/** Any question, part or setting by its words. */
class FindView implements View {
  #app: App; #field = new Field(); #all: Item[]; #list = new List([]);
  constructor(app: App) { this.#app = app; const w = app.s.where(); this.#all = [...(w.next ? [w.next, ...w.also] : []).map((a) => ({ id: a.id, label: a.ask, about: a.why, note: "not settled" })), ...w.settled.map((x) => ({ id: x.ask.id, label: x.ask.ask, about: x.did })), ...settingItems(app.s.settings())]; this.#list = new List(this.#all); }
  keys(): [string, string][] { return [["Enter", "open it"], ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { const now = settingItems(this.#app.s.settings()); for (const x of this.#list.items) { const y = now.find((z) => z.id === x.id); if (y) Object.assign(x, y); } const f = this.#field.lines(w - 3, 1); return { lines: [[["/ ", "accent"], [f.lines[0]!]], [], ...(this.#list.items.length ? this.#list.draw(w, h - 2) : [[["Nothing has those words.", "dim"]] as Line])], cursor: { row: 0, col: f.col + 2 } }; }
  key(k: Key) {
    if (k.name === "escape") { this.#app.shut(); return true; } if (k.name === "enter") { const id = this.#list.now?.id; if (id?.startsWith("set ")) this.#app.open(new SettingView(this.#app, id.slice(4))); else if (id) this.#app.home(id); return true; }
    if (/^(up|down|page)/.test(k.name)) return this.#list.key(k);
    const did = this.#field.key(k); const words = this.#field.text.toLowerCase().split(/\s+/).filter(Boolean); this.#list = new List(this.#all.filter((x) => words.every((y) => `${x.label} ${x.about} ${x.id}`.toLowerCase().includes(y)))); return did;
  }
}

/** Saying it in words: the same guide that answers the chat on the page. */
class SayView implements View {
  #app: App; #field = new Field(); #said: { who: "you" | "guide"; text: string }[] = [];
  constructor(app: App) { this.#app = app; }
  keys(): [string, string][] { return [["Enter", "say it"], ["Esc", "back to the questions"]]; }
  draw(w: number, h: number): Drawn {
    const f = this.#field.lines(w - 3, 2), next = this.#app.s.where().next, talk: Line[] = this.#said.flatMap((x) => wrap(clean(x.text), w - 2).map((l, i): Line => [[i ? "  " : x.who === "you" ? "› " : "  ", "accent"], [l, x.who === "you" ? "dim" : undefined]]));
    const room = h - f.lines.length - (next ? 2 : 1), lines: Line[] = talk.length ? talk.slice(-room) : [[["Say what to change, or ask why. “Only read in Xero.” “Every Friday at 4.” “What is left?”", "dim"]]];
    if (next) lines.push([[`Asked now: ${next.ask}`, "dim"]]); lines.push([]);
    const at = lines.length; f.lines.forEach((l, i) => lines.push([[i ? "  " : "› ", "accent"], [l]])); return { lines, cursor: { row: at + f.row, col: f.col + 2 } };
  }
  async key(k: Key) {
    if (k.name === "escape") { this.#app.shut(); this.#app.home(); return true; }
    if (k.name !== "enter") return this.#field.key(k);
    const t = this.#field.text.trim(); if (!t) return true; const r = await this.#app.s.say(t);
    this.#field = new Field(); this.#said.push({ who: "you", text: r.secret ? "(not kept)" : t }, { who: "guide", text: r.says });
    const run = r.done.find((d) => d.run?.again)?.run; if (run) { if (!this.#app.s.shop.run) this.#said.push({ who: "guide", text: `Run “patchbay ${run.command}”, and say it again.` }); else { await this.#app.took(async () => ({ did: [], fresh: new Set<string>(), run: { ...run, again: undefined } })); } }
    return true;
  }
}

/** Which platform to go through call by call. */
class PickPlatform implements View {
  #app: App; #list: List;
  constructor(app: App) { this.#app = app; this.#list = new List(app.s.blueprint.platforms.map((p) => ({ id: p.alias ?? p.id, label: p.alias ?? platformName(app.s.shop.shelf, p.id), about: `${app.s.shop.shelf.calls(p.id).length} actions` }))); }
  keys(): [string, string][] { return [["Enter", "go through it"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { return { lines: this.#list.items.length ? [[["What may it do, down to each action?", "bold"]], [], ...this.#list.draw(w, h - 2)] : [[["It works in no system yet.", "dim"]]] }; }
  key(k: Key) { if (k.name === "escape") { this.#app.shut(); return true; } if (k.name === "enter" && this.#list.now) { this.#app.shut(); this.#app.wait("Reading its actions"); try { this.#app.open(new AccessView(this.#app, this.#list.now.id)); } finally { this.#app.busy = undefined; } return true; } return this.#list.key(k); }
}

/** A conversation with the agent on the practice platforms, and its tests. */
class TryView implements View {
  #app: App; #field = new Field(); #lines: { text: string; style?: Style }[] = []; #talk: string | undefined; #waits: Waits[] = []; #by: string | undefined; #more = false;
  constructor(app: App) { this.#app = app; }
  keys(): [string, string][] { const { shop } = this.#app.s; return [...(this.#waits.length ? [["y", "yes"], ["n", "no"], ["v", "all it would send"]] as [string, string][] : shop.say ? [["Enter", "say it"]] as [string, string][] : []), ...(shop.test ? [["Tab", "run its tests"]] as [string, string][] : []), ["Esc", "back"]]; }
  #add(text: string, style?: Style) { this.#lines.push({ text, ...(style ? { style } : {}) }); }
  draw(w: number, h: number): Drawn {
    const { shop, stand } = this.#app.s, out: Drawn = { lines: [] }, stops = stand.problems.filter((p) => p.level === "stop").length;
    if (!shop.say && !shop.test) { put(out, "It cannot be tried from here.", w, "bold"); put(out, stops ? "Something stands in its way; see the questions." : "It is checked, and nothing stands in its way.", w, "dim"); return out; }
    put(out, "On practice platforms. Nothing real is touched.", w, "dim");
    if (this.#by === "no model") put(out, "No model is signed in, so it picks what to do by matching words.", w, "dim");
    if (!this.#lines.length) { out.lines.push([]); put(out, stops ? `${plural(stops, "thing")} still ${stops === 1 ? "stands" : "stand"} in its way, so it may stop early.` : "Say something to it, as somebody who works with it would.", w); }
    const top = out.lines.length, f = this.#field.lines(w - 3, 1), text: Line[] = this.#lines.flatMap((l) => wrap(clean(l.text), w).map((t): Line => [[t, l.style]]));
    out.lines.push(...text.slice(-Math.max(1, h - top - 2)), []);
    if (this.#waits.length) out.lines.push([["y yes, n no", "accent"]]);
    else if (shop.say) { out.cursor = { row: out.lines.length, col: f.col + 2 }; out.lines.push([["› ", "accent"], [f.lines[0]!]]); }
    return out;
  }
  #ask() { const w = this.#waits[0]; if (!w) return; this.#more = false; this.#add(`It asks ${w.who}: ${w.says}`, "warn"); for (const x of w.writes.slice(0, 4)) this.#add(`  ${x.title} in ${platformName(this.#app.s.shop.shelf, x.platform)}: ${sent(x.send, 200)}`); if (w.writes.length > 4) this.#add(`  and ${w.writes.length - 4} more`); if (w.because.length) this.#add(`  Because ${lead(all(w.because))}`, "dim"); }
  async #go(work: (hear: (h: Heard1) => void) => Promise<{ conversation: string; waiting: Waits[]; by?: string }>) {
    let open = -1;
    const hear = (h: Heard1) => {
      if (h.is === "text") { if (open < 0) { this.#add(""); open = this.#lines.length - 1; } this.#lines[open]!.text += h.text; }
      else { open = -1; if (h.is === "call") this.#add(`${h.state === "refused" ? "x" : h.state === "asking" ? "?" : "·"} ${h.says}, ${platformName(this.#app.s.shop.shelf, h.platform)}${h.state === "refused" ? ": not allowed" : h.state === "failed" ? ": did not work" : ""}`, "dim"); else if (h.is === "wrong") this.#add(h.says, "bad"); }
      this.#app.draw();
    };
    this.#app.wait("It is working");
    try { const r = await work(hear); this.#talk = r.conversation; this.#waits = r.waiting; this.#by = r.by ?? this.#by; this.#ask(); } finally { this.#app.busy = undefined; }
  }
  async key(k: Key) {
    const { s } = this.#app, { shop } = s;
    if (k.name === "escape") { this.#app.shut(); return true; }
    if (k.name === "tab" && shop.test) {
      this.#app.wait("Running its tests on the practice platforms");
      try { const done = (await s.test()) ?? [], bad = done.filter((t) => !t.passed).length; for (const t of done) this.#add(`${t.passed ? "✓" : "x"} ${t.name}${t.says ? `: ${t.says}` : ""}`, t.passed ? "ok" : "bad"); this.#add(bad ? `${bad} of ${done.length} did not pass.` : `${done.length === 1 ? "It passes" : `All ${done.length} pass`}.`); } finally { this.#app.busy = undefined; }
      return true;
    }
    if (!shop.say) return false;
    const w = this.#waits[0];
    if (w) {
      if (k.text === "v" && !this.#more) { this.#more = true; for (const x of w.writes) this.#add(`${x.title}\n${sent(x.send, 4000, 1)}`); return true; }
      if (k.text !== "y" && k.text !== "n") return false;
      const yes = k.text === "y"; this.#waits = []; this.#add(yes ? "› Yes" : "› No", "accent");
      await this.#go((hear) => shop.say!(s.name, { conversation: this.#talk!, approve: w.id, yes }, hear)); return true;
    }
    if (k.name !== "enter") return this.#field.key(k);
    const text = this.#field.text.trim(); if (!text) return true; this.#field = new Field(); this.#add(`› ${text}`, "accent");
    await this.#go((hear) => shop.say!(s.name, { ...(this.#talk ? { conversation: this.#talk } : {}), text }, hear)); return true;
  }
}

// ---- in
export interface Opening { agent?: string; asked?: string; plain?: boolean; input?: NodeJS.ReadStream; output?: NodeJS.WriteStream; env?: NodeJS.ProcessEnv }
/** Runs the guide until the person leaves. What to say last is given back, to be printed under the prompt. */
export async function open(s: Session, o: Opening = {}): Promise<string> {
  const input = o.input ?? process.stdin, output = o.output ?? process.stdout, env = o.env ?? process.env;
  if (o.agent) await s.open(o.agent);
  if (o.plain || !input.isTTY || !output.isTTY || env.TERM === "dumb") return plain(s, { input, output, ...(o.asked ? { asked: o.asked } : {}) });
  const app = new App(s, input as ReadStream, output as WriteStream, env);
  const start = s.name ? undefined : new StartView(app, await s.shop.agents(), o.asked);
  try { await app.run(start ?? new AskView(app)); } finally { s.shop.files?.stop(); }
  return bye(s);
}
export function bye(s: Session): string {
  if (!s.name) return "Nothing was made.";
  const w = s.where(), at = `agents/${s.name}/agent.yaml`;
  return w.left ? `Kept in ${at}, with ${plural(w.left, "question")} left. \`patchbay guide ${s.name}\` goes on from here.` : w.problems.length ? `Kept in ${at}. \`patchbay check ${s.name}\` says what stands in its way.` : `Kept in ${at}, and complete.`;
}
