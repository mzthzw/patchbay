// The compiled JavaScript against the engine it was compiled from, on the same cases.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bookJs, helpersFor } from "../../src/exports/code/js.ts";
import { finder, ready } from "../../src/rules/book.ts";
import type { Place } from "../../src/rules/place.ts";
import type { RuleBook } from "../../src/rules/types.ts";
import { context, type Case } from "../../src/rules/work.ts";
import { openKeeper, type RuleMoment } from "../../src/rules/judge.ts";
import type { Moment, Store } from "../../src/runtime/ports.ts";
import { book, cases, conditions, moment, place, rules as acts } from "./cases.ts";

const rules = conditions.map((when, i) => ({ id: `T-${i}`, says: `t ${i}`, on: "write", when, then: { do: "stop" as const, tell: "no" } }));
const home = { ...book, rules };
/** The same rules where the week is Sunday to Thursday, the clock is behind, and no currency is taken for granted. */
const { currency: _, rates: __, ...bare } = home;
const away = { ...bare, calendar: { zone: "America/New_York", week: "sun-thu", hours: "08:00-12:00", off: ["2026-06-16"] } };

/** What a side answered, in a form that can be laid beside the other. */
const plain = (v: unknown) => (v instanceof Error ? { threw: v.message } : v && typeof v === "object" && "why" in v && "kind" in v ? { unclear: (v as { kind: string }).kind, why: (v as { why: string }).why } : v === undefined ? "undefined" : v);
const attempt = (f: () => unknown) => { try { return f(); } catch (e) { return e; } };

/** Lays the two sides beside each other over every condition and case. `spoil` changes the compiled side first. */
function compare(one: typeof home | typeof away, spoil: (source: string) => string = (s) => s) {
  const source = bookJs(one), helpers = spoil(helpersFor(source, ["openCase"]));
  const made = new Function(`${source}\n${helpers}\nreturn { book, openCase };`)() as { book: { rules: { when(c: unknown): unknown }[] }; openCase(b: unknown, m: unknown, p: unknown): unknown };
  const { ready: r, faults } = ready(one);
  assert.deepEqual(faults, [], "the conditions themselves can be read");
  const count = { yes: 0, no: 0, stuck: 0, threw: 0 }, differ: string[] = [];
  for (const fields of cases) {
    const m = moment(fields), c: Case = { fields, roots: { person: m.person, setting: m.setting, call: m.call }, now: m.now, today: m.today, before: m.before, known: new Map(Object.entries(m.known)) };
    for (const [i, rule] of r.rules.entries()) {
      const cx = context(r.env, c, finder(r, place as Place));
      const c2 = made.openCase(made.book, m, place) as { saw?: object; want: Set<string> };
      cx.saw = {}; c2.saw = {};
      // What was looked at goes in the record of a run, and what must be read first decides which calls are made: both count.
      const all = (v: unknown, x: { saw?: object | undefined; want: Set<string> }) => ({ answer: plain(v), saw: x.saw, reads: [...x.want] });
      const ours = plain(attempt(() => rule.when!(cx))), left = all(ours, cx), right = all(attempt(() => made.book.rules[i]!.when(c2)), c2);
      count[ours === true ? "yes" : ours === false ? "no" : typeof ours === "object" && ours && "threw" in ours ? "threw" : "stuck"]++;
      try { assert.deepEqual(right, left); } catch { differ.push(`${conditions[i]}\n  with ${JSON.stringify(fields).slice(0, 300)}\n  engine   ${JSON.stringify(left)}\n  compiled ${JSON.stringify(right)}`); }
    }
  }
  return { count, differ };
}

test("every condition gives the same answer, compiled or not, and for the same reason where it gives none", () => {
  const sums = { yes: 0, no: 0, stuck: 0, threw: 0 };
  for (const one of [home, away]) {
    const { count, differ } = compare(one);
    assert.equal(differ.length, 0, `${differ.length} differ:\n${differ.slice(0, 12).join("\n")}`);
    for (const k of ["yes", "no", "stuck", "threw"] as const) sums[k] += count[k];
  }
  // A comparison that only ever met one answer, or that only laid one crash beside another, would prove little.
  assert.ok(sums.yes > 500 && sums.no > 500 && sums.stuck > 500, JSON.stringify(sums));
  assert.equal(sums.threw, 0, "nothing crashes on either side");
});

