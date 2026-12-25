// `patchbay` with nothing after it: the server on this machine, and the application in a window of its own.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Shop } from "../cli/engine.ts";
import { hereFor, runCommand } from "../cli/engine.ts";
import { Mistake, type Told } from "../cli/types.ts";
import { about } from "./about.ts";
import { agents } from "./agents.ts";
import { Books } from "./books.ts";
import { connections } from "./connections.ts";
import { door } from "./door.ts";
import { Events } from "./events.ts";
import { workersHere } from "./parts.ts";
import { ready } from "./page.ts";
import { peopleAt } from "./people.ts";
import type { Route, World } from "./route.ts";
import { rules } from "./rules.ts";
import { settings } from "./settings.ts";
import { talkFor } from "./talking.ts";
import { openWindow } from "./window.ts";
import { Work, type WorkOptions } from "./work.ts";

export const PORT = 8800;
export interface Running { port: number; address: string; /** With its key in it, for the window. */ open: string; key: string; events: Events; world: World; close(): Promise<void> }
export interface ServeOptions { port?: number; page?: string; work?: Partial<WorkOptions>; talk?: boolean; watch?: boolean; also?: string }

/** Every part's own routes: src/<part>/routes.ts, exported as `routes`. */
async function partsRoutes(): Promise<Route[]> {
  const src = join(import.meta.dirname, ".."), out: Route[] = [];
  for (const d of readdirSync(src).sort()) { const at = join(src, d, "routes.ts"); if (d !== "server" && existsSync(at)) { const m = (await import(pathToFileURL(at).href)) as { routes?: Route[] }; if (Array.isArray(m.routes)) out.push(...m.routes); } }
  return out;
}

export async function serve(shop: Shop, o: ServeOptions = {}): Promise<Running> {
  const key = randomBytes(32).toString("base64url"), events = new Events(), stop = new AbortController(), tell = (e: Told) => { shop.tell(e); };
  const off = shop.hear((e) => { events.tell(e); }), books = new Books(shop, tell), also = o.also ?? process.env.PATCHBAY_PAGE;
  const work = new Work({ root: shop.root, tell, key: (w) => shop.models.keyFor(w === "claude" ? "anthropic" : "openai"), watch: (agent) => books.working(agent), secrets: () => shop.vault.values(), ...o.work });
  const world: World = { ...shop, tell, books, work, signal: stop.signal };
  // What a part keeps for itself stands before ours, so that it can take a route over.
  const own = await partsRoutes(), names = new Set(own.map((r) => r.at)), routes = [...own, ...[...about, ...agents, ...rules, ...settings, ...connections].filter((r) => !names.has(r.at))];
  const talk = o.talk === false ? undefined : await talkFor(shop, (caller, signal) => hereFor(shop, { caller, signal, tell: () => {} }), runCommand);
  const people = peopleAt(shop.vault.home), d = door({ world, events, routes, key, who: (k) => people.who(k), back: (q) => shop.signins.came(q), page: o.page ?? join(shop.root, "bench/dist"), logos: join(shop.root, "catalogue/logos"), ...(talk ? { first: talk.routes } : {}), ...(also ? { also } : {}) });
  const port = await d.listen(o.port ?? PORT); if (o.watch !== false) books.watch();
  const address = `http://localhost:${port}/`; shop.signins.back = `${address}connect/back`;
  return { port, address, open: `${address}?key=${key}`, key, events, world, async close() { stop.abort(new Error("Patchbay was closed")); work.close(); off(); books.close(); events.close(); await talk?.close(); await shop.tries.close(); await d.close(); } };
}

