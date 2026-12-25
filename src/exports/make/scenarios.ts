// The scenarios of one agent: one that answers, one that tells people, and one for each mailbox that starts work. Make holds
// the conversation and the model; the program beside it holds the rules, the sign-ins and everything that waits.
import { startsOf } from "../../runtime/starts.ts";
import type { ToolShape } from "../../runtime/model.ts";
import { slug } from "../bring/seen.ts";
import { shownOf } from "../standing/shown.ts";
import type { Whole } from "../types.ts";
import { Draw, type Module, type Scenario } from "./draw.ts";

export interface Made { file: string; says: string; scenario: Scenario }

/** Two braces begin a formula in Make, wherever they stand. */
const words = (s: string) => s.replace(/\{(?=\{)/g, "{ ").replace(/\}(?=\})/g, "} ");
const HOOK = (fields: string[]) => ({
  asks: [{ name: "hook", type: "hook:gateway-webhook", label: "Webhook", required: true }, { name: "maxResults", type: "number", label: "Maximum number of results" }],
  gives: fields.map((name) => ({ name, type: "text" })),
});
const KEEP = [{ name: "makeConnectionId", type: "account:ai-provider,openai-gpt-3,anthropic-claude,gemini-ai-q9zyjp", label: "Connection", required: true }];
const FIELDS = [
  { name: "defaultModel", type: "select", label: "Model", required: true }, { name: "systemPrompt", type: "text", label: "Instructions" }, { name: "message", type: "text", label: "Input", required: true },
  { name: "threadId", type: "text", label: "Conversation ID", validate: { max: 256 } }, { name: "timeout", type: "uinteger", label: "Step timeout" }, { name: "outputType", type: "select", label: "Response format", validate: { enum: ["text", "make-schema", "udt-schema"] } },
];
/** What a model has to write for one tool, in a few lines: a request whose body it fills in whole. */
const bodyHelp = (t: ToolShape) => words(`One JSON object and nothing around it. "asked": the word for this turn, from your instructions. Beside it, the fields of this schema, only those you know:\n${JSON.stringify(t.input_schema)}`);

/** The mailboxes that start something: each is watched by Make. */
export const mailStarts = (whole: Whole): { key: string; address: string }[] => startsOf(whole.blueprint).flatMap(({ key, start }) => (start.on === "email" ? [{ key, address: start.address }] : []));

function answering(whole: Whole): Made {
  const b = whole.blueprint, { head, tools } = shownOf(whole), d = new Draw(`${b.title}: answer`), hook = HOOK(["id"]);
  const came = d.add("gateway:CustomWebHook", "Somebody asked", [0, 0], { hook: null, maxResults: 1 }, {}, hook), what = d.ask("What was asked", [1, 0], { method: "get", path: `/asked/{{${came.id}.id}}` });
  const agent = d.add("ai-local-agent:RunLocalAIAgent", b.title.slice(0, 60), [2, 0], { makeConnectionId: null }, {
    files: [], message: `{{${what.id}.data.text}}`, timeout: "600", threadId: `{{${what.id}.data.talk}}`, outputType: "text", modelConfig: { recursionLimit: 300, iterationsFromHistoryCount: "30" }, defaultModel: "", systemPrompt: `${words(head)}\n\n{{${what.id}.data.more}}`, reasoningEffort: "low",
  }, { asks: KEEP, expect: FIELDS, restore: { expect: { files: { mode: "chose" }, outputType: { label: "Text" }, defaultModel: { mode: "chose" }, reasoningEffort: { mode: "chose", label: "Low" } } } });
  agent.tools = tools.map((t, i) => ({ name: t.name, description: words(t.description), flow: [d.ask(t.name, [2 + (i % 4), 1 + Math.floor(i / 4)], { path: `/tools/${t.name}`, data: `{{${agent.id}.data}}`, help: { aiHelp: bodyHelp(t) } })] }));
  const high = Math.ceil(tools.length / 4) + 1, say = d.ask("Look at the answer and give it", [3, 0], { path: "/answer", qs: { last: "1" }, headers: { "x-asked": `{{${came.id}.id}}` }, json: false, data: `{{${agent.id}.response}}` });
  agent.onerror = [d.ask("Say that it did not work", [3, high], { path: "/answer", qs: { last: "1" }, headers: { "x-asked": `{{${came.id}.id}}` }, json: false, data: "I could not finish this. Ask me again in a moment." }), d.add("builtin:Ignore", "Go on with the next one", [4, high], {}, {})];
  return { file: "answer", says: "Takes what somebody asked, thinks with the agent's tools, and gives the answer back", scenario: d.scenario([came, what, agent, say], true) };
}
function telling(whole: Whole): Made {
  const d = new Draw(`${whole.blueprint.title}: questions and news`);
  const came = d.add("gateway:CustomWebHook", "Somebody has to know", [0, 0], { hook: null, maxResults: 1 }, {}, HOOK(["id", "kind"])), what = d.ask("What there is to say", [1, 0], { method: "get", path: `/told/{{${came.id}.id}}` });
  const each = d.add("builtin:BasicFeeder", "Each person", [2, 0], {}, { array: `{{${what.id}.data.people}}` });
  const mail = d.add("google-email:ActionSendEmail", "Write to them", [3, 0], { account: null }, { cc: [], to: [`{{${each.id}.email}}`], bcc: [], from: "", html: `{{${each.id}.html}}`, subject: `{{${what.id}.data.title}}`, attachments: [] }, {
    filter: { name: "Not told in Slack already", conditions: [[{ a: `{{${each.id}.email}}`, o: "exist" }, { a: `{{${each.id}.told}}`, o: "notexist" }]] },
    asks: [{ name: "account", type: "account:google-restricted", label: "Connection", required: true }], restore: { expect: { cc: { mode: "chose" }, to: { mode: "chose", items: [null] }, bcc: { mode: "chose" }, attachments: { mode: "chose" } } },
  });
  return { file: "questions-and-news", says: "Writes to whoever has to say yes, and tells people when something did not work", scenario: d.scenario([came, what, each, mail], true) };
}
function mailbox(whole: Whole, { key, address }: { key: string; address: string }, n: number): Made {
  const name = address ? `mail to ${address}` : "mail", d = new Draw(`${whole.blueprint.title}: ${name}`);
  const came = d.add("google-email:triggerWatchNewEmails", "A mail came", [0, 0], { from: "", size: { unit: "M", amount: null, criteria: "larger" }, limit: 1, folder: "INBOX", format: "full", subject: "", criteria: "all", labelIds: "", markSeen: false, filterType: "simpleSearch", excludeWords: "", includeWords: "", hasAttachment: false, __IMTCONN__: null }, {}, { asks: [{ name: "__IMTCONN__", type: "account:google-email", label: "Connection", required: true }] }), of = (f: string) => `{{${came.id}.${f}}}`;
  const begin = d.ask("Begin the work", [1, 0], { path: `/starts/${encodeURIComponent(key)}`, qs: { later: "1", once: of("id"), from: of("fromEmail"), name: of("fromName"), subject: of("subject"), to: of("to") }, json: false, data: of("fullTextBody") });
  return { file: `mail${n ? `-${n + 1}` : ""}${address ? `-${slug(address.split("@")[0]!)}` : ""}`, says: `Watches ${address || "a mailbox"} and begins the work for each mail`, scenario: d.scenario([came, begin], false) };
}
export const scenariosOf = (whole: Whole): Made[] => [answering(whole), telling(whole), ...mailStarts(whole).map((m, i) => mailbox(whole, m, i))];
export type { Module };
