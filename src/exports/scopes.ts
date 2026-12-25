// What to ask for at sign-in: the rights the calls in use need, and no more.
import type { PlatformUse } from "../blueprint/types.ts";
import { scopesFor } from "../catalogue/scopes.ts";
import { flowCalls } from "./flows.ts";
import { nameOf, callOf, toolCode, type ToolCode } from "./tool.ts";
import { rulesCode } from "./rules.ts";
import type { Whole } from "./types.ts";

/** Everything it makes calls with, as code: its tools, its flows, and what is looked at to know whether to start. */
export function makers(whole: Whole): ToolCode[] {
  const b = whole.blueprint, looks = [...b.starts, ...(b.flows ?? []).flatMap((f) => f.starts)].flatMap((s, i) => ("call" in s ? [toolCode(whole, { name: `look_${i}`, use: "", input: {}, steps: [{ id: "looked", call: s.call, ...(s.with ? { with: s.with } : {}) }] })] : []));
  return [...b.tools.map((t) => toolCode(whole, t)), ...flowCalls(whole).tools, ...looks];
}
/** Every call an agent makes on one platform, those its rules make to know something among them. */
export function callsOn(whole: Whole, use: PlatformUse) {
  const tools = makers(whole), all = [...tools.flatMap((t) => t.calls), ...rulesCode(whole, tools).reads.map((r) => callOf(whole, r.id))];
  return [...new Map(all.filter((c) => nameOf(c.use) === nameOf(use)).map((c) => [c.op.id, c])).values()];
}
export function scopesOf(whole: Whole, use: PlatformUse): string[] {
  const auth = whole.platforms[use.id]?.auth.find((a) => a.kind === use.auth), needs = use.scopes ?? scopesFor(callsOn(whole, use).map((c) => c.op));
  // Without this a sign-in ends with its first token, at the platforms that give longer ones only when asked.
  return [...new Set([...needs, ...(auth?.kind === "oauth-code" && auth.refresh && /xero|microsoftonline|atlassian/.test(auth.authorize) ? ["offline_access"] : [])])];
}
