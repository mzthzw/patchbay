// Carries a flow on inside a program that can only do one thing and then stop: a workflow tool, a function that is woken.
// The engine goes as far as it can. What it needs from outside is handed out and remembered by name when it comes back, and
// the engine is run again from the last place where everything stood still; what is remembered is not asked for twice.

/** A store that is only a value, so that it can be put away between two turns. `shared`: keys every run has to see. */
function keptStore(kept, now, watch, shared) {
  const live = (k) => { const v = Object.hasOwn(kept.all, k) ? kept.all[k] : undefined; if (v?.until !== undefined && v.until <= now()) { delete kept.all[k]; return undefined; } return v; };
  return {
    async get(k) { watch(k); if (shared?.has(k)) return shared.get(k); const v = live(k); return v && { value: JSON.parse(v.text), version: v.version }; },
    async set(k, value, options = {}) {
      watch(k);
      if (shared?.has(k)) return shared.set(k, value, options);
      if (options.if !== undefined && (options.if ?? undefined) !== live(k)?.version) return undefined;
      const version = String(++kept.n);
      kept.all[k] = { text: JSON.stringify(value), version, ...(options.keep ? { until: now() + options.keep * 1000 } : {}) };
      return version;
    },
    async delete(k) { watch(k); delete kept.all[k]; },
    async list(prefix) { watch(prefix); if (shared?.has(prefix)) return shared.list(prefix); return Object.keys(kept.all).filter((k) => k.startsWith(prefix) && live(k)).sort(); },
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
  const store = keptStore(kept, () => clock, () => { moves++; }, how.shared?.(outside));
  const keeper = engine.openFlows(flows, { store, now: () => new Date(clock), setting: how.setting, effect: how.effect, do: (steps, scope, key) => how.do(steps[0], scope, key, outside), ...(how.look ? { look: (step, scope, key) => how.look(step, scope, key, outside) } : {}), think: (a) => how.think(a, outside), ...(how.may ? { may: how.may } : {}), ...(how.spent ? { spent: how.spent } : {}), ask: (a) => how.ask(a, outside), hear: (n) => how.hear(n, outside), tell: () => {} });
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

// ---- what a flow asks for, as single things that a place outside can do

/**
 * `own`: { calls: how each is made, by the name of its node; codes; seek: who must be found by a call; groups: who is in them;
 * about: person, front, reply, setting, today, now; fronts: where it can write to people, the usual one as `front`; owner: this run's own mark; secret; page: where questions are answered;
 * before: calls a rule may look back at, made earlier in this run; each: whether everybody who is known gets a question of their own; resume: where this run is woken }.
 */
function flowHow(engine, own) {
  const { about } = own, { setting = {} } = about, brief = (why) => /^[^]*?[.!?](?=\s|$)/.exec(why)?.[0] ?? why, low = (x) => String(x).toLowerCase();
  /** One call with its values, past the rules, through all its pages. */
  const call = async (node, given, scope, key, outside) => {
    const how = own.calls[node], calls = { [node]: how }, tool = { steps: async (_, { call }) => { call(node, () => given); }, last: [node] };
    let s = { key, scope: { input: scope.input ?? {}, person: about.person, today: scope.today ?? about.today, now: scope.now ?? about.now, setting }, answers: {}, sent: {}, notes: [] }, back = [], last;
    for (let n = 1; ; n++) {
      const next = await turn(tool, calls, s, back);
      s = next.state;
      if (next.do === "done") {
        const a = s.answers[node];
        if (a && "got" in a) { if (own.before && !own.before.some((x) => x.key === key)) own.before.push(...(s.done ?? []).map((d) => ({ key, ...d }))); return a.got; }
        const why = brief(a?.why ?? next.out["not done"] ?? "it was not done"), code = last && (last.statusCode ?? statusIn(last));
        if (!a) throw new engine.Refused(why.replace(/^Not done: /, ""));
        if (how.effect !== "read" && (a.unsure || !code || code >= 500)) throw new engine.Unsure(why);
        throw !code || code >= 500 || code === 429 ? new Error(why) : new engine.Refused(why);
      }
      back = await outside(`${key}/${n}`, next.do === "call" ? { do: "call", node, requests: next.requests } : next.do === "check" ? { do: "check", writes: next.writes, steps: scope.steps ?? null, yes: s.yes ?? null, before: [...(own.before ?? []), ...(next.before ?? [])], input: s.scope.input } : next.do === "show" ? { do: "show", of: next.of, got: next.got, input: s.scope.input } : { do: "pause", seconds: next.seconds });
      if (next.do === "call") last = back.at(-1);
    }
  };
  /** Who is meant: a name for people, the key in the settings that says where they are reached, and who they are where that is known. */
  const meant = async (who, key, outside) => {
    const { person } = about;
    if (who === "person") return person?.id ? { label: person.name ?? person.id, to: about.reply?.person, front: about.front, people: [person] } : { key: "keeper", label: "whoever looks after it" };
    if (who.group?.includes("@")) return { key: "found", label: who.group, people: [{ id: low(who.group), name: who.group, email: who.group }] };
    if (who.group) { const all = own.groups[who.group]; return { key: low(who.group), label: who.group, ...(all?.length ? { people: all.map((x) => ({ id: low(x), name: x, ...(x.includes("@") ? { email: x } : {}) })) } : {}) }; }
    const s = own.seek[JSON.stringify(who)];
    if (!s) return { key: "keeper", label: "whoever looks after it" };
    const got = await call(s.node, engine.fill(who.with ?? {}, { person: person ?? {}, setting, today: about.today, now: about.now }), {}, `who ${key}`, outside), ids = [s.field.split(".").reduce((x, k) => x?.[k], got)].flat().filter(Boolean).map(String);
    if (!ids.length) throw new Error(`nobody was found who may say yes: ${who.call} gave no ${s.field}`);
    return { key: "found", label: ids.join(" or "), people: ids.map((x) => ({ id: low(x), name: x, ...(x.includes("@") ? { email: x } : {}) })) };
  };
  const places = (m, front) => {
    if (m.to && own.fronts.includes(m.front)) return [{ front: m.front, to: m.to, one: m.people?.[0] }];
    if (m.front && m.people?.[0]?.email && own.fronts.includes("email")) return [{ front: "email", to: m.people[0].email, one: m.people[0] }];
    if (own.each && m.people?.every((p) => p.email)) return m.people.map((p) => ({ front, to: p.email, one: p }));
    const to = (m.key && setting.asked?.[m.key]) || setting.asked?.keeper;
    if (!to) throw new Error(`the settings do not say where to reach ${m.label} ("asked", "${m.key ?? "keeper"}")`);
    return [{ front, to }];
  };
  const sent = (back) => { const no = back.find((x) => x?.error); if (no) throw new Error(String(no.error?.message ?? no.error)); };
  return {
    setting, effect: (step) => ("call" in step ? own.calls[step.node]?.effect ?? "write" : "read"),
    async do(step, scope, key, outside) {
      if ("code" in step) return { [step.id]: await own.codes[step.code]({ input: scope.input, steps: scope.steps, person: scope.person, failed: scope.failed ?? {}, today: scope.today, now: scope.now ?? about.now, setting, item: scope.item }) };
      return { [step.id]: await call(step.node, engine.fill(step.with ?? {}, scope), scope, key, outside) };
    },
    async think(a, outside) {
      const id = engine.idOf(a.key), t = own.thinks.find((x) => x.id === id && JSON.stringify(x.gives) === JSON.stringify(a.gives)) ?? own.thinks.find((x) => x.id === id);
      const [r = {}] = await outside(`think ${a.key}`, { do: "think", node: t.node, text: `${a.say}\n\nWork this out and give back: ${Object.entries(a.gives).map(([k, f]) => `${k} (${f.about}${f.choices ? `; one of ${f.choices.join(", ")}` : ""}${f.required ? "" : "; empty where it is not known"})`).join(", ")}.` });
      if (r.error) throw new Error(String(r.error.message ?? r.error));
      let got = r.output ?? r.text ?? r;
      if (typeof got === "string") { try { got = JSON.parse(/\{[^]*\}/.exec(got)?.[0] ?? got); } catch { throw new Error("what came back was not in the shape that was asked for"); } }
      const { input, wrong } = fitting(a.gives, Object.fromEntries(Object.keys(a.gives).map((k) => [k, got[k]])));
      if (wrong.length) throw new Error(wrong.join("; "));
      return input;
    },
    async ask(a, outside) {
      const m = await meant(a.who, a.key, outside), all = places(m, own.front).map((p) => {
        const token = engine.sha(`${own.secret}/${a.key}/${p.to}`).slice(0, 48), people = p.one ? [p.one] : m.people;
        return { front: p.front, to: p.to, subject: `${own.title}: ${a.again ? "still waiting for your answer" : "your answer is needed"}`, text: `${a.again ? "Still waiting for an answer.\n\n" : ""}${a.say}\n\nAnswer here: ${own.page}?q=${token}`, key: `question/${token}`, owner: own.owner, value: JSON.stringify({ title: own.title, say: a.say, run: a.run, step: a.step, label: m.label, ...(a.form ? { form: a.form } : {}), ...(people ? { people } : {}), ...(a.not ? { not: a.not } : {}), resume: own.resume, owner: own.owner }) };
      });
      sent(await outside(`ask ${a.key}`, { do: "ask", messages: all }));
      return { who: m.label, ...(m.people ? { ids: m.people.flatMap((p) => [p.id, p.email]).filter(Boolean) } : {}) };
    },
    async hear(n, outside) { const m = await meant(n.who, n.key, outside); sent(await outside(`tell ${n.key}`, { do: "tell", messages: places(m, own.front).map((p) => ({ front: p.front, to: p.to, subject: own.title, text: `${own.title}: ${n.say}` })) })); },
    // Where the books do not say who is in a group, whoever has the link in the question is taken to be of it.
    may: async (_, who) => !(who.group && (who.group.includes("@") || own.groups[who.group]?.length)) && who !== "person",
    ...(own.spent ? { spent: async (run) => own.spent(own.calls, (own.before ?? []).filter((b) => b.key?.startsWith(`${run}/`)), run) } : {}),
    /** Which run has a value, and who holds a thing, is for all runs to see. */
    shared: (outside) => ({
      has: (k) => /^flow\/(one|held)\//.test(k),
      async get(k) { const [row] = (await outside(`find ${k}`, { do: "find", key: k })).filter((r) => r?.key === `kept/${k}`).sort((a, b) => a.id - b.id); if (!row) return undefined; if (k.startsWith("flow/one/") && row.owner !== own.owner) throw Object.assign(new Error("It is under way already."), { name: "Joined", run: JSON.parse(row.value).run }); return { value: JSON.parse(row.value), version: String(row.id) }; },
      async set(k, value, options) {
        const mine = { key: `kept/${k}`, owner: k.startsWith("flow/one/") ? own.owner : "", value: JSON.stringify(value) };
        if (options.if) return options.if;
        const [row] = (await outside(`claim ${k}`, { do: "claim", row: mine })).filter((r) => r?.key === mine.key).sort((a, b) => a.id - b.id);
        return row?.value === mine.value ? String(row.id) : undefined;
      },
      async list(prefix) { return [...new Set((await outside(`list ${prefix}`, { do: "find", key: prefix })).map((r) => r?.key?.slice(5)).filter((k) => k?.startsWith(prefix)))].sort(); },
    }),
  };
}

/** What a run has moved: { amount, currency }. `limits`: the currency of each flow that has one. Where it cannot be told, the currency says so, and the run goes no further. */
function movedIn(limits) {
  return (calls, done, run) => {
    let amount = 0;
    const currency = Object.entries(limits).sort(([a], [b]) => b.length - a.length).find(([flow]) => run.startsWith(`${flow}-`))?.[1] ?? "";
    for (const b of done) {
      const how = Object.values(calls).find((c) => c.kept === b.call);
      if (how?.effect !== "money") continue;
      const a = amountIn(how.coins ?? {}, b.given, currency);
      if (!a || a.unsure) return { amount: 0, currency: "an amount that cannot be told" };
      if (a.currency && a.currency !== currency) return { amount: a.amount, currency: a.currency };
      amount += a.amount;
    }
    return { amount, currency };
  };
}

/**
 * One step of a run, for a place that does one thing and comes back. `was`: { flow, doing, seen, next }, as `flowFirst` began it.
 * Gives { do, state } with, for do: call, check, show, pause, think, ask, tell, find, claim; "look": whether anything came in;
 * "sleep": until; "end": what came of it. `back`: a list of what came back.
 */
async function flowStep(engine, flows, how, own, was, back, now) {
  let { flow, seen, next: due, run } = was;
  const had = was.doing, go = (what, more = {}) => ({ ...more, do: what, state: { flow, seen, run, ...(due ? { next: due } : {}), doing: { do: what, ...(more.name ? { name: more.name } : {}), ...(more.node ? { node: more.node } : {}) } } });
  if (had?.do === "sleep") return go("look");
  if (had?.do === "look") {
    const notes = back.filter((r) => r?.key?.startsWith(`note/${own.owner}/`) && !seen.includes(r.key));
    if (!notes.length && !(due && Date.parse(due) <= now)) return go("sleep", { until: due ?? new Date(now + 30 * 864e5).toISOString() });
    seen = [...seen, ...notes.map((r) => r.key)]; flow = flowGoesOn(flow, now, notes.map((r) => ({ run, ...JSON.parse(r.value) })));
  } else if (had) flow = flowHad(flow, had.name, back, now);
  let next;
  try { next = await flowTurn(engine, flows, how, flow); } catch (e) {
    if (e.name !== "Joined") throw e;
    return go("end", { out: { run: e.run, state: "running", result: "It is under way already, so it was not started a second time." } });
  }
  flow = next.state;
  if (next.ask) return go(next.ask.what.do, { ...next.ask.what, name: next.ask.name });
  run ??= next.said.find((x) => x.run)?.run; due = next.next;
  if (next.live) return go("look");
  const it = next.runs.find((r) => r.id === run) ?? next.runs[0];
  return go("end", { out: { run, state: it?.state, result: it?.state === "done" ? "Done." : `${it?.state === "stopped" ? "Stopped" : "Not finished"}: ${it?.says ?? "nothing says why"}`, steps: (it?.steps ?? []).filter((x) => !x.path?.includes(":items")).map(({ id, state, at, says }) => ({ id, state, at, ...(says ? { says } : {}) })) } });
}
/** How a run begins: `secret` is known to nobody outside. */
function flowFirst(secret, now, flow, input, by) { return { flow: flowBegins(secret, now, [{ do: "start", flow, input, by }]), seen: [] }; }
