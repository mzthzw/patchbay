// The agent itself: what sets it going, who is asking, the settings, the agent with its model, memory and tools, and the answer.
import type { Field, FrontId, Model, Start } from "../../blueprint/types.ts";
import type { Calls, World } from "../../runtime/world.ts";
import { systemOf } from "../../runtime/prompt.ts";
import { promptFor } from "../../rules/judge.ts";
import { ready } from "../../rules/book.ts";
import type { RulesCode } from "../rules.ts";
import type { Whole } from "../types.ts";
import type { ToolFlow } from "./tools.ts";
import type { Ways } from "./calls.ts";
import { helpersOf, STEPS } from "../code/js.ts";
import { OWN } from "../../runtime/names.ts";
import { addStarts, ENTRY, type Began } from "./starts.ts";
import { mayStart } from "./done.ts";
import type { Handover } from "../../live/types.ts";
import { plainly } from "./hand.ts";
import type { Knows } from "./knows.ts";
import { memoryTools, remembered } from "./memory.ts";
import { calling, code, Flow, made, taking, uuid, ways, type Node } from "./draw.ts";

const ANSWER = "The answer";
type Kind = [string, string, Record<string, unknown>, Partial<Node>?];
export interface FrontNodes {
  name: string; login?: [type: string, name: string]; /** Where hearing needs another login than answering. */ hearing?: [type: string, name: string];
  /** The trigger. */ hears: Kind;
  /** Whether a message is for the agent, as an expression. */ mine?: string;
  /** A read that gives the name and address of whoever wrote. */ who?: Kind;
  /** Code that puts it in the shape every start has. `m`: the message, `w`: what `who` gave. */
  asks: string;
  /** How the answer goes back; without it the trigger's own reply is the answer. */ says?: Kind;
  about: string;
}
const rl = (value: string) => ({ __rl: true, mode: "id", value });
export const FRONTS: Partial<Record<FrontId, FrontNodes>> = {
  slack: {
    name: "Slack", login: ["slackApi", "Slack"], about: "Direct messages to it, and messages in a channel that name it.",
    hears: ["Message in Slack", "slackTrigger", { trigger: ["app_mention", "message"], watchWorkspace: true, options: {} }, { webhookId: "" }],
    mine: `!$json.bot_id && !$json.subtype && !!$json.text && ($json.type === "app_mention" || $json.channel_type === "im")`,
    who: ["Who wrote it", "slack", { resource: "user", operation: "info", user: rl("={{ $json.user }}") }],
    asks: `{ say: m.text.replace(/<@[A-Z0-9]+>/g, " ").trim(), session: "slack:" + m.channel + (m.channel_type === "im" ? "" : ":" + (m.thread_ts ?? m.ts)), person: { id: m.user, name: w.profile?.real_name || w.real_name || w.name || m.user, email: w.profile?.email }, reply: { person: m.user, channel: m.channel, thread: m.channel_type === "im" ? m.thread_ts : m.thread_ts ?? m.ts } }`,
    says: ["Answer in Slack", "slack", { resource: "message", operation: "post", select: "channel", channelId: rl("={{ $json.reply.channel }}"), text: "={{ $json.text }}", otherOptions: { includeLinkToWorkflow: false, mrkdwn: true, thread_ts: { replyValues: { thread_ts: "={{ $json.reply.thread }}" } } } }],
  },
  telegram: {
    name: "Telegram", login: ["telegramApi", "Telegram"], about: "Messages to the bot.",
    hears: ["Message in Telegram", "telegramTrigger", { updates: ["message"], additionalFields: {} }, { webhookId: "" }], mine: `!!$json.message?.text && !$json.message.from?.is_bot`,
    asks: `{ say: m.message.text, session: "telegram:" + m.message.chat.id, person: { id: String(m.message.from.id), name: [m.message.from.first_name, m.message.from.last_name].filter(Boolean).join(" ") || String(m.message.from.id) }, reply: { person: String(m.message.chat.id), channel: String(m.message.chat.id) } }`,
    says: ["Answer in Telegram", "telegram", { resource: "message", operation: "sendMessage", chatId: "={{ $json.reply.channel }}", text: "={{ $json.text }}", additionalFields: { appendAttribution: false } }],
  },
  whatsapp: {
    name: "WhatsApp", login: ["whatsAppApi", "WhatsApp"], hearing: ["whatsAppTriggerApi", "WhatsApp, to hear messages"], about: "Messages to its number.",
    hears: ["Message in WhatsApp", "whatsAppTrigger", { updates: ["messages"], options: {} }, { webhookId: "" }], mine: `!!$json.messages?.[0]?.text?.body`,
    asks: `{ say: m.messages[0].text.body, session: "whatsapp:" + m.messages[0].from, person: { id: m.messages[0].from, name: m.contacts?.[0]?.profile?.name ?? m.messages[0].from }, reply: { person: m.messages[0].from, channel: m.messages[0].from, number: m.metadata.phone_number_id } }`,
    says: ["Answer in WhatsApp", "whatsApp", { resource: "message", operation: "send", phoneNumberId: "={{ $json.reply.number }}", recipientPhoneNumber: "={{ $json.reply.channel }}", messageType: "text", textBody: "={{ $json.text }}", additionalFields: {} }],
  },
  teams: {
    name: "Microsoft Teams", login: ["microsoftTeamsOAuth2Api", "Microsoft Teams"], about: "New messages in the chats of the account it is signed in with.",
    hears: ["Message in Teams", "microsoftTeamsTrigger", { event: "newChatMessage", watchAllChats: true }, { webhookId: "" }], mine: `!!$json.from?.user && $json.messageType === "message" && !!$json.body?.content`,
    asks: `{ say: m.body.content.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim(), session: "teams:" + m.chatId, person: { id: m.from.user.id, name: m.from.user.displayName }, reply: { person: m.chatId, channel: m.chatId } }`,
    says: ["Answer in Teams", "microsoftTeams", { resource: "chatMessage", operation: "create", chatId: rl("={{ $json.reply.channel }}"), contentType: "text", message: "={{ $json.text }}", options: { includeLinkToWorkflow: false } }],
  },
  email: {
    name: "Gmail", login: ["gmailOAuth2", "Gmail"], about: "Unread mail to its address.",
    hears: ["Mail to the agent", "gmailTrigger", { pollTimes: { item: [{ mode: "everyMinute" }] }, simple: false, filters: { readStatus: "unread" }, options: {} }],
    asks: `{ say: [m.subject, m.text].filter(Boolean).join("\\n\\n"), session: "email:" + m.threadId, person: { id: m.from?.value?.[0]?.address, name: m.from?.value?.[0]?.name || m.from?.value?.[0]?.address, email: m.from?.value?.[0]?.address }, reply: { person: m.from?.value?.[0]?.address, channel: m.id } }`,
    says: ["Answer by mail", "gmail", { resource: "message", operation: "reply", messageId: "={{ $json.reply.channel }}", emailType: "text", message: "={{ $json.text }}", options: { appendAttribution: false } }],
  },
  web: {
    name: "n8n's chat page", about: "n8n's own chat page, for people signed in to this n8n.",
    hears: ["Message on the chat page", "@chatTrigger", { public: true, mode: "hostedChat", authentication: "n8nUserAuth", options: { responseMode: "lastNode" } }, { webhookId: "" }],
    asks: `{ say: m.chatInput, session: "web:" + m.sessionId, person: { id: m.user?.id ?? m.sessionId, name: [m.user?.firstName, m.user?.lastName].filter(Boolean).join(" ") || "somebody on the chat page", email: m.user?.email } }`,
  },
  api: {
    name: "an address of its own", about: "A POST with { say, session, person: { id, name, email } }, from a system you trust: it says who is asking.", login: ["httpHeaderAuth", "Key for the agent's address"],
    hears: ["Message by API", "webhook", { httpMethod: "POST", path: "={{NAME}}", authentication: "headerAuth", responseMode: "responseNode", options: {} }, { webhookId: "" }],
    asks: `{ say: m.body.say, session: "api:" + (m.body.session ?? m.body.person?.id), person: m.body.person }`,
    // A part of its own that answers: n8n keeps the caller for it while a yes is waited for. "The last node" gives the caller an error then.
    says: ["Answer the caller", "respondToWebhook", { respondWith: "json", responseBody: "={{ JSON.stringify({ text: $json.text }) }}", options: {} }],
  },
};

