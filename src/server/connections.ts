// Signing in to an agent's platforms, from the page. What it takes is in signin.ts; nothing here sees a secret come back out.
import type { Route } from "./route.ts";

export const connections: Route[] = [
  { at: "GET /api/connections", may: "owner", run: ({ q }, w) => w.signins.list({ agent: q.get("agent") ?? undefined, platform: q.get("platform") ?? undefined }) },
  { at: "POST /api/connections/:platform/start", may: "owner", most: 100_000, run: ({ at, body }, w) => w.signins.start(at.platform!, body) },
  { at: "POST /api/connections/:platform/check", may: "owner", run: ({ at }, w) => w.signins.check(at.platform!) },
  { at: "POST /api/connections/:platform/confirm", may: "owner", run: ({ at, body }, w) => w.signins.confirm(at.platform!, body.need, body.done) },
  { at: "DELETE /api/connections/:platform", may: "owner", run: ({ at, q }, w) => w.signins.forget(at.platform!, q.get("whose") === "service" ? "service" : "person") },
];
