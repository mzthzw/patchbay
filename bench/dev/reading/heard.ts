// What a sentence says, by its words alone, each thing in the words it was written in and with their places: a product by
// the name the person used, an action as the whole of its phrase. Ids stay the same while a phrase is still being typed. No two things claim the same words.
import type { Effect } from "../../../src/catalogue/types.ts";
import type { Heard, Logo } from "../../src/reading/shapes.ts";

export interface Product { platform: string; name: string; says: string[] }
/** Products to know by name, which of them a sentence means (the catalogue tells them from ordinary words), and their marks. */
export interface Names { products: Product[]; meant(say: string): { platform: string; name: string }[]; logo(p: { platform: string; name: string }): Logo | undefined }
type Span = [number, number];
const VERBS: [Effect, string][] = [
  ["read", "find|look up|look for|look at|look ahead|check|read|list|watch|collect|compare|search|pull|get|see|sort|match|answer|work out|count|keep an eye on|go through|download|gather|monitor|track|review|summarise"],
  ["send", "send|email|text|remind|write to|reply|tell|post|message|ring|call|let|chase|warn|ask|notify|nudge|thank|share|invite|follow up"], ["money", "pay|refund|charge|reimburse|collect payment"],
  ["create", "create|open|add|book|raise|draft|make|note|log|record|file|set up|write|save|put|schedule|build|prepare|fill in|upload|copy|start"], ["change", "update|change|move|close|mark|assign|approve|fix|rename|tag|label|reschedule|merge|correct|match up"], ["delete", "delete|remove|cancel|void|archive"],
];
const EFFECT = new Map(VERBS.flatMap(([e, all]) => all.split("|").map((v): [string, Effect] => [v, e]))), VERB = [...EFFECT.keys()].sort((a, b) => b.length - a.length).join("|");
/** A verb counts where a verb can stand: "book a visit" and "to book", and not "the book". */
const DOES = new RegExp(`(?<=^\\s*|[,.;:!?\\n]\\s*|\\b(?:and|then|afterwards|to|or|please|will|should|must|can|i|we|it|also|just|now|automatically|always|would|i'd like it to|agent that|something that)\\s+)(${VERB})\\b(?!\\s*:)`, "gi");
const ENDS = new RegExp(`[.;:!?\\n]|,|\\s+(?:so that|so|if|when|before|after|unless|until|because|but)\\b|\\s+(?:and|or|then)\\s+(?:then\\s+|also\\s+|please\\s+)?(?=(?:${VERB})\\b)`, "i");
const WHEN = /\b(?:every (?:other )?(?:\w+day|day|morning|evening|night|week|month|quarter|hour|year)|each (?:morning|evening|day|week|month|\w+day)|on \w+days?|daily|weekly|monthly|overnight|hourly|once a (?:day|week|month)|end of (?:the )?month)(?:,? (?:at|by) (?:\d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)?|noon|midnight)(?!\w))?|\bat \d{1,2}(?:[:.]\d{2})?\s?(?:am|pm)\b|\b(?:as soon as|when(?:ever)?|each time|once) (?:an?|the|someone|somebody|anyone|new|we|i|people|customers?)\b[^,.;\n]{3,70}/gi;
const WHO = /\bfor ((?:the |our |my |all )?(?:[\w-]+ ){0,2}(?:team|managers?|customers?|suppliers?|staff|colleagues|directors?|accountant|landlord|tenants?|guests|parents|patients|candidates|drivers|warehouse|branch|office|members|clients|department))\b/gi;
const STRAY = /\s+(?:in|on|from|to|into|through|via|using|with|by|at|of|for|and|or|the|our|my|a|an|it)$/i, big = (s: string) => s && s[0]!.toUpperCase() + s.slice(1), slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The words each product meant stands in, the longest first, so "Google Sheets" is not also "sheets". */
function named(say: string, { products, meant }: Names): { p: Product; at: Span }[] {
  const yes = new Set(meant(say).map((m) => `${m.platform} ${m.name}`)), out: { p: Product; at: Span }[] = [], names = products.filter((p) => yes.has(`${p.platform} ${p.name}`)).flatMap((p) => [...new Set([p.name, ...p.says])].map((s) => ({ p, s }))).filter((x) => x.s.length > 2).sort((a, b) => b.s.length - a.s.length);
  for (const { p, s } of names) for (const m of say.matchAll(new RegExp(`(?<![\\w-])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s+")}(?![\\w-])`, "gi"))) {
    const at: Span = [m.index, m.index + m[0].length]; if (out.some((x) => at[0] < x.at[1] && at[1] > x.at[0])) continue;
    out.push({ p, at });
  }
  return out.sort((a, b) => a.at[0] - b.at[0]);
}

