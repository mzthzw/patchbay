// The same money a second time. A person who asks twice, a bill that comes by email and by post, or a model that has lost its
// place: each is new work to the engine, so nothing else here would notice. It is told by what is sent, not by who asked.
import type { PlatformUse } from "../blueprint/types.ts";
import type { Operation } from "../catalogue/types.ts";
import { freeName } from "../guards/outside.ts";
import { keyOf } from "./steps.ts";
import { clockOf, type Scene } from "./doing.ts";
import { nameOf } from "./logins.ts";

/** Six days, so that what is paid every week on the same day is no repeat. */
export const SOON = 6 * 86400;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** Words and dates are written anew each time; who, what and how much are not. */
const kept = (v: unknown, name = ""): unknown => {
  if (Array.isArray(v)) return v.map((x) => kept(x, name));
  if (isObject(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, kept(v[k], k)] as const).filter(([, x]) => x !== undefined));
  if (freeName(name) || /date|idempot|request_?id|nonce/i.test(name) || v === null || v === "") return undefined;
  return typeof v === "string" ? v.trim().toLowerCase() : v;
};
const at = (s: Pick<Scene, "w">, op: Operation, use: PlatformUse, given: Record<string, unknown>) => `twice/${s.w.blueprint.name}/${keyOf(JSON.stringify([nameOf(use), op.id, kept(given)]))}`;
const on = (s: Pick<Scene, "w">, op: Operation) => op.effect === "money" && s.w.blueprint.guards?.twice !== "mark";

/** When the same went out before, or nothing. */
export async function before(s: Pick<Scene, "w">, op: Operation, use: PlatformUse, given: Record<string, unknown>): Promise<string | undefined> {
  return on(s, op) ? ((await s.w.store.get(at(s, op, use, given)))?.value as { at: string } | undefined)?.at : undefined;
}
/** It went out, or may have. */
export async function went(s: Pick<Scene, "w">, op: Operation, use: PlatformUse, given: Record<string, unknown>): Promise<void> {
  if (on(s, op)) await s.w.store.set(at(s, op, use, given), { at: new Date(clockOf(s.w).now()).toISOString() }, { keep: SOON });
}
export const AGAIN = "The same went out already";
export const saysTwice = (when: string) => `${AGAIN} on ${new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}, to the same place and for the same amount. This would send it a second time.`;
