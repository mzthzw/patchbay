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
const ask = one(["never", "always"], "Whether a person says yes first");
const when = text("Only when this holds, e.g. steps.find.Invoices is not empty");

const step: Schema = { oneOf: [] };
step.oneOf!.push(
  object({ id: text("Later steps read its answer as steps.<id>", { pattern: ID }), call: text("Id of a call in the catalogue"), with: map(true, "The call's parameters and body fields, side by side"), pages: whole("How many pages of a list to read at most", 1), when, failed: one(["go on"], "Where the platform does not answer or refuses, go on without it; failed.<id> then holds why. Absent: the tool ends there") }, ["id", "call"]),
  object({ id: text("Later steps read what came back each time as steps.<id>", { pattern: ID }), each: text("A list from an earlier step. Inside, `item` is one of it"), do: list(step, "What is done for each"), most: whole("Most times round", 1), when }, ["id", "each", "do", "most"]),
  object({ id: text("Its own name in this tool", { pattern: ID }), stop: text("What to tell the model instead of going on"), when }, ["id", "stop", "when"]),
  object({ id: text("Later steps read what it returns as steps.<id>", { pattern: ID }), code: text("A file beside agent.yaml, e.g. code/match.ts"), when }, ["id", "code"]),
);

const field = object({
  type: one(["text", "number", "whole", "yes/no", "date", "choice", "list", "file"], "What kind of value. whole: a number with no fraction. choice: one of choices"),
  about: text("What it is, for the model"),
  required: { type: "boolean", description: "Whether it must be given. Absent: it may be left out" },
  choices: list(text(), "For type: choice, what it may be"),
  from: text("A read whose answers are the choices"),
}, ["type", "about"]);

const day = text("A day, e.g. 2026-06-15", { pattern: "^\\d{4}-\\d\\d-\\d\\d$" });
const whoSays: Schema = { oneOf: [] };
const span = text("e.g. 3 days, 2 hours", { pattern: SPAN });
whoSays.oneOf!.push(
  one(["person"], "Whoever started it or is talking to it"),
  object({ platform: text("One of its platforms"), call: text("A read that finds who"), with: map(true, "What that read is given"), field: text("Where their e-mail address is in the answer") }, ["platform", "call", "field"]),
  object({ group: text("A group from one of its rule books") }, ["group"]),
  list(whoSays, "Several, all of whom are asked"),
);
const flowStep: Schema = { oneOf: [], tell: ["do", "think", "ask", "wait", "choose", "together", "each", "run", "hand", "clock", "stop"] };
const goOrStop = (more: Schema[] = [], d?: string): Schema => ({ oneOf: [object({ go: text("A step's id") }, ["go"]), ...more, object({ stop: text("Why, as people read it") }, ["stop"])], ...(d ? { description: d } : {}) });
const lateness = goOrStop([object({ ask: { ...whoSays, description: "Who is asked then" } }, ["ask"])], "What happens when nobody answers in time"), refusal = goOrStop([], "What happens after a no"), pauses = list(text("One of the flow's clocks"), "Clocks that stand still meanwhile");
const flowPart = (own: Record<string, Schema>, needs: string[]) => object({ id: text("Later steps read what came of it as steps.<id>", { pattern: ID }), title: text("As a person sees it"), when, then: text("The step after it, where that is not the next one; end for the end of the list"), undo: list(step, "Takes it back when a later step cannot be done"), moved: list(step, "Runs if one of the flow's dates moves after this was done"), again: object({ times: whole("How many times", 1), wait: { ...span, description: "How long between, e.g. 10 minutes" } }, ["times", "wait"], "Tries again when it fails in a way that may pass"), ...own }, ["id", "title", ...needs]);
flowStep.oneOf!.push(
  flowPart({ do: list(step, "Calls, loops, stops and code, as in a tool") }, ["do"]),
  flowPart({ think: text("What a model does here"), agent: text("Another agent that does it, by its name"), tools: list(text("A tool's name"), "Which of its tools it may use here. Absent: none"), bases: list(text("A base's name"), "Which knowledge bases it may look in here"), gives: map(field, "What it must come back with, by name") }, ["think", "gives"]),
  flowPart({ ask: text("The question, as they read it"), who: { ...whoSays, description: "Who is asked" }, form: map(field, "What they fill in, by name. Absent: they say yes or no"), remind: list(span, "When they are reminded, counted from the question"), within: { ...span, description: "How long there is to answer, e.g. 3 working days" }, late: lateness, no: refusal, pauses }, ["ask", "who"]),
  flowPart({ wait: { oneOf: [object({ for: { ...span, description: "How long, e.g. 3 days" } }, ["for"]), object({ until: text("A day or a moment, worked out, e.g. dates.start") }, ["until"]), object({ event: text("What must come in, e.g. docusign.envelope-completed"), that: text("What must hold of it, so that it is the right one"), within: { ...span, description: "How long to wait for it" }, late: object({ go: text("A step's id") }, ["go"], "Where to go when it has not come by then") }, ["event"])], description: "For so long, until a day, or for something to come in" }, pauses }, ["wait"]),
  flowPart({ choose: list(object({ when: text("Only when this holds, e.g. input.amount > 500"), go: text("A step's id") }, ["when", "go"]), "The first that holds is taken"), else: text("The step to go to when none holds") }, ["choose", "else"]),
  flowPart({ together: list(list(flowStep), "Lists of steps that go on side by side"), need: { oneOf: [one(["all", "any"]), whole("So many of them", 1)], description: "How many of the lists must end before it goes on" } }, ["together", "need"]),
  flowPart({ each: text("A list. Inside, `item` is one of it"), steps: list(flowStep, "What is done for each"), at: whole("How many are worked on at one time", 1), most: whole("The longest list it takes", 1) }, ["each", "steps", "most"]),
  flowPart({ run: text("Another flow"), with: map(true, "That flow's input"), ends: { type: "boolean", description: "Waits for that run to end" } }, ["run"]),
  flowPart({ hand: text("What passes on, worked out, e.g. input.parcel"), to: { ...whoSays, description: "Who takes it" }, from: text("Who should have it now. Absent: whoever took it last"), say: text("What they read when it is handed to them"), form: map(field, "What they fill in on taking it, by name"), remind: list(span, "When they are reminded, counted from then"), within: { ...span, description: "How long there is to take it" }, late: lateness, no: refusal }, ["hand", "to", "say"]),
  flowPart({ clock: text("One of the flow's clocks"), set: one(["start", "pause", "go on", "stop"], "What is done to it") }, ["clock", "set"]),
  flowPart({ stop: text("Why the flow ends here, as people read it") }, ["stop"]),
);

