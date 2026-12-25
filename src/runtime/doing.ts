// One call of a platform, from what was asked for to what came back. Every call goes through here, whoever thought of it: a
// written tool, the agent finding its own way, a flow, a rule that needs a fact. First `look` says whether it may be made and
// who must say yes, without touching anything; then `make` makes it.
import type { Blueprint, CallUse, PlatformUse, Tool } from "../blueprint/types.ts";
import type { Operation } from "../catalogue/types.ts";
import { openRules } from "../rules/index.ts";
import { outside } from "../guards/outside.ts";
import type { Coins, RuleBook, Ruling, Who } from "../rules/types.ts";
import { may, seen, sending, type May } from "./access.ts";
import { fixed, isObject, isSetting, listAt, misfits, undoes } from "./calls.ts";
import { dayIn } from "./clock.ts";
import { breaks } from "./facts.ts";
import { nameOf, whoseFor, type Login } from "./logins.ts";
import { Unread, type Bytes, type Listed, type Moment, type Person, type Read, type RuleKeeper } from "./ports.ts";
import type { Recorder } from "./record.ts";
import { amountAt, amountIn, amountText, coinsIn, currencySeen, unsureOf, type Amount } from "./money.ts";
import { matches } from "./rules.ts";
import { goesTo } from "./shown.ts";
import { signed } from "./signed.ts";
import { update } from "./stores.ts";
import { empty, evaluate, same, text, waits, type Scope } from "./values.ts";
import { originOf } from "./live.ts";
import { keyed, repeatOf } from "./repeat.ts";
import { answer, build, listOf, nextPage, rowsOf, WireError, type Answer, type Reply, type Wire } from "./wire.ts";
import { realClock, type Clock, type Known, type World } from "./world.ts";
import { agreed } from "./yeses.ts";
import { before, saysTwice, went } from "./twice.ts";
import { caps, counted } from "./caps.ts";
import { dayText, measured, movesText, putDown, soFar, type SoFar } from "./sofar.ts";
import { manyOf } from "./many.ts";
import { approvalsOf, capsOf } from "./settings.ts";

/** What one piece of work happens in: whose it is, what went before it, and where it is written down. */
export interface Scene {
  w: World;
  rec: Recorder;
  /** Absent: it began by itself, with nobody there. */
  person?: Person | undefined;
  talk: string;
  /** Where the model is somebody else's, each tool is a run of its own, and this is what they count under together. */
  turn?: string;
  today: string;
  settings: Record<string, unknown>;
  before: Moment["before"];
  known: Pick<Known, "said" | "event" | "read">;
  signal?: AbortSignal | undefined;
  /** What a platform said this person has no right to, in this conversation. */
  shut: { platform: string; record: string; effect: string; ids: string[] }[];
  /** It carries a word to somebody, and what goes wrong with that is not told the same way. always: the blueprint lets it go without a yes. */
  told?: true | "always";
  /** Nobody is waiting for it there and then: it began by itself, or somebody asked for it long ago. */
  itself?: true;
  /** A person has the conversation, and what is worked out is for them: nothing is written. */
  draft?: true;
}

export interface Want {
  op: Operation; use: PlatformUse; given: Record<string, unknown>;
  tool?: Tool | undefined;
  /** The agent found it by itself. */
  found?: boolean | undefined;
  /** What a tool that asks over an amount works that out from. */
  scope?: Scope | undefined;
  /** The same for a second try at the same thing, and for nothing else. */
  key: string;
  step?: string | undefined; turn?: number | undefined; in?: string | undefined;
  pages?: number | undefined;
  /** What the blueprint itself says to send, before values were put in. */
  set?: unknown;
  yes?: { rule: string; by: Person; at: string }[] | undefined;
}
/** Somebody has to say yes. `rule`: the rule or setting that says so. */
export interface Asking { rule: string; says: string; who: Who; within?: string; late?: unknown; not?: string[]; from?: Record<string, string>; /** Somebody else than whoever said yes before. */ other?: true; /** Not whoever asked for it. */ notOwn?: true }
export interface Looked { want: Want; may: May; given: Record<string, unknown>; asks: Asking[]; say: string[]; hide: string[]; rulings: Ruling[]; moment: Moment; keepers: RuleKeeper[]; /** What went to the same place today, where money moves. */ day?: SoFar | undefined; /** Something here is measured with it. */ held?: boolean }

export type StopKind = "off" | "rule" | "wrong" | "no right" | "sign in" | "limit" | "failed" | "not known" | "gone" | "over";
/** It was not done, and why. `says` is for the model, which passes it on. */
export class Stopped extends Error {
  override name = "Stopped"; kind: StopKind; status: number | undefined; use: PlatformUse | undefined; rulings: Ruling[];
  constructor(kind: StopKind, says: string, more: { status?: number; use?: PlatformUse; rulings?: Ruling[] } = {}) { super(says); this.kind = kind; this.status = more.status; this.use = more.use; this.rulings = more.rulings ?? []; }
}

export const clockOf = (w: World): Clock => w.clock ?? realClock;
export const nobody: Person = { id: "", name: "nobody" };
export const platformName = (w: World, use: PlatformUse) => w.calls.platform(use.id)?.name ?? nameOf(use);
export const onOf = (op: Operation, use: PlatformUse) => ({ call: op.id, platform: nameOf(use), record: op.record, effect: op.effect });

/** The call an id stands for, with the entry of `platforms` it belongs to. A platform connected twice is told by its alias. */
export function find(w: Pick<World, "calls" | "blueprint">, id: string): { op: Operation; use: PlatformUse } | undefined {
  const dot = id.indexOf("."), head = id.slice(0, dot), use = w.blueprint.platforms.find((p) => nameOf(p) === head) ?? w.blueprint.platforms.find((p) => p.id === head);
  if (!use) return undefined;
  const op = w.calls.get(use.id + id.slice(dot));
  return op && { op, use };
}

