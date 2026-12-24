// Which words there is room for. Words never get smaller than they can be read: from far there are fewer of them, those that
// matter most first. As on a map, and it depends on nothing but how near one is, so nothing blinks while the picture is moved.
export interface Box { x: number; y: number; w: number; h: number }
export interface Say { rank: number; box: Box; /** The mark it belongs to, which it may touch. */ of?: string; /** It may stand on a line. */ over?: true }

/** Which of them stand, given what may not be covered and the lines no words may stand on. */
export function room(all: Say[], marks: { id: string; box: Box }[], lines: Box[] = []): boolean[] {
  const CELL = 64, grid = new Map<number, { box: Box; of?: string; line?: true }[]>(), out: boolean[] = Array(all.length).fill(false);
  const cells = (b: Box, fn: (k: number) => boolean | void) => { for (let i = Math.floor(b.x / CELL); i <= Math.floor((b.x + b.w) / CELL); i++) for (let j = Math.floor(b.y / CELL); j <= Math.floor((b.y + b.h) / CELL); j++) if (fn(i * 65537 + j)) return true; return false; };
  const put = (x: { box: Box; of?: string; line?: true }) => cells(x.box, (k) => { const l = grid.get(k); if (l) l.push(x); else grid.set(k, [x]); });
  const hit = (a: Say) => cells(a.box, (k) => grid.get(k)?.some((b) => !(b.line && a.over) && (b.of === undefined || b.of !== a.of) && a.box.x < b.box.x + b.box.w && b.box.x < a.box.x + a.box.w && a.box.y < b.box.y + b.box.h && b.box.y < a.box.y + a.box.h));
  for (const m of marks) put({ box: m.box, of: m.id }); for (const box of lines) put({ box, line: true });
  for (const i of all.map((_, i) => i).sort((a, b) => all[b]!.rank - all[a]!.rank || a - b)) if (!hit(all[i]!)) { out[i] = true; put({ box: all[i]!.box }); }
  return out;
}
