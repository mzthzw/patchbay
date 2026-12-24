export interface Box { left: number; top: number; right: number; bottom: number }
/** Where a list or panel goes beside what opened it: under it, or over it when there is more room there; never outside the window. */
export function put(a: Box, w: number, h: number, room: { w: number; h: number }, align: "start" | "end" = "start", gap = 4, edge = 8): { left: number; over: boolean; most: number; top?: number; bottom?: number } {
  const under = room.h - a.bottom - gap - edge, above = a.top - gap - edge, over = h > under && above > under, left = Math.max(edge, Math.min(align === "end" ? a.right - w : a.left, room.w - w - edge));
  return over ? { left, over, most: above, bottom: room.h - a.top + gap } : { left, over, most: under, top: a.bottom + gap };
}
