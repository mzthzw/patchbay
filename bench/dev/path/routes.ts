// The stand-in for the path's addresses, with the real code of src/path. Two agents of its own are added: one of 200
// steps and one that does several things in a fixed order. Tries are made up from the path, always the same.
import type { Blueprint, Test } from "../../../src/blueprint/types.ts";
import type { Operation } from "../../../src/catalogue/types.ts";
import { path, planned, type Known, type Path, type Play, type Taken, type WhatIf } from "../../../src/path/index.ts";
import { CASES, large } from "../../../test/path/agents.ts";

const SHOWN = ["harbour-berths", "rental-returns", "nurses"], cases = CASES.filter((c) => SHOWN.includes(c.b.name)), SAMPLES: Blueprint[] = [...cases.map((c) => c.b), { ...large(200), name: "two-hundred-steps", title: "Two hundred steps" }];

interface Held { blueprint: Blueprint; revision: number; changed: number }
interface World { agents: Map<string, Held>; call: (id: string) => Operation | undefined; name: (platform: string) => string }
interface Ask { path: string; q: URLSearchParams; method: string; body: any; send: (body: unknown, status?: number) => void }

const named = (v: unknown, out = new Set<string>()): Set<string> => { if (Array.isArray(v)) for (const x of v) named(x, out); else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) if (k === "call" && typeof x === "string") out.add(x); else named(x, out); return out; };
const books = (name: string): Known => { const c = cases.find((x) => x.b.name === name); return { ...(c?.books ? { books: c.books } : {}), ...(c?.agents ? { agents: c.agents } : {}) }; };
export function paths(w: World) {
  SAMPLES.forEach((b, i) => { if (!w.agents.has(b.name)) w.agents.set(b.name, { blueprint: b, revision: 1, changed: Date.now() - (i + 5) * 86400e3 }); });
  const known = (b: Blueprint): Known => ({ calls: Object.fromEntries([...named(b)].flatMap((id) => { const op = w.call(id); return op ? [[id, { title: op.title, effect: op.effect, record: op.record }]] : []; })), platforms: Object.fromEntries(b.platforms.map((p) => [p.alias ?? p.id, w.name(p.id)])), ...books(b.name) });
  const tries = new Map<string, Play>(); let n = 0;
  return (a: Ask): boolean => {
    const m = a.path.match(/^\/api\/agents\/([^/]+)\/path(\/play|\/try)?$/), what = m?.[2]; if (!m || a.method !== (what === "/try" ? "POST" : "GET")) return false; const h = w.agents.get(decodeURIComponent(m[1]!)); if (!h) { a.send({ error: "No such agent" }, 404); return true; }
    const b = h.blueprint, k = known(b), p = path(b, k), test = (name: unknown) => b.tests.find((t) => t.name === name);
    if (!what) a.send({ path: p, known: k, taken: made(p, b.tests.length) });
    else if (what === "/play") { const id = a.q.get("try"), t = test(a.q.get("test")), got = id ? tries.get(id) : t && planned(p, t); if (got) a.send(got); else a.send({ error: id ? "There is no such try" : "There is no such test" }, 404); }
    else {
      const x = (a.body ?? {}) as { test?: string; say?: string; event?: unknown; whatIf?: WhatIf }, own = x.say !== undefined || x.event !== undefined, like = own ? b.tests[0] : test(x.test);
      if (own && !like) a.send({ says: "It has no records to try this on yet. Make a test first." }); else if (!like) a.send({ error: "There is no such test" }, 404);
      else { const t: Test = own ? { ...like, ...(x.event !== undefined ? { event: x.event } : {}) } as Test : like, id = `try-${++n}`; tries.set(id, ran(planned(p, t, x.whatIf), id, own ? x.say ?? "What came in" : t.name)); setTimeout(() => a.send({ run: id }), 500); }
    }
    return true;
  };
}
/** As if it had been run: with times, and no longer only planned. */
export function ran(q: Play, run: string, says: string): Play { const { planned: _, test: __, ...rest } = q; let at = 0; return { ...rest, run, says, beats: q.beats.map((b, i) => { const ms = b.takes !== undefined || b.gives !== undefined ? 180 + i * 97 % 700 : 6, x = { ...b, at, ms }; at += ms; return x; }) }; }
/** Times and counts that could be real: the same every time for the same agent. */
function made(p: Path, tests: number): Taken {
  const hash = (s: string) => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h >>> 0) / 4294967296; }, n = tests * 6, usual = new Set(p.usual.flatMap((u) => u.stations)), out: Taken = { tries: n, since: new Date(Date.now() - 9 * 86400e3).toISOString(), stations: {}, lines: {}, never: [] }; if (!n) return { ...out, never: p.lines.map((l) => l.id) };
  for (const s of p.stations) { const q = hash(s.id); out.stations[s.id] = { tries: usual.has(s.id) ? n : Math.round(n * q * .7), ms: { middle: s.kind === "think" ? 1800 + q * 2600 : s.platform ? 140 + q * 900 : 4, slow: s.kind === "think" ? 6200 : s.platform ? 700 + q * 5200 : 9 }, failed: s.platform && q > .72 ? Math.ceil(n * .06) : 0, ...(s.kind === "think" ? { tokens: 2100 + Math.round(q * 3000) } : {}) }; }
  for (const l of p.lines) { const q = hash(l.id), on = usual.has(l.from) && usual.has(l.to) && l.kind === "usual"; if (!on && q < .45) out.never.push(l.id); else out.lines[l.id] = on ? n : Math.max(1, Math.round(n * q * .6)); } return out;
}
