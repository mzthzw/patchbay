// Small drawings of what was read: a call as a thin bar of its turns, and how often something held as so many marks.
import { memo } from "react";
import { bar } from "./links.ts";
import type { Strip } from "./shapes.ts";

/** Marks on a bar: "+01:13 -02:20 .03:01", held, not held, ended. One string, so that a bar is drawn again only when they change. */
export const Bar = memo(function Bar({ strip, most, marks = "" }: { strip: Strip; most: number; marks?: string }) {
  const all = bar(strip, most), x = (n: number) => +(n * 1000).toFixed(1), way = (who: (w: string) => boolean) => all.filter((t) => who(t.who)).map((t) => `M${x(t.a)} 0H${Math.max(x(t.a) + 1, x(t.b) - 3)}V10H${x(t.a)}Z`).join(""), at = new Map(all.map((t) => [t.at, t]));
  return <span className="rd-bar" aria-hidden><svg viewBox="0 0 1000 10" preserveAspectRatio="none"><path className="rd-staff" d={way((w) => w !== "customer")} /><path className="rd-customer" d={way((w) => w === "customer")} /></svg>
    {marks.split(" ").map((m) => { const t = m && at.get(m.slice(1)); return t ? <i key={m} className={m[0] === "+" ? "rd-so" : m[0] === "-" ? "rd-not" : "rd-end"} style={{ left: `${(t.a + t.b) * 50}%` }} /> : null; })}</span>;
});
/** One small mark for each case it held in, and a hollow one where it did not. Those kept back stand apart. */
export const Tally = memo(function Tally({ kept, of, held, heldOf }: { kept: number; of: number; held?: number | undefined; heldOf?: number | undefined }) {
  const some = (k: number, n: number, key: string) => Array.from({ length: n }, (_, i) => <i key={key + i} className={i < k ? "" : "rd-otherwise"} />); return of + (heldOf ?? 0) > 60 ? null : <span className="rd-tally" aria-hidden>{some(kept, of, "a")}{!!heldOf && <><b />{some(held ?? 0, heldOf, "b")}</>}</span>;
});
