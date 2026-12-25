// The real catalogue where it has a platform, and the made-up calls where it does not yet. What the made-up agents already
// use is kept beside the real calls, so the session goes on making sense.
import { Catalogue } from "../../src/catalogue/index.ts";
import { accessCalls, accessTree, makers } from "../../src/blueprint/access.ts";
import type { Shelf } from "../../src/blueprint/shelf.ts";
import type { Blueprint, Step, Tool } from "../../src/blueprint/types.ts";
import type { Category, Effect, Operation } from "../../src/catalogue/types.ts";
import { settleTool, toolFor } from "../../src/guide/tools.ts";
import { Practice, TOKEN } from "../../src/practice/index.ts";
import { build } from "../../src/runtime/wire.ts";
import type { Hit } from "../../src/server/api.ts";
import { callsOf } from "./calls.ts";

type Known = { id: string; name: string; category: Category };
type Light = ReturnType<Shelf["calls"]>[number];
const real = new Catalogue(), plain = (id: string) => id.replace(/--\d+$/, "");
const ofReal = (id: string): Light[] => { try { return real.operations(id); } catch { return []; } };
export const callsIn = (b: Pick<Blueprint, "tools">): [tool: string, call: string][] => b.tools.flatMap((t) => { const each = (s: Step): string[] => "call" in s ? [s.call] : "do" in s ? s.do.flatMap(each) : []; return t.steps.flatMap(each).map((c): [string, string] => [t.name, c]); });

/** Counts for the wall, from the real catalogue where it knows. */
export function counts(id: string): Record<Effect, number> | undefined { try { return real.index().platforms.find((p) => p.id === id)?.effects; } catch { return undefined; } }

export function shelf(one: (id: string) => Known | undefined, b?: Blueprint): Shelf {
  const uses = new Set(b ? callsIn(b).map(([, c]) => c) : []), kept = new Map<string, Light[]>();
  const calls = (id: string): Light[] => { let list = kept.get(id); if (!list) { const p = one(id), mine = p ? callsOf(p) : [], theirs = ofReal(id); kept.set(id, list = theirs.length ? [...mine.filter((o) => uses.has(o.id) && !theirs.some((t) => t.id === o.id)), ...theirs] : mine); } return list; };
  const find: Shelf["find"] = (words, o = {}) => {
    const limit = o.limit ?? 20, ids = o.platforms ?? [], out: Hit[] = [], want = words.toLowerCase().split(/\s+/).filter(Boolean);
    for (const id of ids) { const own = !ofReal(id).length; for (const op of calls(id)) { if (!own && !uses.has(op.id)) continue; if (o.effects?.length && !o.effects.includes(op.effect)) continue; const hay = ` ${op.title} ${op.record} ${op.id.replaceAll(/[.-]/g, " ")}`.toLowerCase(); if (want.every((w) => hay.includes(" " + w))) out.push({ id: op.id, platform: id, title: op.title, record: op.record, effect: op.effect, score: 1 }); } }
    const known = ids.filter((id) => ofReal(id).length); if (known.length || !ids.length) try { for (const h of real.find(words, { limit, ...(known.length ? { platforms: known } : {}), ...(o.effects?.length ? { effects: o.effects } : {}) })) if (!out.some((x) => x.id === h.id)) out.push(h as unknown as Hit); } catch { /* it is being compiled */ }
    return out.slice(0, limit) as unknown as ReturnType<Shelf["find"]>;
  };
  return { calls, find, platform: (id: string) => { const p = one(id), theirs = p && real.platform(plain(id)); return theirs ? { ...theirs, ...p, auth: theirs.auth } : p; }, platforms: () => real.platforms(), get: (id: string) => call(one, id), part: () => undefined, near: () => [], related: () => [], facts: () => undefined } as unknown as Shelf;
}
/** The page a person would read about a call, from its source. */
export const docsOf = (op: Operation): string | undefined => { try { return real.sources().find((s) => s.id === op.source)?.docs; } catch { return undefined; } };
export function call(one: (id: string) => Known | undefined, id: string): Operation | undefined { const p = one(id.split(".")[0]!), mine = p && callsOf(p).find((o) => o.id === id); try { const theirs = real.get(id); return theirs?.id === id ? theirs : mine ?? theirs; } catch { return mine; } }
export const found = (one: (id: string) => Known | undefined, b: Blueprint | undefined, words: string, platforms: string[], effects: string[], limit: number): Hit[] => { const s = shelf(one, b); return s.find(words, { platforms, effects: effects as Effect[], limit }).map((h) => ({ ...h, record: (h as unknown as Hit).record ?? s.calls(h.platform).find((c) => c.id === h.id)?.record ?? "" })) as Hit[]; };