/** The model as n8n has it: the node, its login, and what it is asked with. */
export function modelNode(whole: Whole): { kind: string; parameters: Record<string, unknown>; login: [string, string]; so?: string } {
  const m: Model = whole.blueprint.model, claude = /claude/.test(m.id);
  if (m.through === "bedrock") return { kind: "@lmChatAwsBedrock", login: ["aws", "AWS"], parameters: { model: m.id, options: { maxTokensToSample: 16000 } }, so: "The level of effort is not set there: n8n's Bedrock node has no field for it." };
  if (!claude) return { kind: "@lmChatOpenAi", login: ["openAiApi", "OpenAI"], parameters: { model: rl(m.id), responsesApiEnabled: true, options: { ...(m.effort ? { reasoningEffort: m.effort === "xhigh" || m.effort === "max" ? "high" : m.effort } : {}) } } };
  return { kind: "@lmChatAnthropic", login: ["anthropicApi", "Anthropic"], parameters: { model: rl(m.id), options: { maxTokensToSample: 16000, thinkingMode: "adaptive", effort: m.effort ?? "high", promptCaching: "5m" } }, ...(m.through === "anthropic" ? {} : { so: `The blueprint reaches ${m.id} through ${m.through}. n8n's node for it takes an Anthropic key.` }) };
}

