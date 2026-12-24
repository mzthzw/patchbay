import { useEffect, useMemo } from "react";
import type { Connection } from "../../../src/server/connect.ts";
import { data, nameOf, platform } from "../data/state.ts";
import { go } from "../lib/route.ts";
import { many } from "../lib/words.ts";
import { Link } from "../ui/Link.tsx";
import { Mark } from "../ui/Mark.tsx";
import { Failed } from "../ui/Parts.tsx";
import { Combo } from "../ui/Pick.tsx";
import { Table, type Column } from "../ui/Table.tsx";
import { HOW } from "./SignIn.tsx";
import { joined, loadJoined } from "./state.ts";

export const at = (c: Connection) => `/connections/${encodeURIComponent(c.platform)}`;
export const titles = (names: string[]) => names.map((n) => data.get().agents?.find((a) => a.name === n)?.title ?? n);
const RANK: Record<Connection["state"], number> = { broken: 0, waiting: 1, practice: 3, connected: 2 }, FIX: Partial<Record<Connection["state"], string>> = { broken: "Sign in again", waiting: "Go on with it", practice: "Sign in" };
const lacks = (c: Connection) => c.missing?.length ?? 0, fix = (c: Connection) => FIX[c.state] ?? (lacks(c) ? "Give more rights" : ""), rank = (c: Connection) => c.state === "connected" && lacks(c) ? 1.5 : RANK[c.state], day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const COLUMNS: Column<Connection>[] = [
  { id: "name", head: "Platform", width: "minmax(180px, 1fr)", cell: (c) => <span className="named"><Mark logo={platform(c.platform)?.logo} name={nameOf(c.platform)} size={20} beside /><b>{nameOf(c.platform)}</b></span>, by: (c) => nameOf(c.platform) },
  { id: "state", head: "State", width: "140px", cell: (c) => c.state === "broken" ? <b>{HOW[c.state]}</b> : HOW[c.state], by: rank },
  { id: "account", head: "Account", width: "minmax(0, 1.2fr)", cell: (c) => c.account ?? "" },
  { id: "to", head: "Kind", width: "76px", cell: (c) => c.to === "sandbox" ? "To try" : c.to ? "Live" : "", by: (c) => c.to ?? "" },
  { id: "as", head: "Signed in as", width: "minmax(0, .9fr)", cell: (c) => c.as ?? (c.whose === "service" ? "An account of its own" : "") },
  { id: "rights", head: "Rights", width: "110px", cell: (c) => c.state !== "connected" ? "" : lacks(c) ? <b>{lacks(c)} missing</b> : c.given ? "All given" : "", by: (c) => -lacks(c) },
  { id: "until", head: "Until", width: "128px", cell: (c) => c.state !== "connected" ? "" : c.until ? day(c.until) : c.renews ? "Renews itself" : "Not stated", by: (c) => c.until ?? "9" },
  { id: "agents", head: "Tried by", width: "minmax(0, 1.1fr)", cell: (c) => !c.agents.length ? "No agent yet" : c.agents.length < 2 ? titles(c.agents).join(", ") : many(c.agents.length, "agent"), by: (c) => -c.agents.length },
  { id: "fix", head: "To do", width: "130px", cell: (c) => fix(c) ? <Link className="text cell-do" to={at(c)} aria-label={`${fix(c)}: ${nameOf(c.platform)}`}>{fix(c)}</Link> : "" },
];
/** Every platform signed in to, those that need somebody first, then those agents are only tried on with practice accounts. */
export default function Connections() {
  const all = joined.use((s) => s.all), bad = joined.use((s) => s.bad), agents = data.use((s) => s.agents), known = data.use((s) => s.platforms); useEffect(() => { void loadJoined(); }, []);
  const rows = useMemo(() => { if (!all) return null; const has = new Set(all.map((c) => c.platform)), used = new Map<string, string[]>(); for (const a of agents ?? []) for (const p of a.platforms) if (!has.has(p) && platform(p)) used.set(p, [...used.get(p) ?? [], a.name]); return [...all, ...[...used].map(([p, who]): Connection => ({ platform: p, whose: "person", state: "practice", agents: who, needs: [], ways: [] }))].toSorted((a, b) => rank(a) - rank(b) || nameOf(a.platform).localeCompare(nameOf(b.platform), "en-GB")); }, [all, agents, known]);
  const any = useMemo(() => (known ?? []).map((p) => ({ id: p.id, says: p.name, words: `${p.vendor} ${p.category}`, logo: <Mark logo={p.logo} name={p.name} size={18} beside /> })).toSorted((a, b) => a.says.localeCompare(b.says, "en-GB")), [known]);
  return <><div className="place-top"><div><h1>Connections</h1><p className="place-says">Signed in to for reading how your systems are set up and for trying agents on them. None of it goes into what is written out.</p></div><Combo className="join-find" strict value="" label="Sign in to a platform" placeholder="Sign in to a platform" options={any} busy={!known} empty="No platform goes by that name here." onChange={(id) => { if (id) go(`/connections/${encodeURIComponent(id)}`); }} /></div>
    {bad && !all ? <Failed says={bad} again={() => void loadJoined()} /> : <Table label="Connections" rows={rows ?? []} busy={!rows} columns={COLUMNS} id={(c) => `${c.platform}:${c.whose}`} open={(c) => go(at(c))} opens={(c) => `Open ${nameOf(c.platform)}`} phone={(c) => <span className="named"><Mark logo={platform(c.platform)?.logo} name={nameOf(c.platform)} size={20} beside /><b>{nameOf(c.platform)}</b><small>{[HOW[c.state], lacks(c) ? `${lacks(c)} rights missing` : c.account].filter(Boolean).join(", ")}</small></span>} empty="Nothing is signed in to yet. Agents can be made and tried on practice accounts without it." />}</>;
}
