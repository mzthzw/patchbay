// What a face of the guide needs to do its work: agents on disk, the catalogue, connections, a conversation, tests, writing
// out. The server's routes and the terminal both go through one object of this shape, so what one can do the other can.
// Only what is marked with ? may be absent; a face then says that part is not here yet and goes on.
import type { Operation } from "../catalogue/types.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { AgentFull, AgentRow, Event, Parts, PlatformRow } from "../server/api.ts";
import type { Connection, ProofRow, Started } from "../server/connect.ts";
import type { Told } from "../cli/types.ts";

export interface Workshop {
  /** The repo, as an absolute path. */
  root: string;
  shelf: Shelf;

  agents(): Promise<AgentRow[]>;
  /** A new agent from what was asked, word for word. The name is made from it unless given. */
  create(asked: string, name?: string): Promise<AgentFull>;
  read(name: string): Promise<AgentFull>;
  /** A merge patch, as `change` in src/blueprint/file.ts takes. `by` is who the others are told did it. */
  patch(name: string, patch: unknown, by?: "page" | "terminal"): Promise<AgentFull>;
  /** Takes back the last change made here. Undefined: there is none. */
  undo(name: string): Promise<AgentFull | undefined>;
  remove(name: string): Promise<void>;

  platforms(): PlatformRow[];
  parts(): Parts;
  operation(id: string): Operation | undefined;

  /** Every platform of the agent, connected or not. */
  connections?(name: string): Promise<Connection[]>;
  connect?: {
    start(platform: string, how: { way: string; to: "sandbox" | "live"; fields: Record<string, string> }): Promise<Started>;
    check(platform: string): Promise<Connection>;
    confirm(platform: string, need: string, done: "yes" | "no"): Promise<Connection>;
    forget(platform: string): Promise<Connection>;
  };
  proof?(name: string): Promise<ProofRow[]>;

  /** What it says and does comes back through `on`. Resolves when it has finished or waits for a yes. */
  say?(name: string, said: { conversation?: string; text: string } | { conversation: string; approve: string; yes: boolean }): Promise<{ conversation: string }>;
  test?(name: string, how?: { on?: "practice" | "sandbox" | "live"; writes?: boolean }): Promise<{ name: string; passed: boolean; says?: string }[]>;
  write?(name: string, to?: string): Promise<{ path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[] }>;

  /** House settings: options/<name>.yaml. */
  houses(): Promise<{ name: string; title: string; set: Record<string, unknown>; fixed: string[] }[]>;

  on(hear: (event: Event) => void): () => void;
  tell(event: Told): void;
  /** Lets go of files and processes. */
  close(): Promise<void>;
}
