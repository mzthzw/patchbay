// What values and conditions of steps are written with, where they are more than a plain field. The same answers as
// src/runtime/values.ts, which test/exports/values.test.ts holds them to.

/** A field, or a field of a field. Over a list it gives that field of each of them. */
function get(from, ...path) {
  return path.reduce((v, name) => {
    if (Array.isArray(v)) return v.flatMap((x) => { const y = get(x, name); return y === undefined ? [] : y; });
    return typeof v === "object" && v !== null && Object.hasOwn(v, name) ? v[name] : undefined;
  }, from);
}

/** A name used inside a filter: the field of what is looked at, or of what is around it, or the value of that name outside. */
function own(name, around, outside) {
  const x = around.find((y) => typeof y === "object" && y !== null && !Array.isArray(y) && Object.hasOwn(y, name));
  return x ? x[name] : outside;
}

/** One of a list, counted from 0, or from the end with -1. */
function nth(from, i) { return Array.isArray(from) && typeof i === "number" ? from.at(i) : get(from, text(i)); }

function each(v) { return Array.isArray(v) ? v : empty(v) ? [] : typeof v === "object" ? Object.values(v) : [v]; }

function list(v) { return Array.isArray(v) ? v : empty(v) ? [] : [v]; }

/** Some fields of a record, or of each of a list. Those that are not there are left out. */
function pick(from, make) {
  const one = (x) => Object.fromEntries(Object.entries(make(x)).filter(([, v]) => v !== undefined));
  return Array.isArray(from) ? from.map(one) : empty(from) ? undefined : one(from);
}

function text(v) { return v === undefined || v === null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); }

function empty(v) { return v === undefined || v === null || v === "" || (typeof v === "object" && Object.keys(v).length === 0); }

/** Not there at all. A list with nothing in it is there. */
function absent(v) { return v === undefined || v === null || v === ""; }

/** A number, or one written as text: 1200, "1200.50", "1,200.50". */
function isNumber(v) { return typeof v === "number" ? Number.isFinite(v) : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(/^\s*-?\d{1,3}(,\d{3})+(\.\d+)?\s*$/.test(v) ? v.replace(/,/g, "") : v)); }

/** A field of each of a list, or nothing where one of them lacks it: such a list cannot be added up. */
function allOfField(from, ...path) {
  const each = (v, name) => { if (!Array.isArray(v)) return get(v, name); const got = v.map((x) => each(x, name)); return got.some(absent) ? undefined : got.flat(); };
  return path.reduce(each, from);
}

/** A list to be counted or added up, or nothing where there is none. */
function listOf(v) { return absent(v) ? undefined : list(v); }

function eachOf(v) { return absent(v) ? undefined : each(v); }

/** Why something could not be worked out: "steps.get.terms is missing". `parts`: what it is made of, by name. */
function lackOf(got, parts) {
  if (got !== undefined) return undefined;
  const [name, v] = parts.find((p) => empty(p[1])) ?? parts.find((p) => !isNumber(p[1]) && !isDate(p[1])) ?? parts.at(-1), s = typeof v === "string" ? `"${v}"` : JSON.stringify(v);
  return empty(v) ? `${name} is missing` : `${name} is ${s.length > 60 ? `${s.slice(0, 57)}...` : s}`;
}

/** How many of a list a filter could not tell, and why: they are not among those it let through. */
function untold(of, name, test) {
  const all = list(of), why = all.map(test).filter((x) => x);
  return why.length ? `${why.length} of the ${all.length} in ${name} could not be told: ${why[0]}` : undefined;
}

/** Each part that could not be worked out, with why. One that hangs on an answer still to come is not looked at. */
function said(gaps) {
  return [...new Set(gaps.flatMap(([at, why]) => { let w; try { w = why(); } catch { /* It is told where the value itself is read. */ } return w ? [`${at ? `${at}: ` : ""}${w}`] : []; }))];
}

/** A condition, with why it could not be told where it could not. */
function known(when, why) { return Object.assign(when, { why }); }

/** What a call is given. It is not sent with a part left out that could not be worked out. */
function sure(given, gaps) {
  const not = said(gaps);
  if (not.length) throw Object.assign(new Error(not.join("; ")), { lacks: true });
  return given;
}

/** An answer with what could not be worked out said beside it, so that nobody has to guess why it is not there. */
function withGaps(value, gaps) {
  const not = said(gaps);
  if (!not.length) return value;
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...(empty(value) || value === false ? {} : { answer: value }), not_known: not };
  // A "no" that was never worked out is no answer.
  return { ...Object.fromEntries(Object.entries(value).filter(([k, v]) => v !== false || !not.some((n) => n.startsWith(`${k}: `)))), not_known: not };
}

function truthy(v) { return !empty(v) && v !== false && v !== 0 && v !== "false"; }

function number(v) {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v.replace(/,/g, "")) : v === true ? 1 : NaN;
  if (Number.isNaN(n)) throw new Error(`${v === undefined ? "nothing" : JSON.stringify(v)} is not a number`);
  return n;
}

/** Vendors write dates in three ways: 2026-03-31, 2026-03-31T09:00:00Z and /Date(1774915200000)/. */
function isDate(v) { return typeof v === "string" && /^(\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?|\/Date\((-?\d+)(?:[+-]\d{4})?\)\/)$/.test(v); }

