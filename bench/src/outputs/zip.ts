// One file holding all of them, as a zip without squeezing, made in the page.
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
export const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files: { path: string; text: string }[], when = new Date()): Uint8Array<ArrayBuffer> {
  const say = new TextEncoder(), all = files.map((f) => { const name = say.encode(f.path), body = say.encode(f.text); return { name, body, crc: crc(body), at: 0 }; }), time = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1), date = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const size = all.reduce((n, f) => n + 30 + 46 + f.name.length * 2 + f.body.length, 22), out = new Uint8Array(size), v = new DataView(out.buffer); let p = 0;
  const shared = (f: (typeof all)[number]) => { v.setUint16(p, 20, true); v.setUint16(p + 2, 0x800, true); v.setUint16(p + 4, 0, true); v.setUint16(p + 6, time, true); v.setUint16(p + 8, date, true); v.setUint32(p + 10, f.crc, true); v.setUint32(p + 14, f.body.length, true); v.setUint32(p + 18, f.body.length, true); v.setUint16(p + 22, f.name.length, true); };
  for (const f of all) { f.at = p; v.setUint32(p, 0x04034b50, true); p += 4; shared(f); p += 26; out.set(f.name, p); p += f.name.length; out.set(f.body, p); p += f.body.length; }
  const start = p; for (const f of all) { v.setUint32(p, 0x02014b50, true); v.setUint16(p + 4, 20, true); p += 6; shared(f); p += 26; p += 10; v.setUint32(p, f.at, true); p += 4; out.set(f.name, p); p += f.name.length; }
  v.setUint32(p, 0x06054b50, true); v.setUint16(p + 8, all.length, true); v.setUint16(p + 10, all.length, true); v.setUint32(p + 12, p - start, true); v.setUint32(p + 16, start, true); return out;
}
/** Hands a file to the browser to keep. */
export function keep(name: string, body: Uint8Array<ArrayBuffer> | string) { const url = URL.createObjectURL(new Blob([body])), a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
