// What a reader offers is a finding in the end, or is told with why not. The store for bicycles here is invented.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Catalogue } from "../../src/catalogue/index.ts";
import { Mistake, type Here } from "../../src/cli/types.ts";
import { putRight } from "../../src/learn/ask.ts";
import { undoubled, unsaid } from "../../src/learn/cases.ts";
import { commands } from "../../src/learn/commands.ts";
import { keptOf, untakenOf } from "../../src/learn/give.ts";
import { begin, broughtFor, byHand, Learner, Moved, type Who } from "../../src/learn/index.ts";
import { renamed } from "../../src/learn/judge.ts";
import type { Claim } from "../../src/learn/patterns.ts";
import { doubtOf, stood, wins, type Proof } from "../../src/learn/prove.ts";
import type { Asked, Case, Reader, Sheet, Untaken } from "../../src/learn/types.ts";
import { bytes, CALLS, files } from "./firm.ts";

const SHEET: Sheet = { wanted: [{ id: "collect", says: "Take a bicycle out" }], steps: [{ id: "calls_owner", says: "Calls the owner" }], ends: [{ id: "free", says: "No charge" }, { id: "day_more", says: "A day more" }, { id: "not_settled", says: "Nothing was settled" }], facts: { nights: { type: "whole", about: "Nights it stood here" }, bent_wheel: { type: "yes/no", about: "The wheel is bent" }, member: { type: "yes/no", about: "Whether they are a member" } } };
const LINE = "Then that is settled between us.";
const one = (i: number, facts: Case["facts"], end: string, more: Partial<Case> = {}): Case => ({ id: `c${i}`, source: `call-${i}`, wanted: "collect", facts, did: [], end, endAt: { source: `call-${i}`, at: "9", words: LINE, who: "staff" }, held: false, ...more });
const proof = (cases: Case[], sheet = SHEET): Proof => ({ sheet, cases, texts: new Map(cases.map((c) => [c.source, { source: c.source, lines: [{ at: "9", kind: "turn", who: "staff", words: LINE }] }])) as Proof["texts"], sources: [], said: {} });
const offer = (says: string, when: string | undefined, end: string): Claim => ({ kind: "rule", says, ...(when ? { when } : {}), then: { end }, written: [], done: [], offered: true });

test("what is only ever said where it is so is no where nobody spoke of it, and the case says that it was taken", () => {
  const cases = unsaid([...Array.from({ length: 6 }, (_, i) => one(i, { nights: i, member: i % 2 === 0 }, "free")), one(6, { nights: 1, bent_wheel: true }, "not_settled"), one(7, { nights: 2, bent_wheel: true }, "day_more")], SHEET);
  assert.equal(cases[0]!.facts.bent_wheel, false); assert.deepEqual(cases[0]!.unsaid, ["bent_wheel"]); assert.equal(cases[6]!.facts.bent_wheel, true); assert.equal(cases[6]!.facts.member, undefined, "asked about and heard no to: not known here");
  const c = offer("Nothing is charged for a sound bicycle.", "not bent_wheel", "free"), s = stood(c, proof(cases))!; assert.equal(s.count!.of, 6); assert.equal(s.count!.kept, 6); assert.match(s.notes.join(), /In 6 of its 6 cases nobody spoke of this, and it was taken as no: the wheel is bent/);
  assert.equal(unsaid([one(0, { bent_wheel: false }, "free", { row: true })], SHEET)[0]!.unsaid, undefined);
});

test("a heading of a list and the reader's own name for it are one fact", () => {
  const cols: Sheet = { wanted: [{ id: "swap", says: "Swap" }, { id: "refund", says: "Refund" }], steps: [], ends: [], facts: { frame: { type: "choice", about: "Frame", choices: ["Steel", "Alloy"] }, fee_asked: { type: "money", about: "Fee asked", currency: "GBP" } } };
  const got = undoubled({ ...SHEET, facts: { ...SHEET.facts, material: { type: "choice", about: "What it is made of", choices: ["steel", "alloy"] }, request: { type: "choice", about: "What is wanted", choices: ["swap", "refund"] }, asked_fee: { type: "money", about: "How much they want", currency: "GBP" } } }, cols);
  assert.deepEqual(Object.keys(got.facts), Object.keys(SHEET.facts)); assert.deepEqual(got.same, { material: "frame", request: "wanted", asked_fee: "fee_asked" });
  assert.equal(renamed('request == "swap" and asked_fee > 20 GBP', got), 'wanted == "swap" and fee_asked > 20 GBP');
});

