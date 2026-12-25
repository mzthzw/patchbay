// An n8n workflow, as n8n's own "Download" gives it, read into steps in words. The usual resource and operation of each node, which
// a file leaves out where nobody changed them, are in n8n.json: read from n8n 2.50.20 (dist/types/nodes.json), names only.
import { readFileSync } from "node:fs";
import type { Start } from "../../blueprint/types.ts";
import { cap, spaced } from "../../guide/words.ts";
import { address, Clean, keysIn, list, long, meant, MOST, obj, plainWords, said, secretName, shown, value, way, table, tooLong, type Seen, type Step } from "./seen.ts";

type Known = { name: string; resource?: string; usual?: Record<string, string> };
let known: Record<string, Known> | undefined;
const nodeOf = (kind: string): Known | undefined => { known ??= JSON.parse(readFileSync(new URL("./n8n.json", import.meta.url), "utf8")) as Record<string, Known>; return Object.hasOwn(known, kind) ? known[kind] : undefined; };

interface Node { name: string; kind: string; p: Record<string, any>; off: boolean; own: boolean; version: number }
const SHAPING: Record<string, string> = table({
  set: "Put together", merge: "Bring together what came from the steps before", splitOut: "Take the list apart, one by one", aggregate: "Gather everything into one list", itemLists: "Work on the list", limit: "Keep only the first ones", sort: "Put them in order", removeDuplicates: "Leave out those seen before", noOp: "Go on", summarize: "Add up", renameKeys: "Rename fields", dateTime: "Work out the date", html: "Take what is needed from the page, or write one", markdown: "Turn the text into the right form", xml: "Read the XML",
  extractFromFile: "Read what is in the file", convertToFile: "Make a file of it", spreadsheetFile: "Read or write the spreadsheet file", readPDF: "Read the PDF", compareDatasets: "Compare the two lists", editImage: "Change the picture", crypto: "Work out a code", moveBinaryData: "Move the file's content", compression: "Pack or unpack the files", executionData: "Note it in the run", memoryManager: "Look after what was said before", documentDefaultDataLoader: "Read the documents", readWriteFile: "Read or write a file", splitInBatches: "",
});
const CODE = new Set(["code", "function", "functionItem", "executeCommand", "toolCode", "aiTransform", "ssh", "evaluation"]), CHOOSE = new Set(["if", "filter", "switch"]);
const AGENT = new Set(["agent", "agentTool", "openAiAssistant", "chainLlm", "chainSummarization", "chainRetrievalQa", "informationExtractor", "textClassifier", "sentimentAnalysis", "openAi", "anthropic", "googleGemini", "ollama", "mistralAi", "deepSeek", "perplexity", "guardrails"]);
const TALKS: Record<string, Seen["starts"][number]["front"]> = table({ chatTrigger: "widget", manualChatTrigger: "web", slackTrigger: "slack", telegramTrigger: "telegram", whatsAppTrigger: "whatsapp", microsoftTeamsTrigger: "teams", microsoftAgent365Trigger: "teams" });
const START = /Trigger$|^(webhook|cron|interval|start|emailReadImap|rssFeedRead|form)$/;

const COMPARE: Record<string, string> = table({
  equals: "is", equal: "is", notEquals: "is not", notEqual: "is not", contains: "contains", notContains: "does not contain", startsWith: "begins with", notStartsWith: "does not begin with", endsWith: "ends with", notEndsWith: "does not end with", regex: "matches the pattern", notRegex: "does not match the pattern",
  gt: "is over", larger: "is over", gte: "is at least", largerEqual: "is at least", lt: "is under", smaller: "is under", lte: "is at most", smallerEqual: "is at most", after: "is after", before: "is before", afterOrEquals: "is not before", beforeOrEquals: "is not after", lengthEquals: "has a length of", lengthGt: "has more than", lengthLt: "has fewer than", lengthGte: "has at least", lengthLte: "has at most",
});
const ALONE: Record<string, string> = table({ exists: "is there", notExists: "is not there", empty: "is empty", notEmpty: "is not empty", isEmpty: "is empty", isNotEmpty: "is not empty", true: "is yes", false: "is no" });

export const knowsN8n = (d: unknown): boolean => Array.isArray(obj(d).nodes);

