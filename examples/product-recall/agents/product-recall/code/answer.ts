// What a shop or customer says they hold, have sold and have thrown away, against what we sent them.
import { contactOf, list, put } from "./facts.ts";

export default function answer({ input, steps }: any) {
  const want = String(input.who ?? "").trim().toLowerCase(), all = list(steps.reg?.tickets).map(contactOf);
  const exact = all.filter((c) => c.shipment.toLowerCase() === want || c.name.toLowerCase() === want), near = exact.length ? exact : want.length > 2 ? all.filter((c) => c.name.toLowerCase().includes(want)) : [];
  if (near.length !== 1) return { ok: false, why: near.length ? `"${input.who}" fits ${near.length} shipments: ${near.map((c) => `${c.name}, shipment ${c.shipment}, ${c.units} units`).join("; ")}. Say which shipment.` : `Nobody called "${input.who}" is in the register of this recall.` };
  const c = near[0]!, n = [input.held, input.sold, input.wasted].map((x) => Number(x ?? 0)), total = n[0]! + n[1]! + n[2]!;
  if (n.some((x) => !Number.isInteger(x) || x < 0)) return { ok: false, why: "The three numbers have to be whole units, none below nought." };
  if (total > c.units) return { ok: false, why: `${c.name} was sent ${c.units} units, and these come to ${total}. Ask them to count again, or whether they had some from somebody else.` };
  return { ok: true, why: "", c, ticket: c.ticket, left: c.units - total, tags: put(c.tags, { answered: true, held: n[0], sold: n[1], wasted: n[2] }), note: `Answer from ${c.name}: ${n[0]} held, ${n[1]} sold, ${n[2]} thrown away.${c.units > total ? ` ${c.units - total} of the ${c.units} sent are not accounted for.` : ""} Taken down as said: "${String(input.said ?? "").slice(0, 500)}"` };
}
