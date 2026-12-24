import assert from "node:assert/strict";
import { test } from "node:test";
import { secretsIn, without } from "../../src/talk/secrets.ts";
// Made up here, and put together so that no scanner takes this file for a leak.
const r = (n: number, of = "aB3dE5fG7hJ9kLmN2pQrS4tUvW6xYz8") => Array.from({ length: n }, (_, i) => of[(i * 7 + (i >> 2)) % of.length]).join(""), hex = (n: number) => r(n, "0a1b2c3d4e5f6789");
export const SECRETS: [string, string][] = [
  ["Anthropic", `use ${"sk-ant-"}api03-${r(60)} for it`], ["OpenAI", `${"sk-"}proj-${r(48)}`], ["Stripe", `key ${"sk_"}live_${r(24)}`], ["Slack", `${"xox"}b-1234567890-${r(24)}`], ["GitHub", `${"gh"}p_${r(36)}`],
  ["AWS", `${"AKIA"}${r(16, "ABCDEFGHJKLMNPQ234567")}`], ["Google", `${"AIza"}${r(35)}`], ["Shopify", `${"shp"}at_${hex(32)}`], ["SendGrid", `${"SG"}.${r(22)}.${r(43)}`], ["JWT", `${"eyJ"}${r(20)}.${"eyJ"}${r(40)}.${r(43)}`],
  ["Bearer", `Authorization: Bearer ${r(40)}`], ["in an address", `postgres://app:${r(12)}@db.example.com/x`], ["private key", `-----BEGIN ${"RSA PRIVATE"} KEY-----\n${r(64)}\n-----END RSA PRIVATE KEY-----`],
  ["said", "the password is Tr0ub4dor&3"], ["said for", "password for Xero is winter-2026!"], ["env", `XERO_CLIENT_SECRET=${r(30)}`], ["json", `{"client_secret": "${r(28)}"}`], ["quoted", "api key: 'abcd-efgh-1234'"],
  ["hex alone", hex(40)], ["mixed alone", `here you go ${r(40)}`], ["German", "Passwort: Sommer2026!"], ["blank inside", `${"sk-ant-"}api03-${r(20)}\u200b${r(20)}`],
];
const TALK = [
  "Chase invoices that are more than 30 days late and post a summary to #finance every Monday at 09:00", "The token is expired", "the password is wrong, what now?", "What is an API key?", "It asks for a client secret. Where do I find that?", "Reset the password is not something it should do",
  "Use xero.accounting.invoices.list and xero.accounting.contacts.getByContactNumber", "agent 3f2504e0-4f89-41d3-9a0c-0305e82c3301", "see https://docs.example.com/en/articles/123456789-how-to-connect-your-account?utm_source=page", "Refund_Policy_2026-Final_version_3_signed.pdf", "invoice INV-0042 for 12,500.00 EUR, IBAN on file",
  "tools.chase-late-invoices.steps.find-open-invoices.with.where", "Donaudampfschifffahrtsgesellschaftskapitän is one word", "/Users/somebody/Documents/Accounts-Payable/2026/Q4/statement.xlsx", "c_1a2b3c4d5e6f", "anna.keller@northwind-office.example", "TransferWiseBusinessAccountStatementDownload", "call it on +44 20 7946 0000 between 08:30 and 17:00", "the pin is on the map", "secret santa: everybody brings a present", "AccountsReceivableAgingSummaryReport2026", "Set rules.ask.money to always",
];
for (const [name, text] of SECRETS) test(`caught: ${name}`, () => { const f = secretsIn(text); assert.ok(f.length, "not caught"); const left = without(text); assert.equal(secretsIn(left).length, 0, left); });
test("talk is left alone", () => { for (const t of TALK) assert.deepEqual(secretsIn(t).map((f) => t.slice(f.from, f.to)), [], t); });
test("what is left out leaves the rest", () => assert.equal(without(`before ${"sk_"}live_${r(24)} after`), "before [left out] after"));
test("a long text does not hold it up", () => { const t = performance.now(); secretsIn("the password for a b c ".repeat(5000)); secretsIn("a".repeat(100_000)); secretsIn("=".repeat(50_000)); assert.ok(performance.now() - t < 1500, `${performance.now() - t} ms`); });
