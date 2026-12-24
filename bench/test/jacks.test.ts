import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { Engine, type Piece } from "../src/board/engine.ts";
import { plan } from "../src/board/plan.ts";
import { breaks } from "../src/lib/measure.ts";

// The board's column at each window, in the numbers of base.css and shell.css, with the chat shut and open.
const between = (a: number, v: number, b: number) => Math.min(b, Math.max(a, v));
const guide = (w: number) => between(480, w * .42, 780), chat = (w: number) => w >= 1180 ? between(330, w * .27, 460) : 0;
const rooms = [[1440, 900, false], [1440, 900, true], [1200, 800, false], [1200, 800, true], [1920, 1080, false]] as const;
const css = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
/** One declaration of one rule in board.css. */
const said = (rule: string, what: string) => { const body = [...css("css/board.css").matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.trim() === rule).map((m) => m[2]).join(";"); return body.match(new RegExp(`(?:^|;)\\s*${what}: ([^;]+)`))?.[1]?.trim(); };

function engine() {
  const pen = new Proxy({}, { get: (_, k) => k === "canvas" ? {} : () => {}, set: () => true }); let next: ((t: number) => void) | null = null, t = 0;
  Object.assign(globalThis, { devicePixelRatio: 2, innerWidth: 1440, innerHeight: 900, Path2D: class { moveTo() {} lineTo() {} quadraticCurveTo() {} }, requestAnimationFrame: (f: (t: number) => void) => { next = f; return 1; }, cancelAnimationFrame: () => { next = null; } });
  const e = new Engine(); e.attach({ getContext: () => pen, width: 0, height: 0 } as unknown as HTMLCanvasElement); return { e, rest: () => { for (let n = 0; next && n < 900; n++) { const f = next; next = null; f(t += 1000 / 60); } } };
}

test("the middle of each jack on the page is the middle of its plug, at both ends", () => {
  // Where the page puts a jack: 18 across at full size, against the edge of its piece, half way down.
  assert.equal(said(".board-layer", "--j"), "calc(18px * var(--k))"); assert.equal(said(".piece .jack", "position"), "absolute"); assert.equal(said(".piece .jack", "top"), "calc(50% - var(--j) / 2)"); assert.equal(said(".piece-left .jack", "right"), "0"); assert.equal(said(".piece-right .jack", "left"), "0");
  for (const [w, h, open] of rooms) {
    const p = plan(w - guide(w) - (open ? chat(w) : 0), h - 144, 4, 2), { e, rest } = engine(), j = 18 * p.k;
    const page = { left: (i: number) => [p.left[i]!.x + p.strip.w - j / 2, p.left[i]!.y + p.strip.h / 2] as const, right: (i: number) => [p.right[i]!.x + j / 2, p.right[i]!.y + p.strip.h / 2] as const };
    const make = (side: "left" | "right", i: number): Piece => { const at = p[side][i]!, x = page[side](i); return { id: side + i, ...at, side, colour: "#13b5ea", seat: i, jack: { x: side === "left" ? p.strip.w - 9 * p.k : 9 * p.k, y: p.strip.h / 2 }, pivot: { x: x[0] - at.x, y: p.strip.h / 2 }, slot: { x: side === "left" ? 16 * p.k : p.agent.w - 16 * p.k, y: 28 * p.k + i * p.pitch } }; };
    const all = [...p.left.map((_, i) => make("left", i)), ...p.right.map((_, i) => make("right", i))]; e.sync(p.agent, all); rest();
    for (const c of all) { const got = e.ends(c.id)!, want = page[c.side as "left" | "right"](c.seat!), mine = [p.agent.x + c.slot.x, p.agent.y + c.slot.y]; for (const i of [0, 1] as const) { assert.ok(Math.abs(got.a[i]! - want[i]) < .1, `${w}${open ? ", chat open" : ""}: ${c.id} at its own end ${got.a} for ${want}`); assert.ok(Math.abs(got.b[i]! - mine[i]!) < .1, `${w}${open ? ", chat open" : ""}: ${c.id} at the panel ${got.b} for ${mine}`); } }
  }
});
test("only the board's own sheet styles the board's parts by their bare names", () => {
  const src = new URL("../src/", import.meta.url), own = new Set(["jack", "socket", "piece", "plate", "add", "board", "board-layer"]), found: string[] = [];
  for (const f of readdirSync(src, { recursive: true }) as string[]) { if (!f.endsWith(".css") || f.endsWith("board.css")) continue; for (const m of css(f).matchAll(/(?:^|[{};])\s*([^{};@]+)\{/g)) for (const one of m[1]!.split(",")) { const bare = /^\s*\.([\w-]+)(?:::?[\w-]+)?\s*$/.exec(one)?.[1]; if (bare && own.has(bare)) found.push(`${f}: ${one.trim()}`); } }
  assert.deepEqual(found, []);
});
test("a name is broken between words only", () => {
  for (const name of ["24SevenOffice", "FreshBooks", "Microsoft Dynamics 365 Sales and Dataverse", "Google Calendar", "SAP S/4HANA Cloud", "Salesforce Commerce Cloud (B2C)"]) { const got = breaks(name, 72, 11.5); assert.ok(got.length <= 2); assert.equal(got.join(" ").replace(/\s+/g, ""), name.replace(/\s+/g, "")); if (!/[\s/-]/.test(name)) assert.deepEqual(got, [name]); }
});
