// Judges one call, or one answer, against the rule books it stands under. Nothing here waits or looks anything up: what it
// still needs is given back in `read`, and it is asked again once that is there. Order: what a rule sets, then every other
// rule over the changed call; a rule that is beaten falls away; then one that stops, or cannot be worked out, stops it;
// then what must be done first, limits, and who must say yes.

/**
 * `moment`: { on: { call, platform, record, effect } | { tool } | { answer } | { start: true }, fields, person, conversation, setting, before, today, now,
 *   coin: how an amount of the call is read, see coinOf in money.js; got: answers to what was asked for in `read`, by key; counts: what a limit has used, by key; readings: the second reader's, by rule; yes: who said yes to what }.
 * Gives { go: "yes" | "ask" | "stop" } with tell, ask, set, hide, say and count; or { go: "read", read } or { go: "check", check } where something is needed first.
 */
function judge(books, moment) {
  const m = { before: [], got: {}, counts: {}, readings: {}, yes: [], ...moment }, { on } = m, place = "answer" in on ? { answer: true } : on, at = new Date(m.now).toISOString();
  const s = { m, place, books, fields: "answer" in on ? { text: on.answer, ...m.fields } : m.fields, known: new Map(), read: new Map() };
  const rulings = [], stops = [], tells = [], asks = [], counts = [], hide = new Set();
  const rule = (a, outcome, why = a.why, unclearToo) => rulings.push({ rule: a.r.id, book: a.book.name, says: a.r.says, on: placeName(place), outcome, saw: a.saw, at, ...(place.effect ? { effect: place.effect } : {}), ...(a.r.from ? { from: a.r.from } : {}), ...(why ? { why } : {}), ...(unclearToo ? { unclear: true } : {}) });
  const cannot = (a, why) => { stops.push(`${a.r.id} could not be worked out, so this was not done: ${why}. The rule: ${a.r.says}`); rule(a, "stopped", why, true); };
  const heard = (list) => { const { stand, beaten } = standing(list); for (const b of beaten) rule(b.one, "beaten", `${b.by.r.id} comes first here`); return stand; };
  const wait = () => ({ go: "read", read: [...s.read.values()] });
  let changed, free = false, looked = 0;
  try {
    const rules = books.flatMap((book) => book.rules.filter((r) => r.on.some((o) => watches(o, place)) && !(r.event && place.start && m.fields.event === undefined)).map((r) => ({ r, book })));
    looked = rules.length;

    // What is set comes first, so that every other rule sees the call as it will be sent.
    const setters = rules.filter((x) => x.r.then?.do === "set");
    if (setters.length) {
      const all = settle(setters, s), to = new Map();
      if (s.read.size) return wait();
      for (const a of heard(all)) {
        const { field: name, to: make } = a.r.then;
        if (unclear(a.state)) { cannot(a, a.state.why); continue; }
        const v = make(a.c);
        if (unclear(v)) { cannot(a, v.why); continue; }
        const had = to.get(name);
        if (had && JSON.stringify(had.v) !== JSON.stringify(v)) { cannot(a, `${had.a.r.id} sets ${name} to ${say(had.v)} and this sets it to ${say(v)}`); continue; }
        to.set(name, { v, a });
        const was = valueAt(s.fields, name);
        if (JSON.stringify(was) !== JSON.stringify(v)) rule(a, "changed", `${name} was ${say(was)} and is now ${say(v)}`);
      }
      if (to.size) {
        const next = copyOf(s.fields);
        for (const [path, { v }] of to) putAt(next, path.split("."), v);
        changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(s.fields[k])));
        s.fields = next; s.known.clear();
      }
    }

    const all = settle(rules.filter((x) => x.r.then?.do !== "set"), s);
    if (s.read.size) return wait();

    const ask = (a, who, not, more, why) => {
      const w = whoFor(a.c, who);
      if (unclear(w)) return cannot(a, w.why);
      const barred = (nothing(not) ? [] : [not].flat()).map(String), said = m.yes.filter((y) => y.rule === a.r.id || y.rule === `${a.book.name}/${a.r.id}`);
      const good = said.filter((y) => !barred.some((b) => b === y.by.id || (y.by.email && b.toLowerCase() === y.by.email.toLowerCase())));
      if (new Set(good.map((y) => y.by.id)).size >= (Array.isArray(w) ? w.length : 1)) return rule(a, "allowed", `${good.map((y) => y.by.name || y.by.id).join(" and ")} said yes`);
      if (said.length > good.length) a.saw["not allowed to say yes"] = barred.join(", ");
      asks.push({ rule: a.r.id, says: a.r.says, who: w, ...(more.within ? { within: more.within } : {}), ...(more.late ? { late: more.late } : {}), ...(barred.length ? { not: barred } : {}) });
      rule(a, "asked", why);
    };
    const acts = {
      stop: (a, t) => { stops.push(`${t.tell} (${a.r.id})`); rule(a, "stopped"); },
      allow: (a) => { if (!a.book.layer) free = true; rule(a, "allowed"); },
      hide: (a, t) => { for (const f of t.fields) hide.add(f); rule(a, "hidden"); },
      only: (a, t) => rule(a, "allowed", `of ${t.list}, only those with ${t.asks}`),
      say: (a, t) => { tells.push(t.text); rule(a, "told"); },
      need: (a, t) => {
        const v = doneFirst(a, t, s);
        if (unclear(v)) return cannot(a, v.why);
        if (v) return rule(a, "allowed", `${t.call} was done first`);
        stops.push(`${t.tell} (${a.r.id})`);
        rule(a, "stopped", `${t.call} has not been done${t.that ? `, or its answer does not show that ${t.asks}` : ""}`);
      },
      ask: (a, t) => { const not = t.not?.(a.c); if (unclear(not) && not.kind !== "missing") cannot(a, not.why); else ask(a, t.who, unclear(not) ? undefined : not, t); },
      look: (a, t) => {
        const { rows, got } = rowsOf(a.c, t.table);
        if (unclear(got)) return cannot(a, got.why);
        const where = `${rows.map((r) => `row ${r + 1}`).join(", ") || "no row"} of ${t.table}`;
        let did = false;
        for (const row of [got].flat()) {
          if (!nothing(row.stop)) { stops.push(`${row.stop} (${a.r.id})`); rule(a, "stopped", where); did = true; }
          const who = whoIn(row.ask);
          if (who) { ask(a, who, undefined, {}, where); did = true; }
          if (!nothing(row.say)) { tells.push(String(row.say)); rule(a, "told", where); did = true; }
          if (row.allow === true) { if (!a.book.layer) free = true; rule(a, "allowed", where); did = true; }
        }
        if (!did) rule(a, "allowed", where);
      },
      limit: (a, t) => {
        const n = limited(a, t, s);
        if (unclear(n)) return cannot(a, n.why);
        if (n.ok) { counts.push(n.count); return rule(a, "allowed", n.why); }
        stops.push(`${n.why} (${a.r.id}: ${a.r.says})`);
        rule(a, "stopped", n.why);
      },
    };
    const act = (list) => {
      for (const a of heard(list)) {
        const t = a.r.then;
        // Hiding too much does no harm; a rule on hiding that cannot be worked out hides.
        if (unclear(a.state) && t?.do === "hide") { for (const f of t.fields) hide.add(f); rule(a, "hidden", `${a.state.why}, so it was hidden`); continue; }
        if (unclear(a.state)) { cannot(a, a.state.why); continue; }
        a.c.saw = a.saw;
        if (acts[t?.do]) acts[t.do](a, t); else cannot(a, "it does not say what happens");
        a.c.saw = undefined;
      }
    };

    act(all.filter((a) => a.r.held !== "read" || unclear(a.state)));
    if (s.read.size) return wait();
    // A rule that is only a sentence is read by a second model, which sees the rule and what is about to be sent.
    const toRead = all.filter((a) => a.r.held === "read" && !unclear(a.state));
    if (toRead.length && !stops.length) {
      if (toRead.some((a) => !Object.hasOwn(m.readings, a.r.id))) return { go: "check", check: { rules: toRead.map((a) => ({ id: a.r.id, says: a.r.says, ...(a.r.quote ? { quote: a.r.quote } : {}) })), about: "answer" in on ? { answer: on.answer } : { call: placeName(place), fields: s.fields }, ...("answer" in on && m.before.length ? { from: m.before.map((b) => ({ call: b.call, got: b.got })) } : {}) } };
      const broken = [];
      for (const a of toRead) {
        const f = m.readings[a.r.id];
        if (f.found === "kept") continue;
        a.why = f.why;
        if (f.found === "broken") broken.push(a); else cannot(a, f.why);
      }
      act(broken);
      if (s.read.size) return wait();
    }

    if ("answer" in on) {
      // Hidden values and what must be said are put right in the answer itself.
      let text = String(s.fields.text ?? on.answer);
      for (const v of hiddenValues([...hide], m.before)) text = text.split(v).join("(not shown)");
      const add = tells.filter((t) => !text.includes(t));
      if (add.length) text = `${text}\n\n${add.join("\n\n")}`;
      if (text !== on.answer) changed = { ...changed, text };
    }
  } catch (e) {
    stops.push(`The rules could not be worked through, so this was not done: ${e.message}`);
  }
  const go = stops.length ? "stop" : asks.length ? "ask" : "yes";
  return {
    go, rulings, looked,
    ...(stops.length ? { tell: told(stops) } : {}), ...(go === "ask" ? { ask: asks } : {}), ...(changed && Object.keys(changed).length ? { set: changed } : {}),
    ...(hide.size ? { hide: [...hide] } : {}), ...(tells.length ? { say: tells } : {}), ...(free && go === "yes" ? { free } : {}), ...(counts.length && go !== "stop" ? { count: counts } : {}),
  };
}

