// The record of a try laid on a path step by step, a test read as the way it should go, and the same case with one thing different.
import type { Blueprint, Test, Turn } from "../blueprint/types.ts";
import type { RunFull, RunStep } from "../server/api.ts";
import { fits } from "../rules/place.ts";
import { holdsHere } from "./holds.ts";
import { around, between, waysFrom, graph, inside, longest, whole, type Graph } from "./graph.ts";
import type { Beat, Known, Line, Path, Play, Station, Taken, WhatIf } from "./types.ts";
import { brief, nameOf, plain } from "./words.ts";

/** The step's own place in the blueprint, where the run kept it. */
type Placed = RunStep & { step?: string };
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Where each value that was sent came from: the last station before that gave the very same. Short and common ones say nothing. */
function origins(sent: unknown, before: { station: string; gives: unknown }[]): Record<string, string> | undefined {
  if (!isObject(sent)) return undefined; const out: Record<string, string> = {}, telling = (v: unknown) => (typeof v === "string" && v.length > 2) || (typeof v === "number" && Math.abs(v) > 9);
  const has = (v: unknown, x: unknown, deep = 0): boolean => v === x || (deep < 6 && (Array.isArray(v) ? v.slice(0, 200).some((y) => has(y, x, deep + 1)) : isObject(v) && Object.values(v).some((y) => has(y, x, deep + 1))));
  for (const [k, v] of Object.entries(sent)) { const x = Array.isArray(v) && v.length === 1 ? v[0] : v; if (!telling(x)) continue; const from = before.findLast((b) => has(b.gives, x)); if (from) out[k] = from.station; }
  return Object.keys(out).length ? out : undefined;
}
const starts = (p: Path) => p.stations.filter((s) => s.kind === "start");
function startOf(p: Path, on: string, more: { platform?: string | undefined; says?: string | undefined } = {}): Station | undefined {
  const all = starts(p).filter((s) => s.on === on); return all.find((s) => more.platform && s.platform === more.platform && (!more.says || s.says === more.says)) ?? all.find((s) => more.says && s.says === more.says) ?? all[0];
}

// ---- a try, from its record

/** Which station a step of a run was at, nearest to where the run was. */
function find(p: Path, g: Graph, s: Placed, now: string | undefined, tool: string | undefined): Station | undefined {
  if (s.step) { const own = g.by.get(s.step) ?? p.stations.find((x) => x.at === s.step); if (own) return own; }
  let all: Station[] = [];
  switch (s.kind) {
    case "person": all = p.stations.filter((x) => x.kind === "start" && x.on === "message"); break;
    case "agent": all = p.stations.filter((x) => x.kind === "answer"); break;
    case "think": all = p.stations.filter((x) => x.kind === "think" || x.kind === "agent"); break;
    case "tool": all = p.stations.filter((x) => x.at === `tools.${s.tool}` || x.id === `flows.${s.tool}` || x.at === `team.members.${s.tool?.replace(/^ask_/, "").replaceAll("_", "-")}`); break;
    case "call": { const same = p.stations.filter((x) => x.call !== undefined && s.call !== undefined && (x.call === s.call || x.call.slice(x.call.indexOf(".")) === s.call.slice(s.call.indexOf(".")))); all = tool ? same.filter((x) => x.id === tool || inside(g, x.id, tool)) : same; if (!all.length) all = same; if (!all.length && s.call) all = p.stations.filter((x) => x.at.startsWith("reach.") && x.platform === s.call!.split(".")[0]); break; }
    case "yes": { const rule = s.rulings?.find((r) => r.outcome === "asked")?.rule, asks = p.stations.filter((x) => x.kind === "ask"); all = asks.filter((x) => rule && x.id.endsWith(`rule.${rule}`)); if (!all.length) all = asks.filter((x) => tool && (x.id.startsWith(`${tool}.`) || inside(g, x.id, tool))); if (!all.length) all = asks; break; }
    case "look up": all = p.stations.filter((x) => x.kind === "look up"); break;
    case "hand over": all = p.stations.filter((x) => x.kind === "hand over"); break;
    default: return undefined;
  }
  if (all.length < 2 || !now) return all[0];
  const to = waysFrom(g, now); let best = all[0], least = Infinity; for (const x of all) { const w = to(x.id); const n = w ? w.length : 1e3; if (n < least) { least = n; best = x; } } return best;
}
/** Which way out of a station fits how it ended there. */
const leaving = (state: Beat["state"], ask: boolean) => (l: Line): boolean => state === "failed" ? l.kind === "failed" || l.kind === "empty" : state === "refused" ? l.kind === (ask ? "no" : "refused") : state === "done" ? !["failed", "refused", "no", "late"].includes(l.kind) : true;

