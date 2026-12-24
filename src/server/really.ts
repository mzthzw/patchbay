// An agent's calls held against a real account, reads first. A read is given what it needs from what the reads before it
// found. In a sandbox, what its tests create is made there too, with the account's own ids in place of the invented ones.
import type { Shelf } from "../blueprint/shelf.ts";
import type { Operation } from "../catalogue/types.ts";
import type { Agent } from "../runtime/agent.ts";
import { fixed, isObject, isSetting, undoes } from "../runtime/calls.ts";
import { find, make, look, send, settingsOf, Stopped, todayOf, type Scene } from "../runtime/doing.ts";
import { under } from "../runtime/facts.ts";
import { nameOf } from "../runtime/logins.ts";
import { Recorder } from "../runtime/record.ts";
import type { Person } from "../runtime/ports.ts";
import type { To } from "../runtime/real.ts";
import type { RunFull } from "../runtime/run.ts";
import { listOf, WireError } from "../runtime/wire.ts";

/** left: not tried, and why. */
export interface Held { call: string; title: string; state: "read" | "written" | "failed" | "left"; says: string; ms?: number }
export interface Holding { agent: Agent; me: Person; shelf: Shelf; used: Map<string, Operation>; on: ReadonlyMap<string, To>; writes?: boolean; /** What its tests did on practice. */ practised: RunFull[]; signal?: AbortSignal; each?(h: Held): void }

