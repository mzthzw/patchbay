// The two small languages inside agent.yaml, as pages to look up. What each line gives is worked out when the page is made,
// by the code that runs agents. The compiler refuses this file when a language gains a part that is not here, and a test
// does the same for its functions.
import { parse } from "../rules/language.ts";
import * as conditions from "../rules/language.ts";
import { working } from "../rules/days.ts";
import type { Fact } from "../rules/types.ts";
import { evaluate as judge, ROOTS as CONDITION_ROOTS, unclear, type Case, type Env } from "../rules/work.ts";
import { evaluate, functions, ROOTS, type Node, type Scope } from "../runtime/values.ts";
import { yamlOf } from "./samples.ts";

/** One thing it can say, and what that means in a few words. */
export type Way = [write: string, means: string];
export interface Page { name: string; title: string; where: string[]; record: string; groups: { title: string; lines: { write: string; gives: string; means: string }[] }[]; names: { name: string; about: string }[]; differs: string[] }

const show = (v: unknown): string => (v === undefined ? "nothing" : typeof v === "string" ? v : JSON.stringify(v));

// ---- values

/** What the examples of `values` are worked out on. */
export const RECORD: Scope = {
  input: { bill: "b-7", amount: 1200, name: "Hollin Mill", by: "2026-06-20" },
  steps: { find: { Invoices: [{ id: "b-7", Number: "HM-2207", AmountDue: 240, DueDate: "2026-06-15", Contact: { Name: "Hollin Mill" } }, { id: "b-8", Number: "OV-0077", AmountDue: 0, DueDate: "2026-07-01", Contact: { Name: "Dunmere Ovens" } }] } },
  person: { id: "U0TESS0001", name: "Tess Arkwright", email: "tess@larkmoor.example", groups: ["bakers"] }, setting: { bank_account: "090" }, today: "2026-06-15", now: "2026-06-15T08:00:00Z",
};
type Op = Extract<Node, { k: "op" }>["op"];
const PARTS: Record<Exclude<Node["k"], "op">, Way[]> = {
  name: [["input.amount", "what the tool was given"], ["today", "the day, with no name before it"]],
  get: [["steps.find.Invoices.Number", "a field of every one in a list, as a list"], ["steps.find.Invoices[0].Contact.Name", "a field inside a field"]],
  at: [["steps.find.Invoices[0].Number", "one of a list, counted from 0"], ["steps.find.Invoices[-1].Number", "counted from the end"], ["steps.find.Invoices.0.Number", "the same as [0]"], ["input[\"name\"]", "a field whose name has a space or a sign in it"]],
  all: [["steps.find.Invoices[*].id", "every one of a list"]],
  filter: [["steps.find.Invoices[AmountDue > 0].Number", "those that pass a test. Inside the brackets a bare name is a field of the one looked at"], ["steps.find.Invoices[id == input.bill][0].Number", "the first that passes"], ["steps.find.Invoices.Number[item contains \"HM\"]", "`item` is the one looked at itself"]],
  pick: [["steps.find.Invoices.{id, supplier: Contact.Name}", "only these fields, with a new name before the colon"]],
  list: [["[input.bill, \"b-9\"]", "a list of one's own"]],
  lit: [["\"GBP\"", "text, in either kind of quotes"], ["240", "a number, with no comma"], ["true", "yes. `false` is no, and `null` is nothing"]],
  span: [["today + 14 days", "a time later. minutes, hours, days, weeks, months or years"], ["today - 1 month", "a time earlier"]],
  call: [["count(steps.find.Invoices)", "one of the functions below"]],
  not: [["not (input.amount > 1000)", "turns yes into no"]],
  neg: [["-input.amount", "a number below nothing"]],
  empty: [["input.note is empty", "nothing there, or an empty text or list"], ["steps.find.Invoices is not empty", "something there"]],
};
/** Every sign and word between two values. */
export const VALUE_OPERATORS: Record<Op, Way> = {
  "==": ["input.bill == \"b-7\"", "the same. `=` and `is` mean this too"], "!=": ["input.bill != \"b-7\"", "not the same. `is not` means this too"],
  ">": ["input.amount > 1000", "above. Nothing is never above or below anything"], "<": ["steps.find.Invoices[0].DueDate < today", "below, or before"], ">=": ["input.amount >= 1200", "above or the same"], "<=": ["steps.find.Invoices[0].DueDate <= today", "below or the same"],
  contains: ["input.name contains \"mill\"", "a text that has this in it, or a list with this among it. Capitals do not matter"], in: ["input.bill in steps.find.Invoices.id", "the same, the other way round"],
  and: ["input.amount > 0 and input.bill is not empty", "both"], or: ["input.amount > 5000 or input.bill == \"b-7\"", "either"],
  "+": ["input.amount + 10", "added. Text is joined"], "-": ["input.amount - 200", "taken away"], "*": ["input.amount * 100", "times. For a platform that counts in pence"], "/": ["input.amount / 12", "shared out"],
};
const VALUE_FUNCTIONS: Record<string, string> = {
  count: "count(steps.find.Invoices)", sum: "sum(steps.find.Invoices.AmountDue)", largest: "largest(steps.find.Invoices.AmountDue)", smallest: "smallest(steps.find.Invoices.DueDate)", first: "first(steps.find.Invoices).Number", last: "last(steps.find.Invoices).Number",
  join: "join(steps.find.Invoices.Number, \" and \")", unique: "unique([\"a\", \"b\", \"a\"])", round: "round(input.amount / 7, 2)", lower: "lower(input.name)", upper: "upper(input.name)", date: "date(now)", days: "days(today, steps.find.Invoices[1].DueDate)", or: "or(input.note, \"no note\")",
};
const VALUE_NAMES: Record<(typeof ROOTS)[number], string> = {
  input: "what the tool or flow was given", steps: "the answers of earlier steps, each by its id", person: "who is asking: id, name, email, zone, team", item: "inside `each` and inside [ ]: the one looked at", event: "what a platform or a web address sent", memory: "what was kept from before",
  setting: "the settings of this agent, by name", result: "in a setting and a start that reads: what the call gave", results: "in a test's script: what each tool gave, by its name", today: "the day", now: "the day and time",
  failed: "why a step did not work that has `failed: go on`, by the step's id",
  dates: "in a flow: its named dates", clocks: "in a flow: its clocks", was: "in `moved`: the dates as they were before", run: "in a flow: its own run",
};

