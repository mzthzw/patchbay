import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { follow, type Around, type Line } from "../src/lib/stream.ts";

/** One browser with a server behind it: a list of numbered events, the lines open to it, one lock, and what tabs say to each other. */
function browser(o: { locks?: false } = {}) {
  const list: { n: number; text: string }[] = [], lines = new Set<Fake>(), wires = new Set<any>(), asked: string[] = []; let down = false, key = true, state = "idle";
  type Fake = Line & { url: string; kinds: Map<string, (m: { data: string; lastEventId: string }) => void>; tab: string };
  const soon = (fn: () => void) => void setTimeout(fn, 1);
  // One lock, given in turn. Taken from whoever has it, that one's promise fails.
  let has: { give(e?: unknown): void } | null = null; const queue: { run(): void }[] = [], next = () => { if (!has) queue.shift()?.run(); };
  const request = (_: string, how: { steal?: boolean; signal?: AbortSignal }, fn: () => unknown) => new Promise((yes, no) => {
    const it = { run() { const mine = has = { give(e?: unknown) { if (has === mine) has = null; if (e) no(e); else yes(undefined); soon(next); } }; void Promise.resolve(fn()).then(() => { if (has === mine) mine.give(); }); } };
    if (how.steal) { const was = has; has = null; was?.give(new Error("taken")); it.run(); return; }
    how.signal?.addEventListener("abort", () => { const i = queue.indexOf(it); if (i >= 0) { queue.splice(i, 1); no(new Error("left")); } }); queue.push(it); soon(next);
  });
  const passes = (l: Fake, kind: string, n: number, data: string) => soon(() => { if (lines.has(l)) l.kinds.get(kind)?.({ data, lastEventId: n ? String(n) : "" }); });
  function tab(name: string, last = 0) {
    const got: number[] = [], loose: string[] = [], links: boolean[] = [], why: boolean[] = [], ears = new Map<string, ((back: boolean) => void)[]>(), own = new Set<any>(); let seen = true, asleep = false, live = "";
    const around: Around = {
      locks: o.locks === false ? undefined : { request } as never, seen: () => seen, on: (what, fn) => { ears.set(what, [...(ears.get(what) ?? []), fn]); },
      wire: () => { const w = { onmessage: null as any, postMessage(data: unknown) { const text = JSON.stringify(data); if (!asleep) for (const x of wires) if (x !== w) soon(() => { if (wires.has(x)) x.hear(JSON.parse(text)); }); }, hear(data: unknown) { if (!asleep) w.onmessage?.({ data }); }, close() { wires.delete(w); } }; wires.add(w); own.add(w); return w; },
      line: (url) => { const l: Fake = { url, tab: name, kinds: new Map(), onopen: null, onerror: null, close: () => void lines.delete(l), addEventListener: (k, fn) => void l.kinds.set(k, fn) }; asked.push(`${name} ${url}`); lines.add(l); own.add(l);
        if (down || !key) soon(() => l.onerror?.()); else soon(() => { if (!lines.has(l)) return; l.onopen?.(); for (const e of list) if (e.n > Number(url)) passes(l, "told", e.n, e.text); passes(l, "state", 0, state); }); return l; },
      refused: async () => !down && !key,
    };
    follow({ name: "x", url: String, numbered: ["told"], loose: ["state"], after: () => last, hear: (kind, text) => { if (kind === "state") { live = text; loose.push(text); return; } const n = Number(text); if (n <= last) return; last = n; got.push(n); }, link: (up, refused) => { links.push(up); why.push(!!refused); }, now: () => live, be: (x) => { live = x as string; } }, around);
    const fire = (what: string, back = false) => ears.get(what)?.forEach((fn) => fn(back));
    return { got, links, why, get live() { return live; }, show(is: boolean) { seen = is; fire("seen"); }, hide: () => fire("hide"), back: () => fire("show", true), sleep() { asleep = true; } };
  }
  return { tab, asked, set key(is: boolean) { key = is; }, holder: () => [...lines].map((l) => l.tab), set down(is: boolean) { down = is; if (is) for (const l of [...lines]) soon(() => l.onerror?.()); },
    tell(...ns: number[]) { for (const n of ns) { list.push({ n, text: String(n) }); for (const l of lines) passes(l, "told", n, String(n)); } }, state(s: string) { state = s; for (const l of lines) passes(l, "state", 0, s); } };
}
/** Time goes on by itself, a little at a time, so that what waits for a promise goes on too. */
async function pass(ms = 40) { for (let i = 0; i < ms; i++) { mock.timers.tick(1); await Promise.resolve(); await new Promise<void>((r) => setImmediate(r)); } }
const it = (name: string, fn: () => Promise<void>) => test(name, async () => { mock.timers.enable({ apis: ["setTimeout"] }); try { await fn(); } finally { mock.timers.reset(); } });

