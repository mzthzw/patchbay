// The stand-in for the path's three addresses, with the real code of src/path. Two agents of its own are added: one of 200
// steps and one that does several things in a fixed order. Tries are made up from the path, always the same.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Operation } from "../../../src/catalogue/types.ts";
import { path, type Known, type Path, type Taken } from "../../../src/path/index.ts";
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
  return (a: Ask): boolean => {
    const m = a.path.match(/^\/api\/agents\/([^/]+)\/path$/); if (!m || a.method !== "GET") return false; const h = w.agents.get(decodeURIComponent(m[1]!)); if (!h) { a.send({ error: "No such agent" }, 404); return true; }
    const k = known(h.blueprint), p = path(h.blueprint, k); a.send({ path: p, known: k, taken: made(p, h.blueprint.tests.length) }); return true;
  };
}
/** Times and counts that could be real: the same every time for the same agent. */
function made(p: Path, tests: number): Taken {
  const hash = (s: string) => { let h = 7; for (const c of s) h = Math.imul(h, 31) + c.charCodeAt(0) | 0; return (h >>> 0) / 4294967296; }, n = tests * 6, usual = new Set(p.usual.flatMap((u) => u.stations)), out: Taken = { tries: n, since: new Date(Date.now() - 9 * 86400e3).toISOString(), stations: {}, lines: {}, never: [] }; if (!n) return { ...out, never: p.lines.map((l) => l.id) };
  for (const s of p.stations) { const q = hash(s.id); out.stations[s.id] = { tries: usual.has(s.id) ? n : Math.round(n * q * .7), ms: { middle: s.kind === "think" ? 1800 + q * 2600 : s.platform ? 140 + q * 900 : 4, slow: s.kind === "think" ? 6200 : s.platform ? 700 + q * 5200 : 9 }, failed: s.platform && q > .72 ? Math.ceil(n * .06) : 0, ...(s.kind === "think" ? { tokens: 2100 + Math.round(q * 3000) } : {}) }; }
  for (const l of p.lines) { const q = hash(l.id), on = usual.has(l.from) && usual.has(l.to) && l.kind === "usual"; if (!on && q < .45) out.never.push(l.id); else out.lines[l.id] = on ? n : Math.max(1, Math.round(n * q * .6)); } return out;
}
