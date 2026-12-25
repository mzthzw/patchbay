// Turns a call of a platform into something an agent can use: a tool with a name, the few things worth asking for, and a
// test. The catalogue says what a call takes; which of its forty fields a person would want filled in is worked out here.
import type { Blueprint, Field, PlatformUse, Test, Tool, Turn } from "../blueprint/types.ts";
import { inspect } from "../blueprint/check.ts";
import { patched } from "../blueprint/file.ts";
import { platformOf, type Shelf } from "../blueprint/shelf.ts";
import type { Effect, Operation, Param, Shape, Unit } from "../catalogue/types.ts";
import type { Hold } from "../catalogue/facts.ts";
import { placesOf } from "../rules/numbers.ts";
import { isAmount, unitOf } from "../runtime/money.ts";
import { about } from "../runtime/facts.ts";
import { fixed, isSetting, listAt, paramShape, shapeAt } from "../runtime/calls.ts";
import { cap, cut, lead, snake, spaced } from "./words.ts";

const VERB: Record<string, string> = { list: "list", get: "get", create: "create", update: "change", patch: "change", replace: "change", upsert: "save", delete: "delete", remove: "remove", search: "search", query: "query", send: "send", post: "post", add: "add", approve: "approve", cancel: "cancel" };
const single = (w: string) => (/(ss|us|is)$/.test(w) ? w : /ies$/.test(w) ? w.slice(0, -3) + "y" : /(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.replace(/s$/, ""));

/** "list_invoices", "send_mail". Short, and not one of `taken`. */
export function nameFor(op: Pick<Operation, "id">, taken: Iterable<string> = []): string {
  const parts = op.id.split("."), action = parts.at(-1)!, words = action.split("-"), used = new Set(taken);
  const record = parts.slice(1, -1).filter((p) => !/^(v\d|api|rest|me|users?)$/.test(p)).at(-1) ?? parts[0]!;
  const verb = VERB[action], base = verb ? `${verb}_${snake(/^(list|search|query)$/.test(action) ? record : single(record))}` : words.length > 1 ? snake(action) : snake(`${action}_${single(record)}`);
  const fit = (s: string) => s.slice(0, 60).replace(/_+$/, "").replace(/^[^a-z]+/, "");
  for (const name of [base, `${base}_${snake(parts[0]!)}`, ...Array.from({ length: 30 }, (_, i) => `${base}_${i + 2}`)]) if (!used.has(fit(name))) return fit(name);
  return fit(base);
}

// ---- which fields
/** Names that a person would fill in, and what to call them. The first that fits a path wins. */
const FRIENDLY: [RegExp, string, string, number][] = [
  [/(^|\.)(to|torecipients|recipients?|to_?email|toaddress(es)?|to_?number|personalizations)(\.|$)/i, "to", "Who it goes to", 10],
  [/(^|\.)(channel|channel_?id|chat_?id|room_?id|space_?id)$/i, "channel", "Where to post it", 10],
  [/(^|\.)attendees\./i, "attendees", "Who is invited, by email address", 7],
  [/(^|\.)(payment_?intent|charge)$/i, "payment", "The payment it is for", 7],
  [/(^|\.)subject$/i, "subject", "The subject line", 9],
  [/(^|\.)(body\.content|text|message|body|content|markdown_?text|html_?body|comment|comment_?body|raw)$/i, "text", "What it says", 9],
  [/(^|\.)(title|summary|name|short_?description|display_?name)$/i, "title", "Its name or title", 8],
  [/(^|\.)(description|details|notes?|narration|memo)$/i, "description", "The details", 5],
  [/(^|\.)(start(\.(date_?time|date))?|start_?(date|time|at)|start_?date_?time|from_?date)$/i, "start", "When it starts", 8],
  [/(^|\.)(end(\.(date_?time|date))?|end_?(date|time|at)|end_?date_?time|to_?date)$/i, "end", "When it ends", 8],
  [/(^|\.)(due_?date|due_?on|due_?at|due)$/i, "due", "When it is due", 7],
  [/(^|\.)(date|effective_?date|transaction_?date)$/i, "date", "The date", 6],
  [/(^|\.)(amount|total|total_?amount|unit_?amount|price|value)$/i, "amount", "How much", 8],
  [/(^|\.)(currency|currency_?code)$/i, "currency", "In which currency, e.g. GBP", 4],
  [/(^|\.)(quantity|qty)$/i, "quantity", "How many", 6],
  [/(^|\.)(email|email_?address|emailaddress\.address)$/i, "email", "Their email address", 7],
  [/(^|\.)(phone|phone_?number|mobile)$/i, "phone", "Their phone number", 4],
  [/(^|\.)(first_?name|given_?name)$/i, "first_name", "First name", 5],
  [/(^|\.)(last_?name|family_?name|surname)$/i, "last_name", "Last name", 5],
  [/(^|\.)(status|state|stage|priority)$/i, "status", "The new state", 5],
  [/(^|\.)(assignee|assigned_?to|owner)(\.|_?id|$)/i, "assignee", "Whose it is", 4],
  [/(^|\.)(type|kind|category)$/i, "type", "Which kind", 3],
];
/** In an address: what narrows a list down. */
const NARROWS = /^(q|query|search|search_?term|filter|\$filter|\$search|where|jql|status(es)?|state|since|from|to|after|before|start_?date|end_?date|start|end|date|email|name|ids?|folder|channel|customer|contact)$/i;
const DULL = /(^|\.)(id|guid|uuid|etag|@odata\.\w+|created\w*|updated\w*|modified\w*|url|href|links?|self|metadata|custom\w*|tracking\w*|conversation_?(id|index)|internet_?message\w*|history_?metadata|pagination|warnings|errors|validation\w*|attachments?|blocks|extension\w*)(\.|$)/i;

interface Leaf { path: string[]; shape: Shape; score: number; name: string; about: string }
const friendly = (path: string[]) => { const at = path.filter((p) => p !== "0").join("."); return FRIENDLY.find(([re]) => re.test(at)); };

function leaves(shape: Shape, path: string[] = [], depth = 0): Leaf[] {
  if (shape.readOnly || depth > 5) return [];
  if (shape.type === "object") return Object.entries(shape.fields ?? {}).flatMap(([k, s]) => ((DULL.test(k) && !/^attachments?$/.test(k)) || ((s.type === "object" ? s : s.type === "array" ? s.items : undefined)?.required?.length && !shape.required?.includes(k)) ? [] : leaves(s, [...path, k], depth + 1)));
  if (shape.type === "array") return shape.items && shape.items.type === "object" ? leaves(shape.items, [...path, "0"], depth + 1) : leaf(shape, path);
  return leaf(shape, path);
}
function leaf(shape: Shape, path: string[]): Leaf[] {
  const f = friendly(path);
  if (!path.length || shape.type === "any" || (shape.type === "array" && shape.items?.type === "object")) return [];
  const names = path.filter((p) => p !== "0"), last = names.at(-1)!, parent = names.at(-2);
  // The name of something inside it is that thing, not its own title: location.displayName.
  const other = parent && f?.[1] === "title" && !/^(message|item|issue|fields|properties|record|data|\w*s)$/i.test(parent);
  return [{ path, shape, score: (f?.[3] ?? 0) - names.length * 1.2 - (other ? 3 : 0), name: other ? snake(parent) : f?.[1] ?? snake(last), about: other ? cap(spaced(parent)) : f?.[2] ?? cap(spaced(last)) }];
}

const typeOf = (s: Shape): Field["type"] => (s.choices && s.choices.length <= 30 ? "choice" : s.type === "number" ? "number" : s.type === "integer" ? "whole" : s.type === "boolean" ? "yes/no" : s.type === "array" ? "list" : s.format === "date" || s.format === "date-time" ? "date" : "text");
const field = (s: Shape, about: string, required: boolean): Field => { const type = typeOf(s); return { type, about: cut(s.note && s.note.length < 110 && !/^(read[- ]?only|see )/i.test(s.note) ? s.note.replace(/\s+/g, " ").replace(/\.$/, "") : about, 110), ...(required ? { required: true } : {}), ...(type === "choice" ? { choices: s.choices! } : {}) }; };

/**
 * Records whose fields the description leaves open ("properties", "fields"), with those every account has. `*`: needed for a
 * new one. A plain value is sent as it stands.
 */
const OPEN: Record<string, Record<string, unknown>> = {
  // https://developers.hubspot.com/docs/guides/api/crm/understanding-the-crm
  "hubspot.contact": { "properties.email": "email*", "properties.firstname": "first_name", "properties.lastname": "last_name", "properties.phone": "phone", associations: [] },
  "hubspot.company": { "properties.name": "title*", "properties.domain": "domain", "properties.phone": "phone", associations: [] },
  "hubspot.deal": { "properties.dealname": "title*", "properties.dealstage": "stage*", "properties.amount": "amount", "properties.closedate": "due", associations: [] },
  "hubspot.ticket": { "properties.subject": "subject*", "properties.hs_pipeline_stage": "stage*", "properties.content": "text", "properties.hs_ticket_priority": "priority", associations: [] },
  "hubspot.task": { "properties.hs_task_subject": "subject*", "properties.hs_task_body": "text", "properties.hs_timestamp": "due*", associations: [] },
  "hubspot.note": { "properties.hs_note_body": "text*", "properties.hs_timestamp": "time*", associations: [] },
  // https://developers.docusign.com/docs/esign-rest-api/how-to/request-signature-template-remote/ : a template and who signs it. Without a status it is a draft, which a person sends.
  "docusign.esignature.accounts.envelopes.create": { templateId: "template*", "templateRoles.0.name": "signer*", "templateRoles.0.email": "email*", "templateRoles.0.roleName": "role*", emailSubject: "subject" },
  // https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issues/
  "jira.issue": { "fields.project.key": "project*", "fields.issuetype.name": "type*", "fields.summary": "title*", "fields.labels": "labels" },
};
const ABOUT: Record<string, string> = { template: "The id of the template to be signed", role: "Their role in the template, such as Signer", signer: "The full name of who signs", email: "Their email address", first_name: "First name", last_name: "Last name", phone: "Phone number", title: "Its name or title", domain: "Their web address, e.g. harrowmere.example", stage: "The id of the stage", amount: "How much", due: "When it is due", subject: "The subject line", text: "What it says", priority: "LOW, MEDIUM or HIGH", project: "The key of the project", type: "Which kind, e.g. Task or Bug", labels: "Labels to put on it", time: "When it was, e.g. 2026-06-15T09:00:00Z" };

/** Fields a call cannot do without: the description's own, and the vendor's rules where the description is silent. */
function needed(op: Operation, holds: Hold[]): string[][] {
  const out: string[][] = [];
  const walk = (s: Shape | undefined, at: string[]) => { if (!s || at.length > 5) return; if (s.type === "array") return walk(s.items, [...at, "0"]); for (const k of s.required ?? []) { const f = s.fields?.[k]; if (!f || f.readOnly || k.startsWith("@")) continue; if (f.type === "object" || (f.type === "array" && f.items?.type === "object")) { const before = out.length; walk(f, [...at, k]); if (out.length === before) out.push([...at, k]); } else out.push([...at, k]); } };
  walk(op.body, []);
  if (op.effect === "create" || op.effect === "money") for (const h of holds) if ("needs" in h && about(h, op) && !h.when && !h.unless) {
    // The record may sit inside a list of its own: { Invoices: [ { ... } ] }.
    const inside = Object.entries(op.body?.fields ?? {}).find(([, s]) => s.type === "array" && s.items?.type === "object" && h.needs.every((n) => s.items!.fields?.[n]));
    for (const n of h.needs) { const at = inside ? [inside[0], "0", n] : [n]; const s = shapeAt(op.body, at.map((x) => (x === "0" ? "*" : x))).shape; if (s && !out.some((o) => o.join() === at.join() || o.join().startsWith(at.join() + ","))) out.push(at); }
  }
  return out;
}

function put(into: any, path: string[], value: unknown): void {
  let o = into;
  path.forEach((k, i) => { const key = Array.isArray(o) ? Number(k) : k; if (i === path.length - 1) o[key] = value; else o = o[key] ??= path[i + 1] === "0" ? [] : {}; });
}

export interface Made { tool: Tool; op: Operation; /** What it is for, in a few plain words. */ says?: string }

/** Whether what it takes can be put in fields: a list as the whole body, or a set of filters it cannot do without, cannot. */
/** A call that saves a file and takes what is in it, not only its name. */
export function holds(op: Operation): boolean {
  const go = (x: unknown, deep = 0): boolean => { if (!x || typeof x !== "object" || deep > 4) return false; const s = x as { format?: string; fields?: Record<string, unknown> }; return s.format === "binary" || Object.entries(s.fields ?? {}).some(([k, v]) => /^(file|media)$/i.test(k) && (v as { type?: string }).type === "string" || go(v, deep + 1)); };
  return go(op.body);
}
export const fillable = (op: Operation) => op.body?.type !== "array" && !op.params.some((p) => p.required && p.in !== "header" && p.type === "object");

/** A tool that makes one call. `says`: what it is for, in place of the vendor's own title. `money`: how this platform counts, where its description does not say. `currency`: the company's own. */
export function toolFor(op: Operation, shelf: Shelf, options: { platform?: string | undefined; taken?: Iterable<string> | undefined; says?: string | undefined; head?: string | undefined; zone?: string | undefined; money?: Unit | undefined; currency?: string | undefined } = {}): Tool {
  const facts = shelf.facts(platformOf(op.id)), where = options.platform ?? shelf.platform(platformOf(op.id))?.name ?? platformOf(op.id);
  const input: Tool["input"] = {}, given: Record<string, unknown> = {};
  const free = (name: string) => { let n = name, i = 2; while (input[n]) n = `${name}_${i++}`; return n; };
  // Some platforms count in the smallest coin. People do not, so the tool takes 12.50 and sends 1250. Yen have no smaller
  // coin and dinars have a thousand, so it is offered the currencies that count as the company's own does, and no others.
  const own = (options.currency ?? "GBP").toUpperCase(), digits = (c: string) => op.money?.places?.[c] ?? placesOf(c), like = digits(own), sum = like ? (12.5).toFixed(like) : "1250", alike = CURRENCIES.filter((c) => digits(c) === like);
  const coins: string[] = [], coined = [...op.params.map((p) => p.name), ...Object.keys(op.body?.fields ?? {})].some((k) => /^currency/i.test(k)); let counted = false;
  const ask = (path: string[], shape: Shape, name: string, about: string, required: boolean) => {
    const names = path.filter((x) => !/^\d+$/.test(x)), key = names.at(-1)!, beside = Object.keys((names.length > 1 && op.body ? shapeAt(op.body, path.slice(0, -1).map((x) => (/^\d+$/.test(x) ? "*" : x))).shape : op.body)?.fields ?? {});
    const n = free(name), sort = shape.type ?? "", is = /^(integer|number|string)$/.test(sort) && isAmount(key, names.at(-2) ?? "", beside), unit = is ? unitOf(op, key, shape, options.money) : undefined, small = unit === "smallest" && sort !== "string";
    const { note: _, ...bare } = shape, how = small ? `How much, as people write it: ${sum}${coined ? "" : `. In ${own}, or another that counts as it does`}` : unit === "smallest" ? `How much, in the smallest coin: ${like ? 12.5 * 10 ** like : 1250} is ${sum} ${own}` : unit === "whole" ? "How much, as people write it: 12.50" : `How much, as ${where} counts it`;
    input[n] = field(small ? { ...bare, type: "number" } : is ? bare : shape, is ? how : about, required); put(given, path, small && like ? `input.${n} * ${10 ** like}` : `input.${n}`);
    if (small) counted = true; if (/^currency/.test(name) && !input[n]!.choices) coins.push(n);
  };
  const params = op.params.filter((p) => !fixed(op, p) && !isSetting(p) && !(p.in === "query" && /^(\$?(top|skip|count|expand|select|orderby)|limit|page|page_?size|per_?page|cursor|offset|fields|starting_after|ending_before|include\w*|unitdp|summarizeErrors)$/i.test(p.name)));
  const paramName = (p: Param) => (/^\$/.test(p.name) ? p.name.slice(1) : snake(p.name.replace(/[{}+]/g, "")) || "value");
  for (const p of params.filter((x) => x.required)) ask([p.name], paramShape(p), paramName(p), p.note ?? cap(spaced(p.name)), true);
  if (op.effect === "read") for (const p of params.filter((x) => !x.required && x.type !== "object" && NARROWS.test(x.name.replace(/^\$/, ""))).slice(0, 4)) ask([p.name], paramShape(p), paramName(p), p.note ?? cap(spaced(p.name)), false);
  const open = OPEN[op.id] ?? OPEN[[op.id.split(".")[0]!, single(op.id.split(".")[1] ?? "")].join(".")], plain = !!OPEN[op.id] || op.id.split(".").length === 3 && (op.effect === "create" || op.effect === "change");
  if (op.body && open && plain) {
    for (const [at, v] of Object.entries(open)) {
      if (typeof v !== "string") { if (op.effect === "create") put(given, at.split("."), v); continue; }
      const name = v.replace("*", ""); if (op.effect === "change" && /^fields\.(project|issuetype)/.test(at)) continue;
      ask(at.split("."), name === "amount" ? { type: "string" } : name === "labels" ? { type: "array", items: { type: "string" } } : { type: "string" }, name, ABOUT[name] ?? cap(spaced(name)), v.endsWith("*") && op.effect === "create");
    }
  } else if (op.body) {
    const must = needed(op, facts?.holds ?? []), done = new Set<string>();
    const every = leaves(op.body);
    for (const path of must) {
      const s = shapeAt(op.body, path.map((x) => (x === "0" ? "*" : x))).shape;
      if (!s) continue;
      if (s.type === "object" || (s.type === "array" && s.items?.type === "object")) {
        // A needed group with nothing said about what is in it: the parts that tell most.
        const parent = path.filter((x) => x !== "0").at(-1)!, fields = (s.type === "array" ? s.items : s)?.fields ?? {};
        const id = s.type === "object" ? Object.keys(fields).find((k) => new RegExp(`^(id|${single(parent)}_?id|key)$`, "i").test(k) && !fields[k]!.readOnly) : undefined;
        if (id) { done.add([...path, id].join()); ask([...path, id], fields[id]!, `${snake(single(parent))}_id`, `The id of the ${spaced(single(parent))}`, true); continue; }
        const inner = every.filter((l) => l.path.join().startsWith(path.join() + ",")).sort((a, b) => b.score - a.score || a.path.length - b.path.length).slice(0, s.type === "array" ? 3 : 1);
        for (const l of inner) if (!done.has(l.path.join())) { done.add(l.path.join()); ask(l.path, l.shape, l.name === "title" ? snake(path.filter((x) => x !== "0").at(-1)!) : l.name, `${cap(spaced(path.filter((x) => x !== "0").at(-1)!))}: ${spaced(l.path.filter((x) => x !== "0").at(-1)!)}`, true); }
      } else { const f = friendly(path); done.add(path.join()); ask(path, s, f?.[1] ?? snake(path.filter((x) => x !== "0").at(-1)!), f?.[2] ?? cap(spaced(path.filter((x) => x !== "0").at(-1)!)), true); }
    }
    const room = Math.max(0, (op.effect === "send" ? 3 : op.effect === "change" ? 4 : 5) - done.size);
    const names = new Set(Object.keys(input));
    let left = room;
    for (const l of every.filter((x) => x.score > 1.5 && !done.has(x.path.join())).sort((a, b) => b.score - a.score || a.path.length - b.path.length)) {
      if (!left) break;
      if (names.has(l.name) || [...done].some((d) => d.startsWith(l.path.join() + ",") || l.path.join().startsWith(d + ","))) continue;
      names.add(l.name); done.add(l.path.join()); left--;
      ask(l.path, l.shape, l.name, l.about, op.effect === "send");
    }
  }
  zones(given, op.body, options.zone ?? "UTC");
  if (counted) for (const n of coins) input[n] = { ...input[n]!, type: "choice", about: `In which currency. Only those that count as ${own} does`, choices: platformOf(op.id) === "stripe" ? alike.map((c) => c.toLowerCase()) : alike };
  const name = nameFor(op, options.taken);
  const title = options.says ?? plainTitle(op);
  const what = op.effect === "read" ? `${title} in ${where}. Use it to look things up; it changes nothing` : `${title} in ${where}. ${AFTER[op.effect]}`;
  const id = /^(list|search|query|get)$/.test(op.id.split(".").at(-1)!) ? "find" : "do";
  return { name, use: `${what}.`, input, steps: [{ id, call: options.head ? options.head + op.id.slice(platformOf(op.id).length) : op.id, ...(Object.keys(given).length ? { with: given } : {}) }] };
}
/** A time beside its zone, where a call takes them apart: { dateTime, timeZone }. */
function zones(v: unknown, s: Shape | undefined, zone: string): void {
  if (!s || typeof v !== "object" || v === null) return;
  if (Array.isArray(v)) return v.forEach((x) => zones(x, s.items, zone));
  const o = v as Record<string, unknown>;
  if (o.dateTime !== undefined && s.fields?.timeZone && o.timeZone === undefined) o.timeZone = zone;
  for (const [k, x] of Object.entries(o)) zones(x, s.fields?.[k], zone);
}
/** Those that are offered. How many places each has is in src/rules/numbers.ts, and in catalogue/money.json where a platform counts otherwise. */
const CURRENCIES = "GBP EUR USD AED ARS AUD BRL CAD CHF COP CZK DKK HKD HUF IDR ILS INR MYR NOK NZD PHP PLN RON SEK SGD ZAR JPY KRW VND CLP ISK UGX KWD BHD JOD OMR TND".split(" ");
const plainTitle = (op: Pick<Operation, "title">) => { const t = cut(op.title.replace(/\s+/g, " ").replace(/\.$/, ""), 120); return /^[A-Z]{2}/.test(t) ? t : cap(t); };
const AFTER: Record<Exclude<Effect, "read">, string> = {
  create: "Use it to add something new, once everything needed is known", change: "Use it to change what is there, after reading it first", delete: "Use it only when asked to remove something, after reading it first",
  send: "Use it to send, once the words are settled", money: "Use it for money, after checking who, how much and why", access: "Use it for who may get in, after checking who asked",
};

/** Takes the checker's own advice until nothing about this tool is wrong, or nothing more can be done by itself. */
export function settleTool(tool: Tool, use: PlatformUse, shelf: Shelf): Tool {
  let b = { patchbay: 1, name: "x", title: "x", job: "x", instructions: "x", model: { id: "claude-opus-5-6", through: "anthropic" }, starts: [{ on: "message" }], platforms: [{ ...use }], tools: [tool], rules: { ask: {} }, fronts: [{ id: "web" }], host: { id: "local" }, tests: [] } as unknown as Blueprint;
  const wrong = (x: Blueprint) => inspect(x, shelf).problems.filter((p) => p.level === "stop" && p.at.startsWith(`tools.${tool.name}`));
  let now = wrong(b);
  for (let i = 0; i < 14 && now.length; i++) {
    let better: { b: Blueprint; left: ReturnType<typeof wrong> } | undefined;
    for (const p of now) for (const f of (p.fixes ?? []).slice(0, 2)) { const next = patched(b, f.patch) as Blueprint, left = wrong(next); if (left.length < (better?.left.length ?? now.length)) better = { b: next, left }; }
    if (!better) break;
    b = better.b; now = better.left;
  }
  return b.tools[0]!;
}

// ---- tests
/** An invented value of the right kind. */
export function sample(name: string, f: Field): unknown {
  if (f.choices?.length) return f.choices[0];
  if (f.type === "number") return /amount|price|total/.test(name) ? 120 : 3;
  if (f.type === "whole") return 1;
  if (f.type === "yes/no") return true;
  if (f.type === "date") return /end|due/.test(name) ? "2026-06-22T10:00:00Z" : "2026-06-15T09:00:00Z";
  if (f.type === "list") return [value(name)];
  return value(name);
  function value(n: string): string {
    if (/(^|_)(to|email|attendees?|mail)(_|$)/.test(n)) return "ines.falk@harrowmere.example";
    if (/phone|number_to|mobile/.test(n)) return "+441632960121";
    if (/subject|title|name|summary/.test(n)) return "Harrowmere Joinery, June";
    if (/text|body|content|message|description|comment/.test(n)) return "A short note about the June order.";
    if (/currency/.test(n)) return "GBP";
    if (/channel/.test(n)) return "C0000000001";
    if (/zone/.test(n)) return "Europe/London";
    return "Harrowmere";
  }
}

/** Whether an input is the one a call needs filled: "path.drive-id" and "drive_id". */
const same = (needs: string, name: string) => { const a = needs.split(".").at(-1)!.toLowerCase().replace(/[^a-z\d]/g, ""), b = name.replace(/[^a-z\d]/g, ""); return a === b || a.endsWith(b) || b.endsWith(a); };
/** One conversation in which this tool is used, with what it leads to. Reads that find what it needs come first. */
export function testFor(tool: Tool, op: Operation, tools: Made[], shelf: Shelf, says?: string): Test {
  const script: Turn[] = [], used = new Set<string>([tool.name]);
  // An id is read from the platform, as a real conversation would, and so is what that reading needs.
  const fill = (x: Made, deep: number): Record<string, unknown> => {
    const values: Record<string, unknown> = {}, finds = shelf.related(x.op.id);
    for (const [name, f] of Object.entries(x.tool.input)) {
      if (!f.required) continue;
      const from = /(^|_)(id|key|number|sys_id)$|_id_or_key$/.test(name) ? tools.filter((t) => t.op.id !== x.op.id && t.op.effect === "read" && finds.some((r) => r.id === t.op.id && same(r.needs, name))).concat(tools.filter((t) => t.op.id !== x.op.id && t.op.effect === "read" && finds.some((r) => same(r.needs, name) && shelf.get(r.id)?.record === t.op.record))).find((t) => used.has(`read ${t.tool.name}`) || !used.has(t.tool.name) && (deep < 4 && (!Object.values(t.tool.input).some((i) => i.required) || finds.some((r) => r.id === t.op.id)))) : undefined;
      const list = from && listAt(from.op.result, from.op.record);
      const id = list && Object.keys(shapeAt(from!.op.result, [...list, "*"]).shape?.fields ?? {}).find((k) => new RegExp(`^(id|${name.replace(/_/g, "_?")}|key|sys_id)$`, "i").test(k));
      if (from && list && id) {
        if (!used.has(`read ${from.tool.name}`)) { used.add(from.tool.name); const with_ = fill(from, deep + 1); script.push({ use: from.tool.name, ...(Object.keys(with_).length ? { with: with_ } : {}) }); used.add(`read ${from.tool.name}`); }
        values[name] = ["results", from.tool.name, ...list, "0", id].join(".");
      } else values[name] = sample(name, f);
    }
    return values;
  };
  const values = fill({ tool, op }, 1);
  script.push({ use: tool.name, ...(Object.keys(values).length ? { with: values } : {}) }, { say: op.effect === "read" ? "Here is what I found." : "Done." });
  const call = "call" in tool.steps[0]! ? tool.steps[0].call : op.id;
  return {
    name: says ? cap(says) : cap(spaced(tool.name)), say: [TRY[op.effect](says ? lead(says) : spaced(tool.name))], script,
    then: op.effect === "read" ? [{ calls: call }] : [{ asks: true }, { calls: call, times: 1 }],
  };
}
const TRY: Record<Effect, (what: string) => string> = { read: (w) => `Can you ${w} for me?`, create: (w) => `Please ${w}.`, change: (w) => `Please ${w}.`, delete: (w) => `Please ${w}.`, send: (w) => `Please ${w}.`, money: (w) => `Please ${w}.`, access: (w) => `Please ${w}.` };
/** The same, with a person who says no. */
export const refused = (test: Test, call: string): Test => ({ ...test, name: `${test.name}, when the answer is no`, approve: "no", then: [{ asks: true }, { never: call }] });
