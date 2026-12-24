// The stand-in for how far each call has been proved: from the tests that ran and the accounts signed in to.
import type { Blueprint } from "../../src/blueprint/types.ts";
import type { Operation } from "../../src/catalogue/types.ts";
import type { Connection, Proof, ProofRow } from "../../src/server/connect.ts";
import { callsIn } from "./shelf.ts";

const GUESS: Record<string, string[]> = { "xero.accounting.invoices.change": ["Whether this company lets a due date move once an invoice is sent"], "hubspot.crm.notes.create": ["Which fields this company has made required on a note"] };
export function proofOf(b: Blueprint, all: Connection[], call: (id: string) => Operation | undefined, tests: { passed: number; of: number } | undefined, changed: number): ProofRow[] {
  const ids = [...new Set(callsIn(b).map(([, c]) => c))];
  return ids.flatMap((id): ProofRow[] => {
    const op = call(id); if (!op) return []; const platform = op.id.split(".")[0]!, use = b.platforms.find((p) => p.id === platform), c = all.find((x) => x.platform === platform && x.state === "connected"), at = new Date(changed).toISOString();
    const proved: ProofRow["proved"] = (["described", "rules"] as Proof[]).map((level) => ({ level, at })); if (tests) proved.push({ level: "practised", at }); if (c && c.to === use?.on && op.effect === "read") proved.push({ level: "read", at: c.checked ?? at, ...(c.account ? { against: c.account } : {}) });
    const open = proved.some((p) => p.level === "read") ? [] : GUESS[id] ?? [];
    return [{ call: id, platform, effect: op.effect, proved, open, ...(open.length ? { next: c ? "Run the tests in a sandbox, writes too" : "Sign in to a sandbox and run the tests" } : {}) }];
  });
}