test("the comparison above sees a helper that is a little wrong", () => {
  const wrong: [string, string][] = [
    ["sign === \"<=\" ? n <= 0", "sign === \"<=\" ? n < 0"], ["if (x === false) return false; const y", "const y"],
    ["n < 0n ? -5n : 5n", "0n"], ["y === true ? true : x === false ? y : x", "y"], ["v.kind === \"missing\" ? true : v", "true"],
    ["if (nothing(v)) return f.else !== undefined ? f.else", "if (nothing(v)) return false ? f.else"], ["raw.kind === \"missing\" && f.else !== undefined ? f.else", "false ? f.else"], ["for (let i = path.length; i > 0; i--)", "for (let i = 1; i <= path.length; i++)"],
    ["b = work(b);\n  if (unclear(b)) return b;\n  const n", "if (unclear(b)) return b;\n  const n"], ["d <= from + Math.abs(all)", "d < from + Math.abs(all)"], ["a.length === 10 || b.length === 10", "false"],
    ["own && c.book.currency ? money(n, c.book.currency)", "c.book.currency ? money(n, c.book.currency)"],
  ];
  for (const [was, now] of wrong) {
    let hit = false;
    const { differ } = compare(home, (s) => { hit = s.includes(was); return s.replace(was, () => now); });
    assert.ok(hit, `the library no longer holds ${was}`);
    assert.ok(differ.length > 0, `not seen: ${was} changed to ${now}`);
  }
});

/** A store in memory, holding what limits have used so far. */
function store(used: Record<string, number>): Store {
  const all = new Map(Object.entries(used).map(([k, n]) => [k, { value: { used: n, held: {} } as unknown, version: "0" }]));
  return { async get(k) { return all.get(k); }, async set(k, value) { all.set(k, { value, version: String(Math.random()) }); return "1"; }, async delete(k) { all.delete(k); }, async list(p) { return [...all.keys()].filter((k) => k.startsWith(p)); } };
}
type Judged = { go: string; read?: { key: string; call: string; with: Record<string, unknown>; count?: true }[]; check?: { rules: { id: string }[] }; count?: { key: string; n: number }[] };

