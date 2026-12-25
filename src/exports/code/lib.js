// What compiled conditions are written with. Plain JavaScript with nothing brought in, so it runs inside an automation tool.
// Every condition has three answers: yes, no, and "cannot be worked out" (Unclear), which carries its reason all the way up
// and stops the call. `c` is the case: the call, who is asking, the day, and what is already known.
// Only the parts a rule book uses are written out: see src/exports/code/js.ts. Kept in step with src/rules by tests.

/** Why something could not be worked out. */
class Unclear {
  constructor(kind, why, name) { this.kind = kind; this.why = why; this.name = name; }
}

function unclear(v) { return v instanceof Unclear; }

function missing(name) { return new Unclear("missing", `${name} is not there`, name); }

function wrong(why) { return new Unclear("kind", why); }

function nothing(v) { return v === undefined || v === null || v === ""; }

function has(o, k) { return typeof o === "object" && o !== null && Object.hasOwn(o, k); }

// ---- sums as they come out on paper, never as binary fractions

function money(amount, currency) { return { amount, currency }; }

function isMoney(v) { return typeof v === "object" && v !== null && !Array.isArray(v) && typeof v.amount === "number" && typeof v.currency === "string" && Object.keys(v).length === 2; }

/** A number as so many units of 10^-places. */
function units(n) {
  const [head, power] = String(n).split("e"), [whole, part = ""] = head.split("."), places = part.length - Number(power ?? 0), all = BigInt(whole + part);
  return places >= 0 ? [all, places] : [all * 10n ** BigInt(-places), 0];
}

function fromUnits(n, places) {
  const s = (n < 0n ? -n : n).toString().padStart(places + 1, "0");
  return Number(`${n < 0n ? "-" : ""}${s.slice(0, s.length - places)}${places ? "." + s.slice(-places) : ""}`);
}

function plus(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  const [x, p] = units(a), [y, q] = units(b), places = Math.max(p, q);
  return fromUnits(x * 10n ** BigInt(places - p) + y * 10n ** BigInt(places - q), places);
}

function times(a, b) {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  const [x, p] = units(a), [y, q] = units(b);
  return fromUnits(x * y, p + q);
}

/** Divides, to twelve places. */
function over(a, b) {
  if (b === 0 || !Number.isFinite(a) || !Number.isFinite(b)) return NaN;
  const [x, p] = units(a), [y, q] = units(b), n = (x * 10n ** BigInt(13 + q)) / (y * 10n ** BigInt(p));
  return fromUnits((n + (n < 0n ? -5n : 5n)) / 10n, 12);
}

/** Halves go away from nought, as an invoice does it. */
function rounded(n, places) {
  if (!Number.isFinite(n)) return NaN;
  const [x, p] = units(n);
  if (p <= places) return n;
  const by = 10n ** BigInt(p - places), half = by / 2n, cut = (x + (x < 0n ? -half : half)) / by;
  return places >= 0 ? fromUnits(cut, places) : fromUnits(cut * 10n ** BigInt(-places), 0);
}

function grouped(n, places) {
  const [whole, part] = (places === undefined ? String(n) : rounded(n, places).toFixed(places)).split(".");
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (part && Number(part) ? "." + part : "");
}

function moneyText(m) {
  return `${grouped(m.amount, coinPlaces(m.currency))} ${m.currency}`;
}

/** Money in another currency, at the book's own rates. */
function inCurrency(c, m, currency) {
  if (m.currency === currency) return m;
  if (m.amount === 0) return money(0, currency);
  const r = c.book.rates, rate = (x) => (x === r?.to ? 1 : r && has(r.each, x) ? r.each[x] : undefined), from = rate(m.currency), to = rate(currency);
  if (!from || !to) return wrong(`${say(m)} cannot be put beside ${currency}: the book has no rate for ${from ? currency : m.currency}`);
  return money(over(times(m.amount, from), to), currency);
}

// ---- days and times

const DATE = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?$/;

const MS = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/;

function isDate(v) {
  if (typeof v !== "string") return false;
  const m = DATE.exec(v);
  if (!m) return MS.test(v);
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCMonth() === +m[2] - 1 && +(m[4] ?? 0) < 24 && +(m[5] ?? 0) < 60;
}

function isDay(v) { return typeof v === "string" && v.length === 10 && isDate(v); }

function span(n, unit) { return { n, unit }; }

function isSpan(v) { return typeof v === "object" && v !== null && typeof v.unit === "string" && typeof v.n === "number" && Object.keys(v).length === 2; }

/** Days since 1970-01-01. */
function dayNumber(day) { return Math.round(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 864e5); }

function dayText(n) { return new Date(n * 864e5).toISOString().slice(0, 10); }

const CLOCKS = new Map();

