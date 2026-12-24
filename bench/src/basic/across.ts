// The way over to the other side and back, to the same thing: a part here is a part there, under the same name.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { isPage, toAdvanced, toBasic } from "../../../src/basic/pages.ts";
import { tell } from "../../../src/basic/sentences.ts";
import type { Known, Place } from "../../../src/basic/types.ts";

const e = encodeURIComponent, NONE: Known = { call: () => undefined, platform: () => undefined };
/** Places Advanced has under another address, and those it has not built yet lead to the nearest that is there. */
const AT: Partial<Record<string, string>> = { write: "outputs" };
const STEP: Partial<Record<string, Place["step"]>> = { outputs: "write" };

/** The address of a place in Advanced. `built`: the steps there are pages for. */
export function advanced(agent: string, p: Place, built?: readonly string[]): string { const step = AT[p.step] ?? p.step, there = !built || built.includes(step); return `/a/${e(agent)}/${there ? step : "guide"}${p.part ? `#${e(p.part)}` : ""}`; }
/**
 * The address on the other side of the one given, for the switch in the bar. The part that is open goes along after the #.
 * A page of neither side, such as the guide, leads to the first page of the other.
 */
export function across(agent: string, b: Blueprint | undefined, address: string, built?: readonly string[], k: Known = NONE): string {
  const [path = "", hash = ""] = address.split("#"), [, , side = "", page = ""] = path.split("?")[0]!.split("/").filter(Boolean).map((x) => decodeURIComponent(x)), part = hash ? decodeURIComponent(hash) : undefined, all = b ? tell(b, k) : [];
  if (side === "basic") return advanced(agent, toAdvanced(isPage(page) ? page : "job", all, part), built);
  const to = toBasic(STEP[side] ?? (side as Place["step"]), all, part); return `/a/${e(agent)}/basic/${to.page}${to.part ? `#${e(to.part)}` : ""}`;
}