/** Judges every case at every place on both sides. `spoil` changes the compiled side first. */
async function judged(spoil: (helpers: string) => string = (h) => h, more: Partial<RuleBook> = {}) {
  const payables: RuleBook = { ...book, rules: acts, ...more }, source = `const books = [];\n${bookJs(payables)}\nbooks.push(book);`;
  const made = new Function(`${source}\n${spoil(helpersFor(source, ["judge"]))}\nreturn (m) => judge(books, m);`)() as (m: unknown) => Judged;
  const suppliers: Record<string, unknown> = { "c-1": { Contacts: [{ IsNew: false, IsSupplier: true }] }, "c-2": { Contacts: [{ IsNew: true }] }, "c-3": { Contacts: [] } };
  const places: Moment["on"][] = [place, { ...place, call: "xero.accounting.payments.create", record: "Payment", effect: "money" }, { ...place, call: "xero.accounting.contacts.get", record: "Contact", effect: "read" }, { tool: "pay_supplier" }, { answer: "The bill for account 60-11-22 is in. We will pay on Friday." }, { answer: "Done." }, { start: true }];
  const yeses = [undefined, [{ rule: "P-01", by: { id: "p-2", name: "Tom Achebe" }, at: "" }, { rule: "P-15", by: { id: "p-2", name: "Tom Achebe" }, at: "" }, { rule: "P-02", by: { id: "p-1", name: "Ines Okafor", email: "ines@hollowbrook.example" }, at: "" }]];
  const outcomes = new Map<string, number>(), differ: string[] = [];
  let n = 0;
  for (const fields of cases) for (const on of places) for (const yes of yeses) for (const used of [0, 9500]) {
    const person = n % 3 ? moment(fields).person : { id: "p-3", name: "Tom Achebe", groups: [] };
    const base = moment(fields), before = n % 2 ? [...base.before, { call: "xero.accounting.invoices.create", given: {}, got: { BankAccount: "60-11-22" }, at: "" }] : base.before;
    const m: RuleMoment = { on, fields: "answer" in on ? {} : fields, person, setting: base.setting, before, today: base.today, now: base.now, agent: "a", conversation: "k 1", ...(yes ? { yes } : {}) };
    n++;
    const key = "rules/limit/payables/P-07/2026-06-15", readings: Record<string, { found: "kept" | "broken" | "unsure"; why: string }> = { "P-13": n % 5 ? { found: "kept", why: "" } : { found: "broken", why: "It names a day" }, "P-20": n % 3 ? { found: "kept", why: "" } : { found: "unsure", why: "It is not said" } };
    const theirs: string[] = [], ours: string[] = [];
    const answer = (call: string, given: Record<string, unknown>) => { const v = suppliers[String(given.ContactID)]; if (!v) throw new Error(`no ${call} for that`); return v; };
    const keeper = openKeeper([payables], { store: store({ [key]: used }), read: async (call, given) => { theirs.push(`${call} ${JSON.stringify(given)}`); return answer(call, given); }, reader: async (ask) => ask.rules.map((r) => ({ rule: r.id, ...readings[r.id]! })) });
    const left = await keeper.judge(m);
    const sofar: { got: Record<string, unknown>; counts: Record<string, number>; readings: Record<string, unknown> } = { got: {}, counts: {}, readings: {} };
    let right: Judged = made({ ...m, ...sofar });
    for (let i = 0; i < 12 && (right.go === "read" || right.go === "check"); i++) {
      // What it still needs goes in as plain data, as it would between two steps of a workflow.
      for (const r of right.read ?? []) if (r.count) sofar.counts[r.key] = r.key === key ? used : 0; else { ours.push(`${r.call} ${JSON.stringify(r.with)}`); try { sofar.got[r.key] = { is: answer(r.call, r.with) }; } catch (e) { sofar.got[r.key] = { unread: (e as Error).message }; } }
      for (const r of right.check?.rules ?? []) sofar.readings[r.id] = readings[r.id];
      right = made(JSON.parse(JSON.stringify({ ...m, ...sofar })));
    }
    const { count, ...verdict } = right;
    for (const r of left.rulings) outcomes.set(`${r.outcome}${r.unclear ? ", unclear" : ""}`, (outcomes.get(`${r.outcome}${r.unclear ? ", unclear" : ""}`) ?? 0) + 1);
    if (count) assert.ok(count.every((x) => x.n >= 0));
    try { assert.deepEqual({ verdict: JSON.parse(JSON.stringify(verdict)), reads: ours.sort() }, { verdict: JSON.parse(JSON.stringify(left)), reads: theirs.sort() }); } catch (e) { differ.push(`${JSON.stringify(on)} ${JSON.stringify(fields).slice(0, 200)}\n${(e as Error).message.slice(0, 1500)}`); }
  }
  return { n, differ, outcomes };
}

test("whole calls and answers are judged alike: what stops, asks, sets, hides, says, and what is read for it", async () => {
  const { n, differ, outcomes } = await judged();
  assert.equal(differ.length, 0, `${differ.length} of ${n} differ:\n${differ.slice(0, 3).join("\n")}`);
  for (const o of ["allowed", "stopped", "asked", "changed", "told", "hidden", "beaten", "stopped, unclear"]) assert.ok((outcomes.get(o) ?? 0) > 5, `${o}: ${outcomes.get(o) ?? 0}`);
});

test("rules and tables of the day a bill was due, where the book says so", async () => {
  const levels = (book.tables ?? []).find((t) => t.id === "approvals")!, older = { ...levels, ends: "2026-06-20" }, newer = { ...levels, starts: "2026-07-01", rows: [{ if: {}, then: { level: 1, ask: "directors" } }] };
  const { n, differ } = await judged(undefined, { day: "due", tables: [older, newer, ...(book.tables ?? []).filter((t) => t !== levels)] });
  assert.equal(differ.length, 0, `${differ.length} of ${n} differ:\n${differ.slice(0, 3).join("\n")}`);
  assert.ok((await judged((h) => { assert.ok(h.includes("day >= x.starts"), "versions"); return h.replace("day >= x.starts", "true").replace("day <= x.ends", "true"); }, { day: "due", tables: [older, newer, ...(book.tables ?? []).filter((t) => t !== levels)] })).differ.length);
});

