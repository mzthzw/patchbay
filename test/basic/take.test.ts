import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { along, differs, homes, paper, proved, usual } from "../../src/basic/take.ts";
import { tell } from "../../src/basic/sentences.ts";
import type { Act, Known } from "../../src/basic/types.ts";
import { technical } from "../../src/basic/words.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { Carry, Login, Out } from "../../src/exports/types.ts";

const f = JSON.parse(readFileSync(new URL("./sixty.json", import.meta.url), "utf8")) as { names: Record<string, string>; ops: Record<string, Act>; made: { id: string; b: Blueprint }[] };
const k: Known = { call: (id) => f.ops[id], platform: (id) => f.names[id] };
const out = (id: string, kind: Out["kind"], name: string, more: Partial<Out> = {}): Out => ({ id, kind, name, for: name, taken: [], proved: { level: "described", on: "2026-12-01" }, each: { how: "own", says: "" }, ...more }) as unknown as Out;
const PROJECT = out("project", "project", "A project"), N8N = out("n8n", "automation", "n8n"), DIFY = out("dify", "agent", "Dify"), KIT = out("langgraph", "project", "LangGraph"), VOICE = out("vapi", "voice", "Vapi"), all = [PROJECT, KIT, N8N, DIFY, VOICE];
const carry = (at: string, how: Carry["how"], more: Partial<Carry> = {}): Carry => ({ at, how, says: "The node runs a webhook", ...more });
/** Everything of an agent that a place could have to say something about, none of it possible there. */
const none = (b: Blueprint): Carry[] => ["model", "instructions", "starts.0", "fronts.0", ...b.platforms.flatMap((p) => [`platforms.${p.alias ?? p.id}`, `platforms.${p.alias ?? p.id}.rights`]), ...b.tools.map((t) => `tools.${t.name}`), ...(b.flows ?? []).map((x) => `flows.${x.id}`), "rules.ask", "guards", ...b.tests.map((t) => `tests.${t.name}`)].map((at) => carry(at, "not"));

