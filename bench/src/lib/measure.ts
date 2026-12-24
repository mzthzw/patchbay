import { store } from "./store.ts";

/** Goes up when the page's own face has arrived, so widths are taken again. */
export const face = store({ n: 0 });
let pen: CanvasRenderingContext2D | null | undefined; const kept = new Map<string, number>();
/** Width of a line of text at one pixel, in the page's face. */
export function width(text: string, weight = 600): number {
  const key = `${weight}|${text}`, was = kept.get(key); if (was !== undefined) return was;
  if (pen === undefined) pen = typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  let w = text.length * .56; if (pen) { pen.font = `${weight} 100px "Schibsted Grotesk", system-ui, sans-serif`; const m = pen.measureText(text)?.width; if (m) w = m / 100; }
  if (kept.size > 4000) kept.clear(); kept.set(key, w); return w;
}
if (typeof document !== "undefined" && document.fonts) void Promise.all([400, 600, 700].map((w) => document.fonts.load(`${w} 14px "Schibsted Grotesk"`))).then(() => { kept.clear(); face.set((s) => ({ n: s.n + 1 })); }, () => {});

/** A name on at most two lines, broken where a reader would. */
export function lines(name: string): string[] {
  const gap = /[\s-]/.test(name.trim()), words = gap ? name.split(/\s+|(?<=-)/) : name.split(/(?<=[a-z])(?=[A-Z])/); if (words.length < 2) return [name];
  const join = (w: string[]) => gap ? w.join(" ").replace(/- /g, "-") : w.join(""); let best: string[] = [], least = Infinity;
  for (let i = 1; i < words.length; i++) { const two = [join(words.slice(0, i)), join(words.slice(i))], most = Math.max(width(two[0]!), width(two[1]!)); if (most < least) { least = most; best = two; } } return best;
}
/** As it is while it fits, on two lines when it does not. */
export const fold = (name: string, room: number, px: number) => width(name) * px <= room ? [name] : lines(name);
/** The first letters of a name, for where the whole of it stands beside: QB, FA, HMRC. */
export function letters(name: string): string {
  const w = name.replace(/\(.*?\)/g, "").trim().split(/[\s-]+|(?<=[a-z])(?=[A-Z])/).filter((x) => /^[\p{L}\d]/u.test(x)); if (!w.length) return "";
  return w.length === 1 ? /^[A-Z\d]{2,4}$/.test(w[0]!) ? w[0]! : w[0]![0]!.toUpperCase() : (w[0]![0]! + w[1]![0]!).toUpperCase();
}
/** On one line or two, only ever broken between words. A line that is still too long is cut with dots by the page. */
export function breaks(name: string, room: number, px: number, weight = 600): string[] {
  const words = name.trim().split(/\s+|(?<=[-/])(?=.)/); if (words.length < 2 || width(name, weight) * px <= room) return [name]; let n = 1; const join = (w: string[]) => w.join(" ").replace(/([-/]) /g, "$1");
  while (n < words.length - 1 && width(join(words.slice(0, n + 1)), weight) * px <= room) n++; return [join(words.slice(0, n)), join(words.slice(n))];
}
