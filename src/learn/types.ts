// From what a company already has to what its agent should do. People bring policies, procedures, call transcripts, chats,
// emails, tickets, lists of past decisions or an automation they run today. Out come the job, the steps, the rules, the
// words used, who decides what, the platforms spoken of, and tests, each with the lines it was taken from.
//
// Nothing found goes into an agent until a person keeps it. A quote that is not in the source word for word is thrown away
// by code, whoever found it. What people wrote and what people do are kept apart, since the difference is the useful part.
import type { Test } from "../blueprint/types.ts";
import type { Rule } from "../rules/types.ts";

export type SourceKind = "policy" | "procedure" | "call" | "chat" | "email" | "ticket" | "decisions" | "sheet" | "automation" | "other";

export interface Source {
  id: string; file: string; title: string;
  /** What it seems to be. A person may say otherwise. */
  kind: SourceKind;
  /** When it happened or was written, where it says. */
  on?: string;
  state: "waiting" | "reading" | "read" | "failed"; says?: string;
  /** Pages, turns, rows. */
  parts?: { of: "pages" | "turns" | "rows" | "steps"; n: number };
  /** Calls and chats. Told apart by what they say, never by name. A person may put one right. */
  speakers?: { label: string; is: "staff" | "customer" | "machine" | "unknown" }[];
  /** Personal details taken out before any of it is sent to a model: { email: 4, card: 1 }. What they were is not kept. */
  hidden?: Record<string, number>;
  /** Kept back from the finding, and used to test what was found. */
  held?: boolean;
}

/** Word for word. `at`: "4.2", "12:41", "row 88". */
export interface Passage { source: string; at: string; words: string; who?: "staff" | "customer" }

/** One matter from start to end, read from a call, a chat, a ticket or a row: what a rule can be tested on. */
export interface Case {
  id: string; source: string; on?: string;
  /** What was wanted, in the words of a kind: "refund for a late parcel". */
  wanted: string;
  /** What was known when it was decided: { days_late: 6, order_value: "80 GBP" }. */
  facts: Record<string, unknown>;
  /** What was done, in order, each with its lines. */
  did: { step: string; platform?: string; at: Passage }[];
  /** How it ended: "refunded", "sent to a manager". */
  end: string; endAt?: Passage;
  held: boolean;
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
  gives: { rule?: Rule; test?: Test; /** Merge patch on the blueprint. */ patch?: Record<string, unknown>; /** A file for a knowledge base. */ base?: string; answer?: { ask: string; says: string } };
  /** Must be settled by a person first, best answer first: "Policy says 14 days. In 9 of 11 calls 30 was given. Which should the agent hold to?" */
  ask?: { says: string; choices: { label: string; gives: Found["gives"] }[] };
  decided?: { by: "person" | "guide"; is: "kept" | "changed" | "left out"; why?: string };
}

/** learn/<name>/reading.json. The files stay where they were or in learn/<name>/files, which git ignores. */
export interface Reading {
  patchbay: 1; name: string; agent?: string; begun: string;
  sources: Source[]; cases: Case[]; found: Found[];
  /** What the sources never settle and the agent will need, most telling first. */
  open: { says: string; why: string }[];
  /** What each part cost: model, calls, tokens. */
  used: { part: string; model: string; calls: number; tokens: number }[];
}

/** A model, or the coding agent in the terminal. With neither, only what plain patterns find: sums, times, "must", "never", who approves. */
export interface Reader { name: string; ask<T>(what: { say: string; shape: unknown; text: string }): Promise<T> }

export type LearnEvent =
  | { type: "source"; reading: string; source: Source }
  | { type: "found"; reading: string; found: Found }
  | { type: "learn"; reading: string; part: "reading" | "cases" | "rules" | "testing" | "tests"; state: "running" | "done" | "failed"; done?: number; of?: number; says?: string };
