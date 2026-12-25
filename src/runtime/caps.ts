// How much it may do: the `limits` of an agent. Each is counted where the engine keeps things, looked at while something is
// planned and taken when it is made, in one go, so that two at the same time cannot both be the last. What was not done is given back.
import type { Operation } from "../catalogue/types.ts";
import type { PlatformUse } from "../blueprint/types.ts";
import { clockOf, platformName, Stopped, todayOf, type Scene } from "./doing.ts";
import { nameOf } from "./logins.ts";
import type { Person } from "./ports.ts";
import type { World } from "./world.ts";
import { amountText, unsureOf, type Amount } from "./money.ts";
import { capsOf } from "./settings.ts";
import { manyOf } from "./many.ts";
import { measured, movesText, type SoFar } from "./sofar.ts";
import { update } from "./stores.ts";
import { isObject } from "./calls.ts";
import { empty, text } from "./values.ts";

const WEEK = 7 * 864e5, DAYS = 86400, TO = /^(to|cc|bcc|(to|cc|bcc)_?recipients|recipients?|to_?(address|addresses|email|emails|number|numbers|user|users)|channel|channel_?(id|name)|chat_?id|conversation_?id|user_?ids?|users|phone_?numbers?|emails?)$/i, NAME = /^(email|address|email_?address|e?mail|id|user_?id|phone|phone_?number|number|value)$/i;

/** Everybody something is sent to, each once, however deep it stands. */
export function sentTo(given: unknown, deep = 5): string[] {
  const out = new Set<string>(), add = (s: string) => { for (const x of s.split(/[,;]/)) { const m = /<([^<>]+)>/.exec(x), v = (m?.[1] ?? x).trim().toLowerCase(); if (v) out.add(v); } };
  const one = (v: unknown): void => {
    if (typeof v === "string" || typeof v === "number") return add(String(v));
    if (Array.isArray(v)) return v.forEach(one);
    if (isObject(v)) { const k = Object.keys(v).find((x) => NAME.test(x) && !empty(v[x])); if (k) one(v[k]); }
  };
  const walk = (v: unknown, left: number): void => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, left));
    if (!isObject(v) || left < 0) return;
    if (typeof v.raw === "string") for (const m of Buffer.from(v.raw, "base64url").toString("utf8").split(/\r?\n\r?\n/)[0]!.replace(/\r?\n[ \t]+/g, " ").matchAll(/^(?:to|cc|bcc):(.*)$/gim)) add(m[1]!);
    for (const [k, x] of Object.entries(v)) if (TO.test(k) && !empty(x)) one(x); else walk(x, left - 1);
  };
  walk(given, deep);
  return [...out];
}

/** The record a change is about: what stands in its address, and otherwise the ids beside it. */
export function recordOf(op: Operation, given: Record<string, unknown>): string | undefined {
  const path = op.params.filter((p) => p.in === "path" && !empty(given[p.name])).map((p) => text(given[p.name]));
  if (path.length) return path.join("/");
  const ids: string[] = [], walk = (v: unknown, deep: number): void => { if (isObject(v)) for (const [k, x] of Object.entries(v)) { if (/^(id|.*_id|.*Id|.*ID)$/.test(k) && (typeof x === "string" || typeof x === "number")) ids.push(`${k}=${x}`); else if (deep) walk(x, deep - 1); } };
  walk(given, 2);
  return ids.length ? ids.sort().join("&") : undefined;
}

interface Cap { key: string; most: number; add: number; full: (left: number) => string; /** Over the last seven days, and not since a day began. */ week?: true }
const WRITES = new Set(["create", "change", "delete"]);

