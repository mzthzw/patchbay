// The sign-ins this agent needs, as the server knows them. What is typed as a secret passes through here once, to this
// machine's own keychain, and is kept nowhere on the page.
import type { Connection } from "../../../src/server/connect.ts";
import { ask, from } from "../app/api.ts";
import { data, live, notice } from "../data/state.ts";
import { keepSame } from "../lib/patch.ts";
import { store } from "../lib/store.ts";

const e = encodeURIComponent, words = (x: unknown) => x instanceof Error ? x.message : String(x);
export const signed = store<{ name: string; all: Connection[] | null; bad: string }>({ name: "", all: null, bad: "" });
export async function loadSigned(name: string) {
  if (signed.get().name !== name) signed.set({ name, all: null, bad: "" });
  try { const all = await ask<Connection[]>("GET", `/connections?agent=${e(name)}`); if (signed.get().name === name) signed.set((s) => ({ all: keepSame(s.all, all), bad: "" })); } catch (x) { if (signed.get().name === name) signed.set({ bad: words(x) }); }
}
live((x) => { if (x.type === "connection" && signed.get().all) void loadSigned(signed.get().name); });
let link = data.get().link; data.on(() => { const now = data.get().link, back = link === "down" && now === "up"; link = now; if (back && signed.get().name) void loadSigned(signed.get().name); });

/** Only an address of the web, or one on this machine, is opened. */
export const safe = (to: string) => { try { const u = new URL(to, location.href); return u.protocol === "https:" || u.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname); } catch { return false; } };
export async function leave(platform: string, whose: "person" | "service", name: string) { try { await from.signOut(platform, whose); notice(`Signed out of ${name}`); } catch (x) { notice(`Not signed out. ${words(x)}`, { bad: true }); } void loadSigned(signed.get().name); }
