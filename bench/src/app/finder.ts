// What the search over everything looks through. Places, agents, platforms and things to do are known to the page already;
// calls, rules and settings are asked of the server as the words are typed.
import { data, platform } from "../data/state.ts";
import { ui, setDrawer, setGround } from "../data/ui.ts";
import type { Logo } from "../data/api.ts";
import { to, where } from "../lib/route.ts";
import { store } from "../lib/store.ts";
import { PLACES } from "./screens.ts";
import { from, type RuleBook } from "./api.ts";
import { house, loadHouse, loadShelf, shelf } from "./state.ts";
import { homeOf } from "./way.ts";
import { GROUP, tabOf } from "./words.ts";

export type Scope = "" | "menu" | "agents";
export const finder = store({ open: false, scope: "" as Scope });
export const open = (scope: Scope) => finder.set({ open: true, scope });
export const shut = () => finder.set({ open: false });

export interface Found { key: string; group: string; title: string; sub?: string; logo?: Logo | undefined; marks?: string[]; to?: string; act?: () => void; tag?: string; score: number }

/** The rule books, read the first time something is looked for. */
export const books = store<{ all: RuleBook[] }>({ all: [] });
let asked = false;
/** Fetches what only a search over everything needs. Whoever may not see it finds less, and is told nothing. */
export function gather() {
  if (asked) return; asked = true; if (!house.get().at) void loadHouse();
  void loadShelf().then(() => Promise.all((shelf.get().at?.books ?? []).map((b) => from.book(b.name).catch(() => null)))).then((all) => books.set({ all: all.filter((b) => b !== null) }));
}

const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
/** How well a name fits what was typed: the start counts most, then the start of a word, then anywhere. Every word has to be there. */
export function fits(q: string, name: string, more = ""): number {
  const words = plain(q).split(/\s+/).filter(Boolean); if (!words.length) return 1; const n = plain(name), m = plain(more); let sum = 0;
  for (const w of words) { const at = n.indexOf(w); const one = at === 0 ? 10 : at > 0 && /[^a-z0-9]/.test(n[at - 1]!) ? 7 : at > 0 && w.length > 1 ? 4 : w.length > 2 && m.includes(w) ? 1.5 : 0; if (!one) return 0; sum += one; }
  return sum / words.length + Math.max(0, 1 - n.length / 60);
}

const doing = (): Omit<Found, "score">[] => {
  const dark = ui.get().ground === "dark", name = where.get().route.agent;
  return [
    { key: "do:new", group: "Do", title: "New agent", to: "/new" },
    { key: "do:ground", group: "Do", title: dark ? "Light ground" : "Dark ground", sub: "How the page looks", act: () => setGround(dark ? "light" : "dark") },
    ...(name ? [{ key: "do:terminal", group: "Do", title: ui.get().drawer ? "Close the terminal" : "Open the terminal", sub: "The coding agent on this agent", act: () => setDrawer(!ui.get().drawer) }] : []),
  ];
};

/** What is found without asking anybody. */
export function near(q: string, scope: Scope): Found[] {
  const { agents, platforms } = data.get(), out: Found[] = [], add = (f: Omit<Found, "score">, more = "", lift = 0) => { const score = fits(q, f.title, more); if (score) out.push({ ...f, score: score + lift }); };
  if (scope !== "agents") for (const p of PLACES) add({ key: `place:${p.id}`, group: "Places", title: p.name, to: p.path }, "", 2);
  for (const a of agents ?? []) add({ key: `agent:${a.name}`, group: "Agents", title: a.title, sub: a.job, marks: a.platforms, to: homeOf(a.name) }, a.job, 1);
  if (scope !== "agents") for (const d of doing()) add(d, d.sub);
  if (q.trim() && scope !== "agents") for (const p of platforms ?? []) { const f = fits(q, p.name, `${p.vendor} ${p.category}`); if (f >= 1.5) out.push({ key: `platform:${p.id}`, group: "Platforms", title: p.name, sub: p.does, logo: p.logo, to: to("platform", { platform: p.id }), score: f }); }
  if (q.trim().length > 1 && scope !== "agents") {
    for (const o of house.get().at?.options ?? []) add({ key: `setting:${o.id}`, group: "Settings", title: o.label, sub: `${GROUP[o.group] ?? "Settings"}. ${o.about}`, to: to("settings", {}, { part: tabOf(o.group), set: o.id }) }, `${o.about} ${GROUP[o.group] ?? ""} ${o.id}`);
    for (const b of books.get().all) { add({ key: `book:${b.name}`, group: "Rules", title: b.title, sub: b.about, to: to("book", { book: b.name }) }, b.about, 1); for (const r of b.rules) add({ key: `rule:${b.name} ${r.id} ${r.starts ?? ""}`, group: "Rules", title: r.says, sub: `${r.id}, ${b.title}`, to: to("book", { book: b.name }, { rule: r.starts ? `${r.id} ${r.starts}` : r.id }) }, r.id); }
  }
  return out.sort((a, b) => b.score - a.score);
}
export const callsAs = (hits: { id: string; platform: string; title: string; effect: string; score: number }[]): Found[] => hits.map((h) => ({ key: `call:${h.id}`, group: "Calls", title: h.title, sub: platform(h.platform)?.name ?? h.platform, logo: platform(h.platform)?.logo, tag: h.effect, to: to("platform", { platform: h.platform }, { call: h.id }), score: h.score }));
