// What a face of the guide needs to do its work: agents on disk, the catalogue, connections, a conversation, tests, writing
// out. The server's routes and the terminal both go through one object of this shape, so what one can do the other can.
// Only what is marked with ? may be absent; a face then says that part is not here yet and goes on.
import type { Shelf } from "../blueprint/shelf.ts";
import type { Blueprint } from "../blueprint/types.ts";
import type { Told } from "../cli/types.ts";
import type { Out, Carry } from "../exports/types.ts";
import type { Risk } from "../guards/types.ts";
import type { House } from "../options/types.ts";
import type { Event, Problem } from "../server/api.ts";
import type { Connection, ProofRow, Started } from "../server/connect.ts";

/** An agent as it stands on disk. AgentFull has all of this and more. */
export interface Stand { blueprint: Blueprint; revision: string; problems: Problem[] }

export interface Workshop {
  /** The repo, as an absolute path. */
  root: string;
  shelf: Shelf;

  agents(): Promise<{ name: string; title: string; job: string }[]>;
  /** A new agent. A name that is taken gets a number. */
  create(name: string, blueprint: Partial<Blueprint>): Promise<{ name: string }>;
  read(name: string): Promise<Stand>;
  /** A merge patch, as `change` in src/blueprint/file.ts takes. The guide's own patches say themselves who put what in. */
  patch(name: string, patch: unknown, by?: "terminal" | "guide"): Promise<Stand>;
  /** Knowledge bases in this repo. */
  bases(): { name: string; title?: string }[];

  /** Every platform of the agent, connected or not. */
  connections?(name: string): Promise<Connection[]>;
  connect?: {
    start(platform: string, how: { way: string; to: "sandbox" | "live"; whose: "person" | "service"; fields: Record<string, string> }): Promise<Started>;
    check(platform: string): Promise<Connection>;
    confirm(platform: string, need: string, done: "yes" | "no"): Promise<Connection>;
    forget(platform: string): Promise<Connection>;
  };
  proof?(name: string): Promise<ProofRow[]>;
  risks?(name: string): Promise<Risk[]>;
  outs?(name: string): Promise<{ out: Out; carries?: Carry[] }[]>;

  /** What it says and does comes back through `on`. Resolves when it has finished or waits for a yes. */
  say?(name: string, said: { conversation?: string; text: string } | { conversation: string; approve: string; yes: boolean }): Promise<{ conversation: string }>;
  test?(name: string, how?: { on?: "practice" | "sandbox" | "live"; writes?: boolean }): Promise<{ name: string; passed: boolean; says?: string }[]>;
  write?(name: string, to?: string): Promise<{ path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[] }>;
  /** Runs one of our own commands, given as after `patchbay`: "pull shopify". False: it did not end well, and `note` said why. */
  run?(command: string, note: (line: string) => void): Promise<boolean>;

  /** House settings, merged from options/*.yaml. */
  house?(): House | undefined;

  on?(hear: (event: Event) => void): () => void;
  tell?(event: Told): void;
  /** Lets go of files and processes. */
  close(): Promise<void>;
}
