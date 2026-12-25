// The settings on a full screen: found by group or by words, each with how it stands, on whose word, and what it takes.
import { Mistake } from "../cli/types.ts";
import { GROUPS } from "../options/index.ts";
import { said, takes, typed } from "../options/kinds.ts";
import { stands } from "../options/shown.ts";
import type { Shown } from "../options/types.ts";
import { clean, Field, wrap, type Drawn, type Key, type Line, type Style } from "./screen.ts";
import { List, type App, type Item, type View } from "./terminal.ts";
import { cap, lead } from "./words.ts";

const stood = (s: Shown) => { const x = stands(s); return x.value === null || x.value === undefined ? "not set" : said(s.value, x.value); };
const whose = (s: Shown) => { const by = stands(s).by; return by === "company" ? (s.house!.fixed ? `settled by ${s.house!.name}` : `from ${s.house!.name}`) : by === "agent" ? "set here" : ""; };
/** Ids start with "set ", so that they stand beside questions in one list. */
export const settingItems = (list: Shown[], heads = false): Item[] => list.map((s) => ({ id: `set ${s.id}`, label: s.of ? `${s.label} (${s.of})` : s.label, about: `${cap(lead(stood(s)))}. ${s.about}`, ...(whose(s) ? { note: whose(s) } : {}), ...(heads ? { head: GROUPS.find((g) => g.id === s.group)!.title } : {}) }));

export class SettingsView implements View {
  full = true; #app: App; #group: string | undefined; #list!: List;
  constructor(app: App) { this.#app = app; this.#load(); }
  #load(at = 0) {
    const all = this.#app.s.settings();
    this.#list = new List(this.#group ? settingItems(all.filter((s) => s.group === this.#group)) : GROUPS.flatMap((g) => { const mine = all.filter((s) => s.group === g.id), here = mine.filter((s) => s.now !== undefined).length; return mine.length ? [{ id: g.id, label: g.title, about: g.about, note: `${mine.length}${here ? `, ${here} set` : ""}` }] : []; }), at);
  }
  keys(): [string, string][] { return [["Enter", this.#group ? "change it" : "open"], ["↑↓", "move"], ["/", "find"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn { const at = this.#list.at; this.#load(at); return { lines: [[[this.#group ? GROUPS.find((g) => g.id === this.#group)!.title : "Settings", "bold"]], [], ...this.#list.draw(w, h - 2)] }; }
  key(k: Key): boolean | Promise<boolean> {
    const now = this.#list.now;
    if (k.name === "escape") { if (this.#group) { const was = this.#group; this.#group = undefined; this.#load(); this.#list.at = Math.max(0, this.#list.items.findIndex((x) => x.id === was)); } else this.#app.shut(); return true; }
    if (k.name === "enter" && now) { if (this.#group) this.#app.open(new SettingView(this.#app, now.id.slice(4))); else { this.#group = now.id; this.#load(); } return true; }
    if (k.name === "text" && k.text === "/") return this.#app.common(k);
    return this.#list.key(k);
  }
}

const USUAL = "\u0000usual", OTHER = "\u0000other";
/** One setting: its choices, or a field for what it takes. */
export class SettingView implements View {
  full = true; #app: App; #id: string; #list: List | undefined; #field = new Field(); #typing: boolean; #many = false;
  constructor(app: App, id: string) {
    this.#app = app; this.#id = id; const s = this.#now(), v = stands(s).value, k = s.value, on = Array.isArray(v) ? v.map(String) : [String(v)];
    const back: Item = { id: USUAL, label: s.house ? `As ${s.house.name} says` : "The usual", about: s.house ? said(k, s.house.value) : s.usual === null || s.usual === undefined ? s.why : `${said(k, s.usual)}. ${s.why}` };
    const of = k.is === "yes/no" ? [{ id: "true", label: "Yes" }, { id: "false", label: "No" }] : k.is === "choice" ? k.of : []; this.#many = k.is === "choice" && !!k.many;
    if (of.length) this.#list = new List([...of.map((c): Item => ({ id: c.id, label: c.label, ...("about" in c && c.about ? { about: c.about } : {}), ...(this.#many ? { ticked: on.includes(c.id) } : {}) })), ...(s.now !== undefined ? [back] : [])], Math.max(0, of.findIndex((c) => on.includes(c.id))));
    else if (s.now !== undefined) this.#list = new List([{ id: OTHER, label: "Another value…" }, back]);
    this.#typing = !this.#list;
    if (this.#typing || s.now !== undefined) this.#field = new Field(typeof v === "string" || typeof v === "number" ? String(v) : Array.isArray(v) && v.every((x) => typeof x === "string") ? v.join(", ") : v && typeof v === "object" ? (k.is === "rows" ? said(k, v) : JSON.stringify(v)) : "");
  }
  #now(): Shown { const s = this.#app.s.settings().find((x) => x.id === this.#id); if (!s) throw new Mistake("this setting no longer applies"); return s; }
  keys(): [string, string][] { return this.#typing ? [["Enter", "take it"], ["Esc", "back"]] : [["Enter", "take it"], ...(this.#many ? [["Space", "tick"] as [string, string]] : []), ["↑↓", "move"], ["Esc", "back"]]; }
  draw(w: number, h: number): Drawn {
    const s = this.#now(), lines: Line[] = [], put = (t: string, style?: Style) => { for (const l of wrap(clean(t), w)) lines.push([[l, style]]); };
    put(s.of ? `${s.label} (${s.of})` : s.label, "bold"); put(s.about, "dim"); const by = whose(s); put(`Now: ${lead(stood(s))}${by ? `, ${by}.` : `. ${s.why.replace(/\.$/, "")}.`}`, "dim");
    if (s.mind) put(`${s.mind.replace(/\.$/, "")}.`, "warn"); for (const n of s.cannot ?? []) put(`${n.where}: ${n.why.replace(/\.$/, "")}.`, "warn"); lines.push([]);
    if (s.house?.fixed) { put(`${s.house.name} has settled this for all its agents, so it is not changed here.`); return { lines: lines.slice(0, h) }; }
    if (this.#typing) { put(`It takes ${takes(s.value)}.`, "dim"); const f = this.#field.lines(w - 3, 3), at = lines.length; f.lines.forEach((l, i) => lines.push([[i ? "  " : "› ", "accent"], [l]])); return { lines, cursor: { row: at + f.row, col: f.col + 2 } }; }
    return { lines: [...lines, ...this.#list!.draw(w, Math.max(3, h - lines.length))] };
  }
  async #give(value: unknown) { const r = await this.#app.s.setting(this.#id, value); this.#app.note = [`${r.did}.`, "ok"]; this.#app.shut(); return true; }
  key(k: Key): boolean | Promise<boolean> {
    const s = this.#now();
    if (k.name === "escape") { if (this.#typing && this.#list) this.#typing = false; else this.#app.shut(); return true; }
    if (s.house?.fixed) return false;
    if (this.#typing) { if (k.name !== "enter") return this.#field.key(k); const t = this.#field.text.trim(); return t ? this.#give(typed(s.value, t)) : this.#give(null); }
    if (k.name === "enter") {
      const id = this.#list!.now!.id; if (id === OTHER) { this.#typing = true; return true; } if (id === USUAL) return this.#give(null);
      return this.#give(this.#many ? this.#list!.items.filter((x) => x.ticked).map((x) => x.id) : s.value.is === "yes/no" ? id === "true" : id);
    }
    return this.#list!.key(k);
  }
}
