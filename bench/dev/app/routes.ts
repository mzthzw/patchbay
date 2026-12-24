// The stand-in for the screens outside one agent: home, connections, runs, what waits, the library and settings.
//   PATCHBAY_COMPANY=14 node dev/server.ts   the company has 14 more agents, up to 21, and work goes on all day
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Effect, Operation } from "../../../src/catalogue/types.ts";
import type { AgentRow, Event, HandedOver, Home, Logo, Missed, Need, PlatformRow, RunFull, RunRow, RunStep, Settings, Parts, Waiting } from "../../../src/server/api.ts";
import type { House } from "../../../src/options/types.ts";
import type { Where } from "../../../src/guide/types.ts";
import { DAY, HOUR, ME, MIN, PEOPLE, STATE, company, handedOf, iso, runOf, seeded, waitingOf } from "./world.ts";

type Body<T> = T extends unknown ? Omit<T, "n" | "at"> : never;
interface Held { blueprint: Blueprint; revision: number; changed: number; written?: string; tests?: { passed: number; of: number } }
interface World {
  agents: Map<string, Held>; asRow: (h: Held) => AgentRow; chaser: Blueprint;
  platform: (id: string) => PlatformRow | undefined; calls: (id: string) => Operation[];
  fronts: () => { id: string; name: string; logo: Logo }[]; next: (name: string) => Where; workers: () => Parts["workers"];
  tell: (e: Body<Event>) => void;
}
interface Ask { path: string; q: URLSearchParams; method: string; body: any; send: (body: unknown, status?: number) => void }

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export function app(w: World) {
  const T0 = Date.now(), r = seeded(20261224), effects = seeded(77); let asked = 0;
  company(w.chaser, Number(process.env.PATCHBAY_COMPANY ?? 0)).forEach((b, i) => w.agents.set(b.name, { blueprint: b, revision: 1 + i % 7, changed: T0 - (i + 2) * 31 * HOUR, written: `out/${b.name}`, tests: { passed: i % 9 === 4 ? 2 : 3, of: 3 } }));

  // A month of runs, fewer at the weekend, newest last.
  const runs: RunFull[] = [], many = () => [...w.agents.values()].filter((h) => h.blueprint.platforms.length); const version = (h: Held) => String(h.revision);
  for (const h of many()) { const per = h.blueprint.name === "invoice-chaser" ? 1 : 1 + r() * 2.5; for (let d = 30; d >= 0; d--) { const day = new Date(T0 - d * DAY).getUTCDay(); for (let k = 0; k < per * (day % 6 ? 1 : .3); k++) { if (r() > .8) continue; const at = T0 - d * DAY - (h.blueprint.name === "invoice-chaser" ? new Date(T0).getUTCHours() * HOUR - 8.5 * HOUR : r() * 9 * HOUR); if (at < T0 - 4 * MIN) runs.push(runOf(h.blueprint, at, w.calls, r, version(h))); } } }
  runs.sort((a, b) => a.began < b.began ? -1 : 1);
  const waits = waitingOf(T0).filter((x) => w.agents.has(x.agent)), handed = handedOf(T0);
  const missed: Missed[] = [{ agent: "new-starters", start: 0, says: "Weekdays at 07:00", due: iso(T0 - 5 * HOUR), last: iso(T0 - 29 * HOUR), why: "Nothing was running at 07:00" }];
  const states = new Map<string, "practice" | "waiting" | "connected" | "broken">(); const stateOf = (id: string) => states.get(id) ?? STATE[id]?.state ?? "connected";
  const strip = ({ steps: _, flow: __, changed: ___, ...row }: RunFull): RunRow => row;

  // What goes along each cable, kept so that it does not change from one look to the next.
  const along = new Map<string, Partial<Record<Effect, number>>>();
  const goes = (b: Blueprint, id: string) => { const own = b.tools.flatMap((t) => t.steps).flatMap((s) => "call" in s && s.call.startsWith(`${id}.`) ? [s.call] : []); if (own.length) { const all = w.calls(id), out: Partial<Record<Effect, number>> = {}; for (const c of new Set(own)) { const e = all.find((o) => o.id === c)?.effect ?? "read"; out[e] = (out[e] ?? 0) + 1; } return out; } const key = `${b.name}>${id}`; let out = along.get(key); if (!out) { out = { read: 1 + Math.floor(effects() * 5) }; if (effects() < .6) out[(["send", "create", "change"] as const)[Math.floor(effects() * 3)]!] = 1 + Math.floor(effects() * 2); along.set(key, out); } return out; };

  function needs(): Need[] {
    const out: Need[] = waits.map((x) => ({ kind: "yes", waiting: x.id, says: x.says, since: x.since, open: `/waiting/${x.id}`, agents: [x.agent] }));
    for (const h of handed) out.push({ kind: "handed", handed: h.id, says: `${h.who}: ${h.about}`, since: h.since, open: `/waiting/${h.id}`, agents: [h.agent] });
    for (const id of new Set(many().flatMap((h) => h.blueprint.platforms.map((p) => p.id)))) if (stateOf(id) === "broken") out.push({ kind: "sign-in", platform: id, says: STATE[id]?.says ?? "The sign-in has ended.", since: iso(T0 - 26 * HOUR), open: `/connections/${id}`, agents: many().filter((h) => h.blueprint.platforms.some((p) => p.id === id)).map((h) => h.blueprint.name) });
    for (const h of w.agents.values()) { const next = !h.written && h.blueprint.platforms.length ? w.next(h.blueprint.name).next : undefined; if (next) out.push({ kind: "question", ask: next.id, says: next.ask, since: iso(h.changed), open: `/a/${h.blueprint.name}`, agents: [h.blueprint.name] }); }
    const day = runs.filter((x) => x.state === "failed" && Date.parse(x.began) > Date.now() - 1.5 * DAY).slice(-2); for (const x of day) out.push({ kind: "failed", run: x.id, says: x.says, since: x.ended!, open: `/runs/${x.id}`, agents: [x.agent] });
    for (const m of missed) if (w.agents.has(m.agent)) out.push({ kind: "missed", missed: m, says: `${m.says} did not come`, since: m.due, open: `/a/${m.agent}`, agents: [m.agent] });
    return out.sort((a, b) => a.since < b.since ? 1 : -1);
  }
  function home(): Home {
    const all = many(), ids = [...new Set(all.flatMap((h) => h.blueprint.platforms.map((p) => p.id)))], fronts = w.fronts(), week = runs.filter((x) => Date.parse(x.began) > Date.now() - 7 * DAY), of = (id: string, front?: boolean) => all.filter((h) => (front ? h.blueprint.fronts : h.blueprint.platforms).some((p) => p.id === id)).map((h) => h.blueprint.name);
    return {
      platforms: ids.flatMap((id) => { const p = w.platform(id); return p ? [{ id, name: p.name, logo: p.logo, agents: of(id), state: stateOf(id), ...(stateOf(id) === "practice" ? {} : { to: "live" as const, account: "Tarnbrook Joinery" }) }] : []; }),
      agents: all.map((h) => { const last = runs.findLast((x) => x.agent === h.blueprint.name); return { ...w.asRow(h), live: runs.filter((x) => x.agent === h.blueprint.name && x.state === "running").length, ...(last ? { last: strip(last) } : {}), ...(h.tests ? { tests: { ...h.tests, at: iso(h.changed) } } : {}) }; }),
      fronts: [...new Set(all.flatMap((h) => h.blueprint.fronts.map((f) => f.id)))].flatMap((id) => { const f = fronts.find((x) => x.id === id); return f ? [{ id, name: f.name, logo: f.logo, agents: of(id, true) }] : []; }),
      wires: all.flatMap((h) => [...h.blueprint.platforms.map((p) => ({ agent: h.blueprint.name, platform: p.id, effects: goes(h.blueprint, p.id) })), ...h.blueprint.fronts.map((f) => ({ agent: h.blueprint.name, front: f.id, effects: {} }))]),
      live: runs.filter((x) => x.state === "running").map(strip), needs: needs(),
      week: { runs: week.length, failed: week.filter((x) => x.state === "failed").length, empty: week.filter((x) => x.state === "empty").length, missed: missed.length, calls: week.reduce((n, x) => n + x.calls, 0), writes: week.reduce((n, x) => n + x.writes, 0), tokens: week.reduce((n, x) => n + (x.tokens ? x.tokens.in + x.tokens.out : 0), 0) },
    };
  }

  const house: House = { patchbay: 1, name: "tarnbrook", title: "Tarnbrook Joinery", set: { "people.zone": "Europe/London", "money.currency": "GBP" }, fixed: [] };
  const settings = (): Settings => ({ house, options: [], people: PEOPLE, groups: [...new Set(PEOPLE.flatMap((p) => p.groups))].map((id) => ({ id, about: "", people: PEOPLE.filter((p) => p.groups.includes(id)).length })), models: [{ through: "anthropic", state: "ready", says: "Signed in as this machine" }, { through: "bedrock", state: "not looked" }, { through: "foundry", state: "not signed in" }], workers: w.workers(), spend: [] });

  // Work through the day, told as it happens while somebody looks.
  let playing = 0;
  async function play(h: Held) {
    playing++; const whole = runOf(h.blueprint, Date.now(), w.calls, r, version(h)), { ended: _, ...rest } = whole, now: RunFull = { ...rest, state: "running", says: whole.start.says, calls: 0, writes: 0, asked: 0, steps: [], changed: [] }; runs.push(now); w.tell({ type: "ran", agent: now.agent, run: strip(now) });
    for (const s of whole.steps) {
      if (s.kind === "yes") continue; const step: RunStep = { ...s, at: iso(Date.now()), state: s.kind === "call" ? "running" : s.state ?? "done" }; now.steps.push(step); if (s.kind === "call") { now.calls++; if (s.effect !== "read") now.writes++; } w.tell({ type: "ran", agent: now.agent, run: strip(now), step });
      await wait(Math.min(1500, 500 + (s.ms ?? 300) * .6)); if (s.kind === "call") { step.state = s.state ?? "done"; w.tell({ type: "ran", agent: now.agent, run: strip(now), step: { ...step } }); }
    }
    now.state = whole.state; now.says = whole.says; now.ended = iso(Date.now()); now.changed = whole.changed; w.tell({ type: "ran", agent: now.agent, run: strip(now) }); playing--;
  }
  setInterval(() => { if (Date.now() - asked > 15 * MIN || playing > 2 || r() > .5) return; const all = many().filter((h) => h.written || h.blueprint.name === "invoice-chaser"); void play(all[Math.floor(r() * all.length)]!); }, 2600).unref();

  return async ({ path, q, method, body, send }: Ask): Promise<boolean> => {
    if (path === "/api/home") { asked = Date.now(); send(home()); return true; }
    if (path === "/api/settings") { send(settings()); return true; }
    if (path === "/api/me") { send({ id: ME.id, name: ME.name, owner: true, may: { "*": "change" } }); return true; }
    if (path === "/api/missed") { send(missed); return true; }
    if (path === "/api/waiting") { const only = q.get("agent"), kind = q.get("kind"); send([...waits, ...handed.filter((h) => h.state !== "closed")].filter((x) => (!only || x.agent === only) && (!kind || x.kind === kind)).sort((a, b) => a.since < b.since ? -1 : 1)); return true; }
    const one = path.match(/^\/api\/waiting\/([^/]+)$/);
    if (one) {
      const x: Waiting | HandedOver | undefined = waits.find((x) => x.id === one[1]) ?? handed.find((x) => x.id === one[1]); if (!x) { send({ error: "Somebody else has already answered this." }, 404); return true; } if (method === "GET") { send(x); return true; }
      await wait(260);
      if (x.kind === "yes") { waits.splice(waits.indexOf(x), 1); w.tell({ type: "waiting", agent: x.agent, waiting: x, state: body.yes ? "yes" : "no" }); if (body.yes) { const h = w.agents.get(x.agent); if (h) void play(h); } send({ waiting: null }); return true; }
      const now = iso(Date.now()); if (body.take) { x.state = "taken"; x.taken = { by: ME.id, name: ME.name, at: now }; } else if (body.say) { x.said.push({ by: "colleague", name: ME.name, at: now, text: String(body.say) }); if (x.drafts) for (const d of x.drafts) if (d.text === body.say) d.sent = now; } else if (body.back !== undefined) { x.state = "given back"; if (body.back) x.note = String(body.back); } else if (body.close !== undefined) { x.state = "closed"; x.closed = { at: now, by: ME.name, ...(body.close ? { says: String(body.close) } : {}) }; }
      w.tell({ type: "handed", agent: x.agent, handed: structuredClone(x) }); const over = x.state === "given back" || x.state === "closed"; if (over) handed.splice(handed.indexOf(x), 1); send({ waiting: over ? null : x }); return true;
    }
    if (path === "/api/runs") {
      asked = Date.now(); const is = (k: string, v: string | undefined) => { const want = q.get(k); return !want || want.split(",").includes(v ?? ""); }, words = (q.get("q") ?? "").toLowerCase().split(/\s+/).filter(Boolean), before = q.get("before"), limit = Number(q.get("limit") ?? 60);
      const all = runs.filter((x) => is("agent", x.agent) && is("state", x.state) && is("on", x.on) && (!q.get("platform") || x.steps.some((s) => s.platform === q.get("platform"))) && (!before || x.began < before) && words.every((k) => `${x.title} ${x.says} ${x.start.says} ${x.person ?? ""} ${x.id}`.toLowerCase().includes(k))).reverse();
      const page = all.slice(0, limit); send({ runs: page.map(strip), ...(all.length > limit ? { more: page.at(-1)!.began } : {}) }); return true;
    }
    const run = path.match(/^\/api\/runs\/([^/]+)(?:\/(stop))?$/); if (run) { const x = runs.find((x) => x.id === run[1]); if (!x) { send({ error: "No such run. It may have been taken out." }, 404); return true; } if (method === "DELETE") { runs.splice(runs.indexOf(x), 1); send({}); return true; } send(x); return true; }
    return false;
  };
}
