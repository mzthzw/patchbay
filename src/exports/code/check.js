// Takes the calls a tool is about to make past the rules, and asks once for all of them. Like `turn` in steps.js it does one
// thing at a time and says what it needs next, so it can run where a program may not wait: between two nodes of a workflow.

/**
 * `rules`: { money: how amounts are read, where anything turns on one (money.js); books, the agent's own limits first; calls: for each its title, platform, record, effect, go ("yes" or "ask"), says and from; people: how to find who must say yes, where a platform knows; agree: what the settings add to a yes: { two, notOwn, standIn, within, next, clock: for counting working days where no book has one } }.
 * `was`: { writes, yes, scope, conversation, now, before }. `back`: what came of the last thing asked for.
 * Gives { do, state } with, for "read": key and the call with its request; "count": keys; "reader": the rules it is to read; "ask": ask; "yes": writes, yes, count; "stop": tell.
 */
function check(rules, was, back) {
  const { books, calls } = rules;
  const s = { got: {}, counts: {}, readings: {}, ...was }, { person, today, setting, input } = s.scope, had = s.doing;
  delete s.doing;
  const go = (what, more) => ({ do: what, ...more, state: { ...s, doing: { do: what, ...more } } });
  const stop = (tell) => ({ do: "stop", tell, state: s });

  // Who may have answered, as far as that is known. One name is a person; a group is known here by its name only.
  const { agree = {} } = rules, own = [person?.id, person?.email].filter(Boolean).map((x) => String(x).toLowerCase()), from = (n) => (n.mine ? own : n.ids ?? [n.key]).map((x) => x.toLowerCase()), meet = (a, b) => a.some((x) => b.includes(x));
  const standsIn = () => { const v = String(agree.standIn?.(s.scope) ?? "").trim(); return v ? { group: v } : undefined; };
  /** Nobody agrees to what they asked for themselves: somebody else named with them does, or whoever stands in. */
  const another = (n) => {
    if (!n.notOwn || n.look !== undefined || !meet(from(n), own)) return n;
    const ids = (n.ids ?? []).filter((x) => !own.includes(x.toLowerCase())), who = standsIn(), next = who && needOf(rules, who, person);
    if (!n.mine && ids.length) return { ...n, ids, label: ids.join(" or ") };
    const { ids: _, mine: __, ...rest } = n;
    return next && !meet(from(next), own) ? { ...rest, ...next } : undefined;
  };
  const alone = () => stop(`It was not done: ${person?.name ?? "whoever began it"} asked for it, and may not say yes to it as well. Nobody else is named who may. Whoever looks after this agent can name them.`);
  const same = (label) => stop(`It was not done: two people have to say yes to it, and ${label} would be asked for both. Who answers is not told apart here. Whoever looks after this agent can name somebody else as the second.`);

  if (had?.do === "read") { const r = answer(calls[had.call], back[0] ?? { error: "no answer" }, person); s.got = { ...s.got, [had.key]: "why" in r ? { unread: r.why } : { is: r.got } }; }
  if (had?.do === "count") s.counts = { ...s.counts, ...Object.fromEntries(had.keys.map((k) => [k, Number(back.find((b) => b?.key === k)?.n ?? 0)])) };
  if (had?.do === "reader") s.readings = { ...s.readings, [had.at]: heardFrom(back[0], had.check.rules) };
  if (had?.do === "ask") {
    const said = back[0] ?? {}, { ask } = had;
    if (said.late && ask.late?.do === "ask") s.needs = [...[ask.late.who].flat(3).map((who) => ({ ...needOf(rules, who, person), rules: ask.rules, ...(ask.pair ? { pair: true } : {}), ...(ask.notOwn ? { notOwn: true } : {}), ...(ask.not ? { not: ask.not } : {}) })), ...s.needs.slice(1)];
    else if (said.late) return stop(`Not done: ${ask.label} did not answer in time. Say so.`);
    else if (!said.yes) return stop(`Not done: ${ask.mine ? "the person" : ask.label} said no.${said.note ? ` They wrote: "${said.note}".` : ""} Do not do it, and do not ask again unless they want something else.`);
    else {
      const by = said.by ?? (ask.mine ? person : { id: ask.key, name: ask.label });
      s.yes = { by: [...(s.yes?.by ?? []), ...ask.rules.map((r) => ({ rule: r.rule, by, at: new Date(s.now).toISOString() }))], writes: s.writes.map((w) => ({ at: w.at, given: w.shown ?? w.given, open: w.open, asks: w.asks ?? [] })) };
      if (ask.pair) s.did = [...(s.did ?? []), ...from(ask)];
      s.needs = s.needs.slice(1);
    }
  }
  // Everybody who was found to have to say yes is asked, one after the other, before the rules are gone through again.
  if (s.needs?.length) return asking();

  const out = [], needs = [], add = new Map(), counts = {};
  for (const w of s.writes) {
    // What is said to a person, and the start of a piece of work, go past the rules too: they are no call, and have no setting of their own.
    const talks = w.answer !== undefined || w.start, call = talks ? { title: w.start ? "The start" : "The answer", go: "yes" } : calls[w.call], earlier = s.before ?? [];
    const go_ = w.over ? rules.money.over(calls, { ...w, given: sending(w.given, call.send).given }, earlier) : w.go ?? call.go;
    if (w.open || (!talks && /⟦[^⟧]*⟧/.test(JSON.stringify(w.given)))) { out.push({ ...w, later: true }); if (w.open || go_ !== "ask") continue; }
    const shown = s.yes?.writes.find((x) => x.at === w.at && !x.open), stands = !!shown && fits(shown.given, w.given), yes = stands ? s.yes.by : [], before = stands ? shown.asks : [];
    let given = w.given, asks = [], say = [], hide = [], free = false;
    if (!out.some((x) => x.at === w.at)) {
      const cut = sending(given, call.send);
      if (cut.wrong.length) return stop(`"${call.title}" was not done: ${cut.wrong.join(", ")} may not be sent.`);
      given = cut.given;
      const on = w.start ? { start: true } : talks ? { answer: w.answer } : { call: call.id, platform: call.platform, record: call.record, effect: call.effect };
      // The agent's own limits are heard first, and then the rule books, which see what those have set.
      for (const [n, some] of [books.filter((b) => b.own), books.filter((b) => !b.own)].entries()) {
        if (!some.length) continue;
        const v = judge(some, { on, fields: given, person: person ?? { id: "", name: "nobody" }, conversation: s.conversation, today, now: s.now, setting, before: s.before ?? [], got: s.got, counts: Object.fromEntries(Object.entries(s.counts).map(([k, x]) => [k, x + (counts[k] ?? 0)])), readings: s.readings[`${w.at}/${n}`] ?? {}, yes, roots: { input, steps: s.scope.steps }, ...(rules.money?.coin && !talks ? { coin: rules.money.coin(call, given, earlier) } : {}) });
        if (v.go === "read") {
          const keys = v.read.filter((r) => r.count).map((r) => r.key);
          if (keys.length) return go("count", { keys });
          const [r] = v.read;
          try { return go("read", { key: r.key, call: r.call, request: request(calls[r.call], r.with, r.key) }); } catch (e) { if (!(e instanceof Failed)) throw e; s.got = { ...s.got, [r.key]: { unread: e.message } }; return check(rules, s, []); }
        }
        if (v.go === "check") return go("reader", { at: `${w.at}/${n}`, check: v.check });
        if (v.go === "stop") return stop(v.tell);
        if (talks && v.go === "ask") return stop(`Somebody has to agree to ${w.start ? "a start" : "an answer"} like this first: ${v.ask.map((a) => a.says).join("; ")}.${w.start ? "" : " Say that instead."}`);
        if (v.set) given = merged(given, v.set);
        asks.push(...(v.ask ?? [])); say.push(...(v.say ?? [])); hide.push(...(v.hide ?? []));
        if (v.free) free = true;
        for (const c of v.count ?? []) { counts[c.key] = plus(counts[c.key] ?? 0, c.n); add.set(c.key, counts[c.key]); }
      }
      if (rules.money?.moving && call.effect === "money") {
        const m = rules.money.moving(call, given, earlier, today);
        if (m.tell) return stop(m.tell);
        if (m.count) {
          const { key, n, most, passed } = m.count;
          if (s.counts[key] === undefined) return go("count", { keys: [key] });
          const moved = plus(s.counts[key], counts[key] ?? 0);
          if (moved + n > most + 1e-9) return stop(passed(moved).tell);
          counts[key] = plus(counts[key] ?? 0, n); add.set(key, counts[key]);
        }
      }
      out.push({ at: w.at, of: JSON.stringify(w.given), given, ...(say.length ? { say } : {}), ...(hide.length ? { hide } : {}) });
    }
    // Its own asking, where no rule asks. What a rule had somebody agree to is not asked about a second time.
    if (go_ === "ask" && !(free && (w.level ?? call.level) === "rules") && !asks.length && !before.length) asks = [{ rule: `setting:${w.from ?? call.from}`, says: w.says ?? call.says, who: rules.approver ?? "person" }];
    const money = !talks && call.effect === "money", blank = w.open || /⟦[^⟧]*⟧/.test(JSON.stringify(w.given)), two = money && !blank && !before.includes(TWO) ? rules.money?.two?.(call, given, earlier) : undefined, notOwn = money && !!agree.notOwn && own.length > 0;
    const asked = (all) => [...yes.filter((y) => before.includes(y.rule)).map((y) => ({ key: String(y.by?.id ?? y.by), label: y.by?.name ?? y.by?.id })), ...all.flatMap((a) => [a.who].flat(3)).map((who) => another({ ...needOf(rules, who, person), ...(notOwn ? { notOwn } : {}) }))];
    if (money && !blank && rules.money?.twice) {
      const key = `twice/${keyFor(JSON.stringify([w.call, rules.money.twice.same(given)]))}`;
      if (s.counts[key] === undefined) return go("count", { keys: [key] });
      const again = before.includes(AGAIN) ? undefined : rules.money.twice.went(s.counts[key], s.now), [first, ...rest] = asks;
      if (again) asks = [first ? { ...first, says: `${first.says.replace(/[.]?$/, ".")} ${again}` } : { rule: AGAIN, says: again, who: rules.approver ?? "person" }, ...rest];
      // Kept in the same table as what is counted: the time it goes out, in place of the one before.
      add.set(key, s.now - s.counts[key]);
    }
    if (two) {
      if (!asks.length && !before.length) asks = [{ rule: "setting:approvals", says: two, who: rules.approver ?? "person" }];
      let all = asked(asks); if (all.includes(undefined)) return alone();
      const apart = () => all.some((a, i) => all.slice(i + 1).some((b) => !meet(from(a), from(b)))), who = String(agree.two?.(s.scope) ?? "").trim() ? { group: String(agree.two(s.scope)).trim() } : standsIn();
      if (!apart()) {
        if (!who) return stop(`"${call.title}" was not done: ${two[0].toLowerCase()}${two.slice(1)}. Nobody is named as the second. Whoever looks after this agent can name them.`);
        asks = [...asks, { rule: TWO, says: two, who }]; all = asked(asks);
        if (all.includes(undefined)) return alone();
        if (!apart()) return same(all.at(-1).label);
      }
    }
    for (const a of asks) for (const who of [a.who].flat(3)) {
      const n = another({ ...needOf(rules, who, person), ...(notOwn ? { notOwn } : {}), ...(two ? { pair: true } : {}) }); if (!n) return alone();
      const old = needs.find((x) => x.key === n.key);
      if (!old) needs.push({ ...n, rules: [{ rule: a.rule, says: a.says }], ...(a.not?.length ? { not: a.not } : {}), ...(a.within ?? agree.within ? { within: a.within ?? agree.within } : {}), ...(a.late ? { late: a.late } : agree.next && standsIn() ? { late: { do: "ask", who: standsIn() } } : {}) });
      else { if (n.pair) old.pair = true; if (n.notOwn) old.notOwn = true; if (!old.rules.some((r) => r.rule === a.rule)) old.rules.push({ rule: a.rule, says: a.says }); if (a.not) old.not = [...new Set([...(old.not ?? []), ...a.not])]; if (a.within && !old.within) { old.within = a.within; if (a.late) old.late = a.late; } }
    }
    w.shown = given; w.asks = [...before, ...asks.map((a) => a.rule)];
  }
  if (needs.length) { s.needs = needs; s.did = []; return asking(); }
  return { do: "yes", writes: out.filter((w) => !w.later), yes: s.yes, count: [...add].map(([key, n]) => ({ key, n: plus(s.counts[key] ?? 0, n) })), state: s };

  /** The next to be asked, by name: who that is may have to be looked up first. */
  function asking() {
    let [ask] = s.needs;
    if (ask.look !== undefined) {
      const how = rules.people[ask.look], key = `who/${ask.look}`, found = s.got[key];
      if (!found) return go("read", { key, call: how.call, request: request(calls[how.call], how.with({ person, setting, today }), key) });
      const ids = found.is === undefined ? [] : [how.field.split(".").reduce((v, k) => (Array.isArray(v) ? (/^\d+$/.test(k) ? v[Number(k)] : v.map((x) => x?.[k])) : v?.[k]), found.is)].flat(3).filter((x) => !nothing(x)).map(String);
      if (!ids.length) return stop(found.unread ? `It was not done: who has to say yes to it could not be looked up (${found.unread}).` : "It was not done: somebody has to say yes to it, and the platform does not say who.");
      Object.assign(ask, { ids, label: ids.join(" or ") }); delete ask.look;
    }
    ask = another(ask); if (!ask) return alone();
    if (ask.pair && s.did?.length && from(ask).every((x) => s.did.includes(x))) return same(ask.label);
    s.needs = [ask, ...s.needs.slice(1)];
    return go("ask", { ask: { ...ask, asker: person?.name, text: question(s.writes.map((w) => (rules.money?.written && w.call ? { ...w, shown: rules.money.written(calls[w.call], w.shown ?? w.given ?? {}, s.before ?? []) } : w)), calls, ask), ...(ask.within ? { until: untilWhen(ask.within, s.now, books.find((b) => !b.own && b.dated) ?? books[0] ?? agree.clock) } : {}) } });
  }
}