export function play(p: Path, run: RunFull): Play {
  const g = graph(p), beats: Beat[] = [], gave: { station: string; gives: unknown }[] = [], t0 = Date.parse(run.began), at = (iso: string) => Math.max(0, Date.parse(iso) - t0); let lost = 0, tool: string | undefined;
  const go = (id: string, more: Omit<Beat, "station" | "lines">) => {
    const last = beats.at(-1); let lines: string[] = [];
    if (last && last.station !== id) { const s = g.by.get(last.station), way = between(g, last.station, id, leaving(last.state, s?.kind === "ask")) ?? between(g, last.station, id); lines = (way ?? []).map((l) => l.id); }
    beats.push({ station: id, lines, ...more });
  };
  const first = run.steps[0]; if (first?.kind !== "person" || run.start.on !== "message") { const s = startOf(p, run.start.on === "test" ? "message" : run.start.on, { platform: run.start.platform, says: run.start.says }) ?? starts(p)[0]; if (s) go(s.id, { at: 0, ms: 0, state: "done", says: run.start.says }); }
  for (const [i, s] of (run.steps as Placed[]).entries()) {
    if (s.kind === "error" || s.kind === "rule") { const last = beats.at(-1); if (last) { if (s.kind === "error" || s.state === "refused") last.state = s.kind === "error" ? "failed" : "refused"; if (s.says) last.says = s.says; } continue; }
    const x = find(p, g, s, beats.at(-1)?.station, s.in || s.kind === "call" ? tool : undefined); if (!x) { lost++; continue; }
    if (s.kind === "tool") tool = x.id; else if (s.kind === "think" || s.kind === "agent" || s.kind === "person") tool = undefined;
    const next = run.steps[i + 1], state: Beat["state"] = s.kind === "yes" ? s.asked?.answer === "no" ? "refused" : s.asked?.answer === "waiting" ? "asking" : s.asked?.answer === "too late" ? "failed" : "done" : s.state ?? "done", from = origins(s.send, gave.filter((v) => v.station !== x.id));
    // A tool of one call is one station: the call says more than the tool did.
    const last = beats.at(-1); if (last && last.station === x.id && (s.kind === "call" || s.kind === "tool") && last.step !== undefined) { Object.assign(last, { ms: Math.max(last.ms, s.ms ?? 0), state, ...(s.send !== undefined ? { takes: s.send } : {}), ...(s.got !== undefined ? { gives: s.got } : {}), ...(from ? { from } : {}) }); if (s.got !== undefined) gave.push({ station: x.id, gives: s.got }); continue; }
    go(x.id, { at: at(s.at), ms: s.ms ?? (next ? Math.max(0, at(next.at) - at(s.at)) : 0), state, ...(s.says ? { says: s.says } : {}), ...(s.send !== undefined ? { takes: s.send } : {}), ...(s.got !== undefined ? { gives: s.got } : {}), ...(from ? { from } : {}), step: s.id });
    if (s.got !== undefined) gave.push({ station: x.id, gives: s.got });
  }
  const last = beats.at(-1), over = run.ended ? at(run.ended) : last ? last.at + last.ms : 0;
  if (last && run.state !== "running" && run.state !== "waiting") {
    const ends = p.stations.filter((s) => s.kind === "end"), fails = run.state === "failed" || run.state === "stopped"; let best: { id: string; way: Line[] } | undefined;
    for (const e of ends) { const way = between(g, last.station, e.id, fails ? undefined : leaving(last.state, g.by.get(last.station)?.kind === "ask")); if (way && (fails ? way.some((l) => l.kind === "failed" || l.kind === "refused" || l.kind === "late" || l.kind === "no") : !e.bad) && (!best || way.length < best.way.length)) best = { id: e.id, way }; }
    if (best) beats.push({ station: best.id, lines: best.way.map((l) => l.id), at: over, ms: 0, state: fails ? "failed" : "done", says: run.says });
  } else if (last && run.state === "running") last.state = "running"; else if (last && run.state === "waiting") last.state = "asking";
  return { run: run.id, says: run.title, beats, lost, ...(run.version && p.revision && run.version !== p.revision ? { version: run.version } : {}) };
}

