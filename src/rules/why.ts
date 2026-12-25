// Why a call went as it did, in words for whoever asks.
import type { Ruling } from "./types.ts";
import { say } from "./work.ts";

/** Everything kept about one call or answer. `yes`: who said yes, where somebody was asked. */
export interface Decided { on?: string; go?: "yes" | "ask" | "stop"; rulings: readonly Ruling[]; yes?: readonly { rule: string; by: { name?: string; id: string }; at: string }[] }

const WEIGHT: Record<Ruling["outcome"], number> = { stopped: 0, asked: 1, changed: 2, hidden: 3, told: 4, allowed: 5, beaten: 6 };
const saw = (r: Ruling): string => { const all = Object.entries(r.saw); return all.length ? ` It looked at ${all.slice(0, 6).map(([k, v]) => `${k}, which was ${v === null ? "not there" : say(v)}`).join("; ")}${all.length > 6 ? `; and ${all.length - 6} more` : ""}.` : ""; };
const cite = (r: Ruling): string => (r.from ? ` It comes from ${r.from}.` : "");
const end = (s: string) => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
const join = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l.at(-1)}`);

export function why(d: Decided): string {
  const all = [...d.rulings].sort((a, b) => WEIGHT[a.outcome] - WEIGHT[b.outcome]), of = (o: Ruling["outcome"]) => all.filter((r) => r.outcome === o);
  const what = d.on ?? all[0]?.on ?? "It";
  if (!all.length) return `${what} went ahead. No rule applied to it.`;
  const stopped = of("stopped"), asked = of("asked"), out: string[] = [], lead = stopped[0] ?? asked[0];
  if (stopped.length) out.push(`${what} was stopped by ${join(stopped.map((r) => r.rule))}.`);
  else if (asked.length) out.push(`${what} waited for a yes, asked for by ${join(asked.map((r) => r.rule))}.`);
  else out.push(`${what} went ahead.`);
  for (const r of stopped) out.push(`${r.rule}: ${end(r.says)}${r.unclear ? ` This could not be worked out: ${end(r.why ?? "something was missing")} Whatever cannot be worked out is stopped.` : r.why ? ` ${cap(end(r.why))}` : ""}${saw(r)}${cite(r)}`);
  if (!stopped.length) for (const r of asked) out.push(`${r.rule}: ${end(r.says)}${r.why ? ` (${r.why})` : ""}${saw(r)}${cite(r)}`);
  for (const y of d.yes ?? []) out.push(`${y.by.name ?? y.by.id} said yes to ${y.rule} on ${y.at.slice(0, 16).replace("T", " at ")}.`);
  for (const r of of("changed")) out.push(`${r.rule} changed it: ${end(r.why ?? r.says)}${cite(r)}`);
  for (const r of of("hidden")) out.push(`${r.rule} kept something back: ${end(r.why ?? r.says)}`);
  for (const r of of("told")) out.push(`${r.rule} added a line to it.`);
  if (stopped.length && asked.length) out.push(`${join(asked.map((r) => r.rule))} would have asked for a yes as well.`);
  for (const r of of("beaten")) out.push(`${r.rule} fits this too: ${r.why ?? "another rule comes first"}.`);
  const fine = of("allowed");
  if (fine.length) out.push(lead ? `${join(fine.map((r) => r.rule))} ${fine.length === 1 ? "was" : "were"} met.` : fine.map((r) => `${r.rule}: ${end(r.says)}${r.why ? ` ${cap(end(r.why))}` : ""}${saw(r)}${cite(r)}`).join("\n"));
  return out.join("\n");
}
/** The id of a call stays as it is. */
const cap = (s: string) => (/^\S+\.\S/.test(s) ? s : s.charAt(0).toUpperCase() + s.slice(1));
