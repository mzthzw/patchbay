// Many tabs in a real browser, with the real server behind them. A browser keeps six lines to one address, for all its tabs
// together, so this is where it shows when a tab holds more than it should. It runs where a Chromium or Chrome is found, with
// no window and a profile of its own, and is left out where there is none. PATCHBAY_BROWSER names another.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { build } from "vite";
import { serve } from "../../src/server/start.ts";
import { LATE, repo } from "../../test/help/repo.ts";

const cache = process.platform === "darwin" ? "Library/Caches" : process.platform === "win32" ? "AppData/Local" : ".cache";
const browser = [process.env.PATCHBAY_BROWSER, ...globSync(join(homedir(), cache, "ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell{,.exe}")).sort().reverse(),
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((x) => x && existsSync(x));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, so: () => unknown, ms = 60_000) { for (const end = Date.now() + ms; ;) { if (await so()) return; if (Date.now() > end) assert.fail(`not within ${ms / 1000} s: ${what}`); await wait(50); } }

/** A browser, spoken to by its own protocol. */
async function opened() {
  const own = mkdtempSync(join(tmpdir(), "patchbay-tabs-")), p = spawn(browser!, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${own}`, "--no-first-run", "--no-default-browser-check", "--use-mock-keychain", "--password-store=basic", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
  const ended = new Promise((r) => p.on("exit", r)); after(async () => { p.kill(); await ended; rmSync(own, { recursive: true, force: true, maxRetries: 5 }); });
  const at = join(own, "DevToolsActivePort"); await until("the browser is there", () => existsSync(at) && readFileSync(at, "utf8").includes("\n"));
  const [port, path] = readFileSync(at, "utf8").split("\n"), ws = new WebSocket(`ws://127.0.0.1:${port}${path}`), waiting = new Map<number, (m: any) => void>(); let n = 0;
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no; }); ws.onmessage = (m) => { const got = JSON.parse(String(m.data)); waiting.get(got.id)?.(got); waiting.delete(got.id); };
  const ask = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((yes, no) => { waiting.set(++n, (m) => m.error ? no(new Error(`${method}: ${m.error.message}`)) : yes(m.result)); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  return async (url: string) => {
    const { targetId } = await ask("Target.createTarget", { url: "about:blank" }), { sessionId } = await ask("Target.attachToTarget", { targetId, flatten: true }); void ask("Page.navigate", { url }, sessionId).catch(() => {});
    const run = async (js: string) => (await ask("Runtime.evaluate", { expression: js, awaitPromise: true, returnByValue: true }, sessionId)).result?.value;
    return { run, says: async (words: string) => String(await run("document.body?.innerText ?? ''").catch(() => "")).includes(words), go: (to: string) => ask("Page.navigate", { url: to }, sessionId), close: () => ask("Target.closeTarget", { targetId }) };
  };
}

test("seven tabs are all shown, and go on hearing when the one with the line closes", { skip: browser ? false : "there is no Chromium or Chrome here", timeout: 600_000 }, async () => {
  // No coding agent of this machine is asked for anything.
  process.env.PATH = "/usr/bin:/bin"; const file = "agents/late-invoices/agent.yaml", { root, shop } = await repo({ [file]: LATE }), page = join(root, "page");
  await build({ root: join(import.meta.dirname, ".."), configFile: join(import.meta.dirname, "../vite.config.ts"), logLevel: "error", build: { outDir: page, emptyOutDir: true } });
  const s = await serve(shop, { port: 0, page }), tab = await opened(), at = `${s.address}a/late-invoices`, tabs: Awaited<ReturnType<typeof tab>>[] = []; after(() => s.close());
  const all = (words: string) => Promise.all(tabs.map((t, i) => until(`tab ${i + 1} of ${tabs.length} says "${words}"`, () => t.says(words)))), title = (words: string) => writeFileSync(join(root, file), LATE.replace("title: Late invoices", `title: ${words}`));
  for (let i = 0; i < 7; i++) { const t = await tab(i ? at : `${at}?key=${s.key}`); tabs.push(t); await until(`tab ${i + 1} is shown`, () => t.says("Late invoices"), 30_000); }
  await until("one line for all", () => s.events.pages === 1); title("Invoices sent again"); await all("Invoices sent again");

  // The first one holds it, having been there first.
  await tabs.shift()!.close(); await until("the next has taken it", () => s.events.pages === 1); title("Bills sent twice"); await all("Bills sent twice");

  // What is said in the chat of one is in the chat of all.
  for (const t of tabs) await t.run("document.querySelector('button[aria-label=Chat][aria-expanded=false]')?.click()");
  assert.equal(await tabs[4]!.run(`fetch("/api/talk/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: "m_0123456789abcdef", text: "What does Zebedee owe us?", about: [] }) }).then((r) => r.status)`), 200); await all("What does Zebedee owe us?");

  // One goes elsewhere and is brought back by the browser's own button.
  const [first] = tabs; await first!.go("about:blank"); await until("it is away", () => first!.run("location.href === 'about:blank'")); title("Bills sent thrice"); await until("another tab has heard", () => tabs[1]!.says("Bills sent thrice"));
  await first!.run("history.back()"); await all("Bills sent thrice"); title("Bills sent at last"); await all("Bills sent at last"); assert.equal(s.events.pages, 1);
});