// ---- conditions

const FACTS: Record<string, Fact> = {
  amount: { type: "money", about: "" }, "supplier.new": { type: "yes/no", about: "" }, supplier: { type: "text", about: "" }, due: { type: "date", about: "" }, country: { type: "choice", about: "", choices: ["GB", "IE", "FR"] },
  lines: { type: "list", about: "", of: { code: { type: "text", about: "" }, net: { type: "number", about: "" }, quantity: { type: "number", about: "" } } },
};
/** What the examples of `conditions` are worked out on. */
export const CASE = {
  amount: { amount: 7200, currency: "GBP" }, supplier: { new: true, name: "Hollin Mill" }, due: "2026-12-24", country: "GB", note: "Rush, please", lines: [{ code: "6100", net: 200, quantity: 2 }, { code: "6200", net: 6800, quantity: 1 }],
};
export const WORDS = ["small bill"];
const env = (): Env => ({ facts: FACTS, words: new Map([["small bill", parse("amount < 500 GBP")]]), look: () => ({ level: 2, days: 30 }), currency: "GBP", rates: { to: "GBP", each: { EUR: 0.8 } }, days: working({ zone: "Europe/London", off: ["2026-12-25", "2026-12-28"] }) });
const one = (): Case => ({
  fields: CASE, roots: { person: { id: "U0TESS0001", email: "tess@larkmoor.example", groups: ["bakers"] }, setting: { cap: 100 }, steps: { ask: { yes: true } } }, now: Date.parse("2026-12-21T10:00:00Z"), today: "2026-12-21", known: new Map(),
  before: [{ call: "xero.accounting.contacts.get", given: {}, got: { Contacts: [{ Name: "Hollin Mill" }] }, at: "2026-12-21T09:58:00Z" }],
});
type Said = conditions.Node["k"];
const SAID: Record<Exclude<Said, "cmp" | "and" | "or" | "sum">, Way[]> = {
  name: [["country", "a fact of the rule book, or a field of what is sent"]],
  get: [["person.email", "a field of something"], ["lines.net", "a field of every one in a list, as a list"]],
  index: [["lines[0].code", "one of a list, counted from 0"]],
  filter: [["lines[quantity > 1].code", "those that pass a test"]],
  list: [["[\"GB\", \"IE\"]", "a list of one's own"]],
  lit: [["\"GB\"", "text, in either kind of quotes"], ["7200", "a number, with no comma"], ["5%", "a share: the same as 0.05"], ["yes", "`yes` or `true`, `no` or `false`, `none` for nothing"]],
  money: [["5000 GBP", "money, with its currency. £5,000 is the same"]],
  date: [["2026-12-24", "a day, without quotes"]],
  span: [["today + 3 days", "minutes, hours, days, weeks, months or years"], ["today + 3 working days", "working days or working hours, by the calendar of the book or flow"]],
  clock: [["today at 09:00", "a time on a day"]],
  works: [["due is a working day", "by the same calendar. `is not a working day` as well"]],
  word: [["small bill", "a name the rule book gives to a longer condition, under `terms`"]],
  empty: [["order is empty", "nothing there. The only test that something missing can pass"], ["note is not empty", "something there"]],
  call: [["count(lines) == 2", "one of the functions below"]],
  not: [["not supplier.new", "turns yes into no"]],
  neg: [["-5", "a number below nothing"]],
};
const COMPARE: Record<conditions.Compare, Way> = {
  "==": ["country == \"GB\"", "the same. `=` and `is` mean this too"], "!=": ["country != \"GB\"", "not the same. `is not` means this too"],
  ">": ["amount > 5000 GBP", "above. `is over` and `is above` mean this too"], "<": ["amount < 5000 GBP", "below. `is under` and `is below` mean this too"], ">=": ["amount >= 7200 GBP", "above or the same"], "<=": ["due <= today", "below or the same"],
  in: ["country in [\"GB\", \"IE\"]", "one of these"], "not in": ["country not in [\"FR\"]", "none of these"], contains: ["note contains \"rush\"", "a text that has this in it, or a list with this among it"],
  "starts with": ["note starts with \"Rush\"", "how a text begins"], "ends with": ["note ends with \"please\"", "how it ends"], like: ["note like \"rush*\"", "* stands for anything"],
};
const JOINED: Record<Extract<conditions.Node, { k: "sum" }>["op"] | "and" | "or" | "between", Way> = {
  and: ["supplier.new and amount > 5000 GBP", "both"], or: ["supplier.new or amount > 5000 GBP", "either"], between: ["amount between 5000 GBP and 8000 GBP", "from one to the other, both counted in"],
  "+": ["sum(lines, net) + 10", "added"], "-": ["due - 2 weeks", "taken away"], "*": ["amount * 5%", "times"], "/": ["amount / 2", "shared out"],
};
const CONDITION_FUNCTIONS: Record<string, string> = {
  count: "count(lines, net > 500)", sum: "sum(lines, net * quantity)", any: "any(lines, net > 5000)", every: "every(lines, code is not empty)", largest: "largest(lines.net)", smallest: "smallest(3, 2)", first: "first(lines).code", last: "last(lines).code", unique: "unique(lines.code)",
  abs: "abs(3 - 5)", round: "round(7 / 3, 2)", lower: "lower(country)", upper: "upper(note)", length: "length(country)", or: "or(order, \"none given\")", money: "money(7200, \"GBP\")", amount: "amount(amount)", currency: "currency(amount)", convert: "convert(amount, \"EUR\")",
  date: "date(now)", days: "days(today, due)", working_days: "working_days(today, due)", weekday: "weekday(today)", day: "day(due)", month: "month(due)", year: "year(due)", month_end: "month_end(today)", look: "look(\"terms\").days", earlier: "earlier(\"xero.accounting.contacts.get\").Contacts[0].Name", done: "done(\"xero.accounting.contacts.get\")",
};
const CONDITION_NAMES: Record<(typeof CONDITION_ROOTS)[number], string> = {
  person: "who is asking: id, name, email, groups", today: "the day", now: "the day and time", setting: "the settings of the agent, by name", call: "in a rule: the call being made", sent: "in a rule: what is sent, where a fact has the same name as a field", steps: "the answers of earlier steps, each by its id",
  input: "what the tool or flow was given", event: "what a platform sent", item: "in `each`: the one looked at", answer: "in a rule about answers: what the agent is about to say",
};
const FLOW_NAMES = { dates: "in a flow: its named dates", clocks: "in a flow: its clocks", run: "in a flow: its own run", was: "in `moved`: the dates as they were before" };

