import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Blueprint, Step } from "../../src/blueprint/types.ts";
import type { FlowStep } from "../../src/flows/types.ts";
import { around, change, graph, loose, path, planned, play, print, sound, taken, tell, testFor, whatIf, type Known, type Path } from "../../src/path/index.ts";
import { BROKEN, CASES, large, sample } from "./agents.ts";

const known = (x: { books?: Known["books"]; agents?: Known["agents"] }): Known => ({ ...(x.books ? { books: x.books } : {}), ...(x.agents ? { agents: x.agents } : {}) });
const of = (ask: string): Path => { const x = CASES.find((y) => y.ask === ask)!; return path(x.b, known(x)); };
const at = (p: Path, id: string) => { const s = p.stations.find((x) => x.id === id); assert.ok(s, `${id} is not in ${p.stations.map((x) => x.id).join(", ")}`); return s; };
const from = (p: Path, id: string) => p.lines.filter((l) => l.from === id);

/** Every call, person, wait and stop in the blueprint, walked here in a way of its own: what the path is held to. */
function* parts(b: Blueprint): Generator<{ kind: "call" | "ask" | "wait" | "stop" | "code" | "think" | "run"; at: string; call?: string }> {
  function* steps(all: Step[], where: string): Generator<{ kind: "call" | "stop" | "code"; at: string; call?: string }> { for (const s of all) { const here = `${where}.${s.id}`; if ("call" in s) yield { kind: "call", at: here, call: s.call }; else if ("stop" in s) yield { kind: "stop", at: here }; else if ("code" in s) yield { kind: "code", at: here }; else yield* steps(s.do, `${here}.do`); } }
  for (const t of b.tools ?? []) yield* steps(t.steps, `tools.${t.name}.steps`);
  function* flow(all: FlowStep[], where: string): Generator<{ kind: "call" | "ask" | "wait" | "stop" | "code" | "think" | "run"; at: string; call?: string }> {
    for (const s of all) { const here = `${where}.${s.id}`; if ("do" in s) yield* steps(s.do, `${here}.do`); else if ("think" in s) yield { kind: "think", at: here }; else if ("ask" in s) yield { kind: "ask", at: here }; else if ("wait" in s) yield { kind: "wait", at: here }; else if ("stop" in s) yield { kind: "stop", at: here }; else if ("run" in s) yield { kind: "run", at: here }; else if ("each" in s) yield* flow(s.steps, `${here}.steps`); else if ("together" in s) for (const [i, lane] of s.together.entries()) yield* flow(lane, `${here}.together.${i}`); if (s.undo) yield* steps(s.undo, `${here}.undo`); }
  }
  for (const f of b.flows ?? []) yield* flow(f.steps, `flows.${f.id}.steps`);
}

