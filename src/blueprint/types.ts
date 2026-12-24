// The blueprint: one file (agent.yaml) that says everything about an agent. The project for any host and any front end is
// written from it, so moving an agent from Teams on Azure to Slack on AWS is a change of two lines.
//
// A large agent may be split. In the file, `instructions` may be { file: "instructions.md" }, and any item of `tools` and
// `flows` may be { file: "tools/billing.yaml" }, holding one of them or a list. Paths stay in the agent's own folder. The
// pieces are read, checked and changed as one; what is below is the whole, with the files already read in.
import type { Effect } from "../catalogue/types.ts";
import type { Flow, Team } from "../flows/types.ts";
import type { BaseUse } from "../knowledge/types.ts";

export interface Blueprint {
  patchbay: 1;
  /** Lowercase with dashes. Names the folder, the service and the cloud resources. */
  name: string;
  title: string;
  /** What it is for, in one sentence a colleague would say. */
  job: string;
  /** How it should work, in plain words. Becomes the system prompt together with what each part adds. */
  instructions: string;
  model: Model;
  /** What sets it going. An agent may have several. */
  starts: Start[];
  platforms: PlatformUse[];
  tools: Tool[];
  /** Calls it may find and make by itself, beyond its tools. An agent has tools, reach, or both. */
  reach?: Reach[];
  /** Bases in knowledge/ it may look things up in. */
  knowledge?: BaseUse[];
  /** What only the customer's own account can say: their codes, stages, channels, approvers. Values refer to them as `setting.x`. */
  settings?: Record<string, Setting>;
  /** Work that takes more than one answer. */
  flows?: Flow[];
  /** What it keeps between conversations, one entry for each kind. Absent: nothing. */
  memory?: Memory[];
  /** What it can do besides calling platforms. Absent: nothing more. See src/blueprint/abilities.ts for what has code behind it. */
  abilities?: Abilities;
  /** Other blueprints it works with. */
  team?: Team;
  rules: Rules;
  fronts: Front[];
  host: Host;
  /** Conversations and events it must handle, run against the practice platforms. */
  tests: Test[];
}

export interface Model {
  id: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  /** Who answers the model calls. "host": the host cloud's own service, so no extra account is needed. */
  through: "anthropic" | "host" | "bedrock" | "vertex" | "foundry";
}

export type Start =
  | { on: "message" }
  | { on: "schedule"; cron: string; zone: string; do: string }
  | { on: "event"; platform: string; event: string; do: string }
  | { on: "webhook"; path: string; do: string }
  | { on: "email"; address: string; do: string }
  | { on: "file"; where: string; do: string }
  /** Something has not happened by a time: a read is made then, and work starts where it finds nothing, or where `that` does not hold ("result.reports.length > 0"). */
  | { on: "nothing"; call: string; with?: Record<string, unknown>; that?: string; cron: string; zone: string; do: string }
  /** A figure passes a line. Read `every` so often; starts once each time it passes, and not again until it has been back. */
  | { on: "condition"; call: string; with?: Record<string, unknown>; figure: string; over?: number; under?: number; every: string; do: string }
  /** Another agent passes work to it. `from`: only these. */
  | { on: "agent"; from?: string[] };

export interface Memory {
  /** person: whoever it talks to. team: all who use it. case: one matter for as long as it lasts, such as a ticket. corrections: what people have put right, told to it before like work. */
  about: "person" | "team" | "case" | "corrections";
  /** What is worth keeping, in plain words. */
  keep: string;
  days: number;
  /** case: the kind of record it hangs on, e.g. "zendesk.ticket". */
  of?: string;
}

export interface Abilities {
  /** Files people send it, or that a platform holds. */
  read?: ("documents" | "scans" | "pictures" | "audio" | "video")[];
  /** `only` and `never` are sites: "example.com". `most`: searches and pages in one go. */
  web?: { search?: boolean; pages?: boolean; only?: string[]; never?: string[]; most?: number };
  /** Runs code for sums and data, in a sealed place with no way out to the network. */
  code?: boolean;
  make?: ("document" | "pdf" | "sheet" | "slides" | "picture")[];
  /** Works a screen in a browser where a system has no API. `at`: the only addresses it may open. */
  screens?: { at: string[]; for: string }[];
  /** `in`: people ring it. `out`: it rings people. */
  voice?: { in?: boolean; out?: boolean; language?: string };
}

