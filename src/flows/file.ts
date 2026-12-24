// Flows as they are on disk: flows/<id>.yaml, one in each, those inside an agent, and teams in flows/teams/. Used by the
// commands, never by a running agent.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isMap, isSeq, LineCounter, parseDocument } from "yaml";
import { agentsIn, openAgent } from "../blueprint/agents.ts";
import type { Flow, Team } from "./types.ts";

export interface FlowFile { /** "supplier-bill", or "late-invoices/chase" for one inside an agent. */ name: string; file: string; agent?: string; flow: Flow; faults: { line?: number; says: string }[]; /** The line of what a finding points at. A step is found by its id, however deep it lies. */ line(at: readonly string[]): number | undefined }
export interface TeamFile { name: string; file: string; lead: string; team: Team; faults: { line?: number; says: string }[] }
const NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function read(text: string) {
  const lines = new LineCounter(), doc = parseDocument(text, { lineCounter: lines, uniqueKeys: true }), on = (n: any): number | undefined => (n?.range ? lines.linePos(n.range[0]).line : undefined);
  const faults = doc.errors.map((e) => ({ line: lines.linePos(e.pos[0]).line, says: e.message.split("\n")[0]!.replace(/ at line \d+.*$/, "") }));
  let js: unknown; if (!faults.length) try { js = doc.toJS({ maxAliasCount: 100 }); } catch (e) { faults.push({ line: 1, says: (e as Error).message }); }
  const named = (n: any, id: string): any => { if (isMap(n)) { if (n.get("id") === id && n.get("title") !== undefined) return n; for (const p of n.items) { const r = named((p as any).value, id); if (r) return r; } } else if (isSeq(n)) for (const x of n.items) { const r = named(x, id); if (r) return r; } return undefined; };
  const line = (at: readonly string[], top: any = doc.contents): number | undefined => {
    let node = top, found = on(node), rest = [...at];
    if (at[0] === "steps" && at[1]) { const s = named(top?.get?.("steps", true), at[1]); if (s) { node = s; found = on(s); rest = rest.slice(2); } }
    for (const k of rest) {
      if (isMap(node)) { const p: any = node.items.find((x: any) => String(x.key?.value ?? x.key) === k); if (!p) continue; found = on(p.key) ?? found; node = p.value; }
      else if (isSeq(node)) { const x: any = node.items.find((i: any) => isMap(i) && i.get("id") === k) ?? node.items[Number(k) - 1]; if (!x) return found; found = on(x) ?? found; node = x; }
      else return found;
    }
    return found;
  };
  return { js, faults, line, doc };
}
const bare = (name: string): Flow => ({ id: name, title: name, about: "", starts: [], input: {}, steps: [], stuck: "person" });
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function flowsIn(root: string): FlowFile[] {
  const out: FlowFile[] = [], dir = join(root, "flows");
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((x) => x.endsWith(".yaml")).sort()) {
    const name = f.slice(0, -5), r = read(readFileSync(join(dir, f), "utf8")), faults = [...r.faults];
    if (!NAME.test(name)) faults.push({ line: 1, says: "its name should be lowercase, with dashes" });
    const flow = isObject(r.js) ? r.js as unknown as Flow : bare(name); if (!isObject(r.js) && !faults.length) faults.push({ line: 1, says: "it is empty" });
    if (isObject(r.js) && flow.id !== name) faults.push({ line: r.line(["id"]) ?? 1, says: `the file is called ${f}, so its id should be "${name}"` });
    out.push({ name, file: `flows/${f}`, flow, faults, line: r.line });
  }
  for (const agent of agentsIn(root)) {
    const { sheet } = openAgent(root, agent), all = sheet.blueprint.flows;
    for (const [i, flow] of (Array.isArray(all) ? all : []).entries()) if (isObject(flow)) out.push({ name: `${agent}/${flow.id}`, file: `agents/${agent}/${sheet.where(["flows", i]).file ?? "agent.yaml"}`, agent, flow, faults: [], line: (at) => sheet.where(["flows", i, ...at]).line });
  }
  return out;
}
export function teamsIn(root: string): TeamFile[] {
  const out: TeamFile[] = [], dir = join(root, "flows/teams");
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((x) => x.endsWith(".yaml")).sort()) {
    const r = read(readFileSync(join(dir, f), "utf8")), v = isObject(r.js) ? r.js : {}, faults = [...r.faults];
    if (!faults.length && (typeof v.lead !== "string" || !isObject(v.team))) faults.push({ line: 1, says: "a team file says who leads (lead) and what the team is (team)" });
    out.push({ name: f.slice(0, -5), file: `flows/teams/${f}`, lead: String(v.lead ?? ""), team: (isObject(v.team) ? v.team : { how: "lead", members: [] }) as unknown as Team, faults });
  }
  for (const agent of agentsIn(root)) { const t = openAgent(root, agent).sheet.blueprint.team; if (isObject(t)) out.push({ name: agent, file: `agents/${agent}/agent.yaml`, lead: agent, team: t as unknown as Team, faults: [] }); }
  return out;
}