// ---- may it be made

/** `when` and `most` of the nearest setting for a call, held to by the same judge as the rule books. */
const own = new WeakMap<World, Map<string, RuleKeeper>>();
function limitsOf(w: World, op: Operation, m: Pick<CallUse, "when" | "most">, from: string): RuleKeeper | undefined {
  if (!m.when && !m.most) return undefined;
  const all = own.get(w) ?? own.set(w, new Map()).get(w)!, key = JSON.stringify([op.id, m.when, m.most, from]);
  let have = all.get(key);
  if (!have) {
    const rules: RuleBook["rules"] = [];
    if (m.when) rules.push({ id: "ACCESS-1", says: `${op.title}: only when ${m.when}`, on: op.id, when: `not (${m.when})`, then: { do: "stop", tell: `This call is on only when ${m.when}.` } });
    if (m.most) rules.push({ id: "ACCESS-2", says: `${op.title}: at most ${m.most.n} for each ${m.most.per}`, on: op.id, then: { do: "limit", most: m.most.n, of: "calls", per: m.most.per } });
    const book: RuleBook = { patchbay: 1, name: `access.${from || op.id}`, title: "Access", about: "", rules };
    all.set(key, have = openRules([book], { store: w.store, read: reader(w) }));
  }
  return have;
}

/** What a rule may name beside the call's own fields. Where the call has a field of that name, as every write of Shopify has its `input`, the name means the field. */
const around = (op: Operation, scope: { input?: unknown; steps?: unknown }) => Object.fromEntries((["input", "steps"] as const).filter((k) => !op.params.some((p) => p.name === k) && !op.body?.fields?.[k]).map((k) => [k, scope[k]]));

/** Values that point at a record: those in its path, and any field that ends in id. */
const idsIn = (op: Operation, given: Record<string, unknown>) => Object.entries(given).filter(([k, v]) => typeof v !== "object" && (op.params.some((p) => p.in === "path" && p.name === k) || /id$/i.test(k))).map(([, v]) => text(v));

