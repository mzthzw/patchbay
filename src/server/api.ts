// What passes between the page in the browser and the server on this machine. Both sides import this file.
// agent.yaml on disk is the truth. The page and the terminal both change it, and each sees the other's changes at once.
import type { Blueprint, FrontId, HostId } from "../blueprint/types.ts";
import type { Category, Effect } from "../catalogue/types.ts";

/** GET /api/platforms */
export interface PlatformRow { id: string; name: string; vendor: string; category: Category; does: string; logo: Logo; calls: Record<Effect, number>; auth: string[]; /** Its description has to be fetched or supplied first. */ need?: "pull" | "own" }
export interface Logo { /** Under /logos/. Absent: draw the name. */ file?: string; /** Brand colour, for the cable. */ colour: string; /** Mark for dark ground, where the usual one would not show. */ dark?: string }

/** GET /api/find?q=&platforms=a,b&effects=read,create&limit=20 */
export interface Hit { id: string; platform: string; title: string; record: string; effect: Effect; score: number }
/** GET /api/calls/:id gives Operation from the catalogue. */

/** GET /api/parts */
export interface Parts { fronts: Choice<FrontId>[]; hosts: Choice<HostId>[]; models: Choice<string>[]; /** Coding agents found on this machine. */ workers: { id: "claude" | "codex" | "cursor" | "none"; name: string; version?: string }[] }
export interface Choice<T> { id: T; name: string; logo: Logo; does: string; needs: string[]; cost?: string }

/** GET /api/agents, POST /api/agents { job }, GET /api/agents/:name, PATCH /api/agents/:name (JSON merge patch on the blueprint), DELETE moves it to agents/.removed */
export interface AgentRow { name: string; title: string; job: string; platforms: string[]; fronts: FrontId[]; host: HostId; changed: string; state: State }
export type State = { step: StepId; problems: number; tests?: { passed: number; of: number }; written?: string };
export type StepId = "job" | "platforms" | "actions" | "rules" | "front" | "host" | "try" | "write";
export interface AgentFull { blueprint: Blueprint; revision: string; problems: Problem[]; state: State; files: { path: string; bytes: number }[] }
/** Where in the blueprint, what is wrong in plain words, and changes that would put it right. */
export interface Problem { at: string; step: StepId; level: "stop" | "note"; says: string; fixes?: { label: string; patch: unknown }[] }

/** POST /api/agents/:name/suggest { step } : calls, tools, rules that fit the job, from search alone when no model is reachable. */
export interface Suggestion { id: string; step: StepId; label: string; why: string; patch: unknown; effect?: Effect; calls?: string[] }

/** POST /api/agents/:name/work { say } : hands a piece of work to the coding agent in the terminal. POST …/stop ends it. */
/** POST /api/agents/:name/say { conversation?, text } | { conversation, approve: string, yes: boolean } : talk to it, against the practice platforms. */
/** POST /api/agents/:name/test. POST /api/agents/:name/write { to? } */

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
);

/** What an agent can show. Every front end draws these its own way. */
export type Part =
  | { kind: "text"; text: string }
  | { kind: "facts"; title?: string; facts: { name: string; value: string }[]; link?: string }
  | { kind: "table"; title?: string; columns: { name: string; align?: "right" }[]; rows: string[][]; more?: number }
  | { kind: "choice"; id: string; about: string; choices: { value: string; label: string; note?: string }[]; many?: boolean }
  | { kind: "form"; id: string; about: string; fields: { name: string; label: string; type: "text" | "number" | "date" | "choice" | "file"; value?: string; choices?: string[]; required?: boolean }[] }
  | { kind: "approval"; id: string; about: string; platform: string; effect: Effect; facts: { name: string; value: string; was?: string }[] }
  | { kind: "file"; name: string; type: string; bytes: number; url: string }
  | { kind: "done"; about: string; link?: string }
  | { kind: "problem"; says: string; next?: string };
