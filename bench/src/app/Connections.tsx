import { useEffect } from "react";
import type { Connection } from "../../../src/server/connect.ts";
import { data, nameOf, platform } from "../data/state.ts";
import { go } from "../lib/route.ts";
import { many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { joined, loadJoined } from "./state.ts";

export const HOW: Record<Connection["state"], string> = { connected: "Signed in", practice: "On practice", waiting: "Waiting for somebody", broken: "Signed out" };
export const at = (c: Connection) => `/connections/${encodeURIComponent(c.platform)}`;
export const titles = (names: string[]) => names.map((n) => data.get().agents?.find((a) => a.name === n)?.title ?? n);
const RANK: Record<Connection["state"], number> = { broken: 0, waiting: 1, practice: 2, connected: 3 }, FIX: Partial<Record<Connection["state"], string>> = { broken: "Sign in again", waiting: "Go on with it", practice: "Sign in" };
const COLUMNS: Column<Connection>[] = [
  { id: "name", head: "Platform", width: "minmax(180px, 1fr)", cell: (c) => <span className="named"><Mark logo={platform(c.platform)?.logo} name={nameOf(c.platform)} size={20} beside /><b>{nameOf(c.platform)}</b></span>, by: (c) => nameOf(c.platform) },
  { id: "state", head: "State", width: "140px", cell: (c) => c.state === "broken" ? <b>{HOW[c.state]}</b> : HOW[c.state], by: (c) => RANK[c.state] },
  { id: "account", head: "Account", width: "minmax(0, 1fr)", cell: (c) => c.account ?? "" },
  { id: "to", head: "Kind", width: "100px", cell: (c) => c.to === "sandbox" ? "Sandbox" : c.to ? "Live" : "", by: (c) => c.to ?? "" },
  { id: "as", head: "Signed in as", width: "minmax(0, .8fr)", cell: (c) => c.as ?? (c.whose === "service" ? "An account of its own" : "") },
  { id: "agents", head: "Tried by", width: "minmax(0, 1.2fr)", cell: (c) => !c.agents.length ? "No agent yet" : c.agents.length < 3 ? titles(c.agents).join(", ") : many(c.agents.length, "agent"), by: (c) => -c.agents.length },
  { id: "fix", head: "To do", width: "130px", cell: (c) => FIX[c.state] ? <Link className="text cell-do" to={at(c)} aria-label={`${FIX[c.state]}: ${nameOf(c.platform)}`}>{FIX[c.state]}</Link> : "" },
];
/** Every platform signed in to, those that need somebody first. */
export default function Connections() {
  const all = joined.use((s) => s.all), bad = joined.use((s) => s.bad); data.use((s) => s.agents); data.use((s) => s.platforms); useEffect(() => { void loadJoined(); }, []); const rows = all?.toSorted((a, b) => RANK[a.state] - RANK[b.state] || nameOf(a.platform).localeCompare(nameOf(b.platform), "en-GB"));
  return <><div className="place-top"><div><h1>Connections</h1><p className="place-says">Signed in to for reading how your systems are set up and for trying agents on them. None of it goes into what is written out.</p></div></div>
    {bad && !all ? <Failed says={bad} again={() => void loadJoined()} /> : <Table label="Connections" rows={rows ?? []} busy={!rows} columns={COLUMNS} id={(c) => `${c.platform}:${c.whose}`} open={(c) => go(at(c))} opens={(c) => `Open ${nameOf(c.platform)}`} phone={(c) => <span className="named"><Mark logo={platform(c.platform)?.logo} name={nameOf(c.platform)} size={20} beside /><b>{nameOf(c.platform)}</b><small>{HOW[c.state]}</small></span>} empty="Nothing is signed in to yet. Agents can be made and tried on practice accounts without it." />}</>;
}