export async function look(scene: Scene, want: Want): Promise<Looked> {
  const { w, person } = scene, { op, use } = want, b = w.blueprint, name = platformName(w, use), read = op.effect === "read";
  let m = may(b, op, { platform: nameOf(use), ...(want.tool ? { tool: want.tool } : {}), ...(want.scope ? { scope: want.scope } : {}), ...(want.found ? { found: true } : {}), person: person ?? { groups: [] }, ...(w.house ? { fixed: w.house } : {}) });
  if (m.go === "no") throw new Stopped("off", `"${op.title}" in ${name} was not done: ${m.says}.${want.found ? " Nothing else will get round this. Tell the person it is not something you may do here." : ""}`);
  if (!read && scene.draft) throw new Stopped("off", `"${op.title}" was not done: a person has this conversation now, and what is written is for them to do.`);
  if (want.found) {
    const ids = idsIn(op, want.given), shut = scene.shut.find((s) => s.platform === nameOf(use) && s.record === op.record && s.effect === op.effect && (!s.ids.length || s.ids.some((i) => ids.includes(i))));
    if (shut) throw new Stopped("no right", `Not tried: ${name} has already said that ${who(scene)} does not have the right to this. Tell them so.`, { status: 403, use });
  }

  const cut = sending(want.given, m.send);
  // What cannot be known yet is judged when it is.
  const open = waits(cut.given), held = !!(approvalsOf(b).two || capsOf(b).amount || b.handover?.over || w.rules || (isObject(want.tool?.ask) && "over" in want.tool!.ask));
  let day = open ? undefined : await soFar(scene, op, use, cut.given);
  m = asksOver(scene, want, cut.given, m, day);
  if (cut.wrong.length) throw new Stopped("off", `"${op.title}" was not done: ${cut.wrong.join(", ")} may not be sent.`);
  const moment = (given: Record<string, unknown>) => ({ on: onOf(op, use), fields: given, agent: b.name, conversation: scene.talk, person: person ?? nobody, today: scene.today, before: scene.before, setting: scene.settings, now: clockOf(w).now(), coin: coinsOf(scene, op, use, given), ...(day && (day.before || day.cannot) ? { sofar: { now: day.now.amount, before: day.before, by: day.by, says: dayText(day) } } : {}), ...(want.scope ? { roots: around(op, want.scope) } : {}), ...(want.yes?.length ? { yes: want.yes } : {}) });
  let given = cut.given;
  const looked: Looked = { want, may: m, given, asks: [], say: [], hide: [], rulings: [], moment: moment(given), keepers: [] };

  const limits = limitsOf(w, op, m, m.from), keepers = [...(limits ? [limits] : []), ...(w.rules ? [w.rules] : [])];
  let free = false;
  if (!open) for (const k of keepers) {
    const v = await k.judge(looked.moment) as Awaited<ReturnType<RuleKeeper["judge"]>> & { free?: boolean };
    looked.rulings.push(...v.rulings);
    if (v.go === "stop") throw new Stopped("rule", v.tell ?? "A rule does not allow this.", { rulings: v.rulings });
    if (v.set) { given = merge(given, v.set); looked.given = given; day = await soFar(scene, op, use, given); looked.moment = moment(given); }
    if (v.go === "ask") for (const a of v.ask ?? []) looked.asks.push({ ...a, who: a.who });
    looked.hide.push(...(v.hide ?? [])); looked.say.push(...(v.say ?? []));
    if (v.free) free = true;
  }
  looked.keepers = keepers;

  if (!read) {
    if (b.guards?.outside !== "mark" && !open) {
      const v = (w.outside ?? outside).follow({ ...looked.moment, fields: loose(op, given) }, { ...scene.known, own: scene.settings, set: want.set, coins: Object.fromEntries(Object.entries(coinsIn(op, given, { use: use.money, currency: seenIn(scene, given) })).filter(([, a]) => a.small).map(([k, a]) => [k, String(a.amount)])) });
      looked.rulings.push(...(v.rulings ?? []).map((r) => ({ ...r, effect: op.effect, at: new Date(clockOf(w).now()).toISOString() })));
      if (v.go === "stop") throw new Stopped("rule", v.tell ?? "This follows from something written by somebody outside, and was not done.", { rulings: v.rulings ?? [] });
      if (v.go === "ask") for (const a of v.ask ?? [{ rule: "outside", says: "A value in it stands only in text that somebody outside wrote.", who: "person" as Who }]) looked.asks.push(a.who === "person" ? { ...a, who: approver(b) } : a);
      looked.say.push(...(v.say ?? []));
    }
    // The agent's own asking. A rule book that lets something go ahead takes the place of the usual setting for its effect, and of nothing nearer.
    if (m.go === "ask" && !(free && m.level === "rules") && !looked.asks.length) looked.asks.push({ rule: `setting:${m.from || m.level}`, says: m.says[0]!.toUpperCase() + m.says.slice(1), who: approver(b) });
  } else if (m.go === "ask") looked.asks.push({ rule: `setting:${m.from || m.level}`, says: m.says, who: approver(b) });
  // `always` on a place is the owner's own word, and takes the place of the owner's other settings and of asking because the
  // account is real. What a rule book asks, and what the company has fixed, are not the owner's to leave out.
  if (scene.told === "always") {
    looked.asks = looked.asks.filter((a) => a.rule !== "real" && !a.rule.startsWith("setting:"));
    if (m.go === "ask" && m.level === "house" && !looked.asks.length) looked.asks.push({ rule: `setting:${m.from || m.level}`, says: m.says, who: approver(b) });
  }

  // One more reason beside whatever is asked, and a question of its own where nobody is asked.
  const also = (rule: string, says: string) => { const [first, ...rest] = looked.asks; looked.asks = first ? [{ ...first, says: `${first.says.replace(/[.]?$/, ".")} ${says}` }, ...rest] : [{ rule, says, who: approver(b) }]; };
  const once = open || read ? undefined : await before(scene, op, use, given), many = open || read ? undefined : manyOf(op, given);
  if (once) also("guards.twice", saysTwice(once));
  if (many?.cannot) also("guards.many", `${many.cannot[0]!.toUpperCase()}${many.cannot.slice(1)}.`);
  if (day && (day.cannot ? held : looked.asks.length && day.before)) also("guards.split", dayText(day));
  looked.day = day; looked.held = held;
  if (!read) looked.asks = agreed(scene, op, use, given, looked.asks, open, day);

  const wrong = misfits(op, given, waits).filter((x) => !x.maybe && !op.params.some((p) => p.name === x.at[0] && (isSetting(p) || fixed(op, p))));
  if (wrong.length) throw new Stopped("wrong", `"${op.title}" was not sent, because it would be refused: ${wrong.slice(0, 6).map((x) => x.says).join("; ")}.`);
  if (!read) {
    const facts = w.calls.facts(use.id), held = breaks(facts, op, given, { unknown: waits });
    if (held.length) throw new Stopped("wrong", `"${op.title}" was not sent, because ${name} would refuse it: ${held.slice(0, 4).map((x) => x.says).join(" ")}`);
  }
  await guarded(scene, op, use, given, open, false);
  if (op.effect === "money" && !open) { passes(scene, op, use, given, day); await spending(scene, op, use, given, false); }
  if (!open) await caps(scene, op, use, given, () => movedBy(scene, op, use, given, capsOf(b).amount?.currency), false, day);
  return looked;
}
/** Who says yes where no rule names anybody. */
export const approver = (b: Blueprint): Who => { const a = b.rules?.approver; return !a || a === "person" ? "person" : { platform: a.platform, call: a.call, field: a.field, ...(a.with ? { with: a.with } : {}) }; };
/** What is sent, less the words the call itself lists: a choice from a list is nobody's planted value. */
const loose = (op: Operation, given: Record<string, unknown>) => Object.fromEntries(Object.entries(given).filter(([k, v]) => !(typeof v === "string" && (op.params.find((p) => p.name === k)?.choices ?? op.body?.fields?.[k]?.choices)?.includes(v))));
const who = (s: Scene) => s.person?.name ?? "its own account";
const merge = (a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> => {
  const out = structuredClone(a);
  for (const [k, v] of Object.entries(b)) { const path = Object.hasOwn(out, k) ? [k] : k.split("."); let at: any = out; for (const p of path.slice(0, -1)) at = isObject(at[p]) || Array.isArray(at[p]) ? at[p] : (at[p] = {}); at[path.at(-1)!] = v; }
  return out;
};

/** The limits and "their own only" of `guards`. */
async function guarded({ w, person, talk, today, settings }: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, open: boolean, count: boolean) {
  const g = w.blueprint.guards;
  if (!g) return;
  const names = [op.id, `${nameOf(use)}${op.id.slice(use.id.length)}`];
  if (!open && !count) for (const o of g.own ?? []) if (names.some((n) => matches(o.call, n)) || (op.alias && o.call.endsWith(`.${op.alias}`))) {
    const must = evaluate(o.is, { person: person ?? {}, setting: settings }), got = o.field.split(".").reduce<unknown>((v, k) => (isObject(v) ? v[k] : undefined), given);
    if (empty(must) || !same(got, must)) throw new Stopped("off", `"${op.title}" was not done: "${o.field}" must be the person's own${empty(must) ? ", and who they are is not known" : ""}.`);
  }
  for (const [i, l] of (g.limits ?? []).entries()) for (const [what, most] of [["calls", l.calls], ["writes", op.effect === "read" ? undefined : l.writes]] as const) {
    if (most === undefined) continue;
    const key = `limit/${w.blueprint.name}/${i}.${what}/${l.per === "day" ? today : talk}`;
    const add = what === "writes" && !open ? manyOf(op, given).n : 1;
    let left: number | undefined;
    // Counted and looked at in one go, so that two at the same time cannot both be the last.
    const fits = (n = 0) => { left = n + add > most ? Math.max(0, most - n) : undefined; return left === undefined ? n + add : undefined; };
    if (count) await update<number>(w.store, key, fits, 40 * 86400);
    else fits(Number((await w.store.get(key))?.value ?? 0));
    if (left !== undefined) throw new Stopped("limit", `"${op.title}" was not done: ${left ? `it changes ${add} records at once, and ${left} of ${most} ${what} are left` : `it has reached its limit of ${most} ${what}`} for ${l.per === "day" ? "today" : "this conversation"}. Tell the person.`);
  }
}

// ---- how much money it is

const seenIn = (s: Scene, given: unknown, got?: unknown) => currencySeen([...s.before.map((b) => b.got), ...(got === undefined ? [] : [got])], given);
/** How much a call moves, in pounds and not in pence, with the currency of the record it is about where the call names none. */
export function movedBy(s: Scene, op: Operation, use: PlatformUse, given: unknown, usual?: string, got?: unknown): Amount | undefined {
  const seen = seenIn(s, given, got) ?? (isObject(got) && typeof got.currency === "string" && got.currency.length === 3 ? got.currency.toUpperCase() : undefined), a = amountIn(op, given, { use: use.money, currency: seen ?? usual });
  return a && !a.currency && seen ? { ...a, currency: seen } : a;
}
/** What a rule book is told of a number in a call, or in the answer of a read. */
const coinsOf = (s: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>): Coins => (path, n, usual, from) => {
  const hit = from ? find(s.w, from.call) : { op, use };
  if (!hit) return undefined;
  const seen = from ? undefined : seenIn(s, given), a = amountAt(hit.op, from ? "result" : "body", path, from ? from.answer : given, n, { use: hit.use.money, currency: seen ?? usual });
  return a && { amount: a.amount, ...(a.currency ?? seen ? { currency: a.currency ?? seen! } : {}), ...(a.unsure ? { unsure: unsureOf(platformName(s.w, hit.use), a.unsure) } : {}) };
};
/** `ask: { over }` of a tool: the amount as people say it, whatever the platform counts in. */
function asksOver(s: Scene, want: Want, given: Record<string, unknown>, m: May, day: SoFar | undefined): May {
  const ask = want.tool?.ask;
  if (!isObject(ask) || m.level !== "tool" || m.go === "no" || want.op.effect === "read") return m;
  const { over, field, currency } = ask as { over: number; field: string; currency?: string }, bare = (v: string) => v.trim().replace(/^=\s*/, "").replace(/^\{([^{}]*)\}$/, "$1").trim();
  const pathTo = (v: unknown, path: string[] = []): string[] | undefined => { if (typeof v === "string") return bare(v) === bare(field) ? path : undefined; if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) { const p = pathTo(x, [...path, k]); if (p) return p; } return undefined; };
  const steps = (list: Tool["steps"]): { call: string; with?: unknown }[] => list.flatMap((x) => ("call" in x ? [x] : "each" in x ? steps(x.do) : []));
  const a = movedBy(s, want.op, want.use, given, currency);
  // What the tool compares goes straight into a call, this one or another of its writes: it is counted as that call counts it.
  let at = pathTo(want.set), amount = (v: unknown) => (empty(v) ? NaN : Number(v)), n = at && amount(at.reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], given)), hit: { op: Operation; use: PlatformUse } | undefined = at && want;
  if (!at && want.scope) for (const x of steps(want.tool!.steps)) { const h = find(s.w, x.call); if (h && h.op.effect !== "read" && (at = pathTo(x.with))) { hit = h; try { n = amount(evaluate(field, want.scope)); } catch { n = NaN; } break; } }
  const one = at && Number.isFinite(n) ? amountAt(hit!.op, "body", at, hit === want ? given : {}, n!, { use: hit!.use.money, currency: a?.currency ?? currency }) : want.op.effect === "money" ? a : undefined;
  if (!one) return m;
  const other = one.currency ?? a?.currency, more = !!one.unsure || !!day?.cannot || (a && Math.abs(one.amount) === Math.abs(a.amount) ? measured(one, day) : Math.abs(one.amount)) > over || (!!currency && !!other && other !== currency.toUpperCase());
  return more ? { ...m, go: "ask" } : at ? { ...m, go: "yes" } : m;
}

