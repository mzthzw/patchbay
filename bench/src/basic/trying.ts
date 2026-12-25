// What was tried of the agent that is open: its examples as they last came out, and what somebody typed in. Everything is
// played by the server on this machine, on made-up records. What was said to be right is remembered in this browser.
import type { Test } from "../../../src/blueprint/types.ts";
import type { TryFull, TryRow } from "../../../src/server/api.ts";
import { ask, Refused } from "../data/api.ts";
import { data, live } from "../data/state.ts";
import { store } from "../lib/store.ts";

const e = encodeURIComponent, words = (x: unknown) => x instanceof Error ? x.message : String(x), at = (name: string) => `/agents/${e(name)}`;
interface Kept { print: string }
/** What could not be played, and what was answered instead. It stays until the same is played, or somebody goes on to something else. `tests`: the examples; none for something typed in or set going, and `try` for a question that was being answered. */
export interface Cannot { tests: string[]; try?: string; /** It was to be kept as an example. */ keep?: true; /** It was to be played with its model. */ model?: true; raw: string; status: number; revision: string }
interface State { name: string; rows: TryRow[] | null; bad: string; full: Record<string, TryFull>; /** Names of examples that are being played, and "" for something typed in. */ now: string[]; right: Record<string, Kept>; cannot: Cannot | null }
const NONE: State = { name: "", rows: null, bad: "", full: {}, now: [], right: {}, cannot: null };
export const tried = store<State>(NONE);
const KEEP = (name: string) => `patchbay.right.${name}`;
const read = (name: string): Record<string, Kept> => { try { return JSON.parse(localStorage.getItem(KEEP(name)) ?? "{}") as Record<string, Kept>; } catch { return {}; } };
const mine = (name: string) => tried.get().name === name;

/** The newest of each example, and what was typed in, each with all its steps. */
export async function loadTried(name: string) {
  if (!mine(name)) tried.set({ ...NONE, name, right: read(name) });
  try {
    const rows = await ask<TryRow[]>("GET", `${at(name)}/tries?limit=100`); if (!mine(name)) return;
    /* The newest from its written words, and the newest with its model. */ const newest = new Set<string>(), of = (r: TryRow) => `${r.by === "script"}|${r.says}`, want = rows.filter((r) => r.kind !== "test" || !newest.has(of(r)) && !!newest.add(of(r))).slice(0, 60);
    tried.set({ rows: want, bad: "" });
    for (const r of want) { const have = tried.get().full[r.id]; if (have && have.at === r.at) continue; const full = await ask<TryFull>("GET", `${at(name)}/tries/${e(r.id)}`); if (!mine(name)) return; tried.set((s) => ({ full: { ...s.full, [r.id]: full } })); }
  } catch (x) { if (mine(name)) tried.set({ bad: words(x) }); }
}
const busy = (what: string[], on: boolean) => tried.set((s) => ({ now: on ? [...s.now, ...what.filter((w) => !s.now.includes(w))] : s.now.filter((w) => !what.includes(w)) }));
export const could = (x: unknown, what: Pick<Cannot, "tests" | "try" | "keep" | "model">) => tried.set({ cannot: { ...what, raw: words(x), status: x instanceof Refused ? x.status : typeof x === "string" ? 200 : 0, revision: data.get().agent?.revision ?? "" } });
export const settle = () => tried.set({ cannot: null });
/** Plays examples by name, from their written words, or with the agent's own model where a person asked for that. On practice either way. */
export async function play(name: string, tests: string[], model = false) {
  if (!tests.length) return; busy(tests, true);
  try { await ask("POST", `${at(name)}/test`, { tests, on: "practice", ...(model ? { model } : {}) }); await loadTried(name); if (mine(name)) settle(); } catch (x) { if (mine(name)) could(x, { tests, ...(model ? { model } : {}) }); }
  if (mine(name)) busy(tests, false);
}
type Going = { conversation: string; run: string } | { says: string };
/** Something of one's own: said to it, answered, or set going as the clock would. Gives the name of the try, or nothing if there is none. */
async function go(name: string, path: "say" | "start", body: unknown, of?: string): Promise<string | undefined> {
  busy([""], true); let id: string | undefined;
  try { const r = await ask<Going>("POST", `${at(name)}/${path}`, body); if ("says" in r) { if (mine(name)) could(r.says, { tests: [] }); return void busy([""], false); } else { await loadTried(name); id = r.run; } if (mine(name)) settle(); } catch (x) { if (mine(name)) could(x, { tests: [], ...(of ? { try: of } : {}) }); }
  if (mine(name)) busy([""], false); return id;
}
export const sayTo = (name: string, text: string) => go(name, "say", { text });
export const answer = (name: string, conversation: string, approve: string, yes: boolean, of: string) => go(name, "say", { conversation, approve, yes }, of);
export const begin = (name: string, start: number) => go(name, "start", { start });
/** The example that a try would make, held to what came of it. */
export const exampleOf = (name: string, id: string) => ask<Test>("GET", `${at(name)}/tries/${e(id)}/test`);
/** Somebody looked and said it is right, or takes that back. */
export function putRight(name: string, test: string, print: string | null) { const right = { ...tried.get().right }; if (print) right[test] = { print }; else delete right[test]; tried.set({ right }); try { localStorage.setItem(KEEP(name), JSON.stringify(right)); } catch { /* It holds for as long as the page is open. */ } }

live((x) => { const s = tried.get(); if (!s.rows || x.agent !== s.name) return; if (x.type === "test" && x.state === "running") busy([x.name], true); else if (x.type === "test") { if (!data.get().agent) return; /* It is still being played until what came of it is there to see. */ void loadTried(s.name).then(() => { if (mine(s.name)) busy([x.name], false); }); } });
