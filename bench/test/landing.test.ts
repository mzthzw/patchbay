// Where a new agent opens: started on /new in each of its ways, by somebody who chose Basic and by somebody who chose Advanced.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const place = { pathname: "/new", search: "", hash: "" }, kept = new Map<string, string>();
const move = (_: unknown, __: string, next: string) => { const u = new URL(next, "http://x"); Object.assign(place, { pathname: u.pathname, search: u.search }); };
Object.assign(globalThis, { location: place, history: { state: { n: 0 }, pushState: move, replaceState: move }, localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
const agent = (name: string, title: string) => ({ blueprint: { name, title, job: title, platforms: [], tools: [], starts: [], fronts: [], tests: [] }, revision: "1", problems: [], state: {}, files: [] });
globalThis.fetch = (async (url: string, o: { method?: string } = {}) => {
  const at = new URL(url, "http://x").pathname, how = o.method ?? "GET"; let out: unknown = [];
  if (at === "/api/agents" && how === "POST") out = agent("late-parcels", "Late parcels"); else if (at.startsWith("/api/agents/")) out = agent(at.split("/")[3]!, "Late parcels");
  else if (at === "/api/new/automation") out = { id: "", from: "n8n", name: "Late parcels", steps: 2, platforms: [], patch: {}, left: [] }; return new Response(JSON.stringify(out));
}) as typeof fetch;
const { bring, start, take } = await import("../src/reading/bring.ts"), { setWay } = await import("../src/app/way.ts"), { data } = await import("../src/data/state.ts");
beforeEach(() => { Object.assign(place, { pathname: "/new", search: "" }); bring.set({ say: "", files: [], automation: null, copy: null, busy: false }); data.set({ notice: null }); });

const WAYS: Record<string, () => unknown> = {
  "a sentence": () => bring.set({ say: "Tell customers when a parcel is late" }), "a copy": () => bring.set({ copy: { name: "refund-desk", title: "Refund desk", platforms: [] } as never }),
  "an automation": () => take([{ path: "late.json", file: new File([JSON.stringify({ nodes: [{}] })], "late.json") }]),
};
for (const [way, address] of [["basic", "/a/late-parcels/basic/job"], ["advanced", "/a/late-parcels/guide"]] as const) for (const [what, put] of Object.entries(WAYS))
  test(`${what}, in ${way}`, async () => { setWay(way); assert.equal(kept.get("patchbay.way"), way); await put(); await start(); assert.equal(data.get().notice, null); assert.equal(place.pathname, address); assert.equal(bring.get().say, ""); assert.equal(bring.get().busy, false); });