/** `handover.over`: what moves more goes to a person, and so does what cannot be told. */
function passes(s: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, day: SoFar | undefined) {
  const o = s.w.blueprint.handover?.over, a = o && movedBy(s, op, use, given, o.currency);
  if (!o || (a && !a.unsure && (day ? measured(a, day) : a.amount) <= o.amount && (!o.currency || !a.currency || a.currency === o.currency.toUpperCase()))) return;
  throw new Stopped("over", `"${op.title}" was not done: ${a?.unsure ? unsureOf(platformName(s.w, use), a.unsure) : a ? movesText(a, day) : "how much it moves cannot be told"}, and more than ${o.amount}${o.currency ? ` ${o.currency}` : ""} is for a person to do.`);
}

/** Money moved today, against `rules.spend`. What cannot be worked out is not let through. */
async function spending(scene: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, take: boolean): Promise<(() => Promise<void>) | undefined> {
  const { w, today } = scene, s = w.blueprint.rules?.spend;
  if (!s) return undefined;
  const a = movedBy(scene, op, use, given, s.currency);
  if (!a) throw new Stopped("limit", `"${op.title}" was not done: how much it moves cannot be told from what is sent, and this agent has a limit of ${s.perDay} ${s.currency} a day.`);
  if (a.unsure) throw new Stopped("limit", `"${op.title}" was not done: this agent has a limit of ${s.perDay} ${s.currency} a day, and ${unsureOf(platformName(w, use), a.unsure)}.`);
  if (a.currency && a.currency !== s.currency.toUpperCase()) throw new Stopped("limit", `"${op.title}" was not done: it is in ${a.currency} and the limit is ${s.perDay} ${s.currency} a day.`);
  const key = `spent/${w.blueprint.name}/${today}`;
  let over: number | undefined;
  const check = (was = 0) => { over = was + a.amount > s.perDay + 1e-9 ? was : undefined; return over === undefined; };
  if (!take) check(Number((await w.store.get(key))?.value ?? 0)); else await update<number>(w.store, key, (was) => (check(was) ? (was ?? 0) + a.amount : undefined), 40 * 86400);
  if (over !== undefined) throw new Stopped("limit", `"${op.title}" was not done: ${a.amount} on top of the ${over} moved today would pass the limit of ${s.perDay} ${s.currency} a day.`);
  return take ? async () => { await update<number>(w.store, key, (was) => (was ?? 0) - a.amount, 40 * 86400); } : undefined;
}

