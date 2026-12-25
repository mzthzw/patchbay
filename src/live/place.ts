// A message that goes out by code without a yes goes to one fixed place: the one written in the blueprint. What the message
// says, and who it is about, may stand in its text and nowhere else, so that nobody can move it by what they write.
import type { Tool } from "../blueprint/types.ts";
import { freeName } from "../guards/outside.ts";
import { expressions, paths } from "../runtime/values.ts";
import type { Place } from "./types.ts";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Fields that only say something, whatever is written in them. */
const says = (k: string) => freeName(k) || /^([a-z]+_)*(ticket|item|task|incident|case|issue)?_?name$/i.test(k) && !/channel|user|group|team|list|board|folder|file/i.test(k);
const nameOf = (at: string[]) => [...at].reverse().find((k) => !/^\d+$/.test(k)) ?? "";
/** Inputs that `inputFor` fills by their names, with what the message says. */
const BY_NAME = /^(title|subject|summary|name|headline|short_?description|text|message|body|says|say|description|comment|note|notes|details|content|reason|what|say_what)$/i;

/** Where in the tool a value from the message, or from who it is about, says more than words: `at` in its steps, `from` the value. */
export function loosePlace(tool: Pick<Tool, "input" | "steps">, place: Extract<Place, { tool: string }>, who: string, effectOf: (call: string) => string | undefined): { at: string; from: string }[] {
  const out: { at: string; from: string }[] = [], inputs = new Map<string, string>(), steps = new Map<string, string>(), of = isObject(place.with) ? place.with : undefined;
  const whose = /\bperson\b/.test(who);
  const safely = (source: string) => { try { return paths(source); } catch { return [[source]]; } };
  if (of) for (const [k, v] of Object.entries(of)) { const bad = [...expressions(v).flatMap((e) => safely(e.source)), ...[...JSON.stringify(v ?? "").matchAll(/\{(title|text|says|who|id|about|thread)\}/g)].map((m) => [m[1]!])].find(([root]) => !["id", "setting", "about"].includes(root ?? "") && !(root === "who" && !whose)); if (bad) inputs.set(k, `{${bad.join(".")}}`); }
  else for (const k of Object.keys(tool.input ?? {})) if (BY_NAME.test(k)) inputs.set(k, `input.${k}`); else if (whose && /^(who|to|channel|recipient|assignee|email|person|group|team)$/i.test(k)) inputs.set(k, `input.${k}`);
  /** What of a value was not written down by whoever made the agent. */
  const loose = (v: unknown, item?: string): { at: string[]; from: string }[] => expressions(v).flatMap((e) => safely(e.source).flatMap(([root, name]) => {
    const from = root === "input" ? (name === undefined || name === "*" ? [...inputs.values()][0] : inputs.get(name)) : root === "steps" ? (name === undefined || name === "*" ? [...steps.values()][0] : steps.get(name)) : root === "item" ? item : root === "person" || root === "memory" || root === "event" ? root : undefined;
    return from ? [{ at: e.at, from }] : [];
  }));
  const walk = (list: Tool["steps"], item?: string): void => {
    for (const s of list ?? []) {
      if ("each" in s) { walk(s.do, loose(s.each, item)[0]?.from ?? item); continue; }
      if ("code" in s) { steps.set(s.id, `steps.${s.id}, which is worked out in ${s.code}`); continue; }
      if (!("call" in s)) continue;
      const found = loose(s.with, item);
      // What a search finds follows from what was looked for.
      if (effectOf(s.call) === "read") { if (found[0]) steps.set(s.id, `steps.${s.id}, which is looked up by ${found[0].from}`); continue; }
      for (const f of found) if (!says(nameOf(f.at))) out.push({ at: `${s.id}.with.${f.at.join(".")}`, from: f.from });
    }
  };
  walk(tool.steps ?? []);
  return out;
}
