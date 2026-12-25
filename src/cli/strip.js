// Node takes the types out of every file each time it starts, and Node 22 does not keep what comes of it: 2.5 of the 3.5 seconds a
// command took. This keeps it, beside what npm keeps. It is JavaScript because it is there before any TypeScript can be read.
//   node --import ./src/cli/strip.js --test test/...      does the same for tests
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [major] = process.versions.node.split(".").map(Number), root = join(import.meta.dirname, "../.."), kept = join(root, "node_modules/.cache/patchbay-types");
const sum = (s) => createHash("sha1").update(process.version).update(s).digest("hex");
/** The words of the warning are about the function, and nobody at a terminal can do anything about it. */
function plain(text) { const say = process.emitWarning; process.emitWarning = () => {}; try { return stripTypeScriptTypes(text, { mode: "strip" }); } finally { process.emitWarning = say; } }

export function load(url, context, next) {
  if (!url.startsWith("file:") || !url.endsWith(".ts") || url.includes("/node_modules/")) return next(url, context);
  // A file is known by what stands in it, so a changed one is never taken for the old one. One file each, written over.
  const path = fileURLToPath(url), text = readFileSync(path, "utf8"), of = sum(text), at = join(kept, `${createHash("sha1").update(path).digest("hex")}.js`); let js;
  try { const old = readFileSync(at, "utf8"); if (old.endsWith(`\n//${of}`)) js = old.slice(0, -of.length - 3); } catch { /* Not there yet. */ }
  if (js === undefined) {
    try { js = plain(text); } catch { return next(url, context); } // Node says itself what it cannot read, and where.
    try { mkdirSync(kept, { recursive: true }); const beside = `${at}.${process.pid}`; writeFileSync(beside, `${js}\n//${of}`); renameSync(beside, at); } catch { /* Kept nowhere, and only slower. */ }
  }
  return { format: "module", source: js, shortCircuit: true };
}
// Node 24 keeps them itself.
if (registerHooks && major < 24) registerHooks({ load });
