// A company's own rules, held to by code. A rule with a condition is checked on every call and every answer, whatever the
// model decides. One that is only a sentence is told to the model and checked by a second reader before anything is sent.
// Conditions are written in the language of src/rules/language.ts. A rule that cannot be worked out stops the call.
import type { Effect } from "../catalogue/types.ts";

/** rules/<name>.yaml, shared by any agent that lists it. */
/** What a number in a call comes to as money: pence turned into pounds, with the currency the call names. `from`: it stands in the answer of a read. Undefined: not one of the call's own. */
export type Coins = (path: readonly string[], n: number, usual?: string, from?: { call: string; answer: unknown }) => { amount: number; currency?: string; /** Why it is not known. */ unsure?: string } | undefined;

/** What a call moves, and what went to the same recipient or against the same record before it today. `by`: how the call counts, 100 for pence. A rule that holds an amount against a fixed one is weighed with both. */
export interface SoFar { now: number; before: number; by: number; says: string }

export interface RuleBook {
  patchbay: 1; name: string; title: string; about: string;
  /** What the rules speak of, by name. The rules stay the same when the platform changes; only `at` does. */
  facts?: Record<string, Fact>;
  /** Words with a fixed meaning: { "small bill": "amount < 500 GBP" }. */
  words?: Record<string, string>;
  tables?: Table[];
  rules: Rule[];
  /** A plain number beside money is in this currency: "amount > 5000". */
  currency?: string;
  /** What one of each is worth in `to`. Absent: amounts in two currencies cannot be compared, and a rule that needs to stops the call. */
  rates?: { to: string; on: string; each: Record<string, number> };
  /** Which days are worked, and whose clock "today" is on. Absent: Monday to Friday, UTC. */
  calendar?: Calendar;
  /** The day whose rules hold, where that is not today: "received_on". Rules and tables with other dates are then those of that day, however long the case lasts. */
  day?: string;
  /** People who may say yes, by the names used in { group: "..." }. */
  groups?: Record<string, { about: string; people?: string[] }>;
}

/** Something a rule may speak of: "amount", "supplier.new". */
export interface Fact {
  /** date: a day. moment: an exact time, such as when something may first be told. */
  type: "text" | "number" | "whole" | "money" | "date" | "moment" | "yes/no" | "choice" | "list";
  about: string;
  choices?: string[];
  /** Lowest and highest, either left as null for none. A value outside it stops the call. */
  range?: [number | null, number | null];
  /** For money sent as a bare number. */
  currency?: string;
  /** What each of a list holds. */
  of?: Record<string, Omit<Fact, "of">>;
  /** Where it is in what is sent, worked out from the call's own fields; by call where that differs, with * for any part. Absent: a field of the same name. */
  at?: string | Record<string, string>;
  /** Or a read, made only when a rule needs it: { call: "xero.accounting.contacts.get", with: { ContactID: "= Contact.ContactID" }, give: "Contacts[0].IsSupplier" }. */
  read?: FactRead | Record<string, FactRead>;
  /** What stands when it is not there. Absent: a rule that needs it stops the call. */
  else?: unknown;
}
/** `with`: values after "=", and in braces within a text. One that is not there is never sent as a blank: the fact is then not known. */
export interface FactRead { call: string; with?: Record<string, unknown>; give: string }

export interface Calendar { zone: string; /** Absent: "mon-fri". Or "sun-thu", "mon,wed,fri". */ week?: string; /** Absent: "09:00-17:00". */ hours?: string; /** Days nobody works: "2026-12-25". */ off?: string[] }

