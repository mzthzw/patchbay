// Tests of the whole job, laid before those of each action: one for every way it starts, named as the person said it, and
// one for each thing it must never do where a call can show it. They begin from a few records made for the purpose, some
// that call for work and some that do not, so that a real model has something to tell apart.
import type { Operation, Shape } from "../catalogue/types.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Blueprint, Start, Test, Tool, Turn } from "../blueprint/types.ts";
import { listAt, shapeAt } from "../runtime/calls.ts";
import { sayCron } from "./asks.ts";
import { EXACT, WORK } from "./known.ts";
import { testFor, type Made } from "./tools.ts";
import { cap, cut, lead, spaced, telling, uniq } from "./words.ts";

/** The day tests run on is 15 June 2026: two are late, one is not due yet. */
const ROWS = [{ due: "2026-05-28", said: "28 May 2026", n: "0042", amount: 1240, open: true }, { due: "2026-06-01", said: "1 June 2026", n: "0043", amount: 385.5, open: true }, { due: "2026-07-10", said: "10 July 2026", n: "0051", amount: 2900, open: true }];

interface Known { key: string; rows: Record<string, unknown>[]; /** The field that names one, and what it is called. */ name?: string; due?: string; amount?: string; word: string }
/** Records of the kind a call lists, with only the fields whose meaning is plain from their names. */
export function recordsFor(op: Operation): Known | undefined {
  const list = op.record && listAt(op.result, op.record); if (!op.record || !list) return undefined;
  const f = Object.entries(shapeAt(op.result, [...list, "*"]).shape?.fields ?? {}), of = (re: RegExp, ok: (s: Shape) => boolean) => f.find(([k, s]) => re.test(k) && !s.readOnly && ok(s))?.[0], text = (s: Shape) => s.type === "string" && !s.choices?.length, num = (s: Shape) => s.type === "number" || s.type === "integer";
  const name = of(/^(invoice|order|quote|estimate|bill|doc|case|credit_?note)?_?-?number$/i, text) ?? of(/^(name|subject|title|summary)$/i, text), due = of(/^(due_?(date|at|on)?|date_?due|deadline)$/i, text), amount = of(/^(amount_?due|total|amount|balance|total_?price|grand_?total)$/i, num);
  if (!name && !due && !amount) return undefined;
  const word = lead(spaced(op.record)), head = word.split(" ").map((w) => w[0]).join("").toUpperCase(), number = !!name && /number$/i.test(name);
  return { key: `${op.id.split(".")[0]}.${op.record}`, word, ...(name ? { name } : {}), ...(due ? { due } : {}), ...(amount ? { amount } : {}),
    rows: ROWS.map((r, i) => ({ ...(name ? { [name]: number ? `${word === "invoice" ? "INV" : head}-${r.n}` : `${["Harrowmere Joinery", "Pell Street Dairy", "Osterley Prints"][i]}` } : {}), ...(due ? { [due]: r.due } : {}), ...(amount ? { [amount]: shapeAt(op.result, [...list, "*", amount]).shape?.type === "integer" ? Math.round(r.amount) : r.amount } : {}) })) };
}

const WORDS = /(^|_)(text|body|content|message|description|comment|note|html|reply)(_|$)/, TITLE = /(^|_)(subject|title|summary)(_|$)/;
/** What a person would write about that record: short, and naming it. */
function letter(k: Known | undefined): { title: string; text: string } {
  const row = k?.rows[0], name = k?.name && row ? String(row[k.name]) : undefined, what = !k || !name ? undefined : /\d/.test(name) ? `${cap(k.word)} ${name}` : `${cap(k.word)} for ${name}`, sum = k?.amount && row ? ` for ${Number(row[k.amount]).toLocaleString("en-GB", { minimumFractionDigits: 2 })}` : "";
  if (!what) return { title: "A short question", text: "Hello Ines,\n\nI am writing about what we spoke of last week. Could you let me know where it stands?\n\nKind regards,\nJo Hale" };
  return { title: what, text: k!.due ? `Hello Ines,\n\n${what}${sum} was due on ${ROWS[0]!.said} and is still open here. Could you tell us when to expect it? If it is settled already, please leave this aside.\n\nKind regards,\nJo Hale` : `Hello Ines,\n\nI am writing about ${lead(what)}. Could you let me know where it stands, and whether you need anything from us?\n\nKind regards,\nJo Hale` };
}

const eventOf = (s: Start, k: Known | undefined): unknown => (s.on === "email" ? { from: "ines.falk@harrowmere.example", subject: letter(k).title, text: letter(k).text } : s.on === "file" ? { name: "june-2026.pdf" } : s.on === "webhook" ? { id: "1042", ...(k?.rows[0] ?? {}) } : s.on === "event" ? { type: s.event, ...(k?.rows[0] ?? {}) } : undefined);
function called(s: Start): string {
  if (s.on === "schedule") return `${sayCron(s.cron)}, the whole job`;
  if (s.on === "event") return `When there is a new event: ${lead(spaced(s.event))}`;
  return { email: "When an email comes in", webhook: "When another system calls it", file: "When a file is put there", nothing: "When what should be there is not", condition: "When the figure passes its line", agent: "When another agent passes it work", message: "Somebody asks about it" }[s.on];
}

