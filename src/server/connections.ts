// What an agent's platforms stand on. Until somebody signs in, that is the practice platform, and what is still to be done is told.
import { agentsIn, openAgent } from "../blueprint/agents.ts";
import { Mistake } from "../cli/types.ts";
import type { Connection } from "./connect.ts";
import type { Route, World } from "./route.ts";

export function practiceRows(w: Pick<World, "root" | "shelf">, o: { agent?: string; platform?: string }): Connection[] {
  const users = (id: string) => agentsIn(w.root).filter((n) => { try { return openAgent(w.root, n).sheet.blueprint.platforms.some((p) => p.id === id); } catch { return false; } });
  const row = (id: string, whose: Connection["whose"]): Connection => ({ platform: id, whose, agents: users(id), state: "practice", needs: (w.shelf.facts(id)?.before ?? []).map((n) => ({ ...n, done: "ask" as const })), ways: [] });
  if (o.agent) return openAgent(w.root, o.agent).sheet.blueprint.platforms.filter((p) => !o.platform || p.id === o.platform).map((p) => row(p.id, p.as === "person" ? "person" : "service"));
  return o.platform && w.shelf.platform(o.platform) ? [row(o.platform, "person")] : [];
}
const notYet = () => { throw new Mistake("Signing in is not in yet. Everything can be made and tried on the practice platforms without it."); };
export const connections: Route[] = [
  { at: "GET /api/connections", may: "owner", run: ({ q }, w) => practiceRows(w, { ...(q.get("agent") ? { agent: q.get("agent")! } : {}), ...(q.get("platform") ? { platform: q.get("platform")! } : {}) }) },
  { at: "POST /api/connections/:platform/start", run: notYet }, { at: "POST /api/connections/:platform/check", run: notYet }, { at: "POST /api/connections/:platform/confirm", run: notYet }, { at: "DELETE /api/connections/:platform", run: notYet },
];