// ---- the pages

const value = (w: string) => show(evaluate(w, RECORD));
const condition = (w: string) => {
  const v = judge(parse(w, WORDS), env(), one()); if (unclear(v)) throw new Error(`${w}: ${v.why}`);
  if (v && typeof v === "object" && "amount" in v && "currency" in v) return `${(v as { amount: number }).amount} ${(v as { currency: string }).currency}`;
  return v && typeof v === "object" && "k" in v ? show((v as { v?: unknown }).v) : show(v);
};
const lines = (l: Way[], work: (w: string) => string) => l.map(([write, means]) => ({ write, gives: work(write), means }));
const named = (o: Record<string, string>) => Object.entries(o).map(([name, about]) => ({ name, about }));

export const PAGES: Record<string, () => Page> = {
  values: () => ({
    name: "values", title: "The language of tools: reading what is there and working something out of it.",
    where: ["tools.steps: `with`, `when`, `each` and the text of `stop`", "tools.give, settings.with and settings.give", "starts: `with`, `that` and `figure`", "flows: `do` steps, `with`, `input` of a start, and `dates.is`", "tests.script, with `results`"],
    record: yamlOf(RECORD),
    groups: [
      { title: "Reading", lines: lines([...PARTS.name, ...PARTS.get, ...PARTS.at, ...PARTS.all, ...PARTS.filter, ...PARTS.pick], value) }, { title: "Written out", lines: lines([...PARTS.lit, ...PARTS.list, ...PARTS.span, ...PARTS.neg], value) },
      { title: "Comparing and joining", lines: lines([...Object.values(VALUE_OPERATORS), ...PARTS.not, ...PARTS.empty], value) }, { title: "Functions", lines: Object.entries(functions).map(([k, about]) => ({ write: VALUE_FUNCTIONS[k] ?? `${k}(...)`, gives: VALUE_FUNCTIONS[k] ? value(VALUE_FUNCTIONS[k]) : "", means: about })) },
    ],
    names: named(VALUE_NAMES),
    differs: [
      "In `with`, start the text with \"= \" to send a value as it is: `amount: \"= input.amount\"` sends a number. Without it, text is sent as text.",
      "Inside a sentence, put it in braces: `text: \"Paid {input.name}\"`.",
      "`when`, `each`, `give`, `that` and `figure` always hold one of these, so they need no \"= \".",
      "In YAML, put quotes round anything that starts with = or has a colon, a # or a brace in it.",
      "Something missing is nothing, not a mistake: a field that is not there is left out of what is sent.",
    ],
  }),
  conditions: () => ({
    name: "conditions", title: "The language of rule books and flows: whether something holds.",
    where: ["rules/<name>.yaml: `when` of a rule, `is` of a fact, and tables", "flows: `when`, `until`, `each`, `that` of an event, and what stands in braces in what a step says", "platforms.access.calls: `when`"],
    record: yamlOf({ ...CASE, today: "2026-12-21" }),
    groups: [
      { title: "Reading", lines: lines([...SAID.name, ...SAID.get, ...SAID.index, ...SAID.filter, ...SAID.word], condition) }, { title: "Written out", lines: lines([...SAID.lit, ...SAID.money, ...SAID.date, ...SAID.list, ...SAID.span, ...SAID.clock, ...SAID.neg], condition) },
      { title: "Comparing and joining", lines: lines([...Object.values(COMPARE), ...Object.values(JOINED), ...SAID.not, ...SAID.empty, ...SAID.works], condition) }, { title: "Functions", lines: Object.entries(conditions.FUNCTIONS).map(([k, f]) => ({ write: CONDITION_FUNCTIONS[k] ?? `${k}(...)`, gives: CONDITION_FUNCTIONS[k] ? condition(CONDITION_FUNCTIONS[k]) : "", means: f.about })) },
    ],
    names: named({ ...CONDITION_NAMES, ...FLOW_NAMES }),
    differs: [
      "Something missing is not no. A rule that cannot be worked out stops the call and says why, so test with `is empty` first where a field may be missing.",
      "Money has a currency. Two currencies are compared only where the book has rates.",
      "Not here but in values: `[*]` and `.{a, b}`. Not in values but here: money, days without quotes, working days, `between`, `like`, `any` and `every`.",
    ],
  }),
};
/** The keys that must each have an example, for the test. */
export const COVERED = { values: Object.keys(VALUE_FUNCTIONS), conditions: Object.keys(CONDITION_FUNCTIONS) };

export function pageText(p: Page): string {
  const wide = 46, line = (l: { write: string; gives: string; means: string }) => `  ${l.write.padEnd(wide)}  ${l.gives}\n      ${l.means}`;
  return [`${p.name}\n${p.title}`, `Where it is used\n${p.where.map((w) => `  ${w}`).join("\n")}`, `How to write it\n${p.differs.map((d) => `  ${d}`).join("\n")}`,
    `The examples below are worked out on this\n${p.record.split("\n").map((l) => `  ${l}`).join("\n")}`, ...p.groups.map((g) => `${g.title}\n${g.lines.map(line).join("\n")}`), `What a name may start with\n${p.names.map((n) => `  ${n.name.padEnd(9)} ${n.about}`).join("\n")}`].join("\n\n");
}
