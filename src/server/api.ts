// What passes between the page in the browser and the server on this machine. Both sides import this file.
// agent.yaml on disk is the truth. The page and the terminal both change it, and each sees the other's changes at once.
import type { Blueprint, FrontId, HostId } from "../blueprint/types.ts";
import type { Category, Effect } from "../catalogue/types.ts";
import type { Run } from "../flows/types.ts";
import type { Built } from "../knowledge/types.ts";
import type { Part } from "../runtime/parts.ts";
import type { ConnectEvent } from "./connect.ts";

/** GET /api/platforms */
export interface PlatformRow { id: string; name: string; vendor: string; category: Category; does: string; logo: Logo; calls: Record<Effect, number>; auth: string[]; /** Its description has to be fetched or supplied first. */ need?: "pull" | "own" }
/** From catalogue/logos/logos.json. A platform with no entry there comes with colour #6b6b6b and no file. */
export interface Logo { /** Under /logos/. Absent: draw the name. */ file?: string; /** Brand colour, for the cable. */ colour: string; /** Mark for dark ground, where the usual one would not show. */ dark?: string; /** Needs a white tile on dark ground. */ tile?: boolean }

/** GET /api/find?q=&platforms=a,b&effects=read,create&limit=20 */
export interface Hit { id: string; platform: string; title: string; record: string; effect: Effect; score: number }
/** GET /api/calls/:id gives Operation from the catalogue. */

/** GET /api/parts */
export interface Parts { fronts: Choice<FrontId>[]; hosts: Choice<HostId>[]; models: Choice<string>[]; /** Coding agents found on this machine. */ workers: { id: "claude" | "codex" | "cursor" | "none"; name: string; version?: string }[] }
export interface Choice<T> { id: T; name: string; logo: Logo; does: string; needs: string[]; cost?: string }

/** GET /api/agents, POST /api/agents { job }, GET /api/agents/:name, PATCH /api/agents/:name (JSON merge patch on the blueprint; a list of named things may also be patched by name, { tools: { chase: { use: "..." }, old: null } }; send the revision it was made from in If-Match, 409 when it has moved on), DELETE moves it to agents/.removed */
export interface AgentRow { name: string; title: string; job: string; platforms: string[]; fronts: FrontId[]; host: HostId; changed: string; state: State }
export type State = { step: StepId; problems: number; tests?: { passed: number; of: number }; written?: string };
export type StepId = "job" | "platforms" | "actions" | "connect" | "knowledge" | "rules" | "flow" | "front" | "host" | "try" | "write";
export interface AgentFull { blueprint: Blueprint; revision: string; problems: Problem[]; state: State; files: { path: string; bytes: number }[]; /** What the blueprint's reach amounts to. */ reach?: { platform: string; calls: Partial<Record<Effect, number>>; scopes: string[] }[] }
/** Where in the blueprint (names stand for items of named lists: "tools.chase.steps.find.with.where"), what is wrong in plain words, and changes that would put it right, most likely first. */
export interface Problem { at: string; /** The file it is in, where that is not agent.yaml. */ file?: string; line?: number; step: StepId; level: "stop" | "note"; says: string; /** Page the rule comes from, where it is one of the vendor's. */ from?: string; fixes?: { label: string; patch: unknown }[] }

/** POST /api/agents/:name/suggest { step } : calls, tools, rules that fit the job, from search alone when no model is reachable. */
export interface Suggestion { id: string; step: StepId; label: string; why: string; patch: unknown; effect?: Effect; calls?: string[] }

/** POST /api/agents/:name/work { say } : hands a piece of work to the coding agent in the terminal. POST …/stop ends it. */
/** POST /api/agents/:name/say { conversation?, text } | { conversation, approve: string, yes: boolean } : talk to it, against the practice platforms. */
/** POST /api/agents/:name/test. POST /api/agents/:name/write { to? } */

/** GET /api/rules : { name, title, about, rules: number }[]. GET /api/rules/:book gives RuleBook and its revision. PATCH as for an agent. POST …/check gives Checked. */
/** GET /api/knowledge : Base & { built?: Built }. POST /api/knowledge/:base/build. POST …/ask { ask, as? } gives { pieces: Piece[], says? }. */
/** GET /api/agents/:name/runs gives Run[], newest first. */

/** GET /api/events (server-sent). Every event has a number; a page that reconnects asks for those it missed. */
export type Event = { n: number; at: number; agent?: string } & (
  | { type: "changed"; revision: string; by: "page" | "terminal" | "file"; paths: string[] }
  | { type: "work"; run: string; state: "started" | "done" | "failed" | "stopped"; says?: string }
  | { type: "line"; run: string; kind: "say" | "command" | "output" | "file" | "error"; text: string }
  | { type: "say"; conversation: string; id: string; text: string; done: boolean }
  | { type: "part"; conversation: string; id: string; part: Part }
  | { type: "call"; conversation: string; id: string; call: string; platform: string; effect: Effect; state: "asking" | "running" | "done" | "refused" | "failed"; send?: unknown; got?: unknown; ms?: number; says?: string }
  | { type: "test"; name: string; state: "running" | "passed" | "failed"; says?: string }
  | { type: "wrote"; path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[]; secrets: { name: string; about: string; where: string }[] }
  | { type: "catalogue"; platforms: string[]; state: "pulling" | "ready" | "failed"; done: number; of: number }
  | { type: "built"; base: string; state: "running" | "done" | "failed"; done?: number; of?: number; built?: Built; says?: string }
  | { type: "run"; run: Run }
  /** Something the agent worked out that could be kept. Its patch is applied only when a person says so. */
  | { type: "suggest"; suggestion: Suggestion }
  | ConnectEvent
);

export type { Part } from "../runtime/parts.ts";
