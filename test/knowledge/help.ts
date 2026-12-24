// A base in a folder of its own, read and opened as an agent opens it.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { build, type Making } from "../../src/knowledge/build.ts";
import { keeperFor, type Uses } from "../../src/knowledge/index.ts";
import { BUILT, filesAt } from "../../src/knowledge/kept.ts";
import { fileStore } from "../../src/knowledge/store/file.ts";
import type { Base, BaseUse, From } from "../../src/knowledge/types.ts";
import { Unread, type KnowledgeKeeper, type Person, type Read } from "../../src/runtime/ports.ts";
import { memoryStore } from "../../src/runtime/stores.ts";

export const nobodyRead: Read = async () => { throw new Unread("nothing is read here", 0); };
export const person = (id: string, ...groups: string[]): Person => ({ id, name: id, email: `${id}@fernhollow.example`, groups });
export const ANYBODY: Person = { id: "", name: "" };
export async function made(files: Record<string, string | Uint8Array>, base: Partial<Base> & { sources?: From[] } = {}, o: Partial<Making> & { uses?: Partial<Uses>; use?: Partial<BaseUse> } = {}) {
  const root = mkdtempSync(join(tmpdir(), "patchbay-kb-")), dir = join(root, "staff"); after(() => rmSync(root, { recursive: true, force: true })); mkdirSync(dir);
  const put = (f: string, d: string | Uint8Array) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), d); }; for (const [f, d] of Object.entries(files)) put(f, d);
  const b: Base = { patchbay: 1, name: "staff", title: "Staff handbook", about: "Work at Fernhollow Interiors.", sources: [{ id: "papers", from: "folder", path: "papers" }], tests: [], ...base }, store = fileStore(filesAt(join(dir, BUILT)));
  const { uses, use, ...how } = o, again = (more: Partial<Making> = {}, change: Partial<Base> = {}) => build({ ...b, ...change }, { dir, store, ...how, ...more }), built = await again();
  const keeper = (more: Partial<Uses> = {}, as: Partial<BaseUse> = {}): KnowledgeKeeper => keeperFor([{ base: "staff", ...use, ...as }], { folder: root, store: memoryStore(), read: o.read ?? nobodyRead, ...uses, ...more });
  return { root, dir, put, built, again, store, keeper, look: (ask: string, who: Person = ANYBODY) => keeper().look({ ask }, who) };
}
/** The text between the marks: what a page wrote. The rest is ours. */
export function parts(text: string): { ours: string; theirs: string[] } {
  const mark = /<<<([0-9a-f]{12})\b/.exec(text)?.[1]; if (!mark) return { ours: text, theirs: [] };
  const theirs: string[] = [], ours = text.replace(new RegExp(`^<<<${mark}\\n([\\s\\S]*?)\\n${mark}>>>$`, "gm"), (_, t: string) => { theirs.push(t); return "[]"; });
  return { ours, theirs };
}
