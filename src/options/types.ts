// Every setting an agent can have, described once. The page, the terminal, the checker and the coding agent all read this
// list, so a setting added here can be found, explained, changed and checked everywhere with nothing more to write.
//
// Where they are kept: a setting that has a natural place in the blueprint is kept there ("model.effort"). The rest are kept
// in a part named after their group ("answers.length"), and those of one front end or host under its own options. The types
// and the schema of those parts are made from this list (places.ts, schema.ts), so they cannot drift from it.

export interface Option {
  /** For good: "answers.length", "calls.at-once", "voice.interrupt". */
  id: string;
  group: Group;
  label: string;
  /** What changes for the people using the agent, in one or two sentences. No praise, no jargon left unexplained. */
  about: string;
  /** As the guide would ask it. Only for depth 1. */
  ask?: string;
  /** Where it is kept in agent.yaml: "model.effort", "fronts[slack].options.threads". [*] is each item of a list. */
  at: string;
  value: Kind;
  usual: Usual;
  /** 1: asked in the guide. 2: shown with its step. 3: under "All settings". */
  depth: 1 | 2 | 3;
  /** Shown only when this holds, in the language of src/runtime/values.ts over `View`: `fronts.id contains "slack"`. */
  when?: string;
  /** What it costs or risks, when it does: money, speed, privacy. */
  mind?: string;
  /** Other options to look at when this one is changed. */
  with?: string[];
  /** Hosts, front ends or models that cannot do it, with the vendor's page that says so. */
  not?: { where: string; why: string; page?: string }[];
  /** What the model is told: one sentence with {value} in it, or one for each choice ("yes" and "no" for a switch). Absent: it is held to by code alone. */
  tell?: string | Record<string, string>;
}

/** What happens when nothing is said. The first of `or` that holds is taken, otherwise `is`. null: it is left off, or found some other way that `why` names. */
export interface Usual { is: unknown; why: string; or?: { when: string; is: unknown; why: string }[] }

/** What `when` may look at: the blueprint, and these worked out from it. */
export interface View {
  /** The strongest things its tools and reach do: "read", "send", "money". */
  does: string[];
  /** People outside the company write to it or hear from it. */
  outside: boolean;
  /** Which cloud: "azure", "aws", "gcp", "cloudflare", "vercel", "own". */
  cloud: string;
  /** How many tools it has. */
  size: number;
}

export type Group = "answers" | "model" | "starts" | "people" | "platforms" | "actions" | "calls" | "knowledge" | "memory" | "rules" | "approvals" | "limits" | "flow" | "team" | "abilities" | "front" | "voice" | "handover" | "privacy" | "records" | "host" | "release" | "testing";

export type Kind =
  | { is: "yes/no" }
  | { is: "choice"; of: { id: string; label: string; about?: string }[]; many?: boolean }
  | { is: "number"; least?: number; most?: number; step?: number; unit?: string }
  | { is: "text"; long?: boolean; most?: number; like?: string }
  /** "09:30" and "3 days". */
  | { is: "time" } | { is: "span"; least?: string; most?: string } | { is: "colour" } | { is: "file"; types: string[] }
  | { is: "list"; of: Kind } | { is: "map"; key: string; of: Kind }
  /** Several fields together, once for each line of a table: who says yes from which amount. */
  | { is: "rows"; fields: Record<string, { label: string; value: Kind }> }
  /** Chosen from the customer's own account or the catalogue: people, channels, calls, fields. */
  | { is: "pick"; from: "people" | "groups" | "channels" | "calls" | "fields" | "platforms" | "agents" | "bases" | "zones" | "currencies" | "languages" | "models" | "voices"; many?: boolean };

/** A setting as shown for one agent. */
export type Shown = Omit<Option, "usual"> & {
  /** For a setting that is there once for each of something: which one. `id` then ends in it: "platforms.as[xero]". */
  of?: string;
  /** Set in the blueprint. Absent: the usual value holds. */
  now?: unknown;
  usual: unknown; why: string;
  house?: { name: string; value: unknown; fixed: boolean };
  /** Those of `not` that hold for this agent. */
  cannot?: { where: string; why: string; page?: string }[];
  /** False: nothing reads it yet. Such a setting is never shown to people. */
  used: boolean;
};

/** Settings that go together, kept by a company and used by all its agents: options/<name>.yaml. An agent may still differ. */
export interface House { patchbay: 1; name: string; title: string; set: Record<string, unknown>; /** Those an agent may not change. */ fixed?: string[] }