// ---- making it

export async function make(scene: Scene, looked: Looked): Promise<unknown> {
  const { w, rec } = scene, { want, given, may: m } = looked, { op, use } = want;
  const sent = seen(given, m.see).got, readable = Object.entries(priced(scene, { want, given }, "").coins ?? {}).filter(([k]) => k.split(".").reduce<unknown>((o, x) => (o as Record<string, unknown> | undefined)?.[x], sent) !== undefined), coins = readable.length ? Object.fromEntries(readable) : undefined;
  const id = rec.step({ kind: "call", call: op.id, platform: nameOf(use), effect: op.effect, title: op.title, state: "running", send: sent, ...(coins ? { coins } : {}), may: { go: m.go, from: m.from, says: m.says }, ...(looked.rulings.length ? { rulings: looked.rulings } : {}), ...(want.in ? { in: want.in } : {}), ...(want.step ? { step: want.step } : {}), ...(want.turn !== undefined ? { turn: want.turn } : {}) });
  let back: (() => Promise<void>) | undefined, uncount: (() => Promise<void>) | undefined;
  try {
    uncount = await caps(scene, op, use, given, () => movedBy(scene, op, use, given, capsOf(w.blueprint).amount?.currency), true, looked.day);
    if (op.effect === "money") back = await spending(scene, op, use, given, true);
    await guarded(scene, op, use, given, false, true);
    const put = await putDown(scene, op, use, given, looked.day);
    if (put) { const was = back; back = async () => { await was?.(); await put.back(); }; }
    if (put?.more && looked.held) throw new Stopped("limit", `"${op.title}" was not done: another payment to the same place went out while this one was being looked at. Look at what was paid today, and then try again.`);
    const { value, login, status, more } = await send(scene, op, use, given, { key: want.key, ...(want.pages ? { pages: want.pages } : {}) });
    await went(scene, op, use, given);
    if (more) looked.say.push("There are more than these: only the first pages were read. Do not take what is missing here as not there.");
    const cut = seen(value, m.see), gone = seen(cut.got, looked.hide.length ? { never: looked.hide } : undefined);
    let got: unknown = gone.got, hidden = [...cut.hidden, ...gone.hidden];
    const show = (w.rules as { show?: (m: Moment, got: unknown) => Promise<{ got: unknown; left: number; hid: string[]; rulings: Ruling[] }> } | undefined)?.show;
    if (show && op.effect === "read") { const s = await show.call(w.rules, looked.moment, got); got = s.got; hidden = [...hidden, ...s.hid]; if (s.left) looked.say.push(`${s.left} more were left out, because a rule keeps them from this person.`); }
    rec.more(id, { state: "done", status, got, as: login.as, ...(hidden.length ? { hidden: [...new Set(hidden)] } : {}) });
    if (op.effect !== "read") { const made = rec.changed({ platform: nameOf(use), effect: op.effect, call: op.id, what: moneyOf(whatOf(op, given, value), op.effect === "money" ? movedBy(scene, op, use, given, undefined, value) : undefined), as: login.as, ...undoOf(scene, op, use, given, value) }); w.tell?.({ type: "changed", changed: made }); }
    scene.before.push({ call: op.id, given, got, at: new Date(clockOf(w).now()).toISOString() });
    scene.known.read.push({ from: "answer", call: op.id, at: new Date(clockOf(w).now()).toISOString(), value: got });
    for (const k of looked.keepers) await k.done(looked.moment, got);
    return got;
  } catch (e) {
    const s = e instanceof Stopped ? e : e instanceof WireError ? new Stopped("wrong", `"${op.title}" was not sent: ${e.message}.`) : undefined;
    // What may have gone through counts as if it had.
    if (s?.kind !== "not known") { await back?.(); await uncount?.(); } else await went(scene, op, use, given);
    rec.more(id, { state: s && s.kind !== "failed" && s.kind !== "not known" ? "refused" : "failed", says: (s ?? e as Error).message, ...(s?.status !== undefined ? { status: s.status } : {}) });
    if (s?.kind === "no right") scene.shut.push({ platform: nameOf(use), record: op.record, effect: op.effect, ids: idsIn(op, given) });
    throw s ?? e;
  }
}

