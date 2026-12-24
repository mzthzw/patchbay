import { useEffect } from "react";
import type { AgentRow, StepId } from "../../../src/server/api.ts";
import { data, loadAgents } from "../data/state.ts";
import { go, guideAt } from "../lib/route.ts";
import { ago } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { minute } from "./state.ts";

const STEP: Record<StepId, string> = { job: "Job", platforms: "Platforms", actions: "Actions", connect: "Connect", knowledge: "Knowledge", rules: "Rules", guards: "Guardrails", flow: "Flow", front: "Front end", host: "Host", try: "Try", write: "Outputs" };
const far = ({ state: s }: AgentRow) => s.problems ? `${s.problems} to finish, first in ${STEP[s.step]}` : s.written ? "Finished" : "Ready to write out";
const tests = ({ state: { tests: t } }: AgentRow) => !t ? "Not run" : t.passed === t.of ? `All ${t.of} pass` : `${t.of - t.passed} of ${t.of} fail`;
const COLUMNS: Column<AgentRow>[] = [
  { id: "title", head: "Agent", width: "minmax(180px, 1.2fr)", cell: (a) => <b>{a.title}</b>, by: (a) => a.title },
  { id: "far", head: "How far", width: "minmax(150px, 1fr)", cell: far, by: (a) => -a.state.problems },
  { id: "tests", head: "Tests", width: "120px", cell: (a) => { const t = a.state.tests; return t && t.passed < t.of ? <b>{tests(a)}</b> : tests(a); }, by: (a) => a.state.tests ? a.state.tests.passed / a.state.tests.of : -1 },
  { id: "written", head: "Written out to", width: "minmax(0, 1fr)", mono: true, cell: (a) => a.state.written ?? "", by: (a) => a.state.written ?? "" },
  { id: "changed", head: "Last changed", width: "130px", cell: (a) => ago(a.changed), by: (a) => -Date.parse(a.changed) },
];
/** All that have been made or begun, and how far each is. */
export default function Agents() {
  const rows = data.use((s) => s.agents), bad = data.use((s) => s.agentsBad); minute.use((s) => s.n); useEffect(() => { void loadAgents(); }, []);
  return <><div className="place-top"><div><h1>Agents</h1><p className="place-says">Every agent made or begun here, how far it is, and where it was written out to.</p></div><Link className="button" to="/new">New agent</Link></div>
    {bad && !rows ? <Failed says={bad} again={() => void loadAgents()} /> : <Table label="Agents" rows={rows ?? []} busy={!rows} columns={COLUMNS} id={(a) => a.name} open={(a) => go(guideAt(a.name))} opens={(a) => `Open ${a.title}`} phone={(a) => <><b>{a.title}</b><small>{far(a)}</small></>} empty={<>No agents yet. <Link className="text" to="/new">Make the first one</Link></>} />}</>;
}
