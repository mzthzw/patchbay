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
import type { Allow, Blueprint, CallUse, Field, FrontId, HostId } from "../blueprint/types.ts";
import type { Category, Effect } from "../catalogue/types.ts";
import type { Carry, Out, OutId, Written } from "../exports/types.ts";
import type { Run } from "../flows/types.ts";
import type { Attack, Risk, Tried } from "../guards/types.ts";
import type { Base, Built } from "../knowledge/types.ts";
import type { LearnEvent } from "../learn/types.ts";
import type { House, Shown } from "../options/types.ts";
import type { Ruling } from "../rules/types.ts";
import type { May } from "../runtime/access.ts";
import type { Part } from "../runtime/parts.ts";
import type { Handed } from "../live/types.ts";
import type { Clash } from "../blueprint/versions.ts";
import type { Connection, ConnectEvent } from "./connect.ts";

/** 409: both changes, side by side. Where `clash.both` is empty the same patch may be sent again with `clash.now`. */
export interface Refused { error: string; next?: string[]; clash: Clash }
/** change: all of it. try: talk to it and run its tests on the practice platforms, and see everything it is made of. */
export type Right = "change" | "try";
/** GET /api/me : who this page is open for. One person on their own machine is the owner. */
export interface Me { id: string; name: string; owner: boolean; /** By agent; "*" for the rest. */ may: Record<string, Right> }
/**
 * GET /api/people. POST /api/people { name, may } gives { person, open }: an address with a key of their own, shown once.
 * PATCH /api/people/:id { may }. DELETE ends it at once, open pages too. Only the owner. What a person tries runs as them:
 * their own conversations, nobody else's sign-ins, and they answer no yes that is asked of another.
 */
export interface Guest { id: string; name: string; may: Record<string, Right>; since: string; last?: string }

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

/** GET /api/agents, POST /api/agents { job }, GET /api/agents/:name, PATCH /api/agents/:name (JSON merge patch on the blueprint; a list of named things may also be patched by name, { tools: { chase: { use: "..." }, old: null } }; send the revision it was made from in If-Match), DELETE moves it to agents/.removed */
export interface AgentRow { name: string; title: string; job: string; platforms: string[]; fronts: FrontId[]; host: HostId; changed: string; state: State }
export type State = { step: StepId; problems: number; tests?: { passed: number; of: number }; written?: string };
/** "write" is shown as Outputs. */
export type StepId = "job" | "platforms" | "actions" | "connect" | "knowledge" | "rules" | "guards" | "flow" | "front" | "host" | "try" | "write";
export interface AgentFull { blueprint: Blueprint; revision: string; problems: Problem[]; state: State; files: { path: string; bytes: number }[]; /** Whether whoever is asking may change it. Absent: they may. */ may?: Right; /** What the blueprint's reach amounts to. */ reach?: { platform: string; calls: Partial<Record<Effect, number>>; scopes: string[] }[] }
/** Where in the blueprint (names stand for items of named lists: "tools.chase.steps.find.with.where"), what is wrong in plain words, and changes that would put it right, most likely first. */
export interface Problem { at: string; /** The file it is in, where that is not agent.yaml. */ file?: string; line?: number; step: StepId; level: "stop" | "note"; says: string; /** Page the rule comes from, where it is one of the vendor's. */ from?: string; /** Not wrong, but still to be found out from the customer's own account: a field they added, a code, who approves. */ open?: "field" | "code" | "approver" | "setting"; fixes?: { label: string; patch: unknown }[] }

/** POST /api/agents/:name/suggest { step } : calls, tools, rules that fit the job, from search alone when no model is reachable. */
export interface Suggestion { id: string; step: StepId; label: string; why: string; patch: unknown; effect?: Effect; calls?: string[] }

/** POST /api/agents/:name/work { say } : hands a piece of work to the coding agent in the terminal. POST …/stop ends it. */
/** POST /api/agents/:name/say { conversation?, text } | { conversation, approve: string, yes: boolean } : talk to it, against the practice platforms. */
/** POST /api/agents/:name/test. POST /api/agents/:name/write { to? } */

