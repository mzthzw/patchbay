// Calls the page needs to know by name: those the actions make and those set by themselves. Each is asked for once.
import { useCallback, useEffect, useMemo } from "react";
import type { Blueprint, Step } from "../../../src/blueprint/types.ts";
import { store } from "../lib/store.ts";
import { api, type Operation } from "./api.ts";

type Full = Operation & { docs?: string };
const calls = store<{ of: Record<string, Full | null> }>({ of: {} }), asked = new Set<string>();
/** A call is written with the platform's name in this agent; the catalogue knows it by the platform's own. */
export const homeOf = (b: Pick<Blueprint, "platforms"> | undefined, id: string) => { const at = id.indexOf("."), use = b?.platforms.find((p) => p.alias === id.slice(0, at)); return use ? use.id + id.slice(at) : id; };
export const platformFor = (b: Pick<Blueprint, "platforms"> | undefined, id: string) => { const h = id.split(".")[0]!; return b?.platforms.find((p) => (p.alias ?? p.id) === h) ?? b?.platforms.find((p) => p.id === h); };
export const callsOf = (steps: Step[]): string[] => steps.flatMap((s) => "call" in s ? [s.call] : "do" in s ? callsOf(s.do) : []);

function want(ids: string[]) {
  for (const id of ids) if (!asked.has(id) && !id.includes("*")) { asked.add(id); api.call(id).then((c) => calls.set((s) => ({ of: { ...s.of, [id]: c } })), (e) => { if ((e as { status?: number }).status === 404) calls.set((s) => ({ of: { ...s.of, [id]: null } })); else asked.delete(id); }); }
}
/** Undefined while it is fetched, null where there is no such call. */
export function useCalls(b: Blueprint | undefined, ids: string[]): (id: string) => Full | null | undefined {
  const homes = useMemo(() => ids.map((i) => homeOf(b, i)), [b?.platforms, ids.join()]), of = calls.use((s) => s.of); useEffect(() => want(homes), [homes]); return useCallback((id) => of[homeOf(b, id)], [of, b?.platforms]);
}
/** A call in plain words, from its id: "Get contacts". The vendor's own sentence is for the page of the call. */
export const plainCall = (id: string) => { const p = id.split(".").slice(1), [verb = id, thing = ""] = [p.at(-1), p.at(-2) === "me" ? "" : p.at(-2)], s = `${verb} ${thing}`.replace(/[-_]/g, " ").trim().toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
/** The actions that make a call, as they are called in the agent. */
export const actionsWith = (b: Blueprint, id: string) => { const home = homeOf(b, id); return b.tools.filter((t) => callsOf(t.steps).some((c) => homeOf(b, c) === home)).map((t) => t.name); };
/** The calls that say what each platform comes to. */
export const telling = (b: Blueprint | undefined) => b ? [...new Set([...b.tools.flatMap((t) => callsOf(t.steps)), ...b.platforms.flatMap((p) => Object.keys(p.access?.calls ?? {}))])] : [];
