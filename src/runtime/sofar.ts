// What has gone to the same place today. Somebody who may pay 500 without a yes must not get round it with two payments of
// 400, so wherever an amount decides who has to agree, or whether it goes at all, it is measured with what went before it
// since midnight: to the same recipient, or against the same record. Two currencies are not added up; then somebody is asked.
import type { PlatformUse } from "../blueprint/types.ts";
import type { Operation, Shape } from "../catalogue/types.ts";
import { fixed, isObject, isSetting } from "./calls.ts";
import { movedBy, todayOf, type Scene } from "./doing.ts";
import { nameOf } from "./logins.ts";
import { amountText, placesIn, type Amount } from "./money.ts";
import { approvalsOf, capsOf } from "./settings.ts";
import { update } from "./stores.ts";
import { empty, text } from "./values.ts";

const DAYS = 86400;
const PEOPLE = "customer|client|vendor|supplier|contact|payee|payeeemail|beneficiary|recipient|receiver|destination|creditor|counterparty|employee|worker|person|payer|buyer|seller|guest|patient|partner|contractor|email|to|iban|externalaccount|externalbankaccount|accountnumber|return";
const RECORDS = "invoice|bill|charge|payment|paymentintent|originalpayment|order|salesorder|purchaseorder|creditnote|creditmemo|refund|subscription|expense|expensereport|claim|transaction|transfer|quote|contract|deposit|payout|dispute|loan|case|ticket|reservation|booking|capture|mandate|agreement|authori[sz]ation|sale";
const NAMED = new RegExp(`^(?:${PEOPLE}|${RECORDS})(?:account|bankaccount|details)?$`);
/** The agent's own side of a payment, and what stands on its lines. */
const OWN = /^(source|from|sender|originator|debtor|debtoragent|debtoraccount|payeraccount|fundingsource|bankaccount|lineitems?|lines?|items?|metadata|billingaddress|shippingaddress|currency|tax|location|department|subsidiary|class)/;
/** Where an account in the path is whose money it is, and not where it goes. */
const HOME = /^(account|organi[sz]ation|org|company|tenant|business|businessunit|workspace|location|store|shop|hotel|entity|realm|site|project|merchant|merchantaccount|version|api|region|environment|ledger)$/;
const ID = /^@?(id|ids|value|internalid|externalid|uuid|guid|number|code|key|email|emailaddress|address|iban|accountnumber|name|href|reference|ref)$/;
const loose = (k: string) => k.toLowerCase().replace(/[^a-z@]/g, "");
/** "Vendor_ID", "VendorRef" and "vendor" are one. */
const stem = (k: string): string => { let s = loose(k); for (let i = 0; i < 2; i++) { const n = NAMED.test(s) ? s : s.replace(/(?<=[a-z]{2})(ids?|refs?|reference|uuid|guid|numbers?|no|email|emailaddress|iban|accountnumber|accountid|name|key|code|token)$/, ""); if (n === s || NAMED.test(s)) break; s = n; } return s.replace(/ies$/, "y").replace(/(?<=[a-z]{3}[^s])s$/, ""); };