function placeName(p) { return p.answer ? "answer" : p.start ? "start" : p.tool ?? p.call; }

/** Plain data again, not the same object. */
function copyOf(v) { return Array.isArray(v) ? v.map(copyOf) : typeof v === "object" && v !== null ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, copyOf(x)])) : v; }

/**
 * What came back, as this person may see it: { got, left: how many of a list were left out, hid: names of fields taken out }.
 * A rule that cannot be worked out hides.
 */
function shownTo(books, moment, answer) {
  const m = { before: [], got: {}, ...moment }, s = { m, place: m.on, books, fields: m.fields, known: new Map(), read: new Map() };
  const out = { got: copyOf(answer), left: 0, hid: [] };
  const rules = books.flatMap((book) => book.rules.filter((r) => (r.then?.do === "hide" || r.then?.do === "only") && r.on.some((o) => watches(o, s.place))).map((r) => ({ r, book })));
  if (!rules.length) return out;
  for (const a of standing(settle(rules, s)).stand) {
    const t = a.r.then;
    if (t.do === "hide") { if (takeOut(out.got, t.fields)) out.hid.push(...t.fields); continue; }
    const parts = t.list === "answer" || t.list === "" ? [] : t.list.split("."), last = parts.at(-1), up = parts.length > 1 ? valueAt(out.got, parts.slice(0, -1).join(".")) : out.got, list = last === undefined ? out.got : up?.[last];
    // No list where the rule looks. Fine if there is none at all; otherwise the answer is not the shape it was written for.
    if (!Array.isArray(list)) { if (list !== undefined || hasList(out.got)) out.got = {}; continue; }
    const kept = list.filter((item) => { const one = where(a.c, [item], undefined, () => t.where(a.c)); return Array.isArray(one) && one.length === 1; });
    out.left += list.length - kept.length;
    if (last === undefined) out.got = kept; else up[last] = kept;
  }
  return out;
}

