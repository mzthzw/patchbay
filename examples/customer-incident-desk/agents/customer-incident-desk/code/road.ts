import { list } from "./lib.ts";
// The way into PagerDuty: one event orchestration with a route to the service each event names.
export default function road(g: any) {
  const hit = list(g.steps.desks?.orchestrations).filter((o) => o.name === g.setting.orchestration);
  return hit.length === 1 ? { stop: "", id: hit[0].id } : { stop: `PagerDuty has ${hit.length} event orchestrations named ${g.setting.orchestration}, so nobody was called. Phone the rota.` };
}
