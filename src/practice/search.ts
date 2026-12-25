// The words of a search box that are more than words: `subject:bill`, `in:inbox`, `newer_than:2d`. What each looks at is
// in notes.ts, because only somebody who knows the platform could say.
import { addDays } from "../runtime/values.ts";
import { isObject } from "../runtime/calls.ts";
import { order, type Now } from "./filter.ts";
import type { Word } from "./notes.ts";

const plain = (v: unknown) => String(v ?? "").toLowerCase();
/** Everything at a path, through lists: payload.parts.filename. */
function all(v: unknown, at: string[]): unknown[] {
  if (Array.isArray(v)) return v.flatMap((x) => all(x, at));
  if (!at.length) return v === undefined || v === null ? [] : [v];
  return isObject(v) ? all(v[at[0]!], at.slice(1)) : [];
}
const UNIT: Record<string, number> = { d: 1, m: 30, y: 365 };

/** Whether a record is one of those a word asks for, or undefined where the word asks nothing. */
export function wordTest(w: Word, value: string, now: Now): ((record: unknown) => boolean) | undefined {
  let want = w.as?.[value.toLowerCase()] ?? value;
  if (want === "") return undefined;
  const not = want.startsWith("-") && want !== value; if (not) want = want.slice(1);
  if (w.upper) want = want.toUpperCase();
  const ago = /^(\d+)([dmy])$/.exec(want), day = ago ? addDays(now.today, -Number(ago[1]) * UNIT[ago[2]!]!) : want.replace(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/, (_, y: string, m: string, d: string) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`);
  // An address may be asked for by its owner alone.
  const mine = /^me$/i.test(want) ? now.me.map(plain) : undefined;
  const when = (x: unknown) => order(typeof x === "string" && /^\d{10,}$/.test(x) ? Number(x) : x, /^\d{9,10}$/.test(day) ? Number(day) * 1000 : day);
  return (record) => {
    let have = all(record, w.at.split("."));
    if (w.named) have = have.filter((x) => isObject(x) && plain(x.name) === plain(w.named)).map((x) => (x as { value?: unknown }).value);
    const hit = w.is === "there" ? have.some((x) => plain(x) !== "")
      : w.is === "holds" ? have.some((x) => plain(x) === plain(want))
      : w.is === "has" ? have.some((x) => (mine ? mine.some((m) => plain(x).includes(m)) : plain(x).includes(plain(want))))
      : have.some((x) => { const o = when(x); return o !== undefined && (w.is === "since" || w.is === "newer than" ? o >= 0 : o < 0); });
    return hit !== not;
  };
}

/**
 * A search asked field by field with a word for how: `{ "@operator": "startsWith", searchValue: "Mar" }`.
 * Undefined where the word is not one of those known here.
 */
export function operatorTest(how: string, want: unknown, to: unknown): ((have: unknown) => boolean) | undefined {
  const not = /^(not|doesNot|none)(?=[A-Z])/.exec(how)?.[1], word = how === "isNot" ? "is" : not && !/^notEmpty$/.test(how) ? how.slice(not.length).replace(/^./, (c) => c.toLowerCase()) : how;
  const turned = how === "isNot" || (!!not && how !== "notEmpty");
  const ids = (v: unknown): unknown[] => (Array.isArray(v) ? v.flatMap(ids) : isObject(v) ? Object.entries(v).filter(([k, x]) => /^@?(internalId|externalId|scriptId|id|name)$/i.test(k) && typeof x !== "object").map(([, x]) => x) : v === undefined || v === null ? [] : [v]);
  const mine = ids(want).map(plain), first = mine[0] ?? "", cmp = (x: unknown, y: unknown) => order(x, y);
  const on = (x: unknown, y: unknown) => String(x ?? "").slice(0, 10) === String(y ?? "").slice(0, 10);
  const tests: Record<string, (x: unknown) => boolean> = {
    is: (x) => ids(x).some((v) => plain(v) === first), of: (x) => ids(x).some((v) => mine.includes(plain(v))), anyOf: (x) => ids(x).some((v) => mine.includes(plain(v))),
    contain: (x) => plain(x).includes(first), contains: (x) => plain(x).includes(first), hasKeywords: (x) => first.split(/\s+/).every((w) => plain(x).includes(w)),
    startWith: (x) => plain(x).startsWith(first), startsWith: (x) => plain(x).startsWith(first),
    empty: (x) => plain(x) === "", notEmpty: (x) => plain(x) !== "",
    equalTo: (x) => cmp(x, want) === 0, greaterThan: (x) => (cmp(x, want) ?? -1) > 0, greaterThanOrEqualTo: (x) => (cmp(x, want) ?? -1) >= 0, lessThan: (x) => (cmp(x, want) ?? 1) < 0, lessThanOrEqualTo: (x) => (cmp(x, want) ?? 1) <= 0,
    between: (x) => (cmp(x, want) ?? -1) >= 0 && (cmp(x, to) ?? 1) <= 0, within: (x) => (cmp(x, want) ?? -1) >= 0 && ((cmp(x, to) ?? 1) <= 0 || on(x, to)),
    on: (x) => on(x, want), after: (x) => (cmp(x, want) ?? -1) > 0 && !on(x, want), before: (x) => (cmp(x, want) ?? 1) < 0 && !on(x, want), onOrAfter: (x) => (cmp(x, want) ?? -1) >= 0 || on(x, want), onOrBefore: (x) => (cmp(x, want) ?? 1) <= 0 || on(x, want),
  };
  const test = Object.hasOwn(tests, word) ? tests[word] : undefined;
  return test && ((x) => test(x) !== turned);
}
