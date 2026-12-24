// Knowledge bases: built here, kept up to date, tested, and attached to any number of agents. An agent may have many, each
// with its own subject, its own readers and its own sources, and says which one an answer came from.
import type { Language } from "./stem.ts";

/** knowledge/<name>/base.yaml */
export interface Base {
  patchbay: 1; name: string; title: string;
  /** What is in it and when to look there, for the model choosing between several. */
  about: string;
  /** What it is written in, for word endings. Absent: "en". */
  language?: Language;
  sources: From[];
  /** How documents are cut. Absent: by heading, with the headings kept on each piece. `most` and `overlap` are in words. */
  cut?: { by: "heading" | "page" | "record" | "size"; most?: number; overlap?: number };
  search?: {
    /** By words always. By meaning as well, when a service for it is named. `at`: a region, a resource or an address, where the service needs one. */
    meaning?: { through: Service; model: string; size?: number; at?: string };
    /** Pieces given to the model. Absent: 5. */ give?: number;
  };
  /** Words that mean the same here: [["statement of work", "sow"], ["crew room", "break room"]]. Common office ones are known. */
  words?: string[][];
  /**
   * Who may see what. Absent: everyone, for files, sites, answers and tables; a platform source must say.
   * "source": as the place it came from allows, checked for the person asking at the time they ask.
   * A list: only what it names, to whom it names. "handbook" is a source, "handbook/managers/**" part of one, and the
   * nearer of two wins, so naming a part takes it away from everybody else. "everyone" is a group.
   */
  readers?: "everyone" | "source" | { group: string; sources: string[] }[];
  /** `every`: "15 minutes", "6 hours", "1 day", "2 weeks". */
  refresh?: { every?: string; cron?: string; zone?: string; /** Changes arrive from the platform. */ events?: boolean };
  answers?: { cite?: "always" | "when asked"; /** Say it is not there, and add nothing from elsewhere. */ only?: boolean; /** Warn when a source is older. */ old?: { days: number; tell: string } };
  /** Where two sources disagree and somebody has said which counts. `drop` is no longer found; a source, a document or a piece id. */
  settled?: { keep: string; drop: string; because: string }[];
  store?: { id: StoreId; options?: Record<string, unknown> };
  tests: Ask[];
}

/**
 * One question. The right piece holds every line of `finds`, in its title, headings or words. No piece given may hold any of
 * `never`. An empty `finds` means the base must say it is not there. `as`: a group, several, or an email address.
 */
export interface Ask { ask: string; as?: string | string[]; finds: string[]; never?: string[]; /** What an agent's answer must hold. */ says?: string }

export type Service = "voyage" | "bedrock" | "vertex" | "foundry" | "local";
export type StoreId = "file" | "postgres" | "azure-ai-search" | "opensearch" | "vertex" | "vectorize";

export type From =
  /** Paths are from the base's own folder. `link`: where each file can be opened, with {path}. */
  | { id: string; from: "folder"; path: string; match?: string | string[]; not?: string | string[]; link?: string }
  /** `within`: addresses must start so. Absent: the folder `start` is in. `most`: pages, 2,000 unless said. */
  | { id: string; from: "site"; start: string; within?: string; not?: string | string[]; most?: number }
  | FromPlatform
  /** Questions with agreed answers, given word for word: YAML, CSV or a Markdown file with a question to each heading. */
  | { id: string; from: "answers"; path: string }
  /** A list looked up exactly and never searched by likeness: rates, codes, sites. `key`: the columns that pick out a row. */
  | { id: string; from: "table"; path: string; key: string[]; sheet?: string; title?: string; about?: string };

/**
 * Any read in the catalogue: help articles, policies, SharePoint or Drive files, products, past tickets. Fields are written
 * as paths into one item ("fields.summary"); in `with` and `link` they stand in braces: "https://help.example/{id}".
 */
export interface FromPlatform {
  id: string; from: "platform"; call: string; with?: Record<string, unknown>;
  /** What tells one item from another. Absent: "id". */
  key?: string;
  title: string; text: string[];
  link?: string; changed?: string;
  /** Items to leave out, by a field's value: { draft: true }. */
  not?: Record<string, unknown>;
  /** A second read for each item: its body, where the list leaves it out, or its file, where `file` says which field holds the name. */
  open?: { call: string; with: Record<string, unknown>; text?: string[]; file?: string };
  /** For readers "source": the read that works only for somebody who may see the item. Absent: `open`. */
  may?: { call: string; with: Record<string, unknown> };
  /** Most pages of the list. Absent: 200. */
  pages?: number;
}

/** What an agent's blueprint says about a base it uses. */
export interface BaseUse { base: string; when?: string; sources?: string[]; give?: number }

export interface Piece {
  /** "handbook/leave.md#annual-leave", with ".2" for the second piece under one heading. The same after every build while the heading stays. */
  id: string;
  base: string; source: string; title: string; heads: string[]; text: string;
  at: { page?: number; line?: number; link?: string };
  changed?: string;
  /** Any one of these may read it. Set for the people who build a base, never sent to a model. */
  readers?: string[];
  score?: number;
  /** "answer": agreed, give it word for word. "row": from a list, looked up exactly. Absent: prose or a table in a document. */
  kind?: "answer" | "row";
  /** Older than the base allows: what to say about it. */
  old?: string;
  /** The words of it that answer best, exactly as they stand in `text`. A row of a table has the line of its column names before it. */
  quote?: string;
}

/** What a build found, so a person can see what an agent knows before trusting it. */
export interface Built {
  base: string; at: string; documents: number; pieces: number; bytes: number;
  sources: BuiltSource[];
  /** What was not taken in, and why. A whole document, or part of one. */
  left: { what: string; why: string }[];
  /** Near copies. Only the newest is given to an agent. */
  same: { a: string; b: string }[];
  /** Two places that say different things about one matter, each with the words that differ. */
  against: Against[];
  /** Words in a document that read as orders to a model. They are given to agents as text like any other. */
  odd: { piece: Piece["id"]; says: string }[];
  tests: { ask: string; passed: boolean; found: string[]; /** The place of the right piece, from 1. */ place?: number; why?: string }[];
  /** How often the right piece was among the first five, and first. `by`: what the search used. */
  score?: { first5: number; first: number; of: number; by: "words" | "words and meaning" };
  /** What was read again and what was not. */
  read: { again: number; same: number; gone: number };
  seconds: number;
}
export interface BuiltSource {
  id: string; documents: number; pieces: number; readers: string[]; newest?: string; oldest?: string;
  /** It could not be reached, so what it gave last time is still here. */ kept?: string;
  /** Read from a practice platform, so all of it is invented. */ practice?: true;
}
export interface Against { a: Piece["id"]; b: Piece["id"]; about: string; says: [string, string]; /** Where both have a date: which was changed last. */ newer?: "a" | "b" }
