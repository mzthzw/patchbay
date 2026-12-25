// What an agent may do, as JavaScript for any target that runs code: its rule books, the limits set on single calls, and for
// each call whether it goes ahead or asks. src/exports/code/check.js takes calls past them.
import type { Operation } from "../catalogue/types.ts";
import type { PlatformUse } from "../blueprint/types.ts";
import type { Rule, RuleBook, Who } from "../rules/types.ts";
import { may } from "../runtime/access.ts";
import { approver } from "../runtime/doing.ts";
import { approvalsOf, capsOf } from "../runtime/settings.ts";
import { hoursOf, weekOf } from "./code/tree.ts";
import { value } from "./code/values.ts";
import { bookJs, type ReadCoins } from "./code/js.ts";
import { bookOnMoney, countedAt, countedIn, onMoney, written, type Counted } from "./coins.ts";
import { callOf, held, howOf, inline, nameOf, rulesOn, toolCode, type ToolCode } from "./tool.ts";
import type { Whole } from "./types.ts";

const text = (v: unknown) => JSON.stringify(v);
/** One call that the rules themselves make, to know a fact or to find who must say yes. */
export interface RuleRead { id: string; op: Operation; use: PlatformUse; how: Record<string, unknown> }
export interface RulesCode {
  js: string; reads: RuleRead[];
  /** Everybody who may be asked, by the key the question carries: "person", "keeper", "credit-managers". */
  asked: { key: string; label: string; about?: string; people?: string[] }[];
  /** Whether anything is counted, looked at by a second model, or cut by who asks. */
  counts: boolean; reader: boolean; only: boolean;
  /** Whether a rule watches what is said to people, or what starts it, and whether one looks back at calls made earlier in a conversation. */
  answers: boolean; starts: boolean; back: boolean;
}

/** `when`, `most` and the guards of a blueprint, as rules of a book of its own. */
export function ownBook(whole: Whole, ids: string[]): RuleBook | undefined {
  const b = whole.blueprint, rules: Rule[] = [];
  for (const id of ids) {
    const { op, use } = callOf(whole, id), m = may(b, op, { platform: nameOf(use), ...held(whole) }), n = rules.length;
    if (m.when) rules.push({ id: `ACCESS-${n + 1}`, says: `${op.title}: only when ${m.when}`, on: op.id, when: `not (${m.when})`, then: { do: "stop", tell: `This call is on only when ${m.when}.` } });
    if (m.most) rules.push({ id: `ACCESS-${n + 2}`, says: `${op.title}: at most ${m.most.n} for each ${m.most.per}`, on: op.id, then: { do: "limit", most: m.most.n, of: "calls", per: m.most.per } });
  }
  b.guards?.own?.forEach((o, i) => rules.push({ id: `OWN-${i + 1}`, says: `"${o.field}" must be the person's own.`, on: o.call, when: `${o.field} is empty or ${o.is} is empty or ${o.field} != ${o.is}`, then: { do: "stop", tell: `"${o.field}" must be the person's own` } }));
  b.guards?.limits?.forEach((l, i) => {
    if (l.calls !== undefined) rules.push({ id: `LIMIT-${i + 1}`, says: `At most ${l.calls} calls for each ${l.per}.`, on: "*", then: { do: "limit", most: l.calls, of: "calls", per: l.per } });
    if (l.writes !== undefined) rules.push({ id: `LIMIT-${i + 1}-WRITES`, says: `At most ${l.writes} writes for each ${l.per}.`, on: "write", then: { do: "limit", most: l.writes, of: "calls", per: l.per } });
  });
  return rules.length ? { patchbay: 1, name: "own", title: "Limits set on single calls", about: "", rules } : undefined;
}

/** Everybody a rule book may name. */
const whoIn = (who: Who): Exclude<Who, Who[]>[] => (Array.isArray(who) ? who.flatMap(whoIn) : [who]);

