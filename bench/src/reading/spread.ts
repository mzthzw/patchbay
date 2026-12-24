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
/** From a word in line `line`, down between the words of the lines under it, to `foot`. Gives the path, and where it comes out. Gaps already gone through are left to those that took them. */
export function trace(x: number, y: number, line: number, rows: Row[], foot: number, taken: Set<string>): { path: string; x: number } {
  let path = `M${x} ${y}`; const R = 3;
  for (let i = line + 1; i < rows.length; i++) {
    const r = rows[i]!; if (x > r.end + 5) continue; const free = r.gaps.filter((g) => !taken.has(`${i} ${g}`)), ways = [...free, r.end + 9], to = ways.reduce((a, b) => Math.abs(b - x) < Math.abs(a - x) ? b : a); if (to !== r.end + 9) taken.add(`${i} ${to}`);
    const mid = (rows[i - 1]!.bottom + r.top) / 2, d = Math.sign(to - x), k = Math.min(R, Math.abs(to - x) / 2); if (k > .5) { path += ` V${mid - k} Q${x} ${mid} ${x + d * k} ${mid} H${to - d * k} Q${to} ${mid} ${to} ${mid + k}`; x = to; }
  }
  return { path: `${path} V${foot}`, x };
}
