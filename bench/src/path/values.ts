// What a case carries, read for a person: a few names and values out of whatever a call takes or gives, each with the place
// it came from.
import type { Test } from "../../../src/blueprint/types.ts";
import type { Beat, Path } from "../../../src/path/index.ts";
import { plain } from "../../../src/path/words.ts";

export interface Value { name: string; says: string; /** As the case has it: "lines.0.amount". */ path: string; raw: unknown; from?: string }
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v), short = (s: string, most = 44) => s.length > most ? `${s.slice(0, most - 1).trimEnd()}…` : s;
export function worded(v: unknown): string {
  if (typeof v === "boolean") return v ? "yes" : "no"; if (typeof v === "number") return v.toLocaleString("en-GB", { maximumFractionDigits: 2 }); if (Array.isArray(v)) return v.every((x) => typeof x !== "object") ? short(v.join(", ")) : `${v.length}`;
  const s = String(v ?? ""), day = /^(\d{4})-(\d\d)-(\d\d)(T(\d\d):(\d\d))?/.exec(s); if (day) { const d = new Date(Date.UTC(+day[1]!, +day[2]! - 1, +day[3]!)); return `${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}${day[4] && `${day[5]}:${day[6]}` !== "00:00" ? `, ${day[5]}:${day[6]}` : ""}`; } return short(s.replace(/\s+/g, " "));
}
/** Laid flat. A list of one is that one; a longer one is how many. */
export function read(v: unknown, from: Record<string, string> = {}): Value[] {
  const out: Value[] = [], origin = (path: string) => { const bare = path.replace(/\.\d+(?=\.|$)/g, ""), last = path.split(".").at(-1)!; return from[path] ?? from[bare] ?? from[last]; };
  const walk = (x: unknown, path: string, deep: number) => {
    if (x === null || x === undefined || x === "" || out.length > 60) return; const name = plain(path.split(".").filter((p) => !/^\d+$/.test(p)).at(-1) ?? "it") || "it", put = (says: string) => { const f = origin(path); out.push({ name, says, path, raw: x, ...(f ? { from: f } : {}) }); };
    if (Array.isArray(x)) { if (x.length === 1) return walk(x[0], path ? `${path}.0` : "0", deep); put(x.length && x.every((y) => typeof y !== "object") ? worded(x) : x.length ? String(x.length) : "none"); return; }
    if (isObject(x)) { if (deep < 4) for (const [k, y] of Object.entries(x)) if (!/^[_@$]/.test(k)) walk(y, path ? `${path}.${k}` : k, deep + 1); return; } put(worded(x));
  };
  walk(v, "", 0); return out;
}
export const carried = (b: Beat | undefined) => ({ takes: b ? read(b.takes, b.from) : [], gives: b ? read(b.gives) : [] });
/** Values one may change in a case: what comes in, what the model gives, what the records say. */
export function changeable(t: Test | null): Value[] {
  if (!t) return []; const all = [...read(t.event), ...(t.script ?? []).flatMap((x) => "use" in x ? read(x.with) : []), ...Object.values(t.given ?? {}).flatMap((x) => read(x.slice(0, 1)))]; const seen = new Set<string>(); return all.filter((v) => typeof v.raw !== "object" && !seen.has(v.name) && !!seen.add(v.name));
}
/** What is typed for a value, as the kind of thing it was. */
export const typed = (text: string, was: unknown): unknown => { const t = text.trim(); if (typeof was === "number") { const n = Number(t.replaceAll(",", "")); return t && Number.isFinite(n) ? n : undefined; } if (typeof was === "boolean") return /^(yes|true)$/i.test(t) ? true : /^(no|false)$/i.test(t) ? false : undefined; return t || undefined; };

const STATE: Record<Beat["state"], string> = { done: "", asking: "Waiting for an answer", refused: "Not allowed", failed: "It failed", "passed over": "Passed over", running: "Under way" };
/** Where it is, for somebody who does not see it. */
export function told(p: Path, all: Beat[], i: number): string {
  const b = all[i], s = b && p.stations.find((x) => x.id === b.station); if (!b || !s) return ""; const { takes, gives } = carried(b), say = (v: Value[]) => v.slice(0, 3).map((x) => `${x.name} ${x.says}`).join(", ");
  return [`${i + 1} of ${all.length}`, s.title, s.kind === "ask" && b.state === "refused" ? "The answer is no" : STATE[b.state], b.made ? `Changed here: ${b.made}` : "", takes.length ? `In: ${say(takes)}` : "", gives.length ? `Out: ${say(gives)}` : "", b.says && b.says !== s.title ? short(b.says, 120) : ""].filter(Boolean).join(". ");
}
export const stateOf = (b: Beat, ask: boolean) => ask && b.state === "refused" ? "The answer is no" : ask && b.state === "failed" ? "Nobody answered" : STATE[b.state];