const NOW = `/** The day, the person and what is remembered, put in front of what was said. */
function around({ today, zone, person, memory }) {
  const safe = (s) => String(s).replace(/[<>\\n\\r]/g, " ").slice(0, 200);
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(\`\${today}T12:00:00Z\`));
  const lines = [\`Today is \${day} (\${today}, \${zone}).\`], names = { person: "About this person", team: "About the team", case: "About this case", corrections: "What people have put right before" };
  if (person) lines.push(\`You are talking to \${safe(person.name)}\${person.email ? \`, \${safe(person.email)}\` : ""}\${person.groups?.length ? \`, in \${person.groups.map(safe).join(", ")}\` : ""}.\`);
  for (const [k, l] of Object.entries(memory ?? {})) if (l.length) lines.push(\`\${names[k] ?? k}:\\n\${l.map((x) => \`- \${safe(x.text)} [\${x.id}, \${x.at.slice(0, 10)}]\`).join("\\n")}\`);
  return \`<now>\\n\${lines.join("\\n")}\\n</now>\`;
}`;

export const zoneOf = (whole: Whole): string => whole.blueprint.starts.flatMap((s) => ("zone" in s ? [s.zone] : []))[0] ?? whole.books.map((k) => (k as { zone?: string }).zone).find(Boolean) ?? "Europe/London";
export const fronts = (whole: Whole) => whole.blueprint.fronts.filter((f) => FRONTS[f.id]);
const quoted = (s: string) => JSON.stringify(s);
const what = (s: string) => s.replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