/** Takes from every limit that this counts for, or says which is used up. `moved`: how much money it is. `day`: with what went to the same place today. */
export async function caps(scene: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, moved: () => Amount | undefined, take: boolean, day?: SoFar): Promise<(() => Promise<void>) | undefined> {
  const { w } = scene, c = capsOf(w.blueprint), name = w.blueprint.name, at = `limit/${name}`, list: Cap[] = [];
  if (op.effect === "read") return undefined;
  const no = (says: string) => new Stopped("limit", `"${op.title}" was not done: ${says} Tell the person.`);
  if (op.effect === "money" && c.amount) {
    const a = moved(), most = amountText({ amount: c.amount.most, currency: c.amount.currency });
    if (!a || a.unsure) throw no(`this agent never moves more than ${most}, and ${a?.unsure ? unsureOf(platformName(w, use), a.unsure) : "how much this moves cannot be told"}.`);
    if (a.currency && a.currency !== c.amount.currency.toUpperCase()) throw no(`it is in ${a.currency}, and this agent never moves more than ${most}.`);
    if (measured(a, day) > c.amount.most + 1e-9) throw no(`${movesText(a, day)}, and this agent never moves more than ${most}, whoever says yes.`);
  }
  const many = manyOf(op, given);
  if (c.writes !== undefined && WRITES.has(op.effect)) list.push({ key: `${at}/run/${scene.turn ?? scene.rec.run.id}/writes`, most: c.writes, add: many.n, full: (left) => (many.n > 1 ? `it changes ${many.n} records at once, and in this run it may still change ${left}.` : `it has made ${c.writes} changes in this run, and that is all it may.`) });
  if (op.effect === "change" && c.recordDay !== undefined) {
    // Each record of a list by itself, and one that stands in it twice is changed twice.
    const r = many.ids.length ? undefined : recordOf(op, given), all = many.ids.length ? many.ids : r ? [r] : [];
    for (const [id, n] of all.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())) list.push({ key: `${at}/record/${nameOf(use)}/${op.record}/${encodeURIComponent(id)}/${scene.today}`, most: c.recordDay, add: n, full: () => `it has changed ${many.ids.length > 1 ? id : "this record"} ${c.recordDay} ${c.recordDay === 1 ? "time" : "times"} today, and that is all it may.` });
  }
  if (op.effect === "send" && (c.sends !== undefined || c.samePerson !== undefined)) {
    const to = sentTo(given), n = Math.max(1, to.length);
    if (c.sends !== undefined) list.push({ key: `${at}/run/${scene.turn ?? scene.rec.run.id}/sends`, most: c.sends, add: n, full: (left) => (n > 1 ? `it goes to ${n} people, and in this run it may still write to ${left}.` : `it has sent ${c.sends} messages in this run, and that is all it may.`) });
    // Somebody who writes to it wants its answer, however often. It is what comes by itself that can be too much.
    if (c.samePerson !== undefined && scene.itself) for (const x of to) list.push({ key: `${at}/person/${encodeURIComponent(x)}`, most: c.samePerson, add: 1, week: true, full: () => `${x} has had ${c.samePerson} ${c.samePerson === 1 ? "message" : "messages"} from it within a week, and that is all it may send them.` });
  }
  if (!list.length) return undefined;
  const now = clockOf(w).now(), fresh = (v: number[] | undefined) => (v ?? []).filter((t) => t > now - WEEK), done: (() => Promise<void>)[] = [], back = async () => { for (const f of done.splice(0)) await f(); };
  for (const x of list) {
    let left: number | undefined;
    if (x.week) {
      const fits = (v: number[] | undefined) => { const f = fresh(v); left = f.length + x.add > x.most ? x.most - f.length : undefined; return left === undefined ? [...f, now] : undefined; };
      if (take) await update<number[]>(w.store, x.key, fits, 8 * DAYS); else fits((await w.store.get(x.key))?.value as number[] | undefined);
      if (take && left === undefined) done.push(async () => { await update<number[]>(w.store, x.key, (v) => { const f = [...(v ?? [])], i = f.lastIndexOf(now); if (i >= 0) f.splice(i, 1); return f; }, 8 * DAYS); });
    } else {
      const fits = (v: number | undefined) => { left = (v ?? 0) + x.add > x.most ? x.most - (v ?? 0) : undefined; return left === undefined ? (v ?? 0) + x.add : undefined; };
      if (take) await update<number>(w.store, x.key, fits, 90 * DAYS); else fits(Number((await w.store.get(x.key))?.value ?? 0));
      if (take && left === undefined) done.push(async () => { await update<number>(w.store, x.key, (v) => Math.max(0, (v ?? 0) - x.add), 90 * DAYS); });
    }
    if (left !== undefined) { await back(); throw no(x.full(Math.max(0, left))); }
  }
  return take ? back : undefined;
}

/** One more where there is room for it. Two at the same time cannot both be the last. */
async function one(w: World, key: string, most: number, keep: number): Promise<boolean> { let full = false; await update<number>(w.store, key, (n) => ((full = (n ?? 0) >= most) ? undefined : (n ?? 0) + 1), keep); return !full; }
/** Each message, against what one person may ask in a day and what one conversation takes. Gives what to say when it is one too many. */
export async function tooMany(w: World, talk: { id: string }, person?: Person): Promise<string | undefined> {
  const { personDay, talk: long } = capsOf(w.blueprint), at = `limit/${w.blueprint.name}`;
  if (long !== undefined && !await one(w, `${at}/talk/${encodeURIComponent(talk.id)}`, long, 90 * DAYS)) return `This conversation has had ${long} messages, and that is as long as one gets. Please begin a new one.`;
  if (personDay !== undefined && person && !await one(w, `${at}/asks/${encodeURIComponent(person.id)}/${todayOf(w)}`, personDay, 2 * DAYS)) return `You have written ${personDay} ${personDay === 1 ? "message" : "messages"} today, and that is all it takes from one person in a day. It goes on tomorrow.`;
  return undefined;
}
/** Every request to a platform, against `perDay` of that platform: each page and each try is one. `again`: what was sent once may have been done, so sending it again is counted and never held up. */
export async function counted(w: World, use: PlatformUse, again: boolean): Promise<void> {
  if (use.perDay === undefined || await one(w, `limit/${w.blueprint.name}/calls/${nameOf(use)}/${todayOf(w)}`, use.perDay, 2 * DAYS) || again) return;
  throw new Stopped("limit", `It has made ${use.perDay} calls to ${platformName(w, use)} today, and that is all it may in a day. Tell the person that it goes on tomorrow.`);
}