/** GET /api/rules : { name, title, about, rules: number }[]. GET /api/rules/:book gives RuleBook and its revision. PATCH as for an agent. POST …/check gives Checked. */
/** GET /api/knowledge : Base & { built?: Built }. POST /api/knowledge/:base/build. POST …/ask { ask, as? } gives { pieces: Piece[], says? }. */
/** GET /api/agents/:name/runs gives Run[], newest first. */

// ---- Home, and what waits for a person

/** GET /api/home : everything wired as it is now. The page listens to the events to keep it moving. */
export interface Home {
  platforms: { id: string; name: string; logo: Logo; agents: string[]; state: Connection["state"]; to?: "sandbox" | "live"; account?: string }[];
  agents: (AgentRow & { live: number; last?: RunRow; tests?: { passed: number; of: number; at: string } })[];
  fronts: { id: FrontId; name: string; logo: Logo; agents: string[] }[];
  /** One cable: an agent to a platform or a front end, and what goes along it. */
  wires: { agent: string; platform?: string; front?: FrontId; effects: Partial<Record<Effect, number>> }[];
  live: RunRow[];
  needs: Need[];
  /** The last seven days, all agents together. */
  week: { runs: number; failed: number; empty: number; missed: number; calls: number; writes: number; tokens: number };
}
/** Most pressing first. `open` is the page's own address where it is dealt with: "/a/invoice-chaser/connect". */
export type Need = { says: string; since: string; open: string; agents: string[] } & (
  | { kind: "yes"; waiting: string }
  | { kind: "handed"; handed: string }
  | { kind: "sign-in"; platform: string }
  | { kind: "question"; ask: string }
  | { kind: "failed"; run: string }
  | { kind: "missed"; missed: Missed }
  | { kind: "wrong"; problems: number }
);

/** GET /api/waiting : what waits for a person, oldest first: a yes that was asked for, and work handed over to somebody. ?agent= and ?kind= narrow it. */
export type Waits = Waiting | HandedOver;
/** Work an agent gave to a person (src/live/types.ts), as it stands. Closed ones are left out. */
export interface HandedOver extends Handed { kind: "handed"; title: string; since: string; /** Who it is meant for: a group or a name. */ to: string; on: "practice" | "sandbox" | "live" }
/** POST /api/waiting/:id for one of these: { take: true } | { say: string } | { back: string } (a note for the agent, which goes on) | { close: string }. It gives { waiting: HandedOver | null }. 409 when somebody else has taken it. */
export interface Waiting {
  kind: "yes";
  id: string; agent: string; title: string;
  run: string; conversation?: string;
  since: string; until?: string;
  /** Who it runs as, and who has to say yes. */
  asker: string; who: string;
  says: string;
  /** Everything it covers. One yes is for all of it, exactly as shown. */
  writes: { call: string; title: string; platform: string; effect: Effect; send: unknown; /** Where a value came from, when it came from outside: { "to": "an email from ama@northwind.example" }. */ from?: Record<string, string> }[];
  /** What asked for it: a setting, a rule, or a value that came from outside. */
  because: { says: string; rule?: string; from?: string }[];
  /** More than yes or no is wanted. */
  form?: Record<string, Field>;
  on: "practice" | "sandbox" | "live";
}
/** POST /api/waiting/:id for a yes: { yes, says?, form? } gives { waiting: null } once it has gone on, or the Waiting as it now stands where a second yes is needed. 409 when what would be written has changed since it was shown. */

// ---- Runs

