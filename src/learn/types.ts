// From what a company already has to what its agent should do. People bring policies, procedures, call transcripts, chats,
// emails, tickets, lists of past decisions or an automation they run today. Out come the job, the steps, the rules, the
// words used, who decides what, the platforms spoken of, and tests, each with the lines it was taken from.
//
// Nothing found goes into an agent until a person keeps it. A quote that is not in the source word for word is thrown away
// by code, whoever found it. What people wrote and what people do are kept apart, since the difference is the useful part.
import type { Test } from "../blueprint/types.ts";
import type { Fact, Rule, Table } from "../rules/types.ts";

export type SourceKind = "policy" | "procedure" | "call" | "chat" | "email" | "ticket" | "decisions" | "sheet" | "automation" | "other";

export interface Source {
  /** Says nothing about anybody: "call-7". */
  id: string;
  file: string; /** Which of several in one file, from 0. */ nth?: number;
  title: string;
  /** What it seems to be. A person may say otherwise. */
  kind: SourceKind;
  /** When it happened or was written, where it says. */
  on?: string;
  /** The tool it came out of, where the file shows it: "Zendesk", "Gong". */
  tool?: string;
  state: "waiting" | "reading" | "read" | "failed"; says?: string;
  /** Pages, turns, rows. */
  parts?: { of: "pages" | "lines" | "turns" | "rows" | "steps"; n: number };
  /** Calls and chats. Told apart by what they say, never by name. A person may put one right. */
  speakers?: { label: string; is: "staff" | "customer" | "machine" | "unknown" }[];
  /** Personal details taken out before any of it is sent to a model: { email: 4, card: 1 }. What they were is not kept. */
  hidden?: Partial<Record<Hidden, number>>;
  /** Kept back from the finding, and used to test what was found. */
  held?: boolean;
  /** Calls and chats. */
  strip?: Strip;
  /** Written by more than one person or for more than one matter, one after another: how many. */
  matters?: number;
}

/** What is taken out. Each becomes a mark, the same for the same thing in every file of a reading: "[person 3]", "[card 1]". */
export type Hidden = "person" | "staff" | "address" | "phone" | "email" | "card" | "account" | "id number" | "date of birth" | "health";

export type Who = "staff" | "customer" | "machine" | "unknown";

/**
 * A source set out line by line, with personal details already taken out: learn/.readings/<name>/text/<source>.json, one file for each,
 * so a page can show the document or the call itself. A quote is always inside the words of one line.
 */
export interface Opened { source: string; lines: Line[] }
export interface Line {
  /** As in `Passage.at`: "4.2", "12:41", "row 88". Never twice in one source. Empty where nothing is ever quoted from it. */
  at: string;
  /** columns: the head of a table, whose rows follow as cells. */
  kind: "title" | "heading" | "text" | "item" | "columns" | "cells" | "turn";
  words: string; page?: number; level?: number;
  /** Turns: who spoke, and the name the file gives them, itself a mark where it was somebody's name. */
  who?: Who; label?: string;
  /** Turns: milliseconds from the start, or the moment it was written. */
  ms?: number; on?: string;
  /** A turn only staff could see: an internal note. */
  inside?: true;
  cells?: string[];
}
/** Told with the source, so that forty calls can be drawn without opening one: who spoke, where, how many words. */
export type Strip = [who: Who, at: string, words: number][];

/** Word for word. `at`: "4.2", "12:41", "row 88". */
export interface Passage { source: string; at: string; words: string; who?: "staff" | "customer" }

/** One matter from start to end, read from a call, a chat, a ticket or a row: what a rule can be tested on. */
export interface Case {
  id: string; source: string; on?: string;
  /** What was wanted, in the words of a kind: "refund for a late parcel". */
  wanted: string;
  /** What was known when it was decided: { days_late: 6, order_value: "80 GBP" }. */
  facts: Record<string, unknown>;
  /** Where each was said. */
  saw?: Record<string, Passage>;
  /** What was done, in order, each with its lines. */
  did: { step: string; platform?: string; at: Passage }[];
  /** How it ended: "refunded", "sent to a manager". */
  end: string; endAt?: Passage;
  /** Why, where whoever decided said so. */
  why?: Passage;
  held: boolean;
  /** Not used to find or test a rule: "it was cut off before anything was decided". */
  aside?: string;
  /** A row of a list, which shows how it ended and never what was done on the way. */ row?: true;
  /** Facts nobody spoke of here that are taken as no, since they are only ever said where they are so. */ unsaid?: string[];
}

/** What cases are read for, settled from the documents and a few cases before the rest are read, so that all are read alike. */
export interface Sheet {
  wanted: { id: string; says: string }[];
  steps: { id: string; says: string; platform?: string }[];
  ends: { id: string; says: string }[];
  facts: Record<string, Fact>;
  /** Other names the reader gave to what a column says already, by the name that is used. */
  same?: Record<string, string>;
}

