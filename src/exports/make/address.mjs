// Puts the address of the agent's program into the scenarios, before they are brought into Make:
//   node address.mjs https://agent.your-company.example
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const folder = join(import.meta.dirname, "scenarios");
const say = (s) => { console.error(s); process.exit(1); };
let to; try { to = new URL(process.argv[2]); } catch { say("Give the address: node address.mjs https://agent.your-company.example"); }
if (to.protocol !== "https:") say("Make needs an address that begins with https://");
if (to.pathname !== "/" || to.search) say("Give the address with nothing after its name.");
for (const f of readdirSync(folder).filter((x) => x.endsWith(".json"))) { const at = join(folder, f), all = JSON.parse(readFileSync(at, "utf8"), (k, v) => (k === "url" && typeof v === "string" ? v.replace(/^https?:\/\/[^/]+/, () => to.origin) : v)); writeFileSync(at, `${JSON.stringify(all, null, 2)}\n`); console.log(`${f} asks ${to.origin}`); }