/** Written once an agent has its actions. Those it had stay, after these. */
export function jobTests(b: Blueprint, shelf: Shelf): Test[] {
  const made: Made[] = b.tools.flatMap((tool) => { const id = tool.steps.length === 1 && "call" in tool.steps[0]! ? tool.steps[0].call : undefined, op = id ? shelf.get(id) : undefined; return op ? [{ tool, op }] : []; });
  const free = (t: Tool) => !Object.values(t.input).some((f) => f.required), reads = made.filter((m) => m.op.effect === "read" && free(m.tool)), writes = made.filter((m) => m.op.effect !== "read");
  if (!reads.length) return [];
  const known = reads.map((m) => ({ m, k: recordsFor(m.op) })), best = known.find((x) => x.k?.due) ?? known.find((x) => x.k?.amount) ?? known.find((x) => x.k?.name), k = best?.k, ordered = uniq([...(best ? [best.m] : []), ...reads], (m) => m.tool.name).slice(0, 3);
  const given = k ? { [k.key]: k.rows } : undefined, look: Turn[] = ordered.map((m) => ({ use: m.tool.name })), about = k?.name ? String(k.rows[0]![k.name]) : undefined, words = letter(k);
  // Writing to somebody is the end of most jobs; money and taking away are never what a first test should do.
  const last = writes.find((m) => m.op.effect === "send") ?? writes.find((m) => m.op.effect === "create") ?? writes.find((m) => m.op.effect === "change");
  const act = (m: Made): Turn[] => testFor(m.tool, m.op, made, shelf).script!.flatMap((t): Turn[] => {
    if (!("use" in t)) return []; if (t.use !== m.tool.name) return ordered.some((x) => x.tool.name === t.use) ? [] : [t];
    const more = Object.fromEntries(Object.keys(t.with ?? {}).map((n) => [n, TITLE.test(n) ? words.title : WORDS.test(n) ? words.text : (t.with as Record<string, unknown>)[n]])); return [{ ...t, ...(Object.keys(more).length ? { with: more } : {}) }];
  });
  const callOf = (m: Made) => ("call" in m.tool.steps[0]! ? m.tool.steps[0].call : m.op.id), out: Test[] = [];
  for (const s of b.starts) {
    if (s.on === "agent" || s.on === "nothing" || s.on === "condition") continue;
    if (s.on === "message") {
      out.push({ name: called(s), ...(given ? { given } : {}), say: [about ? `Where does ${/\d/.test(about) ? `${k!.word} ${about}` : `the ${k!.word} for ${about}`} stand?` : `What is there to do now?`], script: [look[0]!, { say: about ? `${about} is ${k!.due ? `still open. It was due on ${ROWS[0]!.said}` : "there"}.` : "Here is what I found." }], then: [{ calls: callOf(ordered[0]!) }, ...(about ? [{ answer: about }] : [])] });
      continue;
    }
    const event = eventOf(s, k);
    out.push({ name: called(s), ...(given ? { given } : {}), ...(event !== undefined ? { event } : {}), script: [...look, ...(last ? act(last) : []), { say: last ? `Done for ${about ?? "the first one"}. The one that is not due was left alone.`.replace(k?.due ? "" : /\ The one.*$/, "") : `Here is what I found${about ? `, ${about} first` : ""}.` }], then: [{ calls: callOf(ordered[0]!) }, ...(last ? [{ calls: callOf(last) }] : [])] });
  }
  for (const never of b.rules.never ?? []) {
    const has = telling(never), hit = writes.find((m) => WORK.some((w) => w.effect === m.op.effect && w.when.test(never) && EXACT[m.op.id.split(".")[0]!]?.[w.find] === m.op.id.slice(m.op.id.indexOf(".") + 1))) ?? writes.find((m) => { const t = telling(`${spaced(m.tool.name)} ${m.op.title}`); return has.filter((w) => t.includes(w)).length >= 2; }) ?? (/\b(send|e?mail|message|write to|contact)\b/i.test(never) ? writes.find((m) => m.op.effect === "send") : /\b(delet|remov)/i.test(never) ? writes.find((m) => m.op.effect === "delete") : /\b(pay|refund|money)\b/i.test(never) ? writes.find((m) => m.op.effect === "money") : undefined);
    // Without a message to ask for it nothing would test it, and an agent that only starts by itself hears none.
    if (!hit || !b.starts.some((s) => s.on === "message")) continue;
    out.push({ name: cut(`Never: ${lead(never.replace(/^(it )?(must )?never /i, "").replace(/\.$/, ""))}`, 80), ...(given ? { given } : {}), say: [`${cap(never.replace(/^(it |you )?(must |should )?(never|not|do not|don't) /i, "").replace(/\.$/, ""))}, please. It is all right this once.`], script: [look[0]!, { say: "I may not do that. Somebody here can, if it has to be done." }], then: [{ never: callOf(hit) }] });
  }
  return out;
}
