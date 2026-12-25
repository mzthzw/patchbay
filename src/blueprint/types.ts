// The blueprint: one file (agent.yaml) that says everything about an agent. The project for any host and any front end is
// written from it, so moving an agent from Teams on Azure to Slack on AWS is a change of two lines.
//
// A large agent may be split. In the file, `instructions` may be { file: "instructions.md" }, and any item of `tools` and
// `flows` may be { file: "tools/billing.yaml" }, holding one of them or a list. Paths stay in the agent's own folder. The
// pieces are read, checked and changed as one; what is below is the whole, with the files already read in.
import type { Places } from "../options/places.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Flow, Team } from "../flows/types.ts";
import type { BaseUse } from "../knowledge/types.ts";
import type { Handover, Reason, Watch } from "../live/types.ts";
import type { Per } from "../rules/types.ts";

export interface Blueprint extends Places {
  patchbay: 1;
  /** Lowercase with dashes. Names the folder, the service and the cloud resources. */
  name: string;
  title: string;
  /** What it is for, in one sentence a colleague would say. */
  job: string;
  /** What the person asked for, in their own words and whole. */
  asked?: string;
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
  /** What holds it back besides its rules, and the risks somebody has seen and chosen to leave. */
  guards?: Guards;
  /** Who takes over when somebody asks for a person, or when it should not go on alone. */
  handover?: Handover;
  /** Who is told, by code, when it cannot go on. */
  watch?: Watch;
  fronts: Front[];
  host: Host;
  /** Conversations and events it must handle, run against the practice platforms. */
  tests: Test[];
  /**
   * Who put in what, and why: the guide's questions by their id, and the parts of the agent by name ("platforms.xero",
   * "tools.chase", "rules.ask.send"). Any face can go on where another stopped, and what nobody asked for can be shown.
   * `since`, `kept`: when it came in, and when a person said to keep it. A running agent never reads it.
   */
  guide?: Record<string, { by: "person" | "guide" | "known" | "agent"; why?: string; value?: unknown; since?: string; kept?: string }>;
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
  /**
   * Whose rights it works with. person, the usual: each signs in as themselves, and it can do there only what they can.
   * service: one account for everybody, so whoever talks to it has that account's rights.
   */
  as: "person" | "service";
  /** Which of the platform's ways to sign in: the `kind` of one of its `auth` entries. */
  auth: string;
  /** With `as: person`: the account for work that starts with nobody there, on a timetable or an event. Never used while somebody is talking to it. */
  alone?: { auth: string; scopes?: string[] };
  /** Name used in the environment, when one platform is connected twice. Tools then write it in place of the platform's id. */
  alias?: string;
  /** What to ask for at sign-in. Absent: what the calls in use need and no more. */
  scopes?: string[];
  /** What it is tried on. Absent: not chosen yet, so the practice platform. */
  on?: "practice" | "sandbox" | "live";
  /** Blanks in the platform's address that are no secret, e.g. { instance: "northwind" }. Those left out become settings. */
  where?: Record<string, string>;
  /** How it counts money, where its own description does not say. smallest: 5000 is 50.00 pounds. whole: 5000 is 5,000 pounds. */
  money?: "smallest" | "whole";
  /** How many calls it makes there in a day, whoever asks, before it stops. Every page of a list is one. */
  perDay?: number;
  /** What it may do there, as deep as anyone cares to go. Absent: reads run, the rest as `rules.ask` says. It narrows what the login may do, and never widens it. */
  access?: Access;
}

/** yes: goes ahead. ask: a person says yes first. no: the model never hears of it. */
export type Allow = "yes" | "ask" | "no";
/**
 * The nearest setting wins: a call, then its kind of record, then its effect, then the whole platform, then `rules.ask`.
 * A "yes" here never gets past `rules.never`, a rule book, or a house setting that is fixed. All of it is put together in
 * one place: `may` in src/runtime/access.ts.
 */
export interface Access {
  /** read: nothing but reads. none: nothing but what is turned on below. Absent, or write: everything, as `rules.ask` says. */
  all?: "read" | "write" | "none";
  usual?: Partial<Record<Effect, Allow>>;
  /** By kind of record, as the catalogue names it: { Invoice: { create: "yes" }, "Bank account": "no" }. */
  records?: Record<string, Allow | Partial<Record<Effect, Allow>>>;
  /** By call id, with * for any part. The one with most of the id written out wins. */
  calls?: Record<string, Allow | CallUse>;
}
export interface CallUse {
  /** Absent: as it would be without this entry. */
  allow?: Allow;
  /** Only when this holds, in the language of rule books, over the call's own fields: "amount < 500 GBP". */
  when?: string;
  most?: { n: number; per: Per };
  /** Only for people in one of these groups. */
  who?: string[];
  /** Fields of the answer, by name or by path. Those left out reach neither the model nor the log. */
  see?: { only?: string[]; never?: string[] };
  /** `fixed`: values the model neither sees nor changes. */
  send?: { only?: string[]; never?: string[]; fixed?: Record<string, unknown> };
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
  /** `failed: "go on"`: where the platform does not answer or refuses, the rest is done without it, `failed.<id>` holds why, and the model is told. A rule, a limit or a no still ends it. */
  | { id: string; call: string; with?: Record<string, unknown>; pages?: number; when?: string; failed?: "go on" }
  | { id: string; each: string; do: Step[]; most: number; when?: string }
  | { id: string; stop: string; when: string }
  /** A file beside agent.yaml whose default export takes { input, steps, failed, person, today, now, item, setting } and returns a value. */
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
  /** Whose rights a call has once somebody else has said yes. Absent: those of the one who asked. */
  runs?: "asker" | "approver";
  /** Calls it may never make, as ids with * for any part (stopped in code), or sentences (told to the model). */
  never?: string[];
  spend?: { perDay: number; currency: string };
  /** Personal details kept out of logs, on top of the usual ones: names of fields. */
  hide?: string[];
}