/** What a clock on the wall there says. */
function wall(at, zone) {
  if (!CLOCKS.has(zone)) CLOCKS.set(zone, new Intl.DateTimeFormat("en-GB", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  const p = {};
  for (const x of CLOCKS.get(zone).formatToParts(at)) if (x.type !== "literal") p[x.type] = x.value;
  return p;
}

function dayIn(zone, at) { const w = wall(at, zone); return `${Number(w.year)}-${w.month}-${w.day}`; }

/** A time on the clock there, as a moment. One the clocks skip comes out just after the change; one they repeat, the first time. */
function momentAt(day, time, zone) {
  const want = dayNumber(day) * 864e5 + (+time.slice(0, 2) * 60 + +time.slice(3, 5)) * 6e4;
  const offset = (at) => { const w = wall(at, zone); return Date.UTC(+w.year, +w.month - 1, +w.day, +w.hour, +w.minute, +w.second) - Math.floor(at / 1000) * 1000; };
  const before = want - offset(want - 864e5), later = want - offset(want + 864e5);
  for (const at of [Math.min(before, later), Math.max(before, later)]) if (at + offset(at) === want) return at;
  return before;
}

/** A date in any of the forms platforms send, as a moment. */
function stamp(v, zone) {
  const ms = MS.exec(v);
  if (ms) return Number(ms[1]);
  if (v.length === 10) return momentAt(v, "00:00", zone);
  return /(Z|[+-]\d\d:?\d\d)$/.test(v) ? Date.parse(v) : momentAt(v.slice(0, 10), v.slice(11, 16), zone);
}

/** The day a date falls on there. */
function dayOf(v, zone) { return v.length === 10 || (!MS.test(v) && !/(Z|[+-]\d\d:?\d\d)$/.test(v)) ? v.slice(0, 10) : dayIn(zone, stamp(v, zone)); }

function worked(c, day) { return c.book.week.includes((((dayNumber(day) + 4) % 7) + 7) % 7) && !c.book.off.includes(day); }

function addMonths(day, n) {
  const y = +day.slice(0, 4), m = +day.slice(5, 7) - 1 + n, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(+day.slice(8, 10), last))).toISOString().slice(0, 10);
}

function addDays(c, day, s) {
  if (s.unit === "day") return dayText(dayNumber(day) + Math.trunc(s.n));
  if (s.unit === "week") return dayText(dayNumber(day) + Math.trunc(s.n * 7));
  if (s.unit === "month") return addMonths(day, Math.trunc(s.n));
  if (s.unit === "year") return addMonths(day, Math.trunc(s.n * 12));
  let at = dayNumber(day);
  if (s.n === 0) { while (!worked(c, dayText(at))) at++; return dayText(at); }
  for (let left = Math.min(Math.abs(Math.trunc(s.n)), 100000); left > 0;) { at += s.n < 0 ? -1 : 1; if (worked(c, dayText(at))) left--; }
  return dayText(at);
}

/** A moment so much later by the clock there: a day on is the same time next day, whether that is 23, 24 or 25 hours. */
function addTo(c, at, s) {
  const { zone, hours } = c.book;
  if (s.unit === "minute") return at + s.n * 6e4;
  if (s.unit === "hour") return at + s.n * 36e5;
  if (s.unit !== "working hour") { const w = wall(at, zone); return momentAt(addDays(c, dayIn(zone, at), s), `${w.hour}:${w.minute}`, zone) + (at % 6e4); }
  let left = Math.abs(s.n) * 36e5, now = at;
  for (let i = 0; i < 100000; i++) {
    const day = dayIn(zone, now);
    if (worked(c, day)) {
      const from = Math.max(now, momentAt(day, hours[0], zone)), close = momentAt(day, hours[1], zone);
      if (from < close) { if (from + left <= close) return from + left; left -= close - from; }
    }
    now = momentAt(dayText(dayNumber(day) + 1), "00:00", zone);
  }
  return NaN;
}

// ---- kinds of value

function say(v) {
  if (nothing(v)) return "nothing";
  if (v === true) return "yes";
  if (v === false) return "no";
  if (isMoney(v)) return moneyText(v);
  if (isSpan(v)) return `${v.n} ${v.unit}${Math.abs(v.n) === 1 ? "" : "s"}`;
  if (Array.isArray(v)) return v.length > 5 || v.some((x) => typeof x === "object" && !isMoney(x)) ? `a list of ${v.length}` : v.map(say).join(", ") || "an empty list";
  if (typeof v === "object") return "a set of fields";
  const s = String(v);
  return s.length > 80 ? s.slice(0, 77) + "..." : s;
}

function show(v) { return typeof v === "string" ? JSON.stringify(v.length > 60 ? v.slice(0, 57) + "..." : v) : say(v); }

function textual(v) { return typeof v === "string" || typeof v === "number" || typeof v === "boolean"; }

function toNumber(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : wrong("this comes to no number");
  if (typeof v === "string" && /^\s*[-+]?\d+(\.\d+)?([eE][-+]?\d+)?\s*$/.test(v)) return v.replace(/\D/g, "").replace(/^0+/, "").length > 16 ? wrong(`${v.trim()} has more figures than can be worked with exactly`) : Number(v);
  if (unclear(v)) return v;
  return wrong(isMoney(v) ? `${say(v)} is money, and a plain number was needed` : `${show(v)} is not a number`);
}

function truth(v) { return typeof v === "boolean" || unclear(v) ? v : v === "true" ? true : v === "false" ? false : wrong(`${show(v)} is neither yes nor no`); }