// ---- a test, read as the way it should go

interface Case { answer(id: string): "yes" | "no" | "nobody"; platform(id: string, call?: string): "is down" | "is slow" | "finds nothing" | "says no" | undefined; /** Calls it expects to be made, and those that must not be. */ hope: string[]; shun: string[]; /** They want a person. */ person: boolean; /** What it is told at the start. */ told: Record<string, unknown> }
const PACE = 700;
function caseOf(g: Graph, t: Test, w?: WhatIf): Case {
  const all = t.approve === "no" || (isObject(t.approve) && !t.approve.yes) ? "no" : t.approve === "wait" ? "nobody" : "yes", empty = new Set(Object.entries(t.given ?? {}).filter(([, v]) => Array.isArray(v) && !v.length).map(([k]) => k.split(".")[0]!));
  const then = t.then ?? [], shun = then.flatMap((e) => "never" in e ? [e.never] : "refused" in e ? [e.refused] : []);
  const own = w && "station" in w ? new Set(whole(g, w.station).map((s) => s.id)) : undefined;
  return {
    hope: then.flatMap((e) => "calls" in e ? [e.calls] : []), shun, person: !(t.script ?? []).some((x) => "use" in x) && then.some((e) => "answer" in e && /\bhands? (?:it )?over\b/i.test(e.answer)), told: isObject(t.event) ? t.event : {},
    answer: (id) => own?.has(id) && w && "answer" in w ? w.answer : all,
    platform: (id, call) => { if (w && "platform" in w && w.platform === id) return w.does; const bad = t.weather?.find((x) => x.platform === id && (!x.call || (call && fits(x.call, call)))); if (bad) return bad.does === "is slow" ? "is slow" : bad.does === "is down" ? "is down" : bad.does === "says no" ? "says no" : undefined; return empty.has(id) ? "finds nothing" : undefined; },
  };
}

