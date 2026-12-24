// The blueprint: one file (agent.yaml) that says everything about an agent. The project for any host and any front end is
// written from it, so moving an agent from Teams on Azure to Slack on AWS is a change of two lines.
import type { Effect } from "../catalogue/types.ts";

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
  knowledge?: Knowledge[];
  /** What it keeps between conversations. Absent: nothing. */
  memory?: { about: "person" | "team" | "record"; keep: string; days: number };
  /** Other blueprints it may pass work to. */
  team?: { agent: string; when: string }[];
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
  | { on: "file"; where: string; do: string };

export interface PlatformUse {
  /** A platform id in the catalogue. */
  id: string;
  /** Whose access is used: the person talking to the agent, or one account for all. */
  as: "person" | "service";
  /** Which of the platform's ways to sign in. */
  auth: string;
  /** Name used in the environment, when one platform is connected twice. */
  alias?: string;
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

export interface Field { type: "text" | "number" | "whole" | "yes/no" | "date" | "choice" | "list" | "file"; about: string; required?: boolean; choices?: string[]; /** Live choices for menus, from a read. */ from?: string }

/** One call, a check, or a loop over an earlier answer. Values may refer to `input.x`, `steps.y.z`, `person.email`, `today`. */
export type Step =
  | { id: string; call: string; with?: Record<string, unknown>; pages?: number; when?: string }
  | { id: string; each: string; do: Step[]; most: number }
  | { id: string; stop: string; when: string }
  | { id: string; code: string };

export interface Knowledge { from: "folder" | "site" | "platform"; at: string; refresh?: string }

export interface Rules {
  /** What each kind of effect needs. Defaults: read never, all else always. */
  ask: Partial<Record<Effect, "never" | "always">>;
  /** Who says yes: the person asking, or someone else, found by a read. */
  approver?: "person" | { platform: string; call: string; field: string };
  never?: string[];
  spend?: { perDay: number; currency: string };
  /** Personal details kept out of logs. */
  hide?: string[];
}

export type FrontId = "teams" | "slack" | "google-chat" | "webex" | "zoom" | "discord" | "telegram" | "whatsapp" | "sms" | "email" | "voice" | "web" | "widget" | "api" | "mcp" | "a2a" | "cli";
export interface Front { id: FrontId; options?: Record<string, unknown> }

export type HostId = "azure-container-apps" | "azure-functions" | "aws-lambda" | "aws-ecs" | "aws-agentcore" | "gcp-cloud-run" | "cloudflare" | "vercel" | "kubernetes" | "docker" | "claude-managed-agents" | "local";
export interface Host { id: HostId; region?: string; options?: Record<string, unknown> }

export interface Test {
  name: string;
  /** Records the practice platforms start with, on top of their own. */
  given?: Record<string, unknown[]>;
  say?: string[];
  event?: unknown;
  /** What must be true afterwards. */
  then: Expect[];
}
export type Expect =
  | { calls: string; with?: Record<string, unknown>; times?: number }
  | { never: string }
  | { asks: true }
  | { record: string; is: Record<string, unknown> }
  | { answer: string };