/** Holds a fact to its kind. What is outside its kind, choices or range is not guessed at. */
function asKind(name, f, v, zone) {
  if (unclear(v)) return v;
  if (nothing(v)) return f.else !== undefined ? f.else : missing(name);
  const bad = (what) => new Unclear("kind", `${name} is ${show(v)}, which is not ${what}`, name), [low, high] = f.range ?? [null, null];
  const kept = (n, out) => ((low === null || n >= low) && (high === null || n <= high) ? out : new Unclear("kind", `${name} is ${show(v)}, outside ${low ?? "any"} to ${high ?? "any"}`, name));
  if (f.type === "number" || f.type === "whole") { const n = toNumber(v); return unclear(n) ? bad("a number") : f.type === "whole" && !Number.isInteger(n) ? bad("a whole number") : kept(n, n); }
  if (f.type === "money") {
    if (isMoney(v)) return kept(v.amount, v);
    const n = toNumber(v);
    return unclear(n) ? bad("an amount") : !f.currency ? new Unclear("kind", `${name} is ${show(v)} with no currency`, name) : kept(n, money(n, f.currency));
  }
  if (f.type === "date") return isDate(v) ? dayOf(v, zone) : bad("a date");
  if (f.type === "moment") return isDate(v) ? new Date(stamp(v, zone)).toISOString() : bad("a time");
  if (f.type === "yes/no") return typeof v === "boolean" ? v : ["true", "yes", "Yes"].includes(v) ? true : ["false", "no", "No"].includes(v) ? false : bad("yes or no");
  if (f.type === "choice") {
    if (typeof v !== "string" && typeof v !== "number") return bad(`one of ${f.choices?.join(", ")}`);
    const s = String(v);
    return !f.choices || f.choices.includes(s) ? s : (f.choices.find((x) => x.toLowerCase() === s.trim().toLowerCase()) ?? bad(`one of ${f.choices.join(", ")}`));
  }
  if (f.type === "text") return textual(v) ? String(v) : bad("text");
  return Array.isArray(v) ? v : [v];
}

// ---- finding what a name stands for

/** A field of a value. Each of a list has it looked for, and one that lacks it is not passed over. */
function field(of, name, path) {
  if (unclear(of)) return of;
  if (!Array.isArray(of)) return has(of, name) && !nothing(of[name]) ? of[name] : missing(path);
  const all = of.map((x) => (has(x, name) ? x[name] : undefined)), without = all.filter(nothing).length;
  return without ? new Unclear("missing", `${path} is not there for ${without} of ${of.length}`, path) : all.flatMap((v) => (Array.isArray(v) ? v : [v]));
}

/** Follows names one after another: "supplier.address.country". */
function follow(v, path, at) {
  let label = at;
  for (const p of path) { label = label ? `${label}.${p}` : p; v = field(v, p, label); if (unclear(v)) break; }
  return v;
}

/** The same out of a list, with what the book says stands for a field that an item lacks. */
function standsIn(of, path, other) {
  if (Array.isArray(of)) return of.flatMap((x) => standsIn(x, path, other));
  if (!path.length) return nothing(of) ? other : of;
  return has(of, path[0]) ? standsIn(of[path[0]], path.slice(1), other) : other;
}
/** A field out of each of a fact's list, held to the kind the book says it is. */
function eachOf(v, kind, path, at, start, zone) {
  if (!kind || !Array.isArray(v)) return follow(v, path, start);
  const got = kind.else !== undefined ? standsIn(v, path, kind.else) : follow(v, path, start);
  if (!Array.isArray(got)) return got;
  const all = got.map((x) => (kind.else !== undefined && x === kind.else ? x : asKind(at, kind, x, zone)));
  return all.find(unclear) ?? all;
}
/** A field of what is left of a list. `name`: the fact the list is. */
function fieldOf(c, v, name, one, at) { return eachOf(v, c.bare ? undefined : c.book.facts[name]?.of?.[one], [one], at, at.slice(0, -one.length - 1), c.book.zone); }