function hasList(v, deep = 0) { return Array.isArray(v) ? v.length > 0 : typeof v === "object" && v !== null && deep < 6 && Object.values(v).some((x) => hasList(x, deep + 1)); }

/** Takes fields out at any depth, by name or by path from the top. Gives how many it took. */
function takeOut(v, fields) {
  const low = fields.map((f) => f.toLowerCase()), names = low.filter((f) => !f.includes(".")), paths = low.filter((f) => f.includes("."));
  let n = 0;
  const walk = (x, at, deep) => {
    if (deep > 40 || typeof x !== "object" || x === null) return;
    if (Array.isArray(x)) return x.forEach((y) => walk(y, at, deep + 1));
    for (const k of Object.keys(x)) { const p = at ? `${at}.${k.toLowerCase()}` : k.toLowerCase(); if (names.includes(k.toLowerCase()) || paths.includes(p)) { delete x[k]; n++; } else walk(x[k], p, deep + 1); }
  };
  walk(v, "", 0);
  return n;
}

/** The case one book sees. Its own calendar says what day it is. */
function caseFor(book, s) {
  const { m, place } = s, today = book.dated ? dayIn(book.zone, m.now) : m.today;
  const call = place.call !== undefined ? { id: place.call, platform: place.platform, record: place.record, effect: place.effect } : place.tool !== undefined ? { tool: place.tool } : undefined;
  if (!s.known.has(book)) s.known.set(book, {});
  return openCase(book, { ...m, fields: s.fields, today, call, answer: m.on.answer, known: s.known.get(book) }, place);
}

