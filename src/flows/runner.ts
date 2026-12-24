// Keeps runs going: starts them, wakes them when their time comes, takes in answers and events, undoes what a failed one
// did. Any number of these may work on one store at once. What one of them was doing when it died another picks up.
import { randomUUID } from "node:crypto";
import type { Person, Store } from "../runtime/ports.ts";
import type { Who } from "../rules/types.ts";
import { chain } from "./held.ts";
import { dueKey, Hold, runKey, sha, short, view, type Doc, type Note } from "./kept.ts";
import { iso, left, leftText, moment, outAt, warnAt, working } from "./time.ts";
import type { Flow, Run } from "./types.ts";
import { NotAsked, Over, Unfit, type Brought, type FlowsKeeper, type FlowUses, type Late } from "./uses.ts";
import { ends, giveUp, people, Walk, whoIn, type Inner, type Out } from "./walk.ts";

const over = (d: Doc): boolean => d.state === "done" || d.state === "stuck" || d.state === "stopped";
/** Events are kept so long, in case a run is not waiting for them yet. */
const EVENTS = 7 * 86400;
const DEEP = 10, NOBODY = "nobody is asked that now";
export const versionOf = (f: Flow): string => sha(sorted(f)).slice(0, 12);
const sorted = (v: unknown): unknown => (Array.isArray(v) ? v.map(sorted) : typeof v === "object" && v !== null ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, sorted(x)])) : v);
const low = (s: string | undefined) => s?.toLowerCase();
const same = (a: Person | undefined, b: Person): boolean => !!a && (a.id === b.id || (!!a.email && low(a.email) === low(b.email)));