const LIMIT = 30_000, MOST_WAIT = 60_000;
export interface Sending { key: string; pages?: number; file?: boolean; signal?: AbortSignal | undefined }

/** Sends a call, again where that is safe, and follows its pages. */
export async function send(scene: Pick<Scene, "w" | "person" | "settings"> & Partial<Pick<Scene, "signal">>, op: Operation, use: PlatformUse, given: Record<string, unknown>, o: Sending): Promise<{ value: unknown; login: Login; status: number; reply: Reply; more?: true }> {
  const { w, person } = scene, platform = w.calls.platform(use.id), name = platform?.name ?? nameOf(use), whose = whoseFor(use, person), facts = w.calls.facts(use.id), clock = clockOf(w);
  if (!platform) throw new Stopped("failed", `${use.id} is not in the catalogue of this agent.`);
  if (typeof whose === "object" && "says" in whose) throw new Stopped("sign in", whose.says, { use });
  let login = await w.logins.get(use, whose);
  if (!login) throw new Stopped("sign in", typeof whose === "object" ? `${person?.name ?? "The person"} has not signed in to ${name} yet. They are being asked to; it goes on when they have.` : `Nobody has connected ${name} for this agent. Whoever looks after it has to do that first.`, { use });
  const read = op.effect === "read", repeat = repeatOf(op, facts), sent = keyed(op, given, repeat, o.key);
  // Sent again only when the service will know it for the same.
  const safe = read || !!repeat;
  const blanks = Object.fromEntries((platform.blanks ?? []).flatMap((b) => (scene.settings[b.name] !== undefined ? [[b.name, text(scene.settings[b.name])]] : [])));

  const wireOf = (l: Login, given: Record<string, unknown>, url?: string): Wire => {
    const base = { ...l.base, where: { ...blanks, ...l.base?.where, ...use.where } }, wire = build(op, platform, given, base, repeat?.in === "directive" ? `@${repeat.name}(key: ${JSON.stringify(repeat.key(o.key))})` : "");
    // A blueprint may name another customer's address. A real sign-in goes only where it was made for.
    if (w.on !== "practice") { const home = originOf(op, platform, l.base); if (new URL(wire.url).origin !== home) throw new WireError(`${op.id} would go to ${new URL(wire.url).origin}, and the sign-in is for ${home}`); }
    if (url) {
      // The next page is only ever asked of the address the first was, so a sign-in is never sent elsewhere.
      const next = new URL(url, wire.url);
      if (next.origin !== new URL(wire.url).origin) throw new Stopped("failed", `${name} gave a next page at another address, which was not followed.`);
      wire.url = next.href;
    }
    if (repeat?.in === "header") wire.headers[repeat.name] = repeat.key(o.key);
    return signed(wire, l.auth, l.credential, clock.now());
  };
  const once = async (given: Record<string, unknown>, url?: string): Promise<{ got: Answer & { ok: true }; reply: Reply }> => {
    let waited = 0, renewed = false, twice = false;
    for (let tries = 1; ; tries++) {
      let reply: Reply | undefined, why = "";
      await counted(w, use, tries > 1);
      const wire = wireOf(login!, given, url), stop = AbortSignal.any([AbortSignal.timeout(LIMIT), ...(scene.signal ? [scene.signal] : []), ...(o.signal ? [o.signal] : [])]);
      try {
        reply = await w.line(nameOf(use)).send(wire, op, stop);
        if (reply.took !== undefined && reply.took > LIMIT) { await clock.wait(LIMIT); reply = undefined; why = `did not answer within ${LIMIT / 1000} seconds`; }
      } catch (e) {
        if (e instanceof WireError) throw new Stopped("failed", e.message, { use });
        if (scene.signal?.aborted || o.signal?.aborted) throw new Stopped(safe ? "gone" : "not known", "It was stopped.");
        why = stop.aborted ? `did not answer within ${LIMIT / 1000} seconds` : "could not be reached";
      }
      const got = reply && answer(op, reply, facts?.errors?.reason);
      if (reply && got?.ok) return { got, reply };
      if (reply?.headers["x-practice-cannot"] && got && !got.ok) throw new Stopped("failed", `${got.says} Nothing was sent anywhere, and this says nothing of the real ${name}.`, { use });
      const status = got && !got.ok ? got.status : 0, says = got && !got.ok ? got.says : why;
      if (status === 401 && !renewed) {
        renewed = true;
        const fresh = await w.logins.renew?.(use, whose, login!);
        if (fresh) { login = fresh; continue; }
        throw new Stopped("sign in", typeof whose === "object" ? `The sign-in to ${name} has ended. ${person?.name ?? "The person"} is being asked to sign in again.` : `${name} no longer takes this agent's sign-in. Whoever looks after it has to connect it again.`, { status, use });
      }
      if (status === 401) throw new Stopped("sign in", `${name} does not take the sign-in, though it is new: ${says}.`, { status, use });
      if (status === 403) throw new Stopped("no right", typeof whose === "object"
        ? `${person?.name ?? "The person"} does not have the right to do this in ${name}: ${op.title.toLowerCase()}. ${name} said: ${says}. Tell them that in plain words, and that somebody who looks after ${name} can give it to them. Do not look for another way to do or to read the same.`
        : `The account this agent uses in ${name} does not have the right to do this: ${op.title.toLowerCase()}. ${name} said: ${says}. Say so, and do not look for another way.`, { status, use });
      // A call that was turned away for coming too fast was not done, so it is always safe again.
      if (twice && status === 409) throw new Stopped("not known", `"${op.title}" was sent, no answer came, and ${name} refused a second sending as a repeat: ${says}. It was most likely done the first time. Look whether it is there, and do not do it again.`, { status, use });
      const again = status === 429 || (safe && (status === 0 || status >= 500));
      const pause = got && !got.ok && got.wait !== undefined ? got.wait * 1000 : 500 * 2 ** (tries - 1);
      if (again && tries < (status === 0 ? 2 : 4) && waited + pause <= MOST_WAIT) { waited += pause; twice ||= !read && status !== 429; await clock.wait(pause, scene.signal); continue; }
      if (status === 429) throw new Stopped("failed", `${name} is taking no more calls for now, so this was not done.${got && !got.ok && got.wait ? ` It says to wait ${got.wait} seconds.` : ""} Say so, and that it can be tried later.`, { status, use });
      if (!read && (status === 0 || status >= 500)) throw new Stopped("not known", `${name} ${status ? `answered with a fault of its own (${status})` : why}, so it is not known whether "${op.title}" was done. Do not do it again: look first whether it is there, or tell the person to.`, { status, use });
      if (status === 0 || status >= 500) throw new Stopped("failed", `${name} ${status ? `is not working at the moment (${status}: ${says})` : why}. Say that it cannot be reached now; do not guess what it would have said.`, { status, use });
      throw new Stopped(status === 404 ? "gone" : "wrong", `${name} refused: ${says}`, { status, use });
    }
  };

  const first = await once(sent);
  let { value } = first.got, more: true | undefined;
  const list = listOf(op, value);
  // A question that would be too heavy is asked in smaller ones, and what was asked for is still what comes.
  const size = op.pages?.size, per = op.call.protocol === "graphql" && size ? rowsOf(op) : 0, want = per && size ? Number(sent[size] ?? per) || per : 0, most = (o.pages ?? 1) * (want > per ? Math.min(20, Math.ceil(want / per)) : 1);
  if (list && most > 1) {
    const rows = [...list];
    let last: { value: unknown; next?: string } = first.got, asked = sent;
    for (let page = 2; ; page++) {
      const next = nextPage(op, asked, last, rows.length);
      if (!next) break;
      if (page > most || (want > per && rows.length >= want * (o.pages ?? 1))) { more = true; break; }
      const got = "url" in next ? await once(sent, next.url) : await once(asked = next.given);
      last = got.got;
      const found = listOf(op, last.value) ?? [];
      if (!found.length) break;
      rows.push(...found);
    }
    const end = want > per ? want * (o.pages ?? 1) : Infinity;
    if (rows.length > end) { rows.length = end; more = true; }
    value = placed(value, op, rows);
  } else if (list && nextPage(op, sent, first.got, list.length)) {
    // Where pages are only counted and nobody said how long one is, a list of three is a whole list: no page is that short.
    const counted = op.pages && (op.pages.how === "page" || op.pages.how === "offset") && !first.got.next && !(op.pages.size && sent[op.pages.size]);
    if (!counted || (list.length >= 10 && list.length % 5 === 0)) more = true;
  }
  // The same record twice in one list is one record.
  const all = listOf(op, value);
  if (all && all.length > 1) { const keys = new Set<string>(), one = all.filter((r) => { if (!isObject(r)) return true; const k = JSON.stringify(r); return keys.has(k) ? false : (keys.add(k), true); }); if (one.length < all.length) value = placed(value, op, one); }
  return { value, login, status: first.reply.status, reply: first.reply, ...(more ? { more } : {}) };
}
function placed(value: unknown, op: Operation, rows: unknown[]): unknown {
  if (Array.isArray(value)) return rows;
  const put = (v: unknown, at: string[]): unknown => (at.length && isObject(v) ? { ...v, [at[0]!]: put(v[at[0]!], at.slice(1)) } : rows);
  return put(value, listAt(op.result, op.record) ?? []);
}