/** Which rules apply, with every fact they turn on read, or asked for in `s.read`. */
function settle(rules, s) {
  for (let round = 0; ; round++) {
    const cases = new Map(), want = new Map(), out = [];
    const wanted = (book, c) => { if (!c.want.size) return; if (!want.has(book)) want.set(book, new Set()); for (const w of c.want) want.get(book).add(w); c.want.clear(); };
    for (const { r, book } of rules) {
      if (!cases.has(book)) cases.set(book, caseFor(book, s));
      const c = cases.get(book);
      const a = { r, book, c, state: "yes", saw: {} };
      if (r.starts || r.ends) {
        const day = ruleDay(c);
        if (unclear(day)) { a.state = day; out.push(a); wanted(book, c); continue; }
        if ((r.starts && day < r.starts) || (r.ends && day > r.ends)) continue;
      }
      if (!r.when) { out.push(a); continue; }
      c.saw = a.saw;
      const v = truth(r.when(c));
      c.saw = undefined;
      if (v === true) out.push(a); else if (unclear(v)) { a.state = v; out.push(a); wanted(book, c); } else c.want.clear();
    }
    // What acting on a rule will need, now that it is known to apply.
    for (const { r, book, c, state } of out) {
      const t = r.then;
      if (state !== "yes" || !t?.do) continue;
      if (t.do === "need") { for (const name of t.reads ?? []) if (!Object.hasOwn(s.known.get(book), name)) c.want.add(name); }
      else if (t.do === "set") t.to(c); else if (t.do === "limit" && t.of !== "calls") t.of(c); else if (t.do === "ask") t.not?.(c);
      for (const id of [t.do === "look" ? t.table : undefined, ...(t.do === "ask" ? [t.who].flat(3).map((w) => w.table?.split(".")[0]) : [])]) if (id) rowsOf(c, id);
      wanted(book, c);
    }
    if (!want.size || round > 8) return out;
    for (const [book, names] of want) for (const name of names) readFact(book, name, s);
    if (s.read.size) return out;
  }
}

