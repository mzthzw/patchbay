// Who stands next to whom, and where, so a company's cables cross as little as they can.

export interface Wire { agent: string; /** A platform's id, or "front:slack". */ end: string }
export interface Stood { left: string[]; agents: string[]; right: string[] }

/** How many pairs of cables cross between two rows. */
export function crossings(pairs: [number, number][]): number {
  const all = pairs.toSorted((a, b) => a[0] - b[0] || a[1] - b[1]); let n = 0; const tree = new Uint32Array(Math.max(1, ...all.map((p) => p[1] + 2)) + 1); let put = 0;
  for (const [, b] of all) { let upTo = 0; for (let i = b + 1; i > 0; i -= i & -i) upTo += tree[i]!; n += put - upTo; put++; for (let i = b + 1; i < tree.length; i += i & -i) tree[i]!++; } return n;
}
const middle = (all: number[]) => { if (!all.length) return -1; const s = all.toSorted((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };

/** Each row is put in the order of what it is joined to, over and over, and the best of it is kept. `was` is how they stood before: it is only given up for something clearly better, so nobody's place changes for nothing. */
export function order(left: string[], agents: string[], right: string[], wires: Wire[], was?: Stood): Stood {
  const has = { left: new Set(left), right: new Set(right), agents: new Set(agents) }, own = wires.filter((w) => has.agents.has(w.agent) && (has.left.has(w.end) || has.right.has(w.end)));
  const after = (now: string[], before: string[] | undefined) => { if (!before) return now; const at = new Map(before.map((x, i) => [x, i])); return now.toSorted((a, b) => (at.get(a) ?? 1e6) - (at.get(b) ?? 1e6)); };
  const cost = (s: Stood) => { const at = (l: string[]) => new Map(l.map((x, i) => [x, i])), L = at(s.left), A = at(s.agents), R = at(s.right); const a: [number, number][] = [], b: [number, number][] = []; for (const w of own) { const l = L.get(w.end); if (l !== undefined) a.push([l, A.get(w.agent)!]); else b.push([A.get(w.agent)!, R.get(w.end)!]); } return crossings(a) + crossings(b); };
  const ends = new Map<string, string[]>(), of = new Map<string, string[]>(); for (const w of own) { (ends.get(w.agent) ?? ends.set(w.agent, []).get(w.agent)!).push(w.end); (of.get(w.end) ?? of.set(w.end, []).get(w.end)!).push(w.agent); }
  const start: Stood = { left: after(left, was?.left), agents: after(agents, was?.agents), right: after(right, was?.right) }; let now = start, best = start, least = cost(start);
  // Places are counted from 0 to 1, since the rows differ in length.
  const share = (l: string[]) => new Map(l.map((x, i) => [x, l.length < 2 ? .5 : i / (l.length - 1)]));
  const sort = (row: string[], near: Map<string, string[]>, at: Map<string, number>) => { const own = share(row), key = new Map(row.map((x) => { const m = middle((near.get(x) ?? []).flatMap((y) => at.get(y) ?? [])); return [x, m < 0 ? own.get(x)! : m]; })); return row.toSorted((a, b) => key.get(a)! - key.get(b)! || own.get(a)! - own.get(b)!); };
  for (let i = 0; i < 14 && least > 0; i++) {
    const at = new Map([...share(now.left), ...share(now.right)]), agents = sort(now.agents, ends, at), A = share(agents); now = { agents, left: sort(now.left, of, A), right: sort(now.right, of, A) };
    const c = cost(now); if (c < least) { least = c; best = now; }
  }
  return was && best !== start && least > cost(start) * .8 - 1 ? start : best;
}

export interface Row { x: number; w: number; h: number; ys: number[] }
export interface Plan { w: number; h: number; left: Row; agents: Row; right: Row; /** Too narrow for names beside the logos. */ small: boolean; logo: number; cable: number }
/** Even rows, each filling the height as far as it goes without coming apart. */
export function plan(w: number, room: number, n: { left: number; agents: number; right: number }, names: { left: number; right: number; agent: number }, least = 20): Plan {
  const small = w < 620, h = Math.max(room, n.left * least, n.agents * Math.max(27, least), n.right * least), row = (count: number, most: number) => { const pitch = Math.min(most, h / Math.max(1, count)), top = (h - pitch * count) / 2; return { pitch, ys: Array.from({ length: count }, (_, i) => Math.round(top + pitch * i)) }; };
  const l = row(n.left, 50), a = row(n.agents, 104), r = row(n.right, 60), gap = a.pitch > 60 ? 16 : a.pitch > 40 ? 9 : 5, logo = Math.round(Math.max(15, Math.min(28, Math.min(l.pitch, n.right ? r.pitch : l.pitch) * .62)));
  const side = (text: number, note: number) => small ? logo + 20 : Math.round(logo + 12 + text + note + 26), lw = side(names.left, 0), rw = n.right ? side(names.right, 0) : 0, free = w - lw - rw, aw = Math.round(Math.max(small ? 120 : 170, Math.min(280, Math.max(names.agent + 44, free * .3), free - (small ? 70 : 180))));
  // The agents stand a little nearer to where people are: the other side has the more cables.
  const ax = Math.round(lw + (free - aw) * (n.right ? .56 : .82));
  return { w, h, small, logo, cable: Math.max(1.6, Math.min(4.4, Math.min(l.pitch, a.pitch * .6) / 9)), left: { x: 0, w: lw, h: l.pitch, ys: l.ys }, agents: { x: ax, w: aw, h: Math.round(a.pitch - gap), ys: a.ys.map((y) => Math.round(y + gap / 2)) }, right: { x: w - rw, w: rw, h: r.pitch, ys: r.ys } };
}
/** Where the cables of one agent enter its side: evenly about the middle, in the order of what they come from. */
export const slots = (n: number, h: number): number[] => { const gap = Math.min(13, Math.max(0, h - 12) / Math.max(1, n - 1)); return Array.from({ length: n }, (_, i) => h / 2 + (i - (n - 1) / 2) * gap); };
