// Picks a file in Reading and reads the heading of the page beside it, drawn as the browser is given it.
import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import { createRequire } from "node:module";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { reading as routes } from "../dev/reading/routes.ts";

const root = fileURLToPath(new URL("..", import.meta.url)), need = createRequire(import.meta.url), React = need("react"), { renderToString } = need("react-dom/server");
Object.assign(globalThis, { document: { body: { nodeType: 1 }, documentElement: { dataset: {} }, querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} }, requestAnimationFrame: () => 0 });
const plain = React.useSyncExternalStore; React.useSyncExternalStore = (on: unknown, now: unknown, first: unknown) => plain(on, now, first ?? now); React.useLayoutEffect = () => {};
let hold: Promise<void> | null = null;
globalThis.fetch = (async (url: string, o: { method?: string } = {}) => {
  const at = new URL(url, "http://x"); let out: unknown, status = 200; if (at.pathname.includes("/sources/")) await hold;
  await routes({ req: Object.assign((async function* () {})(), { headers: {} }) as unknown as IncomingMessage, path: at.pathname, q: at.searchParams, method: o.method ?? "GET", send: (b, s = 200) => { out = structuredClone(b); status = s; }, tell: () => {}, shelf: () => [] }); return new Response(JSON.stringify(out), { status });
}) as typeof fetch;
const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: "custom", logLevel: "error", optimizeDeps: { noDiscovery: true } }); after(() => vite.close());
const s = await vite.ssrLoadModule("/src/reading/state.ts"), { Page } = await vite.ssrLoadModule("/src/reading/Page.tsx");
const page = () => renderToString(React.createElement(Page, { scroller: { current: null } })) as string, head = () => page().match(/id="rd-doc">([^<]*)</)?.[1], until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(ok()); };

test("a file that was not read shows its own page, with why", async () => {
  await s.open("refund-desk-two"); const { at } = s.reading.get(), [first, second] = at.sources, bad = at.sources.find((x: { state: string }) => x.state === "failed"); s.show(first.id); await until(() => !!s.reading.get().texts[first.id]); assert.equal(head(), first.title);
  s.show(bad.id); assert.equal(head(), bad.title); assert.match(page(), /Not read\./); assert.ok(page().includes(bad.says.slice(0, 40)));
  // Another that has to be fetched: what stood there stays until it is here, and then it is the new one.
  let go = () => {}; hold = new Promise((r) => { go = r; }); s.show(second.id); assert.equal(head(), bad.title); go(); await until(() => !!s.reading.get().texts[second.id]); assert.equal(head(), second.title);
});