export interface PlatformUse {
  /** A platform id in the catalogue. */
  id: string;
  /** Whose access is used: the person talking to the agent, or one account for all. */
  as: "person" | "service";
  /** Which of the platform's ways to sign in: the `kind` of one of its `auth` entries. */
  auth: string;
  /** Name used in the environment, when one platform is connected twice. Tools then write it in place of the platform's id. */
  alias?: string;
  /** What to ask for at sign-in. Absent: what the calls in use need and no more. */
  scopes?: string[];
  /** Blanks in the platform's address that are no secret, e.g. { instance: "northwind" }. Those left out become settings. */
  where?: Record<string, string>;
}

export interface Tool {
  /** What the model calls. */
  name: string;
  /** When to use it and what comes back, for the model. */
  use: string;
  input: Record<string, Field>;
  steps: Step[];
  /** Which parts of the last answer the model sees. Absent: all of it, cut to size. */
  give?: Record<string, string>;
  /** Overrides what the rules say for its strongest effect. */
  ask?: "never" | "always" | { over: number; field: string; currency?: string };
}

/** Every call of a platform with one of these effects, less `except`, or only those in `only`. Both hold ids with * for any part. */
export interface Reach { platform: string; effects: Effect[]; only?: string[]; except?: string[] }

export interface Field { type: "text" | "number" | "whole" | "yes/no" | "date" | "choice" | "list" | "file"; about: string; required?: boolean; choices?: string[]; /** Live choices for menus, from a read. */ from?: string }

/**
 * One call, a check, or a loop over an earlier answer. Values may refer to `input.x`, `steps.y.z`, `person.email`, `today`
 * (see src/runtime/values.ts). `with` holds the call's parameters and the fields of its body side by side.
 */
export type Step =
  | { id: string; call: string; with?: Record<string, unknown>; pages?: number; when?: string }
  | { id: string; each: string; do: Step[]; most: number; when?: string }
  | { id: string; stop: string; when: string }
  /** A file beside agent.yaml whose default export takes { input, steps, person, today } and returns a value. */
  | { id: string; code: string; when?: string };

/** `value`: known now. `call`: looked up when the agent first runs, and `give` says which part of the answer is wanted ("result.data.0.id"). Neither: asked for when it is set up. */
export interface Setting { about: string; type?: Field["type"]; value?: unknown; call?: string; with?: Record<string, unknown>; give?: string }

export interface Rules {
  /** Rule books in rules/ that it is held to, on top of what is here. */
  books?: string[];
  /** What each kind of effect needs. Defaults: read never, all else always. */
  ask: Partial<Record<Effect, "never" | "always">>;
  /** Who says yes: the person asking, or someone else, found by a read. */
  approver?: "person" | { platform: string; call: string; with?: Record<string, unknown>; field: string };
  /** Calls it may never make, as ids with * for any part (stopped in code), or sentences (told to the model). */
  never?: string[];
  spend?: { perDay: number; currency: string };
  /** Personal details kept out of logs, on top of the usual ones: names of fields. */
  hide?: string[];
}

export type FrontId = "teams" | "slack" | "google-chat" | "webex" | "zoom" | "discord" | "telegram" | "whatsapp" | "sms" | "email" | "voice" | "web" | "widget" | "api" | "mcp" | "a2a" | "cli";
export interface Front { id: FrontId; options?: Record<string, unknown> }

export type HostId = "azure-container-apps" | "azure-functions" | "aws-lambda" | "aws-ecs" | "aws-agentcore" | "gcp-cloud-run" | "cloudflare" | "vercel" | "kubernetes" | "docker" | "claude-managed-agents" | "local";
export interface Host { id: HostId; region?: string; options?: Record<string, unknown> }

export interface Test {
  name: string;
  /** Records the practice platforms start with, in place of the invented ones of the same kind: { "xero.Invoice": [{ InvoiceNumber: "INV-0042" }] }. */
  given?: Record<string, unknown[]>;
  /** The day it runs on. Absent: 2026-06-15, a Monday, so the answer is the same every time. */
  today?: string;
  /** Who is talking. Absent: an invented colleague. */
  person?: { id?: string; name?: string; email?: string };
  say?: string[];
  event?: unknown;
  /** How the person answers when asked. Absent: yes. "wait": nobody answers. */
  approve?: "yes" | "no" | "wait";
  /** What the model does when the test runs without one: the tools it calls and what it says, in order. */
  script?: Turn[];
  /** What must be true afterwards. */
  then: Expect[];
}
/** `use` is a tool's name. Values may refer to earlier answers as `results.<tool>`. */
export type Turn = { use: string; with?: Record<string, unknown> } | { say: string };
export type Expect =
  | { calls: string; with?: Record<string, unknown>; times?: number }
  | { never: string }
  | { asks: true }
  /** "xero.Invoice INV-0042": platform, kind of record, and its id, number or name. */
  | { record: string; is: Record<string, unknown> }
  | { answer: string };
