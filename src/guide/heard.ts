// What is heard in a sentence as it is typed, with the place of each word it came from. The names are those of the plan, so
// something lit up while typing is the same thing on the board afterwards.
import type { Shelf } from "../blueprint/shelf.ts";
import type { Heard } from "../server/readings.ts";
import { platformName } from "./known.ts";
import { actionsIn, platformsIn } from "./plan.ts";
import { read } from "./read.ts";
import { uniq } from "./words.ts";

const placesOf = (text: string, words: string): [number, number][] => {
  const low = text.toLowerCase(), w = words.toLowerCase().trim(), out: [number, number][] = [];
  if (!w) return out;
  const edge = (i: number) => i < 0 || i >= low.length || !/[\p{L}\p{N}]/u.test(low[i]!);
  for (let i = low.indexOf(w); i >= 0 && out.length < 12; i = low.indexOf(w, i + w.length)) if (edge(i - 1) && edge(i + w.length)) out.push([i, i + w.length]);
  return out;
};

export function heard(say: string, shelf: Shelf, uses: string[] = []): Heard[] {
  const r = read(say, shelf.platforms()), out: Heard[] = [], meant = platformsIn(r, shelf, uses);
  const put = (h: Omit<Heard, "at">, from: string) => { const at = placesOf(say, from); if (at.length) out.push({ ...h, at }); };
  for (const m of meant) {
    const from = r.named.find((n) => n.platform === m.platform)?.from ?? r.systems.find((s) => m.systems.includes(s.id))?.from;
    if (from) put({ id: `platforms.${m.id}`, kind: "platform", says: m.platform ? platformName(shelf, m.platform) : m.name, ...(m.platform ? { platform: m.platform } : {}), sure: m.sure }, from);
  }
  for (const a of actionsIn(r, meant, shelf, false)) put({ id: `actions.${a.call}`, kind: "action", says: a.says, platform: a.platform, effect: a.effect, sure: a.firm ? "said" : "likely" }, a.from);
  for (const t of r.times) put({ id: "starts.schedule", kind: "when", says: t.says, sure: t.hour ? "said" : "likely" }, t.from);
  for (const l of r.limits) if (l.who) put({ id: `rules.${l.way}-${l.amount}`, kind: "who", says: `${l.who} says yes ${l.way} ${l.amount.toLocaleString("en-GB")} ${l.currency}`, sure: "said" }, l.from);
  if (r.outside) put({ id: "who.outside", kind: "who", says: r.outside, sure: "said" }, r.outside);
  return uniq(out, (h) => h.id).sort((a, b) => a.at[0]![0] - b.at[0]![0]);
}
