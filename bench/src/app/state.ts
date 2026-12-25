// What the screens outside one agent know, fed by the server's answers and its events.
import type { Library } from "../../../src/server/api.ts";
import type { Example } from "../../../src/server/examples.ts";
import type { Connection } from "../../../src/server/connect.ts";
import { data, live } from "../data/state.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { from, type HousePatch, type Settings } from "./api.ts";
import { fetching } from "./load.ts";

const words = (e: unknown) => e instanceof Error ? e.message : String(e);
/** Goes up every minute, for what says how long ago something was. */
export const minute = store({ n: 0 }); if (typeof document !== "undefined") setInterval(() => { if (!document.hidden) minute.set((s) => ({ n: s.n + 1 })); }, 60e3);
/** What the library holds. */
export const shelf = store<{ at: Library | null }>({ at: null });
export const loadShelf = () => from.library().then((at) => shelf.set((s) => ({ at: keepSame(s.at, at) })), () => {});
/** The whole agents that come with Patchbay. */
export const examples = store<{ all: Example[] | null; bad: string }>({ all: null, bad: "" });
export const loadExamples = () => from.examples().then((all) => examples.set((s) => ({ all: keepSame(s.all, all), bad: "" })), (e) => examples.set({ bad: words(e) }));
/** What is signed in to. */
export const joined = store<{ all: Connection[] | null; bad: string }>({ all: null, bad: "" });
export const loadJoined = () => from.connections().then((all) => joined.set((s) => ({ all: keepSame(s.all, all), bad: "" })), (e) => joined.set({ bad: words(e) }));
/** One platform in full, with the ways in. By its id. */
export const signing = store<{ of: Record<string, { rows: Connection[] | null; bad: string }> }>({ of: {} });
export const loadOne = (id: string, agent?: string): Promise<Connection[] | null> => from.connection(id, agent).then((rows) => { signing.set((s) => ({ of: { ...s.of, [id]: { rows: keepSame(s.of[id]?.rows ?? null, rows), bad: "" } } })); return rows; }, (e) => { signing.set((s) => ({ of: { ...s.of, [id]: { rows: s.of[id]?.rows ?? null, bad: words(e) } } })); return null; });
/** What the company has said for all its agents. */
export const house = store<{ at: Settings | null; bad: string }>({ at: null, bad: "" });
export const loadHouse = () => from.settings().then((at) => house.set({ at, bad: "" }), (e) => house.set({ bad: words(e) }));
/** Keeps some of it. Throws where the server says no. */
export const keepHouse = (patch: HousePatch) => from.keepSettings(patch).then((at) => house.set({ at, bad: "" }));
let wanted = false; export const loadHome = () => (wanted = true, Promise.all([loadJoined(), shelf.get().at ? undefined : loadShelf()]).then(() => {}));
fetching.set("home", () => void loadHome()); fetching.set("connections", () => void loadJoined());

live((e) => { if (e.type === "connection") { if (joined.get().all) void loadJoined(); if (signing.get().of[e.platform]) void loadOne(e.platform); } if (e.type === "catalogue" && e.state === "ready" && shelf.get().at) void loadShelf(); });
// What could not be read while the server was away is asked for again when it is back.
let link = data.get().link; data.on(() => { const now = data.get().link; if (now === link) return; const back = (link === "down" || link === "shut") && now === "up"; link = now; if (back && wanted) void loadHome(); });