test("that comparison sees a judge that is a little wrong", async () => {
  const wrong: [string, string][] = [
    ["const good = said.filter((y) => !barred.some(", "const good = said.filter((y) => true || !barred.some("], [">= (Array.isArray(w) ? w.length : 1)", ">= 1"],
    ["all <= t.most", "all < t.most"], ["s.fields = next; s.known.clear();", "s.known.clear();"], ["r.ends && day > r.ends", "false"],
    ["if (toRead.length && !stops.length)", "if (toRead.length)"], ["if (n < 0) n = 0;", ""], ['if (f.found === "broken") broken.push(a); else cannot(a, f.why);', ""],
    ["(b.r.id === id && ", "(false && "], ["String(v).length > 3", "false"], ["if (!t.that) return true;", "return true;"],
  ];
  const missed: string[] = [];
  for (const [was, now] of wrong) {
    let hit = false;
    const { differ } = await judged((h) => { hit = h.includes(was); return h.replace(was, () => now); });
    assert.ok(hit, `the library no longer holds ${was}`);
    if (!differ.length) missed.push(was);
  }
  assert.deepEqual(missed, []);
});

/** Answers as each side shows them to this person. */
async function shownBy(spoil: (helpers: string) => string = (h) => h) {
  const base = { ...book }, on: Moment["on"] = { call: "xero.accounting.invoices.list", platform: "xero", record: "Invoice", effect: "read" }, differ: string[] = [];
  const only = (list: string, where: string, more: object = {}) => ({ id: "S-02", says: "Only our own.", on: "read", then: { do: "only" as const, list, where }, ...more });
  const sets = [
    [{ id: "S-01", says: "No bank details.", on: "read", then: { do: "hide" as const, fields: ["BankAccount", "Contact.Country"] } }], [only("Invoices", "Contact.Country == \"GB\"")], [only("answer", "Total > 1000")], [only("deep.rows", "Total > 1000 GBP and Status != \"DRAFT\"")],
    [only("Invoices", "Country in [\"GB\"]"), { id: "S-03", says: "Finance sees all.", on: "read", when: "person.groups contains \"finance\"", then: { do: "allow" as const }, beats: ["S-02"] }], [only("Invoices", "Contact.Name == person.name", { when: "not (person.groups contains \"finance\")" })],
  ] as (typeof acts)[];
  const rows = cases.map((c, i) => ({ ...c, BankAccount: `60-11-${i}`, Contact: c.Contact ?? null, Status: i % 2 ? "DRAFT" : "PAID" }));
  const answers: unknown[] = [{ Invoices: rows }, rows, { deep: { rows } }, { Invoices: "none" }, { Contact: { Country: "GB", bankaccount: "1" } }, { Other: rows.slice(0, 1) }, { Invoices: [] }, "text", null, []];
  let left = 0, hid = 0, n = 0;
  for (const some of sets) {
    const one = { ...base, rules: some }, source = `const books = [];\n${bookJs(one)}\nbooks.push(book);`, made = new Function(`${source}\n${spoil(helpersFor(source, ["shownTo"]))}\nreturn (m, a) => shownTo(books, m, a);`)() as (m: unknown, a: unknown) => { got: unknown; left: number; hid: string[] };
    const keeper = openKeeper([one], { store: store({}), read: async () => ({}) });
    for (const got of answers) for (const groups of [["finance"], []]) {
      const x = moment({}), m: RuleMoment = { on, fields: {}, person: { ...x.person, groups }, setting: x.setting, before: [], today: x.today, now: x.now, agent: "a", conversation: "k" };
      const { rulings: _r, ...ours } = await keeper.show(m, got), theirs = made(JSON.parse(JSON.stringify(m)), got);
      left += ours.left; hid += ours.hid.length; n++;
      try { assert.deepEqual(theirs, ours); } catch (e) { differ.push(`${JSON.stringify(some[0]!.then)} ${JSON.stringify(got)?.slice(0, 80)}\n${(e as Error).message.slice(0, 700)}`); }
    }
  }
  return { differ, left, hid, n };
}
test("an answer is cut to what this person may see alike", async () => {
  const { differ, left, hid, n } = await shownBy();
  assert.equal(differ.length, 0, `${differ.length} of ${n} differ:\n${differ.slice(0, 3).join("\n")}`);
  assert.ok(left > 20 && hid > 5, `${left} left out, ${hid} hidden`);
  for (const [was, now] of [["one.length === 1", "true"], ["hasList(out.got)) out.got = {}", "false) out.got = {}"], ["names.includes(k.toLowerCase())", "names.includes(k)"]] as const) assert.ok((await shownBy((h) => { assert.ok(h.includes(was), was); return h.replace(was, () => now); })).differ.length, `not seen: ${was}`);
});

test("only the helpers in use are written out", () => {
  const small = helpersFor(`const x = (c) => no(true);`);
  assert.match(small, /function no\(/);
  assert.doesNotMatch(small, /function rowsOf\(/);
});