test("the asks are real ones, from twenty areas or more and every size", () => {
  assert.equal(CASES.length, 30); const all = new Map<string, string>(); for (const f of readdirSync("trials/asks")) { const d = JSON.parse(readFileSync(`trials/asks/${f}`, "utf8")) as { id: string; size: string }[] | { asks: { id: string; size: string }[] }; for (const a of Array.isArray(d) ? d : d.asks) all.set(a.id, a.size); }
  for (const x of CASES) assert.ok(all.has(x.ask), x.ask); assert.ok(new Set(CASES.map((x) => x.ask.split("/")[0])).size >= 20);
});
for (const x of CASES) test(`${x.ask}: all of it is there once, can be reached and comes to an end`, () => {
  const p = path(x.b, known(x)); assert.deepEqual(sound(p), []);
  for (const part of parts(x.b)) {
    const same = p.stations.filter((s) => !s.agent && !(part.kind === "call" && s.id.includes("/") && p.stations.some((y) => y.call === s.call && y.at === s.at && !y.id.includes("/"))) && (part.kind === "call" ? s.call === part.call && (part.at === s.at || part.at.startsWith(`${s.at}.`)) : s.at === part.at && s.kind !== "choose" === (part.kind !== "stop" || !part.at.startsWith("tools.") && !/\.(do|undo)\./.test(part.at))));
    const here = part.kind === "ask" ? same.filter((s) => s.kind === "ask") : same.filter((s) => s.kind !== "ask" || part.kind !== "call"); assert.ok(here.length >= 1, `${part.kind} at ${part.at} is not on the path`); if (part.kind === "call") assert.equal(here.length, 1, `${part.at} is there ${here.length} times`);
  }
  const holds = new Set(p.stations.flatMap((s) => s.holds.map((h) => h.id))); for (const book of x.books ?? []) for (const r of book.rules) assert.ok(holds.has(r.id), `rule ${r.id} is on no station`);
  for (const n of x.b.rules.never ?? []) assert.ok(holds.has(`never.${n}`), n);
  for (const id of new Set((x.b.platforms ?? []).map((y) => y.alias ?? y.id))) assert.ok(p.stations.some((s) => s.platform === id || s.finds?.some((f) => f.platform === id)) || p.loose.some((l) => l.at === `platforms.${id}`), `${id} is neither used nor told of`);
  assert.equal(p.usual.length, p.stations.filter((s) => s.kind === "start").length); assert.ok(p.short.length >= Math.min(2, p.stations.length) && p.short.length <= 7, p.short.join(" "));
  for (const l of loose(p)) assert.ok(l.says && !/undefined|\[object/.test(l.says), l.says);
  const words = tell(p); assert.ok(!/undefined|\[object|NaN|\?\.|\.\./.test(words), words.split("\n").find((y) => /undefined|\[object|NaN|\?\.|\.\./.test(y))); for (const line of print(p, { width: 80 }).split("\n")) assert.ok(line.length <= 120, line);
});
for (const [name, more] of Object.entries(BROKEN)) test(`broken, and still a path: ${name}`, () => { const p = path(sample(more)); assert.deepEqual(sound(p), []); assert.ok(tell(p).length > 20); });

test("the same blueprint gives the same path, and a small change leaves the rest as it was", () => {
  for (const x of CASES) assert.deepEqual(path(x.b, known(x)), path(structuredClone(x.b), known(x)));
  const b = CASES[0]!.b, more = structuredClone(b); more.tools.push({ name: "see_quotes", use: "What was quoted.", input: {}, steps: [{ id: "list", call: "xero.accounting.quotes.list" }] }); const d = change(path(b), path(more)); assert.deepEqual(d.added, ["tools.see_quotes"]); assert.deepEqual(d.gone, []); assert.deepEqual(d.moved, []); assert.deepEqual(d.changed, []);
  const other = structuredClone(b); other.tools[1]!.ask = "never"; const e = change(path(b), path(other)); assert.ok(e.gone.includes("tools.send_quote.steps.make.yes"), JSON.stringify(e)); assert.deepEqual(e.added, []);
});
test("no order is made up where the model decides, and what has to come first is said", () => {
  const p = of("logistics-and-ports/harbour-berths"); for (const s of p.stations.filter((y) => y.in === "think" && y.kind !== "ask")) { assert.equal(s.by, "free"); assert.ok(p.lines.some((l) => l.from === "think" && l.free && (l.to === s.id || p.lines.some((m) => m.from === l.to && m.to === s.id)) || l.to === s.id), s.id); }
  assert.deepEqual(at(p, "tools.take_fee").after?.map((a) => [a.station, a.kind]), [["tools.find_berth", "rule"]]);
});
test("who is asked stands in front of what is done, with the amount that calls for it", () => {
  const p = path(CASES[0]!.b), yes = at(p, "tools.send_quote.steps.make.yes"); assert.equal(yes.who, "the person asking"); assert.ok(p.lines.some((l) => l.to === yes.id && l.when === "over 500 GBP"), JSON.stringify(p.lines.filter((l) => l.to === yes.id))); assert.ok(p.lines.some((l) => l.to === "tools.send_quote.steps.make" && l.when === "otherwise")); assert.deepEqual(from(p, yes.id).map((l) => l.kind).sort(), ["late", "no", "usual"]);
  const h = of("farming-and-food/medicine-book"); assert.equal(at(h, "tools.write_down.rule.MED-02").who, "the vet team"); assert.ok(from(h, "tools.write_down.rule.MED-02").some((l) => l.kind === "late")); assert.ok(from(h, "tools.mark_sold").some((l) => l.kind === "refused"));
});
test("every way out is there, and one nobody dealt with is said and ends badly", () => {
  const p = of("tax-and-audit/reverse-charge-sort"), ask = "flows.invoice.steps.ask_again"; const no = from(p, ask).find((l) => l.kind === "no")!, late = from(p, ask).find((l) => l.kind === "late")!; assert.equal(no.to, "flows.invoice.stuck"); assert.ok(p.loose.some((l) => l.line === no.id)); assert.equal(at(p, late.to).bad, true);
  const says = loose(p).map((l) => l.says).join("\n"); assert.match(says, /answer to "Asks for a new one" is no/); assert.match(says, /"Asks for a new one" waits for ever/); assert.match(says, /what happens when "Reads the invoice" finds nothing/);
  for (const s of p.stations.filter((y) => y.call)) assert.ok(from(p, s.id).some((l) => l.kind === "failed"), `${s.id} cannot fail`);
  const quiet = of("shops-and-ecommerce/rental-returns"); assert.equal(from(quiet, "flows.return.steps.back").find((l) => l.kind === "late")?.to, "flows.return.steps.chase"); assert.ok(from(quiet, "flows.return.steps.give").some((l) => l.kind === "failed" && l.to === "flows.return.steps.label.undo.void"), JSON.stringify(from(quiet, "flows.return.steps.give"))); assert.ok(from(quiet, "flows.return.steps.label.undo.void").some((l) => l.to === "flows.return.stuck"));
});
test("a test is read as the way it should go, and with one thing different", () => {
  const b = CASES[0]!.b, p = path(b), yes = planned(p, b.tests[0]!), no = planned(p, b.tests[1]!), ids = (x: typeof yes) => x.beats.map((y) => y.station);
  assert.equal(yes.planned, true); assert.ok(ids(yes).includes("tools.send_quote.steps.send")); assert.equal(ids(yes).at(-1), "end"); assert.ok(no.beats.some((y) => y.station === "tools.send_quote.steps.make.yes" && y.state === "refused"), JSON.stringify(ids(no))); assert.ok(!ids(no).includes("tools.send_quote.steps.make"));
  for (const x of [yes, no]) for (const beat of x.beats) for (const l of beat.lines) assert.ok(p.lines.some((m) => m.id === l), l);
  const down = whatIf(b, b.tests[0]!, { platform: "xero", does: "is down" }); assert.deepEqual(down.weather, [{ platform: "xero", does: "is down" }]); const beats = planned(p, b.tests[0]!, { platform: "xero", does: "is down" }).beats; assert.ok(beats.some((y) => y.state === "failed" && y.station === "tools.send_quote.steps.make"));
  assert.equal(whatIf(b, b.tests[0]!, { station: "tools.send_quote.steps.make.yes", answer: "nobody" }).approve, "wait"); assert.equal(b.tests[0]!.approve, undefined);
});
test("a way never gone can be made into a test", () => {
  const b = CASES[0]!.b, p = path(b), t = taken(p, [], b.tests), id = p.lines.find((l) => l.kind === "late")!.id; assert.ok(t.never.includes(id)); const made = testFor(p, id, b)!; assert.equal(made.approve, "wait"); assert.ok(!taken(p, [], [...b.tests, made]).never.includes(id));
  // Every test that is made goes the way it was made for. Where nothing can make it happen in a test there is none.
  let made_ = 0; for (const x of CASES) { const k = known(x), q = path(x.b, k); for (const l of q.lines) { const y = testFor(q, l.id, x.b, k); if (!y) continue; made_++; assert.ok(y.name && y.then.length, l.id); assert.ok(planned(q, y).beats.some((m) => m.lines.includes(l.id)), `${x.b.name} ${l.id}`); } } assert.ok(made_ > 200, `${made_}`);
});
test("something handed over, time that is counted, and a step that says what comes next", () => {
  const flow = { id: "keys", title: "Keys", about: "", starts: [], input: { key: { type: "text", about: "Key" } }, stuck: { group: "facilities" }, clocks: { law: { about: "Time to reply", lasts: "20 working days", out: { go: "late" } } }, steps: [
    { id: "begin", title: "Starts counting", clock: "law", set: "start" }, { id: "give", title: "Passes the key on", hand: "input.key", to: { group: "night porters" }, say: "Have you got {input.key}?", within: "1 day", late: { stop: "Nobody took it" }, no: { go: "late" }, then: "fine" },
    { id: "late", title: "Says it is late", wait: { for: "1 day" }, then: "end" }, { id: "pick", title: "Which", choose: [{ when: "input.key = 1", go: "end" }], else: "fine" }, { id: "fine", title: "All is well", run: "keys", ends: true }] };
  const p = path(sample({ flows: [flow] } as never)), at = (s: string) => p.stations.find((x) => x.at.endsWith(`steps.${s}`))!, to = (s: string, kind?: string) => from(p, at(s).id).filter((l) => !kind || l.kind === kind).map((l) => l.to); assert.deepEqual(sound(p), ["flows.keys.steps.pick cannot be reached"]); assert.ok(loose(p).some((l) => l.says === 'Nothing leads to "Which"'));
  assert.ok(to("begin", "late").includes(at("late").id)); assert.match(at("begin").says!, /20 working days/); const give = p.stations.filter((x) => x.at.startsWith("flows.keys.steps.give")); assert.ok(give.some((x) => x.kind === "ask") && give.some((x) => x.holds.some((h) => h.id === "hand")));
  assert.ok(p.lines.some((l) => l.from.includes("steps.give") && l.to === at("fine").id)); assert.ok(p.lines.some((l) => l.from.includes("steps.give") && l.kind === "no" && l.to === at("late").id)); assert.ok(!to("late").includes(at("pick").id), "it goes to the end"); assert.ok(to("pick").length === 2 && !loose(p).some((l) => /called "end"/.test(l.says))); assert.match(at("fine").says!, /waits for it to end/);
});
test("two hundred stations in a few hundredths of a second", () => { const b = large(240), t = process.cpuUsage(), p = path(b), used = process.cpuUsage(t); const ms = (used.user + used.system) / 1000; assert.ok(p.stations.length > 240); assert.deepEqual(sound(p), []); assert.ok(ms < 400, `${ms.toFixed(0)} ms`); });
test("what is inside a thing is inside it, and around it is found", () => { const p = of("finance/group-close"), g = graph(p); assert.deepEqual(around(g, "flows.close.steps.trial"), ["flows.close.steps.xero", "flows.close.steps.balances", "flows.close"]); });
test("a value never comes from the station that takes it", () => {
  for (const c of CASES) { const p = path(c.b, known(c)); for (const t of c.b.tests) for (const x of planned(p, t).beats) for (const [what, from] of Object.entries(x.from ?? {})) assert.notEqual(from, x.station, `${c.b.name}, ${t.name}: ${what}`); }
  // The same call made twice, with what it gave the first time: the value is still from the one that found it.
  const p = path(CASES[0]!.b), [a, b] = p.stations.filter((s) => s.platform), step = (n: number, s: typeof a & {}, send?: unknown) => ({ n, kind: "call", step: s.at, name: s.title, platform: s.platform, call: s.call, at: `2026-12-24T09:00:0${n}Z`, ms: 5, state: "done", ...(send ? { send } : {}), got: { ref: "Q-2041" } });
  const beats = play(p, { id: "r", agent: p.agent, began: "2026-12-24T09:00:00Z", start: { on: "message", says: "Chase Q-2041" }, steps: [step(1, a!), step(2, b!, { ref: "Q-2041" }), step(3, b!, { ref: "Q-2041" })] } as unknown as Parameters<typeof play>[1]).beats.filter((x) => x.station === b!.id && x.from);
  assert.ok(beats.length >= 1); for (const x of beats) assert.deepEqual(x.from, { ref: a!.id });
});
test("a planned case does not go round and round", () => {
  for (const c of CASES) { const known = { ...(c.books ? { books: c.books } : {}), ...(c.agents ? { agents: c.agents } : {}) }, p = path(c.b, known); for (const t of [{ name: "It ends", then: [] }, ...c.b.tests]) { const times = new Map<string, number>(); for (const b of planned(p, t as never).beats) times.set(b.station, (times.get(b.station) ?? 0) + 1); assert.ok(Math.max(...times.values()) <= 6, `${c.b.name}: ${JSON.stringify([...times].filter(([, n]) => n > 6))}`); } }
});
test("a rule that what is sent already settles is not drawn, or is drawn as holding every time", () => {
  const book = { patchbay: 1, name: "house", title: "House", about: "", rules: [{ id: "H-1", says: "Payments over 500 need finance.", on: "stripe.payouts.create", when: "amount > 500", then: { do: "ask", who: { group: "finance" } } }] }, make = (amount: unknown) => path({ ...CASES[0]!.b, name: "x", platforms: [{ id: "stripe" }], tools: [{ name: "pay", use: "Pays", input: { amount: { type: "number" } }, steps: [{ call: "stripe.payouts.create", with: { amount } }] }], flows: [], knowledge: [], tests: [], rules: { ask: { money: "never" }, books: ["house"] } } as never, { books: [book] } as never), holds = (p: ReturnType<typeof make>) => p.stations.some((s) => s.holds.some((h) => h.id.includes("H-1"))), asks = (p: ReturnType<typeof make>) => p.lines.filter((l) => p.stations.find((s) => s.id === l.to)?.kind === "ask");
  assert.ok(holds(make("= input.amount"))); assert.ok(asks(make("= input.amount")).some((l) => l.when), "it depends on the amount"); assert.ok(!holds(make(100)) && !asks(make(100)).length); const sure = make(900); assert.ok(holds(sure)); assert.ok(asks(sure).length && asks(sure).every((l) => !l.when?.includes("500")), JSON.stringify(asks(sure)));
});
test("a flow says how it is started: by the model by its name, by itself, after the model read what came, and from another flow", () => {
  const f = (id: string, more: object) => ({ id, title: id, about: "", starts: [], input: { key: { type: "text", about: "Key", required: true } }, stuck: "person", steps: [{ id: "end_it", title: "End", stop: "Done" }], ...more });
  const b = { ...sample({}), flows: [
    f("chase", { starts: [{ on: "message" }, { on: "event", platform: "jira", event: "issue.created", do: "Chase it", input: { key: "= event.issue.key" } }] }),
    f("sort", { starts: [{ on: "schedule", cron: "0 9 * * 1", zone: "UTC", do: "Sort what is new" }] }),
    f("both", { steps: [{ id: "go", title: "Go", run: "sort", with: { key: "= input.key" } }] }) ] } as unknown as Blueprint;
  const p = path(b), to = (id: string) => p.lines.filter((l) => l.from === id).map((l) => l.to);
  assert.match(at(p, "flows.chase").begun!, /^The model starts it, by its name chase, .*\. It starts by itself: .* in Jira$/);
  assert.match(at(p, "flows.sort").begun!, /Mondays at 09:00: the model reads what came, and starts it\. The flow "both" starts it as well$/);
  assert.deepEqual(to("flows.sort.starts.0"), ["think"]); assert.ok(!to("flows.chase.starts.1").includes("think"));
  assert.match(print(p), /The model starts it, by its name both/); assert.match(tell(p), /It starts by itself/);
});
