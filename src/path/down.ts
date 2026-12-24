// The same way from top to bottom, for where there is little width: a phone, a narrow column. The usual way runs straight down
// one line with the words beside it. Every other way is folded at the step it leaves from, with its reason, and unfolds there.
// What is inside a thing stands in a frame around the same line, and what a model may choose from hangs from it on contacts.
import type { Graph } from "./graph.ts";
import { WRONG } from "./graph.ts";
import type { Layout, Out, Point, Words } from "./layout.ts";
import type { Line, Path, Station } from "./types.ts";

/** What stands on the line: how far it reaches from the middle of its mark, and where lines leave it and come in. */
interface Cell { left: number; up: number; down: number; out: number; in: number; emit(x: number, y: number): void }
interface Edge { line: Line; from: string; to: string }
interface Piece { points: Point[]; label?: Words; contact?: Point; lead?: Point[] }
/** What the layout hands over: the same rules for what is drawn, and the same way of standing a step with its words. */
export interface Kit {
  p: Path; g: Graph; out: Layout; open: ReadonlySet<string>; drawn: Line[]; usual: ReadonlySet<string>; word: Record<Line["kind"], string>; line: number; mark: number;
  isOpen(id: string): boolean; isEnd(id: string): boolean; last(id: string): boolean; shown(id: string): string; /** Told where it leaves and not drawn: what to. */ stub(l: Line): Out["ends"] | undefined; around(id: string): string[]; wrapped(s: string, wide: number, most: number): string[]; piece(id: string, x: Piece): void;
  place(s: Station, wide: number, tells: boolean, more: Omit<Out, "x" | "y" | "words">[]): Cell;
}
/** Another way: from which step, by which line, and what stands on it. */
interface Way { id: string; edge: Edge; seq: string[]; /** Done as well and not instead: always there to see. */ too: boolean }
interface Level { box: string; keys: string[]; edges: Edge[]; seqs: string[][]; ways: Map<string, Way[]>; of: Map<string, Way> }

const HEAD = "<", EXIT = ">", BESIDE = 23, RAIL = 44, STEP = 30, LANE = 10, PAD = 10, M = 14, GAP = 6;

