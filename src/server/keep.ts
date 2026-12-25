// A test made from what happened: what was said, the tools that were played, what was asked, and the writes that came of it.
// Somebody has looked at it and said it is right, so the same must come out of it from now on.
import type { Blueprint, Expect, Test, Turn } from "../blueprint/types.ts";
import { isObject } from "../runtime/calls.ts";
import type { RunFull } from "../runtime/run.ts";

/** Nothing that was cut short or taken out of the record can be held to. */
const whole = (v: unknown): boolean => (typeof v === "string" ? !/\[(hidden|secret|email|phone|card|bank account|\d+ bytes)\]| … \(\d+ characters\)$/.test(v) : Array.isArray(v) ? v.every(whole) : typeof v === "object" && v !== null ? Object.values(v).every(whole) : true);
const known = (v: unknown): unknown => (Array.isArray(v) ? (v.every(whole) ? v : undefined) : typeof v === "object" && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, known(x)]).filter(([, x]) => x !== undefined)) : whole(v) ? v : undefined);

/** The records of every test, each once. Of two that go by the same id the first stands. */
function together(tests: Pick<Test, "given">[]): NonNullable<Test["given"]> {
  const out: NonNullable<Test["given"]> = {}, seen = new Set<string>();
  const name = (r: unknown): string => { const [, v] = (isObject(r) ? Object.entries(r) : []).find(([k, x]) => /^(id|gid|sid|key|uuid|name|number|email|.{2,}(id|number|key))$/i.test(k.replace(/[^a-z]/gi, "")) && typeof x !== "object") ?? []; return JSON.stringify(v ?? r); };
  for (const t of tests) for (const [kind, list] of Object.entries(t.given ?? {})) for (const r of list) { const key = `${kind} ${name(r)}`; if (seen.has(key)) continue; seen.add(key); (out[kind] ??= []).push(r); }
  return out;
}

/** What a try begins with: the records, the person and the day its tests begin with, so that there is something to find. */
export function begins(b: Pick<Blueprint, "tests">): Pick<Test, "given" | "people" | "person" | "today"> {
  const tests = b.tests ?? [], given = together(tests), people = Object.assign({}, ...tests.map((t) => t.people ?? {})) as NonNullable<Test["people"]>, person = tests.find((t) => t.person)?.person, today = tests.find((t) => t.today)?.today;
  return { ...(Object.keys(given).length ? { given } : {}), ...(Object.keys(people).length ? { people } : {}), ...(person ? { person } : {}), ...(today ? { today } : {}) };
}

export function testOf(runs: RunFull | RunFull[], b: Pick<Blueprint, "tests">, o: { name?: string } = {}): Test {
  const steps = [runs].flat().flatMap((r) => r.steps), names = new Set((b.tests ?? []).map((t) => t.name)), first = [runs].flat()[0];
  const said = steps.filter((s) => s.kind === "person" && s.says).map((s) => s.says!), script: Turn[] = steps.flatMap((s): Turn[] => (s.kind === "tool" && s.tool ? [{ use: s.tool, ...(typeof s.send === "object" && s.send !== null && Object.keys(s.send).length ? { with: s.send as Record<string, unknown> } : {}) }] : s.kind === "agent" && s.says ? [{ say: s.says }] : []));
  const calls = steps.filter((s) => s.kind === "call" && s.call && s.effect !== "read"), done = calls.filter((s) => s.state === "done"), asked = steps.some((s) => s.asked || s.kind === "yes"), no = steps.some((s) => s.asked?.answer === "no");
  const then: Expect[] = asked ? [{ asks: true }] : [], seen = new Set<string>();
  for (const s of done) { const same = done.filter((x) => x.call === s.call && JSON.stringify(x.send) === JSON.stringify(s.send)), key = `${s.call} ${JSON.stringify(s.send)}`; if (seen.has(key)) continue; seen.add(key); const w = known(s.send) as Record<string, unknown> | undefined; then.push({ calls: s.call!, ...(w && Object.keys(w).length ? { with: w } : {}), times: same.length }); }
  // What was refused, or left after a no, must stay undone.
  for (const s of calls) if (s.state !== "done" && !done.some((x) => x.call === s.call) && !seen.has(s.call!)) { seen.add(s.call!); then.push({ never: s.call! }); }
  if (!then.length) for (const s of steps) if (s.kind === "call" && s.state === "done" && !seen.has(s.call!)) { seen.add(s.call!); then.push({ calls: s.call! }); }
  let name = o.name ?? (said[0] ?? first?.start.says ?? "What was tried").replace(/\s+/g, " ").slice(0, 70); for (let n = 2, was = name; names.has(name); n++) name = `${was} (${n})`;
  const { given, people, ...from } = begins(b), used = new Set(steps.flatMap((s) => (s.platform ? [s.platform] : []))), kept = Object.fromEntries(Object.entries(given ?? {}).filter(([k]) => used.has(k.split(".")[0]!)));
  return { name, ...(Object.keys(kept).length ? { given: kept } : {}), ...from, ...(asked && people ? { people } : {}), ...(said.length ? { say: said } : {}), ...(asked ? { approve: no ? "no" as const : "yes" as const } : {}), ...(script.length ? { script } : {}), then };
}
