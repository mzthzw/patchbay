// The agent itself: what sets it going, who is asking, the settings, the agent with its model, memory and tools, and the answer.
import type { FrontId, Model } from "../../blueprint/types.ts";
import type { Calls, World } from "../../runtime/world.ts";
import { systemOf } from "../../runtime/prompt.ts";
import { promptFor } from "../../rules/judge.ts";
import { ready } from "../../rules/book.ts";
import type { RulesCode } from "../rules.ts";
import type { Whole } from "../types.ts";
import type { ToolFlow } from "./tools.ts";
import { memoryTools, remembered } from "./memory.ts";
import { calling, code, Flow, taking, uuid, type Node } from "./draw.ts";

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
    hears: ["Message by API", "webhook", { httpMethod: "POST", path: "={{NAME}}", authentication: "headerAuth", responseMode: "lastNode", options: {} }, { webhookId: "" }],
    asks: `{ say: m.body.say, session: "api:" + (m.body.session ?? m.body.person?.id), person: m.body.person }`,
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

export interface Main { flow: Flow; starts: Record<number, string>; heard: Partial<Record<FrontId, string>> }
export function mainFlow(whole: Whole, tools: ToolFlow[], rules: RulesCode | undefined, settings: { id: string; name: string }, key: string, memory?: { id: string; name: string }): Main {
  const b = whole.blueprint, flow = new Flow(`${key}/main`, b.title), zone = zoneOf(whole), heard: Main["heard"] = {}, starts: Main["starts"] = {};
  const groups = Object.fromEntries(whole.books.flatMap((k) => Object.entries(k.groups ?? {}).filter(([, g]) => g.people?.length).map(([n, g]) => [n, g.people!])));
  const front = fronts(whole), own = b.starts.map((s, i) => ({ s, i })).filter(({ s }) => s.on === "schedule" || s.on === "webhook"), rows = front.length + own.length, top = -(rows - 1) / 2;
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
  own.forEach(({ s, i }, n) => {
    const y = top + front.length + n, name = s.on === "schedule" ? flow.add("On a timetable", "scheduleTrigger", { rule: { interval: [{ field: "cronExpression", expression: s.cron }] } }, [0, y]) : flow.add("When it is called", "webhook", { httpMethod: "POST", path: s.on === "webhook" ? s.path.replace(/^\//, "") : "", authentication: "headerAuth", responseMode: "onReceived", options: {} }, [0, y], { webhookId: "", credentials: { httpHeaderAuth: { id: null, name: "Key for the agent's address" } } });
    starts[i] = name;
    const says = s.on === "schedule" ? "on a timetable" : "a call from another system", does = "do" in s ? s.do : "";
    const w = flow.add(`What it is to do${own.length > 1 ? ` (${n + 1})` : ""}`, "code", code(`// It begins by itself, so nobody is there to answer.\n${s.on === "webhook" ? "const event = $input.first().json.body;\n" : ""}return [{ json: { front: null, session: "start:" + $execution.id, person: null, by: ${quoted(says)}, say: ${quoted(does)}${s.on === "webhook" ? ", event" : ""} } }];`), [3, y]);
    flow.join(name, w); flow.join(w, "Settings");
  });

  flow.add("Before the agent", "code", code([
    `// What the agent is told with the message, and what every tool gets to know: who is asking, the day, the settings.`,
    `const { asked, setting } = $("Settings").first().json, now = new Date(), zone = ${quoted(zone)};`,
    `const today = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);`,
    `/** Groups in the rules, by who is in them. */`, `const groups = ${JSON.stringify(groups)};`,
    `const person = asked.person ? { ...asked.person, groups: [...(asked.person.groups ?? []), ...Object.keys(groups).filter((g) => groups[g].some((x) => [asked.person.email, asked.person.id].includes(x)))] } : undefined;`,
    `const about = { person, front: asked.front, reply: asked.reply, session: asked.session, today, now: now.toISOString(), setting${own.some((o) => o.s.on === "webhook") ? ", event: asked.event" : ""} };`,
    `const say = person ? asked.say : \`This began by itself (\${asked.by}), and nobody is there to answer you. Do this now: \${asked.say}\`${own.some((o) => o.s.on === "webhook") ? " + (asked.event === undefined ? \"\" : `\\n\\n<from what=\"event\">${JSON.stringify(asked.event).replace(/<(\\/?)from\\b/gi, \"<$1 from\")}</from>`)" : ""};`,
    ...(memory ? ["/** What was kept in earlier conversations, about this person and for everybody. */", `const memory = {};`, `for (const { json: x } of $input.all()) if (x.line && Date.parse(x.until) > now.getTime() && (x.whose === "all" || (person && x.whose === \`person:\${person.id}\`))) (memory[x.kind] ??= []).push({ id: x.line, text: x.text, at: x.at });`] : []),
    `return [{ json: { say: \`\${around({ today, zone, person${memory ? ", memory" : ""} })}\\n\\n\${say}\`, about } }];`, "", NOW,
  ].join("\n")), [5, 0]);
  if (memory) { flow.add("What is remembered", "dataTable", remembered(whole), [4.5, 1.1], { alwaysOutputData: true, onError: "continueRegularOutput" }); flow.join("Settings", "What is remembered"); flow.join("What is remembered", "Before the agent"); } else flow.join("Settings", "Before the agent");

  const world = { blueprint: b, calls: { platform: (id: string) => whole.platforms[id], get: (id: string) => whole.calls[id], calls: () => [] } as unknown as Calls, ...(whole.books.length ? { rules: { prompt: promptFor(whole.books.map((k) => ready(k).ready)) } } : {}), ...(whole.told?.length ? { told: whole.told } : {}) } as unknown as World;
  flow.add("Agent", "@agent", { promptType: "define", text: "={{ $json.say }}", options: { systemMessage: systemOf(world, [...tools.map((t) => ({ name: t.tool.name })), ...(memory ? memoryTools(whole) : [])]), maxIterations: 40 } }, [6.3, 0], { onError: "continueErrorOutput" });
  flow.join("Before the agent", "Agent");
  const m = modelNode(whole);
  flow.add("Model", m.kind, m.parameters, [5.6, 1.5], login(m.login)); flow.join("Model", "Agent", 0, "ai_languageModel");
  flow.add("Conversation", "@memoryBufferWindow", { sessionIdType: "customKey", sessionKey: "={{ $('Before the agent').first().json.about.session }}", contextWindowLength: 40 }, [6.4, 1.5]); flow.join("Conversation", "Agent", 0, "ai_memory");
  tools.forEach((t, n) => {
    const asks = t.code.calls.some((c) => (c.how as { ask?: { go: string } }).ask?.go === "ask" || (!(c.how as { ask?: unknown }).ask && c.may.go === "ask"));
    const value = { ...Object.fromEntries(Object.entries(t.tool.input).map(([k, f]) => [k, `={{ $fromAI(${quoted(k)}, ${quoted(what(`${f.about}${f.choices?.length ? ` One of: ${f.choices.join(", ")}.` : ""}${f.type === "date" ? " As YYYY-MM-DD." : ""}${f.type === "list" ? " Several with a comma between them." : ""}${f.required ? "" : " Leave it empty where it is not known."}`))}, ${quoted(FROM[f.type] ?? "string")}${f.required ? "" : f.type === "number" || f.type === "whole" || f.type === "yes/no" ? ', "null"' : ', ""'}) }}`])), about: "={{ $('Before the agent').first().json.about }}" };
    flow.add(t.tool.name, "@toolWorkflow", { description: `${t.tool.use}${asks ? " The system shows the person what would be written and waits for a yes before it is done." : ""}`, ...calling(t.flow, value, { ...Object.fromEntries(Object.keys(t.tool.input).map((k) => [k, "any"])), about: "object" }) }, [7.2 + n * 0.8, 1.5 + (n % 2) * 0.9]);
    flow.join(t.tool.name, "Agent", 0, "ai_tool");
  });
  if (memory) memoryTools(whole).forEach((t, n) => {
    const given = Object.fromEntries(t.takes.map((x) => [x.name, `={{ $fromAI(${quoted(x.name)}, ${quoted(what(`${x.about}${x.choices ? `. One of: ${x.choices.join(", ")}.` : ""}`))}, "string"${x.name === "case" && t.what !== "look" ? ', ""' : ""}) }}`]));
    flow.add(t.name, "@toolWorkflow", { description: t.about, ...calling(memory, { what: t.what, ...given, about: "={{ $('Before the agent').first().json.about }}" }, { what: "string", ...Object.fromEntries(t.takes.map((x) => [x.name, "any"])), about: "object" }) }, [7.2 + (tools.length + n) * 0.8, 1.5 + ((tools.length + n) % 2) * 0.9]);
    flow.join(t.name, "Agent", 0, "ai_tool");
  });

  flow.add("The answer", "code", code(`// Where the answer goes, and what is said when it could not be finished.\nconst { about } = $("Before the agent").first().json, { output, error } = $input.first().json;\nreturn [{ json: { text: output || "Something went wrong and this was not finished. What was already done stays done.", front: about.front ?? "nobody", reply: about.reply, session: about.session, ...(error ? { error } : {}) } }];`), [7.7, 0]);
  flow.join("Agent", "The answer", 0); flow.join("Agent", "The answer", 1);
  const says = front.filter((f) => FRONTS[f.id]!.says);
  if (says.length) {
    let from = "The answer", out = (_: number) => 0;
    if (front.length + own.length > 1) { flow.add("Where to", "switch", { mode: "rules", options: {}, rules: { values: says.map((f) => ({ conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 4 }, combinator: "and", conditions: [{ id: uuid(`to/${f.id}`), leftValue: "={{ $json.front }}", rightValue: f.id, operator: { type: "string", operation: "equals", name: "filter.operator.equals" } }] }, renameOutput: true, outputKey: FRONTS[f.id]!.name })) } }, [8.7, 0]); flow.join(from, "Where to"); from = "Where to"; out = (n) => n; }
    says.forEach((f, n) => { const x = FRONTS[f.id]!, k = x.says!; flow.add(k[0], k[1], k[2], [9.7, n - (says.length - 1) / 2], login(x.login)); flow.join(from, k[0], out(n)); });
  }
  flow.note(`## ${b.title}\n${b.job}\n\n**Settings** is a workflow of its own: open it and fill in what is empty.\nEach tool is a workflow of its own too, with its steps.${rules ? " What they write goes past **check and ask** first." : ""}`, [-0.35, top - 1.75], 3, 1.3, 5);
  return { flow, starts, heard };
}
const FROM: Record<string, string> = { number: "number", whole: "number", "yes/no": "boolean" };

export function settingsFlow(whole: Whole, rules: RulesCode, service: boolean, key: string): Flow {
  const b = whole.blueprint, flow = new Flow(`${key}/settings`, `${b.title}: settings`);
  const set: { name: string; value: unknown; type: string; about: string }[] = Object.entries(b.settings ?? {}).map(([k, s]) => ({ name: `setting.${k}`, value: s.value ?? "", type: s.type === "number" || s.type === "whole" ? "number" : s.type === "yes/no" ? "boolean" : s.type === "list" ? "array" : "string", about: s.about }));
  if (service) set.push({ name: "setting.sign_in_service", value: "http://localhost:8787", type: "string", about: "Where the sign-in service runs, as this n8n reaches it" });
  for (const a of rules.asked) if (a.key !== "person") set.push({ name: `setting.asked.${a.key}`, value: "", type: "string", about: `Where ${a.label} ${a.key === "keeper" ? "is" : "are"} asked: a channel or a person's id${a.people?.length ? ` (${a.people.join(", ")})` : ""}` });
  flow.add("When a workflow needs them", "executeWorkflowTrigger", taking({ asked: "object" }), [0, 0]);
  flow.add("Fill these in", "set", { mode: "manual", duplicateItem: false, includeOtherFields: true, include: "all", assignments: { assignments: [{ id: uuid(`${key}/none`), name: "setting", value: "={{ {} }}", type: "object" }, ...set.map((s) => ({ id: uuid(`${key}/${s.name}`), name: s.name, value: s.value, type: s.type }))] }, options: {} }, [1, 0]);
  flow.join("When a workflow needs them", "Fill these in");
  flow.note(`## Settings\n${set.map((s) => `- **${s.name.replace("setting.", "")}** ${s.about}`).join("\n") || "Nothing to fill in."}`, [2, -0.6], 2.4, 0.9 + set.length * 0.25);
  return flow;
}

