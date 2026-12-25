// The model as the runtime sees it. `claude.ts` is the real one, `scripted` plays the turns of a test, and the loop in
// agent.ts cannot tell which it has.
import type { Abilities, Field, Model, Turn } from "../blueprint/types.ts";
import { isObject } from "./calls.ts";
import { thoughtOf } from "./run.ts";
import { fill, type Scope } from "./values.ts";

export type Block =
  | { type: "text"; text: string }
  | { type: "tool_use"; id: string; name: string; input: unknown }
  | { type: "tool_result"; tool_use_id: string; content: string | Block[]; is_error?: boolean }
  | { type: string; [more: string]: any };
/** Pages the vendor of the model fetched for it, as far as their words came back with the answer. */
export function pagesIn(content: Block[]): { call: string; value: unknown; unseen?: true }[] {
  return content.flatMap((c: any): { call: string; value: unknown; unseen?: true }[] => {
    if (c.type === "web_search_tool_result" && Array.isArray(c.content)) { const found = c.content.filter((x: any) => x?.url); return found.length ? [{ call: "search", value: found.map((x: any) => ({ url: x.url, title: x.title })), unseen: true }] : []; }
    if (c.type !== "web_fetch_tool_result" || !c.content?.url) return [];
    const doc = c.content.content, words = doc?.source?.type === "text" ? String(doc.source.data ?? "") : undefined;
    return [{ call: String(c.content.url), value: { url: c.content.url, title: doc?.title, text: words?.slice(0, 100_000) }, ...(words === undefined || words.length > 100_000 ? { unseen: true as const } : {}) }];
  });
}
export interface Message { role: "user" | "assistant"; content: Block[] }
/** `later`: only its name can be searched for until it is needed. */
export interface ToolShape { name: string; description: string; input_schema: Record<string, unknown>; later?: boolean }

export interface Ask {
  /** The same from the first turn of a conversation to the last, so that it is read from the cache. */
  system: string;
  tools: ToolShape[];
  messages: Message[];
  model: Pick<Model, "id" | "effort">;
  abilities?: Abilities | undefined;
  /** What the last turn of this conversation asked to be given back. */
  kept?: Record<string, unknown> | undefined;
  /** The answer is to be these fields and nothing else, as JSON. */
  gives?: Record<string, Field>;
  /** The conversation, for what must be kept between its turns. */
  key: string;
  most?: number;
  /** For a script: earlier answers by tool, as `results.<tool>`. */
  results?: Record<string, unknown>;
}
export interface Used { in: number; out: number; cached: number }
export interface Answered {
  content: Block[];
  stop: "tool_use" | "end_turn" | "max_tokens" | "refusal" | "pause_turn" | string;
  used: Used; model: string;
  /** Why it would not. */
  why?: string;
  /** To be given with every later turn of the same conversation. */
  kept?: Record<string, unknown>;
  /** Files it made. */
  files?: { name: string; type: string; data: Uint8Array }[];
}
export interface ModelPort {
  /** For the record: "claude-opus-5-6" or "script". */
  name: string;
  /** `say` is given each piece of text as it comes. */
  turn(ask: Ask, say: (text: string) => void, signal?: AbortSignal): Promise<Answered>;
}
/** The model could not be reached or refused the request itself. `says` is for whoever looks after the agent. */
export class ModelError extends Error { override name = "ModelError"; next: string | undefined; constructor(says: string, next?: string) { super(says); this.next = next; } }