export function openFlows(flows: Flow[], given: FlowUses): FlowsKeeper {
  const { store } = given, now = () => given.now().getTime(), byId = new Map(flows.map((f) => [f.id, f])), defs = new Map<string, Flow>();
  for (const f of flows) working(f.calendar);
  const uses: Inner = { ...given, now: () => given.now(), do: (a, b, c) => given.do(a, b, c), think: (a) => given.think(a), ask: (a) => given.ask(a), tell: (r) => given.tell(r), child, fits: async (d, path, a) => (await counts(d, path, a.person)) ?? (await form(d, path, a.form).then(() => undefined, (e: Error) => e.message)) };
  for (const k of ["effect", "look", "may", "hear", "spent"] as const) if (given[k]) (uses as unknown as Record<string, unknown>)[k] = (...a: unknown[]) => (given[k] as (...a: unknown[]) => unknown)(...a);

  const flowOf = (id: string): Flow => { const f = byId.get(id); if (!f) throw new Error(`there is no flow "${id}"`); return f; };
  async function defOf(d: Doc): Promise<Flow> {
    const k = `flow/def/${d.flow}/${d.version}`, have = defs.get(k);
    if (have) return have;
    const cur = byId.get(d.flow), f = cur && versionOf(cur) === d.version ? cur : ((await store.get(k))?.value as Flow | undefined);
    if (!f) throw new Error(`the flow "${d.flow}" as it was when ${d.id} began is not kept`);
    defs.set(k, f);
    return f;
  }
  async function shown(d: Doc): Promise<Run> {
    const f = await defOf(d), w = working(f.calendar);
    return view(d, Object.fromEntries(Object.entries(d.clocks).flatMap(([k, t]) => { const c = f.clocks?.[k]; return c ? [[k, { state: t.state, ...(t.due ? { due: t.due } : {}), left: leftText(c, left(c, t, now(), w)) }]] : []; })));
  }
  const load = async (id: string): Promise<Doc> => { const d = await store.get(runKey(id)); if (!d) throw new Error(`there is no run "${id}"`); return d.value as Doc; };

  // ---- starting

  async function begin(flow: string, id: string, input: Record<string, unknown>, by: { person?: Person | undefined; start: string; key?: string | undefined; parent?: Doc["parent"] }): Promise<void> {
    const f = flowOf(flow), version = versionOf(f), at = iso(now()), k = `flow/def/${flow}/${version}`;
    if (f.most?.spend && !given.spent) throw new Error(`"${flow}" has a limit on what it may spend, and nothing here says what was spent`);
    if (!(await store.get(k))) await store.set(k, f);
    const doc: Doc = { id, flow, version, ...(by.key === undefined ? {} : { key: by.key }), input: JSON.parse(JSON.stringify(input)), ...(by.person ? { person: by.person } : {}), start: by.start, ...(by.parent ? { parent: by.parent } : {}), state: "running", started: at, marks: {}, n: 0, calls: 0, dates: {}, moves: [], clocks: {}, early: [], notes: [], clash: [], waits: [], due: at };
    await store.set(dueKey(at, id), 1);
    await store.set(runKey(id), doc, { if: null });
  }
  async function start(flow: string, input: Record<string, unknown>, by: { person?: Person; start: string; once?: string }): Promise<Run> {
    const f = flowOf(flow), lacks = Object.entries(f.input).filter(([k, x]) => x.required && (input[k] === undefined || input[k] === null || input[k] === "")).map(([k]) => k);
    if (lacks.length) throw new Error(`"${flow}" needs ${lacks.join(", ")} to start`);
    let id = by.once === undefined ? `${flow}-${now().toString(36)}${randomUUID().slice(0, 8)}` : `${flow}-${short(["once", flow, by.once])}`, key: string | undefined;
    if (by.once !== undefined && (await store.get(runKey(id)))) return advance(id);
    if (f.one !== undefined) {
      const probe = new Walk(f, { id, input, started: iso(now()), dates: {}, clocks: {}, marks: {}, ...(by.person ? { person: by.person } : {}) } as unknown as Doc, uses), v = probe.value(f.one, probe.scope({ steps: {} }));
      key = typeof v === "object" ? JSON.stringify(v) : String(v);
      const k = `flow/one/${flow}/${short(key)}`;
      for (let tries = 0; ; tries++) {
        if (tries > 50) throw new Error(`"${flow}" for ${key} is started faster than it can be written down`);
        const had = await store.get(k);
        if (had) {
          const { run } = had.value as { run: string }, d = (await store.get(runKey(run)))?.value as Doc | undefined;
          // Taken and not there yet: whoever took it is about to write it, or died first. Writing it twice makes one.
          if (!d || !over(d)) { id = run; break; }
        }
        if (await store.set(k, { run: id }, { if: had?.version ?? null })) break;
      }
    }
    await begin(flow, id, input, { person: by.person, start: by.start, key });
    return advance(id);
  }
  async function child(flow: string, id: string, input: Record<string, unknown>, parent: { run: string; path: string }, ends: boolean): Promise<Run> {
    if (!(await store.get(runKey(id)))) {
      let deep = 0;
      for (let p: string | undefined = parent.run; p; p = ((await store.get(runKey(p)))?.value as Doc | undefined)?.parent?.run) if (++deep > DEEP) throw new Error(`runs that start runs go ${DEEP} deep at most`);
      const up = await load(parent.run);
      await begin(flow, id, input, { person: up.person, start: `run ${parent.run}`, parent });
    }
    // Started now by whoever is here; the one that waits for it is told when it ends.
    const d = await load(id);
    return over(d) ? shown(d) : wake(id);
  }
  /** Goes on with a run without letting its trouble become this one's. */
  async function wake(id: string): Promise<Run> { try { return await advance(id); } catch { return shown(await load(id)); } }

  // ---- going on

  async function advance(id: string): Promise<Run> {
    for (;;) {
      const held = await Hold.take(store, id, now);
      if (!held) throw new Error(`there is no run "${id}"`);
      if (!(held instanceof Hold)) return shown(held.doc);
      const d = held.doc, before = JSON.stringify([d.state, d.waits, d.n, d.clocks, d.dates]);
      let notes: string[];
      try {
        const f = await defOf(d);
        notes = await work(held, f);
        await held.release(over(d) ? undefined : next(f, d));
        if (JSON.stringify([d.state, d.waits, d.n, d.clocks, d.dates]) !== before) await given.tell(await shown(d));
      } catch (e) {
        held.drop();
        if (e instanceof Error && e.name === "Lost") return shown(await load(id));
        throw e;
      }
      for (const k of notes) await store.delete(k);
      if (over(d) && d.parent) { const p = (await store.get(runKey(d.parent.run)))?.value as Doc | undefined; if (p && !over(p)) { if (p.lease && Date.parse(p.lease.until) > now()) await store.set(dueKey(iso(now()), p.id), 1); else await wake(p.id); } }
      // One that came while this was finishing found it held, and left it to us.
      if (!(await store.list(`flow/note/${id}/`)).length) return shown(d);
    }
  }
  function next(f: Flow, d: Doc): string | undefined {
    const w = working(f.calendar), at: number[] = d.waits.flatMap((x) => (x.until ? [Date.parse(x.until)] : []));
    for (const [k, t] of Object.entries(d.clocks)) if (t.state === "running" && t.due && f.clocks?.[k]) { at.push(outAt(t.due, w)); const x = warnAt(f.clocks[k]!, t, w); if (x !== undefined) at.push(x); }
    if (f.most?.days !== undefined) at.push(Date.parse(d.since ?? d.started) + f.most.days * 864e5);
    // A run it waits for tells it when it ends; if that one died just then, this finds out.
    if (d.waits.some((x) => x.on === "event" && d.marks[x.path]?.run)) at.push(now() + 36e5);
    return at.length ? iso(Math.max(Math.min(...at), now())) : undefined;
  }

  async function work(hold: Hold, f: Flow): Promise<string[]> {
    const d = hold.doc, keys = await store.list(`flow/note/${d.id}/`), notes: (Note & { key: string })[] = [];
    for (const key of keys) { const n = (await store.get(key))?.value as Note | undefined; if (n) notes.push({ ...n, key }); }
    // In the order things happened, each after all that was due before it.
    for (const n of notes.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.key < b.key ? -1 : 1))) {
      if (d.notes.includes(n.id)) continue;
      if (!("moveTo" in n)) await settle(hold, f, Math.min(Date.parse(n.at), now()));
      f = await take(hold, f, n);
      d.notes = [...d.notes.slice(-200), n.id];
      await hold.save();
    }
    await settle(hold, f, now());
    if (over(d) && d.early.length) { for (const e of d.early) clash(d, e.step, e.person, e.at, "the run ended before anybody asked for it", e.note); d.early = []; await hold.save(); }
    return keys;
  }
  const clash = (d: Doc, step: string, p: Person, at: string, says: string, note: string) => { d.clash.push({ step, person: p.name, at, says, note }); };

  async function take(hold: Hold, f: Flow, n: Note): Promise<Flow> {
    const d = hold.doc;
    if ("answer" in n) {
      const m = d.marks[n.answer], a = { person: n.person, yes: n.yes, ...(n.form ? { form: n.form } : {}), at: n.at, note: n.id };
      if (!over(d) && m?.asks && !ends(m)) { m.asks.answers[m.asks.i] = a; return f; }
      const known = m && ends(m);
      if (!over(d) && !known && n.from) { d.early.push({ ...a, step: n.answer }); return f; }
      const says = over(d) ? `the run was over by then: ${d.state}` : known ? "it had been answered or given up by then" : "nobody was asking";
      clash(d, n.answer, n.person, n.at, says, n.id);
      await hear(d, f, f.stuck, `An answer of ${n.person.name} to "${n.answer}", given ${n.at}, came in too late to count: ${says}.`, `clash/${n.id}`);
    } else if ("stop" in n) { if (!over(d)) end(d, "stopped", n.stop); }
    else if ("date" in n) {
      if (over(d) || d.dates[n.date] === n.to) return f;
      const was = { ...d.dates }, w = new Walk(f, d, uses);
      d.dates[n.date] = n.to;
      d.moves.push({ name: n.date, was, paths: await w.doneWith("moved") });
    } else if ("again" in n) {
      if (d.state !== "stuck" || (d.undo && d.undo.paths.length)) return f;
      for (const [k, m] of Object.entries(d.marks)) {
        if (m.maybe) { m.s = "sending"; delete m.maybe; delete m.t; delete m.asks; delete m.questions; } else if (m.s === "failed" || (m.s === "left" && !m.go)) delete d.marks[k];
      }
      // Or it would be stuck again at once.
      d.since = iso(now());
      delete d.undo; delete d.says; delete d.ended; d.state = "running";
    } else if ("moveTo" in n && !over(d)) {
      const to = (await store.get(`flow/def/${d.flow}/${n.moveTo}`))?.value as Flow | undefined;
      if (to && !(await misfits(d, f, to)).length) { d.version = n.moveTo; return to; }
    }
    return f;
  }
  function end(d: Doc, state: "done" | "stuck" | "stopped", says?: string): void {
    d.state = state; d.ended = iso(now()); d.waits = [];
    if (says) d.says = says;
    for (const m of Object.values(d.marks)) if (!ends(m)) giveUp(m, d.ended);
    for (const [k, t] of Object.entries(d.clocks)) if (t.state === "running") d.clocks[k] = { ...t, state: "stopped" };
  }
  async function hear(d: Doc, f: Flow, who: Who, say: string, key: string): Promise<void> { try { await given.hear?.({ run: await shown(d), who: whoIn(who, { input: d.input, person: d.person ?? {}, setting: given.setting ?? {}, dates: d.dates, steps: Object.fromEntries(Object.entries(d.marks).filter(([k, m]) => m.s === "done" && /^[\w-]+$/.test(k)).map(([k, m]) => [k, m.got])) }), say, key: `${d.id}/${key}` }); } catch { /* `tell` still shows it. */ } }

  /** Everything up to a moment, in the order it falls due. */
  async function settle(hold: Hold, f: Flow, until: number): Promise<void> {
    const d = hold.doc, w = working(f.calendar), last = f.most?.days === undefined ? Infinity : Date.parse(d.since ?? d.started) + f.most.days * 864e5;
    for (let i = 0; !over(d); i++) {
      if (i > 10_000) throw new Error(`${d.id} goes round without end`);
      const things: { at: number; what: "warn" | "out" | "last"; name: string }[] = d.undo ? [] : [{ at: last, what: "last", name: "" }];
      if (!d.undo) for (const [name, t] of Object.entries(d.clocks)) { const c = f.clocks?.[name]; if (!c || t.state !== "running" || !t.due) continue; const x = warnAt(c, t, w); if (x !== undefined) things.push({ at: x, what: "warn", name }); things.push({ at: outAt(t.due, w), what: "out", name }); }
      const one = things.filter((x) => x.at <= until).sort((a, b) => a.at - b.at)[0], was = one && d.clocks[one.name]?.due;
      await go(hold, f, one ? one.at : until);
      if (over(d) || !one) { if (!over(d) && Object.values(d.clocks).some((t) => t.state === "running" && t.due && outAt(t.due, w) <= until)) continue; return; }
      if (d.undo) continue;
      if (one.what === "last") { end(d, "stuck", `it was not done in ${f.most!.days} days`); await hold.save(); await hear(d, f, f.stuck, `"${f.title}" is stuck: ${d.says}.`, "stuck"); return; }
      const t = d.clocks[one.name]!, c = f.clocks![one.name]!;
      if (t.state !== "running" || t.due !== was) continue;
      if (one.what === "warn") {
        t.warned++;
        // Several that are past are said once.
        for (let x = warnAt(c, t, w); x !== undefined && x <= until; x = warnAt(c, t, w)) t.warned++;
        await hear(d, f, c.warn!.who, `${c.about}: ${leftText(c, left(c, t, Math.min(until, now()), w))} left, until ${t.due}.`, `warn/${one.name}/${t.began}/${t.warned}`); await hold.save(); continue;
      }
      t.state = "out";
      if ("tell" in c.out) await hear(d, f, c.out.tell, `${c.about}: the time ran out on ${t.due}.`, `out/${one.name}/${t.began}`);
      else if ("stop" in c.out) end(d, "stopped", c.out.stop);
      else {
        const walk = new Walk(f, d, uses); await walk.look();
        const m = walk.mark(walk.top); walk.leave(`${walk.top}/`); walk.leave(`${walk.top}[`); walk.leave(`${walk.top}.`);
        m.s = "left"; m.go = c.out.go; m.says = `the time ran out: ${c.about}`; m.t = iso(now());
      }
      await hold.save();
    }
  }

  /** One walk, and what comes of it. */
  async function go(hold: Hold, f: Flow, asof: number): Promise<void> {
    const d = hold.doc, walk = new Walk(f, d, uses, hold);
    walk.asof = asof; d.waits = [];
    if (d.undo) return undo(hold, f, walk);
    for (const [i, move] of d.moves.entries()) {
      if (move.done) continue;
      await walk.look();
      for (const p of move.paths) {
        const r = await walk.after(p, "moved", `~${i}~${p}.`, move.was);
        if (r.k === "wait") { d.state = "waiting"; return; }
        if (r.k === "fail") { end(d, "stuck", `${move.name} moved to ${d.dates[move.name]}, and what "${walk.places.get(p)?.step.title}" had arranged could not be moved: ${r.says}`); await hold.save(); await hear(d, f, f.stuck, `"${f.title}" is stuck: ${d.says}.`, `moved/${i}`); return; }
      }
      move.done = true; await hold.save();
    }
    const spend = f.most?.spend;
    if (spend) { const s = await given.spent!(d.id); if (s.currency !== spend.currency || s.amount >= spend.amount) { end(d, "stuck", s.currency === spend.currency ? `it cost ${s.amount} ${s.currency}, and may cost ${spend.amount}` : `it cost ${s.currency} and its limit is in ${spend.currency}`); await hold.save(); await hear(d, f, f.stuck, `"${f.title}" is stuck: ${d.says}.`, "stuck"); return; } }
    const out: Out = await walk.list(f.steps, "", { steps: {} });
    if (out.k === "end") end(d, "done");
    else if (out.k === "stop") end(d, "stopped", out.says);
    else if (out.k === "wait") d.state = "waiting";
    else {
      for (const m of Object.values(d.marks)) if (!ends(m)) giveUp(m, iso(now()));
      d.undo = { says: out.says, at: out.at, paths: await walk.doneWith("undo"), bad: [] };
      await hold.save();
      return undo(hold, f, walk);
    }
    await hold.save();
  }
  async function undo(hold: Hold, f: Flow, walk: Walk): Promise<void> {
    const d = hold.doc, u = d.undo!;
    d.waits = [];
    await walk.look();
    for (const p of u.paths) {
      const m = d.marks[p]!;
      if (m.s === "undone" || u.bad.some((x) => x.startsWith(`${p}: `))) continue;
      const r = await walk.after(p, "undo", `~${p}.`);
      if (r.k === "wait") { d.state = "waiting"; return; }
      if (r.k === "next") m.s = "undone"; else u.bad.push(`${p}: ${r.says}`);
      await hold.save();
    }
    const title = (p: string) => walk.places.get(p)?.step.title ?? p, undone = u.paths.filter((p) => d.marks[p]!.s === "undone"), at = [...walk.places.keys()].filter((p) => u.at === p || u.at.startsWith(`${p}.`)).at(-1);
    // Part of the step that failed may have been done, and there is nothing that undoes half a step.
    const half = Object.entries(d.marks).filter(([k, m]) => at && k.startsWith(`${at}.`) && m.s === "done" && !k.endsWith(":items")).map(([k]) => k.slice(at!.length + 1));
    end(d, "stuck", [`${at ? `"${title(at)}": ` : ""}${u.says}`, ...(undone.length ? [`undone: ${undone.map(title).join(", ")}`] : []), ...u.bad.map((b) => { const p = b.slice(0, b.indexOf(": ")); return `could not undo "${title(p)}": ${b.slice(p.length + 2)}`; }), ...(half.length ? [`done before it failed, and left so: ${half.join(", ")}`] : [])].join(". "));
    await hold.save();
    await hear(d, f, f.stuck, `"${f.title}" is stuck. ${d.says}.`, "stuck");
  }

  /** Why a run cannot go on by another version of its flow. */
  async function misfits(d: Doc, from: Flow, to: Flow): Promise<string[]> {
    const out: string[] = [], a = new Walk(from, d, uses), b = new Walk(to, d, uses);
    if (d.undo) return ["it is being undone"];
    const had = JSON.stringify(d); // Looking changes nothing; this is held to it below.
    b.bold = true; await a.look(); await b.look();
    if (JSON.stringify(d) !== had) throw new Error("a look changed the run");
    const kind = (w: Walk, p: string) => { const s = w.places.get(p)?.step; return s && ["do", "think", "ask", "wait", "choose", "together", "each", "run", "hand", "clock", "stop"].find((k) => k in s); };
    for (const p of a.seen) if (d.marks[p]) {
      const m = d.marks[p]!, s = a.places.get(p)!.step, t = b.places.get(p)?.step, state = ends(m) ? m.s : "under way";
      if (!b.seen.has(p)) out.push(`"${s.title}" (${p}) is ${state}, and the flow as it is now does not come by it`);
      else if (kind(a, p) !== kind(b, p)) out.push(`"${s.title}" (${p}) is ${state}, and is now another kind of step`);
      else if (!ends(m) && "do" in s && t && "do" in t && JSON.stringify(sorted(s.do)) !== JSON.stringify(sorted(t.do))) out.push(`"${s.title}" (${p}) is under way, and its calls have changed`);
      else if (!ends(m) && "each" in s && t && "each" in t && s.each !== t.each) out.push(`"${s.title}" (${p}) is under way, and goes over another list now`);
    }
    for (const [k, t] of Object.entries(d.clocks)) if (t.state !== "stopped" && !to.clocks?.[k]) out.push(`the clock "${k}" is not there any more`);
    // Whatever the new one puts before where the run is would never be done.
    for (const p of b.places.keys()) if (!d.marks[p] && [...a.seen].some((q) => d.marks[q] && order(b, p) < order(b, q) && depth(p) === depth(q))) out.push(`"${b.places.get(p)!.step.title}" (${p}) is new, and the run is past it`);
    return [...new Set(out)];
  }
  const order = (w: Walk, p: string) => [...w.places.keys()].indexOf(p), depth = (p: string) => p.slice(0, Math.max(p.lastIndexOf("/"), 0));

  // ---- people

  async function counts(d: Doc, path: string, p: Person): Promise<string | undefined> {
    const m = d.marks[path], a = m?.asks, q = m?.questions?.[a?.i ?? 0];
    if (!a || !q || ends(m)) return NOBODY;
    const me = [p.id, p.email].flatMap((x) => (x ? [x.toLowerCase()] : []));
    if (q.not?.some((x) => me.includes(x.toLowerCase()))) return `a yes of ${p.name} does not count here`;
    if (a.answers.slice(0, a.i).some((x) => same(x.person, p))) return `${p.name} has answered already, and it needs somebody else as well`;
    if (a.ids?.some((x) => me.includes(x.toLowerCase()))) return undefined;
    for (const w of [...people(q.who), ...(a.more ? people(a.more) : [])]) {
      if (w === "person") { if (!d.person || same(d.person, p)) return undefined; }
      else if (typeof w === "object" && "group" in w && (me.includes(w.group.toLowerCase()) || p.groups?.includes(w.group))) return undefined;
      if (await given.may?.(p, w, d.id)) return undefined;
    }
    return `${p.name} is not one of those it asked`;
  }
  const lay = async (run: string, n: Note): Promise<void> => { await store.set(`flow/note/${run}/${n.at}-${n.id}`, n); };
  /** A path, or the id of the one step of that name that is asking. */
  const pathOf = (d: Doc, step: string): string => { if (d.marks[step] && !ends(d.marks[step])) return step; const all = d.waits.filter((x) => x.on === "person" && (x.path === step || x.path.split(/[/.]/).at(-1)!.replace(/#\d+$/, "") === step)); if (all.length > 1) throw new Error(`"${step}" asks in ${all.length} places; name one: ${all.map((x) => x.path).join(", ")}`); return all[0]?.path ?? step; };
  async function form(d: Doc, path: string, said: Record<string, unknown> | undefined): Promise<void> {
    const w = new Walk(await defOf(d), d, uses); await w.look();
    const s = w.places.get(path)?.step, fields = s && "form" in s ? s.form : undefined;
    for (const [k, x] of Object.entries(fields ?? {})) {
      const v = said?.[k];
      if (v === undefined || v === null || v === "") { if (x.required) throw new Error(`it needs ${k}: ${x.about}`); continue; }
      if ((x.type === "number" || x.type === "whole") && (typeof v !== "number" || !Number.isFinite(v) || (x.type === "whole" && !Number.isInteger(v)))) throw new Error(`${k} must be a ${x.type === "whole" ? "whole " : ""}number`);
      if (x.type === "yes/no" && typeof v !== "boolean") throw new Error(`${k} must be yes or no`);
      if (x.type === "date") moment(v, w.w);
      if (x.choices && ![v].flat().every((y) => x.choices!.includes(String(y)))) throw new Error(`${k} must be one of ${x.choices.join(", ")}`);
    }
    for (const k of Object.keys(said ?? {})) if (!fields?.[k]) throw new Error(`it did not ask for ${k}`);
  }

  // ---- work brought in later

  async function bring(notes: Late[]): Promise<Brought> {
    const out: Brought = { done: [], held: [], clash: [] };
    for (const [device, mine] of Map.groupBy(notes, (n) => n.device)) {
      const k = `flow/device/${encodeURIComponent(device)}`;
      type Kept = { next: number; held: Late[] };
      let kept: Kept;
      // First all are put away, so that none is lost whatever happens next.
      for (;;) {
        const had = await store.get(k), was = (had?.value as Kept | undefined) ?? { next: 1, held: [] };
        for (const n of mine) if (n.n < was.next && !out.done.includes(n.id)) out.done.push(n.id);
        kept = { next: was.next, held: [...was.held, ...mine.filter((n) => n.n >= was.next && !was.held.some((h) => h.n === n.n))].sort((a, b) => a.n - b.n) };
        if (await store.set(k, kept, { if: had?.version ?? null })) break;
      }
      // All that are in turn go in together, or what fell due meanwhile would come between them.
      const ready: Late[] = [], laid: { id: string; run: string; note: string }[] = [];
      for (let i = kept.next, one; (one = kept.held.find((n) => n.n === i)); i++) ready.push(one);
      for (const n of ready) try { const l = await putIn(n); if (l) laid.push({ id: n.id, ...l }); else out.done.push(n.id); } catch (e) { out.clash.push({ id: n.id, says: (e as Error).message }); }
      for (const run of new Set(laid.map((l) => l.run))) await advance(run);
      for (const l of laid) { const c = (await load(l.run)).clash.find((x) => x.note === l.note); if (c) out.clash.push({ id: l.id, says: c.says }); else out.done.push(l.id); }
      // Counted only once they are in. Dying in between puts them in again, which their ids make harmless.
      while (ready.length) {
        const had = (await store.get(k))!, was = had.value as Kept, to = ready.at(-1)!.n;
        kept = { next: Math.max(was.next, to + 1), held: was.held.filter((n) => n.n > to) };
        if (await store.set(k, kept, { if: had.version })) break;
      }
      if (kept.held.length) { out.held.push(...kept.held.map((n) => n.id)); out.wants = kept.next; }
    }
    return out;
  }
  async function putIn(n: Late): Promise<{ run: string; note: string } | undefined> {
    if (Number.isNaN(Date.parse(n.at)) || Date.parse(n.at) > now() + 5 * 6e4) throw new Error(`${n.at} is not a time that has been`);
    if ("start" in n.does) { await start(n.does.start.flow, n.does.start.input, { person: n.person, start: `device ${n.device}`, once: `${n.device}/${n.id}` }); return undefined; }
    const a = n.does.answer, d = await load(a.run), path = pathOf(d, a.step), note = short(`${n.device}/${n.id}`), at = iso(Date.parse(n.at));
    if (d.marks[path]?.asks && !ends(d.marks[path])) { const no = await counts(d, path, n.person); if (no) throw new Error(no); await form(d, path, a.form); }
    if (!d.notes.includes(note)) await lay(a.run, { id: note, at, answer: path, person: n.person, yes: a.yes !== false, ...(a.form ? { form: a.form } : {}), from: n.device });
    return { run: a.run, note };
  }

  async function takes(run: string, step: string, said: { person: Person; yes?: boolean; form?: Record<string, unknown> }): Promise<string> {
    const d = await load(run);
    if (over(d)) throw new Over(`that run is over: ${d.state}`);
    const path = pathOf(d, step), no = await counts(d, path, said.person);
    if (no) throw no === NOBODY ? new Over(no) : new NotAsked(no);
    if (said.yes !== false) try { await form(d, path, said.form); } catch (e) { throw new Unfit((e as Error).message); }
    return path;
  }

  return {
    start, async takes(run, step, said) { await takes(run, step, said); },
    async tick(at) {
      const until = iso(Math.max(at.getTime(), now())), done = new Set<string>(), bad: unknown[] = [];
      for (const k of await store.list("flow/due/")) {
        const [, , when, id] = k.split("/") as [string, string, string, string];
        if (when > until) break;
        const d = (await store.get(runKey(id)))?.value as Doc | undefined;
        if (d?.lease && Date.parse(d.lease.until) > now()) continue;
        // A run not there yet is about to be written; one never written is forgotten after a day.
        if (!d) { if (Date.parse(when) < now() - 864e5) await store.delete(k); continue; }
        if (!done.has(id) && (!over(d) || (await store.list(`flow/note/${id}/`)).length)) { done.add(id); try { await advance(id); } catch (e) { bad.push(e); continue; } }
        const after = (await store.get(runKey(id)))?.value as Doc | undefined;
        if (after?.due !== when) await store.delete(k);
      }
      if (bad.length) throw new AggregateError(bad, `${bad.length} of ${done.size} runs could not go on: ${(bad[0] as Error).message}`);
    },
    async event(platform, event, body) {
      const name = event.startsWith(`${platform}.`) ? event : `${platform}.${event}`, at = iso(now());
      // The same event sent twice is one event.
      await store.set(`flow/event/${name}/${short(body)}`, { at, body }, { if: null, keep: EVENTS });
      for (const k of await store.list(`flow/wait/${name}/`)) await wake(k.slice(`flow/wait/${name}/`.length));
    },
    async answer(run, step, said) {
      const path = await takes(run, step, said), id = randomUUID();
      await lay(run, { id, at: iso(now()), answer: path, person: said.person, yes: said.yes !== false, ...(said.form ? { form: said.form } : {}) });
      return advance(run);
    },
    async runs(options = {}) {
      const out: Run[] = [];
      for (const k of await store.list(runKey(options.flow ? `${options.flow}-` : ""))) { const d = (await store.get(k))?.value as Doc | undefined; if (d && (!options.flow || d.flow === options.flow) && (!options.state || d.state === options.state)) out.push(await shown(d)); }
      return out.sort((a, b) => (a.started < b.started ? 1 : -1));
    },
    wake: advance,
    async get(run) { const d = (await store.get(runKey(run)))?.value as Doc | undefined; return d && shown(d); },
    async stop(run, why) { await load(run); await lay(run, { id: randomUUID(), at: iso(now()), stop: why }); return advance(run); },
    async date(run, name, to, by) {
      const d = await load(run), f = await defOf(d);
      if (!f.dates?.[name]) throw new Error(`"${d.flow}" has no date called "${name}"`);
      if (over(d)) throw new Error(`that run is over: ${d.state}`);
      moment(to, working(f.calendar));
      await lay(run, { id: randomUUID(), at: iso(now()), date: name, to, ...(by ? { by: by.name } : {}) });
      return advance(run);
    },
    async again(run) {
      const d = await load(run);
      if (d.state !== "stuck") throw new Error(`that run is not stuck: ${d.state}`);
      if (d.undo?.paths.length) throw new Error("what it did was undone, so it cannot go on from there; start it again");
      if (d.key !== undefined) { const k = `flow/one/${d.flow}/${short(d.key)}`, had = await store.get(k); if (had && (had.value as { run: string }).run !== run) throw new Error(`another run for ${d.key} was started since`); }
      await lay(run, { id: randomUUID(), at: iso(now()), again: "" });
      return advance(run);
    },
    async move(run) {
      const d = await load(run), to = flowOf(d.flow), v = versionOf(to);
      if (over(d)) return { clash: [`that run is over: ${d.state}`] };
      if (d.version === v) return { run: await shown(d) };
      const no = await misfits(d, await defOf(d), to);
      if (no.length) return { clash: no };
      await store.set(`flow/def/${d.flow}/${v}`, to);
      await lay(run, { id: randomUUID(), at: iso(now()), moveTo: v });
      const r = await advance(run);
      return r.version === v ? { run: r } : { clash: ["it went on meanwhile; look again"] };
    },
    bring,
    held: (thing) => chain(store, thing),
  };
}