export function readN8n(d: Record<string, any>, file: string): { seen: Seen; clean: Clean } {
  const clean = new Clean(d), left: string[] = [], odd = new Map<string, number>(), filled = new Set<string>();
  const nodes: Node[] = [], at = new Map<string, Node>();
  for (const raw of list(d.nodes)) {
    const n = obj(raw); if (typeof n.type !== "string" || typeof n.name !== "string") continue;
    let kind = n.type.split(".").pop()!; const own = /^(n8n-nodes-base|@n8n\/n8n-nodes-langchain)\./.test(n.type);
    if (!nodeOf(kind) && /Tool$/.test(kind) && nodeOf(kind.slice(0, -4))) kind = kind.slice(0, -4);
    const node = { name: n.name, kind, p: obj(n.parameters), off: n.disabled === true, own, version: Number(n.typeVersion) || 1 };
    nodes.push(node); at.set(n.name, node);
  }
  const notes = nodes.filter((n) => n.kind === "stickyNote").length, real = nodes.filter((n) => n.kind !== "stickyNote"); if (real.length > MOST.steps) throw tooLong(file);
  const text = (raw: unknown, of: Node, most = 400) => said(raw, clean, { most, odd: () => odd.set(of.name, (odd.get(of.name) ?? 0) + 1) });
  const show = (n: Node) => clean.name(n.name);

  // ---- what leads where
  const main = new Map<string, string[][]>(), under = new Map<string, { kind: string; of: Node }[]>();
  const lines = d.connections && typeof d.connections === "object" ? (d.connections as Record<string, unknown>) : {};
  for (const from of nodes) {
    if (!Object.hasOwn(lines, from.name)) continue;
    for (const [kind, outs] of Object.entries(obj(lines[from.name]))) {
      if (kind === "main") main.set(from.name, list(outs).map((o) => list(o).map((c) => String(obj(c).node ?? "")).filter((x) => at.has(x))));
      else for (const c of list(outs).flat()) { const to = String(obj(c).node ?? ""); if (at.has(to)) under.set(from.name, [...(under.get(from.name) ?? []), { kind, of: at.get(to)! }]); }
    }
  }
  // One that is switched off is passed by, as n8n does.
  const through = (name: string, seen = new Set<string>()): string[] => { const n = at.get(name)!; if (!n.off || seen.has(name)) return n.off ? [] : [name]; seen.add(name); return (main.get(name)?.[0] ?? []).flatMap((x) => through(x, seen)); };
  const outs = (n: Node) => (main.get(n.name) ?? []).map((o) => [...new Set(o.flatMap((x) => through(x)))]);

  // ---- in the order it runs
  const isStart = (n: Node) => START.test(n.kind) && !under.has(n.name) && !(n.kind === "form" && real.some((x) => main.get(x.name)?.flat().includes(n.name))) && !(n.kind === "rssFeedRead" && real.some((x) => main.get(x.name)?.flat().includes(n.name)));
  const starts = real.filter(isStart), order: Node[] = [], place = new Map<string, number>(), stack: string[] = [];
  for (const s of [...starts.filter((x) => !x.off)].reverse()) stack.push(...outs(s).flat().reverse());
  while (stack.length) { const name = stack.pop()!; if (place.has(name)) continue; const n = at.get(name)!; if (isStart(n) || under.has(name)) continue; place.set(name, order.length); order.push(n); stack.push(...outs(n).flat().filter((x) => !place.has(x)).reverse()); }
  // A piece with no start of its own is still work somebody does by hand.
  if (!starts.length) for (const n of real) if (!place.has(n.name) && !under.has(n.name) && !n.off) { place.set(n.name, order.length); order.push(n); }

  // ---- what each does
  const condition = (n: Node, c: Record<string, any>): string => {
    const new_ = list(c.conditions), join_ = c.combinator === "or" || n.p.combineOperation === "any" || n.p.combinator === "or" ? " or " : " and ";
    const one = (l: unknown, op: string, r: unknown) => { if (typeof l === "string" && /^=?\{\{/.test(l) && !meant(l.replace(/^=?\{\{|\}\}$/g, ""))) odd.set(n.name, (odd.get(n.name) ?? 0) + 1); return ALONE[op] && !(op === "true" && r) ? `${value(l, clean)} ${ALONE[op]}` : `${value(l, clean)} ${COMPARE[op] ?? spaced(op || "is")} ${value(r, clean)}`; };
    if (new_.length) return new_.slice(0, 20).map((x) => one(obj(x).leftValue, String(obj(obj(x).operator).operation ?? ""), obj(x).rightValue)).join(join_);
    return Object.entries(c).flatMap(([type, x]) => list(x).slice(0, 20).map((y) => one(obj(y).value1, String(obj(y).operation ?? (type === "boolean" ? "equal" : type === "number" ? "smaller" : "equal")), obj(y).value2 ?? (type === "boolean" ? "yes" : "")))).join(join_);
  };
  const go = (n: Node, i: number) => (outs(n)[i] ?? []).filter((x) => place.has(x)).map((x) => place.get(x)!);
  const where = (n: Node, i: number, when?: string): NonNullable<Step["then"]> => { const to = go(n, i); return to.length ? to.map((x) => ({ ...(when ? { when } : {}), to: x })) : [{ ...(when ? { when } : {}), to: "end" as const }]; };
  /** What somebody picked from a list on the node, by the name it showed them; and the words of a message. */
  const details = (n: Node): string => {
    const out: string[] = [];
    for (const [k, v] of Object.entries(n.p)) {
      const o = obj(v);
      if (typeof o.cachedResultName === "string" && o.cachedResultName) { out.push(`${spaced(k).replace(/ id$/, "")}: ${clean.name(o.cachedResultName)}`); continue; }
      if (/^(text|message|messageText|subject|body|content|caption|title|name|summary|description|htmlBody)$/.test(k) && typeof v === "string" && v.trim()) { const s = text(/<[a-z][^>]*>/i.test(v) ? v.slice(0, 20_000).replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]{0,2000}>/g, " ").replace(/[ \t]{2,}/g, " ") : v, n, 600); if (s) out.push(`${spaced(k)}: ${s.includes("\n") || s.length > 80 ? `“${s.replace(/\n+/g, " / ")}”` : s}`); continue; }
      if (!["resource", "operation", "authentication", "options", "additionalFields", "select", "descriptionType", "toolDescription"].includes(k) && v !== "" && v !== false && v !== null && !(typeof v === "object" && !Object.keys(v as object).length)) filled.add(n.name);
    }
    return out.length ? ` (${out.join("; ")})` : "";
  };
  const deed = (n: Node): Pick<Step, "says" | "deed"> => {
    const k = nodeOf(n.kind), app = (k?.name ?? spaced(n.kind)).replace(/ (Trigger|Tool)$/, ""), record = typeof n.p.resource === "string" && plainWords(n.p.resource) ? n.p.resource : k?.resource ?? "", verb = typeof n.p.operation === "string" && plainWords(n.p.operation) ? n.p.operation : k?.usual?.[record] ?? k?.usual?.["*"] ?? (Object.values(k?.usual ?? {})[0] ?? "");
    const v = spaced(verb).replace(/^get all\b/, "get many"), r = spaced(record === "sheet" ? "row" : record);
    return { says: v ? `${cap(v)}${r && !v.includes(r) ? ` ${r}` : ""} in ${app}` : `Work with ${app}`, deed: { app: n.kind, called: app, record, verb: verb || "" } };
  };
  const http = (n: Node): Pick<Step, "says" | "deed"> => {
    const method = String(n.p.method ?? n.p.requestMethod ?? "GET").toUpperCase().slice(0, 8), url = address(n.p.url), read = clean.text(shown(url), 160);
    return { says: `Ask ${read || "an address worked out before"} (${/^[A-Z]+$/.test(method) ? method : "GET"})`, deed: { app: "http", called: "", record: "", verb: method, http: { method, url } } };
  };
  const told = (n: Node): string => {
    const o = obj(n.p.options), all = [o.systemMessage, n.p.systemMessage, n.p.instructions, n.p.systemPromptTemplate, obj(n.p.options).systemPromptTemplate, ...list(obj(n.p.messages).messageValues).map((x) => obj(x).message), ...list(obj(n.p.responses).values).map((x) => obj(x).content), ...list(obj(n.p.messages).values).map((x) => obj(x).content), n.p.text, n.p.prompt, n.p.inputText];
    // What a chat said goes to the agent by itself.
    const parts = all.filter((x): x is string => typeof x === "string" && !!x.trim() && !/^=?\s*\{\{\s*\$json\.(chatInput|text|message\.text)\s*\}\}\s*$/.test(x)).map((x) => text(x, n, 12_000));
    for (const c of list(obj(n.p.categories).categories)) parts.push(`- ${text(obj(c).category, n, 80)}: ${text(obj(c).description, n, 300)}`);
    for (const a of list(obj(n.p.attributes).attributes)) parts.push(`- ${text(obj(a).name, n, 80)}: ${text(obj(a).description, n, 300)}`);
    return [...new Set(parts)].join("\n\n");
  };
  const step = (n: Node): Step => {
    const name = show(n), base = { name };
    if (CHOOSE.has(n.kind)) {
      if (n.kind === "switch") {
        const rules = list(obj(n.p.rules).values).length ? list(obj(n.p.rules).values) : list(obj(n.p.rules).rules), out: NonNullable<Step["then"]> = [];
        rules.slice(0, 40).forEach((r, i) => { const x = obj(r); out.push(...where(n, i, x.conditions ? condition(n, obj(x.conditions)) : `${value(n.p.value1, clean)} ${COMPARE[String(x.operation ?? "equal")] ?? "is"} ${value(x.value2 ?? x.value, clean)}`)); });
        if ((main.get(n.name)?.length ?? 0) > rules.length) out.push(...where(n, rules.length, "otherwise"));
        return { ...base, says: n.p.mode === "expression" ? "Choose the way by a formula" : "Choose the way", then: out.length ? out : [{ to: "end" }] };
      }
      const says = condition(n, obj(n.p.conditions)) || "what it checks holds";
      return { ...base, says: `See whether ${says}`, then: [...where(n, 0, "yes"), ...(n.kind === "if" ? where(n, 1, "no") : [{ when: "no", to: "end" as const }])] };
    }
    if (n.kind === "splitInBatches") { const [each, done] = n.version >= 3 ? [1, 0] : [0, 1]; return { ...base, says: "Take them one after the other", then: [...where(n, each, "for each one"), ...where(n, done, "when all are done")] }; }
    const to = [...new Set(go(n, 0))], fault = go(n, 1), then: Step["then"] = [...(to.length ? to.map((x) => ({ to: x })) : [{ to: "end" as const }]), ...(fault.length ? fault.map((x) => ({ when: "it fails", to: x })) : [])];
    if (n.kind === "wait") {
      if (n.p.resume === "webhook" || n.p.resume === "form") { left.push(`“${name}” waits for ${n.p.resume === "form" ? "a form" : "another system to call"}. Here work can wait for an event or a person: choose which on the Flow page.`); return { ...base, says: `Wait until ${n.p.resume === "form" ? "the form is filled in" : "the other system answers"}`, then }; }
      if (n.p.resume === "specificTime") return { ...base, says: `Wait until ${value(n.p.dateTime, clean)}`, then };
      const w = long(Math.max(1, Math.round(Number(n.p.amount ?? 1)) || 1), String(n.p.unit ?? "hours").replace(/[^a-z]/g, "") || "hours"); return { ...base, says: `Wait ${w}`, wait: w, then };
    }
    if (n.p.operation === "sendAndWait") { const what = deed(n); return { ...base, ...what, says: `Ask for a yes in ${nodeOf(n.kind)?.name ?? spaced(n.kind)}${details(n)}`, asks: text(n.p.message ?? n.p.subject ?? name, n, 300) || name, then }; }
    if (CODE.has(n.kind)) { left.push(`“${name}” is code. It was not run or carried over: write in the instructions what it works out.`); return { ...base, says: "What this step worked out in code", then }; }
    if (n.kind === "httpRequest" || n.kind === "toolHttpRequest" || n.kind === "httpRequestTool") return { ...base, ...http(n), then };
    if (n.kind === "graphql") return { ...base, says: `Ask ${clean.text(shown(address(n.p.endpoint)), 160)}`, deed: { app: "http", called: "", record: "", verb: "POST", http: { method: "POST", url: address(n.p.endpoint) } }, then };
    if (n.kind === "executeWorkflow" || n.kind === "toolWorkflow") { const of = obj(n.p.workflowId).cachedResultName; left.push(`“${name}” runs another workflow${of ? `, “${clean.name(of)}”` : ""}, which is a file of its own. Bring that one too.`); return { ...base, says: `Have the workflow ${of ? `“${clean.name(of)}”` : "it names"} done`, then }; }
    if (n.kind === "respondToWebhook") return { ...base, says: "Answer the system that called", then };
    if (n.kind === "stopAndError") return { ...base, says: `Stop, and say: ${text(n.p.errorMessage, n, 200) || "it went wrong"}`, then: [{ to: "end" }] };
    if (n.kind === "form") { left.push(`“${name}” is a page of a form. People tell it here in a conversation, or a system calls it.`); return { ...base, says: "Show the next page of the form", then }; }
    if (n.kind === "dataTable") { left.push(`“${name}” uses a table kept in n8n. What is in it stays there.`); return { ...base, says: `${cap(spaced(String(n.p.operation ?? "read")))} in the table n8n keeps`, then }; }
    if (/^vectorStore|^toolVectorStore|^retriever/.test(n.kind)) { left.push(`“${name}” uses documents kept in ${(nodeOf(n.kind)?.name ?? "a store").replace(/ (Vector Store|Question Answer Tool)$/, "")}. Give the documents on the Knowledge page.`); return { ...base, says: n.p.mode === "insert" ? "Keep the documents" : "Look in the documents", then }; }
    if (AGENT.has(n.kind) && !(["openAi", "googleGemini", "anthropic"].includes(n.kind) && ["image", "audio", "video", "file"].includes(String(n.p.resource)))) { const t = told(n); return { ...base, says: t ? "Think it through as told under this name" : "Think it through", ...(t ? { told: t } : {}), then }; }
    if (n.kind in SHAPING) {
      if (n.kind !== "set") return { ...base, says: SHAPING[n.kind]!, then };
      const v3 = [...list(obj(n.p.assignments).assignments), ...list(obj(n.p.fields).values)], v1 = Object.values(obj(n.p.values)).flatMap(list);
      const set = [...v3, ...v1].slice(0, 40).flatMap((x) => { const o = obj(x), key = clean.name(o.name); if (!key) return []; const v = o.value ?? o.stringValue ?? o.numberValue ?? o.booleanValue; return [secretName(key) || typeof v === "object" ? key : `${key}: ${text(v, n, 160).replace(/\n+/g, " / ")}`]; });
      return { ...base, says: set.length ? `Put together ${set.join("; ")}` : "Put together what is needed", then };
    }
    // Where it is a deed, the platform it is of is said to be missing further on: once is enough.
    const what = deed(n); if (!n.own && !what.deed) left.push(`“${name}” is a node n8n does not make itself (${clean.name(n.kind)}). It is only named.`); return { ...base, ...what, says: `${what.says}${details(n)}`, then };
  };
  const steps = order.map(step);

  // ---- what an agent in it has: its model, its tools, what it remembers
  const models: string[] = [], tools: Seen["tools"] = [];
  for (const n of real) {
    if (n.off) { left.push(`“${show(n)}” was switched off in n8n, and is left out.`); continue; }
    const of = under.get(n.name); if (AGENT.has(n.kind) || /^lm/.test(n.kind)) { const m = n.p.model ?? n.p.modelId ?? n.p.modelName, id = typeof m === "string" ? m : obj(m).value ?? obj(m).cachedResultName; if (typeof id === "string" && id && !id.startsWith("=")) models.push(clean.name(id)); else if (/^lm/.test(n.kind)) models.push(clean.name(nodeOf(n.kind)?.name ?? n.kind).replace(/ Chat Model$/, "")); }
    if (!of) { if (!place.has(n.name) && !starts.includes(n)) left.push(`“${show(n)}” is joined to nothing that starts, and is left out.`); continue; }
    for (const u of of) {
      if (u.kind === "ai_tool") {
        if (n.kind === "toolThink") continue;
        if (n.kind === "mcpClientTool") { left.push(`“${show(n)}” gives the agent the tools of an MCP server. Its address is not carried over: add the platform behind it.`); continue; }
        if (/^(toolCalculator|toolWikipedia|toolSerpApi|toolWolframAlpha|toolSearXng)$/.test(n.kind)) { left.push(`“${show(n)}” is a tool n8n has built in. ${n.kind === "toolCalculator" ? "Sums need none here." : "Turn on looking things up on the web, if it is still wanted."}`); continue; }
        const s = step(n), why = n.p.toolDescription ?? n.p.description, w = typeof why === "string" ? text(why, n, 300) : ""; tools.push({ ...s, ...(w && w !== s.says ? { says: `${s.says}. ${w}` } : {}), by: show(u.of) });
      } else if (u.kind === "ai_memory" && n.kind !== "memoryBufferWindow" && !/^memoryManager/.test(n.kind)) left.push(`“${show(n)}” keeps conversations in ${(nodeOf(n.kind)?.name ?? "a store of its own").replace(/ (Chat )?Memory$/, "")}. A conversation is kept here by itself; what was said before is not brought.`);
      else if (/^ai_(vectorStore|retriever)$/.test(u.kind)) left.push(`“${show(n)}” holds documents to look in. Give the documents on the Knowledge page.`);
    }
  }

  // ---- what sets it going
  const zone = typeof obj(d.settings).timezone === "string" && /^[A-Za-z]+(\/[\w+-]+){0,2}$/.test(d.settings.timezone) && d.settings.timezone !== "DEFAULT" ? (d.settings.timezone as string) : undefined;
  const begun: Seen["starts"] = []; let clock = false;
  for (const s of starts) {
    if (s.off) continue;
    const name = show(s), first = go(s, 0)[0], more = first === undefined ? {} : { first }, todo = "Do the work from its first step", front = TALKS[s.kind], add = (start: Start, x: Partial<Seen["starts"][number]> = {}) => begun.push({ start, ...more, ...x });
    if (front) { add({ on: "message" }, { front: s.kind === "chatTrigger" && s.p.public !== true ? "web" : front }); continue; }
    if (s.kind === "scheduleTrigger" || s.kind === "cron" || s.kind === "interval") { const crons = timesOf(s); if (!crons.length) left.push(`When “${name}” starts could not be read. Set the time on the Job page.`); for (const cron of crons) { clock = true; add({ on: "schedule", cron, zone: zone ?? "UTC", do: todo }); } continue; }
    if (s.kind === "manualTrigger" || s.kind === "start") { add({ on: "message" }, { front: "web" }); continue; }
    if (s.kind === "webhook") { add({ on: "webhook", path: way(name === "Webhook" ? file : name), do: todo }); left.push(`“${name}” gets an address of its own here. The systems that call the old one have to be told the new one.`); continue; }
    if (s.kind === "formTrigger" || s.kind === "form") { add({ on: "webhook", path: way(name), do: `${todo}, with what was filled in` }); left.push(`“${name}” was a form. A system can send in what is filled in; the form itself is not made here.`); continue; }
    if (s.kind === "emailReadImap") { add({ on: "email", address: "", do: todo }); left.push(`Which mailbox “${name}” read is kept in its login. Give the address on the Job page.`); continue; }
    if (s.kind === "executeWorkflowTrigger" || s.kind === "workflowTrigger") { add({ on: "agent" }); continue; }
    if (s.kind === "mcpTrigger" || s.kind === "evaluationTrigger" || s.kind === "simulateTrigger" || s.kind === "n8nTrigger") { left.push(`“${name}” starts it in a way that is n8n's own.`); continue; }
    if (s.kind === "errorTrigger") { left.push(`“${name}” starts it when another workflow in n8n fails. Agents here say so themselves when something goes wrong.`); continue; }
    const app = s.kind.replace(/Trigger$/, ""), ev = s.p.event ?? s.p.events ?? s.p.triggerOn ?? s.p.topic ?? s.p.updates ?? nodeOf(s.kind)?.usual?.["*"], first_ = Array.isArray(ev) ? ev.find((x) => typeof x === "string") : ev;
    if (Array.isArray(ev) && ev.length > 1) left.push(`“${name}” starts on ${ev.length} kinds of event. The first is here: add the others on the Job page.`);
    add({ on: "event", platform: "", event: typeof first_ === "string" && plainWords(first_) ? first_ : "", do: todo }, { app });
  }
  if (clock && !zone) left.push("The file does not say in which time zone it runs. It is set to UTC: change it on the Job page.");
  for (const [name, n] of odd) left.push(`“${clean.name(name)}” has ${n === 1 ? "a formula" : `${n} formulas`} that could not be put in words. ${n === 1 ? "It stands" : "They stand"} in the instructions as [worked out: …].`);
  if (filled.size) left.push(`What was filled in on ${[...filled].slice(0, 4).map((x) => `“${clean.name(x)}”`).join(", ")}${filled.size > 4 ? ` and ${filled.size - 4} more` : ""} was not brought, except names and messages. It may hold what only you know, such as an id or a filter.`);
  if (notes) left.push(`${notes === 1 ? "A note" : `${notes} notes`} on the canvas ${notes === 1 ? "was" : "were"} not brought.`);
  return { seen: { from: "n8n", name: clean.name(d.name) || file, count: real.length, starts: begun, steps, tools, models: [...new Set(models)], left: [...keysIn(clean, (s) => clean.name(s)), ...left] }, clean };
}

