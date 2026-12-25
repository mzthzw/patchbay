// The shape of agent.yaml, once, as JSON Schema: the checker walks it, and editors and coding agents can read it
// (`patchbay show blueprint --json`).
import { placeSchemas } from "../options/schema.ts";
export interface Schema {
  type?: "object" | "array" | "string" | "number" | "integer" | "boolean";
  description?: string;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: Schema | boolean;
  items?: Schema;
  enum?: (string | number | boolean)[];
  pattern?: string;
  minimum?: number;
  /** One of these, told apart by which field is present, or by the value of `on`. */
  oneOf?: Schema[];
  /** oneOf: the fields that tell its members apart, where they are not the ones each needs. */
  tell?: string[];
}

const text = (description?: string, more: Partial<Schema> = {}): Schema => ({ type: "string", ...(description ? { description } : {}), ...more });
const one = (values: string[], description?: string): Schema => ({ type: "string", enum: values, ...(description ? { description } : {}) });
const whole = (description?: string, minimum = 0): Schema => ({ type: "integer", minimum, ...(description ? { description } : {}) });
const list = (items: Schema, description?: string): Schema => ({ type: "array", items, ...(description ? { description } : {}) });
const object = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({ type: "object", properties, required, additionalProperties: false, ...(description ? { description } : {}) });
const map = (value: Schema | true = true, description?: string): Schema => ({ type: "object", additionalProperties: value, ...(description ? { description } : {}) });
const any: Schema = {};

export const EFFECTS = ["read", "create", "change", "delete", "send", "money", "access"] as const;
export const FRONTS = ["teams", "slack", "google-chat", "webex", "zoom", "discord", "telegram", "whatsapp", "sms", "email", "voice", "web", "widget", "api", "mcp", "a2a", "cli"] as const;
export const HOSTS = ["azure-container-apps", "azure-functions", "aws-lambda", "aws-ecs", "aws-agentcore", "gcp-cloud-run", "cloudflare", "vercel", "kubernetes", "docker", "claude-managed-agents", "local"] as const;
export const TOOL_NAME = "^[a-z][a-z0-9_]{0,63}$";
const NAME = "^[a-z][a-z0-9]*(-[a-z0-9]+)*$";
const ID = "^[A-Za-z][A-Za-z0-9_]*$";
export const SPAN = "^\\d+ ?(minutes?|hours?|days?|weeks?|months?|years?|working hours?|working days?)$";
const ask = one(["never", "always"]);
const when = text("Only when this holds, e.g. steps.find.Invoices is not empty");

const step: Schema = { oneOf: [] };
step.oneOf!.push(
  object({ id: text("Later steps read its answer as steps.<id>", { pattern: ID }), call: text("Id of a call in the catalogue"), with: map(true, "The call's parameters and body fields, side by side"), pages: whole("How many pages of a list to read at most", 1), when, failed: one(["go on"], "Where the platform does not answer or refuses, go on without it; failed.<id> then holds why. Absent: the tool ends there") }, ["id", "call"]),
  object({ id: text(undefined, { pattern: ID }), each: text("A list from an earlier step. Inside, `item` is one of it"), do: list(step), most: whole("Most times round", 1), when }, ["id", "each", "do", "most"]),
  object({ id: text(undefined, { pattern: ID }), stop: text("What to tell the model instead of going on"), when }, ["id", "stop", "when"]),
  object({ id: text(undefined, { pattern: ID }), code: text("A file beside agent.yaml, e.g. code/match.ts"), when }, ["id", "code"]),
);

const field = object({
  type: one(["text", "number", "whole", "yes/no", "date", "choice", "list", "file"]),
  about: text("What it is, for the model"),
  required: { type: "boolean" },
  choices: list(text()),
  from: text("A read whose answers are the choices"),
}, ["type", "about"]);

