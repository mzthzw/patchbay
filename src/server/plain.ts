// Stands in where no model is signed in, so that an agent can still be tried: it picks the tool whose words fit what was said,
// fills in what it can read from the sentence, and tells what came back. It knows nothing and says so.
import type { Blueprint, Tool } from "../blueprint/types.ts";
import { words } from "../catalogue/words.ts";
import { isObject } from "../runtime/calls.ts";
import type { Answered, ModelPort } from "../runtime/model.ts";

/** A tool, or a flow, which is started as one. */
type Doable = Pick<Tool, "name" | "use" | "input"> & { title?: string };
const title = (t: Doable) => { if (t.title) return t.title; const s = t.name.replace(/_/g, " "); return s[0]!.toUpperCase() + s.slice(1); };
const stem = (w: string) => w.toLowerCase().replace(/(ing|ed|es|s)$/, "");
const bag = (s: string) => new Set(words(s).map(stem).filter((w) => w.length > 2));
const score = (said: Set<string>, t: Doable) => { const name = bag(t.name.replace(/_/g, " ")), when = bag(t.use); let n = 0; for (const w of said) n += name.has(w) ? 3 : when.has(w) ? 1 : 0; return n; };

function inputs(t: Doable, said: string): { with: Record<string, unknown>; missing?: string } {
  const out: Record<string, unknown> = {}, numbers = [...said.matchAll(/(?<![\w-])\d[\d,]*(?:\.\d+)?(?![\w-])/g)].map((m) => Number(m[0].replace(/,/g, ""))), quoted = [...said.matchAll(/["“']([^"”']+)["”']/g)].map((m) => m[1]!), ids = [...said.matchAll(/\b[A-Z][A-Z0-9]*-\d[\w-]*\b/g)].map((m) => m[0]), day = /\b\d{4}-\d\d-\d\d\b/.exec(said)?.[0], email = /[\w.+-]+@[\w.-]+\.\w+/.exec(said)?.[0];
  for (const [name, f] of Object.entries(t.input ?? {})) {
    // A query in a platform's own language is not something to guess at.
    if (!f.required && /^\$|where|filter|order|sort|select|expand|page|top|skip|cursor/i.test(name)) continue;
    const own = new RegExp(`\\b${name.replace(/_/g, "[ _]")}\\b(?: is|:|=)? ["“]?([\\w.@-]+)`, "i").exec(said)?.[1];
    const v = f.type === "number" || f.type === "whole" ? (own && !Number.isNaN(Number(own)) ? Number(own) : numbers.shift()) : f.type === "date" ? day : f.type === "yes/no" ? undefined : f.type === "choice" ? f.choices?.find((c) => said.toLowerCase().includes(c.toLowerCase())) : f.type === "text" ? (/mail/i.test(name) ? email : undefined) ?? quoted.shift() ?? ids.shift() ?? own : undefined;
    if (v !== undefined) out[name] = v; else if (f.required) return { with: out, missing: f.about || name };
  }
  return { with: out };
}
/** What came back, in a few lines. */
function told(v: unknown): string {
  if (typeof v === "string") {
    const m = /^<from [^>]*>([\s\S]*?)<\/from>\s*([\s\S]*)$/.exec(v);
    if (m) return [told(m[1]!), m[2]].filter(Boolean).join("\n");
    try { return told(JSON.parse(v)); } catch { return v.slice(0, 1200); } }
  const line = (x: unknown) => (isObject(x) ? Object.entries(x).filter(([, y]) => typeof y !== "object" && y !== "" && y !== undefined).slice(0, 5).map(([k, y]) => `${k} ${y}`).join(", ") : String(x));
  if (Array.isArray(v)) return v.length ? `${v.length} found.\n${v.slice(0, 8).map((x) => `- ${line(x)}`).join("\n")}${v.length > 8 ? `\nand ${v.length - 8} more` : ""}` : "Nothing was found.";
  if (isObject(v)) { const list = Object.values(v).find(Array.isArray); return [line(v), ...(list ? [told(list)] : [])].filter(Boolean).join("\n") || "Done."; }
  return v === undefined || v === null ? "Done." : String(v);
}

export function plainModel(b: Blueprint): ModelPort {
  let n = 0;
  return {
    name: "no model",
    async turn(ask, say): Promise<Answered> {
      const last = ask.messages.at(-1)!.content, base = { used: { in: 0, out: 0, cached: 0 }, model: "no model" };
      const speak = (text: string): Answered => { say(text); return { ...base, content: [{ type: "text", text }], stop: "end_turn" }; };
      const results = last.filter((c) => c.type === "tool_result") as { content: unknown }[];
      if (results.length) return speak(results.map((r) => told(Array.isArray(r.content) ? r.content.map((c: any) => c.text ?? "").join("\n") : r.content)).join("\n\n"));
      const said = last.filter((c) => c.type === "text").map((c) => (c as { text: string }).text).join("\n").split("\n").at(-1) ?? "", have = bag(said);
      const all: Doable[] = [...b.tools, ...(b.flows ?? []).map((f) => ({ name: f.id, title: f.title, use: `${f.title}. ${f.about}`, input: f.input }))];
      const offered = all.filter((t) => ask.tools.some((x) => x.name === t.name)), best = offered.map((t) => ({ t, s: score(have, t) })).sort((x, y) => y.s - x.s)[0];
      const can = offered.map((t) => `- ${title(t)}`).join("\n");
      if (!best?.s) return speak(`No model is signed in, so I only match words here. I can do this:\n${can || "nothing yet"}`);
      const got = inputs(best.t, said);
      if (got.missing) return speak(`"${title(best.t)}" needs one thing more: ${got.missing}. Say it in the same sentence.`);
      return { ...base, content: [{ type: "tool_use", id: `plain_${++n}_${Date.now().toString(36)}`, name: best.t.name, input: got.with }], stop: "tool_use" };
    },
  };
}
