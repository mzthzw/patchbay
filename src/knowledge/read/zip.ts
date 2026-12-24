// Word, PowerPoint and Excel files are zip files. This opens one with what Node has, and no more than it needs of it.
import { inflateRawSync } from "node:zlib";
import { Unreadable } from "./types.ts";

/** Most a file inside may open out to: a small zip can be made to fill a disk. */
const MOST = 200 * 1024 * 1024;

export class Zip {
  #data: Buffer;
  #files = new Map<string, { at: number; packed: number; size: number; how: number }>();
  #opened = 0;

  constructor(data: Uint8Array) {
    const d = (this.#data = Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    let end = d.length - 22;
    while (end >= 0 && d.length - end < 66_000 && d.readUInt32LE(end) !== 0x06054b50) end--;
    if (end < 0 || d.readUInt32LE(end) !== 0x06054b50) throw new Unreadable("the file is damaged: it is not a whole zip");
    let at = d.readUInt32LE(end + 16);
    const count = d.readUInt16LE(end + 10);
    try {
      for (let i = 0; i < count; i++) {
        if (d.readUInt32LE(at) !== 0x02014b50) break;
        const flags = d.readUInt16LE(at + 8), name = d.readUInt16LE(at + 28), extra = d.readUInt16LE(at + 30), note = d.readUInt16LE(at + 32);
        if (flags & 1) throw new Unreadable("it needs a password");
        this.#files.set(d.toString("utf8", at + 46, at + 46 + name).replace(/^\//, ""), { at: d.readUInt32LE(at + 42), packed: d.readUInt32LE(at + 20), size: d.readUInt32LE(at + 24), how: d.readUInt16LE(at + 10) });
        at += 46 + name + extra + note;
      }
    } catch (e) { if (e instanceof Unreadable) throw e; throw new Unreadable("the file is damaged: its list of parts cannot be read"); }
  }

  names(): string[] { return [...this.#files.keys()]; }
  has(name: string): boolean { return this.#files.has(name); }

  bytes(name: string): Buffer | undefined {
    const f = this.#files.get(name);
    if (!f) return undefined;
    const d = this.#data;
    if (f.size > MOST || (this.#opened += f.size) > MOST * 2) throw new Unreadable("it opens out to more than 200 MB");
    try {
      const from = f.at + 30 + d.readUInt16LE(f.at + 26) + d.readUInt16LE(f.at + 28);
      const part = d.subarray(from, from + f.packed);
      if (f.how === 0) return part;
      if (f.how !== 8) throw new Unreadable("it is packed in a way that is not known here");
      return inflateRawSync(part, { maxOutputLength: MOST });
    } catch (e) { if (e instanceof Unreadable) throw e; throw new Unreadable(`the file is damaged: ${name} cannot be opened`); }
  }
  text(name: string): string | undefined { return this.bytes(name)?.toString("utf8"); }
}
