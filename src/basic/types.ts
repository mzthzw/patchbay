// The basic face of an agent: what its blueprint says, as sentences whose parts can be pressed and changed.
import type { Blueprint } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";

/** What has to be known besides the blueprint. All of it may be missing; then the sentence says less, never something else. */
export interface Known {
  /** A call of the catalogue, by its id with the platform's own name in front. */
  call(id: string): Act | undefined;
  /** Amounts in what is sent to a call that it counts in pence, by their path, as people write them. */
  coins?(id: string, sent: Record<string, unknown>, use?: "smallest" | "whole"): Record<string, string>;
  /** A platform's name as people say it. */
  platform(id: string): string | undefined;
  /** Titles of bases, rule books and other agents, by their name here. */
  base?(name: string): string | undefined;
  book?(name: string): string | undefined;
  agent?(name: string): string | undefined;
}
export interface Act { id: string; title: string; record: string; effect: Effect; alias?: string }

/** Text, or a part of it. `own`: words somebody wrote, shown as they are and in no list of ours. */
export type Bit = string | Part | { own: string };
export interface Part {
  /** The name of the part it stands for (src/guide/parts.ts), with the path inside it after that: "tools.chase.ask". Unique on the page. */
  id: string;
  says: string;
  own?: true;
  /** What it comes to in the system itself, said when it is opened: "creates notes". */
  means?: string;
  /** How it is changed where it stands. Absent: pressing it says more, and leads to its place in Advanced. */
  edit?: Edit;
  /** Shown as it is, with a mark: a platform. */
  platform?: string;
}
export interface Choice { id: string; says: string; note?: string; platform?: string }
export type Patch = Record<string, unknown>;
export type Edit =
  | { kind: "text"; ask: string; value: string; long?: boolean; put: (v: string) => Patch }
  | { kind: "one"; ask: string; value: string; options: Choice[]; put: (v: string) => Patch; /** An amount that belongs to one of the options. */ amount?: { on: string; value: number | null; currency: string; put: (v: number) => Patch } }
  | { kind: "some"; ask: string; value: string[]; options: Choice[]; /** Why it cannot be empty. */ least?: string; put: (v: string[]) => Patch }
  | { kind: "number"; ask: string; value: number | null; unit?: string; least?: number; /** May be taken away altogether. */ none?: string; put: (v: number | null) => Patch }
  | { kind: "money"; ask: string; value: number | null; currency: string; none?: string; put: (v: number | null) => Patch }
  | { kind: "when"; ask: string; value: { cron: string; zone: string }; put: (v: { cron: string; zone: string }) => Patch };

export type About = "job" | "when" | "who" | "reads" | "does" | "knows" | "work" | "limits" | "signing" | "where";
export interface Sentence {
  /** Lasts as long as what it says is there. */
  id: string;
  about: About;
  bits: Bit[];
  /** Where in the blueprint what it says stands, names for items of named lists. Nothing is said that is not under one of these. */
  at: string[];
  /** The calls with an effect that it tells of. */
  tells?: string[];
  /** Where Advanced has the same thing: a step of the agent, and the part to open there. */
  open: Place;
}
export interface Place { step: "job" | "platforms" | "actions" | "connect" | "knowledge" | "rules" | "guards" | "flow" | "front" | "host" | "try" | "write"; part?: string }

export const text = (s: Pick<Sentence, "bits">) => s.bits.map((b) => typeof b === "string" ? b : "own" in b && typeof b.own === "string" ? b.own : (b as Part).says).join("");
export const partsIn = (s: Pick<Sentence, "bits">) => s.bits.filter((b): b is Part => typeof b !== "string" && "id" in b);
export type { Blueprint };
