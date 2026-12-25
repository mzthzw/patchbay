// What was typed, turned into a command and what it was given. A slip of the keys gets the nearest right word.
import { BLUEPRINT } from "../blueprint/schema.ts";
import { nearest } from "../blueprint/words.ts";
import { Mistake, type Arg, type Command } from "./types.ts";

export interface Typed { command: Command; given: Record<string, unknown>; json: boolean; help: boolean }

const usageOf = (a: Arg) => { const v = a.type === "yes/no" ? "" : ` <${a.choices?.length && a.choices.length < 5 ? a.choices.join("|") : a.type === "list" ? "a,b" : a.type}>`; return a.place ? (a.required ? `<${a.name}>` : `[${a.name}]`) : a.required ? `--${a.name}${v}` : `[--${a.name}${v}]`; };
export const usage = (c: Command): string => `patchbay ${c.name}${c.args.length ? ` ${[...c.args].sort((a, b) => Number(!!b.place) - Number(!!a.place)).map(usageOf).join(" ")}` : ""}`;
export const helpOf = (c: Command): string => `${usage(c)}\n${c.about}${c.args.length ? `\n\n${c.args.map((a) => `  ${(a.place ? a.name : `--${a.name}`).padEnd(16)}${a.about}${a.choices?.length ? ` (${a.choices.join(", ")})` : ""}${a.required ? "" : ""}`).join("\n")}` : ""}`;

/** Every value as its argument wants it. Used for the terminal, for MCP and for the page alike. */
export function fit(c: Command, input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}, wrong: string[] = [];
  for (const k of Object.keys(input)) if (!c.args.some((a) => a.name === k)) { const near = nearest(k, c.args.map((a) => a.name), 1); wrong.push(`there is no --${k}${near[0] ? `; did you mean --${near[0]}?` : ""}`); }
  for (const a of c.args) {
    let v = input[a.name];
    if (v === undefined || v === null || v === "") { if (a.required) wrong.push(`${a.place ? `<${a.name}>` : `--${a.name}`} is needed: ${a.about}`); continue; }
    if (a.type === "list") v = [v].flat().flatMap((x) => (typeof x === "string" ? x.split(",") : [String(x)])).map((x) => x.trim()).filter(Boolean);
    else if (a.type === "number") { const n = typeof v === "number" ? v : Number(v); if (!Number.isFinite(n)) { wrong.push(`--${a.name} is a number, not "${String(v)}"`); continue; } v = n; }
    else if (a.type === "yes/no") { if (typeof v !== "boolean") { if (!/^(yes|no|true|false)$/i.test(String(v))) { wrong.push(`--${a.name} is yes or no, not "${String(v)}"`); continue; } v = /^(yes|true)$/i.test(String(v)); } }
    else v = typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
    if (a.choices) for (const x of [v].flat()) if (!a.choices.includes(String(x))) wrong.push(`--${a.name} is one of ${a.choices.join(", ")}, not "${String(x)}"`);
    out[a.name] = v;
  }
  if (wrong.length) throw new Mistake(wrong.join("\n"), [`${usage(c)}`]);
  return out;
}

/** `help` and what it is wanted for: a command, a group of them, or a word that is neither. */
function helpFor(asked: string[], commands: readonly Command[], json: boolean): Typed | { list: string; json: boolean } {
  const word = asked.join(" "), c = commands.find((x) => x.name === word);
  if (c) return { command: c, given: {}, json, help: true };
  const under = commands.filter((x) => x.name.startsWith(`${asked[0]} `));
  if (under.length && asked.length === 1) return { list: word, json };
  const near = nearest(word, commands.map((x) => x.name), 3, 0.4), speaks = commands.filter((x) => !near.includes(x.name) && ` ${`${x.name} ${x.about}`.toLowerCase().replace(/[^a-z]+/g, " ")} `.includes(` ${word.toLowerCase()} `)).slice(0, 3).map((x) => x.name);
  const next = [...(under.length ? under.map((x) => x.name) : [...near, ...speaks]).map((n) => `patchbay help ${n}`), ...(Object.hasOwn(BLUEPRINT.properties!, word) ? [`patchbay show blueprint ${word}`] : [])];
  throw new Mistake(`there is no command "${word}"${near.length ? `; nearest: ${near.join(", ")}` : ""}`, next.length ? next : ["patchbay help"]);
}

export function typed(argv: readonly string[], commands: readonly Command[]): Typed | { list: string; json: boolean } {
  const words: string[] = [], flags: Record<string, unknown> = {};
  let json = false, help = false, i = 0;
  for (; i < argv.length && !argv[i]!.startsWith("-"); i++) words.push(argv[i]!);
  // The longest name that is there: "rules check" before "rules".
  let command: Command | undefined, n = 0;
  for (let k = Math.min(3, words.length); k > 0 && !command; k--) { command = commands.find((c) => c.name === words.slice(0, k).join(" ")); n = k; }
  const rest = command ? argv.slice(n) : argv.slice(words.length), places: string[] = [];
  const known = new Map((command?.args ?? []).map((a) => [a.name, a]));
  for (let j = 0; j < rest.length; j++) {
    const t = rest[j]!;
    if (t === "--") { places.push(...rest.slice(j + 1)); break; }
    if (t === "--json") { json = true; continue; }
    if (t === "--help" || t === "-h") { help = true; continue; }
    if (!t.startsWith("--") || t.length < 3) { places.push(t); continue; }
    const eq = t.indexOf("="), no = t.startsWith("--no-") && !known.has(t.slice(2)) && known.has(t.slice(5)), name = no ? t.slice(5) : t.slice(2, eq < 0 ? undefined : eq), a = known.get(name);
    let v: unknown = no ? false : eq < 0 ? undefined : t.slice(eq + 1);
    if (v === undefined) { if (a?.type === "yes/no") v = /^(yes|no|true|false)$/i.test(rest[j + 1] ?? "") ? rest[++j] : true; else if (rest[j + 1] !== undefined && !(rest[j + 1]!.startsWith("--"))) v = rest[++j]; else if (a) throw new Mistake(`--${name} needs a value: ${a.about}`, [usage(command!)]); else v = true; }
    flags[name] = a?.type === "list" && flags[name] !== undefined ? [flags[name], v].flat() : v;
  }
  if (!command) {
    const said = words.join(" ");
    if (!said || said === "help") return { list: "", json };
    const under = commands.filter((c) => c.name.startsWith(`${words[0]} `));
    if (words[0] === "help") return helpFor(words.slice(1), commands, json);
    if (under.length) { if (words.length > 1) throw new Mistake(`there is no "patchbay ${words.slice(0, 2).join(" ")}"`, under.map((c) => usage(c))); return { list: words[0]!, json }; }
    const near = nearest(words[0]!, [...new Set(commands.map((c) => c.name.split(" ")[0]!))], 3, 0.3);
    throw new Mistake(`there is no "patchbay ${words[0]}"${near.length ? `; nearest: ${near.join(", ")}` : ""}`, ["patchbay help"]);
  }
  if (help) return { command, given: {}, json, help };
  const slots = command.args.filter((a) => a.place);
  for (const [k, a] of slots.entries()) {
    if (flags[a.name] !== undefined) continue;
    if (a.type === "list") { if (places.length) flags[a.name] = places.splice(0); }
    // The last place takes all that is left, so that a sentence needs no quotes.
    else if (places.length) flags[a.name] = k === slots.length - 1 && a.type === "text" ? places.splice(0).join(" ") : places.shift();
  }
  if (places.length) throw new Mistake(`"${places[0]}" is one word too many`, [usage(command)]);
  return { command, given: fit(command, flags), json, help };
}