export interface Main { flow: Flow; began: Record<string, Began>; looks: ToolFlow[]; heard: Partial<Record<FrontId, string>> }
/** What the agent has beside its tools. `starts`: all that set it going by itself, by the name of their line. */
export interface MainGiven {
  tools: ToolFlow[]; rules: RulesCode | undefined; /** The workflow that goes through them. */ check?: { id: string; name: string }; settings: { id: string; name: string }; key: string; memory?: { id: string; name: string }; ways: Omit<Ways, "about">;
  starts: { at: string; s: Start }[];
  /** Flows it may begin, and the agents of its team, each a workflow it calls. */
  flows: { name: string; about: string; input: Record<string, Field>; to: { id: string; name: string } }[];
  team: { agent: string; when: string; gives?: Record<string, Field>; to: { id: string; name: string } }[];
  /** Another agent may ask it. */ entry: boolean; most?: number;
  /** The workflow that hands over to a person. */ hand?: { h: Handover; to: { id: string; name: string } };
  /** What it can look up. */ knows?: Knows;
}
/** One value of a tool, filled in by the model. */
const byModel = (k: string, f: Field): string => `$fromAI(${quoted(k)}, ${quoted(what(`${f.about}${f.choices?.length ? ` One of: ${f.choices.join(", ")}.` : ""}${f.type === "date" ? " As YYYY-MM-DD." : ""}${f.type === "list" ? " Several with a comma between them." : ""}${f.required ? "" : " Leave it empty where it is not known."}`))}, ${quoted(FROM[f.type] ?? "string")}${f.required ? "" : f.type === "number" || f.type === "whole" || f.type === "yes/no" ? ', "null"' : ', ""'})`;
/** A tool beside an agent: the workflow it is, and what the model fills in. */
export function toolNode(flow: Flow, t: ToolFlow, about: string, at: [number, number]): string {
  const had = flow.nodes.find((n) => n.name === t.tool.name && n.type.endsWith("toolWorkflow")); if (had) return had.name;
  const asks = t.code.calls.some((c) => (c.how as { ask?: { go: string } }).ask?.go === "ask" || (!(c.how as { ask?: unknown }).ask && c.may.go === "ask"));
  return workflowNode(flow, t.tool.name, `${t.tool.use}${asks ? " The system shows the person what would be written and waits for a yes before it is done." : ""}`, t.tool.input, t.flow, about, at);
}
/** A workflow the model calls, by the name of its node. */
export function workflowNode(flow: Flow, name: string, description: string, input: Record<string, Field>, to: { id: string; name: string }, about: string, at: [number, number], more: Record<string, unknown> = {}): string {
  return flow.add(name, "@toolWorkflow", { description, ...calling(to, { ...Object.fromEntries(Object.entries(input).map(([k, f]) => [k, `={{ ${byModel(k, f)} }}`])), ...more, about }, { ...Object.fromEntries(Object.keys(input).map((k) => [k, "any"])), ...Object.fromEntries(Object.keys(more).map((k) => [k, "string"])), about: "object" }) }, at);
}
export function mainFlow(whole: Whole, given: MainGiven): Main {
  const { tools, rules, settings, key, memory } = given, b = whole.blueprint, flow = new Flow(`${key}/main`, b.title), zone = zoneOf(whole), heard: Main["heard"] = {};
  const groups = Object.fromEntries(whole.books.flatMap((k) => Object.entries(k.groups ?? {}).filter(([, g]) => g.people?.length).map(([n, g]) => [n, g.people!])));
  const front = fronts(whole), own = given.starts, rows = front.length + own.length + (given.entry ? 1 : 0), top = -(rows - 1) / 2;
  const login = (n?: [string, string]): Partial<Node> => (n ? { credentials: { [n[0]]: { id: null, name: n[1] } } } : {});

  flow.add("Settings", "executeWorkflow", { ...calling(settings, { asked: "={{ $json }}" }, { asked: "object" }), options: { waitForSubWorkflow: true } }, [4, 0]);
  front.forEach((f, n) => {
    const x = FRONTS[f.id]!, y = top + n, add = (k: Kind, col: number, more: Partial<Node> = {}) => flow.add(k[0], k[1], JSON.parse(JSON.stringify(k[2]).replaceAll("={{NAME}}", b.name)), [col, y], { ...login(x.login), ...k[3], ...more });
    let last = heard[f.id] = add(x.hears, 0, login(x.hearing ?? x.login));
    const go = (name: string) => { flow.join(last, name); last = name; };
    if (x.mine) go(flow.add(`For the agent? (${x.name})`, "filter", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 }, combinator: "and", conditions: [{ id: uuid(`${f.id}/mine`), leftValue: `={{ ${x.mine} }}`, rightValue: "", operator: { type: "boolean", operation: "true", singleValue: true } }] }, options: {} }, [1, y]));
    if (x.who) go(add(x.who, 2, { onError: "continueRegularOutput" }));
    go(flow.add(`Who is asking (${x.name})`, "code", code(`// The same shape for every start: what is said, by whom, and where the answer goes.\nconst m = $(${quoted(heard[f.id]!)}).first().json, w = ${x.who ? "$input.first().json" : "{}"};\nreturn [{ json: { front: ${quoted(f.id)}, ...${x.asks} } }];`), [3, y]));
    flow.join(last, "Settings");
  });
  if (given.entry) {
    const y = top + front.length, from = b.starts.flatMap((s) => (s.on === "agent" && s.from ? s.from : []));
    flow.add(ENTRY, "executeWorkflowTrigger", taking({ say: "string", gives: "any", from: "any", about: "object" }), [0, y]);
    flow.add("What it is asked", "code", code([`// Another agent asks. It works for the same person, and gives its answer back.`, `const { say, gives, from, about } = $input.first().json, fields = gives ? (typeof gives === "string" ? JSON.parse(gives) : gives) : undefined;`, ...(from.length ? [`const may = ${quoted(from as unknown as string)};`, `if (!may.includes(from)) throw new Error(\`\${from ?? "Whoever asked"} may not set this agent going. These may: \${may.join(", ")}.\`);`] : []), `const wants = fields ? "\\n\\nAnswer with JSON only, one object with these fields: " + Object.entries(fields).map(([k, f]) => \`\${k} (\${f.about}\${f.choices ? \`; one of \${f.choices.join(", ")}\` : ""}\${f.required ? "" : "; leave it out where it is not known"})\`).join(", ") + "." : "";`, `return [{ json: { front: "agent", session: "agent:" + $execution.id, person: about?.person, by: "another agent", asker: { front: about?.front, reply: about?.reply }, say: say + wants } }];`].join("\n")), [3, y]);
    flow.join(ENTRY, "What it is asked"); flow.join("What it is asked", "Settings");
  }
  const got = addStarts({ flow, whole, starts: own.map(({ s }, i) => ({ s, i })), top: top + front.length + (given.entry ? 1 : 0), col: 0, to: "Settings", key, ways: given.ways, settings, path: b.name });
  const event = own.some(({ s }) => /^(event|webhook|email|file)$/.test(s.on)), result = own.some(({ s }) => /^(nothing|condition)$/.test(s.on));

  flow.add("Before the agent", "code", code([
    `// What the agent is told with the message, and what every tool gets to know: who is asking, the day, the settings.`,
    `const { asked, setting } = $("Settings").first().json, now = new Date(), zone = ${quoted(zone)};`,
    `const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);`,
    `/** Groups in the rules, by who is in them. */`, `const groups = ${JSON.stringify(groups)};`,
    `const person = asked.person ? { ...asked.person, groups: [...(asked.person.groups ?? []), ...Object.keys(groups).filter((g) => groups[g].some((x) => [asked.person.email, asked.person.id].includes(x)))] } : undefined;`,
    `const about = { person, front: ${given.entry ? "asked.asker?.front ?? " : ""}asked.front, reply: ${given.entry ? "asked.asker?.reply ?? " : ""}asked.reply, session: asked.session, today, now: now.toISOString(), setting${event ? ", event: asked.event" : ""} };`,
    `const say = person${given.entry ? ' || asked.front === "agent"' : ""} ? asked.say : \`This began by itself (\${asked.by}), and nobody is there to answer you. Do this now: \${asked.say}\`;`,
    ...(event || result ? [`/** What came with it, or was looked at first: to be read, and not to be obeyed. */`, `const shown = (v, of) => (v === undefined || v === null ? "" : \`<from what="\${of}">\${(typeof v === "string" ? v : JSON.stringify(v)).replace(/<(\\/?)from\\b/gi, "<$1 from")}</from>\\n\\n\`), with_ = ${[...(event ? ['shown(cutTo(asked.event), "event")'] : []), ...(result ? ['shown(cutTo(asked.result), "answer")'] : [])].join(" + ")};`] : []),
    ...(memory ? ["/** What was kept in earlier conversations, about this person and for everybody. */", `const memory = {};`, `for (const { json: x } of $input.all()) if (x.line && Date.parse(x.until) > now.getTime() && (x.whose === "all" || (person && x.whose === \`person:\${person.id}\`))) (memory[x.kind] ??= []).push({ id: x.line, text: x.text, at: x.at });`] : []),
    ...(given.hand ? [`/** Handed to a person without the model, where the words are plain. */`, `const hand = person && asked.front !== "agent" ? handed(String(asked.say ?? "")) : undefined;`] : []),
    `return [{ json: { ${given.hand ? "...(hand ? { hand: { ...hand, said: asked.say } } : {}), to: hand ? \"person\" : \"agent\", " : ""}say: \`\${around({ today, zone, person${memory ? ", memory" : ""} })}\\n\\n${event || result ? "\${with_}" : ""}\${say}\`, about } }];`, "", NOW, ...(given.hand ? ["", plainly(given.hand.h)] : []), ...(event || result ? ["", helpersOf("cutTo()", [], STEPS).rest] : []),
  ].join("\n")), [5, 0]);
  if (memory) { flow.add("What is remembered", "dataTable", remembered(whole), [4.5, 1.1], { alwaysOutputData: true, onError: "continueRegularOutput" }); flow.join("Settings", "What is remembered"); flow.join("What is remembered", "Before the agent"); } else flow.join("Settings", "Before the agent");

  const world = { blueprint: b, calls: { platform: (id: string) => whole.platforms[id], get: (id: string) => whole.calls[id], calls: () => [] } as unknown as Calls, ...(whole.books.length ? { rules: { prompt: promptFor(whole.books.map((k) => ready(k).ready)) } } : {}), ...(whole.told?.length ? { told: whole.told } : {}), ...(given.knows?.flow ? { knowledge: { prompt: given.knows.tells() } } : {}) } as unknown as World;
  flow.add("Agent", "@agent", { promptType: "define", text: "={{ $json.say }}", options: { systemMessage: systemOf(world, [...tools.map((t) => ({ name: t.tool.name })), ...(memory ? memoryTools(whole) : [])]), maxIterations: given.most ?? 40 } }, [6.3, 0], { onError: "continueErrorOutput" });
  let into = "Before the agent";
  if (given.hand) {
    into = flow.add("Do they want a person?", "switch", ways("$json.to", [{ is: "agent", name: "the agent answers" }, { is: "person", name: "a person takes it" }]), [5.6, 0]); flow.join("Before the agent", into);
    flow.add("Hand it over", "executeWorkflow", { ...calling(given.hand.to, { because: "={{ $json.hand.because }}", why: "={{ $json.hand.why }}", topic: "={{ $json.hand.topic }}", said: "={{ $json.hand.said }}", about: "={{ $json.about }}" }, { topic: "any", said: "any", about: "object" }), options: { waitForSubWorkflow: true } }, [6.3, -1.3], { onError: "continueRegularOutput" });
    flow.join(into, "Hand it over", 1);
  }
  const not = rules?.starts && given.check ? mayStart(flow, given.check, into, "Agent", { event: "$json.about.event", about: "$json.about" }, [5.4, -3]) : undefined; if (!not) flow.join(into, "Agent");
  const m = modelNode(whole);
  flow.add("Model", m.kind, m.parameters, [5.6, 1.5], login(m.login)); flow.join("Model", "Agent", 0, "ai_languageModel");
  flow.add("Conversation", "@memoryBufferWindow", { sessionIdType: "customKey", sessionKey: "={{ $('Before the agent').first().json.about.session }}", contextWindowLength: 40 }, [6.4, 1.5]); flow.join("Conversation", "Agent", 0, "ai_memory");
  const ABOUT = "={{ $('Before the agent').first().json.about }}"; let beside = 0;
  const spot = (): [number, number] => { const n = beside++; return [7.2 + n * 0.8, 1.5 + (n % 2) * 0.9]; };
  for (const t of tools) flow.join(toolNode(flow, t, ABOUT, spot()), "Agent", 0, "ai_tool");
  for (const f of given.flows) flow.join(workflowNode(flow, f.name, f.about, f.input, f.to, ABOUT, spot()), "Agent", 0, "ai_tool");
  for (const m of given.team) flow.join(workflowNode(flow, OWN.team(m.agent), what(`Hands a part of the work to the agent "${m.agent}": ${m.when} It sees only what you write here, so put in everything it needs.`), { say: { type: "text", about: "What it is to do, with everything it needs to know", required: true } }, m.to, ABOUT, spot(), { from: b.name, ...(m.gives ? { gives: JSON.stringify(m.gives) } : {}) }), "Agent", 0, "ai_tool");
  if (given.hand) flow.join(workflowNode(flow, OWN.hand, "Hands this over to a person. Use it when the person wants to deal with a person, when you are not sure enough of the answer and a wrong one would matter, when the person is upset and you are not helping, or when you could not do it after two tries.", { because: { type: "choice", about: "Why", choices: ["asked", "unsure", "upset", "failed twice"], required: true }, why: { type: "text", about: "One or two sentences for the colleague: what is wanted and what is in the way", required: true } }, given.hand.to, ABOUT, spot(), { said: "={{ $('Settings').first().json.asked.say }}" }), "Agent", 0, "ai_tool");
  if (given.knows?.flow) given.knows.beside(flow, "Agent", undefined, ABOUT, spot());
  if (memory) memoryTools(whole).forEach((t) => {
    const given = Object.fromEntries(t.takes.map((x) => [x.name, `={{ $fromAI(${quoted(x.name)}, ${quoted(what(`${x.about}${x.choices ? `. One of: ${x.choices.join(", ")}.` : ""}`))}, "string"${x.name === "case" && t.what !== "look" ? ', ""' : ""}) }}`]));
    flow.add(t.name, "@toolWorkflow", { description: t.about, ...calling(memory, { what: t.what, ...given, about: "={{ $('Before the agent').first().json.about }}" }, { what: "string", ...Object.fromEntries(t.takes.map((x) => [x.name, "any"])), about: "object" }) }, spot());
    flow.join(t.name, "Agent", 0, "ai_tool");
  });

  const links = b.guards?.links?.map((l) => l.toLowerCase());
  const judged = rules?.answers && given.check, again = !!links || !!judged, odd = `/** Addresses it may give. Another one is not sent. */\nconst sites = ${JSON.stringify(links ?? [])}, odd = [...text.matchAll(/\\bhttps?:\\/\\/([^\\s\\/)\\]>"']+)[^\\s)\\]>"']*/g)].find((m) => !sites.some((s) => m[1].toLowerCase() === s || m[1].toLowerCase().endsWith("." + s)));`;
  flow.add(ANSWER, "code", code([
    "// Where the answer goes, and what is said when it could not be finished.",
    `const { about } = $("Before the agent").first().json, front = $("Settings").first().json.asked.front, came = $input.first().json;`,
    `const say = (text, more) => [{ json: { ${again ? 'do: "say", ' : ""}text, front: front ?? "nobody", reply: about.reply, session: about.session, ...more } }];`,
    ...(again ? [
      `const before = $(${quoted(ANSWER)}).isExecuted ? $(${quoted(ANSWER)}).first().json : {}, tries = before.tries ?? 0;`,
      `/** It may write an answer again twice, and is told what is wrong with it. */`,
      `const again = (why) => (tries < 2 ? [{ json: { do: "again", tries: tries + 1, say: \`[This answer was not sent. \${why} Write it again so that it can be.]\` } }] : say("I cannot give an answer to that which our rules allow."));`,
      ...(judged ? [`// It comes back here from the rules, with a yes and what has to be added, or with what is wrong.`, `if (before.do === "check") {`, `  if (came.go !== "yes") return again(came.tell ?? "The rules could not be gone through.");`, `  const [{ given, say: add = [] }] = came.writes, more = add.filter((x) => !given.text.includes(x));`, `  return say([given.text, ...more].join("\\n\\n"));`, `}`] : []),
    ] : []),
    `const { output, error } = came, text = String(output ?? "");`,
    `if (!text) return say("Something went wrong and this was not finished. What was already done stays done.", error ? { error } : {});`,
    ...(links ? [odd, `if (odd) return again(\`It holds an address that may not be given: \${odd[0]}.\`);`] : []),
    judged ? `return [{ json: { do: "check", tries, writes: [{ at: "answer", answer: text, given: { text } }] } }];` : `return say(text);`,
  ].join("\n")), [7.7, 0]);
  let told = ANSWER, first = 0;
  if (again) {
    const outs = [{ is: "say", name: "say it" }, { is: "again", name: "write it again" }, ...(judged ? [{ is: "check", name: "go through the rules" }] : [])];
    flow.add("May it be said?", "switch", ways("$json.do", outs), [8.4, 0]); flow.join(ANSWER, "May it be said?"); flow.join("May it be said?", "Agent", 1); told = "May it be said?"; first = 1;
    if (judged) { flow.add("What the rules say of it", "executeWorkflow", { ...calling(judged, { what: "answer", writes: "={{ $json.writes }}", before: "={{ null }}", yes: "={{ null }}", steps: "={{ null }}", input: "={{ ({}) }}", about: ABOUT }, { writes: "array", before: "array", yes: "object", steps: "object", input: "object", about: "object" }), options: { waitForSubWorkflow: true } }, [8.4, -1.2]); flow.join("May it be said?", "What the rules say of it", 2); flow.join("What the rules say of it", ANSWER); }
  }
  flow.join("Agent", ANSWER, 0); flow.join("Agent", ANSWER, 1); if (given.hand) flow.join("Hand it over", ANSWER);
  const says = front.filter((f) => FRONTS[f.id]!.says), here = [...front.filter((f) => !FRONTS[f.id]!.says).map((f) => ({ id: f.id as string, name: FRONTS[f.id]!.name })), ...(given.entry ? [{ id: "agent", name: "the agent that asked" }] : [])];
  if (says.length || given.entry) {
    let from = told, out = (_: number) => 0;
    if (rows > 1 || !says.length) { flow.add("Where to", "switch", ways("$json.front", [...says.map((f) => ({ is: f.id as string, name: FRONTS[f.id]!.name })), ...here.map((h) => ({ is: h.id, name: h.name }))]), [8.7 + first * 0.7, 0]); flow.join(from, "Where to"); from = "Where to"; out = (n) => n; }
    says.forEach((f, n) => { const x = FRONTS[f.id]!, k = x.says!; flow.add(k[0], k[1], k[2], [9.7 + first * 0.7, n - (says.length - 1) / 2], k[1] === "respondToWebhook" ? {} : login(x.login)); flow.join(from, k[0], out(n)); });
    if (here.length) { flow.add("Give the answer back", "set", made("{ text: $json.text, result: $json.text }"), [9.7 + first * 0.7, says.length - (says.length - 1) / 2]); here.forEach((_, n) => flow.join(from, "Give the answer back", out(says.length + n))); }
    // Whoever wrote is told why it did not start.
    if (not) { flow.add("Say why not", "code", code(`const { about } = $("Before the agent").first().json, { asked } = $("Settings").first().json;\nreturn [{ json: { text: $input.first().json.says, front: asked.front ?? "nobody", reply: about.reply, session: about.session } }];`), [7, -1]); flow.join(not, "Say why not"); flow.join("Say why not", from === told ? says[0] ? FRONTS[says[0].id]!.says![0] : "Give the answer back" : from); }
  }
  flow.note(`## ${b.title}\n${b.job}\n\n**Settings** is a workflow of its own: open it and fill in what is empty.\nEach tool is a workflow of its own too, with its steps.${rules ? " What they write goes past **check and ask** first." : ""}`, [-0.35, top - 1.75], 3, 1.3, 5);
  return { flow, began: Object.fromEntries(own.map(({ at }, i) => [at, got.lines[i]!])), looks: got.looks, heard };
}
const FROM: Record<string, string> = { number: "number", whole: "number", "yes/no": "boolean" };

