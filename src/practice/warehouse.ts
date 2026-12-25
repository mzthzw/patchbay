// Data warehouses: every table is the customer's own, and one call takes a statement in SQL and gives the rows back in the
// warehouse's own way. A test names the tables: `given: { snowflake.BRANCH_USE: [{ BRANCH: ALD, SEATS: 40 }] }`.
//
// What a statement may say here: SELECT with columns, *, DISTINCT, COUNT, SUM, MIN, MAX and AVG, WHERE, GROUP BY, ORDER BY,
// LIMIT and OFFSET, on one table. The rest is said to be beyond practice, never guessed at.
//   Snowflake   https://docs.snowflake.com/en/developer-guide/sql-api/handling-responses and …/submitting-requests
//   BigQuery    https://cloud.google.com/bigquery/docs/reference/rest/v2/jobs/query and …/parameterized-queries
import { BeyondPractice, FilterError, readFilter, type Now } from "./filter.ts";

export type Row = Record<string, unknown>;
export class Refused extends Error { status: number; code: string; constructor(status: number, code: string, says: string) { super(says); this.status = status; this.code = code; } }
interface Column { name: string; type: string; values: unknown[] }
export interface House {
  /** The end of the id of the call that takes a statement, and what it is called in its body. */
  call: string; text: string;
  /** How a name is written where it needs to be, and whether names are put in capitals where it is not. */
  quote: string; capitals: boolean;
  /** The statement's blanks and what goes in each. */
  blanks(sent: Row): (blank: string, n: number) => unknown;
  noTable(name: string): Refused; noColumn(name: string): Refused; wrong(says: string): Refused;
  type(v: unknown): string;
  answer(columns: Column[], rows: number, sent: Row, asked: Row, now: number): Row;
}
const isObject = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const DAY = /^\d{4}-\d\d-\d\d$/, MOMENT = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/, moment = (s: string) => Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s.replace(" ", "T")}Z`);
const written = (at: number, how: string) => { const s = new Date(at).toISOString(), part: Record<string, string> = { YYYY: s.slice(0, 4), MM: s.slice(5, 7), DD: s.slice(8, 10), HH24: s.slice(11, 13), MI: s.slice(14, 16), SS: s.slice(17, 19) }; return how.replace(/YYYY|MM|DD|HH24|MI|SS/g, (k) => part[k]!); };

const snowflake: House = {
  call: "sqlapi.statements.submit", text: "statement", quote: '"', capitals: true,
  blanks: (sent) => (blank, n) => {
    if (blank !== "?") return undefined;
    const b = isObject(sent.bindings) ? sent.bindings[String(n)] : undefined;
    if (!isObject(b)) throw new Refused(422, "002049", `SQL compilation error: Bind variable ? not set. Number ${n} needs bindings: { "${n}": { type: TEXT, value: "..." } }`);
    const { type, value } = b, not = () => new Refused(422, "100037", `${type} value '${value}' is not recognized`);
    if (value === null) return null;
    if (typeof value !== "string") throw new Refused(400, "391902", `The values of the bind variables must be strings, and number ${n} is ${JSON.stringify(value)}`);
    switch (String(type).toUpperCase()) {
      case "TEXT": return value;
      case "FIXED": case "REAL": case "DECFLOAT": if (!value.trim() || Number.isNaN(Number(value))) throw not(); return Number(value);
      case "BOOLEAN": if (!/^(true|false)$/i.test(value)) throw not(); return /^t/i.test(value);
      case "DATE": if (!/^-?\d+$/.test(value)) throw not(); return new Date(Number(value)).toISOString().slice(0, 10);
      case "TIMESTAMP_NTZ": case "TIMESTAMP_LTZ": case "TIMESTAMP_TZ": if (!/^-?\d+( \d+)?$/.test(value)) throw not(); return new Date(Number(value.split(" ")[0]) / 1e6).toISOString();
      default: throw new BeyondPractice(`a bound value of the type ${type}`);
    }
  },
  noTable: (n) => new Refused(422, "002003", `SQL compilation error: Object '${n.toUpperCase()}' does not exist or not authorized. (Practice knows the tables a test gives, as snowflake.${n.split(".").at(-1)})`),
  noColumn: (n) => new Refused(422, "000904", `SQL compilation error: invalid identifier '${n.toUpperCase()}'`),
  wrong: (says) => new Refused(422, "001003", `SQL compilation error: ${says}`),
  type: (v) => (typeof v === "number" ? (Number.isInteger(v) ? "FIXED" : "REAL") : typeof v === "boolean" ? "BOOLEAN" : typeof v === "object" ? "VARIANT" : DAY.test(String(v)) ? "DATE" : MOMENT.test(String(v)) ? "TIMESTAMP_NTZ" : "TEXT"),
  answer(columns, rows, sent, asked, now) {
    const how = isObject(sent.parameters) ? sent.parameters : {}, form = (k: string) => (typeof how[k] === "string" && how[k] ? (how[k] as string) : undefined), id = `01b2c3d4-0000-4000-8000-${String(now).slice(-12).padStart(12, "0")}`;
    // Every value is a text. A day is the number of days since 1970, unless the request says how days are to be written.
    const put = (v: unknown, type: string): string | null => {
      if (v === null || v === undefined) return asked.nullable === false || asked.nullable === "false" ? "null" : null;
      if (type === "DATE") { const f = form("date_output_format"), at = moment(`${String(v)}T00:00:00Z`); return f ? written(at, f) : String(at / 864e5); }
      if (type === "TIMESTAMP_NTZ") { const f = form("timestamp_ntz_output_format") ?? form("timestamp_output_format"), at = moment(String(v)); return f ? written(at, f) : `${(at / 1000).toFixed(9)}`; }
      return typeof v === "object" ? JSON.stringify(v) : String(v);
    };
    return {
      resultSetMetaData: { numRows: rows, format: "jsonv2", partitionInfo: [{ rowCount: rows, uncompressedSize: 0 }], rowType: columns.map((c) => ({ name: c.name, type: c.type, nullable: c.values.some((v) => v === null), ...(c.type === "FIXED" ? { precision: 38, scale: 0 } : {}) })) },
      data: Array.from({ length: rows }, (_, i) => columns.map((c) => put(c.values[i], c.type))),
      code: "090001", statementStatusUrl: `/api/v2/statements/${id}?requestId=${id}`, sqlState: "00000", statementHandle: id, message: "Statement executed successfully.", createdOn: now,
    };
  },
};

const bigquery: House = {
  call: "bigquery.jobs.query", text: "query", quote: "`", capitals: false,
  blanks(sent) {
    const all = Array.isArray(sent.queryParameters) ? sent.queryParameters.filter(isObject) : [];
    if (sent.useLegacySql !== false && (all.length || /`/.test(String(sent.query)))) throw this.wrong("this is GoogleSQL, and the request is read as legacy SQL unless useLegacySql is false");
    return (blank, n) => {
      const p = blank === "?" ? all.filter((x) => x.name === undefined)[n - 1] : all.find((x) => x.name === blank.slice(1));
      if (!p) throw this.wrong(blank === "?" ? "Query parameters are not enough for the number of positional parameters" : `Query parameter '${blank.slice(1)}' not found`);
      const type = String(isObject(p.parameterType) ? p.parameterType.type : ""), v = isObject(p.parameterValue) ? p.parameterValue.value : undefined;
      if (/^(ARRAY|STRUCT|RANGE)$/i.test(type)) throw new BeyondPractice(`a parameter of the type ${type}`);
      if (!type) throw this.wrong(`Query parameter ${blank === "?" ? n : `'${blank.slice(1)}'`} has no parameterType`);
      if (v === undefined || v === null) return null;
      if (/^(INT64|FLOAT64|NUMERIC|BIGNUMERIC)$/i.test(type)) { if (Number.isNaN(Number(v))) throw this.wrong(`Invalid value for ${type}: ${v}`); return Number(v); }
      return /^BOOL/i.test(type) ? /^t/i.test(String(v)) : String(v);
    };
  },
  noTable: (n) => new Refused(404, "notFound", `Not found: Table ${n} was not found. (Practice knows the tables a test gives, as google-cloud.${n.split(".").at(-1)})`),
  noColumn: (n) => new Refused(400, "invalidQuery", `Unrecognized name: ${n}`),
  wrong: (says) => new Refused(400, "invalidQuery", says),
  type: (v) => (typeof v === "number" ? (Number.isInteger(v) ? "INTEGER" : "FLOAT") : typeof v === "boolean" ? "BOOLEAN" : typeof v === "object" ? "JSON" : DAY.test(String(v)) ? "DATE" : MOMENT.test(String(v)) ? "TIMESTAMP" : "STRING"),
  answer(columns, rows, _, asked, now) {
    // A moment comes as seconds since 1970, written as a power of ten: 1.7815068E9.
    const put = (v: unknown, type: string) => (v === null || v === undefined ? null : type === "TIMESTAMP" ? (moment(String(v)) / 1000).toExponential().replace("e+", "E") : typeof v === "object" ? JSON.stringify(v) : String(v));
    return {
      kind: "bigquery#queryResponse", schema: { fields: columns.map((c) => ({ name: c.name, type: c.type, mode: "NULLABLE" })) }, jobReference: { projectId: String(asked.projectId ?? ""), jobId: `job_${now}`, location: "EU" }, totalRows: String(rows),
      ...(rows ? { rows: Array.from({ length: rows }, (_, i) => ({ f: columns.map((c) => ({ v: put(c.values[i], c.type) })) })) } : {}), totalBytesProcessed: "0", jobComplete: true, cacheHit: false,
    };
  },
};

const HOUSES: Record<string, House> = { snowflake, "google-cloud": bigquery };
export const houseFor = (platform: string, ops: Iterable<{ id: string }>): House | undefined => { const h = HOUSES[platform]; return h && [...ops].some((o) => o.id.endsWith(h.call)) ? h : undefined; };

const last = (name: string) => name.split(".").at(-1)!;
const SUMS = /^(count|sum|min|max|avg)\s*\(\s*(distinct\s+)?([\s\S]+?)\s*\)$/i;
const compare = (a: unknown, b: unknown) => { const no = (v: unknown) => v === null || v === undefined; return no(a) || no(b) ? Number(no(a)) - Number(no(b)) : typeof a === "number" && typeof b === "number" ? a - b : String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0; };

/** What the warehouse answers to a statement. `tables`: those the test gave, by the last part of their name in small letters. */
export function ask(house: House, tables: Map<string, Row[]>, sent: Row, asked: Row, now: Now & { ms: number }): Row {
  const source = String(sent[house.text] ?? "").trim().replace(/;\s*$/, ""), fill = house.blanks(sent), held: unknown[] = [];
  if (!source) throw house.wrong("Empty SQL statement.");
  // Texts, bound values and quoted names are put aside first, so that nothing in them is read as part of the statement.
  const names: string[] = []; let n = 0;
  const bare = source.replace(/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\]|\\.|'')*'|"(?:[^"\\]|\\.|"")*"|`[^`]*`|\?|@[A-Za-z_]\w*/g, (m) => {
    if (/^(--|\/\*)/.test(m)) return " ";
    if (m[0] === house.quote) { names.push(m.slice(1, -1)); return `Q_${names.length - 1}_`; }
    held.push(m[0] === "'" || m[0] === '"' ? m.slice(1, -1).replace(/''/g, "'").replace(/\\(.)/g, "$1") : m === "?" ? fill("?", ++n) : fill(m, 0)); return `H_${held.length - 1}_`;
  }).replace(/;\s*$/, "").trim();
  const named = (s: string) => s.replace(/Q_(\d+)_/g, (_, i) => names[Number(i)]!), put = (v: unknown) => (v === null ? "null" : typeof v === "string" ? `'${v.replace(/\\/g, "\\\\").replace(/'/g, "''")}'` : String(v));
  const back = (s: string) => named(s).replace(/H_(\d+)_/g, (_, i) => put(held[Number(i)])).replace(/\bcurrent_date\b(\s*\(\s*\))?/gi, `'${now.today}'`).replace(/\bcurrent_timestamp\b(\s*\(\s*\))?/gi, `'${now.at ?? now.today}'`);
  if (bare.includes(";")) throw new BeyondPractice("more than one statement at a time");
  if (!/^select\b/i.test(bare)) throw new BeyondPractice(`a statement that begins with ${bare.split(/\s/)[0]!.toUpperCase()}; it reads with SELECT`);
  for (const [w, says] of [[/\bjoin\b/i, "JOIN, which puts tables together; give the test the table as it comes out"], [/\b(union|intersect|except)\b/i, "UNION and its kind"], [/\(\s*select\b/i, "a query inside a query"], [/\b(having|qualify|over\s*\()/i, "HAVING and OVER"]] as const) if (w.test(bare)) throw new BeyondPractice(says);
  const m = /^select\s+(distinct\s+)?([\s\S]+?)\s+from\s+([\w.$-]+)([\s\S]*)$/i.exec(bare); if (!m) throw house.wrong("a SELECT needs a FROM");
  let rest = m[4]!; const taken = (re: RegExp) => { const x = re.exec(rest); if (x) rest = rest.slice(0, x.index); return x?.[1]?.trim(); };
  if (rest.trim().startsWith(",")) throw new BeyondPractice("several tables at a time");
  const alias = /^\s+(?:as\s+)?(?!(?:where|group|order|limit|offset)\b)(\w+)/i.exec(rest); if (alias) rest = rest.slice(alias[0].length);
  const skip = taken(/\boffset\s+(\S+)(?:\s+rows?)?\s*$/i), most = taken(/\blimit\s+(\S+)\s*$/i), order = taken(/\border\s+by\s+([\s\S]+)$/i), group = taken(/\bgroup\s+by\s+([\s\S]+)$/i), where = taken(/^\s*where\s+([\s\S]+)$/i);
  if (rest.trim()) throw house.wrong(`syntax error near '${back(rest.trim()).slice(0, 24)}'`);

  const from = named(m[3]!), table = tables.get(last(from).toLowerCase()); if (!table) throw house.noTable(from);
  const columns = [...new Set(table.flatMap((r) => Object.keys(r)))], before = [alias && named(alias[1]!), last(from)].filter(Boolean).map((x) => `${x!.toLowerCase()}.`);
  const plain = (name: string) => { const s = named(name).trim(), b = before.find((x) => s.toLowerCase().startsWith(x)); return b ? s.slice(b.length) : s; };
  const column = (name: string) => { const s = plain(name), c = columns.find((k) => k.toLowerCase() === s.toLowerCase()); if (c === undefined && columns.length) throw house.noColumn(s); return c ?? s; };
  const cell = (r: Row, name: string) => r[column(name)] ?? null;

  let rows = table;
  if (where) {
    let f; try { f = readFilter<Row>(back(where), now, true); } catch (e) { if (e instanceof FilterError) throw house.wrong(e.message); throw e; }
    for (const x of f.fields) column(x); const test = f.test; rows = rows.filter((r) => test(r, (row, path) => { const c = columns.find((k) => k.toLowerCase() === plain(path).toLowerCase()); return c === undefined ? undefined : row[c]; }));
  }
  const split = (s: string) => s.split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean), shout = (s: string, x: string) => (house.capitals && !/Q_\d+_/.test(x) ? s.toUpperCase() : s);
  const picks = split(m[2]!).flatMap((x) => {
    if (/^(\w+\.)?\*$/.test(x)) return columns.map((c) => ({ name: shout(c, x), of: c, sum: undefined as RegExpExecArray | null | undefined }));
    const as = /^([\s\S]+?)\s+as\s+(\w+)$/i.exec(x) ?? /^([\w.()]+)\s+(\w+)$/.exec(x), of = (as?.[1] ?? x).trim(), sum = SUMS.exec(of);
    if (!sum && !/^[\w.$-]+$/.test(of)) throw new BeyondPractice(`${named(of)} among the columns`);
    if (!sum && /^H_\d+_$/.test(of)) throw new BeyondPractice("a fixed value among the columns");
    return [{ name: as ? shout(named(as[2]!), as[2]!) : sum ? (house.capitals ? named(of).toUpperCase() : `f${split(m[2]!).indexOf(x)}_`) : shout(last(plain(of)), of), of, sum }];
  });
  if (!sumsOf(picks) && !group) picks.forEach((p) => column(p.of));
  const total = (list: Row[], [, what, distinct, of]: RegExpExecArray): unknown => {
    if (of === "*") return list.length;
    let all = list.map((r) => cell(r, of!)).filter((v) => v !== null); if (distinct) all = [...new Map(all.map((v) => [JSON.stringify(v), v])).values()];
    if (/^count$/i.test(what!)) return all.length; if (!all.length) return null;
    if (/^(min|max)$/i.test(what!)) return all.reduce((a, b) => (compare(a, b) * (/^min$/i.test(what!) ? 1 : -1) <= 0 ? a : b));
    const nums = all.map(Number); if (nums.some(Number.isNaN)) throw house.wrong(`Numeric value '${all[nums.findIndex(Number.isNaN)]}' is not recognized`);
    const s = nums.reduce((a, b) => a + b, 0); return Number((/^avg$/i.test(what!) ? s / nums.length : s).toFixed(6));
  };
  type Line = { row: Row | undefined; list: Row[]; out: unknown[] };
  let lines: Line[];
  if (group || sumsOf(picks)) {
    const by = split(group ?? "").map((g) => (/^\d+$/.test(g) ? picks[Number(g) - 1]?.of ?? g : picks.find((p) => p.name.toLowerCase() === plain(g).toLowerCase() && !p.sum)?.of ?? g)).map(column);
    const lone = picks.find((p) => !p.sum && !by.includes(column(p.of))); if (lone) throw house.wrong(`'${lone.name}' is not a valid group by expression`);
    const sets = new Map<string, Row[]>(); for (const r of rows) { const k = JSON.stringify(by.map((c) => r[c] ?? null)); sets.set(k, [...(sets.get(k) ?? []), r]); }
    lines = (by.length ? [...sets.values()] : [rows]).map((list) => ({ row: list[0], list, out: picks.map((p) => (p.sum ? total(list, p.sum) : cell(list[0]!, p.of))) }));
  } else lines = rows.map((r) => ({ row: r, list: [r], out: picks.map((p) => cell(r, p.of)) }));
  if (m[1]) lines = [...new Map(lines.map((l) => [JSON.stringify(l.out), l])).values()];
  for (const o of split(order ?? "").reverse()) {
    const x = /^([\s\S]+?)(?:\s+(asc|desc))?(?:\s+nulls\s+(?:first|last))?$/i.exec(o)!, of = x[1]!.trim(), down = /^desc$/i.test(x[2] ?? "") ? -1 : 1, sum = SUMS.exec(of), at = /^\d+$/.test(of) ? Number(of) - 1 : picks.findIndex((p) => p.name.toLowerCase() === plain(of).toLowerCase());
    if (at < 0 && !sum) column(of); const key = (l: Line) => (at >= 0 ? l.out[at] : sum ? total(l.list, sum) : l.row ? cell(l.row, of) : null); lines.sort((a, b) => compare(key(a), key(b)) * down);
  }
  const whole = (s: string | undefined) => { if (s === undefined) return undefined; const v = Number(back(s)); if (!Number.isInteger(v) || v < 0) throw house.wrong(`'${back(s)}' is no number of rows`); return v; }, start = whole(skip) ?? 0, end = whole(most);
  lines = lines.slice(start, end === undefined ? undefined : start + end);
  return house.answer(picks.map((p, i) => { const values = lines.map((l) => l.out[i] ?? null), kinds = new Set(values.filter((v) => v !== null).map(house.type)); return { name: p.name, values, type: kinds.size === 1 ? [...kinds][0]! : [...kinds].every((k) => /^(FIXED|REAL)$/.test(k)) && kinds.size ? "REAL" : [...kinds].every((k) => /^(INTEGER|FLOAT)$/.test(k)) && kinds.size ? "FLOAT" : house.type("") }; }), lines.length, sent, asked, now.ms);
}
const sumsOf = (picks: { sum: unknown }[]) => picks.some((p) => p.sum);
