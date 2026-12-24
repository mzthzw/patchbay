// What stands inside each mark, as paths about its middle in a circle of 15. One set, so the board, the page and the picture
// that goes with the agent draw the same thing.
import type { Kind, Station } from "./types.ts";

/** `line` is drawn, `fill` is filled. */
export interface Glyph { line?: string; fill?: string }
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
export const GLYPH: Record<Kind, Glyph> = {
  start: { fill: dot(0, 0, 6.5) },
  "look up": { line: "M-5.5 -4.5H5.5M-5.5 0H5.5M-5.5 4.5H2" },
  read: { line: "M0 -6V5M-4.5 .8L0 5.4L4.5 .8" },
  write: { line: "M0 6V-5M-4.5 -.8L0 -5.4L4.5 -.8" },
  send: { line: "M-6 0H5M.8 -4.5L5.4 0L.8 4.5" },
  money: { line: "M0 6V-5M-4.5 -.8L0 -5.4L4.5 -.8M-5.5 7H5.5" },
  think: { line: dot(0, 0, 8.5), fill: `${dot(-4, 1.6, 1.5)}${dot(0, -3.6, 1.5)}${dot(4, 1.6, 1.5)}` },
  // A rotary switch: it turns to one way or another.
  choose: { line: "M0 0L6.4 -6.4", fill: dot(0, 0, 2.6) },
  "work out": { line: "M-5.5 -2.4H5.5M-5.5 2.4H5.5" },
  ask: { line: "M-6 7C-6 2.6 -3.4 1 0 1S6 2.6 6 7", fill: dot(0, -3.8, 3.3) },
  wait: { line: "M0 -6.5V0L4.4 2.8" },
  each: { line: "M5.6 -3A6.3 6.3 0 1 0 6.3 1.4M6.4 -6.6V-2.6H2.4" },
  together: { line: "M-2.8 -6V6M2.8 -6V6" },
  flow: { line: "M-7 0H-3L0 -5.5V5.5L3 0H7" },
  agent: { line: "M-5.5 -5.5H5.5V5.5H-5.5Z", fill: dot(0, 0, 2) },
  "hand over": { line: "M-7 4H3M-.6 .4L3 4L-.6 7.6", fill: dot(3, -4.4, 3) },
  answer: { line: "M-6.5 -5H6.5V3.4H0L-3.6 7V3.4H-6.5Z" },
  end: { line: "M0 -9V9" },
};
/** Something on a platform is different after it. */
export const alters = (s: Station) => s.kind === "write" || s.kind === "send" || s.kind === "money";
/** A person has to do something here. */
export const wanted = (s: Station) => s.kind === "ask" || s.kind === "hand over" || s.id === "end.person" || s.id.endsWith(".stuck");