/** Every time a schedule node starts, as cron. */
function timesOf(s: Node): string[] {
  const n = (v: unknown, or: number, most: number) => { const x = Math.round(Number(v ?? or)); return Number.isFinite(x) ? Math.min(Math.max(0, x), most) : or; }, cron = (v: unknown) => { const p = typeof v === "string" ? v.replace(/^=/, "").trim().split(/\s+/) : []; const five = p.length === 6 ? p.slice(1) : p; return five.length === 5 && five.every((x) => /^[\d*,/A-Za-z-]{1,40}$/.test(x)) ? [five.join(" ")] : []; };
  if (s.kind === "interval") { const unit = String(s.p.unit ?? "seconds"), k = n(s.p.interval, 1, 59); return unit === "hours" ? [`0 */${Math.max(1, Math.min(k, 23))} * * *`] : unit === "minutes" ? [`*/${Math.max(1, k)} * * * *`] : ["* * * * *"]; }
  if (s.kind === "cron") return list(obj(s.p.triggerTimes).item).flatMap((x) => { const o = obj(x), h = n(o.hour, 14, 23), m = n(o.minute, 0, 59); switch (o.mode ?? "everyDay") { case "everyMinute": return ["* * * * *"]; case "everyHour": return [`${m} * * * *`]; case "everyWeek": return [`${m} ${h} * * ${n(o.weekday, 1, 7)}`]; case "everyMonth": return [`${m} ${h} ${Math.max(1, n(o.dayOfMonth, 1, 31))} * *`]; case "everyX": return [o.unit === "minutes" ? `*/${Math.max(1, n(o.value, 2, 59))} * * * *` : `0 */${Math.max(1, n(o.value, 2, 23))} * * *`]; case "custom": return cron(o.cronExpression); default: return [`${m} ${h} * * *`]; } });
  const rules = list(obj(s.p.rule).interval);
  return (rules.length ? rules : [{}]).flatMap((x) => {
    const o = obj(x), h = n(o.triggerAtHour, 0, 23), m = n(o.triggerAtMinute, 0, 59);
    switch (o.field ?? "days") {
      case "cronExpression": return cron(o.expression);
      case "seconds": return ["* * * * *"];
      case "minutes": return [`*/${Math.max(1, n(o.minutesInterval, 5, 59))} * * * *`];
      case "hours": { const e = Math.max(1, n(o.hoursInterval, 1, 23)); return [`${m} ${e === 1 ? "*" : `*/${e}`} * * *`]; }
      case "weeks": { const days = list(o.triggerAtDay).map((v) => n(v, 0, 6)); return [`${m} ${h} * * ${days.length ? days.join(",") : 0}`]; }
      case "months": return [`${m} ${h} ${Math.max(1, n(o.triggerAtDayOfMonth, 1, 31))} * *`];
      default: { const e = Math.max(1, n(o.daysInterval, 1, 31)); return [`${m} ${h} ${e === 1 ? "*" : `*/${e}`} * *`]; }
    }
  });
}
