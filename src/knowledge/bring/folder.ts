// Files in a folder. What has the same size and time is taken to be the same; what has not is opened and compared.
import { createHash } from "node:crypto";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { cannot, read, READERS, Unreadable, type Doc } from "../read/index.ts";
import { matcher } from "../readers.ts";
import type { From } from "../types.ts";
import type { Item, Listing, Opened } from "./types.ts";

export const sum = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex").slice(0, 24);
const many = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
/** Files programs leave behind. */
const NOISE = /(^|\/)(\.[^/]*|~\$[^/]*|Thumbs\.db|desktop\.ini|node_modules|__MACOSX)(\/|$)/i;

/** A day written in a file's name: "2024-06 Travel policy.pdf", "handbook_20250131.docx". */
export function dayInName(name: string): string | undefined {
  const m = /(?:^|[^\d])(20\d{2})[-_. ]?(0[1-9]|1[0-2])(?:[-_. ]?(0[1-9]|[12]\d|3[01]))?(?=[^\d]|$)/.exec(name);
  return m ? `${m[1]}-${m[2]}-${m[3] ?? "01"}` : undefined;
}

export async function folder(from: Extract<From, { from: "folder" }>, root: string): Promise<Listing> {
  const top = await realpath(join(root, from.path)).catch(() => { throw new Error(`The folder ${from.path} is not there`); });
  const info = await stat(top), single = info.isFile();
  const only = many(from.match).map(matcher), not = many(from.not).map(matcher), left: { what: string; why: string }[] = [], items: Item[] = [];
  const add = async (path: string, file: string) => {
    if (only.length && !only.some((m) => m(path))) return;
    if (not.some((m) => m(path))) return;
    const no = cannot(path);
    if (no) { left.push({ what: path, why: no }); return; }
    const s = await stat(file);
    const quick = `${s.size}-${Math.floor(s.mtimeMs)}-${READERS}`;
    items.push({ path, mark: quick, async open(before): Promise<Opened> {
      const data = new Uint8Array(await readFile(file)), same = sum(data);
      if (before?.was?.sum === same && before.mark.endsWith(`-${READERS}`)) return { is: "same", mark: quick, was: { sum: same } };
      let doc: Doc;
      try { doc = await read(data, path); } catch (e) { if (e instanceof Unreadable) return { is: "left", why: e.message, mark: quick }; throw e; }
      // Only a day the document gives itself. The file's own is the day it was copied here, and would make the oldest page
      // the newest after every checkout.
      const day = doc.changed ?? dayInName(path), dated = day ? { changed: day } : {};
      const link = doc.link ?? from.link?.replace("{path}", path.split("/").map(encodeURIComponent).join("/"));
      const inside: { name: string; doc: Doc }[] = [], also: NonNullable<Doc["left"]> = [...(doc.left ?? [])];
      for (const f of doc.inside ?? []) {
        try { inside.push({ name: f.name, doc: { ...dated, ...(link ? { link } : {}), ...await read(f.data, f.name, f.type) } }); }
        catch (e) { also.push({ what: `the attached file ${f.name}`, why: e instanceof Unreadable ? e.message : "it cannot be read" }); }
      }
      return { is: "doc", doc: { ...doc, ...dated, ...(link ? { link } : {}), ...(also.length ? { left: also } : {}) }, mark: quick, was: { sum: same }, inside, bytes: data.length };
    } });
  };
  const walk = async (dir: string) => {
    for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = join(dir, e.name), path = relative(top, file).split(sep).join("/");
      if (NOISE.test(path)) continue;
      if (e.isSymbolicLink()) {
        // A link that leads out of the folder could bring in anything on this machine.
        const to = await realpath(file).catch(() => "");
        if (!to.startsWith(top + sep)) left.push({ what: path, why: "it is a link to somewhere outside the folder" });
        continue;
      }
      if (e.isDirectory()) await walk(file); else if (e.isFile()) await add(path, file);
    }
  };
  if (single) await add(from.path.split("/").at(-1)!, top); else await walk(top);
  return { items, whole: () => true, left: () => left };
}