/** GET /api/runs?agent=&state=&platform=&on=&q=&before=&limit= gives { runs: RunRow[], more?: string }. */
export interface RunRow {
  id: string; agent: string; title: string;
  /** What set it going. */
  start: { on: "message" | "schedule" | "event" | "webhook" | "email" | "file" | "nothing" | "condition" | "agent" | "test"; says: string; front?: FrontId; platform?: string };
  /** Whose rights it had. Absent: an account of its own. */
  person?: string;
  on: "practice" | "sandbox" | "live";
  /**
   * done   it ended, and did something: a write, an answer to somebody
   * empty  it ended well and did nothing. `says` gives the reason where one is known: nothing was found, a step was passed over
   * failed it could not go on
   */
  state: "running" | "waiting" | "done" | "empty" | "failed" | "stopped";
  says: string;
  began: string; ended?: string;
  calls: number; writes: number; asked: number;
  /** It was handed over to a person: the id in /api/waiting. */
  handed?: string;
  tokens?: { in: number; out: number; cached: number }; model?: string;
  /** The version of the agent it ran on from start to end. */
  version: string;
}
/** GET /api/runs/:id. POST /api/runs/:id/stop. DELETE takes it out of the list and off the disk. */
export interface RunFull extends RunRow { steps: RunStep[]; flow?: Run; changed: Changed[] }
export interface RunStep {
  id: string; at: string; ms?: number;
  kind: "person" | "agent" | "think" | "tool" | "call" | "yes" | "rule" | "look up" | "hand over" | "error";
  /** The step it is part of: a call within a tool. */
  in?: string;
  says?: string;
  tool?: string; call?: string; platform?: string; effect?: Effect; title?: string;
  /** Whose sign-in made the call. */
  as?: string;
  state?: "running" | "done" | "asking" | "refused" | "failed" | "passed over";
  /** 0: nothing answered. */
  status?: number;
  send?: unknown; got?: unknown;
  /** Names of fields left out of both. */
  hidden?: string[];
  /** Whether it could go ahead, and the setting that said so. */
  may?: Pick<May, "go" | "from" | "says">;
  rulings?: Ruling[];
  asked?: { who: string; answer: "yes" | "no" | "waiting" | "too late"; by?: string; at?: string };
}
/** A start that should have come and did not: a timetable that was passed, or a webhook or event gone quiet against its usual rhythm. GET /api/missed. */
export interface Missed { agent: string; start: number; says: string; due: string; last?: string; /** Quiet starts: how often it usually comes, worked out from the last weeks. */ usual?: string; /** Likely reason, where one can be seen: "Nothing was running at 08:00". */ why?: string }

/** One thing done outside, kept for good and apart from the run. */
export interface Changed {
  id: string; run: string; version: string; at: string;
  agent: string; platform: string; on: "practice" | "sandbox" | "live";
  effect: Effect; call: string;
  /** "Invoice INV-0042", "Message to #finance". */
  what: string;
  as?: string;
  /** The call that takes it back, where the catalogue has one, ready filled in. Absent: `cannot` says why. */
  undo?: { call: string; with: Record<string, unknown>; says: string };
  cannot?: string;
  undone?: { at: string; by: string };
}

// ---- Versions

/** GET /api/agents/:name/versions, newest first. The first is the agent as it stands. */
export interface Version {
  revision: string; at: string;
  by: "page" | "terminal" | "file" | "guide" | "coding agent";
  /** What changed from the one before, in words: "Refunds over 200 now ask". */
  says: string[];
  problems: number; tests?: { passed: number; of: number };
  runs: number; changed: number;
  /** Written out as this version. */
  written?: string[];
}
/** GET /api/agents/:name/versions/:revision : that version whole, what going back to it would change, and what the versions since have done outside, which going back does not undo. */
export interface VersionFull extends Version { blueprint: Blueprint; back: { says: string[]; patch: unknown }; since: Changed[] }
/** POST /api/agents/:name/versions/:revision/back gives AgentFull. POST /api/agents/:name/undo takes back the last change. */
/** GET /api/changed?agent=&version=&run= gives Changed[]. POST /api/changed/undo { ids } gives { waiting: string[] }: each undo is a write like any other, and asks. */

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
export interface AccessCall { id: string; title: string; effect: Effect; scopes?: string[]; may: Pick<May, "go" | "from" | "says">; set?: Allow | CallUse; tools: string[]; deprecated?: true }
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
/** What comes from files a person brings is in src/server/readings.ts. */

