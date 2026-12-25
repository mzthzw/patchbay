// Puts the workflows in this folder into your n8n, or brings them up to date there, and publishes them. Nothing to install.
//   N8N_URL=https://n8n.example.com N8N_API_KEY=... node set-up.mjs
// The key is made in n8n under Settings, n8n API. Make the logins listed in read-me.md first.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url)), { N8N_URL, N8N_API_KEY } = process.env, KEEP = here("./n8n-ids.json");
if (!N8N_URL || !N8N_API_KEY) { console.error("Set N8N_URL and N8N_API_KEY first."); process.exit(1); }
async function ask(method, path, body) {
  const r = await fetch(`${N8N_URL.replace(/\/$/, "")}/api/v1${path}`, { method, headers: { "X-N8N-API-KEY": N8N_API_KEY, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const got = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(`n8n answered ${r.status} to ${method} ${path}: ${got.message ?? ""}`), { status: r.status });
  return got;
}
async function all(path) { const out = []; for (let next = ""; ;) { const got = await ask("GET", `${path}?limit=100${next}`); out.push(...got.data); if (!got.nextCursor) return out; next = `&cursor=${encodeURIComponent(got.nextCursor)}`; } }

const plan = JSON.parse(readFileSync(here("./plan.json"), "utf8")), had = existsSync(KEEP) ? JSON.parse(readFileSync(KEEP, "utf8")) : {}, ids = {}, missing = new Set();
const logins = await all("/credentials").catch((e) => { if (e.status === 403) { console.error("This key may not list logins. Give it credential:list, or pick each login by hand in the nodes afterwards."); return []; } throw e; });

const tables = await all("/data-tables");
for (const t of plan.tables) if (!tables.some((x) => x.name === t.name)) { await ask("POST", "/data-tables", t); console.log(`Table made: ${t.name}`); }

// What is called has to be there, and published, before what calls it.
const files = Object.fromEntries(readdirSync(here("./workflows")).filter((f) => f.endsWith(".json")).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(here(`./workflows/${f}`), "utf8"))]));
for (const name of plan.order) {
  const w = files[name];
  for (const n of w.nodes) {
    const to = n.parameters.workflowId;
    if (to?.value && ids[to.value]) to.value = ids[to.value];
    for (const [type, c] of Object.entries(n.credentials ?? {})) { const it = logins.find((l) => l.type === type && l.name === c.name); if (it) c.id = it.id; else { missing.add(`${c.name} (${type})`); delete n.credentials[type]; } }
  }
  if (w.settings.errorWorkflow) w.settings.errorWorkflow = ids[w.settings.errorWorkflow] ?? w.settings.errorWorkflow;
  const body = { name: w.name, nodes: w.nodes, connections: w.connections, settings: w.settings };
  const there = had[w.id] && await ask("GET", `/workflows/${had[w.id]}`).catch((e) => { if (e.status === 404) return undefined; throw e; });
  // Settings filled in there stay as they are.
  if (there && /(^|-)settings$/.test(name)) for (const a of w.nodes.flatMap((n) => n.parameters.assignments?.assignments ?? [])) { const was = there.nodes.flatMap((n) => n.parameters.assignments?.assignments ?? []).find((x) => x.name === a.name); if (was) a.value = was.value; }
  const got = there ? await ask("PUT", `/workflows/${there.id}`, body) : await ask("POST", "/workflows", body);
  ids[w.id] = got.id; writeFileSync(KEEP, `${JSON.stringify({ ...had, ...ids }, null, 2)}\n`);
  console.log(`${there ? "Brought up to date" : "Put in"}: ${w.name}`);
}
if (missing.size) { console.log(`\nMake these logins in n8n with exactly these names, and run this again:\n${[...missing].map((m) => `  ${m}`).join("\n")}`); process.exit(1); }
const not = [];
for (const name of plan.order) try { await ask("POST", `/workflows/${ids[files[name].id]}/activate`, {}); console.log(`Published: ${files[name].name}`); } catch (e) { not.push(`  ${files[name].name}: ${e.message}`); }
if (not.length) { console.log(`\nThese are in n8n and not published. Put right what each one says, and run this again:\n${not.join("\n")}`); process.exit(1); }