export function heard(say: string, names: Names): Heard[] {
  const out: Heard[] = [], put = (h: Heard) => { const was = out.find((x) => x.id === h.id); if (was) was.at.push(...h.at); else out.push(h); }, taken: Span[] = [], free = (a: number, b: number) => taken.every(([x, y]) => b <= x || a >= y);
  for (const { p, at } of named(say, names)) { taken.push(at); const was = out.find((x) => x.platform === p.platform && x.says === p.name), more = out.some((x) => x.platform === p.platform); put({ id: was?.id ?? `platforms.${p.platform}${more ? `.${slug(p.name)}` : ""}`, kind: "platform", says: p.name, platform: p.platform, ...(names.logo(p) ? { logo: names.logo(p)! } : {}), at: [at], sure: "said" }); }
  // What is left of a stretch once the products named in it are taken out, each with the little word before it.
  const rest = (from: number, to: number): Span[] => { const cuts = taken.filter(([x, y]) => x < to && y > from).sort((a, b) => a[0] - b[0]), parts: Span[] = []; let at = from; for (const [x, y] of cuts) { parts.push([at, x]); at = Math.max(at, y); } parts.push([at, to]);
    return parts.flatMap(([a, b]): Span[] => { let s = say.slice(a, b); const lead = s.length - s.replace(/^[\s,]*(?:for me\b)?\s*/, "").length; a += lead; s = say.slice(a, b).trimEnd(); while (STRAY.test(` ${s}`) && a + s.length > from) { const cut = ` ${s}`.replace(STRAY, "").trimStart(); if (cut === s) break; s = cut.trimEnd(); } return s.length > 1 && /\w/.test(s) ? [[a, a + s.length]] : []; }); };
  const words = (at: Span[]) => big(at.map(([a, b]) => say.slice(a, b)).join(" ").replace(/\s+/g, " "));
  for (const m of say.matchAll(WHEN)) { if (!free(m.index, m.index + 3)) continue; const at = rest(m.index, m.index + m[0].length); if (!at.length) continue; taken.push(...at); put({ id: `starts.${out.filter((x) => x.kind === "when").length + 1}`, kind: "when", says: words(at), at, sure: "said" }); }
  for (const m of say.matchAll(WHO)) { const a = m.index + 4, b = m.index + m[0].length; if (!free(a, b)) continue; taken.push([a, b]); put({ id: `people.${out.filter((x) => x.kind === "who").length + 1}`, kind: "who", says: words([[a, b]]), at: [[a, b]], sure: "said" }); }
  // After "every Friday" a verb can stand as after a comma.
  const told = say.replace(WHEN, (s) => ",".repeat(s.length));
  for (const m of told.matchAll(DOES)) {
    const from = m.index; if (!free(from, from + m[0].length)) continue; const after = say.slice(from + m[0].length), stop = after.search(ENDS); let to = stop < 0 ? say.length : from + m[0].length + stop; const many = [...say.slice(from, to).matchAll(/\S+/g)]; if (many.length > 14) to = from + many[13]!.index + many[13]![0].length;
    const at = rest(from, to); if (!at.length || at[0]![0] !== from) continue; taken.push(...at); const says = words(at); const verb = slug(m[1]!), n = out.filter((x) => x.id.startsWith(`actions.${verb}`)).length; const by = out.find((x) => x.kind === "platform" && x.at.some(([a, b]) => a >= from && b <= to)); put({ id: `actions.${verb}${n ? `.${n + 1}` : ""}`, kind: "action", says, ...(by ? { platform: by.platform!, ...(by.logo ? { logo: by.logo } : {}) } : {}), effect: EFFECT.get(m[1]!.toLowerCase())!, at, sure: at.length > 1 || at[0]![1] - from > m[0].length ? "said" : "likely" });
  }
  return out.sort((a, b) => a.at[0]![0] - b.at[0]![0]);
}
