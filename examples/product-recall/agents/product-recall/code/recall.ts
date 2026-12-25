// The recall as the register has it, what stops each next step, and the times that count from now. `item` is the time now.
import { CLASSES, HAZARDS, contactOf, hours, list, put, recallOf, sum } from "./facts.ts";

export default function recall({ steps, item, input }: any) {
  const t = list(steps.m?.tickets)[0];
  if (!t) return { found: false, why: `No recall of ${steps.n.batch} has been opened.` };
  // A tag that only asks somebody to agree is never carried on: with it, every later change would ask again.
  const r = recallOf({ ...t, tags: list(t.tags).filter((x) => x !== "agreeing") }), all = list(steps.reg?.tickets).map(contactOf), c = CLASSES[r.cls], rep = list(steps.rep?.tickets)[0], now = String(item ?? "").replace(/\.\d+Z$/, "Z");
  const out = r.made - r.shipped - r.stock, back = sum(all, (x) => x.held + x.sold + x.wasted), closed = tagged(t, "recall_closed") || ["solved", "closed"].includes(t.status);
  const open = all.filter((x) => !x.answered), untold = all.filter((x) => !x.told && !x.answered);
  // A list shorter than was written down means Zendesk has not given us everybody. Telling some and believing it is all is the worst that can happen.
  const short = r.traced && all.length < r.contacts;
  const left = [
    !r.traced && "nobody has looked up who got it", !r.back && "nobody has looked up whose lots went into it", !r.stopped && "it is still on sale", untold.length > 0 && `${untold.length} not told`, open.length > 0 && `${open.length} not answered: ${open.slice(0, 12).map((x) => x.name).join(", ")}`,
    !r.reported && "the authority's reference is not in the register", !r.stock && r.made > r.shipped && "the warehouse has given no count", all.some((x) => x.held > 0 && !x.booked && (x.kind === "shop" || r.cls > 1)) && "stock that shops or customers hold has no return booked", r.stock > 0 && out !== 0 && `${out} units not accounted for`,
  ].filter(Boolean) as string[];
  return {
    found: true, why: "", closed, now, ...r, tags_now: r.tags, hazard_name: HAZARDS[r.hazard]?.name ?? r.hazard, all, short, untold: untold.length, unanswered: open.map((x) => x.name), left, left_said: left.join("; "), also_said: r.also.length ? ` Other batches with one of the same supplier lots: ${r.also.join(", ")}.` : "", ready: left.length === 0,
    answer_by: hours(now, c.answer), report_ticket: rep?.id, report_due: rep?.due_at ?? "", report_tags: rep?.tags ?? [], missing: out, answered_units: back,
    refunded: all.filter((x) => x.refunded).length, held: sum(all, (x) => x.held), sold: sum(all, (x) => x.sold), wasted: sum(all, (x) => x.wasted), shops: all.filter((x) => x.kind === "shop").length, web: all.filter((x) => x.kind === "web").length,
    tags: { stopped: put(r.tags, { sale_stopped: true }), agreeing: put(r.tags, { agreeing: true, over_1000: r.shipped > 1000 }), lifted: put(r.tags, { sale_stopped: false }), agreed: put(r.tags, { notices_agreed: true }), reported: put(r.tags, { reported: true }), filing: [...new Set([...list(rep?.tags), "filing", "filed"])], closed: put(r.tags, { recall_closed: true }), counted: put(r.tags, { stock: Math.max(0, Math.round(Number(input?.units) || 0)) }) },
  };
}
const tagged = (t: any, x: string) => list(t.tags).includes(x);
