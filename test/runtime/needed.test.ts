// What a call must give, where the platform takes the same thing in more than one way. Held against the real facts files.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Catalogue } from "../../src/catalogue/index.ts";
import { breaks } from "../../src/runtime/facts.ts";

const shelf = new Catalogue(undefined, { local: false });
const held = (id: string, sends: unknown, unknown?: (v: unknown) => boolean) => breaks(shelf.facts(id.split(".")[0]!), shelf.get(id)!, sends, unknown ? { unknown } : {});
const missing = (id: string, sends: unknown) => held(id, sends).filter((b) => b.why === "missing").map((b) => b.at).sort();

const ENVELOPE = "docusign.esignature.accounts.envelopes.create", sent = { status: "sent", emailSubject: "Lease for unit 4" };
test("an envelope is sent with its own documents and recipients, or from a template", () => {
  assert.deepEqual(missing(ENVELOPE, { ...sent, documents: [{ documentId: "1", name: "Lease.pdf" }], recipients: { signers: [{ recipientId: "1", name: "Orla Fenwick" }] } }), []);
  assert.deepEqual(missing(ENVELOPE, sent), ["documents", "recipients"]);
  assert.deepEqual(missing(ENVELOPE, { ...sent, templateId: "t-1", templateRoles: [{ roleName: "Tenant", name: "Orla Fenwick", email: "orla.fenwick@northwind.example" }] }), []);
  assert.deepEqual(missing(ENVELOPE, { ...sent, compositeTemplates: [{ serverTemplates: [{ sequence: "1", templateId: "t-1" }] }] }), []);
});
test("the subject is asked for in every case, a draft asks for nothing, and whoever is stopped is told the other way", () => {
  assert.deepEqual(missing(ENVELOPE, { status: "sent", templateId: "t-1" }), ["emailSubject"]);
  assert.deepEqual(missing(ENVELOPE, { status: "created" }), []);
  assert.match(held(ENVELOPE, sent)[0]!.says, /documents and recipients, or a templateId/);
  assert.deepEqual(missing(ENVELOPE, { ...sent, templateId: "" }), ["documents", "recipients"], "an empty id is none");
  assert.deepEqual(held(ENVELOPE, { ...sent, templateId: "?" }, (v) => v === "?"), [], "one that is not known yet counts as given");
  assert.deepEqual(missing("docusign.esignature.accounts.envelopes.update", { status: "sent" }), [], "a draft that is there is sent by its status alone");
});
test("other platforms that take the same thing in two ways", () => {
  const cases: [string, unknown, string[]][] = [
    ["xero.accounting.payments.create", { Account: { Code: "090" }, Amount: 20 }, ["Invoice"]],
    ["xero.accounting.payments.create", { CreditNote: { CreditNoteID: "c-1" }, Account: { Code: "090" }, Amount: 20 }, []],
    ["xero.accounting.payments.create", { InvoiceNumber: "INV-0042", Code: "090", Amount: 20 }, []],
    ["xero.accounting.contact-groups.contacts.create", { Contacts: [{ ContactID: "c-1" }] }, []],
    ["xero.accounting.contacts.create", { Contacts: [{ EmailAddress: "accounts@northwind.example" }] }, ["Name"]],
    ["linear.issue.create", { input: { teamId: "t-1", templateId: "p-1" } }, []],
    ["linear.issue.create", { input: { teamId: "t-1" } }, ["title"]],
    ["github.repos.pulls.create", { head: "fix", base: "main", issue: 42 }, []],
    ["github.repos.pulls.create", { head: "fix", base: "main" }, ["title"]],
    ["jira.version.create", { name: "2.1", project: "OPS" }, []],
    ["jira.version.create", { name: "2.1" }, ["projectId"]],
  ];
  for (const [id, sends, want] of cases) assert.deepEqual(missing(id, sends), want, `${id} ${JSON.stringify(sends)}`);
});
test("what a new record needs is not asked of a copy, a draft or a link to one that is there", () => {
  assert.deepEqual(missing("monday.board.duplicate", { board_id: "1", duplicate_type: "duplicate_board_with_structure" }), []);
  assert.deepEqual(missing("box.platform.folders.copy", { parent: { id: "0" } }), []);
  assert.deepEqual(missing("box.platform.folders.create", { parent: { id: "0" } }), ["name"]);
  assert.deepEqual(missing("confluence.pages.create", { spaceId: "s-1", status: "draft" }), []);
  assert.deepEqual(missing("microsoft-graph.education.schools.users.ref.create", { "@odata.id": "https://graph.microsoft.com/v1.0/education/users/1" }), []);
  assert.deepEqual(missing("microsoft-graph.sites.term-store.groups.create", {}), []);
  assert.deepEqual(missing("microsoft-graph.groups.create", { displayName: "Finance" }), ["mailEnabled", "mailNickname", "securityEnabled"]);
});
