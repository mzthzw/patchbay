// A command, as the terminal and the MCP server both offer it. Rules, knowledge and flows each keep their own in
// src/<part>/commands.ts and export them as `commands`; they are found and mounted from there, with no list to add to.
import type { Catalogue } from "../catalogue/index.ts";
import type { ReadOptions } from "../runtime/ports.ts";
import type { Event } from "../server/api.ts";

export interface Command {
  /** As typed after `patchbay`: "rules check". Over MCP it is "rules_check". */
  name: string;
  /** One line that says when to use it. It is all a coding agent sees when it chooses. */
  about: string;
  args: Arg[];
  /** What it touches. "read": nothing changes. "files": files in this repo. "outside": a real account, or a model that costs money. */
  does: "read" | "files" | "outside";
  /** Only for a person at a terminal or the page: it is not offered over MCP, and refuses when a coding agent runs it. */
  person?: boolean;
  /** It puts something to a model through `here.think` where there is one. Without this the terminal does not look for one. */
  thinks?: true;
  run(given: Record<string, any>, here: Here): Promise<Result>;
}

export interface Arg {
  name: string; about: string;
  type: "text" | "number" | "yes/no" | "list";
  /** Given by its place, in the order listed: `rules check payments`. Absent: as `--name value`. */
  place?: boolean;
  required?: boolean;
  choices?: string[];
}

export interface Result {
  /** What a reader needs: short, exact, and naming the place of anything wrong. */
  text: string;
  /** The same as data, for --json, MCP and the page. */
  data: unknown;
  /** False makes the command end with 1. */
  ok?: boolean;
  /** Commands that make sense next, in full: "patchbay kb ask hr-policies \"...\"". */
  next?: string[];
}

/** Thrown for a mistake by whoever ran the command. It is shown as it stands, with no stack. */
export class Mistake extends Error { override name = "Mistake"; next: string[]; constructor(says: string, next: string[] = []) { super(says); this.next = next; } }

/** What a command has to work with. */
export interface Here {
  /** The repo, as an absolute path. Files are read and written under it and nowhere else. */
  root: string;
  catalogue: Catalogue;
  /** Runs one call of a platform and gives its answer (paged reads and files as in src/runtime/ports.ts, and failed reads as `Unread`), on the practice platform unless a person has connected it and says otherwise. `as`: the email of the person asking. */
  call(id: string, given?: Record<string, unknown>, options?: { on?: "practice" | "sandbox" | "live"; as?: string } & ReadOptions): Promise<unknown>;
  /** Asks a model for some fields back. Absent when none can be reached: do what can be done without, and say so. */
  think?(ask: { system: string; say: string; gives: Record<string, unknown> }): Promise<Record<string, unknown>>;
  /** Progress, for a person waiting. Never part of the result. */
  note(line: string): void;
  /** Tells an open bench. */
  tell(event: Told): void;
  /** Stops when the person does. */
  signal: AbortSignal;
  /** Who is asking, set by whatever began the command and never read from what it was given. `person: true` refuses the last two. */
  caller: Caller;
}
/** person: at a terminal or on the page. coding agent: over MCP, or started by `work`. chat: the agent on the page. */
export type Caller = "person" | "coding agent" | "chat";
export type Told = Event extends infer E ? (E extends { type: string } ? Omit<E, "n" | "at"> : never) : never;
