import { deskOf, list } from "./lib.ts";
export default (g: any) => list(g.steps.closed?.issues).map((i) => ({ key: i.key, d: deskOf(i) })).filter((x) => x.d && x.d.stage === "closed" && !x.d.credit?.told).map((x) => ({ incident: x.key, customer: x.d!.customer, service: x.d!.service, lacks: x.d!.credit?.memo ? "the customer has not been told" : "no credit is booked" }));
