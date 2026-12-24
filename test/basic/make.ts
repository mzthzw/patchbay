// Writes sixty.json: node test/basic/make.ts. Sixty agents from what people ask for, two from every area: one as the guide lays it
// out, one from what the ask itself says it takes, given in turn every kind of part a blueprint can have. The calls they
// use are kept beside them, so that the test is quick and stays the same while the catalogue grows. All of it is invented.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Blueprint, Start, Tool } from "../../src/blueprint/types.ts";
import { whole } from "../../src/guide/lay.ts";
import { madeIn } from "../../src/basic/sentences.ts";
import type { Act } from "../../src/basic/types.ts";
import type { Want } from "../../trials/types.ts";
import { held, published } from "./calls.ts";
import { made, ROOT, shelf } from "./made.ts";

const slug = (s: string) => s.toLowerCase().replace(/^[a-z0-9-]+: /, "").replace(/[^a-z0-9 ]+/g, "").split(" ").filter((w) => !/^(a|an|the|each|their|own|all|any|its)$/.test(w)).slice(0, 5).join("_");
const pick = <T>(all: readonly T[], n: number): T => all[n % all.length]!;
const ops: Record<string, Act> = {}, names: Record<string, string> = {}, out: { id: string; from: "guide" | "ask"; b: Blueprint }[] = [];
const keep = (id: string) => {
  const p = published.find((x) => x.id === id); if (p) { ops[id] ??= p; return ops[id]; }
  const o = shelf.get(id); if (o) ops[id] = { id, title: o.title, record: o.record, effect: o.effect, ...(o.alias ? { alias: o.alias } : {}) }; return o; };
const known = { call: (id: string) => ops[id], platform: (id: string) => names[id] };

