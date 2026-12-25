// What passes between the page in the browser and the server on this machine. Both sides import this file.
// agent.yaml on disk is the truth. The page and the terminal both change it, and each sees the other's changes at once.
//
// Every answer that is not a success is { error, next? }: what is wrong in plain words, and what to do about it.
//
// Saving. Whatever can be changed is read with its revision, and a save says in If-Match which one it was made from. This
// holds for every write to an agent (its blueprint, plan, options, guards, going back, undo), a rule book, a base, a reading
// and the settings. Without If-Match the answer is 428. Over a newer change it is 409 and a Refused: nothing was saved.
//
// Who. Somebody may be let in to try an agent and not to change it. A write of theirs is answered 403 { error, next, may }.
import type { Allow, Blueprint, CallUse, FrontId, HostId } from "../blueprint/types.ts";
import type { Category, Effect } from "../catalogue/types.ts";
import type { Carry, Out, OutId, Written } from "../exports/types.ts";
import type { Attack, Risk, Tried } from "../guards/types.ts";
import type { Handed, Notice } from "../live/types.ts";
import type { ToldOf } from "../runtime/telling.ts";
import type { Base, Built } from "../knowledge/types.ts";
import type { LearnEvent } from "../learn/types.ts";
import type { House, Shown } from "../options/types.ts";
import type { RuleBook } from "../rules/types.ts";
import type { May } from "../runtime/access.ts";
import type { Part } from "../runtime/parts.ts";
import type { Changed, On, RunFull, RunRow, RunStep, Waiting } from "../runtime/run.ts";
import type { Tested } from "../runtime/trial.ts";
export type { Changed, On, RunFull, RunRow, RunStep, Tested, Waiting };
import type { Known as PathKnown, Path, taken } from "../path/index.ts";
import type { Clash } from "../blueprint/versions.ts";
export type { Held } from "./really.ts";
import type { ConnectEvent } from "./connect.ts";

/** 409: both changes, side by side. Where `clash.both` is empty the same patch may be sent again with `clash.now`. */
export interface Refused { error: string; next?: string[]; clash: Clash }
/** change: all of it. try: talk to it and run its tests on the practice platforms, and see everything it is made of. */
export type Right = "change" | "try";
/** GET /api/me : who this page is open for. One person on their own machine is the owner. */
export interface Me { id: string; name: string; owner: boolean; /** By agent; "*" for the rest. */ may: Record<string, Right> }
/**
 * GET /api/people. POST /api/people { name, may } gives { person, open }: an address with a key of their own, shown once.
 * PATCH /api/people/:id { may }. DELETE ends it at once, open pages too. Only the owner. What a person tries runs as them:
 * their own conversations and nobody else's sign-ins.
 */
export interface Guest { id: string; name: string; may: Record<string, Right>; since: string; last?: string }

/** GET /api/platforms */
export interface PlatformRow { id: string; name: string; vendor: string; category: Category; does: string; logo: Logo; calls: Record<Effect, number>; auth: string[]; /** Its description has to be fetched or supplied first. */ need?: "pull" | "own" }
/** From catalogue/logos/logos.json. A platform with no entry there comes with colour #6b6b6b and no file. */
export interface Logo { /** Under /logos/. Absent: draw the name. */ file?: string; /** Brand colour, for the cable. */ colour: string; /** Mark for dark ground, where the usual one would not show. */ dark?: string; /** Needs a white tile on dark ground. */ tile?: boolean }

/** GET /api/platforms/:id/events gives PlatformEvent[] of src/catalogue/types.ts, the vendor's own names for what it tells of. Empty where its list was not found. */
/** GET /api/platforms/:id/calls gives CallsOf[], one for each kind of record. With ?record= or ?q= it gives CallRow[], 400 at most. */
export interface CallsOf { record: string; calls: Partial<Record<Effect, number>> }
export interface CallRow { id: string; title: string; effect: Effect; method: string; path: string; record: string; deprecated?: true }

/** GET /api/find?q=&platforms=a,b&effects=read,create&limit=20 */
export interface Hit { id: string; platform: string; title: string; record: string; effect: Effect; score: number }
/** GET /api/calls/:id gives Operation from the catalogue. */

/** GET /api/parts */
export interface Parts { fronts: Choice<FrontId>[]; hosts: Choice<HostId>[]; models: Choice<string>[]; /** Coding agents found on this machine. */ workers: { id: "claude" | "codex" | "cursor" | "none"; name: string; version?: string }[] }
export interface Choice<T> { id: T; name: string; logo: Logo; does: string; needs: string[]; cost?: string }

