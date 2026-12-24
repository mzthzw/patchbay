// One conversation about the work in a repo, shared by the page and the person's own coding-agent session in the terminal.
// It is a list of what happened that only grows, in .patchbay/talk/. Whoever answers is behind one interface, so the page and
// the list cannot tell a session in the terminal from a model with a key, or from nobody at all.

/** joined: a session the person has open. started: one Patchbay started. model: a model with a key. none: nobody, so the guide answers. */
export type Kind = "joined" | "started" | "model" | "none";

/** What a message is about, as the person picked it out. `at`: a part by its id ("tools.chase"), a test's name or a try's id, a file's name. */
export interface About { kind: "part" | "words" | "run" | "fault" | "file" | "platform" | "agent"; says: string; agent?: string; at?: string; /** words: those picked out. */ words?: string }
/** Where the person is, as the page last said. `reads`: the page in words, with [part ids], no secrets. */
export interface Page { at: string; title?: string; agent?: string; part?: string; reads?: string }

export interface Cost { /** Only where the carrier says it, or the price is known. */ usd?: number; in?: number; out?: number; cached?: number; model?: string }

/** One thing in a change: a row in the list, a field on the page. `at` is where it stands ("tools.chase.ask"), `part` the piece it belongs to. */
export interface Row { part: string; at: string; says: string; was?: string; now?: string; platform?: string }

/** `set` is the id of the message something was done for. */
export type Entry = { /** Its place in the list, from 1. */ n: number; at: number } & (
  | { type: "said"; id: string; by: "person" | "agent"; side: "page" | "terminal"; text: string; to?: Kind; about?: About[]; page?: Pick<Page, "at" | "agent" | "part">; /** The message this answers. */ set?: string; /** It ends with a question for the person. */ asks?: true }
  | { type: "looked"; set: string; says: string }
  | { type: "changed"; id: string; set: string; agent: string; by: "agent" | "guide"; why?: string; /** Revisions. */ was: string; now: string; rows: Row[] }
  | { type: "undone"; set: string }
  /** The person has looked at these. */
  | { type: "seen"; agent: string; parts: string[] }
  | { type: "went"; set: string; to: string; part?: string; agent?: string; says?: string }
  /** The person pressed stop. */
  | { type: "stop"; set: string }
  | { type: "ended"; set: string; how: "done" | "stopped" | "failed" | "limit"; says?: string; fix?: string; cost?: Cost }
  /** The person handed a waiting message to another. */
  | { type: "passed"; set: string; to: Kind }
  /** A secret was typed. Not what it was: only that it went no further, and the field it belongs in. */
  | { type: "secret"; set?: string; what: string; open?: string }
);
export type EntryOf<T extends Entry["type"]> = Extract<Entry, { type: T }>;
type Bare<E> = E extends unknown ? Omit<E, "n" | "at"> : never;
/** An entry before it has a place. */
export type Note = Bare<Entry>;

/** What only an open page needs, and nobody keeps: words as they come, and what is being done this moment. */
export type Live = { type: "text"; set: string; text: string } | { type: "doing"; set: string; says: string } | { type: "state"; state: State };

/** A session that answers from a terminal. */
export interface Session { id: string; name: string; /** wait: it holds chat_wait. queue: messages are put in its queue. */ how: "wait" | "queue"; /** The vendor's id for it, for a queue or for opening it again. */ thread?: string; /** It is waiting for the next message, and not at work on something. */ free: boolean; since: number }

export interface Offer { kind: Kind; name: string; ready: boolean; /** Why not, or what it runs on. */ says?: string; fix?: string }
/** GET /api/talk gives { entries, state }. */
export interface State {
  /** Who answers the next message. */
  carrier: Kind;
  /** "Claude Code in the terminal", "claude-opus-5-6", "No session". */
  name: string;
  sessions: Session[];
  /** Others that could answer, for a person to choose. */
  offers: Offer[];
  /** The message being answered. */
  working?: string;
  /** Messages not taken yet, oldest first. */
  waiting: string[];
  spent: number; limit: number;
  /** How to bring a session in: typed in the session itself, and how to open one where none is open. */
  join: { says: string; type: string; open: { name: string; command: string }[] };
  /** The started session, to open in a terminal: "claude --resume 5f0c…". */
  resume?: string;
}

/** What a carrier is given. */
export interface Message {
  id: string; text: string; about: About[]; page?: Page;
  /** What was said before, oldest first, for one that was not there. */
  before: { by: "person" | "agent"; text: string }[];
}
/** What a carrier tells as it works. */
export type Heard =
  | { type: "text"; text: string }
  | { type: "doing"; says: string }
  | { type: "looked"; says: string }
  | { type: "said"; text: string; asks?: boolean }
  | { type: "went"; to: string; part?: string; agent?: string; says?: string };
export interface Ended { how: EntryOf<"ended">["how"]; says?: string; fix?: string; cost?: Cost }

/** Somebody who answers. */
export interface Carrier {
  kind: Kind;
  /** Looks whether it could answer now. Costs nothing. */
  open(): Promise<Offer>;
  /** Answers one message, telling what it does as it goes. It ends when the answer has, and never throws. */
  send(message: Message, hear: (what: Heard) => void, signal: AbortSignal): Promise<Ended>;
  close(): Promise<void>;
}