/** Reads for the parts of an agent that need a fact: rule books, knowledge, settings, who has to say yes. Signed in as the person is. */
export function reader(w: World): Read {
  return async (call, given, as, options = {}) => {
    const hit = find(w, call);
    if (!hit) throw new Unread(`there is no call "${call}" here`, 0);
    if (hit.op.effect !== "read") throw new Unread(`"${call}" is not a read`, 0);
    try {
      const { value, reply, more } = await send({ w, person: as?.id ? as : undefined, settings: settingsOf(w) }, hit.op, hit.use, given, { key: "", ...(options.pages ? { pages: options.pages } : {}) });
      if (options.file) return { type: reply.headers["content-type"] ?? reply.headers["Content-Type"] ?? "application/octet-stream", data: reply.data ?? (typeof reply.body === "string" ? Buffer.from(reply.body, "latin1") : reply.body) } as Bytes;
      return options.pages ? { list: listOf(hit.op, value) ?? (value === undefined ? [] : [value]), ...(more ? { more } : {}) } as Listed : value;
    } catch (e) { if (e instanceof Stopped || e instanceof WireError) throw new Unread(e.message, e instanceof Stopped ? e.status ?? (e.kind === "sign in" || e.kind === "no right" ? 403 : 0) : 0); throw e; }
  };
}
export const settingsOf = (w: World): Record<string, unknown> => ({ ...Object.fromEntries(Object.entries(w.blueprint.settings ?? {}).filter(([, s]) => s.value !== undefined).map(([k, s]) => [k, s.value])), ...w.settings });
/** The day where the agent works: the zone of its rules, of a timetable, or UTC. */
export const todayOf = (w: World, zone = zoneOf(w)) => dayIn(zone, clockOf(w).now());
export const zoneOf = (w: World): string => w.blueprint.starts.find((s) => "zone" in s && s.zone)?.["zone" as never] ?? "UTC";

// ---- in words, and back again