/** One case under one book. `known`: facts that were read; `readable`: those a read can give. */
function openCase(book, moment, place, elsewhere) {
  const c = { book, today: moment.today, fields: moment.fields, before: moment.before ?? [], known: moment.known ?? {}, want: new Set(), saw: undefined, frame: undefined, steps: 0, facts: new Map() };
  const roots = { ...moment.roots, person: moment.person, setting: moment.setting, call: moment.call, ...(moment.answer !== undefined ? { answer: moment.answer } : {}) };
  const outside = (path) => {
    if (path[0] === "today") return follow(moment.today, path.slice(1), "today");
    if (path[0] === "now") return follow(new Date(moment.now).toISOString(), path.slice(1), "now");
    if (path[0] === "sent") return follow(c.fields, path.slice(1), "sent");
    if (has(roots, path[0]) && ["person", "setting", "call", "steps", "input", "event", "item", "answer"].includes(path[0])) return nothing(roots[path[0]]) ? missing(path[0]) : follow(roots[path[0]], path.slice(1), path[0]);
    return follow(c.fields, path, "");
  };
  /** An amount the call itself holds, in pounds where the platform counts in pence. `at`: { as: its path, by: 100 where the rule divides it itself }. */
  c.coined = (v, at, f, name, from) => {
    if (!moment.coin || f.type !== "money" || !at?.as || unclear(v) || (!from && has(roots, at.as[0]) && roots[at.as[0]] !== undefined)) return v;
    return moment.coin(v, !from && at.as[0] === "sent" ? { ...at, as: at.as.slice(1) } : at, f.currency ?? book.currency, name, from);
  };
  // A fact: where the book says it is in this call, else a field of its own name, else the read that gives it.
  const find = (name) => {
    const f = book.facts[name], at = f.at?.find((x) => x.on.some((on) => on === "*" || watches(on, place)));
    if (at) {
      const { frame, saw } = c;
      c.frame = undefined; c.saw = undefined; c.bare = true;
      const v = at.is(c);
      c.frame = frame; c.saw = saw; c.bare = false;
      if (!(unclear(v) && v.kind === "missing")) return c.coined(v, at, f, name);
    }
    let v = c.fields;
    if (Object.hasOwn(c.fields, name)) v = c.fields[name]; else for (const p of name.split(".")) v = has(v, p) && !Array.isArray(v) ? v[p] : undefined;
    if (!nothing(v)) return c.coined(v, { as: Object.hasOwn(c.fields, name) ? [name] : name.split(".") }, f, name);
    return f.read?.some((x) => x.on.some((on) => on === "*" || watches(on, place))) ? new Unclear("unread", `${name} has not been read yet`, name) : missing(name);
  };
  const fact = (name) => {
    let v = c.facts.get(name);
    if (v === undefined) {
      const f = book.facts[name], raw = Object.hasOwn(c.known, name) ? c.known[name] : (elsewhere ?? find)(name);
      v = unclear(raw) && raw.kind === "missing" && f.else !== undefined ? f.else : asKind(name, f, raw, book.zone);
      if (unclear(v) && v.kind === "unread") c.want.add(name); else c.facts.set(name, v);
    }
    if (c.saw) c.saw[name] = unclear(v) ? null : v;
    return v;
  };
  /** What a name in a rule means here: a field of the list's item, a fact, or something sent. */
  c.at = (name, ...rest) => {
    const path = [...name.split("."), ...rest], at = path.join(".");
    if (c.frame && path[0] === "item") { const stands = c.frame.of?.[path.slice(1).join(".")]?.else; if (path.length > 1 && stands !== undefined && !unclear(c.frame.item)) return standsIn(c.frame.item, path.slice(1), stands); const v = follow(c.frame.item, path.slice(1), "item"); return nothing(v) ? missing(at) : v; }
    for (let f = c.frame; f; f = f.up) if ((f.of && Object.keys(f.of).some((k) => k === path[0] || k.startsWith(`${path[0]}.`))) || f.list.some((x) => has(x, path[0]))) {
      const kind = f.of?.[at], other = kind?.else, v = other !== undefined && !unclear(f.item) ? standsIn(f.item, path, other) : follow(f.item, path, "");
      if (other !== undefined && v === other) return v;
      return kind && !unclear(v) ? asKind(at, kind, v, book.zone) : v;
    }
    // The longest name that is a fact wins: "supplier.new" before "supplier".
    if (!c.bare) for (let i = path.length; i > 0; i--) { const one = path.slice(0, i).join("."); const f = book.facts[one]; if (Object.hasOwn(book.facts, one)) return i === path.length ? fact(one) : eachOf(fact(one), f.type === "list" ? f.of?.[path.slice(i).join(".")] : undefined, path.slice(i), at, one, book.zone); }
    const v = outside(path);
    if (c.saw) c.saw[at] = unclear(v) ? null : v;
    return v;
  };
  /** The same case over the fields of an earlier answer, with this call's own facts still to be had. */
  c.beside = (fields) => openCase(book, { ...moment, fields }, place, (name) => { const { saw } = c, v = fact(name); c.saw = saw; return v; });
  return c;
}

/** Goes once through a list, with each of it as the item. `of`: the list's name, where it is a fact that says what each holds. */
function each(c, list, of, run) {
  const frame = { item: undefined, list, of: c.bare ? undefined : c.book.facts[of]?.of, up: c.frame };
  c.frame = frame;
  try {
    for (const item of list) { if (++c.steps > 400000) return new Unclear("unknown", "there is too much here to work through"); frame.item = item; if (run(item) === false) break; }
  } finally { c.frame = frame.up; }
}

function asList(v) { return Array.isArray(v) || unclear(v) ? v : [v]; }

// ---- yes, no, or cannot be worked out

/** Both. A no on either side settles it, whatever the other could not say. */
function both(a, b) { const x = truth(a); if (x === false) return false; const y = truth(b()); return y === false ? false : x === true ? y : x; }

/** Either. A yes on either side settles it. */
function either(a, b) { const x = truth(a); if (x === true) return true; const y = truth(b()); return y === true ? true : x === false ? y : x; }

function no(a) { const v = truth(a); return unclear(v) ? v : !v; }

function isEmpty(v) { return unclear(v) ? (v.kind === "missing" ? true : v) : Array.isArray(v) && v.length === 0; }

/**
 * Below nought, nought or above; or why two things have no order. `written`: which of the two, 1 or 2, is a plain number
 * written in the rule itself. Such a number beside money is in the book's currency; one that was sent never is.
 */