export function downwards(k: Kit, width: number): void {
  const { p, g, out, drawn, line: LH, mark: R } = k, says = new Map<string, Omit<Out, "x" | "y" | "words">[]>(), dead = new Set<string>(), levels = new Map<string, Level>();
  // What undoes a step of several done at once is done after them, and often for what goes wrong much later: it stands outside their frame.
  const home = new Map<string, string>(); for (const s of p.stations) if (s.id.includes(".undo.")) { let b = s.in; while (b && g.by.get(b)?.kind === "together") b = g.by.get(b)!.in; if (b !== s.in) home.set(s.id, b ?? ""); }
  const around = (id: string): string[] => { const at = home.get(id); return at === undefined ? k.around(id) : at ? [at, ...k.around(at)] : []; }, shown = (id: string): string => around(id).findLast((x) => !k.isOpen(x)) ?? id;
  const kids = (box: string) => [...(box ? g.kids.get(box) ?? [] : p.stations.filter((s) => (!s.in || !g.by.has(s.in)) && !k.isEnd(s.id))).filter((s) => !home.has(s.id)), ...p.stations.filter((s) => home.get(s.id) === box)], chooses = (s: Station) => s.kind !== "flow" && kids(s.id).some((x) => x.by === "free"), titleOf = (box: string, key: string) => g.by.get(key === HEAD ? box : key)?.title ?? "";
  const reason = (l: Line) => l.when ?? k.word[l.kind], seen = (w: Way) => w.too || k.open.has(w.id);

  /** Which way each step of one frame is on: the usual one, one of its own from another start, or one that leaves from a step. */
  function level(box: string): Level {
    const had = levels.get(box); if (had) return had; const all = kids(box), own = new Set(all.map((s) => s.id)), rep = (id: string): string => box && id === box ? HEAD : own.has(id) ? id : around(id).find((x) => own.has(x)) ?? EXIT, edges: Edge[] = [];
    for (const l of drawn) { const a = rep(l.from), b = rep(l.to); if (!box ? a === EXIT || b === EXIT || a === b : a === EXIT && b === EXIT) continue; const from = a === EXIT ? HEAD : a; if (from === b || a === EXIT && b === HEAD || from === HEAD && b === EXIT) continue; edges.push({ line: l, from, to: b }); }
    const keys = [...(box ? [HEAD] : []), ...all.map((s) => s.id)], at = new Map(keys.map((x, i) => [x, i])), given = new Set<string>(), ways = new Map<string, Way[]>(), of = new Map<string, Way>(), leaves = new Map<string, Edge[]>(); for (const e of edges) { const l = leaves.get(e.from); if (l) l.push(e); else leaves.set(e.from, [e]); }
    const like = new Set(p.usual[0]?.stations), worth = (e: Edge) => (like.has(e.to) ? 4 : 0) + (k.usual.has(e.to) ? 2 : 0) + (WRONG.has(e.line.kind) ? -4 : 0) + (e.line.kind === "usual" ? .5 : 0) - at.get(e.to)! / 1e4;
    /** On from a step as far as nobody else has it. A usual way that skips to what is further on comes after all that lies between. */
    const walk = (first: string): string[] => { const seq: string[] = []; for (let now: string | undefined = first; now !== undefined;) { given.add(now); seq.push(now); const here: string = now, next: Edge[] = (leaves.get(here) ?? []).filter((e) => e.to !== EXIT && !given.has(e.to) && (k.last(here) || !k.last(e.to) && at.get(e.to)! > at.get(here)!)); now = next.sort((a, b) => worth(b) - worth(a))[0]?.to; } return seq; };
    const fork = (seq: string[]) => { for (const key of seq) for (const e of leaves.get(key) ?? []) if (e.to !== EXIT && !given.has(e.to)) branch(e); }, branch = (e: Edge) => { const w: Way = { id: `way:${e.line.id}`, edge: e, seq: walk(e.to), too: g.by.get(e.from === HEAD ? box : e.from)?.kind === "together" && !WRONG.has(e.line.kind) }; for (const x of w.seq) of.set(x, w); const l = ways.get(e.from); if (l) l.push(w); else ways.set(e.from, [w]); fork(w.seq); };
    const into = new Set(edges.filter((e) => at.get(e.from)! < (at.get(e.to) ?? 1e9)).map((e) => e.to)), begins = all.filter((s) => s.kind === "start").map((s) => s.id), first = box ? HEAD : begins.find((id) => like.has(id)) ?? begins[0] ?? all.find((s) => !into.has(s.id))?.id ?? all[0]?.id, seqs: string[][] = [];
    if (first !== undefined) { seqs.push(walk(first)); const other = begins.filter((id) => !given.has(id)); for (const id of other) seqs.push(walk(id)); for (const s of seqs) fork(s); 
      // What undoes things is reached only when something goes wrong: a way of its own at the first step that leads to it.
      const undo = p.lines.filter((x) => k.stub(x) === "undo" && own.has(x.to) && !given.has(x.to) && given.has(rep(x.from))), led = new Set(edges.filter((e) => k.last(e.from)).map((e) => e.to)); for (const x of [...undo.filter((q) => !led.has(q.to)), ...undo]) if (!given.has(x.to)) branch({ line: x, from: rep(x.from), to: x.to });
      for (const s of all) if (!given.has(s.id) && !into.has(s.id)) { const q = walk(s.id); seqs.push(q); fork(q); } for (const s of all) if (!given.has(s.id)) { const q = walk(s.id); seqs.push(q); fork(q); } }
    // Another way to begin that is nothing but that stands above, and joins the rest.
    seqs.sort((a, b) => Number(!(b.length === 1 && b !== seqs[0] && begins.includes(b[0]!))) - Number(!(a.length === 1 && a !== seqs[0] && begins.includes(a[0]!))) || 0); const alone = seqs.filter((s, i) => i > 0 && s.length === 1 && begins.includes(s[0]!) && !ways.has(s[0]!) && leaves.has(s[0]!)); const l: Level = { box, keys, edges, seqs: [...alone, ...seqs.filter((s) => !alone.includes(s))], ways, of }; levels.set(box, l); return l;
  }
  /** What is on show of it, in order, each with how many ways deep it stands. */
  function shownOf(l: Level): { key: string; deep: number; way?: Way; begins?: true }[] {
    const rows: { key: string; deep: number; way?: Way; begins?: true }[] = [], run = (seq: string[], deep: number, way?: Way) => { seq.forEach((key, i) => { rows.push({ key, deep, ...(way ? { way } : {}), ...(!i && !way && rows.length ? { begins: true as const } : {}) }); for (const w of l.ways.get(key) ?? []) if (seen(w)) run(w.seq, deep + 1, w); }); }; for (const s of l.seqs) run(s, 0); if (l.box) rows.push({ key: EXIT, deep: 0 }); return rows;
  }
  /** From the outside in: which lines are drawn, and what is said of a way at the step it leaves from. */
  function sort(box: string) {
    const l = level(box), rows = shownOf(l), at = new Map(rows.map((r, i) => [r.key, i])), next = new Map<string, string>(); for (const s of [...l.seqs, ...[...l.of.values()].map((w) => w.seq)]) s.forEach((x, i) => { if (i) next.set(s[i - 1]!, x); });
    const tail = l.seqs.find((s) => s[0] === HEAD)?.at(-1); if (box && tail) next.set(tail, EXIT);
    for (const w of new Set(l.of.values())) for (const x of w.seq) { const up: string[] = []; for (let v: Way | undefined = w; v; v = l.of.get(v.edge.from)) if (!v.too) up.unshift(v.id); out.ways.set(x, { ways: up, from: w.edge.from === HEAD ? box : w.edge.from }); }
    for (const e of l.edges) {
      if (dead.has(e.line.id)) continue; if (!at.has(e.from)) { dead.add(e.line.id); continue; } const w = l.of.get(e.to), folded = e.to !== EXIT && !at.has(e.to), first = w?.edge.from === e.from && w.seq[0] === e.to && !w.too, why = reason(e.line), mine = shown(e.line.from), inside = e.from === HEAD && e.line.from !== box; if (folded) dead.add(e.line.id);
      if (e.to === EXIT || inside || next.get(e.from) === e.to && !folded || !why && !folded && !first) continue; const to = titleOf(box, e.to), up = !folded && at.get(e.to)! < at.get(e.from)!, text = first ? `${why || "otherwise"}: ${to}` : `${why || "then"}, ${up ? "back" : "on"} to ${to}`;
      const x = { line: e.line, ends: first || folded ? "way" as const : up ? "up" as const : "on" as const, says: text, ...(w && !w.too && (first || folded) ? { way: w.id, ...(seen(w) ? { opened: true as const } : {}) } : {}) }, had = says.get(mine); if (had) had.push(x); else says.set(mine, [x]);
    }
    for (const x of p.lines) { if (k.stub(x) !== "undo") continue; const w = l.of.get(x.to), mine = shown(x.from); if (!w || w.edge.line !== x && l.of.get(mine) === w) continue; const lead = w.edge.line === x, y = { line: x, ends: lead ? "way" as const : "undo" as const, says: lead || !says.get(mine)?.some((o) => o.way === w.id) ? `${reason(x)}: ${titleOf(box, x.to)}` : reason(x), way: w.id, ...(seen(w) ? { opened: true as const } : {}) }, had = says.get(mine); if (had) had.push(y); else says.set(mine, [y]); if (lead && seen(w)) l.edges.push(w.edge); }
    for (const r of rows) if (r.key !== HEAD && r.key !== EXIT && k.isOpen(r.key) && !chooses(g.by.get(r.key)!)) sort(r.key);
    // Inside what a model chooses from there are no other ways, only what is unfolded in turn.
    for (const r of rows) if (r.key !== HEAD && r.key !== EXIT && k.isOpen(r.key) && chooses(g.by.get(r.key)!)) sortKids(r.key);
  }
  function sortKids(box: string) { for (const s of kids(box)) if (k.isOpen(s.id)) if (chooses(s)) sortKids(s.id); else sort(s.id); }

  /** An end is a bar across the line, which goes right up to it. */
  const put = (s: Station, room: number, tells = true): Cell => { const c = k.place(s, Math.max(96, Math.min(320, room - BESIDE - 4)), tells, says.get(s.id) ?? []); return s.kind === "end" ? { ...c, in: s.bad ? 7 : 0 } : c; };
  function cell(s: Station, room: number): Cell {
    if (!k.isOpen(s.id)) return put(s, room); const inner = chooses(s) ? choice(s, room - PAD) : flow(s.id, room - PAD);
    return { left: inner.left + PAD, up: inner.up + PAD, down: inner.down + PAD, in: R, out: inner.down + PAD, emit(x, y) { inner.emit(x, y); out.by.get(s.id)!.ground = { x: x - inner.left - PAD, y: y - inner.up - PAD, w: inner.left + PAD + room, h: inner.up + inner.down + 2 * PAD }; } };
  }
  /** Steps one under the other, the usual way on one line, each unfolded way a little to the right, and lines that skip or go back at the left. */
  function flow(box: string, room: number): Cell {
    const l = level(box), rows = shownOf(l), at = new Map(rows.map((r, i) => [r.key, i])), nil: Cell = { left: 0, up: 0, down: 0, in: 0, out: 0, emit: () => {} }, make = (key: string, w: number): Cell => key === EXIT ? nil : key === HEAD ? put(g.by.get(box)!, w) : cell(g.by.get(key)!, w);
    // An unfolded way stands so far in that whatever is framed on it is clear of the line it left.
    const dx: number[] = [], cells: Cell[] = [], inset = new Map<Way, number>(); rows.forEach((r, i) => { if (r.way && !inset.has(r.way)) { const from = dx[at.get(r.way.edge.from)!] ?? 0, reach = Math.max(R, ...rows.filter((x) => x.way === r.way).map((x) => make(x.key, 240).left)); inset.set(r.way, from + Math.max(STEP, reach + 9)); } dx[i] = r.way ? inset.get(r.way)! : 0; cells[i] = make(r.key, room - dx[i]!); });
    interface Run { e: Edge; a: number; b: number; lane: number }
    const free = (a: number, b: number) => { if (b <= a) return false; for (let i = a + 1; i < b; i++) if (dx[i]! - cells[i]!.left <= dx[a]!) return false; return true; }, lanes: { to: number; lo: number; hi: number }[][] = [], runs: Run[] = l.edges.flatMap((e) => { const a = at.get(e.from), b = at.get(e.to); return a === undefined || b === undefined || dead.has(e.line.id) ? [] : [{ e, a, b, lane: free(a, b) ? -1 : 0 }]; });
    for (const r of runs.filter((x) => x.lane >= 0).sort((x, y) => Math.abs(x.b - x.a) - Math.abs(y.b - y.a))) { const lo = Math.min(r.a + .5, r.b), hi = Math.max(r.a + .5, r.b); let t = lanes.findIndex((n) => n.every((x) => x.to === r.b || hi < x.lo || lo > x.hi)); if (t < 0) { t = lanes.length; lanes.push([]); } lanes[t]!.push({ to: r.b, lo, hi }); r.lane = t; }
    const base = Math.max(R, ...cells.map((c, i) => c.left - dx[i]!)), left = base + (lanes.length ? 9 + (lanes.length - 1) * LANE : 0), laneX = (t: number) => -(base + 9 + t * LANE), next = new Set(runs.filter((r) => r.lane < 0 && !(says.get(shown(r.e.line.from)) ?? []).some((x) => x.line === r.e.line)).map((r) => r.e.line.id));
    // Words on a line stand where it comes down to the step it leads to.
    const labels = rows.map((_, i) => runs.filter((r) => r.b === i && next.has(r.e.line.id) && r.e.line.when).map((r) => ({ id: r.e.line.id, lines: k.wrapped(r.e.line.when!, Math.max(90, Math.min(300, room - dx[i]! - BESIDE - 4)), 3) }))), ys: number[] = [], tops: number[] = [], ends: number[] = []; let y = 0;
    rows.forEach((r, i) => { const c = cells[i]!, n = labels[i]!.reduce((v, x) => v + x.lines.length, 0); if (i) y += r.begins ? 26 : GAP; tops.push(y); y += (n ? n * LH + (c.up > c.in + 6 && r.key !== HEAD && k.isOpen(r.key) ? 6 : -6) : 0) + (i ? 4 : 0) + c.up; ys.push(y); y += c.down + 4; ends.push(y); }); const y0 = ys[0] ?? 0, tail = !runs.some((r) => rows[r.b]!.key === EXIT), on = box && tail ? drawn.filter((x) => x.from === box && !dead.has(x.id) && around(x.to).every((q) => q !== box)) : [];
    return { left, up: y0, down: y - y0, in: R, out: y - y0, emit(x, oy) {
      const Y = (v: number) => oy + v - y0; cells.forEach((c, i) => c.emit(x + dx[i]!, Y(ys[i]!)));
      for (const { e, a, b, lane } of runs) {
        const ax = x + dx[a]!, bx = x + dx[b]!, from: Point = [ax, Y(ys[a]!) + cells[a]!.out], to: Point = [bx, Y(ys[b]!) - cells[b]!.in], top = Y(tops[b]!), low = Y(ends[a]!), points: Point[] = lane < 0 ? ax === bx ? [from, to] : [from, [ax, top], [bx, top], to] : [from, [ax, low], [x + laneX(lane), low], [x + laneX(lane), top], [bx, top], to];
        const all = labels[b]!, i = all.findIndex((q) => q.id === e.line.id), up = all.slice(0, Math.max(0, i)).reduce((v, q) => v + q.lines.length, 0); k.piece(e.line.id, { points, ...(i >= 0 ? { label: { x: bx + BESIDE, y: top + 15 + up * LH, lines: all[i]!.lines } } : {}) });
      }
      // What goes on from the thing as a whole does so from the last step on its line.
      if (on.length) { const i = rows.findLastIndex((r) => r.key !== EXIT && !r.deep && !k.last(r.key)); if (i >= 0) for (const q of on) k.piece(q.id, { points: [[x, Y(ys[i]!) + cells[i]!.out], [x, Y(y)]] }); }
    } };
  }
  /** What a model may choose from: each on a contact of its own along the line, whoever has to say yes standing before what they say yes to. */
  function choice(s: Station, room: number): Cell {
    const head = put(s, room), all = kids(s.id), own = new Set(all.map((x) => x.id)), asks = all.filter((x) => x.kind === "ask"), depth = new Map<string, number>(), taken = new Set<string>();
    const deep = (id: string, been: string[] = []): number => { const had = depth.get(id); if (had !== undefined) return had; const q = g.by.get(id), n = !q?.after?.length || been.includes(id) ? 0 : 1 + Math.max(0, ...q.after.filter((a) => own.has(a.station)).map((a) => deep(a.station, [...been, id]))); depth.set(id, n); return n; }, members = all.filter((x) => x.kind !== "ask").toSorted((a, b) => deep(a.id) - deep(b.id));
    interface Row { s: Station; x: number; cell: Cell; into: { l: Line; label: string[] }[]; needs: { from: string; kind: "value" | "rule" | "yes"; lines: string[] }[]; top: number; y: number; end: number }
    const units = members.map((m): Row[] => {
      const mine: Station[] = [], back = (id: string) => { for (const l of g.into.get(id) ?? []) { const a = asks.find((x) => x.id === l.from); if (a && !taken.has(a.id)) { taken.add(a.id); back(a.id); mine.push(a); } } }; back(m.id); const ids = new Set([...mine, m].map((x) => x.id));
      const x = Math.max(RAIL, cell(m, 240).left + 12), wide = Math.max(90, Math.min(300, room - x - BESIDE - 4)); return [...mine, m].map((q) => ({ s: q, x, cell: q === m ? cell(m, room - x) : put(q, room - x, mine.length > 1), into: drawn.filter((l) => l.to === q.id && (l.from === s.id || ids.has(l.from))).map((l) => ({ l, label: l.when && l.when !== "yes" && l.when !== q.says ? k.wrapped(l.when, wide, 3) : [] })), needs: q !== m ? [] : (m.after ?? []).filter((a) => a.station !== m.id && members.some((z) => z.id === a.station)).map((a) => ({ from: a.station, kind: a.kind, lines: k.wrapped(`after ${g.by.get(a.station)!.title.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`, wide, 2) })), top: 0, y: 0, end: 0 }));
    }), rows = units.flat(); let y = head.down + 2; for (const r of rows) { y += 8; r.top = y; const n = [...r.into.map((q) => q.label), ...r.needs.map((q) => q.lines)].reduce((v, q) => v + q.length, 0); y += 8 + (n ? n * LH + (k.isOpen(r.s.id) ? 6 : -4) : 0) + r.cell.up; r.y = y; y += r.cell.down; r.end = y; }
    return { left: Math.max(R, head.left), up: head.up, down: y, in: R, out: y, emit(x, oy) {
      head.emit(x, oy); out.rails.push({ station: s.id, from: [x, oy + R], to: [x, oy + y + PAD] });
      for (const unit of units) unit.forEach((r, i) => {
        const bx = x + r.x, top = oy + r.top, to: Point = [bx, oy + r.y - r.cell.in]; r.cell.emit(bx, oy + r.y); let ly = top + 17;
        for (const { l, label } of r.into) {
          const words = label.length ? { label: { x: bx + BESIDE, y: ly, lines: label } } : {}, j = unit.findIndex((q) => q.s.id === l.from); ly += label.length * LH;
          if (j < 0) k.piece(l.id, { points: [[x, top], [bx, top], to], contact: [x + 16, top], lead: [[x, oy + R], [x, top]], ...words });
          else { const a = unit[j]!, from: Point = [bx, oy + a.y + a.cell.out], side = bx - R - 7; k.piece(l.id, { points: j === i - 1 ? [from, to] : [from, [bx, oy + a.end + 2], [side, oy + a.end + 2], [side, top + 5], [bx, top + 5], to], ...words }); }
        }
        for (const q of r.needs) { out.needs.push({ from: q.from, to: r.s.id, says: q.lines.join(" "), kind: q.kind, points: [[bx, ly - 5], [bx + BESIDE - 5, ly - 5]], label: { x: bx + BESIDE, y: ly, lines: q.lines } }); ly += q.lines.length * LH; }
      });
    } };
  }

  if (!kids("").length) return; sort(""); const reach = flow("", 300).left, c = flow("", width - 2 * M - reach); c.emit(M + reach, M + c.up); out.w = width; out.h = c.up + c.down + 2 * M;
  for (const q of out.placed) q.box.w = Math.max(q.box.w, 2 * R);
}
