// Draws the application's icons into public/icons: node dev/app/icons.ts. The mark on a dark plate, from its own geometry.
import { mkdirSync, writeFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";

type Tone = [number, number, number]; const PLATE: Tone = [20, 20, 20], INK: Tone = [250, 250, 250], ONE: Tone = [255, 106, 77], TWO: Tone = [122, 155, 255];
const bend = Array.from({ length: 61 }, (_, i) => { const p = i / 60, q = 1 - p; return [q * q * q * 7.5 + 3 * q * q * p * 7.5 + 3 * q * p * p * 24.5 + p * p * p * 24.5, 13.6 + 3 * q * p * 17] as const; });
const toLine = (x: number, y: number) => { let best = 1e9; for (let i = 1; i < bend.length; i++) { const [ax, ay] = bend[i - 1]!, [bx, by] = bend[i]!, dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy)); } return best; };
/** `plate`: its side as a part of the picture, 1 for all of it. `corner`: of the plate, 0 for square. `mark`: width of the mark in the picture. */
function icon(size: number, plate: number, corner: number, mark: number): Buffer {
  const raw = Buffer.alloc((size * 4 + 1) * size), half = size / 2, side = size * plate / 2, r = side * 2 * corner, k = 26 / (size * mark), px = (d: number) => Math.max(0, Math.min(1, .5 - d));
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = i + .5 - half, y = j + .5 - half, qx = Math.abs(x) - side + r, qy = Math.abs(y) - side + r, box = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r, a = plate === 1 && !corner ? 1 : px(box), u = 16 + x * k, v = 15.4 + y * k; let c = PLATE as number[];
    const over = (d: number, tone: Tone) => { const on = px((d - 1.6) / k); if (on) c = c.map((n, m) => n + (tone[m]! - n) * on); }; if (a) { if (v > 13.6) over(toLine(u, v), INK); over(Math.abs(Math.hypot(u - 7.5, v - 9) - 4.6), ONE); over(Math.abs(Math.hypot(u - 24.5, v - 9) - 4.6), TWO); }
    raw.set([...c.map(Math.round), Math.round(a * 255)], j * (size * 4 + 1) + 1 + i * 4);
  }
  const part = (name: string, body: Buffer) => { const all = Buffer.concat([Buffer.from(name), body]), out = Buffer.alloc(all.length + 8); out.writeUInt32BE(body.length); all.copy(out, 4); out.writeUInt32BE(crc32(all), all.length + 4); return out; }, head = Buffer.alloc(13); head.writeUInt32BE(size); head.writeUInt32BE(size, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw, { level: 9 })), part("IEND", Buffer.alloc(0))]);
}
const to = new URL("../../public/icons/", import.meta.url); mkdirSync(to, { recursive: true });
// On a Mac a plate stands inside its square with room around it; a masked one fills it, and its mark keeps to the middle.
for (const [name, ...of] of [["192", 192, .805, .225, .47], ["512", 512, .805, .225, .47], ["mac-1024", 1024, .805, .225, .47], ["mask-512", 512, 1, 0, .46], ["apple", 180, 1, 0, .56]] as const) writeFileSync(new URL(`${name}.png`, to), icon(of[0], of[1], of[2], of[3]));
