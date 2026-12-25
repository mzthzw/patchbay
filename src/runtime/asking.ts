// How a question is shown to whoever has to answer it: what would be written, field by field, and why it is asked.
import type { Effect } from "../catalogue/types.ts";
import { isObject, strongest } from "./calls.ts";
import { cutTo } from "./kit.ts";
import type { Part } from "./parts.ts";
import type { Waiting } from "./run.ts";
import type { Planned } from "./steps.ts";
import { text } from "./values.ts";

const label = (k: string) => { const s = k.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase(); return s[0]!.toUpperCase() + s.slice(1); };
const shownValue = (v: unknown): string => (typeof v === "string" ? v : Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(", ") : isObject(v) || Array.isArray(v) ? cutTo(v, 1500) : text(v)).replace(/⟦([^⟧]*)⟧/g, "(known once it is made)");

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
  const facts = (x: Planned) => Object.entries(x.given).filter(([, v]) => v !== null && v !== "").map(([k, v]) => ({ name: label(k), value: x.coins?.[k] ?? shownValue(v), ...(x.was && k in x.was && shownValue(x.was[k]) !== shownValue(v) ? { was: shownValue(x.was[k]) } : {}) }));
  return {
    kind: "approval", id, about, platform: writes[0]!.platform, effect: strongest(writes.map((x) => x.effect)), facts: one ? facts(one) : [], ...(who ? { who } : {}),
    ...(one ? {} : { writes: writes.map((x) => ({ platform: x.platform, effect: x.effect, about: x.open ? `May follow: ${x.title}` : `${x.title}: ${x.about}`, facts: facts(x) })) }),
  };
}