/** Whom a call pays and what it is for: each as a key, and as a person reads it. */
export function placesOfPay(op: Operation, use: PlatformUse, given: unknown): { key: string; says: string }[] {
  const out = new Map<string, string>(), at = nameOf(use);
  const add = (kind: string, v: unknown): void => {
    if (typeof v !== "string" && typeof v !== "number") return;
    const s = text(v).trim().replace(/^https?:\/\/.*\/(?=[^/]+$)/, "").toLowerCase();
    if (!s) return;
    // An address is the same person on every platform. An id that could stand for anything is told by what it is of.
    out.set(s.includes("@") ? s : s.length >= 8 && /\d/.test(s) ? `${at}/${s}` : `${at}/${kind}/${s}`, text(v).trim().replace(/^https?:\/\/.*\/(?=[^/]+$)/, ""));
  };
  const one = (kind: string, v: unknown, deep: number): void => {
    if (Array.isArray(v)) return v.forEach((x) => one(kind, x, deep));
    if (!isObject(v)) return add(kind, v);
    const all = Object.entries(v).filter(([k, x]) => !empty(x) && typeof x !== "object" && (ID.test(loose(k)) || stem(k) === kind)), best = all.find(([k]) => /^(id|value|key)$|id$/.test(loose(k))) ?? all.find(([k]) => !/name|address$/.test(loose(k)) || /email/.test(loose(k))) ?? all[0];
    if (best) add(kind, best[1]); else walk(v, deep - 1);
  };
  // An account by itself may be the one that is paid from, so it counts only where nothing else is named.
  let last: (() => void) | undefined;
  const walk = (v: unknown, deep: number): void => {
    if (deep < 0) return;
    if (Array.isArray(v)) return v.forEach((x) => walk(x, deep));
    if (!isObject(v)) return;
    for (const [k, x] of Object.entries(v)) {
      const name = loose(k), kind = stem(k);
      if (/^(bank)?account$/.test(kind) && !empty(x)) last ??= () => one("account", x, 1);
      if (empty(x) || OWN.test(name) || name === "clientid" || (v === given && op.params.some((p) => p.name === k))) continue;
      // "payment: 50" is an amount and not a payment. Which program is asking says nothing.
      if (NAMED.test(kind) && (typeof x !== "number" || kind !== name)) one(kind, x, deep);
      else if (typeof x === "object") walk(x, deep - 1);
    }
  };
  if (isObject(given)) for (const p of op.params) {
    if (empty(given[p.name]) || isSetting(p) || fixed(op, p)) continue;
    // The word before "{id}" in the path says what it is the id of.
    const before = p.in === "path" ? new RegExp(`([^/{}]+)/\\{\\+?${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\}`).exec(op.call.path)?.[1] : undefined, own = stem(p.name), kind = !own || own === "id" || p.in === "path" && !NAMED.test(own) && !HOME.test(own) ? stem(before ?? op.record) : own;
    if (p.in === "path" ? !HOME.test(kind) : NAMED.test(kind)) one(kind, given[p.name], 1); else if (p.in === "path") last ??= () => one(kind, given[p.name], 1);
  }
  // Its own id, where the call has no address to say it in.
  const own = isObject(given) ? [given, given.input, given.data].find((x) => isObject(x) && !empty(x.id)) as Record<string, unknown> | undefined : undefined;
  if (own && !op.params.some((p) => p.name === "id")) add(stem(op.record), own.id);
  walk(given, 4);
  if (!out.size) last?.();
  return [...out].map(([key, says]) => ({ key, says }));
}
/** Whether a call can be measured with those before it. For the checker, which sees what is set and no values. */
export const namesPlace = (op: Operation, use: PlatformUse, set: unknown): boolean => placesOfPay(op, use, set).length > 0;

/** The same for a call nobody has filled in yet: whether it has a field for it at all. */
export function namesPlaceAtAll(op: Operation, use: PlatformUse): boolean {
  const fill = (s: Shape | undefined, deep: number): unknown => (!s || deep < 0 ? "x" : s.type === "array" ? [fill(s.items, deep - 1)] : s.fields ? Object.fromEntries(Object.entries(s.fields).filter(([, f]) => !f.readOnly).map(([k, f]) => [k, fill(f, deep - 1)])) : "x");
  const body = fill(op.body, 4);
  return namesPlace(op, use, { ...(isObject(body) ? body : {}), ...Object.fromEntries(op.params.map((p) => [p.name, "x"])) });
}

/** Money moved for one place in one day, by currency. "": the call named none. "?": how much is not known. */
type Moved = Record<string, number>;
export interface SoFar {
  /** What this call moves. */ now: Amount;
  /** What went before it today, in the same currency. */ before: number;
  /** Both together. */ total: number;
  /** For whom or what, as it stands in the call. */ who: string;
  /** Why both cannot be added up. */ cannot?: string;
  /** What one unit of the amount is as the call sends it: 100 where it counts in pence. */ by: number;
  keys: string[];
}
const sum = (a: number, b: number) => Number((a + b).toFixed(6));
/** Where nobody says a currency, it is the one the agent's own limits are in. */
const usually = (scene: Pick<Scene, "w">): string | undefined => { const b = scene.w.blueprint; return approvalsOf(b).two?.currency ?? capsOf(b).amount?.currency ?? b.rules?.spend?.currency ?? b.handover?.over?.currency; };
const pathOf = (scene: Scene, key: string) => `moved/${scene.w.blueprint.name}/${todayOf(scene.w)}/${encodeURIComponent(key)}`;