/** The guide (src/guide/types.ts). GET /api/agents/:name/plan gives Plan, POST { without } puts it in the agent. GET /api/agents/:name/guide?step= gives Where. POST { ask, value } or { ask | step | "all", decide: true } gives { agent, where, did }. */
/** Settings. GET /api/options?agent= gives Shown[]. PATCH /api/agents/:name/options { id: value or null } gives AgentFull. */
/** GET /api/settings, PATCH /api/settings : what the company has said for all its agents. */
export interface Settings {
  house: House; options: Shown[];
  people: { id: string; name: string; email?: string; groups: string[] }[];
  groups: { id: string; about: string; people: number }[];
  models: { through: string; state: "ready" | "not signed in" | "not looked"; says?: string }[];
  workers: Parts["workers"];
  /** Tokens by agent and month. No prices are kept here: they change. */
  spend: { month: string; agent: string; model: string; in: number; out: number; cached: number }[];
}

/** GET /api/agents/:name/guards. PATCH { on: { "<risk>.<guard>": boolean }, accept: { "<risk>": { why } | null } } gives the same. POST …/guards/attack { risks? } runs the attacks and tells them as events. */
export interface GuardsFull { risks: Risk[]; attacks: Attack[]; tried: Tried[]; revision: string }

/** GET /api/outs gives (Out & { logo })[]. GET /api/agents/:name/outs/:out gives OutPlan. POST …/outs/:out { options? } writes it: the event "wrote" says when it is done, and GET …/outs/:out/written gives Written. */
export interface OutPlan { out: Out; carries: Carry[]; options: Shown[]; logins: Written["logins"]; written?: { at: string; revision: string; path: string } }

/** GET /api/events (server-sent). Every event has a number; a page that reconnects asks for those it missed. */
export type Event = { n: number; at: number; agent?: string } & (
  | { type: "changed"; revision: string; by: "page" | "terminal" | "file"; paths: string[] }
  | { type: "work"; run: string; state: "started" | "done" | "failed" | "stopped"; says?: string }
  | { type: "line"; run: string; kind: "say" | "command" | "output" | "file" | "error"; text: string }
  | { type: "say"; conversation: string; id: string; text: string; done: boolean }
  | { type: "part"; conversation: string; id: string; part: Part }
  | { type: "call"; conversation: string; id: string; call: string; platform: string; effect: Effect; state: "asking" | "running" | "done" | "refused" | "failed"; send?: unknown; got?: unknown; ms?: number; says?: string }
  | { type: "test"; name: string; state: "running" | "passed" | "failed"; says?: string }
  | { type: "wrote"; out?: OutId; path: string; files: { path: string; bytes: number }[]; next: { say: string; command: string }[]; secrets: { name: string; about: string; where: string }[] }
  | { type: "catalogue"; platforms: string[]; state: "pulling" | "ready" | "failed"; done: number; of: number }
  | { type: "built"; base: string; state: "running" | "done" | "failed"; done?: number; of?: number; built?: Built; says?: string }
  | { type: "run"; run: Run }
  /** A run of any kind began, went on or ended. `step` is the one that changed. */
  | { type: "ran"; run: RunRow; step?: RunStep }
  | { type: "waiting"; waiting: Waiting; state: "asked" | "yes" | "no" | "too late" }
  | { type: "handed"; handed: HandedOver }
  | { type: "missed"; missed: Missed }
  | { type: "tried"; tried: Tried }
  /** Something the agent worked out that could be kept. Its patch is applied only when a person says so. */
  | { type: "suggest"; suggestion: Suggestion }
  | ConnectEvent
  | LearnEvent
);

export type { Part } from "../runtime/parts.ts";
