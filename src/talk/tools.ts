// What the chat may use, by name. Anything not on this list is not offered to it and is refused if it is asked for anyway:
// signing in, saying yes, trying on a real account, limits, what the company has fixed and removing are not here, and never will be by
// being forgotten, since a new command is left out until somebody adds it.
import { Mistake, type Arg, type Command, type Here, type Result } from "../cli/types.ts";
import { marked, seen } from "./content.ts";

/** `reads`: its answer holds words other people wrote. `says`: what the page shows while it runs, with what it was given. */
interface May { reads?: string; says(given: Record<string, any>): string }
const quoted = (v: unknown) => (typeof v === "string" && v ? ` "${v.length > 60 ? `${v.slice(0, 57)}…` : v}"` : "");
const of = (v: unknown, otherwise = "") => (typeof v === "string" && v ? ` ${v.length > 60 ? `${v.slice(0, 57)}…` : v}` : otherwise);
export const MAY: Record<string, May> = {
  "find": { says: (g) => `Looking for${quoted(g.words ?? g.ask ?? g.what)}`.trimEnd() },
  "show": { says: (g) => `Reading${of(g.id ?? g.call ?? g.what, " a call")}` },
  "show blueprint": { says: (g) => `Looking up${of(g.part, " what an agent.yaml may hold")}` },
  "agent read": { says: (g) => `Reading${of(g.name, " the agent")}${of(g.part) && `, ${g.part}`}` },
  "agent change": { says: (g) => `Changing${of(g.name, " the agent")}` },
  "check": { says: (g) => `Checking${of(g.name, " the agent")}` },
  "guide": { says: () => "Looking at what is left to decide" }, "plan": { says: () => "Laying out a plan" },
  "options": { says: () => "Reading the options" }, "guards": { says: () => "Working out what could go wrong" },
  "path": { says: () => "Following the path" }, "path play": { says: () => "Playing the path" },
  "test": { says: (g) => `Running the tests${g.name ? ` of ${g.name}` : ""}` },
  "try show": { reads: "a try", says: () => "Reading what the try did" },
  "rules check": { says: (g) => `Checking the rules${of(g.book ?? g.name)}` }, "rules show": { says: (g) => `Reading the rules${of(g.book ?? g.name)}` }, "rules test": { says: () => "Testing the rules" }, "rules try": { says: () => "Trying the rules" },
  "kb list": { says: () => "Looking at what it knows" }, "kb ask": { reads: "a knowledge base", says: (g) => `Looking up${quoted(g.question ?? g.ask ?? g.words)}` }, "kb read": { reads: "a document", says: (g) => `Reading${of(g.file ?? g.source ?? g.document, " a document")}${g.page ? `, page ${g.page}` : ""}` },
  "learn": { reads: "a file they brought", says: (g) => `Reading${of(g.file ?? g.path, " the file")}` }, "learn show": { reads: "a file they brought", says: (g) => `Reading${of(g.file ?? g.id, " the file")}` },
  "chat wait": { says: () => "Waiting" }, "chat say": { says: () => "Answering" }, "chat doing": { says: (g) => String(g.what ?? "Working") }, "chat look": { reads: "the page they see", says: () => "Looking at the page" },
  "chat open": { says: (g) => `Opening${of(g.page, " a page")}` }, "chat point": { says: (g) => `Pointing at${of(g.part, " a part")}` },
};
/** Only of use to a session in a terminal: a carrier here says and waits by itself. */
const SESSION = new Set(["chat wait", "chat say", "chat doing"]);

export const toolName = (command: string): string => command.replace(/ /g, "_");
export interface Tool { name: string; command: Command; description: string; input_schema: Record<string, unknown> }
const TYPE: Record<Arg["type"], Record<string, unknown>> = { text: { type: "string" }, number: { type: "number" }, "yes/no": { type: "boolean" }, list: { type: "array", items: { type: "string" } } };
export function toolOf(c: Command): Tool {
  return { name: toolName(c.name), command: c, description: c.about, input_schema: { type: "object", properties: Object.fromEntries(c.args.map((a) => [a.name, { ...TYPE[a.type], description: a.about, ...(a.choices ? (a.type === "list" ? { items: { type: "string", enum: a.choices } } : { enum: a.choices }) : {}) }])), required: c.args.filter((a) => a.required).map((a) => a.name), additionalProperties: false } };
}
/** The commands a carrier here is given, in an order that stays the same. */
export const toolsFor = (commands: readonly Command[]): Tool[] => commands.filter((c) => Object.hasOwn(MAY, c.name) && !c.person && c.does !== "outside" && !SESSION.has(c.name)).sort((a, b) => a.name.localeCompare(b.name)).map(toolOf);