const day = text(undefined, { pattern: "^\\d{4}-\\d\\d-\\d\\d$" });
const whoSays: Schema = { oneOf: [] };
const span = text("e.g. 3 days, 2 hours", { pattern: SPAN });
whoSays.oneOf!.push(
  one(["person"]),
  object({ platform: text(), call: text("A read that finds who"), with: map(), field: text("Where their e-mail address is in the answer") }, ["platform", "call", "field"]),
  object({ group: text() }, ["group"]),
  list(whoSays),
);
const flowStep: Schema = { oneOf: [], tell: ["do", "think", "ask", "wait", "choose", "together", "each", "run", "hand", "clock", "stop"] };
const goOrStop = (more: Schema[] = [], d?: string): Schema => ({ oneOf: [object({ go: text("A step's id") }, ["go"]), ...more, object({ stop: text() }, ["stop"])], ...(d ? { description: d } : {}) });
const lateness = goOrStop([object({ ask: whoSays }, ["ask"])]), refusal = goOrStop([], "What happens after a no"), pauses = list(text("One of the flow's clocks"), "Clocks that stand still meanwhile");
const flowPart = (own: Record<string, Schema>, needs: string[]) => object({ id: text(undefined, { pattern: ID }), title: text("As a person sees it"), when, then: text("The step after it, where that is not the next one; end for the end of the list"), undo: list(step), moved: list(step, "Runs if one of the flow's dates moves after this was done"), again: object({ times: whole(undefined, 1), wait: span }, ["times", "wait"]), ...own }, ["id", "title", ...needs]);
flowStep.oneOf!.push(
  flowPart({ do: list(step) }, ["do"]),
  flowPart({ think: text("What a model does here"), agent: text(), tools: list(text()), bases: list(text()), gives: map(field) }, ["think", "gives"]),
  flowPart({ ask: text(), who: whoSays, form: map(field), remind: list(span), within: span, late: lateness, no: refusal, pauses }, ["ask", "who"]),
  flowPart({ wait: { oneOf: [object({ for: span }, ["for"]), object({ until: text() }, ["until"]), object({ event: text(), that: text(), within: span, late: object({ go: text() }, ["go"]) }, ["event"])] }, pauses }, ["wait"]),
  flowPart({ choose: list(object({ when: text(), go: text() }, ["when", "go"])), else: text() }, ["choose", "else"]),
  flowPart({ together: list(list(flowStep)), need: { oneOf: [one(["all", "any"]), whole(undefined, 1)] } }, ["together", "need"]),
  flowPart({ each: text(), steps: list(flowStep), at: whole(undefined, 1), most: whole(undefined, 1) }, ["each", "steps", "most"]),
  flowPart({ run: text("Another flow"), with: map(), ends: { type: "boolean", description: "Waits for that run to end" } }, ["run"]),
  flowPart({ hand: text("What passes on, worked out, e.g. input.parcel"), to: whoSays, from: text("Who should have it now. Absent: whoever took it last"), say: text(), form: map(field), remind: list(span), within: span, late: lateness, no: refusal }, ["hand", "to", "say"]),
  flowPart({ clock: text("One of the flow's clocks"), set: one(["start", "pause", "go on", "stop"]) }, ["clock", "set"]),
  flowPart({ stop: text() }, ["stop"]),
);

