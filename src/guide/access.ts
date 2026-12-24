// What the agent may do in one platform, down to each action and each field, as a tree to walk in the terminal. The setting
// nearest to an action wins, as src/runtime/access.ts has it; this only shows and sets.
import { between } from "../blueprint/versions.ts";
import type { Access, Allow, Blueprint, CallUse } from "../blueprint/types.ts";
import type { Effect, Shape } from "../catalogue/types.ts";
import { may, rights } from "../runtime/access.ts";
import { callOf, whole } from "./lay.ts";
import { platformName } from "./known.ts";
import type { Session } from "./session.ts";
import { Field, wrap, type Drawn, type Key, type Line, type Style } from "./screen.ts";
import { List, type App, type Item, type View } from "./terminal.ts";
import { all, cap, plural, telling, uniq } from "./words.ts";

const WORD: Record<Allow, string> = { yes: "allowed", ask: "asks", no: "off" }, TONE: Record<Allow, Style> = { yes: "ok", ask: "warn", no: "dim" };
const EFFECT: Record<Effect, string> = { read: "read", create: "create", change: "change", delete: "delete", send: "send", money: "move money", access: "change access" };
const ORDER: Effect[] = ["read", "create", "change", "send", "money", "access", "delete"];
export const ALLOW: Record<string, Allow> = { "1": "yes", "2": "ask", "3": "no" };

/** A platform's setting with one thing in it changed. Undefined takes a setting back to what is around it. */
export function setAccess(b: Blueprint, id: string, at: { record?: string; call?: string; effect?: Effect }, to: Allow | CallUse | undefined): Record<string, unknown> {
  const x = structuredClone(b), p = x.platforms.find((y) => (y.alias ?? y.id) === id); if (!p) return {};
  const a: Access = p.access ?? {};
  if (at.call) { a.calls = { ...a.calls }; if (to === undefined) delete a.calls[at.call]; else { const was = a.calls[at.call]; a.calls[at.call] = typeof to === "string" && typeof was === "object" ? { ...was, allow: to } : to; } if (!Object.keys(a.calls).length) delete a.calls; }
  else if (at.record) { a.records = { ...a.records }; if (to === undefined) delete a.records[at.record]; else a.records[at.record] = to as Allow; if (!Object.keys(a.records).length) delete a.records; }
  else if (at.effect) { a.usual = { ...a.usual }; if (to === undefined) delete a.usual[at.effect]; else a.usual[at.effect] = to as Allow; if (!Object.keys(a.usual).length) delete a.usual; }
  if (Object.keys(a).length) p.access = a; else delete p.access;
  return between(b, x) as Record<string, unknown>;
}

const paths = (s: Shape | undefined, at = "", deep = 0): string[] => (!s ? [] : s.type === "array" ? paths(s.items, at, deep) : s.fields && deep < 2 ? Object.entries(s.fields).flatMap(([k, f]) => { const here = at ? `${at}.${k}` : k, in_ = paths(f, here, deep + 1); return in_.length ? in_ : [here]; }) : at ? [at] : []);

