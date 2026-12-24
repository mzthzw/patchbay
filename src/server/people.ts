// Who else may open these pages. Each has a key of their own, shown once and kept only as its hash; the owner's is made new at
// every start and is not here.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Mistake } from "../cli/types.ts";
import type { Guest, Me, Right } from "./api.ts";

type Kept = Guest & { key: string };
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const sameKey = (a: string, b: string) => { const x = Buffer.from(hash(a)), y = Buffer.from(hash(b)); return timingSafeEqual(x, y); };

export function peopleAt(home: string) {
  const at = join(home, "people.json");
  const read = (): Kept[] => { try { return existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as Kept[]) : []; } catch { return []; } };
  const write = (all: Kept[]) => { mkdirSync(home, { recursive: true, mode: 0o700 }); writeFileSync(`${at}.part`, JSON.stringify(all, null, 1), { mode: 0o600 }); renameSync(`${at}.part`, at); };
  const shown = ({ key: _, ...g }: Kept): Guest => g;
  const rights = (v: unknown, agents: string[]): Record<string, Right> => {
    if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Mistake('Say what they may do, by agent: { "*": "try" }');
    for (const [n, r] of Object.entries(v)) { if (n !== "*" && !agents.includes(n)) throw new Mistake(`There is no agent "${n}"`); if (r !== "try" && r !== "change") throw new Mistake('What somebody may do is "try" or "change"'); }
    return v as Record<string, Right>;
  };
  const find = (all: Kept[], id: string) => all.find((p) => p.id === id) ?? (() => { throw new Mistake(`There is nobody "${id}"`); })();
  return {
    all: () => read().map(shown),
    /** `open` has the key in it, and is not kept. */
    add(b: any, agents: string[]): { person: Guest; open: string } {
      const name = String(b?.name ?? "").trim().slice(0, 80), may = rights(b?.may ?? { "*": "try" }, agents), key = randomBytes(24).toString("base64url"), all = read(); if (!name) throw new Mistake("Say who it is");
      const p: Kept = { id: randomBytes(6).toString("hex"), name, may, since: new Date().toISOString(), key: hash(key) };
      write([...all, p]); return { person: shown(p), open: `/?key=${key}` };
    },
    change(id: string, b: any, agents: string[]): Guest { const all = read(), p = find(all, id); if (b?.may) p.may = rights(b.may, agents); if (typeof b?.name === "string" && b.name.trim()) p.name = b.name.trim().slice(0, 80); write(all); return shown(p); },
    remove(id: string): void { const all = read(); find(all, id); write(all.filter((p) => p.id !== id)); },
    /** Whose key this is. */
    who(key: string): Me | undefined {
      const h = hash(key), all = read(), p = all.find((x) => x.key === h); if (!p) return undefined;
      const today = new Date().toISOString().slice(0, 10); if (p.last !== today) { p.last = today; write(all); }
      return { id: p.id, name: p.name, owner: false, may: p.may };
    },
  };
}
export const mayOf = (who: Me, agent: string): Right | undefined => (who.owner ? "change" : Object.hasOwn(who.may, agent) ? who.may[agent] : who.may["*"]);
