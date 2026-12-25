// How a question is shown to whoever has to answer it: what would be written, field by field, and why it is asked.
import type { Effect } from "../catalogue/types.ts";
import { strongest } from "./calls.ts";
import type { Part } from "./parts.ts";
import type { Waiting } from "./run.ts";
import { linesOf } from "./shown.ts";
import type { Planned } from "./steps.ts";


/** The part of a question that is the same wherever it comes up. */
export function covers(writes: Planned[]): Pick<Waiting, "says" | "writes" | "because"> {
  const sure = writes.filter((x) => !x.open);
  return {
    says: sure.length === 1 ? `${sure[0]!.title}: ${sure[0]!.about}` : `${sure.length} writes: ${[...new Set(sure.map((x) => x.title.toLowerCase()))].slice(0, 3).join(", ")}`,
    writes: writes.map((x) => ({ call: x.call, title: x.open ? `${x.title} (depends on what comes back)` : x.title, platform: x.platform, effect: x.effect as Effect, send: x.given, ...(x.coins ? { coins: x.coins } : {}), ...(x.asks.some((a) => a.from) ? { from: Object.assign({}, ...x.asks.map((a) => a.from ?? {})) } : {}) })),
    because: [...new Map(writes.flatMap((x) => x.asks).map((a) => [a.rule, { says: a.says, ...(a.rule.startsWith("setting:") ? { from: a.rule.slice(8) } : { rule: a.rule }) }])).values()],
  };
}
/** As a front end draws it. `who`: where it is not the one talking. */
export function approval(id: string, about: string, writes: Planned[], who?: string): Part {
  const one = writes.length === 1 ? writes[0]! : undefined;
  const facts = (x: Planned) => linesOf(x.given, x.coins, x.was);
  return {
    kind: "approval", id, about, platform: writes[0]!.platform, effect: strongest(writes.map((x) => x.effect)), facts: one ? facts(one) : [], ...(who ? { who } : {}),
    ...(one ? {} : { writes: writes.map((x) => ({ platform: x.platform, effect: x.effect, about: x.open ? `May follow: ${x.title}` : `${x.title}: ${x.about}`, facts: facts(x) })) }),
  };
}