test("what cannot be taken says why, in words that help to put it right", () => {
  const cases = Array.from({ length: 10 }, (_, i) => one(i, { nights: i }, i < 4 ? "free" : "day_more")), p = proof(cases);
  assert.match(doubtOf(offer("a", "nights >= 0", "free"), p)!, /it went so in 4 of 10 cases/); assert.match(doubtOf(offer("b", "bent_wheel", "free"), p)!, /no case says enough to try it: bent_wheel is not known/);
  assert.match(doubtOf(offer("c", "nights > 40", "free"), p)!, /there is no case it speaks of/); assert.equal(doubtOf(offer("d", "nights < 4", "free"), p), undefined);
  assert.match(doubtOf({ ...offer("e", undefined, "free"), written: [{ source: "doc-1", at: "2", words: "Nobody wrote this." }] }, p)!, /do not stand/);
});

test("where two rules speak of the same cases, the one that wins comes first, and where neither does a person is asked", () => {
  const cases = Array.from({ length: 24 }, (_, i) => { const nights = i % 6, bent = i % 4 === 0; return one(i, { nights, bent_wheel: bent }, bent ? "day_more" : nights > 1 ? "free" : "not_settled"); }), p = proof(cases);
  const a = stood(offer("After the first night nothing is charged.", "nights > 1", "free"), p), b = stood(offer("A bent wheel costs a day more.", "bent_wheel", "day_more"), p)!; assert.ok(b); const all = [a, b].filter((x) => !!x), w = wins(all, p); assert.equal(w.torn.length, 0);
  const lost = w.all.find((s) => s.claim.says.startsWith("After"))!; assert.equal(lost.after![0]!.by.claim.says, b.claim.says); assert.equal(lost.count!.kept, lost.count!.of, "the cases that went the other way are not held against it");
  const even = cases.map((c, i) => (c.facts.bent_wheel && (c.facts.nights as number) > 1 && i % 8 ? { ...c, end: "free" } : c)), q = proof(even), t = wins([stood({ ...offer("x", "nights > 1", "free"), held: "h" }, q)!, stood({ ...offer("y", "bent_wheel", "day_more"), held: "h" }, q)!].map((s) => ({ ...s, claim: { ...s.claim, held: undefined } as Claim })), q); assert.equal(t.torn.length, 1);
});

test("a list shows how a matter ended and not what was done on the way", () => {
  const rows = Array.from({ length: 8 }, (_, i) => one(i, { nights: i }, "free", { row: true })), texts: Proof["texts"] = new Map([["doc-1", { source: "doc-1", lines: [{ at: "3", kind: "text", words: "The owner is called the day after." }] }]]) as Proof["texts"];
  const s = stood({ kind: "step", says: "The owner is called.", then: { step: "calls_owner" }, written: [{ source: "doc-1", at: "3", words: "The owner is called the day after." }], done: [], offered: true }, { ...proof(rows), texts })!;
  assert.equal(s.stands, "written only"); assert.equal(s.count, undefined); assert.match(s.notes.join(), /cannot show whether this is kept to/);
});

test("the heading of a list is nobody's name, and the names under it are still taken out", async () => {
  const root = mkdtempSync(join(tmpdir(), "offered-")); begin(root, { name: "list" }); const l = new Learner(root, "list", { catalogue: new Catalogue() });
  await l.add("list.csv", bytes(`Ref,Customer,Colleague,Nights,Outcome\n${Array.from({ length: 20 }, (_, i) => `B-${i},${["Marta Quillow", "Henrik Osterby", "Aoife Brannock"][i % 3]},Priya,${i % 6},${i % 6 > 2 ? "Charged" : "Free"}`).join("\n")}\n`)); await l.read({ by: "patterns", name: "plain" });
  const lines = l.shelf.text(l.shelf.now().sources[0]!.id)!.lines; assert.match(lines[0]!.words, /Customer.*Colleague.*Nights/); assert.ok(!/Quillow|Osterby|Brannock|Priya/.test(JSON.stringify(lines)));
});