/** Throws for a command that is not the chat's to run. */
export function mayRun(c: Pick<Command, "name" | "person" | "does"> | undefined, name: string): asserts c is Command {
  if (!c || c.person || c.does === "outside" || !Object.hasOwn(MAY, c.name)) throw new Mistake(`"${name}" is not something the chat can do. ${c ? "A person does it on the page: open that page for them" : "There is no such tool"}`);
}
/** What was given, as the command wants it, or a sentence for each thing wrong. */
export function fit(c: Command, input: unknown): { given: Record<string, any>; wrong: string[] } {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { given: {}, wrong: ["the input must be an object"] };
  const given: Record<string, any> = {}, wrong: string[] = [];
  for (const k of Object.keys(input)) if (!c.args.some((a) => a.name === k)) wrong.push(`there is no "${k}"; it takes ${c.args.map((a) => a.name).join(", ") || "nothing"}`);
  for (const a of c.args) {
    let v = (input as Record<string, unknown>)[a.name];
    if (v === undefined || v === null || v === "") { if (a.required) wrong.push(`"${a.name}" is needed: ${a.about}`); continue; }
    if (a.type === "number" && typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim())) v = Number(v);
    if (a.type === "text" && typeof v === "object") v = JSON.stringify(v);
    const right = a.type === "text" ? typeof v === "string" || typeof v === "number" : a.type === "number" ? typeof v === "number" && Number.isFinite(v) : a.type === "yes/no" ? typeof v === "boolean" : Array.isArray(v) && v.every((x) => typeof x === "string");
    if (!right) { wrong.push(`"${a.name}" must be ${{ text: "text", number: "a number", "yes/no": "true or false", list: "a list of texts" }[a.type]}`); continue; }
    if (a.choices && (Array.isArray(v) ? v : [v]).some((x) => !a.choices!.includes(String(x)))) { wrong.push(`"${a.name}" must be one of ${a.choices.join(", ")}`); continue; }
    given[a.name] = a.type === "text" ? String(v) : v;
  }
  return { given, wrong };
}

export const MOST = 12_000;
/** What a tool answered, as a model reads it: cut to size, and marked where others wrote it. */
export function answer(name: string, r: Pick<Result, "text" | "next">, given: Record<string, any> = {}): string {
  const reads = MAY[name]?.reads, text = r.text.length > MOST ? `${r.text.slice(0, MOST)}\n… ${(r.text.length - MOST).toLocaleString("en-GB")} more characters. Ask for a smaller part.` : r.text;
  const from = String(given.file ?? given.base ?? given.id ?? given.source ?? "");
  return `${reads ? marked(from ? `${reads}: ${from}` : reads, seen(text)) : text}${r.next?.length ? `\nNext: ${r.next.join("; ")}` : ""}`;
}

/** Runs a command for the chat, and only one it may. `run` is the engine's one place that runs commands. */
export type Runs = (command: Command, given: Record<string, unknown>, here: Here) => Promise<Result>;
export async function use(name: string, input: unknown, o: { commands: readonly Command[]; run: Runs; here: Here }): Promise<{ text: string; ok: boolean; says: string }> {
  const c = o.commands.find((x) => toolName(x.name) === name || x.name === name);
  try {
    mayRun(c, name);
    const { given, wrong } = fit(c, input), says = MAY[c.name]!.says(given);
    if (wrong.length) return { text: `Not run: ${wrong.join("; ")}.`, ok: false, says };
    if (o.here.signal.aborted) return { text: "The person pressed stop. Nothing was done.", ok: false, says };
    const r = await o.run(c, given, { ...o.here, caller: "chat" });
    return { text: answer(c.name, r, given), ok: r.ok !== false, says };
  } catch (e) {
    if (e instanceof Mistake) return { text: `${e.message}${e.next.length ? `\nNext: ${e.next.join("; ")}` : ""}`, ok: false, says: "" };
    // What went wrong inside is for the log of the server, not for a model.
    return { text: "That tool failed. Nothing is known to have changed; look before trying again.", ok: false, says: "" };
  }
}