const allow = one(["yes", "ask", "no"]);
const byEffect = (d?: string) => object(Object.fromEntries(EFFECTS.map((e) => [e, allow])), [], d);
/** Where a message goes, by code. */
const place: Schema = { oneOf: [
  object({ front: text("One of its front ends, by its id"), channel: text("A channel there, or an address") }, ["front", "channel"], "In a channel of one of its front ends"),
  object({ tool: text("One of its tools, run by code"), platform: text("Where that tool works, for whoever reads this"), with: map(true, "Its input, from {title}, {text}, {who}, {id}, {says}. Absent: inputs with such names are filled"), always: { type: "boolean", description: "Goes without a yes, on a real account as well: nobody is there to give one. Where it goes must be written out. Absent: it waits for a yes" } }, ["tool"], "Through one of its own tools, run by code"),
  object({ bench: { type: "boolean", enum: [true], description: "Nobody is told: it stands in the record" } }, ["bench"], "Only its own page and record: nobody is told"),
] };
const calendar = object({ zone: text("e.g. Europe/London"), week: text("e.g. mon-fri"), hours: text("e.g. 09:00-17:00"), off: list(day, "Days nobody works") }, ["zone"], "When somebody is there. Absent: always");
export const REASONS = ["asked", "rule", "unsure", "upset", "failed twice", "topic", "amount", "no right to it"] as const;
const handover = object({
  to: list(object({ who: text("A group, a person or person.manager"), where: { ...place, description: "Where they are told" }, when: text("e.g. topic == \"complaint\", amount > 500"), hours: calendar }, ["who", "where"]), "The first that fits and is there"),
  on: list(one([...REASONS]), "What else makes it hand over; asked always does"),
  topics: list(object({ name: text("What to call it, as desks and people read it"), words: list(text(), "Any of these words in what somebody writes") }, ["name", "words"]), "Subjects that a person takes, found by their words"), over: object({ amount: { type: "number", minimum: 0, description: "A call that moves more than this is not made" }, currency: text("e.g. GBP. An amount in another one goes to a person as well", { pattern: "^[A-Z]{3}$" }) }, ["amount"], "Money a person has to move"),
  rules: list(text("A rule's id"), "For rule: only these. Absent: any that stops it"), after: list(object({ minutes: whole("So many, counted while somebody is there", 1), then: one(["next", "say so", "take a message"], "Tell the next desk that fits, tell the person asking, or leave a message and go on") }, ["minutes", "then"]), "When nobody takes it"), meanwhile: one(["silent", "draft"], "While a person has the conversation: say nothing, or write answers for them to send. Absent: silent"),
}, ["to"], "Who takes over from it");
const flag = (description: string): Schema => ({ type: "boolean", description });
const clockTime = (d: string) => text(d, { pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" });
const watch = object({
  tell: object({ who: text("Who is told"), where: { ...place, description: "Where it is said" }, or: { ...place, description: "Where to say it when it cannot be said there" } }, ["who", "where"], "Who hears of it, and where"),
  about: object({
    failed: flag("A run could not go on, or the model gave no answer"), down: flag("A platform did not answer or was not working"), unsure: flag("It is not known whether a write was done"),
    limit: flag("One of its limits was reached"), signin: flag("Nobody is signed in for work that begins by itself"), missed: flag("Something came due while nothing was running"),
    empty: flag("Work that begins by itself did nothing five times running, and used to do something"), unanswered: { oneOf: [whole("Minutes", 1), { type: "boolean", enum: [false] }], description: "Nobody answered a question or took a handover after so many minutes. Absent: 240" },
  }, [], "Each is on unless it is false"),
  every: whole("Minutes before the same is told again. Absent: 60", 1), quiet: object({ from: clockTime("e.g. 20:00"), to: clockTime("e.g. 07:00"), zone: text("e.g. Europe/London") }, ["from", "to", "zone"], "Nothing is sent between these but a failed run, an unknown write and a limit"),
  alarm: text("An email address the host writes to when the agent itself is not running, where that host has an alarm", { pattern: "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$" }),
}, ["tell"], "Who is told, by code, when it cannot go on");
const PER = ["conversation", "person", "day", "month"];
const access = object({
  all: one(["read", "write", "none"], "read: reads only. none: only what is turned on below. Absent: everything, as rules.ask says"),
  usual: byEffect("By effect"),
  records: map({ oneOf: [allow, byEffect()] }, "By kind of record, e.g. Invoice"),
  calls: map({ oneOf: [allow, object({
    allow, when: text("Only when this holds, e.g. amount < 500 GBP"), most: object({ n: whole(undefined, 1), per: one(PER) }, ["n", "per"]), who: list(text("A group")),
    see: object({ only: list(text()), never: list(text()) }, [], "Fields of the answer"),
    send: object({ only: list(text()), never: list(text()), fixed: map(true, "Values the model cannot change") }, [], "Fields of the request"),
  })] }, "By call id, with * for any part"),
}, [], "What it may do there. The nearest wins: call, record, effect, platform");
const accessOf = (more: Record<string, Schema>) => object({ ...access.properties!, ...more });
const WEATHER = ["is slow", "is down", "says no", "answers twice", "leaves out fields", "limits"];
const weather = (does: string[], more: Record<string, Schema> = {}) => object({ platform: text("One of its platforms"), does: one(does), call: text("A call or pattern; absent: all of them"), times: whole("For so many calls; absent: to the end", 1), fields: list(text(), "For leaves out fields: which"), ...more }, ["platform", "does"]);
const actor = object({ id: text(), name: text(), email: text(), groups: list(text()), rights: map(accessOf({ not: list(text("e.g. Invoice INV-0042")) }), "What they may do in each platform") });

const start: Schema = { oneOf: [
  object({ on: one(["message"]) }, ["on"]),
  object({ on: one(["schedule"]), cron: text("Five parts: minute hour day month weekday"), zone: text("e.g. Europe/London"), do: text("What to do then") }, ["on", "cron", "zone", "do"]),
  object({ on: one(["event"]), platform: text(), event: text(), do: text() }, ["on", "platform", "event", "do"]),
  object({ on: one(["webhook"]), path: text("e.g. /hooks/new-starter", { pattern: "^/" }), do: text() }, ["on", "path", "do"]),
  object({ on: one(["email"]), address: text(), do: text() }, ["on", "address", "do"]),
  object({ on: one(["file"]), where: text(), do: text() }, ["on", "where", "do"]),
  object({ on: one(["nothing"]), call: text("The read that would find it"), with: map(), that: text("What must hold of the answer, e.g. result.reports.length > 0"), cron: text(), zone: text(), do: text() }, ["on", "call", "cron", "zone", "do"]),
  object({ on: one(["condition"]), call: text("The read that gives the figure"), with: map(), figure: text("e.g. result.balance"), over: { type: "number" }, under: { type: "number" }, every: span, do: text() }, ["on", "call", "figure", "every", "do"]),
  object({ on: one(["agent"]), from: list(text()) }, ["on"]),
] };
/** Where a flow is started by itself, `input` says what from the event it takes. Absent: the model reads the event and starts it. */
const flowStart: Schema = { oneOf: start.oneOf!.map((s) => (s.properties!.do ? { ...s, properties: { ...s.properties, input: map(true, "The flow's input, e.g. { order: = event.data.id }. With it the flow starts with no model; without it the model reads what came, and starts it") } } : s)) };
const flow = object({
  id: text(undefined, { pattern: "^[a-z][a-z0-9_]*$" }), title: text(), about: text("What it does and when to start it. The model reads this: it starts the flow by its id, as if it were a tool"), starts: list(flowStart, "What starts it by itself, beside the model, which always can. May be empty"), input: map(field), one: text("One run at a time for each value, e.g. input.invoice"),
  steps: list(flowStep), most: object({ days: whole(undefined, 1), calls: whole(undefined, 1), spend: object({ amount: { type: "number", minimum: 0 }, currency: text(undefined, { pattern: "^[A-Z]{3}$" }) }, ["amount", "currency"]) }), stuck: whoSays,
  calendar: object({ zone: text("e.g. Europe/London"), week: text("e.g. mon-fri"), hours: text("e.g. 09:00-17:00"), off: list(day, "Days nobody works") }, ["zone"], "Absent: Monday to Friday, UTC"),
  dates: map(object({ about: text(), is: text("e.g. input.start_date") }, ["about", "is"]), "Days the work hangs on, that may move. Read as dates.<name>"),
  clocks: map(object({ about: text(), lasts: span, from: text("The day it counts from. Absent: when it is started"), warn: object({ before: list(span), who: whoSays }, ["before", "who"]), out: goOrStop([object({ tell: whoSays }, ["tell"])], "What happens when it runs out") }, ["about", "lasts", "out"]), "Time allowed, counted only while the clock runs. Read as clocks.<name>.left"),
}, ["id", "title", "about", "starts", "input", "steps", "stuck"]);

export const BLUEPRINT: Schema = object({
  ...placeSchemas(),
  patchbay: { type: "integer", enum: [1], description: "Version of this file's shape" },
  name: text("Lowercase with dashes. The folder's name", { pattern: NAME }),
  title: text("As people see it"),
  job: text("What it is for, in one sentence a colleague would say"),
  asked: text("What the person asked for, in their own words"),
  instructions: text("How it should work, in plain words"),
  model: object({ id: text("e.g. claude-opus-5-6"), effort: one(["low", "medium", "high", "xhigh", "max"]), through: one(["anthropic", "host", "bedrock", "vertex", "foundry"], "Who answers the model calls. host: the host cloud's own service") }, ["id", "through"]),
  starts: list(start),
  platforms: list(object({
    id: text("A platform in the catalogue"), as: one(["person", "service"], "Whose rights it works with. person: each signs in as themselves. service: one account for everybody"), auth: text("Kind of sign-in, e.g. oauth-code"),
    alone: object({ auth: text("Kind of sign-in, e.g. oauth-client"), scopes: list(text()) }, ["auth"], "With as: person, the account for work that starts with nobody there"),
    alias: text("Needed when one platform is connected twice", { pattern: NAME }), scopes: list(text()), on: one(["practice", "sandbox", "live"], "What it is tried on"), where: map(text(), "Blanks in its address that are no secret"), money: one(["smallest", "whole"], "How it counts money, where its description does not say. smallest: 5000 is 50.00 pounds. whole: 5000 is 5,000 pounds"), access,
  }, ["id", "as", "auth"])),
  tools: list(object({
    name: text("What the model calls", { pattern: TOOL_NAME }),
    use: text("When to use it and what comes back, for the model"),
    input: map(field),
    steps: list(step),
    give: map(text(), "What the model sees, by name. Absent: the last answer"),
    ask: { oneOf: [ask, object({ over: { type: "number" }, field: text("Where the amount is, e.g. input.amount"), currency: text() }, ["over", "field"])] },
  }, ["name", "use", "input", "steps"])),
  reach: list(object({ platform: text("One of its platforms"), effects: list(one([...EFFECTS])), only: list(text("A call id, with * for any part")), except: list(text("A call id, with * for any part")) }, ["platform", "effects"]), "Calls it may find and make by itself, beyond its tools"),
  settings: map(object({ about: text("What it is and where to find it"), type: field.properties!.type!, value: any, call: text("A read that finds it"), with: map(), give: text("Which part of the answer, e.g. result.data.0.id") }, ["about"]), "What only this customer's account can say. Read as setting.<name>"),
  knowledge: list(object({ base: text("A folder in knowledge/"), when: text("When to look there"), sources: list(text()), give: whole("Pieces given to the model", 1) }, ["base"])),
  memory: list(object({ about: one(["person", "team", "case", "corrections"]), keep: text("What is worth keeping"), days: whole(undefined, 1), of: text("case: the kind of record it hangs on, e.g. zendesk.ticket") }, ["about", "keep", "days"])),
  abilities: object({
    read: list(one(["documents", "scans", "pictures", "audio", "video"])),
    web: object({ search: { type: "boolean" }, pages: { type: "boolean" }, only: list(text("A site, e.g. example.com")), never: list(text()), most: whole("Searches and pages in one go", 1) }),
    code: { type: "boolean", description: "Runs code for sums and data" },
    make: list(one(["document", "pdf", "sheet", "slides", "picture"])),
    screens: list(object({ at: list(text("An address it may open")), for: text() }, ["at", "for"])),
    voice: object({ in: { type: "boolean" }, out: { type: "boolean" }, language: text() }),
  }),
  flows: list(flow),
  team: object({ how: one(["lead", "pass", "side"], "lead: one plans and hands out parts. pass: the conversation moves. side: all at once"), members: list(object({ agent: text(), when: text("When to pass work to it"), gives: map(field), most: object({ calls: whole(undefined, 1), minutes: whole(undefined, 1) }) }, ["agent", "when"])), shares: list(text()), passes: whole("pass: how often one piece of work may change hands", 1) }, ["how", "members"]),
  rules: object({
    books: list(text("A file in rules/, without .yaml")),
    ask: object(Object.fromEntries(EFFECTS.map((e) => [e, ask])), [], "What each kind of effect needs. Absent: read never, the rest always"),
    approver: { oneOf: [one(["person"]), object({ platform: text(), call: text("A read that finds who says yes"), with: map(), field: text("Where their e-mail address is in the answer") }, ["platform", "call", "field"])] },
    runs: one(["asker", "approver"], "Whose rights a call has once somebody else has said yes. Absent: asker"),
    never: list(text("A call id, with * for any part, or a sentence")),
    spend: object({ perDay: { type: "number", minimum: 0 }, currency: text("e.g. GBP", { pattern: "^[A-Z]{3}$" }) }, ["perDay", "currency"]),
    hide: list(text("A field's name")),
  }, ["ask"]),
  guards: object({
    outside: one(["hold", "mark"], "Values that stand only in text somebody outside wrote. Absent: hold"), links: list(text("A site, e.g. example.com")),
    own: list(object({ call: text(), field: text(), is: text("e.g. person.email") }, ["call", "field", "is"])),
    limits: list(object({ calls: whole(undefined, 1), writes: whole(undefined, 1), per: one(["conversation", "day"]) }, ["per"])),
    accepted: list(object({ risk: text(), by: text(), on: text(), why: text() }, ["risk", "by", "on", "why"])),
  }),
  handover, watch,
  fronts: list(object({ id: one([...FRONTS]), options: map() }, ["id"])),
  host: object({ id: one([...HOSTS]), region: text(), options: map() }, ["id"]),
  tests: list(object({
    name: text(), given: map({ type: "array", items: any }, "Records to start with, e.g. { xero.Invoice: [...] }"), today: text(undefined, { pattern: "^\\d{4}-\\d\\d-\\d\\d$" }), at: text("The time it begins, in UTC, e.g. 14:30. Absent: 09:00", { pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }),
    person: actor, people: map(actor), say: list({ oneOf: [text(), object({ by: text("One of people"), say: text() }, ["by", "say"])] }), event: any,
    weather: list(weather(WEATHER, { from: whole("From this call on, counted from 1", 1) }), "Platforms that are slow, down or odd while it runs"),
    approve: { oneOf: [one(["yes", "no", "wait"]), object({ by: text("One of people"), yes: { type: "boolean" } }, ["by", "yes"])] },
    script: list({ oneOf: [object({ use: text("A tool's name"), with: map() }, ["use"]), object({ say: text() }, ["say"]), object({ model: one(["is down"], "The model gives no answer at this turn") }, ["model"]), object({ give: map(true, "What a thinking step of a flow gives back") }, ["give"]), weather([...WEATHER, "is well"])] }),
    later: list({ oneOf: [
      object({ after: span }, ["after"]),
      object({ until: day }, ["until"]),
      object({ answers: text("The flow's step that asked"), by: text("One of people"), yes: { type: "boolean" }, form: map() }, ["answers"]),
      object({ event: text("e.g. docusign.envelope-completed"), body: any }, ["event"]),
      object({ moves: text("One of the flow's dates"), to: day }, ["moves", "to"]),
    ] }, "What happens to its flows afterwards, in order. Absent: questions are answered as approve says and time runs until they end"),
    then: list({ tell: ["calls", "never", "asks", "told", "handed", "refused", "record", "answer", "run"], oneOf: [
      object({ calls: text("A call's id"), with: map(), times: whole() }, ["calls"]),
      object({ never: text() }, ["never"]),
      object({ asks: { type: "boolean" } }, ["asks"], "false: it must not ask"),
      object({ told: text("Who was told by code, or the channel or tool"), says: text("Words in it"), times: whole("Exactly so often") }, ["told"], "Somebody was told by code"),
      object({ handed: { type: "boolean", description: "Whether it was" }, to: text("Who it went to"), because: one([...REASONS], "What made it") }, ["handed"], "Whether it was handed to a person"),
      object({ refused: text("A call the platform gave them no right to") }, ["refused"]),
      object({ record: text("e.g. xero.Invoice INV-0042"), is: map() }, ["record", "is"]),
      object({ answer: text("Words that must be in what it says") }, ["answer"]),
      object({ run: text("A flow"), is: one(["running", "waiting", "done", "stuck", "stopped"]), at: text("The step it is at"), says: text("Words that must be in why it is stuck or was stopped") }, ["run", "is"]),
    ] }),
  }, ["name", "then"])),
  guide: map(object({ by: one(["person", "guide", "known", "agent"]), why: text(), value: any, since: text(), kept: text() }, ["by"]), "Who put in what, and why: the guide's questions, and the parts of the agent by name"),
}, ["patchbay", "name", "title", "job", "instructions", "model", "starts", "platforms", "rules", "fronts", "host", "tests"]);
