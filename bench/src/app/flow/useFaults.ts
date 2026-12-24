// What is wrong with the flow on show, kept up as it changes.
import { useEffect, useMemo, useState } from "react";
import type { Effect } from "../../../../src/catalogue/types.ts";
import { every } from "../../../../src/flows/check.ts";
import type { Flow } from "../../../../src/flows/types.ts";
import type { CallOf } from "./tells.ts";
import { callsFor, faultsOf, type Faults, type Whole } from "./faults.ts";
import type { Ask, Told } from "./worker.ts";

/** A flow of no more steps than this is looked through at once, so what is wrong is there with the first drawing. */
const FEW = 30, NONE: Faults = { of: new Map(), own: [], stops: 0 };
let at: Worker | null | undefined, n = 0; const waits = new Map<number, (f: Faults) => void>();
const worker = () => at === undefined ? at = typeof Worker === "undefined" ? null : (() => { const w = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }); w.onmessage = (e: MessageEvent<Told>) => { waits.get(e.data.n)?.(e.data.faults); waits.delete(e.data.n); }; return w; })() : at;
export function useFaults(b: Whole, f: Flow, callOf: CallOf): Faults {
  const few = useMemo(() => every(f.steps).length <= FEW, [f]) || !worker(), now = useMemo(() => few ? faultsOf(b, f, (id) => { const c = callOf(id); return c ? c.effect : c; }) : null, [few, b.tools, b.flows, b.knowledge, b.team, f, callOf]), [late, setLate] = useState(NONE);
  useEffect(() => {
    if (few) return; const own = ++n, effects: Record<string, Effect | null> = {}; for (const id of callsFor(b, f)) { const c = callOf(id); if (c !== undefined) effects[id] = c && c.effect; }
    waits.set(own, setLate); worker()!.postMessage({ n: own, b: { tools: b.tools, flows: b.flows ?? [], knowledge: b.knowledge ?? [], ...(b.team ? { team: b.team } : {}), ...(b.settings ? { settings: b.settings } : {}) }, f, effects } satisfies Ask); return () => void waits.delete(own);
  }, [few, b.tools, b.flows, b.knowledge, b.team, f, callOf]);
  return now ?? late;
}
