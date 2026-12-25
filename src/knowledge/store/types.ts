// Where pieces are kept and found. The file store needs no server and works anywhere; the others take their place when a
// base is too large for a file, or has to be brought up to date where files cannot be written.
//
// A store does one thing that no other part may do for it: it leaves out what the person may not read while it searches, and
// counts only what is left. Anything found first and removed after is a fault, even when nobody sees it.
import type { Idea } from "../words.ts";
import type { Base } from "../types.ts";
import type { Label, Readers } from "../readers.ts";

/** A document as it is kept. */
export interface KeptDoc {
  /** "handbook/leave.md": the source, then its place there. */
  id: string; source: string; title: string;
  link?: string; changed?: string;
  readers: Readers;
  /** Tells whether it has to be read again: from the place it came from, and from how it was read. */
  mark: string;
  /** For readers "source": what the read is given that shows whether a person may see it. */
  may?: Record<string, unknown>;
  /** Written by the build for itself: size, times, tags. */
  was?: Record<string, string | number>;
  left?: { what: string; why: string }[];
}
export interface KeptPiece {
  id: string; doc: string; heads: string[]; text: string;
  page?: number; line?: number; anchor?: string;
  kind?: "answer";
  /** Other ways the same question is asked. Searched like a heading, not shown. */
  also?: string[];
  /** The last day it holds. */
  until?: string;
  /** Near copies of it, by id. */
  same?: string[];
  /** Pieces that say something else about the same matter. */
  against?: { id: string; about: string; says: [string, string] }[];
  /** Of the text that was given to the meaning service, so that nothing is paid for twice. */
  sum: string;
}
export interface KeptTable { source: string; title: string; about?: string; key: string[]; head: string[]; rows: string[][]; lines?: number[]; readers: Readers; changed?: string; link?: string; path: string }

/** What is kept once for a base. */
export interface Head {
  format: number; base: Omit<Base, "tests">; at: string;
  /** Some of it was read from a practice platform: it is not to be hosted so. */
  practice?: true;
  /** The code and the language its words were made with, so that the next build knows whether they still hold. */
  by?: string;
  tables: KeptTable[];
  meaning?: { through: string; model: string; size: number; /** Nearer than this is more than chance. */ floor?: number };
}

export interface Find {
  ideas: Idea[];
  /** The question by meaning, of length one. */
  near?: Float32Array;
  who: ReadonlySet<Label>;
  /** Only these sources. */
  sources?: string[];
  /** Documents the place they came from has just refused this person. */
  without?: ReadonlySet<string>;
  most: number;
  /** Today, for answers that hold until a day. */
  today: string;
}
export interface Hit { piece: KeptPiece; doc: KeptDoc; /** By words, higher is better. */ words?: number; /** Cosine. */ near?: number }
export interface Finds {
  hits: Hit[];
  /** Pieces this person may read, and how many of them hold each idea. */
  of: number; holds: number[];
}

export interface KnowledgeStore {
  head(): Promise<Head | undefined>;
  find(ask: Find): Promise<Finds>;
  /** Pieces by id that this person may read; the others are not mentioned. */
  pieces(ids: string[], who: ReadonlySet<Label>, without?: ReadonlySet<string>): Promise<Hit[]>;
  /** The nearest word this person may read, for one that is nowhere. */
  spelled?(word: string, who: ReadonlySet<Label>, sources?: string[]): Promise<string | undefined>;
  /** Headings this person may read, or titles where there are too many: something to pick words from when nothing was found. */
  heads?(who: ReadonlySet<Label>, sources?: string[], most?: number): Promise<string[]>;
  /** Everything, for the next build. */
  all(): Promise<{ docs: KeptDoc[]; pieces: KeptPiece[]; near?: Map<string, Float32Array> }>;
  /** Puts a whole build in the place of the last, in one step: nobody ever finds half of each. */
  put(head: Head, docs: KeptDoc[], pieces: KeptPiece[], near?: Float32Array[]): Promise<{ bytes: number }>;
  /** Puts only what is kept once for a base, where every document and piece is as it was. Nothing: it could not, so `put` has to. */
  stamp?(head: Head): Promise<{ bytes: number } | undefined>;
}
