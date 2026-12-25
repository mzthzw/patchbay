import { contractOf, groupsOf, list, round } from "./lib.ts";

// The terms, as the person asking may see them: the charge is only for finance and the account's own people.
export default function contract(g: any) {
  const rows = list(g.steps.found?.records), money = groupsOf(g.person).some((x) => ["finance-leads", "finance-directors", "managing-directors", "account-owners"].includes(x));
  if (rows.length !== 1) return { found: rows.length, stop: rows.length ? "There are " + rows.length + " active service contracts for this customer. Ask the account owner which one counts; until then open the record without the contract." : "" };
  const { contract: c, missing } = contractOf(rows[0]);
  if (!c) return { found: 1, stop: `Contract ${rows[0].ContractNumber ?? rows[0].Id} does not say: ${missing.join(", ")}. Ask the account owner. Nothing was guessed; until then open the record without the contract.` };
  const monthly = round(Number(rows[0].GrandTotal) / Number(rows[0].Term));
  return { found: 1, stop: "", terms: { ...c, first_reply_minutes: c.first, update_every_minutes: c.every, restore_minutes: c.restore, monthly_charge: money ? monthly : "not shown: ask finance" } };
}