const by = (b: Blueprint) => { const m = new Map<string, Set<string>>(); for (const [tool, id] of callsIn(b)) m.set(tool, (m.get(tool) ?? new Set()).add(id)); return makers(m); };
export function access(one: (id: string) => Known | undefined, b: Blueprint, platform: string, want: { record?: string; q?: string }) {
  const s = shelf(one, b), o = { by: by(b) }, use = b.platforms.find((p) => (p.alias ?? p.id) === platform)?.id ?? platform, ops = want.record === undefined && want.q === undefined ? undefined : new Map(s.calls(use).map((c) => [c.id, c])); return want.record === undefined && want.q === undefined ? accessTree(b, s, platform, o) : accessCalls(b, s, platform, { ...want, limit: 400 }, o).map((c) => { const op = ops?.get(c.id); return { ...c, ...(op ? { method: op.call.method, path: op.call.path, record: op.record } : {}) }; });
}
/** An action that makes one call, as the guide would write it. */
export function made(one: (id: string) => Known | undefined, b: Blueprint, id: string): Tool | undefined { const op = call(one, id), use = b.platforms.find((p) => p.id === id.split(".")[0]) ?? { id: id.split(".")[0]!, as: "service" as const, auth: "" }; if (!op) return undefined; const s = shelf(one, b), tool = toolFor(op, s, { taken: b.tools.map((t) => t.name) }); try { return settleTool(tool, use, s); } catch { return tool; } }

/** One call, made against a practice platform that knows the calls on the same kind of record. */
export async function tried(one: (id: string) => Known | undefined, id: string, given: Record<string, unknown>) {
  const op = call(one, id), home = id.split(".")[0]!, p = real.platform(plain(home)); if (!op || !p) return undefined;
  const s = shelf(one), operations = s.calls(home).filter((c) => c.record === op.record).slice(0, 80).map((c) => call(one, c.id)!).filter(Boolean); if (!operations.some((o) => o.id === op.id)) operations.push(op);
  const world = new Practice({ uses: [{ id: home }], platforms: [p], operations }), where = Object.fromEntries(p.blanks.map((b) => [b.name, b.example]));
  // What was left out is taken from a record that is there, so that a look at one thing has a thing to look at.
  const full: Record<string, unknown> = { ...given }; let first: string | undefined; try { first = world.records(`${home}.${op.record}`)[0]?.id; } catch { /* none of that kind */ }
  for (const x of op.params) if (x.required && full[x.name] === undefined) full[x.name] = x.in === "path" ? first ?? x.example ?? "1" : x.example ?? "practice";
  const wire = build(op, p, full, { where }); wire.headers.Authorization = `Bearer ${TOKEN}`; const from = performance.now(), got = await world.transport(home).send(wire, op); let body: unknown = got.body; try { body = JSON.parse(got.body); } catch { /* words */ }
  return { ms: Math.max(1, Math.round(performance.now() - from)), sent: { method: wire.method, url: wire.url, ...(wire.body === undefined ? {} : { body: wire.body }) }, status: got.status, got: body };
}