function measure(c, a, b, written) {
  if (isMoney(a) || isMoney(b)) {
    const beside = (v, other, own) => {
      if (isMoney(v)) return v;
      const n = toNumber(v);
      if (unclear(n)) return wrong(`${say(other)} cannot be put beside ${show(v)}`);
      return n === 0 ? money(0, other.currency) : own && c.book.currency ? money(n, c.book.currency) : wrong(`${say(other)} cannot be put beside ${n}, which has no currency`);
    };
    const x = beside(a, b, written === 1), y = beside(b, a, written === 2);
    if (unclear(x)) return x;
    if (unclear(y)) return y;
    const z = inCurrency(c, x, y.currency);
    return unclear(z) ? z : z.amount - y.amount;
  }
  if (isSpan(a) || isSpan(b)) {
    if (!isSpan(a) || !isSpan(b)) return wrong(`${show(a)} cannot be put beside ${show(b)}; say of what, such as 30 days`);
    const each = { minute: 1, hour: 60, day: 1440, week: 10080 }, x = each[a.unit], y = each[b.unit];
    return x && y ? a.n * x - b.n * y : a.unit === b.unit ? a.n - b.n : wrong(`${say(a)} cannot be put beside ${say(b)}`);
  }
  const x = toNumber(a), y = toNumber(b);
  if (typeof a === "number" || typeof b === "number") return unclear(x) ? x : unclear(y) ? y : x - y;
  if (isDate(a) && isDate(b)) { const z = c.book.zone; return a.length === 10 || b.length === 10 ? dayNumber(dayOf(a, z)) - dayNumber(dayOf(b, z)) : stamp(a, z) - stamp(b, z); }
  return !unclear(x) && !unclear(y) ? x - y : wrong(`${show(a)} and ${show(b)} have no order`);
}

function equal(c, a, b, written) {
  if (unclear(a)) return a;
  if (unclear(b)) return b;
  if (typeof a === "boolean" || typeof b === "boolean") {
    const yes = (v) => (typeof v === "boolean" ? v : v === "true" || v === "yes" ? true : v === "false" || v === "no" ? false : undefined), x = yes(a), y = yes(b);
    return x === undefined || y === undefined ? wrong(`${show(x === undefined ? a : b)} is neither yes nor no`) : x === y;
  }
  if (isMoney(a) || isMoney(b) || isSpan(a) || isSpan(b)) { const n = measure(c, a, b, written); return unclear(n) ? n : n === 0; }
  if (typeof a === "number" || typeof b === "number") { const x = toNumber(a), y = toNumber(b); return unclear(x) || unclear(y) ? (textual(a) && textual(b) ? false : wrong(`${show(a)} cannot be put beside ${show(b)}`)) : x === y; }
  if (typeof a !== "string" || typeof b !== "string") return wrong(`${show(a)} cannot be put beside ${show(b)}`);
  if (a === b) return true;
  if (isDate(a) && isDate(b)) { const n = measure(c, a, b); return unclear(n) ? n : n === 0; }
  return a.normalize("NFC").trim() === b.normalize("NFC").trim();
}

/** A value given as () => ... is worked out only once what stands before it is known, so that nothing is looked up for no reason. */
function work(x) { return typeof x === "function" ? x() : x; }

/** Compares two values: compare(c, a, ">", b). */
function compare(c, a, sign, b, written) {
  if (sign === "==" || sign === "!=") { const e = equal(c, a, b, written); return unclear(e) ? e : e === (sign === "=="); }
  if (unclear(a)) return a;
  b = work(b);
  if (unclear(b)) return b;
  const n = measure(c, a, b, written);
  return unclear(n) ? n : sign === "<" ? n < 0 : sign === "<=" ? n <= 0 : sign === ">" ? n > 0 : n >= 0;
}

function isIn(c, one, many) {
  if (unclear(one)) return one;
  many = work(many);
  if (unclear(many)) return many;
  if (!Array.isArray(many)) return typeof many === "string" && textual(one) ? many.toLowerCase().includes(String(one).toLowerCase()) : wrong(`${show(many)} is not a list`);
  let bad;
  for (const y of many) { const e = equal(c, one, y); if (e === true) return true; if (unclear(e)) bad = e; }
  return bad ?? false;
}

/** starts with, ends with, or like, where * stands for any part. */
function reads(a, how, b) {
  if (unclear(a)) return a;
  b = work(b);
  if (unclear(b)) return b;
  if (!textual(a) || !textual(b)) return wrong(`${show(a)} is not text`);
  const t = String(a).toLowerCase(), p = String(b).toLowerCase();
  return how === "like" ? like(t, p) : how === "starts with" ? t.startsWith(p) : t.endsWith(p);
}

function like(text, pattern) {
  const t = text.toLowerCase(), p = pattern.toLowerCase();
  let i = 0, j = 0, star = -1, from = 0;
  while (i < t.length) {
    if (p[j] === "*") { star = j++; from = i; } else if (j < p.length && p[j] === t[i]) { i++; j++; } else if (star >= 0) { j = star + 1; i = ++from; } else return false;
  }
  while (p[j] === "*") j++;
  return j === p.length;
}

function isWorkingDay(c, v) { return unclear(v) ? v : isDate(v) ? worked(c, dayOf(v, c.book.zone)) : wrong(`${show(v)} is not a date`); }

function atTime(c, v, time) { return unclear(v) ? v : isDate(v) ? new Date(momentAt(dayOf(v, c.book.zone), time, c.book.zone)).toISOString() : wrong(`${show(v)} is not a date`); }

function minus(v) { if (isMoney(v)) return money(-v.amount, v.currency); if (isSpan(v)) return span(-v.n, v.unit); const x = toNumber(v); return unclear(x) ? x : -x; }

/** A text with values put into it: a piece of text, or [name, value]. What is not there is never left as a blank. */
function joined(...parts) {
  let out = "";
  for (const p of parts) {
    if (typeof p === "string") { out += p; continue; }
    const [name, v] = p;
    if (unclear(v)) return v;
    if (nothing(v)) return new Unclear("missing", `${name} is not there`, name);
    if (!textual(v)) return new Unclear("kind", `{${name}} is ${show(v)}, and only a text or a number can stand inside a text`, name);
    out += String(v);
  }
  return out;
}

