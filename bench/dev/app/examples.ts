// The examples in the stand-in: read from the repo's own examples/ and copied by the server's own code. The copy is laid in a
// folder that is taken away again, since nothing done in the stand-in may land in the repo. The agents are kept as every agent
// here is. The rule books and knowledge that come along are not: the lists of those show what the repo and the stand-in hold.
// The knowledge is read all the same, each base with a short wait first, so that the page can be seen while it goes on.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAgent } from "../../../src/blueprint/agents.ts";
import { shelfOf, type Shelf } from "../../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { Catalogue } from "../../../src/catalogue/index.ts";
import { Mistake } from "../../../src/cli/types.ts";
import type { Built } from "../../../src/knowledge/types.ts";
import { buildAt } from "../../../src/knowledge/work.ts";
import { copyExample, examplesIn, readBases, Taken } from "../../../src/server/examples.ts";

interface Kept { /** The names agents have here. */ names: () => Iterable<string>; add: (b: Blueprint) => unknown; tell: (e: { type: "built"; base: string; state: "running" | "done" | "failed"; done?: number; of?: number; pieces?: number; says?: string; built?: Built }) => void }
type Ask = { path: string; method: string; body: any; send: (body: unknown, status?: number) => void };
export function examples(root: string, w: Kept) {
  let shelf: Shelf | undefined; // Opened with the first copy: a list needs none.
  const within = async <T>(run: (at: string) => T | Promise<T>): Promise<T> => {
    const at = mkdtempSync(join(tmpdir(), "bench-examples-"));
    try { if (existsSync(join(root, "examples"))) symlinkSync(join(root, "examples"), join(at, "examples")); for (const d of ["rules", "knowledge"]) if (existsSync(join(root, d))) cpSync(join(root, d), join(at, d), { recursive: true }); for (const n of w.names()) mkdirSync(join(at, "agents", n), { recursive: true }); return await run(at); }
    finally { rmSync(at, { recursive: true, force: true }); }
  };
  const read = (at: string) => async (base: string) => {
    w.tell({ type: "built", base, state: "running", done: 0, of: 1 }); await new Promise((r) => setTimeout(r, 900));
    try { const built = await buildAt(at, base, { practice: true, step: (done, of, says, pieces) => w.tell({ type: "built", base, state: "running", done, of, says, pieces }) }); w.tell({ type: "built", base, state: "done", built }); return built; }
    catch (e) { w.tell({ type: "built", base, state: "failed", says: (e as Error).message.split("\n")[0]! }); throw e; }
  };
  return async ({ path, method, body, send }: Ask): Promise<boolean> => {
    const m = /^\/api\/library\/examples(?:\/([^/]+))?$/.exec(path); if (!m) return false; if (!m[1]) { send(await within(examplesIn)); return true; } if (method !== "POST") return false;
    try {
      send(await within(async (at) => { const { name, brought, bases } = copyExample(at, decodeURIComponent(m[1]!), { ...(body.title ? { title: String(body.title) } : {}), instead: body.instead ?? {} }, shelf ??= shelfOf(new Catalogue(), { facts: join(root, "catalogue/facts") }), "page"); for (const p of brought) if (p.startsWith("agents/")) w.add(openAgent(at, p.slice(7)).sheet.blueprint); const b = openAgent(at, name).sheet.blueprint; w.add(b); return { name, title: b.title || name, read: await readBases(at, bases, read(at)) }; }));
    } catch (e) { if (e instanceof Taken) send({ error: e.message, taken: e.taken }, 409); else if (e instanceof Mistake) send({ error: e.message, next: e.next }, /^there (is no example|are no examples)/.test(e.message) ? 404 : 400); else throw e; }
    return true;
  };
}
