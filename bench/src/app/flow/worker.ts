// Looks a long flow through off the page's own thread.
import type { Effect } from "../../../../src/catalogue/types.ts";
import type { Flow } from "../../../../src/flows/types.ts";
import { faultsOf, type Faults, type Whole } from "./faults.ts";

export interface Ask { n: number; b: Whole; f: Flow; effects: Record<string, Effect | null> }
export interface Told { n: number; faults: Faults }
addEventListener("message", (e: MessageEvent<Ask>) => { const { n, b, f, effects } = e.data; postMessage({ n, faults: faultsOf(b, f, (id) => effects[id]) } satisfies Told); });
