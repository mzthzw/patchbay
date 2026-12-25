// Where everything on the board goes for a given size. No page needed.
export interface Spot { x: number; y: number }
export interface Plan { small: boolean; /** Everything on the board is this much larger than its plain size. */ k: number; strip: { w: number; h: number }; front: { w: number; h: number }; agent: Spot & { w: number; h: number }; slots: number; pitch: number; left: Spot[]; right: Spot[]; addLeft: Spot; addRight: Spot; host: Spot & { w: number } }
/** Widest words on each side at plain size, so no name is ever cut. */
export interface Words { left: number; right: number; under: number; tall: boolean }
export const SOCKET = 16, TOP = 28, MOST = 1.5;
const between = (low: number, v: number, high: number) => Math.max(low, Math.min(high, v));

export function plan(w: number, h: number, platforms: number, fronts: number, words: Words = { left: 90, right: 100, under: 140, tall: false }): Plan {
  const small = w < 600, edge = small ? 10 : between(18, w * .032, 48), slots = Math.max(8, platforms + 1, fronts + 1);
  const one = small ? { l: Math.max(66, words.left + 6), r: Math.max(66, words.right + 6), a: 128 } : { l: 28 + 10 + words.left + 34, r: 28 + 10 + words.right + 34, a: 196 };
  const cable = small ? 26 : between(56, w * .068, 120), row = small ? 62 : words.tall ? 58 : 46;
  const k = small ? 1 : between(.8, Math.min((w - 2 * edge - 2 * cable) / (one.l + one.r + one.a), (h - 32) / 420, (h - 24) / ((Math.max(platforms, fronts) + 1) * row)), MOST);
  const sw = one.l * k, fw = one.r * k, free = w - 2 * edge - sw - fw, aw = Math.min(free - 2 * (small ? 22 : 40), between(one.a * k, free - 2 * cable, (small ? 260 : 300) * k));
  const under = (small ? 52 : between(58, h * .105, 96) * Math.min(1, k)) + 62 * k, /* Never lower than its steps and all the plugs at one of them ask, where the room has it. */ asks = (288 + 19 * Math.max(0, platforms - 1)) * k, ah = between(200, Math.min(h - 40 - under, Math.max(asks, Math.min(h * (small ? .46 : .6), 400 * k))), Infinity), pitch = (ah - TOP * 2 * k) / (slots - 1);
  const from = edge + sw, x = Math.round(from + (free - aw) / 2), y = Math.round(Math.max(14, (h - ah - under) / 2)), middle = y + ah / 2, tall = row * k;
  const column = (n: number, at: number) => { const all = n + 1, gap = Math.min(tall * (small ? 1.35 : 1.62), Math.max(tall * .6, (h - 20) / all)), top = between(8, middle - all * gap / 2, Math.max(8, h - all * gap - 6)); return Array.from({ length: all }, (_, i) => ({ x: Math.round(at), y: Math.round(top + i * gap + (gap - tall) / 2) })); };
  const left = column(platforms, edge), right = column(fronts, w - edge - fw), hw = Math.min(w - 16, small ? words.under + 50 : (28 + 10 + words.under + 8) * k);
  return { small, k, strip: { w: sw, h: tall }, front: { w: fw, h: tall }, agent: { x, y, w: aw, h: ah }, slots, pitch, left: left.slice(0, platforms), right: right.slice(0, fronts), addLeft: left[platforms]!, addRight: right[fronts]!, host: { x: Math.round(between(8, x + aw / 2 - hw / 2, w - hw - 8)), y: Math.round(y + ah + under - 62 * k), w: hw } };
}

type Side = "left" | "right" | "under";
/** Where the jack and the logo's middle sit in a piece. */
export const inside = (side: Side, w: number, h: number, k: number, small: boolean) => side === "under" ? { jack: { x: w / 2, y: 9 * k }, pivot: { x: 14 * k, y: 43 * k } }
  : small ? { jack: { x: side === "left" ? w - 9 : 9, y: 17 }, pivot: { x: side === "left" ? 16 : w - 16, y: 17 } } : { jack: { x: side === "left" ? w - 9 * k : 9 * k, y: h / 2 }, pivot: { x: side === "left" ? 14 * k : 42 * k, y: h / 2 } };
/** The agent's own jack for the one that stands `i`th on its side. */
export const socketOf = (p: Plan, side: Side, i: number) => side === "under" ? { x: p.agent.w / 2, y: p.agent.h - 15 * p.k } : { x: side === "left" ? SOCKET * p.k : p.agent.w - SOCKET * p.k, y: TOP * p.k + i * p.pitch };
