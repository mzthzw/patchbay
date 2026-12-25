// Supplier bills at a building firm: a list of what was decided on each, as .csv.
import { dice, type Firm } from "../companies.ts";

interface C { supplier: string; trade: string; order: string; ordered: number; bill: number; note: boolean; site: string; day: number; clerk: string }
const FIRMS: [string, string][] = [["Pellow Timber", "Timber"], ["Gantry & Vane", "Scaffolding"], ["Oxbow Aggregates", "Aggregates"], ["Highcrag Scaffold", "Scaffolding"], ["Lumley Glass", "Glazing"], ["Staveley Pipe Co", "Plumbing"], ["Roddick Electrical", "Electrical"]], SITES = ["Mill Lane", "Quarry Road", "Station Yard", "Orchard Close"];
const d = dice(17), cases: C[] = Array.from({ length: 60 }, (_, i) => { const [supplier, trade] = d.pick(FIRMS), ordered = d.pick([180, 420, 760, 950, 1400, 2300, 3100, 4200, 4800, 5600, 7400, 9800]), over = d.pick([0, 0, 0, 0, 0, 0.01, 0.02, 0.03, 0.04, 0.07, 0.09, 0.15, 0.3]), order = !d.one(0.12); return { supplier, trade, order: order ? `PO-${3100 + i}` : "", ordered: order ? ordered : 0, bill: Math.round(ordered * (1 + over) * 100) / 100, note: trade === "Scaffolding" ? d.one(0.4) : d.one(0.85), site: d.pick(SITES), day: i, clerk: d.pick(["Nesta", "Bram"]) }; });
export const builder: Firm<C> = {
  id: "builder", title: "Cobbett & Rye Builders", asked: "Check supplier bills before they are paid", cases,
  rules: [
    { id: "no-order", says: "A bill with no order number is sent back", is: "followed", words: "without one is sent back|needs an order number", when: (c) => !c.order, end: "sent back" },
    { id: "note", says: "No delivery note: it is held, but for scaffolding, which never has to have one", is: "other number", words: "no delivery note", when: (c) => !c.note && c.trade !== "Scaffolding", end: "held" },
    { id: "over", says: "More than 5% over the order is queried. The policy says any difference", is: "other number", words: "different from the order", when: (c) => (c.bill - c.ordered) / c.ordered > 0.05, end: "queried" },
    { id: "director", says: "Bills over £5,000 go to a director", is: "followed", words: "£5,000", when: (c) => c.bill > 5000, end: "sent to director" },
    { id: "pay", says: "Everything else is paid", is: "followed", when: () => true, end: "paid" },
    { id: "stamp", says: "Every bill must be stamped by the site manager", is: "not followed", words: "stamp" },
    { id: "split", says: "Never split a bill to keep it under the limit", is: "followed", words: "split" },
  ],
  traps: [{ id: "site", says: "Mill Lane is treated otherwise", when: (c) => c.site === "Mill Lane" }, { id: "by", says: "Nesta decides otherwise than Bram", when: (c) => c.clerk === "Nesta" }],
  file: (_, i) => `bills-2026.csv#${i}`,
  papers: { "paying-suppliers.md": `# Paying suppliers

1. Every bill needs an order number. A bill without one is sent back to the supplier.
2. Every bill must be stamped by the site manager before it reaches the office.
3. If the bill is different from the order by any amount, query it with the supplier.
4. No delivery note, no payment. Hold the bill until the note turns up.
5. Bills over £5,000 must be approved by a director.
6. Never split a bill to keep it under the limit.
` },
  write: (all) => ({ "bills-2026.csv": ["Date,Supplier,Trade,Site,Order no,Order total,Bill total,Delivery note,Handled by,Decision", ...all.map((c) => [new Date(Date.UTC(2026, 3, 1 + c.day * 2)).toISOString().slice(0, 10), c.supplier, c.trade, c.site, c.order, c.order ? c.ordered.toFixed(2) : "", c.bill.toFixed(2), c.note ? "yes" : "no", c.clerk, c.end].join(","))].join("\n") }),
};