const allow = one(["yes", "ask", "no"], "ask: only after a person says yes");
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
    allow, when: text("Only when this holds, e.g. amount < 500 GBP"), most: object({ n: whole("So many calls", 1), per: one(PER, "In which time, or by whom") }, ["n", "per"], "How often it may be made"), who: list(text("A group"), "Only for people in these groups"),
    see: object({ only: list(text("A field's name"), "It sees these and nothing else"), never: list(text("A field's name"), "It never sees these") }, [], "Fields of the answer"),
    send: object({ only: list(text("A field's name"), "It may fill these and nothing else"), never: list(text("A field's name"), "It may not fill these"), fixed: map(true, "Values the model cannot change") }, [], "Fields of the request"),
  })] }, "By call id, with * for any part"),
}, [], "What it may do there. The nearest wins: call, record, effect, platform");
const accessOf = (more: Record<string, Schema>) => object({ ...access.properties!, ...more });
const WEATHER = ["is slow", "is down", "says no", "answers twice", "leaves out fields", "limits"];
const weather = (does: string[], more: Record<string, Schema> = {}) => object({ platform: text("One of its platforms"), does: one(does, "What goes wrong"), call: text("A call or pattern; absent: all of them"), times: whole("For so many calls; absent: to the end", 1), fields: list(text(), "For leaves out fields: which"), ...more }, ["platform", "does"]);
const actor = object({ id: text("Their id in the front end they write from"), name: text("Their name"), email: text("Their e-mail address"), groups: list(text("A group"), "The groups they are in"), rights: map(accessOf({ not: list(text("e.g. Invoice INV-0042"), "Records they may not see or change") }), "What they may do in each platform") });