export function added(all: Moved, now: Amount): { before: number; cannot?: "currency" | "unknown"; other?: Amount } {
  const mine = now.currency ?? "", named = Object.keys(all).filter((c) => c && c !== "?" && all[c]), others = named.filter((c) => c !== mine);
  // A call that names no currency goes with whatever there is, as long as that is one.
  const with_ = mine ? [mine, ""] : others.length > 1 ? [""] : ["", ...others], left = mine ? others : others.length > 1 ? others : [], before = with_.reduce((n, c) => sum(n, all[c] ?? 0), 0);
  return { before, ...(all["?"] ? { cannot: "unknown" as const } : left.length ? { cannot: "currency" as const, other: { amount: all[left[0]!]!, currency: left[0]! } } : {}) };
}
/** What has gone to the same place today, for a call that moves money and says where to. */
export async function soFar(scene: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>): Promise<SoFar | undefined> {
  if (op.effect !== "money") return undefined;
  const now = movedBy(scene, op, use, given, usually(scene)), places = now && !now.unsure ? placesOfPay(op, use, given) : [];
  if (!now || !places.length) return undefined;
  now.amount = Math.abs(now.amount);
  let best: SoFar | undefined;
  for (const p of places) {
    const all = ((await scene.w.store.get(pathOf(scene, p.key)))?.value as Moved | undefined) ?? {}, { before, cannot, other } = added(all, now);
    const one: SoFar = { now, before, total: sum(before, now.amount), who: p.says, by: now.small ? 10 ** placesIn(op, now.currency ?? usually(scene)) : 1, keys: places.map((x) => x.key), ...(cannot ? { cannot: cannot === "unknown" ? `something was moved for ${p.says} today already, and how much is not known` : `${amountText(other!)} was moved for ${p.says} today already, and two currencies are not added up` } : {}) };
    if (!best || (one.cannot && !best.cannot) || (!!one.cannot === !!best.cannot && one.before > best.before)) best = one;
  }
  return best;
}
/** Puts a payment down for the day. Gives what takes it back, and whether more had gone by then than was looked at. */
export async function putDown(scene: Scene, op: Operation, use: PlatformUse, given: Record<string, unknown>, seen: SoFar | undefined): Promise<{ back: () => Promise<void>; more: boolean } | undefined> {
  if (op.effect !== "money") return undefined;
  const now = seen?.now, places = seen?.keys ?? placesOfPay(op, use, given).map((p) => p.key), c = now ? now.currency ?? "" : "?", n = now?.amount ?? 1, done: string[] = [];
  let most = 0;
  for (const p of places) {
    await update<Moved>(scene.w.store, pathOf(scene, p), (was) => { const all = was ?? {}; if (now) most = Math.max(most, added(all, now).before); return { ...all, [c]: sum(all[c] ?? 0, n) }; }, 3 * DAYS);
    done.push(pathOf(scene, p));
  }
  return { more: !!seen && most > seen.before + 1e-9, back: async () => { for (const k of done.splice(0)) await update<Moved>(scene.w.store, k, (was) => ({ ...was, [c]: sum(was?.[c] ?? 0, -n) }), 3 * DAYS); } };
}

/** The amount a limit is held against. */
export const measured = (a: Amount, day: SoFar | undefined): number => (day ? Math.max(Math.abs(a.amount), day.total) : Math.abs(a.amount));
const totalText = (d: SoFar) => amountText({ amount: d.total, ...(d.now.currency ? { currency: d.now.currency } : {}) }), beforeText = (d: SoFar) => amountText({ amount: d.before, ...(d.now.currency ? { currency: d.now.currency } : {}) });
/** "it moves 400 GBP", with what went before it where that counts. */
export const movesText = (a: Amount, day: SoFar | undefined): string => `it moves ${amountText(a)}${day?.before ? `, which with the ${beforeText(day)} moved for ${day.who} today makes ${totalText(day)}` : ""}`;
export const dayText = (d: SoFar): string => (d.cannot ? `${d.cannot[0]!.toUpperCase()}${d.cannot.slice(1)}.` : `With the ${beforeText(d)} moved for ${d.who} today, this makes ${totalText(d)}.`);