const plain = (e: unknown) => { if (e instanceof Stopped || e instanceof WireError) return e.message; throw e; };
const FEW = 5;
export async function holdTo({ agent, me, shelf, used, on, writes, practised, signal, each }: Holding): Promise<Held[]> {
  const { w } = agent, out: Held[] = [], got = new Map<string, unknown>(), say = (h: Held) => { out.push(h); each?.(h); };
  const scene = { w, person: me, settings: settingsOf(w), ...(signal ? { signal } : {}) };
  // A read that finds an id another call needs may be one the agent does not make. It is a read of the same account all the same.
  const reads = async (op: Operation, given: Record<string, unknown>, mine: boolean) => {
    const use = w.blueprint.platforms.find((p) => op.id.startsWith(`${p.id}.`))!, began = Date.now(), size = op.pages?.size && op.params.some((p) => p.name === op.pages!.size) ? { [op.pages.size]: FEW } : {};
    try { const { value } = await send(scene, op, use, { ...size, ...given }, { key: "hold" }); got.set(op.id, value); const n = listOf(op, value)?.length; if (mine) say({ call: op.id, title: op.title, state: "read", says: n === undefined ? "Read" : n ? `Read, ${n} found` : "Read, and there was nothing there", ms: Date.now() - began }); }
    catch (e) { const says = plain(e); got.set(op.id, undefined); if (mine) say({ call: op.id, title: op.title, state: "failed", says, ms: Date.now() - began }); }
  };
  const finds = (id: string, name: string, needs: string) => {
    const from = shelf.related(id).filter((r) => r.needs === needs).map((r) => r.id), kind = (op?: Operation) => `${op?.record.replace(/[^A-Za-z]/g, "") ?? ""}id`;
    for (const f of [...from, ...got.keys()]) { const v = got.get(f), op = shelf.get(f); if (v === undefined) continue; for (const n of from.includes(f) ? [name, kind(op), "id"] : [name]) { const x = under(op && listOf(op, v) || v, n).find((y) => typeof y === "string" || typeof y === "number"); if (x !== undefined && x !== "") return x; } }
    return undefined;
  };
  const wanted = (op: Operation) => [...op.params.filter((p) => p.required && !isSetting(p) && !fixed(op, p) && !p.choices?.length).map((p) => ({ name: p.name, needs: `${p.in}.${p.name}` })), ...(op.effect === "read" ? (op.body?.required ?? []) : []).map((name) => ({ name, needs: `body.${name}` }))].filter((x) => scene.settings[x.name] === undefined && !shelf.platform(op.id.split(".")[0]!)?.blanks.some((b) => b.name === x.name));
  const ready = async (op: Operation): Promise<{ given: Record<string, unknown> } | { lacks: string }> => {
    const given: Record<string, unknown> = {};
    for (const x of wanted(op)) {
      let v = finds(op.id, x.name, x.needs);
      if (v === undefined) for (const r of shelf.related(op.id).filter((r) => r.needs === x.needs && !got.has(r.id))) { const f = shelf.get(r.id); if (!f || f.effect !== "read" || wanted(f).length) continue; await reads(f, {}, used.has(f.id)); if ((v = finds(op.id, x.name, x.needs)) !== undefined) break; }
      if (v === undefined) return { lacks: x.name }; given[x.name] = v;
    }
    return { given };
  };
  const real = [...used.values()].filter((op) => w.blueprint.platforms.some((p) => op.id.startsWith(`${p.id}.`) && on.has(nameOf(p))));
  for (const op of real.filter((o) => o.effect === "read").sort((a, b) => wanted(a).length - wanted(b).length)) {
    signal?.throwIfAborted(); if (got.has(op.id)) continue;
    const r = await ready(op); if (got.has(op.id)) continue;
    if ("lacks" in r) say({ call: op.id, title: op.title, state: "left", says: `Nothing in the account gave a ${r.lacks} to ask with` }); else await reads(op, r.given, true);
  }
  const calls = practised.flatMap((r) => r.steps.filter((s) => s.kind === "call" && s.state === "done"));
  for (const op of real.filter((o) => o.effect !== "read")) {
    signal?.throwIfAborted();
    const hit = find(w, op.id), box = hit && on.get(nameOf(hit.use)) === "sandbox", left = (says: string) => say({ call: op.id, title: op.title, state: "left", says });
    if (!hit) continue;
    if (!box) { left("A change in a live account is only made in a conversation, after a yes to it"); continue; }
    if (!writes) { left("A change, and only reads were asked for"); continue; }
    if (op.effect !== "create") { left("Only new records are made by this. Say something to the agent on the sandbox to try the rest"); continue; }
    if (!undoes(op, shelf.calls(hit.use.id) as unknown as Operation[])) { left("It could not be taken out again from here, so it was not made"); continue; }
    const from = calls.find((s) => s.call === op.id && isObject(s.send)); if (!from) { left("None of its tests makes this, so there is nothing to send"); continue; }
    const r = await ready(op); if ("lacks" in r) { left(`Nothing in the account gave a ${r.lacks} to make it with`); continue; }
    // What practice gave out as an id means nothing here: each is what the account has in its place, or it is not sent.
    const invented = new Set(calls.flatMap((s) => ids(s.got))), lost: string[] = [];
    const swap = (v: unknown, at: string[]): unknown => Array.isArray(v) ? v.map((x) => swap(x, at)) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, swap(x, [...at, k])]))
      : (typeof v === "string" || typeof v === "number") && invented.has(String(v)) ? ([...at.keys()].map((i) => finds(op.id, at.at(-1)!, `body.${at.slice(0, at.length - i).join(".")}`)).find((x) => x !== undefined) ?? (lost.push(at.at(-1)!), v)) : v;
    const given = { ...(swap(from.send, []) as Record<string, unknown>), ...r.given }; if (lost.length) { left(`Its tests use an invented ${lost[0]}, and nothing in the account stands in its place`); continue; }
    const began = Date.now();
    try {
      const id = `hold-${Date.now().toString(36)}-${op.id}`, run = { id, agent: w.blueprint.name, title: w.blueprint.title, start: { on: "message", says: "Held to the account" }, on: "sandbox", state: "running", version: w.version, began: new Date().toISOString(), calls: 0, writes: 0, tokens: { in: 0, out: 0 }, steps: [], changed: [] } as unknown as RunFull;
      const s: Scene = { ...scene, rec: new Recorder(run, { store: w.store, hider: agent.hider, now: Date.now }), talk: id, today: todayOf(w), before: [], known: { said: [], read: [] }, shut: [] }, seen = await look(s, { op, use: hit.use, given, key: id });
      await make(s, seen); say({ call: op.id, title: op.title, state: "written", says: "Made in the sandbox. It is in the list of what was made", ms: Date.now() - began });
    } catch (e) { say({ call: op.id, title: op.title, state: "failed", says: plain(e), ms: Date.now() - began }); }
  }
  return out;
}
/** Values that stand under a name for an id. */
function ids(v: unknown, deep = 5): string[] { return Array.isArray(v) ? v.flatMap((x) => ids(x, deep)) : isObject(v) && deep ? Object.entries(v).flatMap(([k, x]) => (typeof x === "string" || typeof x === "number") && /(^|[a-z_])(id|ID|Id|gid|guid|key|sid|ts)$/.test(k) && String(x).length > 2 ? [String(x)] : ids(x, deep - 1)) : []; }
