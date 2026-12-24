// The files in a zip archive, unpacked in memory. Nothing in it is run and none of its names are used as paths on disk.
import { inflateRawSync } from "node:zlib";

/** Name to content. Refuses what is damaged, locked, or larger than `most` bytes once unpacked. */
export function unzip(zip: Uint8Array, most: number, wanted: (name: string) => boolean = () => true): Map<string, Uint8Array> {
  const b = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_558); i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error("not a zip file");
  const out = new Map<string, Uint8Array>();
  let at = b.readUInt32LE(end + 16), size = 0;
  if (at === 0xffffffff) throw new Error("a zip file of a kind that is not read here");
  for (let n = b.readUInt16LE(end + 10); n > 0; n--) {
    if (at + 46 > b.length || b.readUInt32LE(at) !== 0x02014b50) throw new Error("a damaged zip file");
    const flags = b.readUInt16LE(at + 8), how = b.readUInt16LE(at + 10), packed = b.readUInt32LE(at + 20), full = b.readUInt32LE(at + 24);
    const nameLength = b.readUInt16LE(at + 28), head = b.readUInt32LE(at + 42);
    const name = b.toString("utf8", at + 46, at + 46 + nameLength);
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    if (name.endsWith("/") || !wanted(name)) continue;
    if (flags & 1) throw new Error("a zip file with a password");
    if ((size += full) > most) throw new Error(`larger than ${Math.round(most / 1e6)} MB once unpacked`);
    if (head + 30 > b.length || b.readUInt32LE(head) !== 0x04034b50) throw new Error("a damaged zip file");
    const start = head + 30 + b.readUInt16LE(head + 26) + b.readUInt16LE(head + 28), part = b.subarray(start, start + packed);
    if (how !== 0 && how !== 8) throw new Error("a zip file packed in a way that is not read here");
    // The size in the list may lie, so unpacking stops at what is left as well.
    out.set(name, how ? inflateRawSync(part, { maxOutputLength: Math.max(1, most) }) : part);
  }
  return out;
}
