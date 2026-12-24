// What a platform can tell of: its list of events where there is one, and the name of an event as a sentence. By itself, so
// that a page that needs no more than this stays light.
import { ask } from "../../data/api.ts";
import { store } from "../../lib/store.ts";

const plain = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/[_\-./:]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
const BY_ITSELF: Record<string, string> = { failed: "fails", succeeded: "succeeds", expired: "expires", arrived: "arrives", started: "starts", ended: "ends", finished: "ends", joined: "joins", left: "leaves", answered: "is answered" };
const BARE: Record<string, string> = { create: "created", update: "updated", delete: "deleted", remove: "removed", add: "added", cancel: "cancelled", close: "closed", complete: "completed", approve: "approved", decline: "declined", reject: "rejected", void: "voided", sign: "signed", send: "sent", pay: "paid", refund: "refunded", publish: "published", fulfill: "fulfilled" };
const DONE = /(?:[a-z]{2}ed|sent|paid|done|made|lost|won|set|put|read|held|late|overdue|due|ready|open|given|taken|written|chosen)$/;
const MASS = new Set(["mail", "email", "stock", "inventory", "feedback", "work", "money", "data"]);
const one = (s: string) => /(?:ss|us|is)$/.test(s) ? s : /ies$/.test(s) ? `${s.slice(0, -3)}y` : /(?:ch|sh|x|ss)es$/.test(s) ? s.slice(0, -2) : /[^s]s$/.test(s) ? s.slice(0, -1) : s;
const a = (s: string) => MASS.has(s.split(" ").at(-1)!) ? s : `${/^(?:[aeio]|u(?!ni|se))/.test(s) ? "an" : "a"} ${s}`;
const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "orders/fulfilled" is "An order is fulfilled", "newChatMessage" is "A new chat message arrives". What cannot be read so is given as words. */
export function eventSays(id: string): string {
  const w = plain(id).split(" ").filter(Boolean), last = w.at(-1) ?? "", what = w.slice(0, -1);
  if (!w.length) return "";
  if (w[0] === "new" && w.length > 1) return up(`${a(w.join(" "))} arrives`);
  const thing = what.length ? a([...what.slice(0, -1), one(what.at(-1)!)].join(" ")) : "", does = BY_ITSELF[last] ?? (BARE[last] ? `is ${BARE[last]}` : DONE.test(last) ? `is ${last}` : undefined);
  return thing && does ? up(`${thing} ${does}`) : up(w.join(" "));
}

/** `id`: the vendor's own name for it, as it arrives. */
export interface EventRow { id: string; says: string; record?: string; docs?: string }
export const lists = store<{ of: Record<string, EventRow[]> }>({ of: {} }), asked = new Set<string>();
export function want(platform: string) {
  if (!platform || asked.has(platform)) return; asked.add(platform);
  // One that is not known has no list, and its events are typed. One that did not answer is asked again another time.
  ask<EventRow[]>("GET", `/platforms/${encodeURIComponent(platform)}/events`).then((l) => lists.set((s) => ({ of: { ...s.of, [platform]: Array.isArray(l) ? l : [] } })), (e: { status?: number }) => { if (e.status === 404) lists.set((s) => ({ of: { ...s.of, [platform]: [] } })); else asked.delete(platform); });
}
/** What happens, by the platform's own list where that is here already. */
export const happens = (platform: string, event: string) => lists.get().of[platform]?.find((x) => x.id === event)?.says ?? eventSays(event);
