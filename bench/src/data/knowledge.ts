// Knowledge bases: what each holds, how its reading goes, and changes to it. Nothing is asked for until a page wants it.
import type { Agreed } from "../../../src/knowledge/answers.ts";
import type { Base, Built, From, Piece } from "../../../src/knowledge/types.ts";
import { keepSame, merge, reverse } from "../lib/patch.ts";
import { store } from "../lib/store.ts";
import { ask, Refused } from "./api.ts";
import { live, notice, quiet } from "./state.ts";

export type { Agreed, Base, Built, From, Piece };
export type Kb = Base & { built?: Built; revision?: string };
export interface Reading { done: number; of: number; says?: string }
const e = encodeURIComponent, at = (name: string) => `/knowledge/${e(name)}`, files = (path: string) => path.split("/").map(e).join("/"), words = (x: unknown) => x instanceof Error ? x.message : String(x);
export const kb = {
  all: () => ask<Kb[]>("GET", "/knowledge"),
  make: (body: { title: string; about?: string; sources: From[] }) => ask<Kb>("POST", "/knowledge", body),
  patch: (name: string, patch: unknown) => ask<Kb>("PATCH", at(name), patch),
  build: (name: string) => ask<unknown>("POST", `${at(name)}/build`),
  ask: (name: string, body: { ask: string; as?: string }) => ask<{ pieces: Piece[]; says?: string }>("POST", `${at(name)}/ask`, body),
  files: (name: string) => ask<{ path: string; bytes: number }[]>("GET", `${at(name)}/files`),
  drop: (name: string, path: string) => ask<unknown>("DELETE", `${at(name)}/files/${files(path)}`),
  answers: (name: string, source: string) => ask<Agreed[]>("GET", `${at(name)}/answers/${e(source)}`),
  setAnswers: (name: string, source: string, all: { question: string; answer: string; also: string[] }[]) => ask<Agreed[]>("PUT", `${at(name)}/answers/${e(source)}`, all),
  put: async (name: string, path: string, file: Blob) => { let res: Response; try { res = await fetch(`/api${at(name)}/files/${files(path)}`, { method: "PUT", body: file, headers: { "content-type": "application/octet-stream" } }); } catch { throw new Refused(0, "The server on this machine is not answering."); } if (!res.ok) throw new Refused(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `The server answered ${res.status}.`); },
};

export const bases = store<{ all: Kb[] | null; bad: string; busy: Record<string, Reading> }>({ all: null, bad: "", busy: {} });
export const loadBases = () => kb.all().then((all) => bases.set((s) => ({ all: keepSame(s.all, all), bad: "" })), (x) => bases.set({ bad: words(x) }));
const put = (name: string, fn: (b: Kb) => Kb) => bases.set((s) => ({ all: s.all?.map((b) => b.name === name ? fn(b) : b) ?? null }));
/** Changes a base at once and saves it. `read`: what it holds is different now, so it is read again after. */
export async function changeBase(name: string, patch: Record<string, unknown>, o: { says?: string; read?: boolean } = {}): Promise<void> {
  const was = bases.get().all?.find((b) => b.name === name); if (!was) return; const back = reverse(was, patch) as Record<string, unknown>; put(name, (b) => merge(b, patch) as Kb);
  try { const now = await kb.patch(name, patch); put(name, (b) => keepSame(b, { ...now, ...(b.built && !now.built ? { built: b.built } : {}) })); if (o.says) notice(o.says, { undo: () => { quiet(); void changeBase(name, back, { read: !!o.read }); } }); if (o.read) await readBase(name); }
  catch (x) { notice(`Not saved. ${words(x)}`, { bad: true }); void loadBases(); }
}
export async function readBase(name: string): Promise<void> { bases.set((s) => ({ busy: { ...s.busy, [name]: s.busy[name] ?? { done: 0, of: 1 } } })); try { await kb.build(name); } catch (x) { stop(name); notice(`Not read. ${words(x)}`, { bad: true }); } }
const stop = (name: string) => bases.set((s) => { const busy = { ...s.busy }; delete busy[name]; return { busy }; });

live((x) => {
  if (x.type !== "built") return; if (!bases.get().all) return;
  if (x.state === "running") bases.set((s) => ({ busy: { ...s.busy, [x.base]: { done: x.done ?? 0, of: x.of ?? 1, ...(x.says ? { says: x.says } : {}) } } }));
  else { stop(x.base); if (x.state === "failed") notice(`${bases.get().all?.find((b) => b.name === x.base)?.title ?? x.base} was not read. ${x.says ?? ""}`.trim(), { bad: true }); else if (x.built) { const built = x.built; put(x.base, (b) => ({ ...b, built })); if (!bases.get().all?.some((b) => b.name === x.base)) void loadBases(); } }
});