/** Follows the way from a start as a case would have it. What the model picks is as the test says; at a fork nothing decides, the way with the most work on it. */
function follow(p: Path, from: string, c: Case, plan: { use: string; with?: Record<string, unknown> }[], says: { first?: string | undefined; last?: string | undefined }, wants = false): Beat[] {
  const g = graph(p), beats: Beat[] = [], left = [...plan], made = (s: Station) => p.stations.length && c.answer(s.id); let id: string | undefined = from, lines: string[] = [], t = 0, no = false, none = false, ended = false, handed = false;
  let now: Record<string, unknown> = c.told; const hope = [...c.hope];
  /** At a fork that nothing decides: towards the next call the test expects. */
  const towards = (id: string, open: Line[]) => { if (!hope.length) return undefined; const to = waysFrom(g, id, (l) => open.includes(l)); for (const h of hope) { let way: Line[] | undefined; for (const s of p.stations) if (s.call && s.id !== id && fits(h, s.call)) { const q = to(s.id); if (q?.length && !q.some((l) => l.free) && (!way || q.length < way.length)) way = q; } if (way) return way[0]; } return undefined; }; const seen = new Map<string, number>(), given = new Map<string, unknown>(), best = longest(g, from);
  const rank = (x: string) => { const i = best.indexOf(x); return i < 0 ? 0 : 1; };
  for (let n = 0; id && n < 400; n++) {
    const s: Station | undefined = g.by.get(id); if (!s) break; const outs: Line[] = g.out.get(id) ?? [], been = seen.get(id) ?? 0; seen.set(id, been + 1);
    const pick = (...kinds: Line["kind"][]) => outs.find((l) => kinds.includes(l.kind)); let state: Beat["state"] = "done", next: Line | undefined, ms = PACE;
    const weather = s.platform ? c.platform(s.platform, s.call) : undefined; if (weather === "is slow") ms = PACE * 4;
    if (s.call) { const i = hope.findIndex((h) => fits(h, s.call!)); if (i >= 0) hope.splice(i, 1); }
    if (s.kind === "end") ended = true;
    else if (s.kind === "ask") { const a = made(s); if (a === "no") { state = "refused"; no = true; next = pick("no"); if (next) ended = false; } else if (a === "nobody") { state = "asking"; ms = PACE * 3; next = pick("late"); } next ??= pick("usual"); if (a === "no" && !pick("no")) state = "done"; }
    else if (s.call && (weather === "is down" || weather === "says no")) { state = "failed"; next = weather === "says no" ? pick("refused") ?? pick("failed") : pick("failed"); }
    else if (s.call && s.effect === "read" && weather === "finds nothing") { none = true; next = pick("empty"); if (next?.to === "think") none = false; }
    else if (s.call && !no && pick("refused") && c.shun.some((x) => fits(x, s.call!))) { state = "refused"; next = pick("refused"); }
    else if (s.kind === "choose") next = no && pick("no") ? pick("no") : none && pick("empty") ? pick("empty") : undefined;
    if (!next && s.kind !== "end") {
      const usable = outs.filter((l) => !["no", "late", "failed", "empty", "refused", "handed"].includes(l.kind));
      if (s.kind === "think" && outs.some((l) => l.free) && (s.id === "think" || s.id === from)) {
        // The model's own choice, as the test has it. After a no, a failure or nothing found it says so.
        let to: Line[] | undefined; if (c.person && !handed) next = pick("handed"); const troubled = beats.some((b) => b.state === "failed" || b.state === "refused" || (b.state === "asking" && b.station !== id)) || none;
        while (!next && left.length && !to && !troubled && !handed) { const u = left.shift()!, t = p.stations.find((x) => x.at === `tools.${u.use}` && x.in === s.id) ?? p.stations.find((x) => x.id === `flows.${u.use}`) ?? p.stations.find((x) => x.in === s.id && (x.base !== undefined && u.use === "look_up" || (x.platform !== undefined && x.at.startsWith("reach.") && u.use === "make_call"))); if (!t) continue; given.set(t.id, u.with); now = u.with ?? {}; to = between(g, s.id, t.id, (l) => !!l.free); }
        if (to?.[0]) { next = to[0]; const own = to; if (own.length > 1) { /* somebody is asked on the way: walked one by one */ } }
        // What it has sent out once and got back it does not send out again.
        const fresh = usable.filter((l) => !seen.has(l.to)); next ??= usable.find((l) => !l.free && l.to === "answer") ?? fresh.find((l) => !l.free && l.kind === "usual") ?? usable.find((l) => !l.free && l.kind === "usual") ?? usable.find((l) => l.kind === "usual");
      } else if (s.kind === "each") next = been ? usable.find((l) => l.when !== "for each") : usable.find((l) => l.when === "for each") ?? usable[0];
      else if (s.kind === "together" && !s.id.endsWith(".join")) {
        // Side by side: each line of work is shown, begun at the same moment.
        const began = t + ms, ends: number[] = []; beats.push({ station: id, lines, at: t, ms, state });
        for (const l of usable.filter((x) => inside(g, x.to, s.id) && !x.to.endsWith(".join"))) { let at = began, prev = l; for (const x of longest(g, l.to, (y) => !inside(g, y, s.id) || y.endsWith(".join"))) { const w = beats.at(-1), way = x === l.to ? [l] : between(g, w!.station, x) ?? []; beats.push({ station: x, lines: way.map((y) => y.id), at, ms: PACE, state: "done" }); at += PACE; prev = way.at(-1) ?? prev; } ends.push(at); }
        t = Math.max(began, ...ends); const join = `${s.id}.join`, w = g.by.has(join) ? between(g, beats.at(-1)!.station, join) : undefined; lines = (w ?? []).map((l) => l.id); id = g.by.has(join) ? join : usable.find((l) => !inside(g, l.to, s.id))?.to; continue;
      } else { const open = usable.filter((l) => !l.free), told = open.find((l) => holdsHere(l.if, now) === true), shut = open.filter((l) => holdsHere(l.if, now) === false);
        // What the values decide; else, where the test speaks of being asked, whoever is asked; else the way with the most on it.
        next = told ?? (open.length > 1 ? towards(s.id, open.filter((l) => !shut.includes(l))) : undefined) ?? (wants && open.length > 1 ? open.find((l) => !shut.includes(l) && g.by.get(l.to)?.kind === "ask") : undefined) ?? (open.length > shut.length ? open.filter((l) => !shut.includes(l)) : open).toSorted((a, b) => rank(b.to) - rank(a.to) || (a.kind === "usual" ? 0 : 1) - (b.kind === "usual" ? 0 : 1) || (seen.get(a.to) ?? 0) - (seen.get(b.to) ?? 0))[0] ?? usable[0]; }
    }
    const say = n === 0 ? says.first : s.kind === "answer" ? says.last : undefined; beats.push({ station: id, lines, at: t, ms: s.kind === "end" ? 0 : ms, state, ...(say ? { says: say } : {}), ...(given.has(id) ? { takes: given.get(id) } : {}) });
    if (ended || !next) break; if (next.kind === "handed") handed = true; t += ms; lines = [next.id]; id = next.to;
  }
  return beats;
}