function time(v) {
  if (typeof v === "number") return v > 1e11 ? v : v * 1000;
  const ms = typeof v === "string" ? /^\/Date\((-?\d+)/.exec(v) : null;
  const t = ms ? Number(ms[1]) : typeof v === "string" ? Date.parse(/[T ]/.test(v) && !/(Z|[+-]\d\d:?\d\d)$/.test(v) ? `${v.replace(" ", "T")}Z` : v) : NaN;
  if (Number.isNaN(t)) throw new Error(`${JSON.stringify(v)} is not a date`);
  return t;
}

function dayOf(v) { return new Date(time(v)).toISOString().slice(0, 10); }

/** So many times a length of time later: `now + input.weeks * 1 week`. Half a day is twelve hours, and a number of days that is missing, or is no number, is not nought days. */
function longer(from, each, by, unit, over) {
  if (!isNumber(by) || (over && number(by) === 0)) return undefined;
  const n = over ? each / number(by) : each * number(by);
  if (Number.isInteger(n) || unit === "minute" || unit === "hour") return later(from, n, unit);
  if (unit === "month" || unit === "year") throw new Error(`${Math.abs(n)} ${unit}s is no stretch of time that can be counted`);
  return later(from, n * (unit === "week" ? 168 : 24), "hour");
}

/** So many minutes, hours, days, weeks, months or years on, or back with a number below nothing. */
function later(from, n, unit) {
  if (empty(from)) return undefined;
  const whole = typeof from === "string" && from.length === 10, d = new Date(time(from));
  if (unit === "minute" || unit === "hour") { d.setTime(d.getTime() + n * (unit === "hour" ? 36e5 : 6e4)); return Number.isNaN(d.getTime()) ? undefined : d.toISOString(); }
  if (unit === "day" || unit === "week") d.setUTCDate(d.getUTCDate() + n * (unit === "week" ? 7 : 1));
  else {
    // The 31st of a month and a month on is the last day of the next.
    const date = d.getUTCDate();
    d.setUTCDate(1);
    if (unit === "month") d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n);
    d.setUTCDate(Math.min(date, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  if (Number.isNaN(d.getTime())) return undefined;
  return whole ? d.toISOString().slice(0, 10) : d.toISOString();
}

/** Below nothing, nothing, or above: dates by time, numbers by size, anything else as text. */
function compare(a, b) {
  if (isDate(a) && isDate(b)) return a.length === 10 || b.length === 10 ? dayOf(a).localeCompare(dayOf(b)) : time(a) - time(b);
  if ([a, b].every((v) => typeof v === "number" || (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))))) return Number(a) - Number(b);
  return text(a).localeCompare(text(b));
}

function same(a, b) { return a === b || (empty(a) && empty(b)) || (typeof a !== "object" && typeof b !== "object" && !empty(a) && !empty(b) && compare(a, b) === 0); }

// Nothing is neither above nor below: a missing date does not count as overdue.
function above(a, b) { return !empty(a) && !empty(b) && compare(a, b) > 0; }

function below(a, b) { return !empty(a) && !empty(b) && compare(a, b) < 0; }

function atLeast(a, b) { return !empty(a) && !empty(b) && compare(a, b) >= 0; }

function atMost(a, b) { return !empty(a) && !empty(b) && compare(a, b) <= 0; }

function contains(a, b) { return Array.isArray(a) ? a.some((x) => same(x, b)) : text(a).toLowerCase().includes(text(b).toLowerCase()); }

/** Words with nothing after them are still words. A day or an amount with nothing added is not known. */
function plus(a, b) {
  const words = (v) => typeof v === "string" && v !== "" && !isDate(v) && !isNumber(v);
  if (empty(a) || empty(b)) return words(a) || words(b) ? text(a) + text(b) : undefined;
  if ((isDate(a) && (typeof b === "number" || /^\d/.test(text(b)))) || (isDate(b) && isNumber(a))) return undefined;
  return (typeof a === "string" || typeof b === "string") && !(isNumber(a) && isNumber(b)) ? text(a) + text(b) : round(number(a) + number(b), 6);
}

function minus(a, b) { return empty(a) || empty(b) ? undefined : round(number(a) - number(b), 6); }

function times(a, b) { return empty(a) || empty(b) ? undefined : round(number(a) * number(b), 6); }

function dividedBy(a, b) { return empty(a) || empty(b) || number(b) === 0 ? undefined : round(number(a) / number(b), 6); }

function negative(v) { return empty(v) ? undefined : -number(v); }

function round(v, ...more) {
  const places = more.length ? more[0] : 0;
  if (empty(v) || empty(places)) return undefined;
  const n = number(v), m = 10 ** number(places);
  return Math.round((n + Number.EPSILON * Math.sign(n)) * m) / m;
}

/** A list that is not there is not an empty one. */
function count(v) { return Array.isArray(v) ? v.length : absent(v) ? undefined : empty(v) ? 0 : 1; }

function sum(v) { return absent(v) || list(v).some(absent) ? undefined : round(list(v).reduce((t, x) => t + number(x), 0), 6); }

function largest(v) { return list(v).reduce((m, x) => (m === undefined || compare(x, m) > 0 ? x : m), undefined); }

function smallest(v) { return list(v).reduce((m, x) => (m === undefined || compare(x, m) < 0 ? x : m), undefined); }

function first(v) { return Array.isArray(v) ? v[0] : v; }

function last(v) { return Array.isArray(v) ? v.at(-1) : v; }

function join(v, by = ", ") { return list(v).filter((x) => !empty(x)).map(text).join(text(by)); }

function unique(v) { return absent(v) ? undefined : [...new Map(list(v).map((x) => [JSON.stringify(x), x])).values()]; }

function lower(v) { return text(v).toLowerCase(); }

function upper(v) { return text(v).toUpperCase(); }

function date(v) { return empty(v) ? undefined : dayOf(v); }

function days(a, b) { return empty(a) || empty(b) ? undefined : Math.round((Date.parse(dayOf(b)) - Date.parse(dayOf(a))) / 864e5); }

function or(a, b) { return empty(a) ? b : a; }