/** Adds, takes away, multiplies or divides: sums(c, a, "+", b). `written` as in measure. */
function sums(c, x, sign, y, written) {
  if (unclear(x)) return x;
  y = work(y);
  if (unclear(y)) return y;
  const run = (a, b) => (sign === "+" ? plus(a, b) : sign === "-" ? plus(a, -b) : sign === "*" ? times(a, b) : over(a, b));
  if (typeof x === "number" && typeof y === "number") { const v = run(x, y); return Number.isFinite(v) ? v : wrong(y === 0 && sign === "/" ? "this divides by nought" : "this comes to no number"); }
  if (isMoney(x) || isMoney(y)) {
    if (sign === "*" || sign === "/") {
      if (isMoney(x) && isMoney(y)) { if (sign === "*") return wrong("money cannot be multiplied by money"); const z = inCurrency(c, x, y.currency); return unclear(z) ? z : y.amount === 0 ? wrong("this divides by nought") : over(z.amount, y.amount); }
      const m = isMoney(x) ? x : y, k = toNumber(isMoney(x) ? y : x);
      if (unclear(k)) return k;
      if (sign === "/" && !isMoney(x)) return wrong("a number cannot be divided by money");
      const v = run(m.amount, k);
      return Number.isFinite(v) ? money(v, m.currency) : wrong("this divides by nought");
    }
    const at = (v, other, own) => { if (isMoney(v)) return v; const k = toNumber(v); if (unclear(k)) return k; return k === 0 ? money(0, other.currency) : own && c.book.currency ? money(k, c.book.currency) : wrong(`${say(other)} cannot be added to ${k}, which has no currency`); };
    const p = at(x, y, written === 1), q = at(y, x, written === 2);
    if (unclear(p)) return p;
    if (unclear(q)) return q;
    const z = inCurrency(c, q, p.currency);
    return unclear(z) ? z : money(run(p.amount, z.amount), p.currency);
  }
  const zone = c.book.zone;
  if (isSpan(y) && isDate(x) && (sign === "+" || sign === "-")) {
    const s = sign === "+" ? y : span(-y.n, y.unit);
    if (isDay(x) && !["minute", "hour", "working hour"].includes(s.unit)) return addDays(c, x, s);
    const at = addTo(c, stamp(x, zone), s);
    return Number.isNaN(at) ? wrong("no time is worked in this calendar") : new Date(at).toISOString();
  }
  if (isSpan(x) && isDate(y) && sign === "+") return isDay(y) && !["minute", "hour", "working hour"].includes(x.unit) ? addDays(c, y, x) : new Date(addTo(c, stamp(y, zone), x)).toISOString();
  if (isDate(x) && isDate(y) && sign === "-") return x.length === 10 || y.length === 10 ? span(dayNumber(dayOf(x, zone)) - dayNumber(dayOf(y, zone)), "day") : span(over(stamp(x, zone) - stamp(y, zone), 6e4), "minute");
  if (isSpan(x) && isSpan(y) && (sign === "+" || sign === "-") && x.unit === y.unit) return span(run(x.n, y.n), x.unit);
  if (isSpan(x) && sign === "*") { const k = toNumber(y); return unclear(k) ? k : span(times(x.n, k), x.unit); }
  const p = toNumber(x), q = toNumber(y);
  if (unclear(p)) return sign === "+" && typeof x === "string" && textual(y) ? x + String(y) : wrong(`${show(x)} cannot be worked with here`);
  if (unclear(q)) return sign === "+" && typeof y === "string" ? String(x) + y : wrong(`${show(y)} cannot be worked with here`);
  const v = run(p, q);
  return Number.isFinite(v) ? v : wrong("this divides by nought");
}

// ---- going through a list

/** Those that pass a test. */
function where(c, v, of, test) {
  const l = asList(v);
  if (unclear(l)) return l;
  const out = [];
  let bad;
  const stop = each(c, l, of, (x) => { const t = truth(test()); if (unclear(t)) { bad = t; return false; } if (t) out.push(x); });
  return stop ?? bad ?? out;
}

/** A list whose parts are worked out one by one. */
function allOf(list) { const out = []; for (const x of list) { const v = work(x); if (unclear(v)) return v; out.push(v); } return out; }

function itemAt(v, i, at) { if (unclear(v)) return v; i = work(i); if (unclear(i)) return i; const x = Array.isArray(v) && typeof i === "number" ? v.at(i) : undefined; return nothing(x) ? missing(at) : x; }

function countOf(c, v, of, test) {
  const l = asList(v);
  if (unclear(l)) return l;
  if (!test) return l.length;
  let n = 0, bad;
  const stop = each(c, l, of, () => { const t = truth(test()); if (unclear(t)) { bad = t; return false; } if (t) n++; });
  return stop ?? bad ?? n;
}

function anyOf(c, v, of, test) {
  const l = asList(v);
  if (unclear(l)) return l;
  let yes = false, bad;
  const stop = each(c, l, of, () => { const t = truth(test()); if (unclear(t)) bad = t; else if (t) { yes = true; return false; } });
  return stop ?? (yes ? true : bad ?? false);
}

function everyOf(c, v, of, test) {
  const l = asList(v);
  if (unclear(l)) return l;
  let no = false, bad;
  const stop = each(c, l, of, () => { const t = truth(test()); if (unclear(t)) bad = t; else if (!t) { no = true; return false; } });
  return stop ?? (no ? false : bad ?? true);
}