const said = (t: Test) => (t.say ?? []).map((x) => typeof x === "string" ? x : x.say);
/** The way a test should go, before it has been run: from what its script has the model do, else from the calls it expects. */
export function planned(p: Path, t: Test, w?: WhatIf): Play {
  const g = graph(p), all = starts(p), stopped = (t.approve !== undefined && t.approve !== "yes") || (t.then ?? []).some((e) => "asks" in e || "refused" in e || ("answer" in e && /^says why not/.test(e.answer))), calls = (t.then ?? []).flatMap((e) => "calls" in e ? [e.calls] : "never" in e && stopped ? [e.never] : "refused" in e ? [e.refused] : []);
  // The same start as a trial takes: the first that waits for something, or the first that begins by itself.
  const outer = all.filter((s) => s.on !== "message" && s.on !== "agent"), HEARS = ["event", "webhook", "email", "file"], own = outer.find((s) => HEARS.includes(s.on ?? "") === (t.event !== undefined));
  const s = t.say?.length ? startOf(p, "message") ?? all[0] : own ?? outer[0] ?? all[0], turns = (t.script ?? []) as Turn[];
  const uses = turns.flatMap((x) => "use" in x ? [{ use: x.use, ...(x.with ? { with: x.with } : {}) }] : []);
  // Without a script, the tools that make the calls it expects, in the order it names them.
  const byCalls = uses.length ? uses : calls.flatMap((c) => { const x = p.stations.find((y) => y.call && !y.id.startsWith("flows.") && (fits(c, y.call) || fits(y.call, c))), t = x && [x.id, ...around(g, x.id)].map((i) => g.by.get(i)!).find((y) => /^tools\.[^.]+$/.test(y.at)); return t ? [{ use: t.at.slice(6) }] : []; }).filter((x, i, l) => l.findIndex((y) => y.use === x.use) === i);
  const last = turns.findLast((x) => "say" in x) as { say: string } | undefined; if (!s) return { test: t.name, planned: true, says: t.name, beats: [], lost: 0 };
  const beats = follow(p, s.id, caseOf(g, t, w), byCalls, { first: said(t)[0], last: last?.say }, (t.approve !== undefined && t.approve !== "yes") || (t.then ?? []).some((e) => "asks" in e) || (w !== undefined && "answer" in w));
  if (w) for (const b of beats) { const x = g.by.get(b.station); if (("station" in w && (b.station === w.station || inside(g, b.station, w.station)) && x?.kind === "ask") || ("platform" in w && x?.platform === w.platform)) b.made = "station" in w ? { yes: "They say yes", no: "They say no", nobody: "Nobody answers" }[w.answer] : `${w.platform} ${w.does}`; }
  const lost = uses.filter((u) => !p.stations.some((x) => x.at === `tools.${u.use}` || x.id === `flows.${u.use}`)).length;
  return { test: t.name, planned: true, says: t.name, beats, lost };
}