/** Takes a fact from an answer that is there, or asks for the read that gives it. */
function readFact(book, name, s) {
  const known = s.known.get(book), how = book.facts[name].read?.find((x) => x.on.some((on) => on === "*" || watches(on, s.place)));
  if (!how) { known[name] = missing(name); return; }
  const broken = (why) => { known[name] = new Unclear("broken", `${name} could not be read: ${why}`, name); };
  const given = whole(how.with(caseFor(book, s)));
  if (unclear(given)) { if (given.kind === "unread" && given.name && given.name !== name && !Object.hasOwn(known, given.name)) return readFact(book, given.name, s); return broken(given.why); }
  const key = `${how.call} ${JSON.stringify(given)}`, got = s.m.got[key];
  if (got === undefined) { s.read.set(key, { key, call: how.call, with: given }); return; }
  if (has(got, "unread")) return broken(got.unread);
  const c = openCase(book, { ...s.m, fields: ownFields(got.is), known: {} }, s.place);
  c.bare = true;
  const v = c.coined(how.give(c), how, book.facts[name], name, { coins: how.coins, platform: how.platform, answer: got.is });
  known[name] = unclear(v) ? new Unclear(v.kind, v.kind === "missing" ? `${name} is not there: ${how.call} gave no ${how.gives}` : `${name}: ${v.why}`, name) : v;
}

/** A value of any shape, or the first thing in it that could not be worked out. */
function whole(v) {
  if (unclear(v) || typeof v !== "object" || v === null || isMoney(v)) return v;
  for (const x of Object.values(v)) { const y = whole(x); if (unclear(y)) return y; }
  return v;
}

function ownFields(got) { return got && typeof got === "object" && !Array.isArray(got) ? got : { answer: got }; }

/** Which of the rules that apply still stand once those that beat them are heard. */
function standing(all) {
  const by = new Map(), named = (b, id, a) => (b.r.id === id && (b.book === a.book || !a.book.rules.some((x) => x.id === id))) || `${b.book.name}/${b.r.id}` === id;
  for (const a of all) for (const id of a.r.beats ?? []) for (const b of all) if (b !== a && a.state === "yes" && (a.book.layer ?? 0) <= (b.book.layer ?? 0) && named(b, id, a)) by.set(b, [...(by.get(b) ?? []), a]);
  if (!by.size) return { stand: all, beaten: [] };
  // Two that beat each other, straight or in a ring, both stand: the stricter of them then holds.
  const above = (a, seen = new Set()) => { for (const b of by.get(a) ?? []) if (!seen.has(b)) { seen.add(b); above(b, seen); } return seen; };
  const ring = new Set([...by.keys()].filter((a) => above(a).has(a))), done = new Map();
  const stands = (a) => { if (!done.has(a)) done.set(a, !(by.get(a) ?? []).some((b) => !(ring.has(a) && ring.has(b)) && stands(b))); return done.get(a); };
  const stand = all.filter(stands);
  return { stand, beaten: all.filter((a) => !stand.includes(a)).map((one) => ({ one, by: by.get(one).find((x) => stand.includes(x)) ?? by.get(one)[0] })) };
}

/** Whether something was done first, and its answer shows what it must. */
function doneFirst(a, t, s) {
  const want = whole(t.with ? t.with(a.c) : {});
  if (unclear(want)) return want;
  let bad;
  for (const b of s.m.before.toReversed()) {
    if (!fitsAny(t.call, b.call) || !Object.entries(want).every(([k, v]) => equal(a.c, valueAt(b.given, k), v) === true)) continue;
    if (!t.that) return true;
    // Its own fields first; the facts of the call being judged stand beside them.
    const inner = a.c.beside(ownFields(b.got));
    inner.saw = a.saw;
    const v = truth(t.that(inner));
    if (v === true) return true;
    if (unclear(v)) bad ??= v;
  }
  return bad ?? false;
}

