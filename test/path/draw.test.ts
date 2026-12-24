import assert from "node:assert/strict";
import { test } from "node:test";
import { layout, path, picture } from "../../src/path/index.ts";
import { CASES, large } from "./agents.ts";

const known = (c?: (typeof CASES)[number]) => ({ ...(c?.books ? { books: c.books } : {}), ...(c?.agents ? { agents: c.agents } : {}) });

/** Every element that is opened is closed, in order. */
function whole(svg: string) { const open: string[] = []; for (const [, end, name, own] of svg.matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>/g)) { if (end) assert.equal(open.pop(), name); else if (!own) open.push(name!); } assert.deepEqual(open, []); }

test("every agent as a picture: whole, nothing fetched, every station's name in it", () => {
  for (const c of CASES) for (const ground of ["light", "dark"] as const) {
    const p = path(c.b, known(c)), svg = picture(p, { ground }); whole(svg); assert.doesNotMatch(svg, /NaN|undefined|Infinity/, c.b.name); assert.doesNotMatch(svg.replace("http://www.w3.org/2000/svg", "").replace(/>[^<]*</g, "><"), /https?:|<script|<style|url\(/, c.b.name);
    const words = [...svg.matchAll(/<text[^>]*>([^<]*)</g)].map((m) => m[1]!); for (const x of layout(p).placed) assert.ok(words.includes(x.title.lines[0]!.replace(/[&<>"]/g, (s) => `&#${s.charCodeAt(0)};`)), `${c.b.name}: ${x.title.lines[0]}`);
  }
});
test("what a person wrote cannot get out of the words it is in", () => { const b = structuredClone(CASES[0]!.b); b.title = `</text><script>x</script>"&`; const svg = picture(path(b, known(CASES[0]))); assert.doesNotMatch(svg, /<script/); whole(svg); });
test("the same path is the same picture, and a large one is drawn at once", () => { const p = path(CASES[1]!.b, known(CASES[1])); assert.equal(picture(p), picture(p)); const q = path(large(200), {}), t = performance.now(); picture(q); assert.ok(performance.now() - t < 400); });
test("a logo handed in stands at the calls of its platform", () => {
  let seen = 0; for (const c of CASES) { const p = path(c.b, known(c)), at = layout(p).placed.filter((x) => x.station.platform); if (!at.length) continue; seen++; const id = at[0]!.station.platform!, svg = picture(p, { logos: { [id]: "data:image/svg+xml;base64,AA==" } }); assert.equal(svg.match(/<image href="data:/g)?.length, at.filter((x) => x.station.platform === id).length, c.b.name); }
  assert.ok(seen > 5);
});