test("the reader hands in several pieces at once, and a quote that does not stand is sent back with the rest kept", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "offered-"))); mkdirSync(join(root, "agents")); begin(root, { name: "desk" }); const l = new Learner(root, "desk", { catalogue: new Catalogue() }); for (const f of files(CALLS.slice(0, 8))) await l.add(f.name, bytes(f.text));
  const here = { root, catalogue: new Catalogue(), caller: "coding agent", tell() {}, note() {}, signal: new AbortController().signal } as unknown as Here, run = (n: string, g: object) => commands.find((c) => c.name === n)!.run({ name: "desk", ...g } as never, here), who: Who = byHand(); await l.read(who);
  const sheet = l.shelf.work()[0]!; await run("learn give", { id: sheet.id, answer: JSON.stringify({ title: "Refunds", job: "Pays money back.", wanted: [{ id: "refund", says: "Money back" }], steps: [{ id: "asks_date", says: "Asks when", platform: null }], ends: [{ id: "refunded", says: "Refunded" }, { id: "turned_down", says: "Turned down" }], facts: [{ name: "days_since", type: "whole", about: "Days since it came", choices: [], currency: null }] }) });
  // The document is one piece; the calls ask the same and come together.
  const doc = l.shelf.work().find((w) => w.part === "Reading documents")!; await assert.rejects(async () => run("learn give", { id: doc.id, answer: JSON.stringify({ found: [{ kind: "manner", says: "Be kind.", quotes: [{ at: "9", words: "Always be ever so kind." }], when: null, end: null, step: null, not: false, does: null, who: null, within: null, ask: null, platform: null }] }) }), (e: unknown) => e instanceof Mistake && /does not stand at 9/.test(e.message)); await run("learn give", { id: doc.id, answer: '{"found":[]}' });
  const out = await run("learn work", {}), some = (out as { data: { pieces: { id: string; text: string }[] } }).data.pieces; assert.equal(some.length, 5);
  const call = (t: string, words?: string) => { const m = [...t.matchAll(/^\[([^\]]+)\] staff: (.*)$/gm)].at(-1)!; return { wanted: "refund", facts: [], did: [], end: "refunded", end_at: m[1], end_words: words ?? m[2], why_at: null, why_words: null, aside: null, answers: [] }; };
  writeFileSync(join(l.shelf.dir, "answers-1.json"), JSON.stringify(Object.fromEntries(some.map((p, i) => [p.id, call(p.text, i ? undefined : "Nobody ever said this.")])))); await assert.rejects(async () => run("learn give", { id: "all", file: "learn/.readings/desk/answers-1.json" }), (e: unknown) => e instanceof Mistake && /4 pieces taken/.test(e.message) && e.message.includes(some[0]!.id));
  assert.equal(l.shelf.work().length, 4); for (const file of ["learn/.readings/desk/reading.json", join(tmpdir(), "elsewhere.json")]) await assert.rejects(async () => run("learn give", { id: "all", file }), Mistake);
});

test("what comes back is mended, stood by or taken back, and each of them is told", async () => {
  const cases = Array.from({ length: 10 }, (_, i) => one(i, { nights: i }, i < 4 ? "free" : "day_more")), p = proof(cases), doubt = (c: Claim) => doubtOf(c, p), none = { says: null, when: null, end: null, step: null, not: false, at: null, words: null, why: null }; let read = "";
  const all = [offer("Up to five nights are free.", "nights <= 5", "free"), offer("Most are free.", "nights < 7", "free"), offer("All are free.", "nights >= 0", "free"), offer("Forty nights are free.", "nights > 40", "free"), offer("Never told.", "nights > 50", "free"), { ...offer("Free for a day.", undefined, "free"), wrong: 'its condition “day < 2” cannot be used: there is nothing called day' }].map((claim) => ({ claim, why: doubt(claim) ?? "none" }));
  const r = { by: "by hand", name: "x", used: () => [], ask: async (a: Asked) => { read = a.text; return { again: [{ ...none, n: 1, do: "mend", says: "Up to three nights are free.", when: "nights <= 3" }, { ...none, n: 2, do: "stand" }, { ...none, n: 3, do: "leave", why: "Too wide." }, { ...none, n: 4, do: "stand" }, { ...none, n: 6, do: "mend", when: "nights < 2" }] }; } } as unknown as Reader;
  const got = await putRight(r, SHEET, all, cases, doubt); assert.match(read, /went so in 4 of 6 cases/); assert.match(read, /went otherwise:\n  - collect; nights 4/); assert.match(read, /nothing called day/);
  assert.deepEqual(got.claims.map((c) => [c.says, c.when, !!c.held, !!c.wrong]), [["Up to three nights are free.", "nights <= 3", false, false], ["Most are free.", "nights < 7", true, false], ["Free for a day.", "nights < 2", false, false]]);
  assert.deepEqual(got.untaken.map((u) => [u.claim.says, u.by]), [["All are free.", "reader"], ["Forty nights are free.", "code"], ["Never told.", "code"]]); assert.ok(got.untaken.every((u) => u.why)); assert.equal(stood(got.claims[1]!, p)!.count!.of, 7, "what is stood by is a finding, with its cases for and against");
});

