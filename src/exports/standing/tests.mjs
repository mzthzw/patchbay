// The agent's own tests, on practice platforms and with the turns each test was written with: nothing real is touched.
//   node tests.mjs [words of a test]
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { engine, madeOf, written } from "./agent.mjs";

const words = process.argv.slice(2).join(" ").toLowerCase(), all = JSON.parse(readFileSync(join(import.meta.dirname, "tests.json"), "utf8"));
let bad = 0, n = 0;
for (const { agent, tests } of all) for (const t of tests.filter((t) => t.name.toLowerCase().includes(words))) {
  n++;
  const made = agent === written.blueprint.name ? madeOf() : await madeOf().team(agent), r = await engine.runTest(made, t);
  console.log(`${r.ok ? "ok " : "NOT"} ${agent === written.blueprint.name ? "" : `${agent}: `}${t.name}${r.ok ? "" : `\n${r.met.filter((m) => !m.ok).map((m) => `      ${m.says}`).join("\n")}`}`);
  if (!r.ok) bad++;
}
console.log(bad ? `${bad} of ${n} did not pass` : `All ${n} passed`);
process.exit(bad ? 1 : 0);