export interface Rule {
  /** Kept for good once used, so records of old decisions still point at it: "PAY-04". */
  id: string;
  /** As the company would write it, in one sentence. */
  says: string;
  /** The document and clause it comes from. */
  from?: { file: string; at: string; quote?: string };
  /** What it watches: a call id with * for any part, an effect, "write" for any effect but read, a kind of record ("xero.Invoice"), a tool, "answer", "start". */
  on: string | string[];
  /** Over the facts, the call's fields, the person, settings, today, earlier answers and tables: "amount > 5000 and supplier.new". Absent: always. */
  when?: string;
  then: Act;
  /** Absent: `code`, but `read` for a rule about answers that has no condition. */
  held?: "code" | "read";
  owner?: string;
  /** First and last day it holds. A rule that changed is two: the old one ended, the new one started. */
  starts?: string; ends?: string;
  /** Rules this one beats where both apply. Two that disagree and say nothing here is an error when the book is checked. */
  beats?: string[];
  /** Rules that ask as well as this one, on purpose: both are asked. */
  also?: string[];
  tests?: { given: Record<string, unknown>; is: "applies" | "not" }[];
}

export type Act =
  | { do: "stop"; tell: string }
  /** Goes ahead with no yes, in place of the asking the agent does for that effect. */
  | { do: "allow" }
  | { do: "ask"; who: Who; within?: string; /** What happens when nobody answers in time. */ late?: { do: "stop" } | { do: "ask"; who: Who }; /** People whose yes does not count, worked out: "entered_by". */ not?: string }
  /** Something must have been read or done first in this conversation or flow. `that` is over its answer, with the facts of this call beside it. */
  | { do: "need"; call: string; with?: Record<string, unknown>; that?: string; tell: string }
  /** `of`: "calls", or what to add up, such as "amount". */
  | { do: "limit"; most: number; of: "calls" | string; per: Per | Per[]; currency?: string }
  /** `to`: a value, or something to work out after "=", such as "= today + 30 days". */
  | { do: "set"; field: string; to: unknown }
  | { do: "hide"; fields: string[] }
  /** Of a list a read gives back, only those this holds for: { list: "Contacts", where: "OwnerEmail == person.email" }. The rest reach neither the model nor the log. */
  | { do: "only"; list: string; where: string }
  /** The table decides. Its columns `stop`, `ask`, `say` and `allow` say what happens; an empty one says nothing. */
  | { do: "look"; table: string }
  | { do: "say"; text: string };
export type Per = "conversation" | "person" | "day" | "month";

/** Who must say yes. Two or more: all of them, in order. `table`: its column `who`, or the one named: "approvers.second". */
export type Who = "person" | { platform: string; call: string; with?: Record<string, unknown>; field: string } | { group: string } | { table: string } | Who[];

/** A decision table. Checked for gaps, overlaps and rows that can never be reached, over the whole range of each column. */
export interface Table {
  id: string; about: string;
  /** Where it changes from a day on: the same id again, with other dates. */
  starts?: string; ends?: string;
  /** Each is a fact of the same name, unless `is` says how to work it out. */
  in: Column[];
  out: { name: string; type: "text" | "number" | "money" | "yes/no" | "date" | "who" }[];
  /** first: the first row that fits, from the top. only: exactly one may fit. all: every row that fits. */
  pick: "first" | "only" | "all";
  /** Cells read as "over 500 up to 2000", "GB or IE", "not GB", "any". A column left out is "any". */
  rows: { if: Record<string, string | number | boolean>; then: Record<string, unknown>; note?: string }[];
}
export interface Column { name: string; type: "text" | "number" | "whole" | "money" | "date" | "yes/no" | "choice"; choices?: string[]; range?: [number | null, number | null]; currency?: string; is?: string }

/** Kept with every call and answer, and shown to the person who asks why. */
export interface Ruling {
  rule: string; book: string; says: string; on: string;
  outcome: "allowed" | "stopped" | "asked" | "changed" | "told" | "hidden" | "beaten";
  /** What it looked at, by name. */
  saw: Record<string, unknown>;
  at: string; effect?: Effect;
  /** The clause it comes from: "payables-policy.md, 4.2". */
  from?: string;
  /** Said when the rule could not be worked out, was beaten, or changed something. */
  why?: string;
  /** It could not be worked out, and stopped the call for that. */
  unclear?: true;
}
