// What one agent may do in one platform, laid out to be looked at and changed: counts first, the calls of one kind of
// record when it is opened. Quick for a platform with thousands of calls.
import type { Effect } from "../catalogue/types.ts";
import { may, namesOf, rights, type Fixed } from "../runtime/access.ts";
import { matches } from "../runtime/rules.ts";

import type { AccessCall, AccessRecord, AccessTree } from "../server/api.ts";
import type { Shelf } from "./shelf.ts";
import type { Allow, Blueprint, PlatformUse } from "./types.ts";

interface Options { fixed?: Fixed; /** Which tools make a call, by call id. */ by?: Map<string, Set<string>> }
const pick = (b: Blueprint, name: string): PlatformUse => {
  const use = b.platforms.find((p) => (p.alias ?? p.id) === name) ?? b.platforms.find((p) => p.id === name);
  if (!use) throw new Error(`it does not work in "${name}"; it works in ${b.platforms.map((p) => p.alias ?? p.id).join(", ") || "none yet"}`);
  return use;
};
const how = (use: PlatformUse, o: Options) => ({ platform: use.alias ?? use.id, ...(o.fixed ? { fixed: o.fixed } : {}) });

export function accessTree(b: Blueprint, shelf: Shelf, name: string, o: Options = {}): AccessTree {
  const use = pick(b, name), calls = shelf.calls(use.id), title = shelf.platform(use.id)?.name ?? use.id;
  const records = new Map<string, AccessRecord>(), effects: AccessTree["effects"] = {}, on: typeof calls = [];
  for (const op of calls) {
    const m = may(b, op, how(use, o)), r = records.get(op.record) ?? { record: op.record, effects: {}, used: 0, set: false };
    const e = (r.effects[op.effect] ??= { calls: 0, yes: 0, ask: 0, no: 0 });
    e.calls++; e[m.go]++;
    if (o.by?.has(op.id)) r.used++;
    if (m.level === "call" || m.level === "record" || m.see || m.send || m.when || m.most || m.who) r.set = true;
    if (m.go !== "no") on.push(op);
    records.set(op.record, r);
    (effects[op.effect] ??= { calls: 0, ...effect(b, use, op.effect, o) }).calls++;
  }
  // What it uses comes first, then what somebody has set, then the largest.
  const size = (r: AccessRecord) => Object.values(r.effects).reduce((n, e) => n + e.calls, 0);
  const using = calls.filter((c) => o.by?.has(c.id)), wanted = b.reach?.some((r) => r.platform === name || r.platform === use.id) || !using.length ? on : using.filter((c) => on.includes(c));
  return {
    platform: name, name: title, calls: calls.length, all: { is: use.access?.all ?? "write", set: use.access?.all !== undefined }, effects,
    records: [...records.values()].sort((x, y) => Number(y.used > 0) - Number(x.used > 0) || Number(y.set) - Number(x.set) || size(y) - size(x) || x.record.localeCompare(y.record)),
    rights: rights(title, wanted, calls),
  };
}
/** What one effect comes to before anything nearer is said. */
function effect(b: Blueprint, use: PlatformUse, e: Effect, o: Options): { may: Allow; from: string; set: boolean } {
  const { records: _r, calls: _c, ...outer } = use.access ?? {};
  const m = may({ ...b, platforms: [{ ...use, access: outer }], rules: { ...b.rules, never: [] } }, { id: `${use.id}.any.any`, record: "", effect: e }, { ...how(use, o), ...(o.fixed ? { fixed: { ...o.fixed, never: [] } } : {}) });
  return { may: m.go, from: m.from, set: use.access?.usual?.[e] !== undefined };
}

/** The calls of one kind of record, or those found by words. */
export function accessCalls(b: Blueprint, shelf: Shelf, name: string, want: { record?: string; q?: string; limit?: number }, o: Options = {}): AccessCall[] {
  const use = pick(b, name), limit = want.limit ?? 200;
  const found = want.q ? shelf.find(want.q, { platforms: [use.id], limit }).map((h) => h.id) : undefined, all = shelf.calls(use.id);
  const some = found ? found.map((id) => all.find((c) => c.id === id)!).filter(Boolean) : all.filter((c) => want.record === undefined || c.record === want.record);
  return some.slice(0, limit).map((op) => {
    const m = may(b, op, how(use, o)), names = namesOf(op, use);
    const own = Object.entries(use.access?.calls ?? {}).find(([k]) => names.includes(k)) ?? Object.entries(use.access?.calls ?? {}).find(([k]) => names.some((n) => matches(k, n)));
    return { id: op.id, title: op.title, effect: op.effect, method: op.call.method, path: op.call.path, record: op.record, ...(op.scopes ? { scopes: op.scopes } : {}), may: { go: m.go, from: m.from, says: m.says }, ...(own ? { set: own[1] } : {}), tools: [...(o.by?.get(op.id) ?? [])], ...(op.deprecated ? { deprecated: true as const } : {}) };
  });
}
/** Which tools make each call, turned round from what the checker gives. */
export function makers(by: Map<string, Set<string>>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const [who, ids] of by) for (const id of ids) out.set(id, (out.get(id) ?? new Set()).add(who));
  return out;
}