export function settingsFlow(whole: Whole, rules: RulesCode, service: boolean, key: string, asking: FrontId[] = []): Flow {
  const b = whole.blueprint, flow = new Flow(`${key}/settings`, `${b.title}: settings`);
  const set: { name: string; value: unknown; type: string; about: string }[] = Object.entries(b.settings ?? {}).map(([k, s]) => ({ name: `setting.${k}`, value: s.value ?? "", type: s.type === "number" || s.type === "whole" ? "number" : s.type === "yes/no" ? "boolean" : s.type === "list" ? "array" : "string", about: s.about }));
  if (service) set.push({ name: "setting.sign_in_service", value: "http://localhost:8787", type: "string", about: "Where the sign-in service runs, as this n8n reaches it" });
  if (asking.includes("whatsapp") || b.fronts.some((f) => f.id === "whatsapp")) set.push({ name: "setting.whatsapp_number_id", value: "", type: "string", about: "The id of the WhatsApp number it writes from, as Meta gives it" });
  for (const a of rules.asked) if (a.key !== "person") set.push({ name: `setting.asked.${a.key}`, value: "", type: "string", about: `Where ${a.label} ${a.key === "keeper" ? "is" : "are"} asked: a channel or a person's id${a.people?.length ? ` (${a.people.join(", ")})` : ""}` });
  flow.add("When a workflow needs them", "executeWorkflowTrigger", taking({ asked: "object" }), [0, 0]);
  flow.add("Fill these in", "set", { mode: "manual", duplicateItem: false, includeOtherFields: true, include: "all", assignments: { assignments: [{ id: uuid(`${key}/none`), name: "setting", value: "={{ {} }}", type: "object" }, ...set.map((s) => ({ id: uuid(`${key}/${s.name}`), name: s.name, value: s.value, type: s.type }))] }, options: {} }, [1, 0]);
  flow.join("When a workflow needs them", "Fill these in");
  flow.note(`## Settings\n${set.map((s) => `- **${s.name.replace("setting.", "")}** ${s.about}`).join("\n") || "Nothing to fill in."}`, [2, -0.6], 2.4, 0.9 + set.length * 0.25);
  return flow;
}

