// What to ask for at sign-in: the rights the calls in use need, and no more.
import type { PlatformUse } from "../blueprint/types.ts";
import { scopesFor } from "../catalogue/scopes.ts";
import { nameOf, callOf, toolCode } from "./tool.ts";
import { rulesCode } from "./rules.ts";
import type { Whole } from "./types.ts";

/** Every call an agent makes on one platform: its tools', and those its rules make to know something. */
export function callsOn(whole: Whole, use: PlatformUse) {
  const tools = whole.blueprint.tools.map((t) => toolCode(whole, t)), all = [...tools.flatMap((t) => t.calls), ...rulesCode(whole, tools).reads.map((r) => callOf(whole, r.id))];
  return [...new Map(all.filter((c) => nameOf(c.use) === nameOf(use)).map((c) => [c.op.id, c])).values()];
}
export function scopesOf(whole: Whole, use: PlatformUse): string[] {
  const auth = whole.platforms[use.id]?.auth.find((a) => a.kind === use.auth), needs = use.scopes ?? scopesFor(callsOn(whole, use).map((c) => c.op));
  // Without this a sign-in ends with its first token, at the platforms that give longer ones only when asked.
  return [...new Set([...needs, ...(auth?.kind === "oauth-code" && auth.refresh && /xero|microsoftonline|atlassian/.test(auth.authorize) ? ["offline_access"] : [])])];
}