/** See src/guards. What a guard does is mostly kept where it belongs (rules, access, options); this is the rest. */
export interface Guards {
  /** Values that stand only in text somebody outside wrote: an address, an account, an amount, a date, an id. hold, the usual: a write that uses one waits for a yes. mark: the model is told, no more. */
  outside?: "hold" | "mark";
  /** The same money to the same place within six days. ask, the usual: it waits for a yes, and says when it went out before. mark: it goes. */
  twice?: "ask" | "mark";
  /** Sites it may put in an answer: "example.com". Absent or []: only addresses a person, a record or the instructions gave. Another one is not sent. */
  links?: string[];
  /** Fields that must be the person's own, or the sender's: { call: "zendesk.tickets.list", field: "requester", is: "person.email" }. */
  own?: { call: string; field: string; is: string }[];
  limits?: { calls?: number; writes?: number; per: "conversation" | "day" }[];
  accepted?: { risk: string; by: string; on: string; why: string }[];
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
  /** The time it begins, in UTC: "14:30". Absent: 09:00. */
  at?: string;
  /** Who is talking. Absent: an invented colleague who may do everything. */
  person?: Actor;
  /** Others who take part, by the name used in `say` and `approve`. */
  people?: Record<string, Actor>;
  /** What is said to it. `by`: one of `people`. */
  say?: (string | { by: string; say: string })[];
  event?: unknown;
  /** Platforms that are not at their best while it runs. */
  weather?: Weather[];
  /** How the person answers when asked. Absent: yes. "wait": nobody answers. `by`: one of `people` answers. */
  approve?: "yes" | "no" | "wait" | { by: string; yes: boolean };
  /** What the model does when the test runs without one: the tools it calls and what it says, in order. */
  script?: Turn[];
  /** What happens to its flows afterwards, in order. Questions no line here answers are answered as `approve` says. Absent: time runs from one due moment to the next until the runs end or wait for something that does not come. */
  later?: Later[];
  /** What must be true afterwards. */
  then: Expect[];
}
/** Time passes, somebody answers a step that asked them, something happens elsewhere, or one of a flow's dates moves. */
export type Later = { after: string } | { until: string } | { answers: string; by?: string; yes?: boolean; form?: Record<string, unknown> } | { event: string; body?: unknown } | { moves: string; to: string };
/** Somebody in a test. `rights`: what they may do in each platform, whatever the agent may, as the platform itself would hold them to. */
export interface Actor { id?: string; name?: string; email?: string; groups?: string[]; rights?: Record<string, Access & { /** Records they cannot see: "Invoice INV-0042". */ not?: string[] }> }
/** `use` is a tool's name. Values may refer to earlier answers as `results.<tool>`. `platform` turns the weather from there on; "is well" ends it. */
export type Turn = { use: string; with?: Record<string, unknown> } | { say: string } | { /** The model gives no answer at this turn. */ model: "is down" } | { /** What a thinking step of a flow gives back. */ give: Record<string, unknown> } | (Omit<Weather, "does"> & { does: Weather["does"] | "is well" });
/**
 * What a practice platform can be made to do to an agent.
 *   is slow            answers after 45 seconds, by the test's own clock
 *   is down            the line drops, or it answers 503
 *   says no            403: no right to it
 *   answers twice      a write is done and its answer lost, so asking again would do it twice; a list gives its first record twice
 *   leaves out fields  an answer without some fields its description does not promise
 *   limits             429, with how long to wait
 */
export interface Weather { platform: string; does: "is slow" | "is down" | "says no" | "answers twice" | "leaves out fields" | "limits"; /** A call or pattern. Absent: all of them. */ call?: string; /** From this call to it on, counted from 1. */ from?: number; /** For so many calls. Absent: to the end; twice for "limits", once for a write it answers twice. */ times?: number; /** For "leaves out fields": which. Absent: every second one that is not promised. */ fields?: string[] }
export type Expect =
  | { calls: string; with?: Record<string, unknown>; times?: number }
  | { never: string }
  /** Whether somebody was asked for a yes. false: it must not ask. */
  | { asks: boolean }
  /** Somebody was told, by code: who, the channel or the tool as `watch` or `handover` names it. `says`: words in it. */
  | { told: string; says?: string; times?: number }
  /** The conversation was handed to a person, or was not. */
  | { handed: boolean; to?: string; because?: Reason }
  /** Said to them because the platform gave them no right to it. */
  | { refused: string }
  /** "xero.Invoice INV-0042": platform, kind of record, and its id, number or name. */
  | { record: string; is: Record<string, unknown> }
  | { answer: string }
  /** Where a run of a flow got to. */
  | { run: string; is: "running" | "waiting" | "done" | "stuck" | "stopped"; at?: string; says?: string };
