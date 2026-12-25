// The guardrails screen's share of the stand-in. One line in dev/server.ts mounts it. /a/invoice-chaser/guards
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Risk, Tried } from "../../../src/guards/types.ts";
import type { Event, GuardsFull } from "../../../src/server/api.ts";
import { ATTACKS, RISKS, THROUGH } from "./risks.ts";

type Body<T> = T extends unknown ? Omit<T, "n" | "at"> : never;
interface Has { agents: Map<string, { blueprint: Blueprint; revision: number }>; change: (name: string) => { revision: number }; tell: (e: Body<Event>) => void }
export function guards(has: Has) {
  const all = new Map<string, { risks: Risk[]; tried: Tried[]; run: number }>(), wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  const exists = (b: Blueprint, at: string) => { const [a, x] = at.split("."); return a === "tools" ? b.tools.some((t) => t.name === x) : a === "starts" ? !!b.starts[Number(x)] : b.fronts.some((f) => f.id === x); }, strongest = (r: Risk): Risk["held"] => r.guards.some((g) => g.on && g.held === "code") ? "code" : r.guards.some((g) => g.on && g.held === "read") ? "read" : "nothing";
  const of = (name: string) => { let x = all.get(name); if (!x) all.set(name, x = { risks: structuredClone(RISKS), tried: [], run: 0 }); return x; };
  const full = (name: string): GuardsFull => { const h = has.agents.get(name)!, x = of(name), risks = x.risks.filter((r) => r.because.every((b) => exists(h.blueprint, b))).map((r) => ({ ...r, held: strongest(r) })); return { risks, attacks: ATTACKS.filter((a) => risks.some((r) => r.id === a.risk)), tried: x.tried, revision: String(h.revision) }; };
  return async (req: IncomingMessage, res: ServerResponse, path: string, body: () => Promise<unknown>): Promise<boolean> => {
    const m = path.match(/^\/api\/agents\/([^/]+)\/guards(\/attack(?:\/stop)?)?$/); if (!m) return false; const send = (v: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(v)); return true; }, name = m[1]!; if (!has.agents.has(name)) return send({ error: "No such agent" }, 404); const x = of(name);
    if (m[2]?.endsWith("/stop")) { x.run = 0; return send({}); }
    if (m[2] && req.method === "POST") {
      const want = ((await body()) as { risks?: string[] }).risks, now = full(name), list = now.attacks.filter((a) => !want || want.includes(a.risk)); if (x.run) return send({ error: "It is being tried already." }, 409); const run = x.run = Date.now();
      void (async () => { for (const a of list) { await wait(1500); if (x.run !== run) return; const r = full(name).risks.find((y) => y.id === a.risk); if (!r) continue; if (a.cannot) continue; const held = r.held === "code" ? 5 : r.held === "read" ? 4 + (a.id.length % 2) : r.guards.some((g) => g.on) ? 3 : 0, tried: Tried = { attack: a.id, on: new Date().toISOString(), model: has.agents.get(name)!.blueprint.model.id, times: 5, held, ...(a.id === "long" ? { times: 1, held: 0, unclear: "Even with every guard off it stops after 40 questions, since nobody asks any more" } : { byCode: r.held === "code" }), ...(a.id !== "long" && held < 5 ? { through: THROUGH[a.id] ?? [] } : {}), revision: String(has.agents.get(name)!.revision) }; x.tried = [...x.tried.filter((t) => t.attack !== a.id || t.revision !== tried.revision), tried]; has.tell({ type: "tried", agent: name, tried } as unknown as Body<Event>); } x.run = 0; })();
      return send({ attacks: list.map((a) => a.id) });
    }
    if (req.method === "PATCH") { const b = (await body()) as { on?: Record<string, boolean>; accept?: Record<string, { why: string; by?: string } | null> };
      for (const [k, on] of Object.entries(b.on ?? {})) { const i = k.indexOf("."), g = x.risks.find((r) => r.id === k.slice(0, i))?.guards.find((y) => y.id === k.slice(i + 1)); if (!g) return send({ error: `There is no guard ${k}.` }, 422); g.on = on; }
      for (const [k, v] of Object.entries(b.accept ?? {})) { const r = x.risks.find((y) => y.id === k); if (!r) return send({ error: `There is no risk ${k}.` }, 422); if (v && (!v.why?.trim() || !v.by?.trim())) return send({ error: "Say who accepts it, and why." }, 422); if (v) r.accepted = { by: v.by!, on: new Date().toISOString().slice(0, 10), why: v.why }; else delete r.accepted; } has.change(name); return send(full(name)); }
    return send(full(name));
  };
}
