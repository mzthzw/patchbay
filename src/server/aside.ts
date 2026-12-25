// One of the threads beside the server's own: it runs the routes that are named to it, one after another as they come.
import { parentPort, workerData } from "node:worker_threads";
import { shopAt } from "../cli/engine.ts";
import type { Told } from "../cli/types.ts";
import { failed, type Back, type Beside, type Hint, type Sent } from "./apart.ts";
import { Books } from "./books.ts";
import { Bytes, Refusal, type Route, type World } from "./route.ts";
import { routesOf } from "./routes.ts";
import { plainFile, Vault } from "./vault.ts";

const { root, home, plain, lane } = workerData as Beside, port = parentPort!, say = (m: Back) => port.postMessage(m);
// What comes before it is ready waits its turn.
const stop = new AbortController(); let going = 0;
const ready = (async () => {
  const shop = await shopAt(root, { vault: plain ? new Vault(home, plainFile(home)) : new Vault(home) }), fresh = shop.fresh;
  shop.hear((e) => say({ tell: e }));
  const books = new Books(shop, (e: Told) => shop.tell(e)); if (lane === "look") say({ known: books.known() });
  books.onStale = () => say({ stale: true }); shop.fresh = () => { fresh(); say({ fresh: true }); };
  const work = new Proxy({}, { get() { throw new Error("A coding agent is started by the server itself"); } }) as World["work"];
  return { books, fresh, routes: new Map<string, Route>((await routesOf()).map((r) => [r.at, r])), world: { ...shop, books, work, signal: stop.signal } as World };
})();
let turn = 0, turns = 0; const ends = new Map<string, () => void>();

port.on("message", async (m: Sent | Hint) => {
  if ("hint" in m && m.hint === "stop") { stop.abort(new Error("Patchbay was closed")); await ready.catch(() => {}); while (going) await new Promise((y) => setTimeout(y, 20)); process.exit(0); }
  if ("hint" in m) {
    const { books } = await ready;
    try { if (m.hint === "look") books.look(m.agent); else if (m.hint === "began") ends.set(m.agent, books.working(m.agent, m.was)); else { const end = ends.get(m.agent); ends.delete(m.agent); end?.(); } } catch { /* It was taken away meanwhile. */ }
    return;
  }
  going++; try {
    const { books, fresh, routes, world } = await ready, { from, q, ...ask } = m.ask, route = routes.get(m.at)!;
    if (m.fresh !== turns) { turns = m.fresh; fresh(); }
    if (m.turn !== turn) { turn = m.turn; books.older(); }
    const got = await route.run({ ...ask, bytes: Buffer.from(ask.bytes), q: new URLSearchParams(q), from() { if (!from) throw new Refusal(428, "Say in If-Match which revision this change was made from", { next: ["Read it again, and send its revision"] }); return from; } }, world);
    say(got instanceof Bytes ? { id: m.id, bytes: got.data, type: got.type } : { id: m.id, json: JSON.stringify(got ?? {}) });
  } catch (e) { if (process.env.PATCHBAY_TRACE) console.error(e); say({ id: m.id, failed: failed(e) }); } finally { going--; }
});