// ---- what if

/** The same test with one thing different, to be run on the practice platforms. */
export function whatIf(b: Blueprint, t: Test, w: WhatIf, known: Known = {}): Test {
  const out = structuredClone(t);
  if ("station" in w) { out.approve = w.answer === "nobody" ? "wait" : w.answer; out.name = `${t.name}, and ${{ yes: "they say yes", no: "they say no", nobody: "nobody answers" }[w.answer]}`; }
  else if ("platform" in w) {
    const name = nameOf(w.platform, known); out.name = `${t.name}, and ${name} ${w.does}`;
    if (w.does === "finds nothing") { const kinds = new Set(Object.entries(known.calls ?? {}).filter(([id, c]) => id.startsWith(`${w.platform}.`) && c.effect === "read" && c.record).map(([, c]) => `${w.platform}.${c.record}`)); out.given = { ...out.given }; for (const k of [...kinds, ...Object.keys(out.given).filter((x) => x.startsWith(`${w.platform}.`))]) out.given[k] = []; }
    else out.weather = [...(out.weather ?? []).filter((x) => x.platform !== w.platform), { platform: w.platform, does: w.does }];
  } else {
    // A value by its name: in what the model gives, in the event, or in the records it starts with.
    let set = 0; const name = plain(w.value.split(".").at(-1)!), put = (v: unknown): unknown => Array.isArray(v) ? v.map(put) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => plain(k) === name && !isObject(x) ? (set++, [k, w.is]) : [k, put(x)])) : v;
    out.name = `${t.name}, and ${name} is ${String(w.is)}`; if (out.script) out.script = put(out.script) as Turn[]; if (out.event !== undefined) out.event = put(out.event); if (out.given) out.given = put(out.given) as NonNullable<Test["given"]>;
    if (!set && out.say?.length) { const now = String(w.is); out.say = out.say.map((s, i) => i ? s : typeof s === "string" ? `${s} (${name}: ${now})` : { ...s, say: `${s.say} (${name}: ${now})` }); }
  }
  void b; return out;
}

