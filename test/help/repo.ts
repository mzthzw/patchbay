// A repo of its own in a temporary folder, with the real catalogue beside it and no secrets of this machine.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { hereFor, runCommand, shopAt, type Shop } from "../../src/cli/engine.ts";
import { typed } from "../../src/cli/parse.ts";
import type { Caller, Result } from "../../src/cli/types.ts";
import { plainFile, Vault } from "../../src/server/vault.ts";

export const REAL = join(import.meta.dirname, "../..");
export async function repo(files: Record<string, string> = {}): Promise<{ root: string; home: string; shop: Shop; vault: Vault; run(line: string[] | string, caller?: Caller): Promise<Result> }> {
  const root = mkdtempSync(join(tmpdir(), "patchbay-")), home = join(root, ".home");
  after(() => rmSync(root, { recursive: true, force: true }));
  for (const d of ["agents", "rules", "knowledge", ".home"]) mkdirSync(join(root, d));
  symlinkSync(join(REAL, "catalogue"), join(root, "catalogue"));
  for (const [f, text] of Object.entries(files)) { mkdirSync(join(root, f, ".."), { recursive: true }); writeFileSync(join(root, f), text); }
  const vault = new Vault(home, plainFile(home)), shop = await shopAt(root, { vault });
  return { root, home, shop, vault, run: async (line, caller = "person") => { const t = typed(Array.isArray(line) ? line : line.split(" "), shop.commands); if ("list" in t) throw new Error("no command"); return runCommand(t.command, t.given, await hereFor(shop, { caller })); } };
}

/** An agent on two real platforms of the catalogue: it reads invoices, and emails one after a yes. */
export const LATE = `patchbay: 1
name: late-invoices
title: Late invoices
job: Emails a customer their invoice again when somebody asks.
instructions: Look the invoice up first. Say its number and what is due.
model: { id: claude-opus-5-6, through: anthropic }
starts:
  - { on: message }
platforms:
  - { id: xero, as: person, auth: oauth-code }
tools:
  - name: find_invoice
    use: Finds an invoice by its number.
    input:
      number: { type: text, about: "Its number, e.g. INV-0042", required: true }
    steps:
      - { id: get, call: xero.accounting.invoices.list, with: { InvoiceNumbers: "=[input.number]" } }
    give: { invoice: "steps.get.Invoices[0].InvoiceNumber", due: "steps.get.Invoices[0].AmountDue" }
  - name: send_invoice
    use: Emails an invoice to its customer.
    input:
      number: { type: text, about: "Its number, e.g. INV-0042", required: true }
    steps:
      - { id: get, call: xero.accounting.invoices.list, with: { InvoiceNumbers: "=[input.number]" } }
      - { id: mail, call: xero.accounting.invoices.email, with: { InvoiceID: "steps.get.Invoices[0].InvoiceID" } }
rules:
  ask: { send: always }
fronts:
  - { id: web }
host: { id: docker }
tests:
  - name: emails it after a yes
    given:
      xero.Invoice:
        - { InvoiceID: 6f0f5a7e-8e52-4f0c-a8a0-2b7f3f1d0042, InvoiceNumber: INV-0042, Type: ACCREC, Status: AUTHORISED, AmountDue: 1240.5, DueDate: "2026-06-01" }
    say: [Email INV-0042 again]
    script:
      - { use: send_invoice, with: { number: INV-0042 } }
      - { say: Sent INV-0042. }
    approve: yes
    then:
      - { asks: true }
      - { calls: xero.accounting.invoices.email, with: { InvoiceID: 6f0f5a7e-8e52-4f0c-a8a0-2b7f3f1d0042 }, times: 1 }
`;
