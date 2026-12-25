// The file as it is on disk, a policy taken clause by clause, and the commands.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Mistake, type Here, type Result } from "../../src/cli/types.ts";
import { Catalogue } from "../../src/catalogue/index.ts";
import { read as readDoc } from "../../src/knowledge/read/index.ts";
import { commands } from "../../src/rules/commands.ts";
import { clauses, found, plainly } from "../../src/rules/draft.ts";
import { newBook, readBook, withMore } from "../../src/rules/file.ts";
import type { Rule } from "../../src/rules/types.ts";

const repo = fileURLToPath(new URL("../..", import.meta.url)), catalogue = new Catalogue();
const inFolder = async (run: (root: string, go: (name: string, given?: Record<string, unknown>) => Promise<Result>) => Promise<void>) => {
  const root = mkdtempSync(join(tmpdir(), "rules-"));
  const here = { root, catalogue, call: async (id: string) => { throw new Error(`${id} is not connected`); }, note() {}, tell() {}, signal: new AbortController().signal, caller: "person" } as unknown as Here;
  try { await run(root, (name, given = {}) => commands.find((c) => c.name === name)!.run(given, here) as Promise<Result>); } finally { rmSync(root, { recursive: true, force: true }); }
};
const of = async (text: string) => clauses(await readDoc(Buffer.from(text), "policy.md"));