test("the places are ones somebody can choose between, and kits for programmers are left to Advanced", () => {
  const b = { ...f.made[0]!.b, fronts: [{ id: "web" as const }] }, hs = homes(b, all); assert.deepEqual(hs.map((h) => h.id), ["people", "tool", "agents"]); assert.ok(!hs.some((h) => h.outs.includes("langgraph" as never)));
  assert.ok(homes({ ...b, fronts: [{ id: "voice" }] }, all).some((h) => h.id === "phone")); for (const h of hs) for (const s of [h.says, h.about]) assert.deepEqual(technical(s), [], s);
  assert.equal(usual(all, hs), "project"); assert.equal(usual([PROJECT, { ...N8N, written: { at: "2026-12-02T10:00:00Z" } } as unknown as Out], hs), "n8n"); assert.equal(usual([], []), undefined);
});
test("whose rights it works with comes from its own parts before the place as a whole", () => {
  const b = { ...f.made[0]!.b, platforms: [{ id: "xero", as: "person" as const, auth: "key" }] }, says = (o: Out, c: Carry[]) => differs(b as unknown as Blueprint, k, o, c).filter((d) => d.id === "each").map((d) => d.says).join();
  assert.equal(says(N8N, [carry("platforms.xero.rights", "own")]), ""); assert.match(says(N8N, [carry("platforms.xero.rights", "not")]), /one sign-in for everybody/); assert.match(says({ ...N8N, each: { how: "back", says: "" } } as unknown as Out, []), /cannot each sign in/); assert.equal(says({ ...N8N, each: { how: "not", says: "" } } as unknown as Out, [carry("platforms.xero.rights", "own")]), "");
});
test("what is different and what goes along is said without words from the inside, for every agent", () => {
  const bad: string[] = [], names = Object.values(f.names), quoted = (s: string) => names.reduce((x, n) => x.replaceAll(n, ""), s.replace(/“[^”]*”/g, ""));
  for (const { id, b } of f.made) for (const o of [PROJECT, N8N]) { const c = none(b); for (const d of differs(b, k, o, c)) { if (!d.so && d.id !== "each") bad.push(`${id}: ${d.id} has no reason`); if (d.so && technical(quoted(d.so)).length || /undefined/.test(d.says + d.so)) bad.push(`${id}: ${d.says} ${d.so}`); } for (const s of along(b, c.map((x) => ({ ...x, how: "own" as const })))) if (technical(quoted(s)).length || /undefined/.test(s)) bad.push(`${id}: ${s}`); }
  assert.deepEqual(bad, []);
});
test("the page for whoever sets it up is whole, and says what has not been settled", () => {
  const login: Login = { platform: "xero", name: "XERO", where: "the settings", kind: "OAuth 2", whose: "one account", scopes: ["accounting.transactions.read"] } as unknown as Login;
  for (const { id, b } of f.made) for (const o of [PROJECT, N8N]) {
    const p = paper(b, k, o, { carries: none(b), logins: [login], next: [{ says: "Install it", command: "npm install" }] as never }); assert.doesNotMatch(p.text, /undefined|\[object|NaN/, id); assert.ok(p.text.includes("npm install")); assert.ok(p.text.includes("accounting.transactions.read")); assert.match(p.text, /No password or key is in the files or on this page/);
    assert.equal(new Set(p.parts.map((x) => x.id)).size, p.parts.length); for (const t of b.tests) assert.ok(p.text.includes(`“${t.name}”`), `${id}: ${t.name}`); for (const x of p.parts) assert.ok(x.lines.length, `${id}: ${x.id} is empty`);
    assert.equal(p.text.includes("It does nothing that is not on this page."), !b.reach?.length, id);
  }
  assert.match(paper(f.made[0]!.b, k, N8N, { carries: [], logins: [] }).text, /Who hears of it when it fails/);
});
test("how far a place has been tried is said as it is", () => {
  const at = (level: string, on = "2026-12-01", kind = "automation") => proved({ kind, proved: { level, on } } as unknown as Out); assert.equal(at("run", "n8n from npm on this machine"), "What Patchbay writes for this was run there on made-up records."); assert.match(at("run", undefined, "project"), /was run on made-up records, last on 1 December 2026\. Whoever sets it up should play its examples where it is to live/); assert.match(at("run"), /was run there on made-up records, last on 1 December 2026/); assert.match(at("opened"), /but not run/); assert.match(at("described"), /has not been tried there/);
});
/** As the real n8n output says it: src/exports/n8n. */
test("what a place really says of itself is told once, and in words of ours", () => {
  const flow = { id: "chase", title: "Chase", about: "Reminds twice", most: { days: 60 }, steps: [] }, made = f.made.find((m) => tell(m.b, k).some((s) => s.id === "approver") && m.b.tests.length)!.b, b = { ...made, flows: [flow] } as unknown as Blueprint, so = "n8n has no part that keeps this order. Set it up there by hand.";
  const c = [carry("rules.ask", "own", { says: "Asked with n8n's own question", so: "n8n takes a yes from whoever opens the link in the question, and does not say who it was" }), ...["flows.chase", "flows.chase.steps.first", "flows.chase.steps.wait"].map((at) => carry(at, "not", { says: `Flow ${at}`, so })), ...b.tests.map((t) => carry(`tests.${t.name}`, "not", { says: "Written to tests.json", so: "n8n has nowhere to run a test against made-up records" }))];
  const d = differs(b, k, N8N, c); assert.deepEqual(d.filter((x) => x.id !== "each").map((x) => x.id), ["rules.ask", "flows.chase", "tests"]);
  assert.equal(d.find((x) => x.id === "rules.ask")!.so, "n8n takes a yes from whoever opens the link in the question, and does not say who it was."); assert.match(d.find((x) => x.id === "flows.chase")!.so!, /^n8n has no part that keeps this order\. Set it up there by hand/); assert.match(d.find((x) => x.id === "tests")!.so!, /cannot be played there/);
  const p = paper(b, k, N8N, { carries: c, logins: [{ platform: "model", name: "Anthropic", where: "Credentials in n8n.", kind: "anthropicApi", whose: "one for all", scopes: [] }] }), of = (id: string) => p.parts.find((x) => x.id === id)!.lines;
  assert.equal(of("not").length, 3); assert.equal(of("signs")[0], "The model that does its thinking: a sign-in named “Anthropic”. Where: Credentials in n8n. Kind: anthropicApi. One account for everybody."); assert.ok(!of("true").some((l) => /60 days/.test(l))); assert.match(of("try")[0]!, /^Go through its .* by hand in n8n/);
  const has = paper(b, k, PROJECT, { carries: c.map((x) => ({ ...x, how: "own" as const })), logins: [] }).parts.find((x) => x.id === "try")!.lines[0]!; assert.match(has, /^Play its .* there/);
});
