// Says on the way out which files a program loaded: node --import ./test/help/loaded.mjs patchbay help. For test/cli/start.test.ts.
import { registerHooks } from "node:module";
const seen = new Set();
registerHooks({ resolve(what, from, next) { const r = next(what, from); if (r.url.startsWith("file:")) seen.add(r.url); return r; } });
process.on("exit", () => process.stderr.write(`\nLOADED ${JSON.stringify([...seen])}\n`));
