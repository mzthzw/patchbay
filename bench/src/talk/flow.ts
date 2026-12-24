// Words come in lumps and are shown in an even flow. The pace follows how much is waiting, and changes slowly.
export interface Flow { shown: number; pace: number }
export const flow = (shown = 0): Flow => ({ shown, pace: 0 });
/** Moves on by `dt` seconds towards `have` letters. True while there is more to show. */
export function pour(f: Flow, have: number, whole: boolean, dt: number): boolean {
  const left = have - f.shown; if (left <= 0) { f.shown = have; if (!whole) f.pace *= .9; return false; }
  const want = Math.max(whole ? 260 : 45, left / (whole ? .3 : .55)); f.pace += (want - f.pace) * (1 - Math.exp(-dt / .09)); f.shown = Math.min(have, f.shown + Math.max(30, f.pace) * dt); return f.shown < have;
}
/** Not in the middle of a letter made of two. */
export const upTo = (s: string, n: number) => { let z = Math.floor(n); const c = s.charCodeAt(z - 1); if (z < s.length && c >= 0xd800 && c < 0xdc00) z--; return s.slice(0, z); };