function sumOf(c, v, of, part) {
  const l = asList(v);
  if (unclear(l)) return l;
  let all = l, bad;
  if (part) { all = []; const stop = each(c, l, of, () => { const x = part(); if (unclear(x)) { bad = x; return false; } all.push(x); }); if (stop ?? bad) return stop ?? bad; }
  let sum = 0;
  for (const x of all) {
    if (isMoney(x)) {
      if (sum === 0) { sum = x; continue; }
      if (!isMoney(sum)) return wrong("some of these have a currency and some have none");
      const z = inCurrency(c, x, sum.currency);
      if (unclear(z)) return z;
      sum = money(plus(sum.amount, z.amount), sum.currency);
    } else {
      const k = toNumber(x);
      if (unclear(k)) return k;
      if (!isMoney(sum)) sum = plus(sum, k); else if (k !== 0) return wrong("some of these have a currency and some have none");
    }
  }
  return sum;
}

function largest(c, at, ...values) { return furthest(c, at, 1, values); }

function smallest(c, at, ...values) { return furthest(c, at, -1, values); }

function furthest(c, at, way, values) {
  const got = allOf(values);
  if (unclear(got)) return got;
  const all = got.flat();
  if (!all.length) return missing(at);
  let best = all[0];
  for (const v of all.slice(1)) { const m = measure(c, v, best); if (unclear(m)) return m; if (m * way > 0) best = v; }
  return best;
}

function firstOf(v, at) { return itemAt(unclear(v) || Array.isArray(v) ? v : [v], 0, at); }

function lastOf(v, at) { return itemAt(unclear(v) || Array.isArray(v) ? v : [v], -1, at); }

function unique(v) { return unclear(v) ? v : Array.isArray(v) ? [...new Map(v.map((x) => [typeof x === "object" ? JSON.stringify(x) : String(x), x])).values()] : [v]; }

// ---- the rest that a condition may call

function absOf(v) { if (unclear(v)) return v; if (isMoney(v)) return money(Math.abs(v.amount), v.currency); if (isSpan(v)) return span(Math.abs(v.n), v.unit); const x = toNumber(v); return unclear(x) ? x : Math.abs(x); }

function roundTo(v, places) {
  if (unclear(v)) return v;
  const p = toNumber(work(places));
  if (unclear(p)) return p;
  if (isMoney(v)) return money(rounded(v.amount, p), v.currency);
  const x = toNumber(v);
  return unclear(x) ? x : rounded(x, Math.max(-12, Math.min(12, Math.trunc(p))));
}

function lowerOf(v) { return unclear(v) ? v : textual(v) ? String(v).toLowerCase() : wrong(`${show(v)} is not text`); }

function upperOf(v) { return unclear(v) ? v : textual(v) ? String(v).toUpperCase() : wrong(`${show(v)} is not text`); }

function lengthOf(v) { return unclear(v) ? v : textual(v) ? [...String(v)].length : wrong(`${show(v)} is not text`); }

/** The first, unless there is nothing there. */
function orElse(v, other) { return (unclear(v) && v.kind === "missing") || (Array.isArray(v) && !v.length) ? other() : v; }

function moneyOf(v, currency) { if (unclear(v)) return v; currency = work(currency); if (unclear(currency)) return currency; const n = toNumber(v); return unclear(n) ? n : typeof currency === "string" && /^[A-Za-z]{3}$/.test(currency) ? money(n, currency.toUpperCase()) : wrong(`${show(currency)} is not a currency`); }

function amountOf(v) { return unclear(v) ? v : isMoney(v) ? v.amount : toNumber(v); }

function currencyOf(v) { return unclear(v) ? v : isMoney(v) ? v.currency : wrong(`${show(v)} has no currency`); }

function convertTo(c, v, currency) { if (unclear(v)) return v; currency = work(currency); if (unclear(currency)) return currency; return isMoney(v) && typeof currency === "string" ? inCurrency(c, v, currency.toUpperCase()) : wrong(`${show(v)} has no currency`); }

/** A part of a date: the day itself, weekday, day, month, year, or the month's last day. */
function partOf(c, v, part) {
  if (unclear(v)) return v;
  if (!isDate(v)) return wrong(`${show(v)} is not a date`);
  const d = dayOf(v, c.book.zone);
  if (part === "weekday") return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][(((dayNumber(d) + 4) % 7) + 7) % 7];
  if (part === "month_end") return dayText(dayNumber(addMonths(d.slice(0, 8) + "01", 1)) - 1);
  return part === "day" ? Number(d.slice(8)) : part === "month" ? Number(d.slice(5, 7)) : part === "year" ? Number(d.slice(0, 4)) : d;
}

function daysFrom(c, a, b) {
  if (unclear(a)) return a;
  b = work(b);
  if (unclear(b)) return b;
  return isDate(a) && isDate(b) ? dayNumber(dayOf(b, c.book.zone)) - dayNumber(dayOf(a, c.book.zone)) : wrong(`${show(isDate(a) ? b : a)} is not a date`);
}

