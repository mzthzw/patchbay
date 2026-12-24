// What a platform can tell of: its list of events, where there is one. By itself, so that a page that needs no more than
// this stays light.
import { eventSays } from "../../../../src/path/words.ts";
import { ask } from "../../data/api.ts";
import { store } from "../../lib/store.ts";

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