test("what was not taken can be taken in all the same: once in the agent, never among the findings, and it can be taken back", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "offered-"))); mkdirSync(join(root, "agents")); begin(root, { name: "desk", title: "Bicycle store" }); const l = new Learner(root, "desk", { catalogue: new Catalogue() }), told = { sheet: SHEET, title: "Bicycle store", cases: Array.from({ length: 10 }, (_, i) => one(i, { nights: i }, i < 4 ? "free" : "day_more")), above: 7 };
  const refused = [{ claim: offer("All are free.", "nights >= 0", "free"), why: "it went so in 4 of 10 cases", by: "code" as const }, { claim: { ...offer("Be patient about old locks.", undefined, "free"), wrong: "x" }, why: "x", by: "reader" as const }], made = untakenOf(refused, { ...told, had: [] }), [a, b] = made as [Untaken, Untaken];
  assert.deepEqual([a.id, a.kind, a.count, a.done!.length, a.otherwise!.length, a.gives!.rule!.id, a.gives!.rule!.when], ["untaken-all-are-free", "rule", { kept: 4, of: 10 }, 4, 6, "BIC-08", "nights >= 0"]); assert.deepEqual([b.kind, b.gives, b.count], ["manner", {}, undefined], "no condition that can be read: a sentence, and no rule that would hold always");
  const r = l.shelf.made(); l.shelf.keep({ ...r, state: "done", sheet: SHEET, untaken: [...made, { says: "Old.", why: "y", by: "code" }] }); const from = l.shelf.revision, first = l.shelf.decide({ untaken: { [a.id!]: { is: "kept" } } }, from);
  assert.throws(() => l.shelf.decide({ untaken: { [a.id!]: { is: "left out" } } }, from), (e: unknown) => e instanceof Moved && e.clash.both.join() === `untaken.${a.id}`); for (const bad of [{ nope: { is: "kept" } }, { [a.id!]: { is: "changed" } }]) assert.throws(() => l.shelf.decide({ untaken: bad as never }, first), Mistake);
  const second = l.shelf.decide({ untaken: { [b.id!]: { is: "kept" } } }, first), now = l.shelf.now(); assert.equal(now.found.length, 0); assert.deepEqual(now.untaken!.map((u) => u.decided?.is), ["kept", "kept", undefined]); assert.deepEqual(keptOf(now).map((f) => [f.kind, f.says]), [["rule", "All are free."], ["manner", "Be patient about old locks."]]);
  const twin = { ...keptOf(now)[0]!, id: "found-now" }; assert.equal(keptOf({ ...now, found: [twin] }).filter((f) => f.says === "All are free.").length, 1);
  // Read again and offered no more: what a person took in stays, with its name and its number. What nobody decided on goes.
  assert.deepEqual(untakenOf([], { ...told, had: now.untaken! }).map((u) => u.id), [a.id, b.id]); assert.equal(untakenOf([refused[0]!], { ...told, above: 20, had: now.untaken! })[0]!.gives!.rule!.id, "BIC-08");
  const name = l.agent({ today: "2026-12-25" }), book = readFileSync(join(root, "rules", `${name}.yaml`), "utf8"); assert.match(book, /All are free/); assert.doesNotMatch(book, /old locks/); assert.deepEqual(broughtFor(root, name)!.found.map((f) => f.says), ["Be patient about old locks."]);
  l.shelf.decide({ untaken: { [a.id!]: null } }, second); assert.equal(l.shelf.now().untaken![0]!.decided, undefined);
});
