// Three things a person must not be told wrongly: a date taken for a card number, a limit that people moved, and an ordinary word taken for a
// product. The store for bicycles and what stands in its files are invented.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { Catalogue } from "../../src/catalogue/index.ts";
import { givenOf } from "../../src/learn/give.ts";
import { hide } from "../../src/learn/hide.ts";
import { asProduct } from "../../src/learn/index.ts";
import type { Claim } from "../../src/learn/patterns.ts";
import { against, changed, joined, ordered, stood, wins, type Proof } from "../../src/learn/prove.ts";
import type { Case, Opened, Sheet, Source } from "../../src/learn/types.ts";

const kept = (words: string, asked?: string) => hide([{ on: "2026-06-15", document: / \| /.test(words), lines: [...(asked ? [{ words: asked, who: "staff" as const }] : []), { words, who: asked ? "customer" as const : "staff" as const }] }])[0]!.lines.at(-1)!.words;
test("a date, an amount and a reference are never a card, an account or a phone number, whatever stands near", () => {
  for (const s of ["Greeting cards | 32.50 | 2026-03-04", "Gift cards | 250 | TR-4417 | 2026-03-04", "Birthday cards, 1200 of them, due 12/03/2026", "Account opened 2026-03-04, first bill 1250.00", "We tried the phone on 2026-03-04 about WHL-20260304", "The card was charged 45.00 GBP on 2026-03-04", "Place cards 500, wanted by 15 March 2026"]) assert.equal(kept(s), s);
});
test("a card, its end and its three figures are taken out as before, and the date beside them stays", () => {
  for (const [s, gone] of [["The card number is 4111 1111 1111 1111", /1111/], ["It is the card ending 4417", /4417/], ["The last four are 2210", /2210/], ["Paid with visa 4417", /4417/], ["Card | 4417", /4417/], ["The security code is 311", /311/]] as const) assert.doesNotMatch(kept(s), gone, s);
  assert.doesNotMatch(kept("4417", "What are the last four digits of the card?"), /4417/); const both = kept("The card ending 4417 was charged on 2026-03-04"); assert.doesNotMatch(both, /4417/); assert.match(both, /2026-03-04/);
  assert.doesNotMatch(kept("Ring me on 0171 496 0912 after 2026-03-04"), /496/);
});

const SHEET: Sheet = { wanted: [{ id: "collect", says: "Take a bicycle out" }], steps: [], ends: [{ id: "free", says: "No charge" }, { id: "day_more", says: "A day more is charged" }], facts: { nights: { type: "whole", about: "Nights it stood here" }, member: { type: "yes/no", about: "Whether they are a member" } } };
const LINE = "Then that is settled between us.", RULE = "Over 3 nights a day more is charged.", SOURCES: Source[] = [{ id: "doc-1", file: "stand.md", title: "The stand", kind: "policy", state: "read" }];
const one = (i: number, nights: number, end: string, member = false): Case => ({ id: `c${i}`, source: `call-${i}`, wanted: "collect", facts: { nights, member }, did: [], end, endAt: { source: `call-${i}`, at: "9", words: LINE, who: "staff" }, held: false });
const proof = (cases: Case[]): Proof => ({ sheet: SHEET, cases, texts: new Map<string, Opened>([...cases.map((c): [string, Opened] => [c.source, { source: c.source, lines: [{ at: "9", kind: "turn", who: "staff", words: LINE }] }]), ["doc-1", { source: "doc-1", lines: [{ at: "line 2", kind: "item", words: RULE }] }]]), sources: SOURCES, said: {} });
const paper: Claim = { kind: "rule", says: RULE, when: "nights > 3", then: { end: "day_more" }, written: [{ source: "doc-1", at: "line 2", words: RULE }], done: [], offered: true };
const seen = (says: string, when: string, end: string): Claim => ({ kind: "rule", says, when, then: { end }, written: [], done: [], offered: true });
const through = (claims: Claim[], cases: Case[]) => { const p = proof(cases), all = wins(against(ordered(joined(changed(claims.flatMap((c) => stood(c, p) ?? []), p), p), p), p), p).all; return { all, found: givenOf(all, { sheet: SHEET, title: "The stand", sources: SOURCES, had: [] }) }; };
const nights = [[1, "free"], [2, "free"], [3, "free"], [4, "free"], [5, "free"], [4, "free"], [5, "free"], [6, "day_more"], [7, "day_more"], [8, "day_more"], [9, "day_more"]] as const;