interface There { port: number; pid: number; root: string; key: string }
const noteAt = (shop: Shop) => join(shop.vault.home, "server.json");
/** One that runs already, for this folder. */
export async function running(shop: Shop): Promise<There | undefined> {
  let s: There; try { s = JSON.parse(readFileSync(noteAt(shop), "utf8")) as There; process.kill(s.pid, 0); } catch { return undefined; }
  if (s.root !== shop.root) return undefined;
  try { const r = await fetch(`http://127.0.0.1:${s.port}/api/me`, { headers: { cookie: `patchbay-${s.port}=${s.key}` }, signal: AbortSignal.timeout(2000) }); return r.ok ? s : undefined; } catch { return undefined; }
}

/** Runs until it is stopped. A second one opens another window on the first. */
export async function open(shop: Shop, signal: AbortSignal): Promise<number> {
  const say = (s: string) => process.stdout.write(`${s}\n`), show = async (address: string) => { if (process.env.PATCHBAY_WINDOW === "none") return; if (!(await openWindow(address))) say(`Open this in a browser: ${address}`); };
  const had = await running(shop); if (had) { say("Patchbay is running already. Here is its window."); await show(`http://localhost:${had.port}/?key=${had.key}`); return 0; }
  let s: Running;
  try { s = await serve(shop); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e; s = await serve(shop, { port: 0 }); say(`Something else has port ${PORT}, so this one has another.`); }
  if (!(await fit(shop, s, say, signal))) return 0;
  return stay(shop, s, signal, async () => { say(`Patchbay is open at ${s.address}  Press Ctrl and C to close it.`); await show(s.open); });
}
/** `patchbay serve`: the same with no window. It says the address to open, which holds its key. */
export async function serveOnly(shop: Shop, signal: AbortSignal, o: { port?: number; json?: boolean } = {}): Promise<number> {
  const say = (s: string) => process.stdout.write(`${s}\n`), port = o.port ?? PORT, had = o.port === undefined ? await running(shop) : undefined;
  if (had) { const at = `http://localhost:${had.port}/?key=${had.key}`; say(o.json ? JSON.stringify({ port: had.port, open: at, already: true }) : `Patchbay is running already. Open ${at}`); return 0; }
  let s: Running;
  try { s = await serve(shop, { port }); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e; throw new Mistake(`Something else has port ${port}`, ["./patchbay serve --port 0"]); }
  if (!(await fit(shop, s, o.json ? (l) => process.stderr.write(`${l}\n`) : say, signal))) return 0;
  return stay(shop, s, signal, () => { say(o.json ? JSON.stringify({ port: s.port, open: s.open }) : `Patchbay is at ${s.address}\nOpen ${s.open}\nPress Ctrl and C to stop it.`); });
}
/** The port is taken first, so that nobody waits for a page and then hears that there is no room for it. */
async function fit(shop: Shop, s: Running, say: (line: string) => void, signal: AbortSignal): Promise<boolean> { try { await ready(shop.root, say, signal); } catch (e) { await s.close(); throw e; } if (signal.aborted) await s.close(); return !signal.aborted; }
/** Leaves word of itself for a second start, unless another has, and stays until it is stopped. */
async function stay(shop: Shop, s: Running, signal: AbortSignal, ready: () => void | Promise<void>): Promise<number> {
  const note = noteAt(shop);
  if (!(await running(shop))) { mkdirSync(shop.vault.home, { recursive: true, mode: 0o700 }); writeFileSync(`${note}.part`, JSON.stringify({ port: s.port, pid: process.pid, root: shop.root, key: s.key } satisfies There), { mode: 0o600 }); renameSync(`${note}.part`, note); }
  await ready();
  // Asked of other programs, which takes half a second. The first page to want them then has them.
  void workersHere(); void shop.models.state().catch(() => {});
  await new Promise<void>((done) => { if (signal.aborted) done(); signal.addEventListener("abort", () => done(), { once: true }); process.once("SIGTERM", () => done()); });
  try { if ((JSON.parse(readFileSync(note, "utf8")) as There).pid === process.pid) rmSync(note, { force: true }); } catch { /* It is gone. */ }
  await s.close(); return 0;
}
