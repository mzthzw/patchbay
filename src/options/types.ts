// Every setting an agent can have, described once. The page, the terminal, the checker and the coding agent all read this
// list, so a setting added here can be found, explained, changed and checked everywhere with nothing more to write.

export interface Option {
  /** For good: "answers.length", "calls.at-once", "voice.interrupt". */
  id: string;
  group: Group;
  label: string;
  /** What changes for the people using the agent, in one or two sentences. No praise, no jargon left unexplained. */
  about: string;
  /** Where it is kept in agent.yaml: "model.effort", "fronts[slack].options.threads". */
  at: string;
  value: Kind;
  /** What happens when nothing is said. A function of the rest where that is wiser, with its reason. */
  usual: unknown | { from: string; why: string };
  /** 1: asked in the guide. 2: shown with its step. 3: under "All settings". */
  depth: 1 | 2 | 3;
  /** Shown only when this holds for the blueprint: "fronts has slack", "platforms.length > 1". */
  when?: string;
  /** What it costs or risks, when it does: money, speed, privacy. */
  mind?: string;
  /** Other options to look at when this one is changed. */
  with?: string[];
  /** Hosts, front ends or models that cannot do it, with the vendor's page that says so. */
  not?: { where: string; why: string; page?: string }[];
}

export type Group = "answers" | "model" | "starts" | "people" | "platforms" | "actions" | "calls" | "knowledge" | "memory" | "rules" | "approvals" | "limits" | "flow" | "team" | "abilities" | "front" | "voice" | "handover" | "privacy" | "records" | "host" | "release" | "testing";

export type Kind =
  | { is: "yes/no" }
  | { is: "choice"; of: { id: string; label: string; about?: string }[]; many?: boolean }
  | { is: "number"; least?: number; most?: number; step?: number; unit?: string }
  | { is: "text"; long?: boolean; most?: number; like?: string }
  | { is: "time" } | { is: "span" } | { is: "colour" } | { is: "file"; types: string[] }
  | { is: "list"; of: Kind } | { is: "map"; key: string; of: Kind }
  /** Chosen from the customer's own account or the catalogue: people, channels, calls, fields. */
  | { is: "pick"; from: string; many?: boolean };

/** Settings that go together, kept by a company and used by all its agents: options/<name>.yaml. An agent may still differ. */
export interface House { patchbay: 1; name: string; title: string; set: Record<string, unknown>; /** Those an agent may not change. */ fixed?: string[] }
