// The examples in the stand-in: read from the repo's own examples/ and copied by the server's own code. The copy is laid in a
// folder that is taken away again, since nothing done in the stand-in may land in the repo. The agents are kept as every agent
// here is. The rule books and knowledge that come along are not: the lists of those show what the repo and the stand-in hold.
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openAgent } from "../../../src/blueprint/agents.ts";
import { shelfOf, type Shelf } from "../../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { Catalogue } from "../../../src/catalogue/index.ts";
import { Mistake } from "../../../src/cli/types.ts";
import { copyExample, examplesIn, Taken } from "../../../src/server/examples.ts";

interface Kept { /** The names agents have here. */ names: () => Iterable<string>; add: (b: Blueprint) => unknown }
type Ask = { path: string; method: string; body: any; send: (body: unknown, status?: number) => void };
export function examples(root: string, w: Kept) {
  let shelf: Shelf | undefined; // Opened with the first copy: a list needs none.
  const within = <T>(run: (at: string) => T): T => {
    const at = mkdtempSync(join(tmpdir(), "bench-examples-"));
    try { if (existsSync(join(root, "examples"))) symlinkSync(join(root, "examples"), join(at, "examples")); for (const d of ["rules", "knowledge"]) if (existsSync(join(root, d))) cpSync(join(root, d), join(at, d), { recursive: true }); for (const n of w.names()) mkdirSync(join(at, "agents", n), { recursive: true }); return run(at); }
    finally { rmSync(at, { recursive: true, force: true }); }
  };
  return ({ path, method, body, send }: Ask): boolean => {
    const m = /^\/api\/library\/examples(?:\/([^/]+))?$/.exec(path); if (!m) return false; if (!m[1]) { send(within(examplesIn)); return true; } if (method !== "POST") return false;
    try {
      send(within((at) => { const { name, brought } = copyExample(at, decodeURIComponent(m[1]!), { ...(body.title ? { title: String(body.title) } : {}), instead: body.instead ?? {} }, shelf ??= shelfOf(new Catalogue(), { facts: join(root, "catalogue/facts") }), "page"); for (const p of brought) if (p.startsWith("agents/")) w.add(openAgent(at, p.slice(7)).sheet.blueprint); return w.add(openAgent(at, name).sheet.blueprint); }));
    } catch (e) { if (e instanceof Taken) send({ error: e.message, taken: e.taken }, 409); else if (e instanceof Mistake) send({ error: e.message, next: e.next }, /^there (is no example|are no examples)/.test(e.message) ? 404 : 400); else throw e; }
    return true;
  };
}