test("a mistake in the file is told with its line", () => {
  const f = readBook("patchbay: 1\nname: pay\ntitle: Pay\nrules:\n  - id: P-1\n    says: No.\n    on: money\n    then: { do: stopp, tell: No }\n  - id: P-2\n    says: No.\n    onn: money\n    then: { do: stop }\n", "pay");
  assert.equal(f.book, undefined);
  assert.deepEqual(f.faults.map((x) => x.line).sort((a, b) => a! - b!).filter((x) => x === 8 || x! >= 9).length, f.faults.length);
  assert.ok(f.faults.some((x) => x.line === 8 && /one of stop, allow, ask/.test(x.says))); assert.ok(f.faults.some((x) => x.line === 11)); assert.ok(f.faults.some((x) => /tell/.test(x.says)));
  assert.match(readBook("patchbay: 1\nname: [", "pay").faults[0]!.says, /\S/);
});
test("adding a rule loses no comment and moves nothing else", () => {
  const source = "# Ours\npatchbay: 1\nname: pay\ntitle: Pay\nrules:\n  # The first\n  - id: P-1 # kept\n    says: No.\n    on: money\n    then: { do: stop, tell: No }\n";
  const out = withMore(readBook(source, "pay"), { rules: [{ id: "P-2", says: "Yes: always.", on: "read", then: { do: "allow" } }] });
  assert.ok(out.startsWith(source.trimEnd())); assert.equal(readBook(out, "pay").book!.rules[1]!.says, "Yes: always.");
  assert.deepEqual(readBook(newBook("pay", "Pay: all of it", "# not a comment"), "pay").faults, []);
});
test("clauses go by the numbers a person would say", async () => {
  assert.deepEqual((await of("# Travel\n\nWho this is for.\n\n## 1 Booking\n\n1.1 Book early.\n\n1.2 Fly only where:\n\n(a) it is over 400 miles; or\n\n(b) there is no train.\n\n## 2 Claims\n\n2.1 Keep receipts.\nAll of them.\n\nNothing over £50.")).map((c) => [c.at, c.text]), [
    ["para 1", "Who this is for."], ["1.1", "1.1 Book early."], ["1.2", "1.2 Fly only where:"], ["1.2 (a)", "(a) it is over 400 miles; or"], ["1.2 (b)", "(b) there is no train."], ["2.1", "2.1 Keep receipts.\nAll of them."], ["2, para 1", "Nothing over £50."]]);
  assert.deepEqual((await of("## Pay\n\n1. One:\n\n(a) this:\n\n(i) or;\n\n(ii) that;\n\n(b) those.\n\n2. Two.")).map((c) => c.at), ["Pay (1)", "Pay (1) (a)", "Pay (1) (a) (i)", "Pay (1) (a) (ii)", "Pay (1) (b)", "Pay (2)"]);
  assert.deepEqual((await of("4.1 Any of\n\n(g) one\n\n(h) two\n\n(i) three\n\n(j) four")).map((c) => c.at), ["4.1", "4.1 (g)", "4.1 (h)", "4.1 (i)", "4.1 (j)"]);
  assert.deepEqual((await of("1. One.\n\n2. Two.")).map((c) => c.at), ["1", "2"]);
  assert.deepEqual((await of("1.1 One.\n\n1.1 One again.")).map((c) => c.at), ["1.1", "1.1 (2)"]);
});
test("a quote is found whatever the file did to its letters, and never where it is not", async () => {
  assert.equal(plainly("“Suppliers’ ﬁnal in-\nvoice”  –  paid"), "\"suppliers' final invoice\" - paid");
  const all = await of("1.1 A bill over **£500** needs an order, unless it is for rent.\n\n1.2 Nobody approves their own bill.");
  assert.deepEqual(found("A bill over £500 needs an order", all[0]!, all), { is: "here" });
  assert.deepEqual(found("A bill over £500 … unless it is for rent", all[0]!, all), { is: "here" });
  assert.deepEqual(found("nobody approves their own bill", all[0]!, all), { is: "elsewhere", at: "1.2" });
  assert.equal(found("A bill over £5000 needs an order", all[0]!, all).is, "nowhere");
  assert.equal(found("unless it is for rent … A bill over", all[0]!, all).is, "nowhere");
  const torn = await of("1.1 Bills are paid by the fin ance lead within 1 10 days.");
  assert.equal(found("paid by the finance lead", torn[0]!, torn).is, "here"); assert.equal(found("the finance lead within 110 days", torn[0]!, torn).is, "nowhere");
  assert.equal(found("a bill", all[0]!, all).is, "nowhere");
});
test("a policy becomes a book, clause by clause", () => inFolder(async (root, go) => {
  writeFileSync(join(root, "policy.md"), "1.1 This policy covers payments.\n\n1.2 A payment over £1,000 is agreed by the finance lead.\n\n1.3 Nothing is paid at weekends.");
  const at = { file: "policy.md", book: "pay" }, rule = (more: Record<string, unknown>) => JSON.stringify([{ id: "PAY-01", says: "Over £1,000 needs the finance lead.", from: { quote: "A payment over £1,000 is agreed by the finance lead" }, on: "xero.accounting.payments.create", when: "Amount > 1000", then: { do: "stop", tell: "Ask the finance lead." }, ...more }]);
  assert.match((await go("rules draft", at)).text, /clause 1\.1\. 0 of 3 done/);
  await assert.rejects(go("rules draft", { ...at, none: "no" }), Mistake);
  assert.match((await go("rules draft", { ...at, none: "It says only what the policy is for." })).text, /clause 1\.2/);
  // Words that are not there, words of another clause, a call that does not exist, a field it does not take.
  await assert.rejects(go("rules draft", { ...at, give: rule({ from: { quote: "A payment over £2,000 is agreed by the finance lead" } }) }), /not in the document/);
  await assert.rejects(go("rules draft", { ...at, give: rule({ from: { quote: "Nothing is paid at weekends" } }) }), /quote is from 1\.3/);
  await assert.rejects(go("rules draft", { ...at, give: rule({ on: "xero.accounting.payment.create" }) }), /payments\.create/);
  await assert.rejects(go("rules draft", { ...at, give: rule({ when: "Amuont > 1000" }) }), /Amount/);
  await assert.rejects(go("rules draft", { ...at, give: "[{" }), /not JSON/);
  const took = await go("rules draft", { ...at, give: rule({}) });
  assert.match(took.text, /Taken: PAY-01/); assert.match(took.text, /clause 1\.3/);
  await assert.rejects(go("rules draft", { ...at, give: rule({ from: { quote: "Nothing is paid at weekends" } }) }), /there is a rule of that id already/);
  const last = await go("rules draft", { ...at, give: rule({ id: "PAY-02", says: "No payment at weekends.", from: { quote: "Nothing is paid at weekends." }, when: "not (Date is a working day)", then: { do: "stop", tell: "Pay on a working day." } }) });
  assert.equal((last.data as { done: boolean }).done, true); assert.match(last.text, /2 rules made/);
  const made = readBook(readFileSync(join(root, "rules/pay.yaml"), "utf8"), "pay").book!;
  assert.deepEqual(made.rules.map((r: Rule) => [r.id, r.from!.at, r.from!.file]), [["PAY-01", "1.2", "policy.md"], ["PAY-02", "1.3", "policy.md"]]);
  // The policy changes: only the clause that changed is asked about again.
  writeFileSync(join(root, "policy.md"), "1.1 This policy covers payments.\n\n1.2 A payment over £2,000 is agreed by the finance lead.\n\n1.3 Nothing is paid at weekends.");
  assert.match((await go("rules draft", at)).text, /has changed: 1 clause[^]*clause 1\.2/);
}));
test("a file outside the folder is not read, by name or by a link", () => inFolder(async (root, go) => {
  await assert.rejects(go("rules draft", { file: "/etc/hosts", book: "pay" }), /outside/);
  symlinkSync("/etc/hosts", join(root, "policy.txt"));
  await assert.rejects(go("rules draft", { file: "policy.txt", book: "pay" }), /outside/);
  await assert.rejects(go("rules draft", { file: "policy.txt", book: "../pay" }), /Name the book/);
  await assert.rejects(go("rules show", { book: "../package" }), /no rule book/);
}));
test("list, show, check, holds, try and whatif", () => inFolder(async (root, go) => {
  assert.deepEqual((await go("rules list")).data, []);
  mkdirSync(join(root, "rules")); cpSync(join(repo, "skills/write-a-rule-book/example/rules/payables.yaml"), join(root, "rules/payables.yaml"));
  assert.deepEqual((await go("rules list")).data, [{ name: "payables", title: "Paying suppliers", about: "What Quillstone Kitchens allows when a supplier's bill is entered, approved and paid in Xero.", rules: 45 }]);
  assert.match((await go("rules show", { book: "payables", rule: "AP-35" })).text, /6\.7: "Every payment over £10,000/);
  assert.match((await go("rules show", { book: "payables", rule: "approvers" })).text, /finance-director/);
  assert.match(((await go("rules show", { book: "payables" })).data as { revision: string }).revision, /^[0-9a-f]{16}$/);
  const checked = await go("rules check", { books: ["payables"] }), findings = (checked.data as { findings: { level: string; says: string; line?: number }[] }).findings;
  // Slack's calls are looked for only where this copy of the catalogue has them.
  assert.deepEqual(findings.filter((f) => f.level === "stop" && !(/slack/.test(f.says) && !catalogue.get("slack.chat.post-message"))), []); assert.ok(findings.every((f) => f.line));
  const holds = (await go("rules holds", { call: "xero.accounting.payments.create" })).data as { id: string; does: string }[];
  assert.ok(["AP-29", "AP-35", "AP-37"].every((id) => holds.some((h) => h.id === id)) && !holds.some((h) => h.id === "AP-02")); assert.equal(holds[0]!.does, "stops");
  const tried = await go("rules try", { books: ["payables"], call: "xero.accounting.invoices.create", given: JSON.stringify({ Invoices: [{}, {}] }), today: "2026-06-15" });
  assert.equal((tried.data as { go: string }).go, "stop"); assert.match(tried.text, /AP-01/);
  await assert.rejects(go("rules try", { books: ["payables"], call: "xero.accounting.invoices.shred" }), /There is no call/);
  // A rule that needs a call made before it takes one from here, and who has to agree is said.
  const add = { books: ["payables"], call: "xero.accounting.contacts.create", given: JSON.stringify({ Contacts: [{ Name: "Fenwright Linens" }] }), today: "2026-06-15" };
  assert.match((await go("rules try", add)).text, /stopped by AP-19/);
  const after = await go("rules try", { ...add, before: JSON.stringify([{ call: "xero.accounting.contacts.list", given: { searchTerm: "Fenwright Linens" }, got: { Contacts: [] } }]) }); assert.match(after.text, /went ahead/);
  await assert.rejects(go("rules try", { ...add, before: '[{ "call": "xero.accounting.contacts.lst" }]' }), /there is no call "xero.accounting.contacts.lst". Nearest: /);
  await assert.rejects(go("rules try", { ...add, before: "{}" }), /list of the calls made before/);
  // One call that went ahead, judged again by a book that would have stopped it.
  writeFileSync(join(root, "rules/small.yaml"), "patchbay: 1\nname: small\ntitle: Small\ncurrency: GBP\nrules:\n  - { id: S-1, says: Large ones stop., on: xero.accounting.payments.create, when: Amount > 1000, then: { do: stop, tell: Too much } }\n");
  writeFileSync(join(root, "tighter.yaml"), readFileSync(join(root, "rules/small.yaml"), "utf8").replace("1000", "500"));
  writeFileSync(join(root, "past.jsonl"), [400, 700, 1200].map((Amount) => JSON.stringify({ on: { call: "xero.accounting.payments.create", platform: "xero", record: "Payment", effect: "money" }, fields: { Amount }, at: "2026-06-15T10:00:00Z", today: "2026-06-15", person: { id: "p-1", name: "Ada Finch" }, conversation: "c-1", agent: "a", go: Amount > 1000 ? "stop" : "yes" })).join("\n"));
  // An amount as a person writes it, on each side of the limit.
  writeFileSync(join(root, "rules/refunds.yaml"), 'patchbay: 1\nname: refunds\ntitle: Refunds\ngroups: { care-lead: { about: Runs customer care } }\nfacts:\n  refund: { type: money, about: What goes back, at: "money(Amount, \\"GBP\\")" }\nrules:\n  - { id: RF-1, says: Over £25 the lead agrees., on: xero.accounting.payments.create, when: refund > 25 GBP, then: { do: ask, who: { group: care-lead }, within: 2 working days }, tests: [{ given: { refund: 25 GBP }, is: not }, { given: { refund: 25.01 GBP }, is: applies }] }\n');
  assert.deepEqual(((await go("rules check", { books: ["refunds"] })).data as { findings: { level: string }[] }).findings.filter((f) => f.level === "stop"), []);
  const refund = (facts: unknown) => go("rules try", { books: ["refunds"], call: "xero.accounting.payments.create", facts: JSON.stringify(facts) });
  assert.match((await refund({ refund: "25 GBP" })).text, /went ahead/); assert.match((await refund({ refund: "1,025.01 GBP" })).text, /asks care-lead, within 2 working days/);
  await assert.rejects(refund({ refund: 25 }), /"refund" is an amount: write it with its currency/); await assert.rejects(refund({ refnd: "25 GBP" }), /no fact "refnd" in refunds. There are: refund/);
  const what = await go("rules whatif", { book: "small", past: "past.jsonl", to: "tighter.yaml" });
  assert.match(what.text, /3 calls judged again: 2 the same, 1 different \(1 stricter/);
}));
