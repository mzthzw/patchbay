// Carries a flow on inside a program that can only do one thing and then stop: a workflow tool, a function that is woken.
// The engine goes as far as it can. What it needs from outside is handed out and remembered by name when it comes back, and
// the engine is run again from the last place where everything stood still; what is remembered is not asked for twice.

/** A store that is only a value, so that it can be put away between two turns. */
function keptStore(kept, now, watch) {
  const live = (k) => { const v = Object.hasOwn(kept.all, k) ? kept.all[k] : undefined; if (v?.until !== undefined && v.until <= now()) { delete kept.all[k]; return undefined; } return v; };
  return {
    async get(k) { watch(k); const v = live(k); return v && { value: JSON.parse(v.text), version: v.version }; },
    async set(k, value, options = {}) {
      watch(k);
      if (options.if !== undefined && (options.if ?? undefined) !== live(k)?.version) return undefined;
      const version = String(++kept.n);
      kept.all[k] = { text: JSON.stringify(value), version, ...(options.keep ? { until: now() + options.keep * 1000 } : {}) };
      return version;
    },
    async delete(k) { watch(k); delete kept.all[k]; },
    async list(prefix) { watch(prefix); return Object.keys(kept.all).filter((k) => k.startsWith(prefix) && live(k)).sort(); },
  };
}

/**
 * One turn. `was`: { kept, had, at, todo } as the last one left it. `how` does each kind of thing through `outside(name, what)`,
 * which gives what came back, or never comes back in this turn. Gives { ask: { name, what } } or { still: true, next }.
 */
async function flowTurn(engine, flows, how, was) {
  const kept = JSON.parse(JSON.stringify(was.kept)), said = [], times = {}, open = [];
  let clock = was.at, moves = 0, ids = 0, over = false, broke;
  engine.useIds(() => engine.sha(`${was.seed}/${was.round}/${++ids}`).slice(0, 32));
  const never = new Promise(() => {}), outside = (name, what) => {
    const n = (times[name] = (times[name] ?? 0) + 1), key = n > 1 ? `${name}#${n}` : name, had = was.had[key];
    moves++;
    if (had) { clock = Math.max(clock, had.at); return Promise.resolve(had.got); }
    open.push({ name: key, what });
    return never;
  };
  const store = keptStore(kept, () => clock, () => { moves++; });
  const keeper = engine.openFlows(flows, { store, now: () => new Date(clock), setting: how.setting, effect: how.effect, do: (steps, scope, key) => how.do(steps[0], scope, key, outside), ...(how.look ? { look: (step, scope, key) => how.look(step, scope, key, outside) } : {}), think: (a) => how.think(a, outside), ask: (a) => how.ask(a, outside), hear: (n) => how.hear(n, outside), tell: () => {} });
  const work = (async () => {
    for (const t of was.todo) {
      try {
        if (t.do === "start") said.push({ run: (await keeper.start(t.flow, t.input, t.by)).id });
        else if (t.do === "answer") await keeper.answer(t.run, t.step, { person: t.person, yes: t.yes, form: t.form });
        else if (t.do === "event") await keeper.event(t.platform, t.event, t.body);
        else if (t.do === "date") await keeper.date(t.run, t.name, t.to, t.person);
        else if (t.do === "stop") await keeper.stop(t.run, t.why);
      } catch (e) { if (t.do === "start") throw e; said.push({ ...t, refused: e.message }); }
    }
    await keeper.tick(new Date(clock));
  })().then(() => { over = true; }, (e) => { over = true; broke = e; });
  // It stands still when it has something open and nothing has moved for a while.
  for (let quiet = 0, seen = -1; !over && !(open.length && quiet > 400); quiet++) { await null; if (moves !== seen) { seen = moves; quiet = 0; } if (quiet > 100000) throw new Error("the flow neither goes on nor waits for anything"); }
  if (broke) throw broke;
  if (!over) return { ask: open[0], state: was };
  await work;
  const runs = await keeper.runs(), due = Object.keys(kept.all).filter((k) => k.startsWith("flow/due/")).map((k) => k.split("/")[2]).sort()[0];
  return { still: true, runs, said, ...(due ? { next: due } : {}), live: runs.some((r) => r.state === "running" || r.state === "waiting"), state: { kept, had: {}, at: clock, todo: [], seed: was.seed, round: was.round + 1 } };
}
/** How a flow's state begins. */
function flowBegins(seed, at, todo) { return { kept: { n: 0, all: {} }, had: {}, at, todo, seed, round: 0 }; }
/** Goes on from where it stood still: the time now, and what came in meanwhile. */
function flowGoesOn(state, at, todo = []) { return { ...state, at, todo }; }
/** What came back for what was handed out. */
function flowHad(state, name, got, at) { return { ...state, had: { ...state.had, [name]: { got, at } } }; }