/** GET /api/agents, POST /api/agents { job }, GET /api/agents/:name, PATCH /api/agents/:name (JSON merge patch on the blueprint; a list of named things may also be patched by name, { tools: { chase: { use: "..." }, old: null } }; send the revision it was made from in If-Match), DELETE moves it to agents/.removed */
export interface AgentRow { name: string; title: string; job: string; platforms: string[]; fronts: FrontId[]; host: HostId; changed: string; state: State }
export type State = { step: StepId; problems: number; tests?: { passed: number; of: number }; written?: WrittenOut[] };
/** Where it was written out to, newest first. `changed`: it is no longer as it was then. */
export interface WrittenOut { to: OutId; path: string; at: string; revision: string; changed: boolean }
/** "write" is shown as Outputs. */
export type StepId = "job" | "platforms" | "actions" | "connect" | "knowledge" | "rules" | "guards" | "flow" | "front" | "host" | "try" | "write";
export interface AgentFull { blueprint: Blueprint; revision: string; problems: Problem[]; state: State; files: { path: string; bytes: number }[]; /** Whether whoever is asking may change it. Absent: they may. */ may?: Right; /** What the blueprint's reach amounts to. */ reach?: { platform: string; calls: Partial<Record<Effect, number>>; scopes: string[] }[] }
/** Where in the blueprint (names stand for items of named lists: "tools.chase.steps.find.with.where"), what is wrong in plain words, and changes that would put it right, most likely first. */
export interface Problem { at: string; /** The file it is in, where that is not agent.yaml. */ file?: string; line?: number; step: StepId; level: "stop" | "note"; says: string; /** Page the rule comes from, where it is one of the vendor's. */ from?: string; /** Not wrong, but still to be found out from the customer's own account: a field they added, a code, who approves. */ open?: "field" | "code" | "approver" | "setting"; fixes?: { label: string; patch: unknown }[] }

/** POST /api/agents/:name/suggest { step } : calls, tools, rules that fit the job, from search alone when no model is reachable. */
export interface Suggestion { id: string; step: StepId; label: string; why: string; patch: unknown; effect?: Effect; calls?: string[] }

/** POST /api/agents/:name/work { say } : hands a piece of work to the coding agent in the terminal. POST …/stop ends it. */

/** GET /api/rules : { name, title, about, rules: number }[]. GET /api/rules/:book gives BookFull. PATCH as for an agent, gives BookFull. POST /api/rules { name, title?, about? } makes one. POST …/check gives Checked. */
export type BookFull = RuleBook & { revision: string; /** What is wrong in the file, by line. */ faults: { line?: number; at: string; says: string }[]; /** That use it. */ agents: string[] }
/** GET /api/knowledge : Base & { built?: Built }. POST /api/knowledge/:base/build. POST …/ask { ask, as? } gives { pieces: Piece[], says? }. */

// ---- Trying it

/**
 * An agent runs here only to be tried while it is being made: said something to, played a test, or one call of it made. Tries
 * are kept in the agent's own folder, git-ignored, the last hundred.
 *
 * GET /api/agents/:name/tries?kind=&limit= gives TryRow[], newest first. GET …/tries/:id gives TryFull. DELETE takes one away. POST …/tries/:id/stop.
 * GET …/tries/:id/test?name= gives the Test that holds it to what came of that try, and saves nothing. The page puts it in like any other change.
 * POST /api/agents/:name/say { conversation?, text, as?, on?, files? } gives { conversation, run }. `as`: a name from its tests' people.
 * POST /api/agents/:name/say { conversation, approve, yes, says?, form?, as? } answers what it asked there. `form`: what a step of a flow asks for beside the yes, by the names in the waiting one's `form`. 409 with { waiting } when what would be written has changed since.
 * POST /api/agents/:name/say { conversation, after: "3 days" } lets time pass there, on practice, for the flows and questions that wait for it.
 * POST /api/agents/:name/say { conversation, handed: <id>, act: "take" | "say" | "back" | "close", by?, text? } does what the colleague it was handed to would do. The person sees what they `say`. It answers { conversation, run }.
 *   While a person has a conversation, what is said to the agent is passed on to them and it answers nothing, or a draft that stands in `handed[].drafts`.
 * POST /api/agents/:name/say { conversation, stop: true }.
 * POST /api/agents/:name/start { start, event?, on? } plays work that begins by itself. `start`: its number from 0, or "hire.0" for the first start of the flow "hire". It gives { conversation, run }, or { says } when there was no reason to start.
 * POST /api/agents/:name/test { tests?: string[], model?: true } plays its tests, from their scripts or with the real model. The events "ran" and "test" tell how it goes.
 * POST /api/agents/:name/try { call, with } makes one call on the practice platform and gives Tried1.
 * On practice everybody is invented, so the record keeps their addresses; secrets and what `rules.hide` names are out of it everywhere.
 * `on`: "practice", the usual, or "sandbox" or "live" for a platform signed in to under Connections. On live every write asks, whatever the agent says.
 */
