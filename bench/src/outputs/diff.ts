// What is different between two writings of the same output, file by file and line by line.
import type { FileText } from "./shapes.ts";
export interface Bit { how: "same" | "gone" | "new"; text: string; /** Its number before, and now. */ a?: number; b?: number }
export interface Changed { path: string; how: "new" | "gone" | "changed"; plus: number; minus: number; before: string; now: string }

/** The shortest way from one list of lines to the other (Myers). Past `most` steps everything between is taken as rewritten. */
export function lines(before: string, now: string, most = 1200): Bit[] {
  const a = before.split("\n"), b = now.split("\n"); let s = 0, ea = a.length, eb = b.length; while (s < ea && s < eb && a[s] === b[s]) s++; while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - s, m = eb - s, out: Bit[] = []; for (let i = 0; i < s; i++) out.push({ how: "same", text: a[i]!, a: i + 1, b: i + 1 });
  const mid: Bit[] = [], v = new Map<number, number>([[1, 0]]), trace: Map<number, number>[] = []; let done = !(n || m);
  for (let d = 0; !done && d <= Math.min(n + m, most); d++) {
    trace.push(new Map(v));
    for (let k = -d; k <= d; k += 2) { let x = k === -d || (k !== d && v.get(k - 1)! < v.get(k + 1)!) ? v.get(k + 1)! : v.get(k - 1)! + 1, y = x - k; while (x < n && y < m && a[s + x] === b[s + y]) { x++; y++; } v.set(k, x); if (x >= n && y >= m) { done = true; break; } }
  }
  if (done && (n || m)) { let x = n, y = m; for (let d = trace.length - 1; d >= 0; d--) { const t = trace[d]!, k = x - y, up = k === -d || (k !== d && (t.get(k - 1) ?? -1) < (t.get(k + 1) ?? -1)) ? k + 1 : k - 1, px = t.get(up) ?? 0, py = px - up; while (x > px && y > py && x > 0 && y > 0) { x--; y--; mid.push({ how: "same", text: a[s + x]!, a: s + x + 1, b: s + y + 1 }); } if (d > 0) { if (x === px) { y--; mid.push({ how: "new", text: b[s + y]!, b: s + y + 1 }); } else { x--; mid.push({ how: "gone", text: a[s + x]!, a: s + x + 1 }); } } } mid.reverse(); }
  else if (!done) { for (let i = s; i < ea; i++) mid.push({ how: "gone", text: a[i]!, a: i + 1 }); for (let i = s; i < eb; i++) mid.push({ how: "new", text: b[i]!, b: i + 1 }); }
  out.push(...mid); for (let i = 0; ea + i < a.length; i++) out.push({ how: "same", text: a[ea + i]!, a: ea + i + 1, b: eb + i + 1 }); return out;
}
/** Only what changed, with a few lines around it. A number stands for that many lines left out. */
export function near(bits: Bit[], around = 3): (Bit | number)[] {
  const keep = new Uint8Array(bits.length); bits.forEach((x, i) => { if (x.how !== "same") for (let j = Math.max(0, i - around); j <= Math.min(bits.length - 1, i + around); j++) keep[j] = 1; });
  const out: (Bit | number)[] = []; let skip = 0; bits.forEach((x, i) => { if (keep[i]) { if (skip) out.push(skip); skip = 0; out.push(x); } else skip++; }); if (skip) out.push(skip); return out;
}
export function changed(before: FileText[], now: FileText[]): Changed[] {
  const was = new Map(before.map((f) => [f.path, f.text])), is = new Set(now.map((f) => f.path)), out: Changed[] = [], size = (t: string) => t.split("\n").length;
  for (const f of now) { const old = was.get(f.path); if (old === undefined) out.push({ path: f.path, how: "new", plus: size(f.text), minus: 0, before: "", now: f.text }); else if (old !== f.text) { const d = lines(old, f.text); out.push({ path: f.path, how: "changed", plus: d.filter((x) => x.how === "new").length, minus: d.filter((x) => x.how === "gone").length, before: old, now: f.text }); } }
  for (const f of before) if (!is.has(f.path)) out.push({ path: f.path, how: "gone", plus: 0, minus: size(f.text), before: f.text, now: "" }); return out;
}