for (const { id, b } of made(1)) out.push({ id, from: "guide", b });
for (const [n, file] of readdirSync(join(ROOT, "trials/asks")).filter((f) => f.endsWith(".json")).sort().entries()) {
  const wants = JSON.parse(readFileSync(join(ROOT, "trials/asks", file), "utf8").replaceAll("\"new:", "\"")) as Want[], want = wants[Math.floor(wants.length / 2)]!, zone = pick(["Europe/London", "Europe/Dublin", "America/New_York", "Australia/Sydney"], n), b = whole({ name: want.id.split("/")[1]! }) as Blueprint;
  const go = want.needs.includes("do:send") ? "Do what is due and tell whoever needs to know." : `Work through ${want.platforms[0]?.for ?? "what is waiting"}.`;
  const tools: Tool[] = [], called: { call: string; effect: Act["effect"]; platform: string }[] = [];
  for (const [i, c] of want.calls.entries()) {
    const words = c.does.replace(/^[a-z0-9-]+: /, ""), fits = [...held(c.platform).filter((x) => shelf.get(x)?.effect === c.effect), ...published.filter((x) => x.id.startsWith(`${c.platform}.`) && x.effect === c.effect).map((x) => x.id)], hit = pick(fits, i);
    // Where the catalogue has no such call, the agent has one nobody can describe, as an agent may.
    const call = hit ?? `${c.platform}.${slug(words).replace(/_/g, "-")}`; keep(call); called.push({ call, effect: c.effect, platform: c.platform });
    const name = i % 3 === 2 ? call.split(".").slice(1).join("_").replace(/-/g, "_") : slug(c.does); if (tools.some((t) => t.name === name)) continue;
    const money = c.effect === "money" || (c.effect !== "read" && n % 7 === 3);
    tools.push({ name, use: c.does, input: money ? { amount: { type: "number", about: "How much", required: true } } : {}, steps: [{ id: "one", call }], ...(c.effect !== "read" && n % 4 === 1 && i % 2 ? { ask: "never" as const } : c.effect !== "read" && money ? { ask: { over: pick([50, 250, 1000, 7500], n + i), field: "input.amount", currency: pick(["GBP", "EUR", "USD"], n) } } : {}) });
  }
  if (tools.length > 2 && n % 5 === 0) tools[1]!.steps.push({ ...tools[2]!.steps[0]!, id: "two" });
  const reads = called.filter((c) => c.effect === "read" && ops[c.call]), writes = called.filter((c) => c.effect !== "read" && ops[c.call]), first = want.platforms[0]!.id, platforms = [...new Set([...want.platforms.map((p) => p.id), ...called.map((c) => c.platform)])];
  const starts: (Start | undefined)[] = [
    { on: "message" }, { on: "schedule", cron: pick(["30 8 * * 1-5", "0 9 * * 1", "0 7 1 * *", "*/15 * * * *", "0 17 * * 5", "0 6 * * *"], n), zone, do: go }, { on: "event", platform: first, event: pick(["record.created", "FileUpdated", "order.paid", "new_message", "booking.cancelled"], n), do: go },
    { on: "webhook", path: "/in/orders", do: go }, { on: "email", address: "office@alderjoinery.example", do: "Read it and do what it asks for." }, { on: "file", where: "Shared/Post in", do: "Read the file and enter what is in it." },
    reads[0] && { on: "nothing", call: reads[0].call, cron: "0 16 * * 5", zone, ...(n % 2 ? { that: "result.items.length > 0" } : {}), do: go }, reads[0] && { on: "condition", call: reads[0].call, figure: "result.total", ...(n % 2 ? { over: 5000 } : { under: 20 }), every: pick(["1 hour", "30 minutes", "1 day"], n), do: go }, { on: "agent", ...(n % 2 ? { from: ["front-desk"] } : {}) },
  ];
  b.title = want.id.split("/")[1]!.split("-").join(" "); b.job = want.ask.split(/(?<=[.?!])\s/)[0]!; b.asked = want.ask; b.instructions = want.must.join("\n") || "Work with care.";
  b.starts = [pick(starts, n), ...(n % 3 === 0 ? [pick(starts, n + 4)] : [])].filter((s): s is Start => !!s); if (!b.starts.length) b.starts = [{ on: "message" }];
  b.platforms = platforms.map((id, i) => { const p = shelf.platform(id); if (p) names[id] = p.name; return { id, as: (n + i) % 3 ? "person" as const : "service" as const, auth: p?.auth?.[0]?.kind ?? "oauth-code", ...(n % 5 === 2 && i === 0 && (n + i) % 3 ? { alone: { auth: "client-credentials" } } : {}), ...(n % 4 === 0 ? { on: pick(["practice", "sandbox", "live"] as const, i + n) } : {}) }; });
  b.tools = tools; b.rules = { ask: n % 6 === 5 ? { send: "never" } : {}, never: want.never.slice(0, 3), ...(n % 4 === 2 ? { approver: { platform: first, call: `${first}.people.get`, field: "result.manager" } } : {}) };
  if (n % 5 === 1) b.rules.never!.push(`${first}.*.delete`); if (n % 5 === 3 && writes[0]) b.rules.never!.push(writes[0].call);
  if (want.needs.includes("do:money") || n % 7 === 3) b.rules.spend = { perDay: pick([500, 2000, 12500], n), currency: pick(["GBP", "EUR", "USD"], n) };
  if (want.needs.includes("hold:private") && n % 2) b.rules.hide = ["date_of_birth", "BankAccountNumber"];
  if (want.needs.includes("hold:rules")) b.rules.books = ["house-rules"];
  const one = b.platforms.find((p) => p.id === writes[0]?.platform); if (one && writes[0]) one.access = [{ usual: { delete: "no" as const } }, { all: "read" as const, calls: { [writes[0].call]: "ask" as const } }, { records: { [ops[writes[0].call]!.record]: { [writes[0].effect]: "yes" as const } } }, { calls: { [writes[0].call]: { allow: "yes" as const, most: { n: 3, per: "day" as const }, who: ["Finance"] } } }, { calls: { [writes[0].call]: "no" as const } }][n % 5]!;
  if (n % 6 === 4) b.reach = [{ platform: first, effects: ["read", "change"] }];
  if (want.needs.some((x) => x.startsWith("know:"))) { b.knowledge = [{ base: "handbook", when: "how things are done here" } as never]; b.memory = [pick([{ about: "person", keep: "How they like to be written to.", days: 365 }, { about: "team", keep: "What was agreed.", days: 90 }, { about: "case", keep: "What was said and promised.", days: 180, of: `${first}.ticket` }, { about: "corrections", keep: "What was wrong and what was right.", days: 730 }] as const, n)]; }
  const a: NonNullable<Blueprint["abilities"]> = {}; if (want.needs.includes("read:documents")) a.read = ["documents", ...(want.needs.includes("read:scans") ? ["scans" as const] : [])]; if (want.needs.includes("read:web") || want.needs.includes("read:search")) a.web = { search: true, most: 8 }; if (want.needs.includes("do:code")) a.code = true; if (want.needs.includes("do:files")) a.make = ["pdf", "sheet"]; if (want.needs.includes("start:voice")) a.voice = { in: true, language: "en-GB" }; if (want.needs.includes("do:screens")) a.screens = [{ at: ["portal.example"], for: "Handing in the forms." }]; if (Object.keys(a).length) b.abilities = a;
  if (want.needs.includes("with:team")) b.team = { how: pick(["lead", "pass", "side"], n), members: [{ agent: "figures-checker", when: "The sums need a second look." }] };
  if (want.needs.some((x) => x.startsWith("last:"))) b.flows = [{ id: "follow-up", title: "Follow up", about: "Goes on until there is an answer.", starts: [], input: {}, steps: [{ id: "ask", title: "Ask", ask: "Is this right?", who: "person", within: "2 days" }, { id: "wait", title: "Wait", wait: { for: "3 days" } }, ...(writes[0] ? [{ id: "tell", title: "Tell them", do: [{ id: "tell", call: writes[0].call }] }] : [])] as never, most: { days: 30 }, stuck: "person" }];
  if (n % 3 === 1) b.guards = { outside: n % 2 ? "hold" : "mark", limits: [{ writes: 40, per: "day" }], ...(n % 2 ? { links: ["alderjoinery.example"] } : {}), ...(reads[0] ? { own: [{ call: reads[0].call, field: "requester", is: "person.email" }] } : {}) };
  b.fronts = [{ id: pick(["teams", "slack", "google-chat", "webex", "zoom", "discord", "telegram", "whatsapp", "sms", "email", "voice", "web", "widget", "api", "mcp", "a2a", "cli"] as const, n) }, ...(n % 2 ? [{ id: "web" as const }] : [])].filter((f, i, x) => x.findIndex((y) => y.id === f.id) === i);
  b.host = { id: pick(["azure-container-apps", "azure-functions", "aws-lambda", "aws-ecs", "aws-agentcore", "gcp-cloud-run", "cloudflare", "vercel", "kubernetes", "docker", "claude-managed-agents", "local"] as const, n) };
  Object.assign(b, n % 4 === 3 ? { handover: { to: [{ who: "Front desk", where: { front: "teams", channel: "Front desk" } }], on: ["unsure", "failed twice"], meanwhile: "draft" }, watch: { tell: { who: "Ruth Alder", where: { bench: true } } }, spend: { day: 400000, in: "tokens" } } : {});
  out.push({ id: want.id, from: "ask", b });
}
for (const { b } of out) { for (const u of b.platforms) { const p = shelf.platform(u.id); if (p) names[u.id] = p.name; } for (const m of madeIn(b, known)) keep(m.op.id); for (const s of b.starts) if ("call" in s) keep(s.call); for (const g of b.guards?.own ?? []) keep(g.call); }
for (const { b } of out) for (const t of b.tests ?? []) delete t.script;
writeFileSync(join(import.meta.dirname, "sixty.json"), `{"names":${JSON.stringify(names)},\n"ops":${JSON.stringify(ops)},\n"made":[\n${out.map((o) => JSON.stringify(o)).join(",\n")}\n]}\n`);
console.log(out.length, "agents,", Object.keys(ops).length, "calls");
