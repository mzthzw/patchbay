// The whole agent, written out for wherever it is to live: a code project for a cloud, a workflow for n8n or Make, an agent
// for somebody else's platform, a voice agent, or a set of tools. One blueprint, many outputs, and each says plainly what it
// carries whole, what it carries another way, and what the target cannot do.
import type { Blueprint, HostId } from "../blueprint/types.ts";
import type { Facts } from "../catalogue/facts.ts";
import type { Operation, Platform } from "../catalogue/types.ts";
import type { Base } from "../knowledge/types.ts";
import type { RuleBook } from "../rules/types.ts";
import type { Option } from "../options/types.ts";
import type { Fixed } from "../runtime/access.ts";
import type { Problem } from "../server/api.ts";

export type OutId =
  /** A project to run anywhere: src/hosts. */ | "project"
  /** Automation. */ | "n8n" | "make" | "zapier" | "power-automate" | "logic-apps" | "step-functions" | "node-red" | "activepieces" | "windmill" | "pipedream" | "workato"
  /** Somebody else's agent platform or kit. */ | "copilot-studio" | "m365-agent" | "agentforce" | "dify" | "flowise" | "langflow" | "langgraph" | "openai-agents" | "claude-agent" | "crewai"
  /** Voice. */ | "elevenlabs" | "vapi" | "retell"
  /** Its tools for other agents, and its papers. */ | "mcp" | "skill" | "openapi" | "handbook";

export interface Out {
  id: OutId; name: string; kind: "project" | "automation" | "agent" | "voice" | "tools" | "papers";
  /** Said with the version it was written for: "n8n 2.4". */
  for: string;
  /** How it is taken in, and the vendor's page that says so. */
  taken: { says: string; page: string }[];
  /**
   * How far the writing has been proved, by us, on this version.
   *   run      taken in by the real thing and run there, against the practice platforms
   *   opened   taken in by the real thing without an error
   *   shape    fits the vendor's published description or its published examples, and no more
   */
  proved: { level: "run" | "opened" | "shape"; on: string; version: string };
  /**
   * Whose login a call is made with there. Most automation tools keep one login and use it for everybody, so an agent that
   * works as each person would give whoever talks to it that one account's rights.
   *   own    the target has a way for each person to sign in as themselves, and the output uses it
   *   back   our small service, written with the output, holds each person's sign-in and makes the calls
   *   not    one login for all, and nothing to be done about it there
   */
  each: { how: "own" | "back" | "not"; says: string; page?: string };
}

/** How one thing in the blueprint is carried. Every tool, rule, start, flow, base, guard and front end has a line. */
export interface Carry {
  /** As src/exports/parts.ts names them: "tools.chase.steps.find", "rules.books.payables.PAY-04", "starts.0", "platforms.xero.rights". */
  at: string; says: string;
  /**
   *   own     the target's own part does it: an n8n Xero node, a Make router
   *   code    a step of code inside the target does it, written out in full
   *   back    the target asks a small service that is written out with it
   *   not     it cannot be done there
   */
  how: "own" | "code" | "back" | "not";
  part?: string;
  /** The platform meant, by its id in the catalogue, where one is. */
  platform?: string;
  /** What changes for people, or what to do instead. Always there with "not", and wherever a call is made with other rights than in the blueprint. */
  so?: string;
}

export interface Written {
  files: { path: string; text: string }[];
  carries: Carry[];
  /** Logins to make in the target, with the exact name each part expects and the scopes it needs. No secret is ever written. */
  logins: Login[];
  /** What to do, in order, to have it running. */
  next: { says: string; command?: string; page?: string }[];
  checked: { how: "run" | "opened" | "shape"; says: string }[];
}

/** `whose`: each person's own, or one account whose rights everybody who talks to the agent then has. */
export interface Login { platform: string; name: string; kind: string; scopes: string[]; where: string; whose: "each person" | "one for all" }

export interface Exporter {
  out: Out;
  /** Settings of this output, described as src/options does: whose login to use, one workflow or several. `write` gets them by id. */
  options?: Option[];
  /** What would be carried and how, before anything is written. */
  plan(agent: Whole): Carry[];
  /** The logins it would need there, before anything is written. */
  logins(agent: Whole): Login[];
  write(agent: Whole, options?: Record<string, unknown>): Promise<Written>;
  /** Against the target's own description, or the target itself where it can be run here. */
  check(written: Written): Promise<Problem[]>;
}
/**
 * The blueprint with everything it points at read in: rule books, bases, team members, code files. `calls` holds what it may
 * call and no more, by the id the blueprint writes; a call that is switched off is not here, so no output can hold it.
 */
export interface Whole {
  blueprint: Blueprint; books: RuleBook[]; bases: Base[]; team: Whole[];
  calls: Record<string, Operation>;
  platforms: Record<string, Platform>; facts: Record<string, Facts>;
  /** Files beside agent.yaml that steps run: { "code/match.ts": "export default …" }. */
  code: Record<string, string>;
  host?: HostId;
  /** What the company holds all its agents to, and sentences for the model that come from its settings. */
  fixed?: Fixed; told?: string[];
}

/** The other way: an automation a company has today, read into a blueprint, with what could not be read said line by line. */
export interface Importer { from: "n8n" | "make" | "node-red" | "logic-apps" | "step-functions" | "openapi"; knows(text: string): boolean; read(text: string): { patch: Record<string, unknown>; carries: Carry[]; left: string[] } }