export interface Script extends ModelPort { /** Turns not played yet. */ left(): Turn[]; /** It was asked for more than it holds. */ short: number; /** Where it did not fit what was asked. */ off: string[] }
/** Plays the turns of a test in order, one tool for each turn. `weather` is told when a platform's changes. */
export function scripted(turns: Turn[], weather: (w: Turn & { platform: string }) => void = () => {}): Script {
  const left = [...turns];
  let n = 0;
  const used = { in: 0, out: 0, cached: 0 };
  const script: Script = {
    name: "script", short: 0, off: [], left: () => [...left],
    async turn(ask, say) {
      while (left[0] && "platform" in left[0]) weather(left.shift() as Turn & { platform: string });
      const next = left.shift();
      if (next && "model" in next) throw new ModelError("The model gives no answer");
      if (!next) { script.short++; if (ask.gives) throw new ModelError(`The script ends before the fields it needs here: ${Object.keys(ask.gives).join(", ")}`); return { content: [{ type: "text", text: "" }], stop: "end_turn", used, model: "script" }; }
      const scope: Scope = { results: ask.results ?? {} };
      // What a step gives ends its work with the tools: it need not say a last word first.
      if ("give" in next && !ask.gives && thoughtOf(ask.key) !== undefined) { left.unshift(next); return { content: [{ type: "text", text: "" }], stop: "end_turn", used, model: "script" }; }
      // Fields and turns are not taken for each other, or a script that is one short would fail somewhere else.
      if (!!ask.gives !== "give" in next) { left.unshift(next); const says = ask.gives ? `Fields are wanted here (${Object.keys(ask.gives).join(", ")}), and the script goes on with ${JSON.stringify(next).slice(0, 120)}: put a \`give\` before it` : `The script goes on with a \`give\`, and no fields are wanted here: ${JSON.stringify(next).slice(0, 120)}`; script.off.push(says); throw new ModelError(says); }
      if ("give" in next) return { content: [{ type: "text", text: JSON.stringify(fill(next.give, scope)) }], stop: "end_turn", used, model: "script" };
      if ("say" in next) { const text = String(fill(next.say, scope)); say(text); return { content: [{ type: "text", text }], stop: "end_turn", used, model: "script" }; }
      const { use, with: given } = next as { use: string; with?: Record<string, unknown> };
      return { content: [{ type: "tool_use", id: `use_${++n}`, name: use, input: fill(given ?? {}, scope) }], stop: "tool_use", used, model: "script" };
    },
  };
  return script;
}

// ---- a tool's fields

const TYPE: Record<Field["type"], Record<string, unknown>> = { text: { type: "string" }, number: { type: "number" }, whole: { type: "integer" }, "yes/no": { type: "boolean" }, date: { type: "string", format: "date" }, choice: { type: "string" }, list: { type: "array", items: { type: "string" } }, file: { type: "string" } };
export function schemaOf(fields: Record<string, Field>): Record<string, unknown> {
  const required = Object.entries(fields).filter(([, f]) => f.required).map(([k]) => k);
  return { type: "object", properties: Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, { ...TYPE[f.type], description: f.type === "file" ? `${f.about} (the name of a file from this conversation)` : f.about, ...(f.choices?.length ? (f.type === "list" ? { items: { type: "string", enum: f.choices } } : { enum: f.choices }) : {}) }])), ...(required.length ? { required } : {}), additionalProperties: false };
}

/** What the model gave, as the tool wants it, or what is wrong with it. Text that is plainly a number is one. */
export function fitted(fields: Record<string, Field>, input: unknown): { input: Record<string, unknown>; wrong: string[] } {
  if (!isObject(input)) return { input: {}, wrong: ["the input must be an object"] };
  const out: Record<string, unknown> = {}, wrong: string[] = [];
  for (const k of Object.keys(input)) if (!Object.hasOwn(fields, k)) wrong.push(`there is no "${k}"; it takes ${Object.keys(fields).join(", ") || "nothing"}`);
  for (const [k, f] of Object.entries(fields)) {
    let v = Object.hasOwn(input, k) ? input[k] : undefined;
    if (v === undefined || v === null || v === "") { if (f.required) wrong.push(`"${k}" is needed: ${f.about}`); continue; }
    const no = (what: string) => { wrong.push(`"${k}" must be ${what}, not ${JSON.stringify(v)?.slice(0, 80)}`); };
    if (f.type === "number" || f.type === "whole") {
      if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) v = Number(v);
      if (typeof v !== "number" || !Number.isFinite(v)) { no("a number"); continue; }
      if (f.type === "whole" && !Number.isInteger(v)) { no("a whole number"); continue; }
    } else if (f.type === "yes/no") { if (v === "true" || v === "false") v = v === "true"; if (typeof v !== "boolean") { no("true or false"); continue; } }
    else if (f.type === "list") { if (!Array.isArray(v)) { no("a list"); continue; } if (f.choices?.length && v.some((x) => !f.choices!.includes(String(x)))) { no(`from ${f.choices.join(", ")}`); continue; } }
    else {
      if (typeof v === "number" || typeof v === "boolean") v = String(v);
      if (typeof v !== "string") { no("text"); continue; }
      if (f.type === "date" && (!/^\d{4}-\d\d-\d\d/.test(v as string) || Number.isNaN(Date.parse(v as string)))) { no("a date such as 2026-06-15"); continue; }
      if (f.choices?.length && !f.choices.includes(v as string)) { no(`one of ${f.choices.join(", ")}`); continue; }
    }
    out[k] = v;
  }
  return { input: out, wrong };
}