const start: Schema = { oneOf: [
  object({ on: one(["message"]) }, ["on"]),
  object({ on: one(["schedule"]), cron: text("Five parts: minute hour day month weekday"), zone: text("e.g. Europe/London"), do: text("What to do then") }, ["on", "cron", "zone", "do"]),
  object({ on: one(["event"]), platform: text("One of its platforms"), event: text("By the platform's own name for it, e.g. zen:event-type:ticket.created"), do: text("What to do then") }, ["on", "platform", "event", "do"]),
  object({ on: one(["webhook"]), path: text("e.g. /hooks/new-starter", { pattern: "^/" }), do: text("What to do then") }, ["on", "path", "do"]),
  object({ on: one(["email"]), address: text("The address that people write to"), do: text("What to do then") }, ["on", "address", "do"]),
  object({ on: one(["file"]), where: text("The folder it comes into, e.g. returns/"), do: text("What to do then") }, ["on", "where", "do"]),
  object({ on: one(["nothing"]), call: text("The read that would find it"), with: map(true, "What that read is given"), that: text("What must hold of the answer, e.g. result.reports.length > 0"), cron: text("When it looks. Five parts: minute hour day month weekday"), zone: text("e.g. Europe/London"), do: text("What to do then") }, ["on", "call", "cron", "zone", "do"]),
  object({ on: one(["condition"]), call: text("The read that gives the figure"), with: map(true, "What that read is given"), figure: text("e.g. result.balance"), over: { type: "number", description: "Starts when the figure goes above this" }, under: { type: "number", description: "Starts when the figure goes below this" }, every: { ...span, description: "How often it looks, e.g. 6 hours" }, do: text("What to do then") }, ["on", "call", "figure", "every", "do"]),
  object({ on: one(["agent"]), from: list(text("An agent's name"), "Only from these. Absent: from any that has it in its team") }, ["on"]),
] };
/** Where a flow is started by itself, `input` says what from the event it takes. Absent: the model reads the event and starts it. */
const flowStart: Schema = { oneOf: start.oneOf!.map((s) => (s.properties!.do ? { ...s, properties: { ...s.properties, input: map(true, "The flow's input, e.g. { order: = event.data.id }. With it the flow starts with no model; without it the model reads what came, and starts it") } } : s)) };
const flow = object({
  id: text("Its name in this file. The model starts it by this", { pattern: "^[a-z][a-z0-9_]*$" }), title: text("As people see it"), about: text("What it does and when to start it. The model reads this: it starts the flow by its id, as if it were a tool"), starts: list(flowStart, "What starts it by itself, beside the model, which always can. May be empty"), input: map(field, "What a run is given at the start, by name"), one: text("One run at a time for each value, e.g. input.invoice"),
  steps: list(flowStep, "What is done, in order"), most: object({ days: whole("How many days a run may take", 1), calls: whole("How many calls a run may make", 1), spend: object({ amount: { type: "number", minimum: 0, description: "How much" }, currency: text("e.g. GBP", { pattern: "^[A-Z]{3}$" }) }, ["amount", "currency"], "How much money a run may move") }, [], "The most that one run may take. It stops there"), stuck: { ...whoSays, description: "Who hears of it when a run cannot go on" },
  calendar: object({ zone: text("e.g. Europe/London"), week: text("e.g. mon-fri"), hours: text("e.g. 09:00-17:00"), off: list(day, "Days nobody works") }, ["zone"], "Absent: Monday to Friday, UTC"),
  dates: map(object({ about: text("What day it is, as people see it"), is: text("e.g. input.start_date") }, ["about", "is"]), "Days the work hangs on, that may move. Read as dates.<name>"),
  clocks: map(object({ about: text("What it is the time for, as people see it"), lasts: { ...span, description: "How long there is, e.g. 10 working days" }, from: text("The day it counts from. Absent: when it is started"), warn: object({ before: list(span, "So long before the end, once for each"), who: { ...whoSays, description: "Who is told" } }, ["before", "who"], "Who is told that the time is nearly over"), out: goOrStop([object({ tell: { ...whoSays, description: "Who is told. The flow goes on" } }, ["tell"])], "What happens when it runs out") }, ["about", "lasts", "out"]), "Time allowed, counted only while the clock runs. Read as clocks.<name>.left"),
}, ["id", "title", "about", "starts", "input", "steps", "stuck"]);