test("a limit that people moved is a disagreement with both numbers, and a person chooses", () => {
  const { found } = through([paper, seen("A day more is charged only after 5 nights.", "nights > 5", "day_more")], nights.map(([n, end], i) => one(i, n, end)));
  assert.equal(found.length, 1); const f = found[0]!; assert.equal(f.stands, "not followed"); assert.deepEqual(f.count, { kept: 4, of: 8 }); assert.match(f.ask!.says, /3 nights.*4 of 8 cases.*5 nights/); assert.deepEqual(f.ask!.choices.map((c) => c.gives.rule?.when), ["nights > 5", "nights > 3"]); assert.equal(f.otherwise.length, 4);
});
test("no wider rule hides the cases between the two numbers", () => {
  // Nearly everybody who is no member goes free, so the cases between 3 and 5 nights could be put down to that.
  const cases = [...nights.map(([n, end], i) => one(i, n, end)), ...Array.from({ length: 20 }, (_, i) => one(20 + i, 1 + (i % 3), "free")), ...Array.from({ length: 4 }, (_, i) => one(50 + i, 7 + i, "day_more", true))];
  const { found } = through([paper, seen("Who is no member pays nothing.", "not member", "free"), seen("A day more is charged only after 5 nights.", "nights >= 6", "day_more")], cases), f = found.find((x) => x.written.length)!;
  assert.equal(f.stands, "not followed"); assert.deepEqual(f.count, { kept: 8, of: 12 }); assert.equal(f.ask!.choices.length, 2);
});
test("one odd case moves no limit, and the same number in other signs is the same limit", () => {
  const odd = through([paper, seen("Only after 4 nights.", "nights > 4", "day_more")], [[1, "free"], [2, "free"], [4, "free"], [5, "day_more"], [6, "day_more"], [7, "day_more"], [8, "day_more"]].map(([n, end], i) => one(i, n as number, end as string))); assert.notEqual(odd.found.find((x) => x.written.length)!.stands, "not followed");
  const same = through([paper, seen("From the fourth night a day more is charged.", "nights >= 4", "day_more")], nights.filter(([n]) => n < 4 || n > 5).map(([n, end], i) => one(i, n, end))); assert.equal(same.found.length, 1); assert.equal(same.found[0]!.stands, "agreed");
});

test("an ordinary word is a product only with a second sign", () => {
  for (const [name, s] of [["Unit", "Come to Unit 6, Cobbler's Yard."], ["Unit", "It is in Unit 6 at the back."], ["monday.com", "Ros is in on Monday."], ["monday.com", "In Monday morning's post"], ["Front", "Ask at the Front desk."], ["Square", "The shop is in Square Lane."], ["Bill", "Bill is in from ten."]] as const) assert.equal(asProduct(name, s), false, s);
  for (const [name, s] of [["monday.com", "Jobs are kept on monday.com."], ["Front", "Letters are answered in Front."], ["Front", "Open the Front inbox first."], ["Harvest", "Hours are logged in Harvest, by Friday."]] as const) assert.equal(asProduct(name, s), true, s);
  // Which names are ordinary words is asked of the catalogue: those it does not take for a product in small letters.
  const c = new Catalogue(join(import.meta.dirname, "../../catalogue")); assert.equal(c.named("so unit thing").length, 0); assert.ok(c.named("so xero thing").length);
});