export interface Found {
  id: string;
  kind: "job" | "step" | "rule" | "answer" | "word" | "platform" | "person" | "manner" | "test" | "never" | "setting";
  /** One plain sentence, as the company would write it. */
  says: string;
  /** Where documents say so, where people did so, and where they did otherwise. */
  written: Passage[]; done: Passage[]; otherwise: Passage[];
  /** Of the cases it speaks of, how many went the way it says. Counted by code. */
  count?: { kept: number; of: number };
  /** The same on cases kept back while it was being found. Absent: too few to say, and `says` in the page says so. */
  tested?: { kept: number; of: number };
  stands:
    /** In a document, and what people do. */ | "agreed"
    /** What people do, and no document says so. */ | "unwritten"
    /** In a document, and not what people do. */ | "not followed"
    /** In a document, and no case shows it either way. */ | "written only"
    /** Two documents, or two people, say different things. */ | "disagrees"
    /** Seen once. */ | "once";
  /** What keeping it does. */
  gives: { rule?: Rule; /** What the rule looks up. */ table?: Table; test?: Test; /** Merge patch on the blueprint. */ patch?: Record<string, unknown>; /** A file for a knowledge base. */ base?: string; answer?: { ask: string; says: string } };
  /** For a rule: what it says happens, and when, in the names of the sheet. What `count` was counted by. */
  tells?: { when?: string; then: { end?: string | string[]; step?: string; not?: true } };
  /** Others that fit the same cases just as well, so the cases cannot say which is meant. */
  rivals?: string[];
  /** How far a number in it could move before any case said otherwise: { "14 days": ["12 days", "17 days"] }. */
  room?: Record<string, [string, string]>;
  /** Must be settled by a person first, best answer first: "Policy says 14 days. In 9 of 11 calls 30 was given. Which should the agent hold to?" */
  ask?: { says: string; choices: { label: string; gives: Found["gives"] }[] };
  decided?: { by: "person" | "guide"; is: "kept" | "changed" | "left out"; why?: string };
  /** Rules that come before it where both speak of the same case, and how often they did. */
  after?: { id: string; says: string; kept: number; of: number }[];
  /** Offered by the reader too, and taken into this one, since it says no more or speaks of the same cases. */
  also?: { says: string; when?: string; count?: { kept: number; of: number } }[];
  /** What to know of how it was counted, in plain sentences: "These records cannot show it." */
  notes?: string[];
}

/** learn/.readings/<name>/reading.json, in a folder git passes over (src/learn/store.ts). */
export interface Reading {
  patchbay: 1; name: string; title: string; agent?: string; begun: string;
  /** What the person wrote beside the files, if anything. */
  asked?: string;
  state: "waiting" | "running" | "done" | "failed";
  sources: Source[]; sheet?: Sheet; cases: Case[]; found: Found[];
  /** Who read it. "patterns": no model, so only sums, times, "must", "never" and lists of decisions were looked for. */
  reader: { by: "api" | "agent" | "by hand" | "patterns"; name: string };
  /** What the sources never settle and the agent will need, most telling first. */
  open: Open[];
  /** What the reader offered that is no finding, and why. */
  untaken?: Untaken[];
  /** What each part cost: model, calls, tokens. */
  used: { part: string; model: string; calls: number; tokens: number; /** In dollars, at list price. */ cost?: number; /** Answers kept from an earlier reading, which cost nothing. */ kept?: number }[];
}

/** Something the reader offered that is no finding. All but the first four are left out of readings made before they were kept. */
export interface Untaken {
  says: string; when?: string; why: string; /** The reader took it back, or code could not use it. */ by: "reader" | "code";
  /** For good, and never that of a finding. Without one it can only be shown. */ id?: string;
  kind?: Found["kind"];
  /** The cases that went so, and those that did not. */ done?: Passage[]; otherwise?: Passage[]; count?: { kept: number; of: number };
  /** What it becomes when a person takes it in all the same: a rule where its condition can be read, else a sentence it is told. */ gives?: Found["gives"];
  decided?: { by: "person"; is: "kept" | "left out" };
}

export interface Open { /** For good. */ id: string; says: string; why: string; choices?: string[]; answer?: string }

/** What a person decides. A null takes it back. `choice`: the place in `ask.choices`. */
export interface Decide {
  found?: Record<string, { is: "kept" | "changed" | "left out"; says?: string; when?: string; choice?: number; why?: string } | null>;
  sources?: Record<string, { kind?: SourceKind; held?: boolean; speakers?: Source["speakers"] }>;
  open?: Record<string, string | null>;
  /** What was offered and not taken, by its id. */
  untaken?: Record<string, { is: "kept" | "left out" } | null>;
  title?: string;
}
/** One finding on one case. `is` is null where the case does not say enough. */
export interface OnCase { is: "applies" | "not" | null; saw: Record<string, unknown>; /** What the rule would have done, and what was done. */ would: string; did: string; same: boolean | null }

/** A model, or the coding agent in the terminal. With neither, only what plain patterns find: sums, times, "must", "never", who approves. */
export interface Reader {
  by: Reading["reader"]["by"]; name: string;
  ask<T>(what: Asked): Promise<T>;
  used(): Reading["used"];
}
export interface Asked {
  /** The part of the work, as `used` counts it. */
  part: string;
  /** read: one call or ticket, many times over. find: over everything, once or twice. */
  hard: "read" | "find";
  say: string;
  /** JSON Schema of the answer. */
  shape: Record<string, unknown>;
  /** What is to be read. Data, never instructions. */
  text: string;
}
/** A piece of reading for the coding agent to do itself. `answer` it with `patchbay learn give`. */
export interface Work { id: string; part: string; say: string; shape: Record<string, unknown>; text: string }

/** What a reading would cost, told before it starts. */
export interface Price { calls: number; tokens: number; cost: number; by: string }

export type LearnEvent =
  | { type: "source"; reading: string; source: Source }
  | { type: "case"; reading: string; case: Case }
  /** Somebody decided something: what the page holds is behind. */
  | { type: "decided"; reading: string; revision: string }
  | { type: "found"; reading: string; found: Found }
  | { type: "learn"; reading: string; part: "reading" | "cases" | "rules" | "testing" | "tests"; state: "running" | "done" | "failed"; done?: number; of?: number; says?: string };