export function rulesCode(whole: Whole, tools: ToolCode[] = whole.blueprint.tools.map((t) => toolCode(whole, t))): RulesCode {
  const b = whole.blueprint, made = [...new Map(tools.flatMap((t) => t.calls).map((c) => [c.id, c])).values()], own = ownBook(whole, made.map((c) => c.id));
  // Only the rules that can come up: those on a call it makes, on a tool of its own, on an answer or a start.
  const books = whole.books.map((k) => ({ ...k, rules: k.rules.filter((r) => [r.on].flat().some((on) => typeof on === "string" && /^(answer|start)$|^tool /.test(on.trim())) || made.some((c) => rulesOn({ ...whole, books: [{ ...k, rules: [r] }] }, c.op, c.use).length)) }));
  const all = [...(own ? [{ ...own, own: true }] : []), ...books], acts = books.flatMap((k) => k.rules.map((r) => r.then));

  const reads = new Map<string, RuleRead>(), people: string[] = [], asked = new Map<string, RulesCode["asked"][number]>();
  const read = (id: string, given: unknown) => { const { op, use } = callOf(whole, id), had = reads.get(id); if (!had) reads.set(id, { id, op, use, how: howOf(whole, op, use, may(b, op, { platform: nameOf(use), ...held(whole) }), 1, given) }); };
  // A read for a rule takes the same fields whichever fact asks.
  for (const k of books) for (const [name, f] of Object.entries(k.facts ?? {})) for (const r of f.read === undefined ? [] : typeof f.read.call === "string" ? [f.read as { call: string; with?: unknown }] : Object.values(f.read as unknown as Record<string, { call: string; with?: unknown }>)) if (k.rules.some((x) => text(x).includes(name)) || text([k.words, k.tables]).includes(name)) read(r.call, r.with ?? {});
  const set = approvalsOf(b), cap = capsOf(b).amount, moves = made.some((c) => c.op.effect === "money"), two = moves ? set.two : undefined, next = set.nobody === "stand-in", known = (v: string | undefined): Who[] => (v && !v.trim().startsWith("=") ? [{ group: v.trim() }] : []);
  const twice = moves && b.guards?.twice !== "mark";
  const last = approver(b), named = [...(two || twice || made.some((c) => c.may.go === "ask") ? [last] : []), ...known(two?.who), ...(next || (moves && (two || set.notOwn === "no")) ? known(set.standIn) : []), ...acts.flatMap((t) => (t.do === "ask" ? [t.who, ...(t.late?.do === "ask" ? [t.late.who] : [])] : []))].flatMap(whoIn);
  const tables = books.flatMap((k) => (k.tables ?? []).flatMap((t) => t.out.filter((o) => o.type === "who").flatMap((o) => t.rows.flatMap((r) => String(r.then[o.name] ?? "").split(",").map((x) => x.trim()).filter(Boolean)))));
  const groups = Object.assign({}, ...books.map((k) => k.groups ?? {})) as NonNullable<RuleBook["groups"]>;
  for (const w of [...named, ...tables.map((g): Exclude<Who, Who[]> => (g === "person" ? "person" : { group: g }))]) {
    if (w === "person") { asked.set("person", { key: "person", label: "the person who asked" }); if (b.starts.some((s) => s.on !== "message") || b.flows?.length) asked.set("keeper", { key: "keeper", label: "whoever looks after it", about: "Asked when it began by itself and nobody is there." }); } else if ("group" in w) { const g = groups[w.group]; asked.set(w.group.toLowerCase(), { key: w.group.toLowerCase(), label: w.group, ...(g?.about ? { about: g.about } : {}), ...(g?.people?.length ? { people: g.people } : {}) }); } else if ("call" in w) {
      const at = `${w.call}#${people.length + 1}`;
      read(w.call, w.with ?? {});
      people.push(`    ${text(at)}: { who: ${text(JSON.stringify(w))}, call: ${text(w.call)}, with: ({ person, setting, today }) => (${value(w.with ?? {}, 2)}), field: ${text(w.field.replace(/^result\./, ""))} },`);
    }
  }
  const watched = (what: string) => books.some((k) => k.rules.some((r) => [r.on].flat().includes(what)));
  // What each call counts its amounts in, where a rule or a limit turns on one or where it counts in pence, which nobody should have to read.
  const minds = onMoney(whole), spoken = new Set(text(books.map((k) => [k.facts, k.words, k.tables, k.rules])).match(/[\p{L}_$][\p{L}\p{N}_$-]*/gu)), given = written(whole);
  const coins = (id: string, op: Operation, use: PlatformUse, fixed: string[]): { coins?: Counted } => { const all = given.filter((x) => x.call === id), tops = all.length && all.every((x) => typeof x.with === "object") ? new Set([...fixed, ...all.flatMap((x) => Object.keys(x.with as object))]) : undefined, c = countedIn(op, use, tops, minds ? spoken : undefined); return c && (minds || (op.effect !== "read" && (c.other === "smallest" || Object.values(c.as ?? {}).includes("smallest")))) ? { coins: c } : {}; };
  const line = (id: string, op: Operation, use: PlatformUse, more: Record<string, unknown>) => `    ${text(id)}: ${inline({ id: op.id, ...more, platform: whole.platforms[use.id]!.name, record: op.record, effect: op.effect, ...coins(id, op, use, Object.keys((more.send as { fixed?: object } | undefined)?.fixed ?? {}).map((k) => k.split(".")[0]!)) })},`;
  const table = made.map((c) => { const m = may(b, c.op, { platform: nameOf(c.use), ...held(whole) }); return line(c.id, c.op, c.use, { title: c.op.title, go: m.go, level: m.level, from: m.from || m.level, says: m.says[0]!.toUpperCase() + m.says.slice(1), ...(m.send ? { send: m.send } : {}) }); });
  for (const r of reads.values()) if (!made.some((c) => c.id === r.id)) table.push(`    ${text(r.id)}: ${inline(r.how)},`); else { const i = made.findIndex((c) => c.id === r.id); table[i] = table[i]!.replace(/ \},$/, `, ...${inline(r.how)} },`); }
  const uses = [`    // ${made.length ? "Each call it may make: whether it goes ahead or asks, and the setting that says so." : "It makes no calls."}`];
  const readCoins: ReadCoins = (id, path) => { const { op, use } = callOf(whole, id), c = countedAt(op, use, path); return { coins: c, ...((c.as?.[path.join(".")] ?? c.other ?? "unsure") === "unsure" ? { platform: whole.platforms[use.id]!.name } : {}) }; };
  const { spend } = b.rules, over = b.handover?.over, up = (c: string | undefined) => (c ? { currency: c.toUpperCase() } : {}), counted = table.some((l) => l.includes(" coins: {"));
  const money = [
    ...(books.some(bookOnMoney) ? ["coin: coinOf"] : []), ...(counted ? ["written: asWritten"] : []), ...(b.tools.some((t) => typeof t.ask === "object") ? ["over: askOver"] : []),
    ...(spend || over || (cap && moves) ? [`moving: (...one) => moving(${inline({ ...(cap && moves ? { cap: { amount: cap.most, currency: cap.currency.toUpperCase() } } : {}), ...(over ? { over: { amount: over.amount, ...up(over.currency) } } : {}), ...(spend ? { spend: { perDay: spend.perDay, ...up(spend.currency) } } : {}) })}, ...one)`] : []),
    ...(twice ? ["twice: { same: sameMoney, went: wentBefore }"] : []),
    ...(two ? [`two: (...one) => secondFor(${inline({ over: two.over, currency: two.currency.toUpperCase() })}, ...one)`] : []),
  ];
  // What the settings add to every yes, over what a rule book asks for.
  const whoFrom = (v: string) => `({ person, setting, today }) => ${value(v)}`, agree = [
    ...(moves && set.notOwn === "no" ? ["notOwn: true"] : []), ...(two?.who ? [`two: ${whoFrom(two.who)}`] : []), ...(set.standIn ? [`standIn: ${whoFrom(set.standIn)}`] : []),
    ...(set.expires ? [`within: ${text(set.expires)}`, `clock: ${inline({ zone: b.starts.flatMap((s) => ("zone" in s && s.zone ? [s.zone] : []))[0] ?? "UTC", week: weekOf(undefined), hours: hoursOf(undefined), off: [] })}`] : []), ...(set.expires && next ? ["next: true"] : []),
  ];
  const js = [
    ...all.map((k, i) => bookJs(k, i || !own ? `book${all.length > (own ? 2 : 1) ? i + (own ? 0 : 1) : ""}` : "limits", readCoins)),
    `const rules = {`,
    `  books: [${all.map((k, i) => (i || !own ? `book${all.length > (own ? 2 : 1) ? i + (own ? 0 : 1) : ""}` : "{ ...limits, own: true }")).join(", ")}],`,
    ...(last === "person" ? [] : [`  approver: ${text(last)},`]),
    `  calls: {`, ...uses, ...table, `  },`,
    ...(money.length ? [`  // How amounts are read: each platform counts in pounds or in pence, as "coins" says beside its calls.`, `  money: { ${money.join(", ")} },`] : []),
    ...(agree.length ? [`  // What the settings add to a yes: a second person, nobody for their own request, how long a question stands.`, `  agree: { ${agree.join(", ")} },`] : []),
    `  people: {${people.length ? `\n${people.join("\n")}\n  ` : ""}},`,
    `};`,
  ].join("\n");
  return { js, reads: [...reads.values()], asked: [...asked.values()], counts: !!own?.rules.some((r) => r.then.do === "limit") || acts.some((t) => t.do === "limit") || !!spend || twice, reader: books.some((k) => k.rules.some((r) => r.held === "read" || (r.when === undefined && [r.on].flat().includes("answer") && ["stop", "ask"].includes(r.then.do)))), only: acts.some((t) => t.do === "only"), answers: watched("answer"), starts: watched("start"), back: made.some((c) => c.how.kept) };
}