/** Values that make a condition so, or not so: only where it is plain what they are. */
function values(source: string | undefined, want: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {}, m = (source ?? "").match(/^\s*(?:input\.)?(\w+)\s*(==|!=|<=|>=|<|>)\s*(?:"([^"]*)"|'([^']*)'|(-?\d+(?:\.\d+)?)|(true|false))(?:\s+[A-Z]{3})?\s*$/); if (!m) return out;
  const op = want ? m[2]! : ({ "==": "!=", "!=": "==", "<": ">=", ">=": "<", ">": "<=", "<=": ">" } as Record<string, string>)[m[2]!]!, n = m[5] === undefined ? undefined : Number(m[5]), s = m[3] ?? m[4];
  out[m[1]!] = n !== undefined ? op === ">" ? n + Math.max(1, Math.round(Math.abs(n) * .2)) : op === "<" || op === "!=" ? n - Math.max(1, Math.round(Math.abs(n) * .2)) : n : s !== undefined ? op === "==" ? s : "something else" : (m[6] === "true") === (op === "=="); return out;
}
/** A test that goes a way nothing has gone yet, or nothing where no test can make it happen: read back by `planned`, it goes that way. */
export function testFor(p: Path, lineId: string, b: Blueprint, known: Known = {}): Test | undefined {
  const g = graph(p), l = g.line.get(lineId); if (!l) return undefined; const from = g.by.get(l.from)!, to = g.by.get(l.to)!, near = [from, ...around(g, from.id).map((x) => g.by.get(x)!)], goes = (t: Test) => planned(p, t).beats.some((x) => x.lines.includes(lineId));
  const tool = [...near, to, ...around(g, to.id).map((x) => g.by.get(x)!)].find((s) => /^(?:tools|flows)\.[^.]+$/.test(s.at) || s.id.startsWith("reach.")), named = tool && /^(?:tools|flows)\./.test(tool.at) ? tool.at.slice(6) : undefined, flow = named && tool!.at.startsWith("flows.") ? b.flows?.find((x) => x.id === named) : undefined, t = flow ? { name: flow.id, use: flow.about || flow.title, input: flow.input } : named ? b.tools?.find((x) => x.name === named) : undefined;
  // The nearest tests there are that come by here, then plain ones: said to it, or begun as it begins by itself.
  const talks = p.stations.some((s) => s.kind === "start" && s.on === "message"), own = p.stations.filter((s) => s.kind === "start" && s.on !== "message" && s.on !== "agent"), here = (b.tests ?? []).filter((x) => planned(p, x).beats.some((y) => y.station === from.id)).slice(0, 4), set = values(l.if, true);
  const script = t ? [{ use: t.name, with: { ...Object.fromEntries(Object.entries(t.input ?? {}).filter(([, f]) => f.required).map(([k, f]) => [k, f.choices?.[0] ?? (f.type === "number" || f.type === "whole" ? 100 : f.type === "date" ? "2026-06-20" : f.type === "yes/no" ? true : f.type === "list" ? ["example"] : "example")])), ...set } }, { say: "That is done." }] : undefined;
  const plain_: Test[] = [...(talks ? [{ name: "", say: [t ? brief(t.use, 80) : b.job ?? b.title], ...(script ? { script } : {}), then: [] }] : []), ...(own.some((s) => ["event", "webhook", "email", "file"].includes(s.on ?? "")) ? [{ name: "", event: { ...set }, then: [] }] : []), ...(own.some((s) => !["event", "webhook", "email", "file"].includes(s.on ?? "")) ? [{ name: "", then: [] }] : [])];
  const bases: Test[] = [...here.map((x) => structuredClone(x)), ...(script ? here.filter((x) => x.say?.length && !x.script).map((x) => ({ ...structuredClone(x), script })) : []), ...plain_];
  const title = from.title.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()), wants = near.concat(g.out.get(from.id)!.map((x) => g.by.get(x.to)!)).find((s) => s.call && s.effect !== "read")?.call, call = from.call ?? (from.kind === "ask" ? wants : undefined), system = from.platform ? known.platforms?.[from.platform] ?? from.platform : "";
  // What must come of it: the calls on from here, nearest first, where the way itself has none.
  const on = [to, ...longest(g, to.id).map((x) => g.by.get(x)!)].find((s) => s.call)?.call;
  const make = (base: Test): Test[] => {
    const as = (name: string, more: Partial<Test> = {}): Test => ({ ...base, name, ...more });
    switch (l.kind) {
      case "no": return [as(`They say no: ${title}`, { approve: "no", then: [{ asks: true }, ...(call ? [{ never: call }] : [])] })];
      case "late": return from.kind === "ask" || from.kind === "wait" ? [as(`Nobody answers: ${title}`, { approve: "wait", then: [...(from.kind === "ask" ? [{ asks: true as const }] : []), ...(call ? [{ never: call }] : []), ...(from.kind === "ask" ? [] : [{ answer: "says that nobody answered" }])] })] : [];
      case "failed": return from.platform ? [as(`${system} is down: ${title}`, { weather: [{ platform: from.platform, does: "is down", ...(from.call ? { call: from.call } : {}) }], then: [{ answer: "says it could not be done, and why" }] }), as(`${system} says no: ${title}`, { weather: [{ platform: from.platform, does: "says no", ...(from.call ? { call: from.call } : {}) }], then: [{ answer: "says it could not be done, and why" }] })] : [];
      case "empty": { const kind = from.platform && from.call ? known.calls?.[from.call]?.record : undefined; return kind ? [as(`Nothing is found: ${title}`, { given: { ...base.given, [`${from.platform}.${kind}`]: [] }, then: [...(call ? [{ calls: call }] : []), { answer: "says that nothing was found" }] })] : []; }
      case "refused": return [as(`Not allowed: ${title}`, { then: [...(call ? [{ never: call }] : []), { answer: `says why not: ${l.when ?? "a rule stops it"}` }] })];
      case "handed": return talks ? [{ name: "They ask for a person", say: ["Can I speak to a person, please?"], script: [], then: [{ answer: "hands over, and says to whom" }] }] : [];
      default: { const name = l.when ? `${brief(l.when, 40)}: ${title}`.replace(/^./, (x) => x.toUpperCase()) : `Goes from ${title} to ${to.title}`, { approve: _, ...open } = base; return [{ ...open, name, then: to.call ?? on ? [{ calls: (to.call ?? on)! }] : from.call ? [{ calls: from.call }] : base.then.length ? base.then : [{ answer: `gets to "${to.title}"` }] }, ...(base.then.length ? [as(name)] : []), ...(to.kind === "ask" ? [as(name, { then: [{ asks: true }] })] : [])]; }
    }
  };
  for (const x of bases) for (const y of make(x)) if (goes(y)) return y; return undefined;
}