/** Who must say yes, with what a table names worked out. */
function whoFor(c, who) {
  if (Array.isArray(who)) { const out = who.map((w) => whoFor(c, w)); return out.find(unclear) ?? out.flat(); }
  if (typeof who !== "object" || !("table" in who)) return who;
  const [id, column = "who"] = who.table.split("."), { got } = rowsOf(c, id);
  if (unclear(got)) return got;
  const names = [got].flat().map((r) => whoIn(r[column])).filter((x) => x !== undefined);
  return names.length ? (names.length === 1 ? names[0] : names.flat()) : new Unclear("unknown", `the table "${id}" names nobody under "${column}" here`, id);
}

/** "finance" is a group; "finance, directors" is both. */
function whoIn(v) { return nothing(v) ? undefined : v === "person" ? "person" : typeof v === "string" ? (v.includes(",") ? v.split(",").map((x) => whoIn(x.trim())) : { group: v }) : Array.isArray(v) ? v.map(whoIn) : v; }

/** Counts this call against a limit. What was used so far comes in `counts`; what to add once it is done goes back in `count`. */
function limited(a, t, s) {
  let n = 1, currency;
  if (t.of !== "calls") {
    const v = a.c.coined(t.of(a.c), t, { type: "money", currency: t.currency }, t.asks);
    if (unclear(v)) return v;
    if (isMoney(v)) { currency = t.currency ?? a.book.currency ?? v.currency; const z = inCurrency(a.c, v, currency); if (unclear(z)) return z; n = z.amount; }
    else { n = toNumber(v); if (unclear(n)) return n; if (t.currency) return new Unclear("kind", `${t.asks} is ${n} with no currency, and the limit is in ${t.currency}`); }
    if (n < 0) n = 0;
  }
  const by = t.per.map((p) => (p === "conversation" ? `c-${s.m.conversation}` : p === "person" ? `p-${s.m.person.id}` : p === "day" ? a.c.today : a.c.today.slice(0, 7)));
  const key = `rules/limit/${a.book.name}/${a.r.id}/${by.map(encodeURIComponent).join("/")}`, used = s.m.counts[key];
  if (used === undefined) { s.read.set(key, { key, count: true }); return { ok: true, count: { key, n } }; }
  const all = plus(used, n), ok = all <= t.most, show_ = (x) => (currency ? moneyText(money(x, currency)) : `${x}`), per = t.per.join(" and ");
  return { ok, count: { key, n }, why: ok ? `${show_(all)} of ${show_(t.most)} for this ${per}` : `this would make ${show_(all)}, over the ${show_(t.most)} allowed for each ${per}` };
}

function fitsAny(pattern, id) { return pattern === id || (pattern.includes("*") && like(id, pattern)); }

function valueAt(o, path) { if (has(o, path)) return o[path]; let v = o; for (const p of path.split(".")) v = has(v, p) ? v[p] : undefined; return v; }

function putAt(o, [head, ...rest], v) {
  if (Array.isArray(o)) return o.forEach((x) => putAt(x, [head, ...rest], v));
  if (typeof o !== "object" || o === null || head === "__proto__") return;
  if (!rest.length) o[head] = copyOf(v); else { if (typeof o[head] !== "object" || o[head] === null) o[head] = {}; putAt(o[head], rest, v); }
}

/** Every value the named fields had in earlier answers, longest first. */
function hiddenValues(fields, before) {
  const names = new Set(fields.map((f) => f.toLowerCase())), out = new Set();
  const walk = (v, inside, deep) => {
    if (deep > 12) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, inside, deep + 1));
    if (typeof v === "object" && v !== null) return Object.entries(v).forEach(([k, x]) => walk(x, inside || names.has(k.toLowerCase()), deep + 1));
    if (inside && (typeof v === "string" || typeof v === "number") && String(v).length > 3) out.add(String(v));
  };
  if (names.size) for (const b of before) walk(b.got, false, 0);
  return [...out].sort((a, b) => b.length - a.length);
}
/** The first few reasons in full, then how many more there are. */
function told(stops) { const each = [...new Set(stops)]; return each.length > 7 ? `${each.slice(0, 6).join("\n")}\nand ${each.length - 6} more rules stopped it.` : each.join("\n"); }