export const BLUEPRINT: Schema = object({
  ...placeSchemas(),
  patchbay: { type: "integer", enum: [1], description: "Version of this file's shape" },
  name: text("Lowercase with dashes. The folder's name", { pattern: NAME }),
  title: text("As people see it"),
  job: text("What it is for, in one sentence a colleague would say"),
  asked: text("What the person asked for, in their own words"),
  instructions: text("How it should work, in plain words"),
  model: object({ id: text("e.g. claude-opus-5-6"), effort: one(["low", "medium", "high", "xhigh", "max"], "How long it thinks. Absent: the model's own usual"), through: one(["anthropic", "host", "bedrock", "vertex", "foundry"], "Who answers the model calls. host: the host cloud's own service") }, ["id", "through"], "Which model it thinks with"),
  starts: list(start, "What sets it to work"),
  platforms: list(object({
    id: text("A platform in the catalogue"), as: one(["person", "service"], "Whose rights it works with. person: each signs in as themselves. service: one account for everybody"), auth: text("Kind of sign-in, e.g. oauth-code"),
    alone: object({ auth: text("Kind of sign-in, e.g. oauth-client"), scopes: list(text("A scope, as the platform names it"), "What that account asks to be allowed") }, ["auth"], "With as: person, the account for work that starts with nobody there"),
    alias: text("Needed when one platform is connected twice", { pattern: NAME }), scopes: list(text("A scope, as the platform names it"), "What it asks to be allowed. Absent: what its calls need"), on: one(["practice", "sandbox", "live"], "What it is tried on"), where: map(text("What stands there"), "Blanks in its address that are no secret"), money: one(["smallest", "whole"], "How it counts money, where its description does not say. smallest: 5000 is 50.00 pounds. whole: 5000 is 5,000 pounds"), perDay: whole("How many calls it makes there in a day before it stops. Every page of a list is one", 1), access,
  }, ["id", "as", "auth"]), "The platforms it works on, and how it signs in"),
  tools: list(object({
    name: text("What the model calls", { pattern: TOOL_NAME }),
    use: text("When to use it and what comes back, for the model"),
    input: map(field, "What the model fills in, by name"),
    steps: list(step, "What is done, in order. The model cannot change it"),
    give: map(text("Worked out from the steps, e.g. steps.find.id"), "What the model sees, by name. Absent: the last answer"),
    ask: { oneOf: [ask, object({ over: { type: "number", description: "Asks above this" }, field: text("Where the amount is, e.g. input.amount"), currency: text("e.g. GBP") }, ["over", "field"])], description: "Whether a person says yes first, always or over an amount. Absent: as rules.ask says" },
  }, ["name", "use", "input", "steps"]), "What it can do, each a few calls that always go together"),
  reach: list(object({ platform: text("One of its platforms"), effects: list(one([...EFFECTS]), "Which kinds of call"), only: list(text("A call id, with * for any part"), "Only these. Absent: every call of those kinds"), except: list(text("A call id, with * for any part"), "Not these") }, ["platform", "effects"]), "Calls it may find and make by itself, beyond its tools"),
  settings: map(object({ about: text("What it is and where to find it"), type: field.properties!.type!, value: { description: "What it is, once somebody has said so" }, call: text("A read that finds it"), with: map(true, "What that read is given"), give: text("Which part of the answer, e.g. result.data.0.id") }, ["about"]), "What only this customer's account can say. Read as setting.<name>"),
  knowledge: list(object({ base: text("A folder in knowledge/"), when: text("When to look there"), sources: list(text("A source's id"), "Only these parts of the base. Absent: all"), give: whole("Pieces given to the model", 1) }, ["base"]), "What it looks things up in"),
  memory: list(object({ about: one(["person", "team", "case", "corrections"], "Whom or what it is kept for. corrections: what somebody put right"), keep: text("What is worth keeping"), days: whole("How long it is kept", 1), of: text("case: the kind of record it hangs on, e.g. zendesk.ticket") }, ["about", "keep", "days"]), "What it keeps from one conversation to the next"),
  abilities: object({
    read: list(one(["documents", "scans", "pictures", "audio", "video"]), "Files that it can read"),
    web: object({ search: { type: "boolean", description: "Searches the web" }, pages: { type: "boolean", description: "Opens pages" }, only: list(text("A site, e.g. example.com"), "Only these sites"), never: list(text("A site, e.g. example.com"), "Never these sites"), most: whole("Searches and pages in one go", 1) }, [], "Looks on the web"),
    code: { type: "boolean", description: "Runs code for sums and data" },
    make: list(one(["document", "pdf", "sheet", "slides", "picture"]), "Files that it can make"),
    screens: list(object({ at: list(text("An address it may open"), "Where it may go"), for: text("What it does there") }, ["at", "for"]), "Pages it works by hand, where there is no API"),
    voice: object({ in: { type: "boolean", description: "People ring it" }, out: { type: "boolean", description: "It rings people" }, language: text("e.g. en-GB") }, [], "Speaks on the telephone"),
  }, [], "What it can do beside its tools"),
  flows: list(flow, "Work that waits for people, days or events, and keeps its place"),
  team: object({ how: one(["lead", "pass", "side"], "lead: one plans and hands out parts. pass: the conversation moves. side: all at once"), members: list(object({ agent: text("Another agent, by its name"), when: text("When to pass work to it"), gives: map(field, "What it must come back with, by name"), most: object({ calls: whole("How many calls it may make", 1), minutes: whole("How long it may take", 1) }, [], "The most it may do for one piece of work") }, ["agent", "when"]), "Who is in it"), shares: list(text("A name, such as ticket"), "Facts that all of them see, by name"), passes: whole("pass: how often one piece of work may change hands", 1) }, ["how", "members"], "Other agents that it works with"),
  rules: object({
    books: list(text("A file in rules/, without .yaml"), "The rule books it is held to"),
    ask: object(Object.fromEntries(EFFECTS.map((e) => [e, ask])), [], "What each kind of effect needs. Absent: read never, the rest always"),
    approver: { oneOf: [one(["person"], "Whoever is talking to it"), object({ platform: text("One of its platforms"), call: text("A read that finds who says yes"), with: map(true, "What that read is given"), field: text("Where their e-mail address is in the answer") }, ["platform", "call", "field"])], description: "Who says yes. Absent: whoever is talking to it" },
    runs: one(["asker", "approver"], "Whose rights a call has once somebody else has said yes. Absent: asker"),
    never: list(text("A call id, with * for any part, or a sentence"), "What it never does. A call here is not made; a sentence is only told to the model"),
    spend: object({ perDay: { type: "number", minimum: 0, description: "So much and no more" }, currency: text("e.g. GBP", { pattern: "^[A-Z]{3}$" }) }, ["perDay", "currency"], "The most money it moves in a day"),
    hide: list(text("A field's name"), "Personal details kept out of logs, on top of the usual ones"),
  }, ["ask"], "What it may do, and what needs a yes"),
  guards: object({
    outside: one(["hold", "mark"], "Values that stand only in text somebody outside wrote. Absent: hold"), twice: one(["ask", "mark"], "The same money to the same place within six days. ask: it waits for a yes. Absent: ask"), links: list(text("A site, e.g. example.com"), "Sites it may put in an answer. Absent: only addresses that a person, a record or the instructions gave"),
    own: list(object({ call: text("A call's id"), field: text("The field in that call"), is: text("What it must be, e.g. person.email") }, ["call", "field", "is"]), "Fields that must be the person's own, such as whose ticket it is"),
    limits: list(object({ calls: whole("So many calls", 1), writes: whole("So many of them that change something", 1), per: one(["conversation", "day"], "In which time") }, ["per"]), "How much it may do before it stops"),
    accepted: list(object({ risk: text("The risk's id, e.g. outside-text"), by: text("Who chose to leave it"), on: text("On which day, e.g. 2026-06-01"), why: text("Why it may stay") }, ["risk", "by", "on", "why"]), "Risks that somebody has seen and chosen to leave"),
  }, [], "What holds it back beside its rules"),
  handover, watch,
  fronts: list(object({ id: one([...FRONTS], "Which one"), options: map(true, "Its own settings") }, ["id"]), "Where people talk to it"),
  host: object({ id: one([...HOSTS], "Which one"), region: text("Where in the world, as the host names it, e.g. eu-west-2"), options: map(true, "Its own settings") }, ["id"], "Where it runs once it is written out"),
  tests: list(object({
    name: text("What it shows, in a few words"), given: map({ type: "array", items: { description: "One record, with the fields that matter" }, description: "The records of one kind" }, "Records to start with, e.g. { xero.Invoice: [...] }"), today: text("The day it is, e.g. 2026-06-15", { pattern: "^\\d{4}-\\d\\d-\\d\\d$" }), at: text("The time it begins, in UTC, e.g. 14:30. Absent: 09:00", { pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }),
    person: { ...actor, description: "Who is talking to it" }, people: map(actor, "Others who write or say yes, by a short name"), say: list({ oneOf: [text("By `person`"), object({ by: text("One of people"), say: text("What they write") }, ["by", "say"], "By somebody else")] }, "What is written to it, in order. Absent: it starts by itself"), event: { description: "What came in, for a start that brings something" },
    weather: list(weather(WEATHER, { from: whole("From this call on, counted from 1", 1) }), "Platforms that are slow, down or odd while it runs"),
    approve: { oneOf: [one(["yes", "no", "wait"], "wait: nobody has answered yet"), object({ by: text("One of people"), yes: { type: "boolean", description: "Whether they say yes" } }, ["by", "yes"], "Somebody other than who asked")], description: "What is answered when it asks" },
    script: list({ oneOf: [object({ use: text("A tool's name"), with: map(true, "Its input") }, ["use"], "The model uses a tool"), object({ say: text("What it says. {results.tool_name} is what a tool gave") }, ["say"], "The model answers"), object({ model: one(["is down"], "The model gives no answer at this turn") }, ["model"]), object({ give: map(true, "What a thinking step of a flow gives back") }, ["give"]), weather([...WEATHER, "is well"], { from: whole("From this call on, counted from 1 at this turn", 1) })] }, "What the model does, turn by turn, so that no model is needed. Absent: a model plays it"),
    later: list({ oneOf: [
      object({ after: { ...span, description: "So much time goes by, e.g. 3 days" } }, ["after"], "Time goes by"),
      object({ until: { ...day, description: "It is then this day" } }, ["until"], "Time goes by until a day"),
      object({ answers: text("The flow's step that asked"), by: text("One of people"), yes: { type: "boolean", description: "Whether they say yes" }, form: map(true, "What they fill in, by name") }, ["answers"], "Somebody answers"),
      object({ event: text("e.g. docusign.envelope-completed"), body: { description: "What it brings" } }, ["event"], "Something comes in"),
      object({ moves: text("One of the flow's dates"), to: { ...day, description: "The new day" } }, ["moves", "to"], "A date moves"),
    ] }, "What happens to its flows afterwards, in order. Absent: questions are answered as approve says and time runs until they end"),
    then: list({ tell: ["calls", "never", "asks", "told", "handed", "refused", "record", "answer", "run"], oneOf: [
      object({ calls: text("A call's id"), with: map(true, "Values it must have been sent. Others may stand beside them"), times: whole("Exactly so often. Absent: at least once") }, ["calls"], "A call was made"),
      object({ never: text("A call's id") }, ["never"], "A call was not made"),
      object({ asks: { type: "boolean", description: "Whether it asked for a yes" } }, ["asks"], "false: it must not ask"),
      object({ told: text("Who was told by code, or the channel or tool"), says: text("Words in it"), times: whole("Exactly so often") }, ["told"], "Somebody was told by code"),
      object({ handed: { type: "boolean", description: "Whether it was" }, to: text("Who it went to"), because: one([...REASONS], "What made it") }, ["handed"], "Whether it was handed to a person"),
      object({ refused: text("A call the platform gave them no right to") }, ["refused"]),
      object({ record: text("e.g. xero.Invoice INV-0042"), is: map(true, "Values it must have at the end") }, ["record", "is"], "How a record stands at the end"),
      object({ answer: text("Words that must be in what it says") }, ["answer"]),
      object({ run: text("A flow"), is: one(["running", "waiting", "done", "stuck", "stopped"], "How it must stand at the end"), at: text("The step it is at"), says: text("Words that must be in why it is stuck or was stopped") }, ["run", "is"]),
    ] }, "What must be so at the end. All of them"),
  }, ["name", "then"]), "Conversations and events it must handle, played against practice platforms"),
  guide: map(object({ by: one(["person", "guide", "known", "agent"], "Who put it in"), why: text("Why it is there"), value: { description: "What was put in" }, since: text("On which day, e.g. 2026-06-01"), kept: text("Why it stays as it is") }, ["by"]), "Who put in what, and why: the guide's questions, and the parts of the agent by name"),
}, ["patchbay", "name", "title", "job", "instructions", "model", "starts", "platforms", "rules", "fronts", "host", "tests"]);