const NAMES = /^(number|name|title|subject|summary|reference|display_?name|invoice_?number|document_?number|key|label|email|text|channel)$/i;
/** "Invoice INV-0042", from what was sent and what came back. */
/** What a write that waits is called, with its amount, and every amount in it the way people write them. */
export function priced(s: Scene, { want: { op, use }, given }: { want: Want; given: Record<string, unknown> }, what: string): { about: string; coins?: Record<string, string> } {
  if (op.effect === "read") return { about: what };
  const a = movedBy(s, op, use, given), small = Object.entries(coinsIn(op, given, { use: use.money, currency: a?.currency })).filter(([, x]) => x.small && x.amount);
  return { about: op.effect === "money" ? moneyOf(what, a) : what, ...(small.length ? { coins: Object.fromEntries(small.map(([k, x]) => [k, x.currency ?? a?.currency ? amountText({ ...x, currency: x.currency ?? a!.currency! }) : amountText(x)])) } : {}) };
}
/** "Refund re_41, 50 GBP". */
export const moneyOf = (what: string, a: Amount | undefined) => (a && a.currency && !a.unsure ? `${what}, ${amountText(a)}` : what);
export function whatOf(op: Operation, given: unknown, got: unknown): string {
  const kind = op.record[0]!.toUpperCase() + op.record.slice(1);
  const name = (v: unknown, deep = 2): string | undefined => {
    if (Array.isArray(v)) return v.length === 1 ? name(v[0], deep) : undefined;
    if (!isObject(v)) return undefined;
    const own = Object.entries(v).filter(([k, x]) => (typeof x === "string" || typeof x === "number") && x !== "" && NAMES.test(k.replace(/^.*?(?=number$|name$)/i, (p) => (p.toLowerCase().replace(/[^a-z]/g, "") === op.record.toLowerCase().replace(/[^a-z]/g, "") ? "" : p)))).map(([k, x]) => [k, String(x)] as const);
    const best = own.find(([k]) => /number|key|reference/i.test(k)) ?? own.find(([k]) => /name|title|subject|summary/i.test(k)) ?? own[0];
    if (best) return best[1].length > 60 ? `"${best[1].slice(0, 57)}..."` : best[1];
    if (deep) for (const x of Object.values(v)) { const n = typeof x === "object" ? name(x, deep - 1) : undefined; if (n) return n; }
    return undefined;
  };
  if (op.effect === "send") {
    // "Me user action" is what a vendor's address says and nobody else would.
    const to = goesTo(given), what = /mail|message|sms|text|post|comment|note|reply|notification|envelope|invite|call|document/i.test(op.record) ? kind : "Message";
    if (to) return `${what} to ${to}`;
  }
  const id = isObject(given) ? idsIn(op, given)[0] : undefined;
  return `${kind}${name(got) ?? name(given) ?? id ? ` ${name(got) ?? name(given) ?? id}` : ""}`;
}

/** The call that takes a write back, ready filled in, or why there is none. */
function undoOf(scene: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, got: unknown): { undo?: { call: string; with: Record<string, unknown>; says: string }; cannot?: string } {
  const { w } = scene, name = platformName(w, use);
  if (op.effect === "money") return { cannot: `Money has moved. It is taken back in ${name}, by whoever looks after it there.` };
  if (op.effect === "delete") return { cannot: "What was deleted cannot be made again as it was." };
  if (op.effect === "create" || op.effect === "send") {
    const call = undoes(op, w.calls.calls(use.id)), del = call && w.calls.get(call.id);
    if (!del) return { cannot: op.effect === "send" ? "A message that was sent cannot be called back." : `${name} has no call that deletes ${op.record.toLowerCase()}.` };
    const with_: Record<string, unknown> = {}, kind = op.record.toLowerCase().replace(/[^a-z]/g, "");
    for (const p of [...del.params.filter((p) => p.required && !isSetting(p)), ...(del.body?.required ?? []).map((n) => ({ name: n }))]) {
      const v = under(got, [p.name, `${kind}id`, "id"]) ?? given[p.name];
      if (empty(v)) return { cannot: `${name} did not say which ${op.record.toLowerCase()} it made.` };
      with_[p.name] = v;
    }
    return { undo: { call: del.id, with: with_, says: `Delete ${whatOf(op, given, got)}` } };
  }
  if (op.effect === "change") {
    // Only fields that were read before the change can be put back as they were.
    const ids = idsIn(op, given), was = [...scene.before].reverse().flatMap((x) => { const o = w.calls.get(x.call); return o && o.effect === "read" && o.record === op.record ? [x.got] : []; }).flatMap((g) => records(g)).find((r) => Object.values(r).some((v) => typeof v !== "object" && ids.includes(text(v))));
    const path = new Set(op.params.map((p) => p.name)), old: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(given)) if (path.has(k)) old[k] = v; else if (was && Object.hasOwn(was, k)) old[k] = was[k]; else return { cannot: "How it stood before was not read, so it is not known here." };
    return { undo: { call: op.id, with: old, says: `Put ${whatOf(op, given, got)} back as it was` } };
  }
  return { cannot: `Access was changed. Look at it in ${name}.` };
}
function under(v: unknown, names: string[], deep = 3): unknown {
  if (Array.isArray(v)) return v.length === 1 ? under(v[0], names, deep) : undefined;
  if (!isObject(v)) return undefined;
  for (const n of names) for (const [k, x] of Object.entries(v)) if (k.toLowerCase().replace(/[^a-z\d]/g, "") === n.toLowerCase().replace(/[^a-z\d]/g, "") && typeof x !== "object") return x;
  if (deep) for (const x of Object.values(v)) { const got = under(x, names, deep - 1); if (got !== undefined) return got; }
  return undefined;
}
function records(v: unknown, deep = 4): Record<string, unknown>[] { return Array.isArray(v) ? v.flatMap((x) => records(x, deep)) : isObject(v) && deep ? [v, ...Object.values(v).flatMap((x) => (typeof x === "object" ? records(x, deep - 1) : []))] : []; }