export interface TryRow { id: string; kind: "say" | "start" | "test"; says: string; at: string; on: On; /** A test: whether it passed. */ ok?: boolean; state: RunRow["state"]; conversation: string; revision: string; calls: number; writes: number; /** "script" or a model. */ by: string }
export interface TryFull extends TryRow { runs: RunFull[]; tested?: Tested; /** What it still asks. */ waiting: Waiting[]; /** Who was told by code, without the model, in this conversation: a desk it was handed to, or whoever `watch` names. */ told?: ToldOf[]; /** What was handed to a person, and how it stands. */ handed?: Handed[] }
export interface Tried1 { ms: number; sent: { method: string; url: string; body?: unknown }; status: number; got: unknown; says?: string }

/**
 * The whole way through it (src/path). GET /api/agents/:name/path?version= gives PathFull. GET …/path/play?test=|try= gives Play.
 * POST …/path/try { test | say | event, whatIf? } plays it on the practice platforms and gives { run }.
 */
export interface PathFull { path: Path; known: PathKnown; taken: ReturnType<typeof taken> }

/**
 * On a real account. `on` in say, start and test: "practice", "sandbox" or "live". Left out of say and start, each platform is
 * what was chosen for it (PlatformUse.on), where the owner is signed in to that; for anybody else it is practice.
 * POST /api/agents/:name/test { on: "sandbox" | "live", writes?: true } holds its calls to the account, reads first, and gives
 * { held: Held[], on, notes }. `writes`: in a sandbox, what its tests create is made there too.
 * GET /api/agents/:name/proof gives ProofRow[], GET …/made gives Made[] (both in connect.ts). POST …/made/clear { ids } takes those
 * out again and gives { id, name, ok, says }[]: naming them is the yes.
 */

// ---- Versions

/** GET /api/agents/:name/versions, newest first. The first is the agent as it stands. */
export interface Version {
  revision: string; at: string;
  by: "page" | "terminal" | "file" | "guide" | "coding agent" | "chat"; why?: string;
  /** What changed from the one before, in words: "Refunds over 200 now ask". */
  says: string[];
  problems: number; tests?: { passed: number; of: number };
  /** Written out as this version. */
  written?: string[];
}
/** GET /api/agents/:name/versions/:revision : that version whole, and what going back to it would change. */
export interface VersionFull extends Version { blueprint: Blueprint; back: { says: string[]; patch: unknown } }
/** POST /api/agents/:name/versions/:revision/back gives AgentFull. POST /api/agents/:name/undo takes back the last change. */

/** GET /api/agents/:name/added gives Added[] (src/live/types.ts): what stands in it that nobody asked for, by whom and why. PATCH { keep?: string[], leaveOut?: string[] } gives { agent: AgentFull, also: string[] }, `also` being what went with it. */

// ---- What it may do, down to the call

/** GET /api/agents/:name/access/:platform : counts, quick for thousands of calls. ?record= gives AccessCall[] for one kind, ?q= those found by words. It is changed by PATCH /api/agents/:name on `platforms.<id>.access`. */
export interface AccessTree {
  platform: string; name: string; calls: number;
  /** What the whole platform and each effect come to. `set`: said in the blueprint, not worked out. */
  all: { is: "read" | "write" | "none"; set: boolean };
  effects: Partial<Record<Effect, { calls: number; may: Allow; from: string; set: boolean }>>;
  records: AccessRecord[];
  rights: Rights;
}
export interface AccessRecord {
  record: string;
  /** For each effect: how many calls, and how many of them go ahead, ask, or are off. */
  effects: Partial<Record<Effect, { calls: number; yes: number; ask: number; no: number }>>;
  /** Its tools use some of these. */
  used: number;
  /** Something is set on it or on one of its calls. */
  set: boolean;
}
/** POST /api/agents/:name/tool { call } : the Tool that would make one call, named and with its fields, saved by nobody. */
export interface AccessCall { id: string; title: string; effect: Effect; method: string; path: string; record: string; scopes?: string[]; may: Pick<May, "go" | "from" | "says">; set?: Allow | CallUse; tools: string[]; deprecated?: true }
/** What a sign-in asks for, worked out from the calls that are on. */
export interface Rights {
  scopes: { id: string; says?: string; calls: number }[];
  /** Where the platform has no right as narrow as what is set: "Xero has one right for all bank transactions, so the sign-in could also change them. Only the setting here stops it." */
  wide: { scope: string; says: string }[];
  /** The platform's token does not follow a person's rights: an app-only token, a key. With the vendor's page. */
  apart?: { says: string; from?: string };
}

// ---- Library, guide, settings, guards, outputs