/** The rule a second yes is written down under. */
const TWO = "setting:approvals.two";
/** And the one for the same money a second time. */
const AGAIN = "guards.twice";
const keyOfWho = (who) => (typeof who === "string" ? who : JSON.stringify(who));
/** Who is asked, as a name for people and a key for the settings that say where to reach them. */
function needOf(rules, who, person) {
  if (who === "person") return person?.id ? { key: "person", label: person.name ?? person.id, mine: true } : { key: "keeper", label: "whoever looks after it" };
  if (who.group) return who.group.includes("@") ? { key: who.group.toLowerCase(), label: who.group, ids: [who.group.toLowerCase()] } : { key: who.group.toLowerCase(), label: who.group };
  return { key: keyOfWho(who), label: "somebody who may", look: Object.keys(rules.people).find((k) => rules.people[k].who === keyOfWho(who)) };
}
/** What somebody is asked, with every value that would be sent. */
function question(writes, calls, ask) {
  const show = (v) => (typeof v === "string" ? v : Array.isArray(v) || (v && typeof v === "object") ? Object.entries(v).map(([k, x]) => (Array.isArray(v) ? show(x) : `${k}: ${show(x)}`)).join(", ") : String(v)), cut = (t) => (t.length > 600 ? `${t.slice(0, 597)}...` : t);
  const one = (w) => [`*${calls[w.call].title}* (${calls[w.call].platform})${w.open ? ", if what comes back calls for it" : ""}`, ...Object.entries(w.shown ?? w.given ?? {}).map(([k, v]) => `  ${k}: ${cut(show(v))}`)].join("\n");
  const some = writes.slice(0, 12).map(one), why = ask.rules.filter((r) => !r.rule.startsWith("setting:")).map((r) => `${r.rule}: ${r.says}`);
  return [ask.mine ? `Shall I do this?` : `${ask.asker ?? "The agent"} asks for your yes.`, ...some, ...(writes.length > 12 ? [`and ${writes.length - 12} more like these`] : []), ...why].join("\n\n");
}
/** The moment by which somebody must have answered. Working days and hours are those of the rule book. */
function untilWhen(within, now, book) {
  const m = /^(\d+(?:\.\d+)?)\s*(working day|working hour|minute|hour|day|week|month)s?$/.exec(String(within).trim());
  return m ? new Date(addTo({ book }, now, span(Number(m[1]), m[2]))).toISOString() : undefined;
}
/** What the second reader said of each rule. One it did not speak of was not kept, as far as anybody knows. */
function heardFrom(said, rules) {
  let all = said?.rules ?? said?.text ?? said;
  if (typeof all === "string") { try { all = JSON.parse(/\[[\s\S]*\]|\{[\s\S]*\}/.exec(all)?.[0] ?? "[]"); } catch { all = []; } }
  const list = [all?.rules ?? all].flat();
  return Object.fromEntries(rules.map((r) => { const x = list.find((y) => y?.id === r.id); return [r.id, x && ["kept", "broken"].includes(x.found) ? { found: x.found, why: String(x.why ?? "") } : { found: "unsure", why: "the second reader gave no answer to it" }]; }));
}
/** What is sent, with what is fixed put in, and what may not be sent named. */
function sending(given, send) {
  if (!send) return { given, wrong: [] };
  const low = (x) => x.toLowerCase(), hits = (list, path) => list.some((x) => (x.includes(".") ? low(x) === low(path.join(".")) : low(x) === low(path.at(-1) ?? ""))), wrong = [], fixed = Object.keys(send.fixed ?? {});
  const walk = (v, path, fine) => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, path, fine));
    if (typeof v !== "object" || v === null) { if (!fine) wrong.push(path.join(".")); return; }
    for (const [k, x] of Object.entries(v)) { const p = [...path, k]; if (hits(fixed, p)) continue; if (send.never && hits(send.never, p)) wrong.push(p.join(".")); else walk(x, p, fine || hits(send.only ?? [], p)); }
  };
  const set = (into, [head, ...rest], value) => { if (Array.isArray(into)) return into.map((x) => set(x, [head, ...rest], value)); const base = typeof into === "object" && into !== null ? into : {}, k = Object.keys(base).find((x) => low(x) === low(head)) ?? head; return { ...base, [k]: rest.length ? set(base[k], rest, value) : value }; };
  walk(given, [], !send.only);
  return { given: Object.entries(send.fixed ?? {}).reduce((out, [path, v]) => set(out, path.split("."), v), given), wrong: [...new Set(wrong)] };
}
function merged(a, b) {
  const out = copyOf(a);
  for (const [k, v] of Object.entries(b)) putAt(out, Object.hasOwn(out, k) ? [k] : k.split("."), v);
  return out;
}