it("seven tabs have one line between them, and all hear the same once", async () => {
  const b = browser(); b.tell(1, 2, 3); const tabs = []; for (let i = 0; i < 7; i++) { tabs.push(b.tab(`t${i}`)); await pass(); }
  assert.deepEqual(b.holder(), ["t0"]); assert.equal(b.asked.length, 1); b.tell(4); b.state("working"); await pass();
  for (const t of tabs) { assert.deepEqual(t.got, [1, 2, 3, 4]); assert.equal(t.live, "working"); assert.deepEqual(new Set(t.links), new Set([true])); }
});
it("a tab that comes late is given what it missed and what still stands, though it hears something new before the answer", async () => {
  const b = browser(); b.tab("a"); await pass(); b.tell(1, 2); b.state("working"); await pass();
  const late = b.tab("late", 1); b.tell(3); await pass(); assert.deepEqual(late.got, [2, 3]); assert.equal(late.live, "working"); assert.deepEqual(late.links, [true]);
});
it("the tab that has the line closes: the next goes on from its own last number, and nothing is missed or told twice", async () => {
  const b = browser(), a = b.tab("a"); await pass(); const c = b.tab("c"), d = b.tab("d"); b.tell(1, 2); await pass();
  a.hide(); b.tell(3); await pass(); assert.deepEqual(b.holder(), ["c"]); assert.equal(b.asked.at(-1), "c 2"); b.tell(4); await pass();
  for (const t of [c, d]) { assert.deepEqual(t.got, [1, 2, 3, 4]); assert.ok(!t.links.includes(false), "nothing is said to have stopped"); }
  c.hide(); await pass(); b.tell(5); await pass(); assert.deepEqual(b.holder(), ["d"]); assert.deepEqual(d.got, [1, 2, 3, 4, 5]);
});
it("a page restored from the browser's back list takes part again, from where it was", async () => {
  const b = browser(), a = b.tab("a"); await pass(); b.tell(1); await pass(); a.hide(); await pass(); assert.deepEqual(b.holder(), []);
  // The tab that has the line now was opened after 4, and never heard 2 to 4.
  b.tell(2, 3, 4); const c = b.tab("c", 4); await pass(); b.tell(5); await pass(); a.back(); await pass(); b.tell(6); await pass();
  assert.deepEqual(a.got, [1, 2, 3, 4, 5, 6]); assert.deepEqual(c.got, [5, 6]); assert.deepEqual(b.holder(), ["c"]);
});
it("the server stops and comes back: every tab is told both, and a tab on show does not wait for one out of sight", async () => {
  const b = browser(), a = b.tab("a"), c = b.tab("c"); await pass(); b.down = true; await pass(); for (const t of [a, c]) assert.equal(t.links.at(-1), false);
  await pass(3000); const tries = b.asked.length; assert.ok(tries > 3 && tries < 25, `${tries} tries`); b.down = false; b.tell(1); await pass(4100); for (const t of [a, c]) { assert.equal(t.links.at(-1), true); assert.deepEqual(t.got, [1]); } assert.equal(b.holder().length, 1);
});
it("a tab that has the line and was put to sleep loses it to the one that is looked at", async () => {
  const b = browser(), a = b.tab("a"); await pass(); const c = b.tab("c"); await pass(); a.sleep(); b.tell(1); await pass(); assert.deepEqual(c.got, []);
  c.show(false); await pass(3100); assert.deepEqual(b.holder(), ["a"], "nobody looks"); c.show(true); await pass(3100); assert.deepEqual(b.holder(), ["c"]); assert.deepEqual(c.got, [1]);
});
it("without locks a tab has a line only while it is on show, and hears what it missed when it is shown", async () => {
  const b = browser({ locks: false }), a = b.tab("a"); await pass(); a.show(false); const c = b.tab("c"); await pass(); assert.deepEqual(b.holder(), ["c"]); b.tell(1, 2); await pass(); assert.deepEqual(a.got, []);
  c.show(false); a.show(true); await pass(); assert.deepEqual(b.holder(), ["a"]); assert.deepEqual([a.got, c.got], [[1, 2], [1, 2]]); assert.ok(!a.links.includes(false)); a.hide(); await pass(); assert.deepEqual(b.holder(), []); a.back(); await pass(); assert.deepEqual(b.holder(), ["a"]); assert.equal(b.asked.at(-1), "a 2");
});
it("refused for want of the key: that is told, not that the server stopped, and it is not asked again until somebody looks or a tab brings the key", async () => {
  const b = browser(); b.tell(1); b.key = false; const a = b.tab("a"), c = b.tab("c"); await pass();
  for (const t of [a, c]) { assert.equal(t.links.at(-1), false); assert.ok(t.why.every(Boolean), "never said to have stopped"); }
  const tries = b.asked.length; await pass(9000); assert.equal(b.asked.length, tries); a.show(false); a.show(true); await pass(); assert.equal(b.asked.length, tries + 1); assert.deepEqual(b.holder(), []);
  b.key = true; const d = b.tab("d"); await pass(); for (const t of [a, c, d]) { assert.equal(t.links.at(-1), true); assert.deepEqual(t.got, [1]); } assert.equal(b.holder().length, 1);
  b.down = true; await pass(); for (const t of [a, c, d]) { assert.equal(t.links.at(-1), false); assert.equal(t.why.at(-1), false, "one that has stopped is not said to want a key"); }
});
it("without locks, a tab refused for want of the key asks once each time it is looked at", async () => {
  const b = browser({ locks: false }); b.key = false; const a = b.tab("a"); await pass(5000); assert.equal(b.asked.length, 1); assert.deepEqual(a.why, [true]); b.key = true; a.show(false); a.show(true); await pass(); assert.equal(a.links.at(-1), true);
});
