// What the basic pages have no control for, in words, each with its place in Advanced. Together with the sentences this is the
// whole blueprint: nothing in it goes unsaid.
import type { Blueprint } from "../blueprint/types.ts";
import type { Known, Place } from "./types.ts";
import { isPattern, matches } from "../runtime/rules.ts";
import { nameOf } from "./sentences.ts";
import { cap, count, field, host, human, listed } from "./words.ts";

export interface Rest { id: string; says: string; /** The words of whoever wrote them. */ own?: string; at: string[]; open: Place }

const EFFORT = { low: "as quickly as it can", medium: "with some thought", high: "with a good deal of thought", xhigh: "with a great deal of thought", max: "with all the thought it can" } as const;
export function rest(b: Blueprint, k: Known): Rest[] {
  const out: Rest[] = [], add = (id: string, says: string, at: string[], open: Place, own?: string) => { out.push({ id, says, at, open, ...(own ? { own } : {}) }); };
  if (b.title) add("title", "Its name", ["title", "name"], { step: "job", part: "title" }, b.title);
  if (b.instructions) add("instructions", `How it goes about the work, written out in ${count(b.instructions.trim().split(/\s+/).length, "word")}`, ["instructions"], { step: "job", part: "instructions" });
  if (b.asked && b.asked !== b.job) add("asked", "What was asked for in the first place, kept word for word", ["asked"], { step: "job", part: "asked" });
  if (b.model) add("model", `What does its thinking${b.model.effort ? `, and that it works ${EFFORT[b.model.effort]}` : ""}`, ["model"], { step: "host", part: "model" });
  for (const [name, s] of Object.entries(b.settings ?? {})) add(`settings.${name}`, s.value !== undefined || s.call ? "One thing about your own account, looked up or written in" : "One thing about your own account that is still to be filled in", [`settings.${name}`], { step: "connect", part: `settings.${name}` }, s.about || cap(human(name)));
  for (const s of b.starts) if (s.on === "webhook") add("starts.webhook.path", "The address another system signals to", ["starts.webhook"], { step: "job", part: "starts.webhook" });
  for (const t of b.tools) { const more = [...(Object.keys(t.input).length ? [`what it needs to be told (${listed(Object.keys(t.input).map(field))})`] : []), ...(t.give ? ["which parts of the answer it reads"] : []), ...(t.steps.length > 1 ? [`the order of its ${t.steps.length} steps`] : []), ...(t.steps.some((s) => "stop" in s) ? ["when it stops half way"] : [])]; if (more.length) add(`tools.${t.name}.inside`, `Inside the action “${human(t.name)}”: ${listed(more)}`, [`tools.${t.name}`], { step: "actions", part: `tools.${t.name}` }); }
  for (const u of b.platforms) { const n = u.alias ?? u.id, more = [...(u.scopes ? ["the exact rights asked for when signing in"] : []), ...(u.where ? ["the address of your own copy"] : []), ...(u.auth ? ["the way it signs in"] : [])]; if (more.length) add(`platforms.${n}.inside`, `For ${nameOf(u, n, k)}: ${listed(more)}`, [`platforms.${n}`], { step: "connect", part: `platforms.${n}` }); }
  for (const u of b.platforms) for (const c of Object.keys(u.access?.calls ?? {})) { const n = u.alias ?? u.id, own = c.startsWith(`${n}.`) ? c.slice(n.length) : c.startsWith(`${u.id}.`) ? c.slice(u.id.length) : `.${c}`; if ((b.rules.never ?? []).some((x) => isPattern(x) && (matches(x.trim(), u.id + own) || matches(x.trim(), n + own)))) add(`platforms.${n}.access.calls.${c}`, `Something in ${nameOf(u, n, k)} is set here that has no effect, since it never does it`, [`platforms.${n}`], { step: "connect", part: `platforms.${n}` }); }
  for (const f of b.flows ?? []) add(`flows.${f.id}.inside`, `The ${count(f.steps.length, "step")} of`, [`flows.${f.id}`], { step: "flow", part: `flows.${f.id}` }, `“${f.title}”`);
  for (const f of b.fronts) if (f.options && Object.keys(f.options).length) add(`fronts.${f.id}.options`, "How it looks and behaves where people meet it", [`fronts.${f.id}`], { step: "front", part: `fronts.${f.id}` });
  if (b.host && (b.host.region || Object.keys(b.host.options ?? {}).length)) add("host.options", `Where exactly it runs on ${host(b.host.id)}, and how`, ["host"], { step: "host", part: "host" });
  if (b.tests?.length) add("tests", `${count(b.tests.length, "example")} it is tried against`, ["tests"], { step: "try", part: "tests" });
  return out;
}

/** The parts at the top of a blueprint that neither a sentence nor a line here speaks of. Empty, or something was forgotten. */
export function unsaid(b: Blueprint, at: string[]): string[] {
  const said = (key: string) => at.some((a) => a === key || a.startsWith(`${key}.`)), NOT = new Set(["patchbay", "guide"]);
  return Object.entries(b).filter(([k, v]) => !NOT.has(k) && !(k === "asked" && v === b.job) && !said(k) && v !== undefined && !(Array.isArray(v) && !v.length) && !(typeof v === "object" && v && !Object.keys(v).length) && !(k === "rules" && Object.keys(v.ask ?? {}).length === 0 && Object.keys(v).length === 1)).map(([k]) => k);
}