// ---- all that has been tried

const middle = (all: number[], share = .5) => { if (!all.length) return 0; const s = all.toSorted((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * share))]!; };
/** Tries laid over a path. Only a test makes a way tried for good: a case typed in once is gone tomorrow. `tests`: the ways they go count, run or not, and are in no other number. */
export function taken(p: Path, all: RunFull[], tests: Test[] = []): Taken {
  const runs = all.filter((r) => r.on !== "live"), times = new Map<string, number[]>(), out: Taken = { tries: runs.length, since: runs.reduce((a, r) => !a || r.began < a ? r.began : a, ""), stations: {}, lines: {}, never: [] }, tried = new Set<string>(), g = graph(p);
  for (const r of runs) {
    const x = play(p, r), at = new Set<string>(), by = new Set<string>(), think = p.stations.find((s) => s.kind === "think");
    for (const b of x.beats) { for (const id of [b.station, ...around(g, b.station)]) if (!at.has(id)) { at.add(id); (out.stations[id] ??= { tries: 0, ms: { middle: 0, slow: 0 }, failed: 0 }).tries++; } const s = out.stations[b.station]!; if (b.state === "failed") s.failed++; if (b.ms) (times.get(b.station) ?? times.set(b.station, []).get(b.station)!).push(b.ms); for (const l of b.lines) by.add(l); }
    for (const l of by) { out.lines[l] = (out.lines[l] ?? 0) + 1; if (r.start.on === "test") tried.add(l); } if (r.tokens && think && out.stations[think.id]) { const s = out.stations[think.id]!; s.tokens = (s.tokens ?? 0) + r.tokens.in + r.tokens.out; }
  }
  for (const [id, all] of times) out.stations[id]!.ms = { middle: middle(all), slow: middle(all, .9) };
  for (const t of tests) for (const b of planned(p, t).beats) for (const l of b.lines) tried.add(l);
  out.never = p.lines.filter((l) => !tried.has(l.id)).map((l) => l.id); return out;
}
