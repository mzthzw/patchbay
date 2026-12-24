import { useEffect } from "react";
import type { AgentRow, StepId } from "../../../src/server/api.ts";
import type { OutId } from "../../../src/exports/types.ts";
import { data, loadAgents } from "../data/state.ts";
import { go } from "../lib/route.ts";
import { ago } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { minute } from "./state.ts";
import { homeOf } from "./way.ts";

export const STEP: Record<StepId, string> = { job: "Job", platforms: "Platforms", actions: "Actions", connect: "Connect", knowledge: "Knowledge", rules: "Rules", guards: "Guardrails", flow: "Flow", front: "Front end", host: "Host", try: "Try", write: "Outputs" };
const far = ({ state: s }: AgentRow) => s.problems ? `${s.problems} to finish, first in ${STEP[s.step]}` : s.written ? "Finished" : "Ready to write out";
export const OUT: Partial<Record<OutId, string>> = { project: "Project", make: "Make", zapier: "Zapier", "power-automate": "Power Automate", "logic-apps": "Logic Apps", "step-functions": "Step Functions", "node-red": "Node-RED", activepieces: "Activepieces", windmill: "Windmill", pipedream: "Pipedream", workato: "Workato", "copilot-studio": "Copilot Studio", "m365-agent": "Microsoft 365", agentforce: "Agentforce", dify: "Dify", flowise: "Flowise", langflow: "Langflow", langgraph: "LangGraph", "openai-agents": "OpenAI Agents", "claude-agent": "Claude Agent SDK", crewai: "CrewAI", elevenlabs: "ElevenLabs", vapi: "Vapi", retell: "Retell", mcp: "MCP server", skill: "Skill", openapi: "OpenAPI", handbook: "Handbook" };
/** The steps on the way and how many are behind it. Written out, it is at the end. */
const WAY = Object.keys(STEP) as StepId[], done = ({ state: s }: AgentRow) => !s.problems ? s.written ? 1 : .94 : Math.max(.04, WAY.indexOf(s.step) / WAY.length);
const Far = ({ a }: { a: AgentRow }) => { const x = 4 + 64 * done(a); return <span className="far"><svg width="72" height="10" aria-hidden><path d="M4 5h64" stroke="var(--line)" strokeWidth="2" strokeLinecap="round" /><path d={`M4 5H${x}`} stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" /><circle cx={x} cy="5" r="3.5" fill="var(--agents)" /></svg><span>{far(a)}</span></span>; };
export const tests = ({ state: { tests: t } }: AgentRow) => !t ? "Not run" : t.passed === t.of ? `All ${t.of} pass` : `${t.of - t.passed} of ${t.of} fail`;
const COLUMNS: Column<AgentRow>[] = [
  { id: "title", head: "Agent", width: "minmax(180px, 1.2fr)", cell: (a) => <b>{a.title}</b>, by: (a) => a.title },
  { id: "far", head: "How far", width: "minmax(260px, 1.3fr)", cell: (a) => <Far a={a} />, by: (a) => -done(a) },
  { id: "tests", head: "Tests", width: "120px", cell: (a) => { const t = a.state.tests; return t && t.passed < t.of ? <b>{tests(a)}</b> : tests(a); }, by: (a) => a.state.tests ? a.state.tests.passed / a.state.tests.of : -1 },
  { id: "written", head: "Written out to", width: "minmax(0, 1fr)", cell: (a) => { const w = a.state.written; return !w?.length ? "Not yet" : <>{w.map((x) => OUT[x.to] ?? x.to).join(", ")}{w.some((x) => x.changed) && <>, <b>changed since</b></>}</>; }, by: (a) => a.state.written?.[0]?.at ?? "" },
  { id: "changed", head: "Last changed", width: "130px", cell: (a) => ago(a.changed), by: (a) => -Date.parse(a.changed) },
];
/** All that have been made or begun, and how far each is. */
export default function Agents() {
  const rows = data.use((s) => s.agents), bad = data.use((s) => s.agentsBad); minute.use((s) => s.n); useEffect(() => { void loadAgents(); }, []);
  return <><div className="place-top"><div><h1>Agents</h1><p className="place-says">Every agent made or begun here, how far it is, and where it was written out to.</p></div><Link className="button" to="/new">New agent</Link></div>
    {bad && !rows ? <Failed says={bad} again={() => void loadAgents()} /> : <Table label="Agents" rows={rows ?? []} busy={!rows} columns={COLUMNS} id={(a) => a.name} open={(a) => go(homeOf(a.name))} opens={(a) => `Open ${a.title}`} phone={(a) => <><b>{a.title}</b><small>{far(a)}</small></>} empty={<>No agents yet. <Link className="text" to="/new">Make the first one</Link></>} />}</>;
}