/** GET /api/library */
export interface Library { platforms: number; calls: number; jobs: number; bases: (Base & { built?: Built; agents: string[] })[]; books: { name: string; title: string; about: string; rules: number; agents: string[] }[]; flows: { id: string; title: string; about: string; agent: string; steps: number }[] }
/** GET /api/library/jobs?q=&area=&limit= : jobs to start from, in the words people use. POST /api/agents { job, from: id } begins one. */
export interface JobRow { id: string; area: string; ask: string; who: string; platforms: string[]; size: "small" | "medium" | "large" | "very large" }
export interface Jobs { jobs: JobRow[]; areas: { id: string; n: number }[]; of: number }
/** What comes from files a person brings is in src/server/readings.ts. */

/** The guide (src/guide/types.ts). GET /api/agents/:name/plan gives Plan, POST { without } puts it in the agent. GET /api/agents/:name/guide?step= gives Where. POST { ask, value } or { ask | step | "all", decide: true } gives { agent, where, did }. */
/** Settings. GET /api/options?agent= gives Shown[]. PATCH /api/agents/:name/options { id: value or null } gives AgentFull. */
/** GET /api/settings, PATCH /api/settings { title?, set?: { id: value or null }, fixed? } : what the company has said for all its agents. POST /api/models/:through { key } keeps a key in this machine's keychain. GET /api/parts?again looks for coding agents again. */
export interface Settings {
  house: House; options: Shown[];
  people: { id: string; name: string; email?: string; groups: string[] }[];
  groups: { id: string; about: string; people: number }[];
  models: { through: string; state: "ready" | "not signed in" | "not looked"; says?: string }[];
  workers: Parts["workers"];
}

/** GET /api/agents/:name/guards. PATCH { on: { "<risk>.<guard>": boolean }, accept: { "<risk>": { by, why } | null } } gives the same; 422 where a guard is not there, or who accepts and why is not said.
 *  POST …/guards/attack { risks? } gives { attacks } at once and tells each as { type: "tried" } when it is done; 409 while one runs. POST …/guards/attack/stop: what was already tried stays.
 *  Of an attack: `cannot` says why it cannot be tried yet. Of what was tried: `unclear` counts neither as held nor as got through; `byCode` says whether it holds whatever the model does. */
export interface GuardsFull { risks: Risk[]; attacks: Attack[]; tried: Tried[]; revision: string }

/** GET /api/outs gives (Out & { logo })[]. GET /api/agents/:name/outs/:out gives OutPlan. POST …/outs/:out { options? } writes it: the event "wrote" says when it is done, and GET …/outs/:out/written gives Written. */
export interface OutPlan { out: Out; carries: Carry[]; options: Shown[]; logins: Written["logins"]; written?: { at: string; revision: string; path: string } }

/** GET /api/events (server-sent). Every event has a number; a page that reconnects asks for those it missed. */
export type Event = { n: number; at: number; agent?: string } & (
  | { type: "changed"; revision: string; by: Version["by"]; paths: string[] }
  | { type: "work"; run: string; state: "started" | "done" | "failed" | "stopped"; says?: string }
  | { type: "line"; run: string; kind: "say" | "command" | "output" | "file" | "error"; text: string }
  | { type: "say"; conversation: string; id: string; text: string; done: boolean }
  | { type: "part"; conversation: string; id: string; part: Part }
  | { type: "call"; conversation: string; id: string; call: string; platform: string; effect: Effect; state: "asking" | "running" | "done" | "refused" | "failed"; send?: unknown; got?: unknown; ms?: number; says?: string }
  | { type: "test"; name: string; state: "running" | "passed" | "failed"; says?: string }
  | { type: "wrote"; out?: OutId; path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[]; secrets: { name: string; about: string; where: string }[] }
  | { type: "catalogue"; platforms: string[]; state: "pulling" | "ready" | "failed"; done: number; of: number }
  | { type: "built"; base: string; state: "running" | "done" | "failed"; done?: number; of?: number; /** Read by now. */ pieces?: number; built?: Built; says?: string }
  /** A run of any kind began, went on or ended. `step` is the one that changed. */
  | { type: "ran"; run: RunRow; step?: RunStep }
  | { type: "waiting"; waiting: Waiting; state: "asked" | "yes" | "no" | "too late" }
  /** Somebody is told by code, or could not be (`failed`). */
  | { type: "told"; conversation: string; notice: Notice }
  /** It was handed to a person, or that person did something with it. */
  | { type: "handed"; conversation: string; handed: Handed }
  | { type: "tried"; tried: Tried }
  /** Something the agent worked out that could be kept. Its patch is applied only when a person says so. */
  | { type: "suggest"; suggestion: Suggestion }
  | ConnectEvent
  | LearnEvent
);

export type { Part } from "../runtime/parts.ts";
