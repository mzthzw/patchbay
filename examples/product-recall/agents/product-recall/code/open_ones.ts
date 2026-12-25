// The recalls that are open, as the search answered. Zendesk's search is a minute or two behind; a recall just opened is found by its batch in recall_status.
import { list, recallOf } from "./facts.ts";
export default function ones({ steps }: any) {
  const all = list(steps.s?.results).filter((t: any) => !["solved", "closed"].includes(t.status)).map(recallOf).filter((r) => r.batch);
  return { open: all.map((r) => ({ batch: r.batch, product: r.product, class: r.cls, notices_agreed: r.agreed, reported: r.reported })), how_many: all.length };
}