export class AccessView implements View {
  full = true; #app: App; #s: Session; #id: string; #list = new List([]); #record: string | undefined; #effect: Effect | undefined; #call: string | undefined; #find: Field | undefined; #was: number[] = [];
  constructor(app: App, id: string) { this.#app = app; this.#s = app.s; this.#id = id; this.#load(); }
  get #b() { return whole(this.#s.blueprint); }
  get #use() { return this.#b.platforms.find((p) => (p.alias ?? p.id) === this.#id); }
  #go(call: string): Allow { const o = this.#s.shop.shelf.get(call); return o ? may(this.#b, o, { platform: this.#id }).go : "no"; }
  #load(at = this.#list.at) {
    const use = this.#use, shelf = this.#s.shop.shelf, calls = use ? shelf.calls(use.id) : [], b = this.#b, used = new Set(b.tools.flatMap((t) => { const c = callOf(t); return c ? [c] : []; }));
    if (this.#call) {
      const o = shelf.get(this.#call)!, set = use?.access?.calls?.[o.id], own = typeof set === "object" ? set : undefined, off = (list: string[] | undefined, only: string[] | undefined, f: string) => !!list?.includes(f) || !!only && !only.includes(f);
      this.#list = new List([...uniq([...o.params.filter((p) => p.in !== "header").map((p) => p.name), ...paths(o.body)]).map((f): Item => ({ id: `send ${f}`, label: f, head: "What it may send", ticked: !off(own?.send?.never, own?.send?.only, f) })), ...paths(o.result).slice(0, 200).map((f): Item => ({ id: `see ${f}`, label: f, head: "What it may see of the answer", ticked: !off(own?.see?.never, own?.see?.only, f) }))], at); return;
    }
    if (this.#find || this.#record || this.#effect) {
      const words = telling(this.#find?.text ?? ""); let mine = calls.filter((c) => (!this.#record || c.record === this.#record) && (!this.#effect || c.effect === this.#effect) && words.every((w) => `${c.title} ${c.id}`.toLowerCase().includes(w))).slice(0, 300);
      if (!mine.length && words.length) { const ids = shelf.find(this.#find!.text, { platforms: [use!.id], limit: 40 }).map((h) => h.id); mine = calls.filter((c) => ids.includes(c.id)); }
      this.#list = new List([...mine].sort((x, y) => Number(used.has(y.id)) - Number(used.has(x.id)) || ORDER.indexOf(x.effect) - ORDER.indexOf(y.effect)).map((c) => { const go = this.#go(c.id), set = use?.access?.calls?.[c.id]; return { id: `call ${c.id}`, label: `${WORD[go].padEnd(8)}${c.title}`, style: TONE[go], note: [EFFECT[c.effect], used.has(c.id) ? "it uses this" : "", set !== undefined ? "set here" : ""].filter(Boolean).join(", ") }; }), at); return;
    }
    const by = new Map<string, typeof calls>(); for (const c of calls) by.set(c.record, [...(by.get(c.record) ?? []), c]);
    const effects = ORDER.filter((e) => calls.some((c) => c.effect === e)).map((e): Item => { const go = uniq(calls.filter((c) => c.effect === e).map((c) => this.#go(c.id))); return { id: `effect ${e}`, label: `${(go.length === 1 ? WORD[go[0]!] : "mixed").padEnd(8)}${cap(EFFECT[e])}`, head: "All of it", style: go.length === 1 ? TONE[go[0]!] : undefined, note: `${plural(calls.filter((c) => c.effect === e).length, "action")}${use?.access?.usual?.[e] ? ", set here" : ""}` }; });
    const records = [...by].map(([record, list]) => { const n = list.filter((c) => used.has(c.id)).length, says = ORDER.filter((e) => list.some((c) => c.effect === e)).map((e) => { const go = uniq(list.filter((c) => c.effect === e).map((c) => this.#go(c.id))); return `${EFFECT[e]} ${go.length === 1 ? WORD[go[0]!] : "mixed"}`; }); return { n, item: { id: `record ${record}`, label: record, head: "By kind of record", about: says.join(" · "), note: [n ? "it uses this" : "", use?.access?.records?.[record] !== undefined ? "set here" : ""].filter(Boolean).join(", ") } as Item }; });
    this.#list = new List([...effects, ...records.sort((x, y) => y.n - x.n || x.item.label.localeCompare(y.item.label)).map((r) => r.item)], at);
  }
  /** What a sign-in will ask for, from what is on. */
  #signin(): string {
    const use = this.#use; if (!use) return ""; const shelf = this.#s.shop.shelf, every = shelf.calls(use.id), mine = new Set(this.#b.tools.flatMap((t) => { const c = callOf(t); return c ? [c] : []; })), on = every.filter((o) => mine.has(o.id) && this.#go(o.id) !== "no");
    const r = rights(platformName(shelf, use.id), on, every); return r.scopes.length ? `The sign-in will ask for ${all(r.scopes.map((x) => x.id))}.${r.wide[0] ? ` ${r.wide[0].says}` : ""}` : on.length ? "The vendor does not say which rights this needs." : "It uses nothing here yet, so the sign-in asks for no rights.";
  }
  keys(): [string, string][] { return this.#find ? [["Enter", "to the list"], ["Esc", "stop searching"]] : this.#call ? [["Space", "on or off"], ["1 2 3", "allowed, asks, off"], ["Esc", "back"]] : [["1", "allowed"], ["2", "asks"], ["3", "off"], ["0", "as around it"], ["Enter", "open"], ["/", "search"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn {
    const name = platformName(this.#s.shop.shelf, this.#use?.id ?? this.#id), o = this.#call ? this.#s.shop.shelf.get(this.#call) : undefined, lines: Line[] = [];
    let cursor: Drawn["cursor"];
    if (this.#find) { const f = this.#find.lines(w - 3, 1); lines.push([["/ ", "accent"], [f.lines[0]!]]); cursor = { row: 0, col: f.col + 2 }; }
    else lines.push([[name, "bold"], ...(this.#record || this.#effect ? [["  "], [this.#record ?? cap(EFFECT[this.#effect!]), "bold"]] as Line : []), ...(o ? [["  "], [o.title, "bold"], ["  "], [WORD[this.#go(o.id)], TONE[this.#go(o.id)]]] as Line : [])]);
    const foot = this.#call ? wrap(may(this.#b, o!, { platform: this.#id }).says || "", w).slice(0, 1) : wrap(this.#signin(), w).slice(0, 2);
    lines.push(...(this.#list.items.length ? this.#list.draw(w, h - 1 - foot.length) : [[["Nothing here has those words.", "dim"]] as Line])); while (lines.length < h - foot.length) lines.push([]);
    for (const f of foot) lines.push([[f, "dim"]]); return { lines, ...(cursor ? { cursor } : {}) };
  }
  async #set(at: Parameters<typeof setAccess>[2], to: Allow | CallUse | undefined) { const p = setAccess(this.#b, this.#id, at, to); if (Object.keys(p).length) this.#app.fresh = await this.#s.change(p, undefined, "terminal"); this.#load(); }
  async key(k: Key): Promise<boolean> {
    if (this.#find) {
      if (k.name === "escape") { this.#find = undefined; this.#load(0); return true; }
      if (/^(up|down|page)/.test(k.name)) return this.#list.key(k);
      if (k.name === "enter") { const now = this.#list.now; if (now) { this.#record = this.#s.shop.shelf.get(now.id.slice(5))?.record; this.#find = undefined; this.#load(0); this.#list.at = Math.max(0, this.#list.items.findIndex((x) => x.id === now.id)); } return true; }
      const did = this.#find.key(k); this.#load(0); return did;
    }
    if (k.name === "escape") { if (this.#call) this.#call = undefined; else if (this.#record || this.#effect) this.#record = this.#effect = undefined; else { this.#app.shut(); return true; } this.#load(this.#was.pop() ?? 0); return true; }
    const now = this.#list.now, c = k.name === "text" ? k.text! : "", [kind = "", ...rest] = (now?.id ?? "").split(" "), id = rest.join(" ");
    if (c === "/" && !this.#call) { this.#find = new Field(); this.#record = this.#effect = undefined; this.#load(0); return true; }
    if (k.name === "enter") { if (kind === "record") { this.#was.push(this.#list.at); this.#record = id; this.#load(0); } else if (kind === "effect") { this.#was.push(this.#list.at); this.#effect = id as Effect; this.#load(0); } else if (kind === "call") { this.#was.push(this.#list.at); this.#call = id; this.#load(0); } return true; }
    if (c === "0" || ALLOW[c]) { const at = this.#call ? { call: this.#call } : kind === "record" ? { record: id } : kind === "call" ? { call: id } : kind === "effect" ? { effect: id as Effect } : undefined; if (at) await this.#set(at, c === "0" ? undefined : ALLOW[c]); return true; }
    if (c === " " && this.#call && (kind === "send" || kind === "see")) {
      const set = this.#use?.access?.calls?.[this.#call], own: CallUse = typeof set === "object" ? structuredClone(set) : set ? { allow: set } : {}, part: { only?: string[]; never?: string[] } = { ...own[kind] }, never = part.never ?? [];
      if (now!.ticked) { if (part.only) part.only = part.only.filter((x) => x !== id); else part.never = [...never, id]; } else { if (never.includes(id)) part.never = never.filter((x) => x !== id); else if (part.only) part.only = [...part.only, id]; }
      if (!part.never?.length) delete part.never; if (Object.keys(part).length) own[kind] = part; else delete own[kind];
      await this.#set({ call: this.#call }, Object.keys(own).length ? own : undefined); return true;
    }
    return this.#list.key(k);
  }
}