/** Working days after one date, up to and with another. */
function workingDays(c, a, b) {
  b = unclear(a) ? b : work(b);
  const all = daysFrom(c, a, b);
  if (unclear(all)) return all;
  if (Math.abs(all) > 200000) return wrong("these dates are too far apart");
  const from = Math.min(dayNumber(dayOf(a, c.book.zone)), dayNumber(dayOf(b, c.book.zone)));
  let n = 0;
  for (let d = from + 1; d <= from + Math.abs(all); d++) if (worked(c, dayText(d))) n++;
  return all < 0 ? -n : n;
}

/** The last answer of an earlier call. */
function earlier(c, id) { const hit = c.before.findLast((x) => fitsCall(id, x.call)); return hit === undefined || nothing(hit.got) ? new Unclear("missing", `there is no answer from ${id} yet`, id) : hit.got; }

function wasDone(c, id) { return c.before.some((x) => fitsCall(id, x.call)); }

function fitsCall(pattern, id) { return pattern.includes("*") ? like(id, pattern) : id === pattern; }

// ---- decision tables

/** A value as a table counts it: days as numbers, money in the column's currency. */
function asCell(c, column, v) {
  let k = asKind(column.name, column, v, c.book.zone);
  if (isMoney(k) && column.currency && k.currency !== column.currency && c.book.rates) k = inCurrency(c, k, column.currency);
  if (unclear(k)) return k;
  if (column.type === "date") return dayNumber(k);
  if (isMoney(k)) return column.currency && k.currency !== column.currency ? new Unclear("kind", `${column.name} is ${say(k)}, and the table is in ${column.currency}`, column.name) : k.amount;
  return typeof k === "boolean" ? (k ? "yes" : "no") : typeof k === "number" ? k : String(k);
}

/** The day whose rules hold for this case: today, unless the book names another, such as the day a bill came in. */
function ruleDay(c) {
  if (!c.book.day) return c.today;
  if (c.day !== undefined && !(unclear(c.day) && c.day.kind === "unread")) return c.day;
  const { saw } = c, v = c.book.day(c);
  c.saw = saw;
  return c.day = unclear(v) ? new Unclear(v.kind, `the day whose rules hold is not known: ${v.why}`, v.name) : isDate(v) ? dayOf(v, c.book.zone) : wrong(`the day whose rules hold comes to ${say(v)}, which is not a date`);
}

/** The rows of a table that fit. `given`: columns whose value the rule itself names. */
function rowsOf(c, id, given = {}) {
  let t = c.book.tables[id];
  if (Array.isArray(t)) {
    const day = ruleDay(c);
    if (unclear(day)) return { got: day, rows: [] };
    t = t.find((x) => (!x.starts || day >= x.starts) && (!x.ends || day <= x.ends));
    if (!t) return { got: new Unclear("unknown", `no version of the table "${id}" holds on ${day}`, id), rows: [] };
  }
  if (!t) return { got: new Unclear("unknown", `there is no table "${id}"`, id), rows: [] };
  const values = [], { bare } = c;
  c.bare = false;
  try { for (const column of t.in) { const is = Object.hasOwn(given, column.name) ? given[column.name] : column.is(c), v = typeof is === "number" && column.as && !Object.hasOwn(given, column.name) ? c.coined(is, column, column, column.name) : is, cell = unclear(v) ? v : asCell(c, column, v); if (unclear(cell)) return { got: cell, rows: [] }; values.push(cell); } } finally { c.bare = bare; }
  let rows = t.rows.flatMap((r, i) => (r.if(...values) ? [i] : []));
  if (t.pick === "first") rows = rows.slice(0, 1);
  if (t.pick === "all") return { rows, got: rows.map((i) => t.rows[i].then) };
  const saw = () => t.in.map((x, i) => `${x.name} ${x.type === "date" ? dayText(values[i]) : typeof values[i] === "number" ? grouped(values[i]) : values[i]}`).join(", ");
  if (!rows.length) return { rows, got: new Unclear("unknown", `the table "${id}" has no row for ${saw()}`, id) };
  if (rows.length > 1) return { rows, got: new Unclear("unknown", `the table "${id}" has ${rows.length} rows for ${saw()} (${rows.map((r) => r + 1).join(", ")}), and only one may fit`, id) };
  return { rows, got: t.rows[rows[0]].then };
}

function tableRow(c, id, given) { return rowsOf(c, id, given).got; }

// ---- where a rule looks

/** "xero.*.delete" fits any call of Xero that ends in delete. Records are written as people say them: "xero.CreditNote" is "Credit note". */
function watches(on, place) {
  const fits = (pattern, id) => pattern === id || (pattern.includes("*") && new RegExp(`^${pattern.split(/\*+/).map((x) => x.replace(/[.+?^${}()|[\]\\-]/g, "\\$&")).join(".*")}$`).test(id)), plain = (s) => s.toLowerCase().replace(/[^a-z\d.*]/g, "");
  if (place.answer || place.start) return on === (place.answer ? "answer" : "start");
  const effects = ["read", "create", "change", "delete", "send", "money", "access"], tool = on.startsWith("tool ") ? on.slice(5).trim() : !on.includes(".") && ![...effects, "write", "*", "answer", "start"].includes(on) ? on : undefined;
  if (place.tool !== undefined) return tool !== undefined && fits(tool, place.tool);
  if (on === "*") return true;
  if (on === "write") return place.effect !== "read";
  if (effects.includes(on)) return on === place.effect;
  return tool === undefined && on.includes(".") && (fits(on, place.call) || (place.record !== "" && fits(plain(on), plain(`${place.platform}.${place.record}`))));
}
