// Where things stand under the words they were read in, and the way a line takes from a word through the lines below it.
// Plain numbers, so it can be tried without a page.

/** Widths that fit into `room` with `gap` between them: the widest give way first, and none is made narrower than its own longest word. */
export function fitted(widths: number[], gap: number, room: number, least: number[]): number[] {
  const left = room - gap * (widths.length - 1); if (widths.reduce((a, b) => a + b, 0) <= left) return widths;
  const at = (n: number) => widths.map((w, i) => Math.max(least[i] ?? 0, Math.min(w, n))); let low = 0, high = Math.max(...widths); for (let i = 0; i < 20; i++) { const mid = (low + high) / 2; if (at(mid).reduce((a, w) => a + w, 0) > left) high = mid; else low = mid; } return at(Math.floor(low));
}
/** Lefts as near as can be to where each would like to be, in their order, `gap` apart and inside `room`. */
export function spread(want: number[], widths: number[], gap: number, room: number): number[] {
  const before: number[] = []; let sum = 0; for (const w of widths) { before.push(sum); sum += w + gap; } const most = Math.max(0, room - (sum - gap)), runs: { sum: number; n: number }[] = [];
  want.forEach((x, i) => { let run = { sum: x - before[i]!, n: 1 }; while (runs.length && runs.at(-1)!.sum / runs.at(-1)!.n > run.sum / run.n) { const last = runs.pop()!; run = { sum: last.sum + run.sum, n: last.n + run.n }; } runs.push(run); });
  let i = 0; return runs.flatMap((r) => Array.from({ length: r.n }, () => Math.round(Math.max(0, Math.min(most, r.sum / r.n)) + before[i++]!)));
}

export interface Row { top: number; bottom: number; /** Where its last word ends. */ end: number; /** The middles of the gaps between its words. */ gaps: number[] }
export interface Word { id: string; x: number; y: number; /** The line it is in. */ line: number }
/** As near as can be to where each is, in their order, each to a place of its own. */
function placed(xs: number[], places: number[]): number[] {
  const n = xs.length, m = places.length, cost = Array.from({ length: n + 1 }, (_, i) => new Float64Array(m + 1).fill(i ? Infinity : 0)), took = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) { const skip = cost[i]![j - 1]!, use = cost[i - 1]![j - 1]! + Math.abs(xs[i - 1]! - places[j - 1]!); if (use < skip) { cost[i]![j] = use; took[i]![j] = 1; } else cost[i]![j] = skip; }
  const out: number[] = []; for (let i = n, j = m; i > 0; j--) if (took[i]![j]) { out[--i] = places[j - 1]!; } return out;
}
/** From words, down between the words of the lines under them, to `foot`: the way of each and where it comes out. They keep their order from left to right all the way, so no two cross. */
export function traces(words: Word[], rows: Row[], foot: number): Map<string, { path: string; x: number }> {
  const out = new Map(words.map((w) => [w.id, { path: `M${w.x} ${w.y}`, x: w.x }])), R = 3, APART = 7; let live: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    live.push(...words.filter((w) => w.line === i - 1).map((w) => w.id)); if (!live.length) continue; live.sort((a, b) => out.get(a)!.x - out.get(b)!.x); const r = rows[i]!, past = live.map((id) => out.get(id)!.x).filter((x) => x > r.end + 5), ends = Array.from({ length: live.length * 3 }, (_, k) => r.end + 9 + k * APART).filter((x) => past.every((p) => Math.abs(p - x) >= APART)), ways = [...r.gaps, ...ends, ...past].sort((a, b) => a - b).filter((x, k, all) => !k || x - all[k - 1]! >= 1);
    const xs = live.map((id) => out.get(id)!.x), to = placed(xs, ways), mid = (rows[i - 1]!.bottom + r.top) / 2, lane = xs.map(() => 0);
    // Where two go the same way over each other, the one further on turns first.
    for (let k = xs.length - 2; k >= 0; k--) if (to[k]! > xs[k]! && to[k + 1]! > xs[k + 1]! && to[k]! + 4 > xs[k + 1]!) lane[k] = lane[k + 1]! + 1; for (let k = 1; k < xs.length; k++) if (to[k]! < xs[k]! && to[k - 1]! < xs[k - 1]! && to[k]! - 4 < xs[k - 1]!) lane[k] = lane[k - 1]! + 1;
    live.forEach((id, k) => { const o = out.get(id)!, x = xs[k]!, t = to[k]!, y = mid - 1.5 + lane[k]! * 3, d = Math.sign(t - x), q = Math.min(R, Math.abs(t - x) / 2); if (q > .25) { o.path += ` V${y - q} Q${x} ${y} ${x + d * q} ${y} H${t - d * q} Q${t} ${y} ${t} ${y + q}`; o.x = t; } });
  }
  for (const o of out.values()) o.path += ` V${foot}`; return out;
}
