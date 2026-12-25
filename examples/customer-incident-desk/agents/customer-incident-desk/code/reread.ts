import { contractOf, deskOf, doc, dueAfter, line, list, nowOf, plus } from "./lib.ts";
// Puts the contract into a record that was opened without it, and sets the clocks again from the first report.
export default function reread(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${g.input.incident} is not a customer incident of this desk.` };
  const rows = list(s.found?.records), { contract: c, missing } = contractOf(rows.length === 1 ? rows[0] : null);
  if (!c) return { stop: rows.length === 1 ? `The contract does not say: ${missing.join(", ")}. Ask the account owner; the strictest times still count.` : `There are ${rows.length} active contracts. Ask the account owner; the strictest times still count.` };
  const desk = { ...d, contract: c, first_due: dueAfter(d.reported, c.first, c.cover), restore_due: dueAfter(d.reported, c.restore, c.cover) };
  if (c.regulated && !d.reports) desk.reports = { first: { due: plus(now, 240) }, middle: { due: plus(now, 240 + 72 * 60) }, final: { due: plus(now, 30 * 1440) } };
  return { stop: "", desk, entry: doc(line(now, "Salesforce", `Contract ${c.number} read (${c.level}). First reply was due ${desk.first_due}, restore is due ${desk.restore_due}. The strictest times counted until now.`)) };
}
