// What a person reads before saying yes, for writes that a platform wants wrapped several deep.
import assert from "node:assert/strict";
import { test } from "node:test";
import { goesTo, linesOf } from "../../src/runtime/shown.ts";

const at = (l: { name: string; value: string }[]) => Object.fromEntries(l.map((x) => [x.name, x.value]));
test("a mail in Microsoft 365 is To, Subject and the words", () => {
  const given = { message: { subject: "Invoice INV-0042", body: { contentType: "Text", content: "Hello Ines" }, toRecipients: [{ emailAddress: { address: "ines.falk@harrowmere.example" } }, { emailAddress: { name: "Otto Brandt", address: "otto@harrowmere.example" } }], ccRecipients: [] }, saveToSentItems: true };
  assert.deepEqual(at(linesOf(given)), { Subject: "Invoice INV-0042", Message: "Hello Ines", To: "ines.falk@harrowmere.example, Otto Brandt <otto@harrowmere.example>", "Save to sent items": "Yes" });
  assert.equal(goesTo(given), "ines.falk@harrowmere.example, Otto Brandt <otto@harrowmere.example>");
});
test("a coded mail in Gmail is opened", () => {
  const raw = Buffer.from("To: ines.falk@harrowmere.example\r\nSubject: Invoice INV-0042\r\nContent-Type: text/plain\r\n\r\nHello Ines").toString("base64url");
  assert.deepEqual(at(linesOf({ userId: "me", raw })), { "User id": "me", To: "ines.falk@harrowmere.example", Subject: "Invoice INV-0042", Message: "Hello Ines" });
  assert.equal(goesTo({ raw }), "ines.falk@harrowmere.example");
});
test("a note in HubSpot, and the lines of an invoice in Xero", () => {
  assert.deepEqual(at(linesOf({ properties: { hs_note_body: "Called Ines", hs_timestamp: "2026-06-15" } })), { "Hs note body": "Called Ines", "Hs timestamp": "2026-06-15" });
  const l = at(linesOf({ Contact: { ContactID: "c-1" }, LineItems: [{ Description: "Paper", Quantity: 2, UnitAmount: 12.5 }, { Description: "Ink", Quantity: 1, UnitAmount: 40 }] }));
  assert.deepEqual(l, { Contact: "c-1", "Line items 1": "Description: Paper; Quantity: 2; Unit amount: 12.5", "Line items 2": "Description: Ink; Quantity: 1; Unit amount: 40" });
});
test("amounts read as people write them, wherever they stand", () => {
  assert.deepEqual(at(linesOf({ amount: 5000, currency: "gbp" }, { amount: "50 GBP" })), { Amount: "50 GBP", Currency: "gbp" });
  assert.deepEqual(at(linesOf({ line_items: [{ price_data: { unit_amount: 5000, currency: "gbp" }, quantity: 2 }] }, { "line_items.0.price_data.unit_amount": "50 GBP" })), { "Line items": "Unit amount: 50 GBP; Currency: gbp; Quantity: 2" });
});
test("two of one name say whose they are, what was there before is told, and what does not fit is counted", () => {
  assert.deepEqual(at(linesOf({ customer: { name: "Harrowmere", ref: "a" }, supplier: { name: "Brightwater", code: "b" } })), { "Customer name": "Harrowmere", Ref: "a", "Supplier name": "Brightwater", Code: "b" });
  assert.deepEqual(linesOf({ fields: { status: "Closed" } }, {}, { fields: { status: "Open" } }), [{ name: "Status", value: "Closed", was: "Open" }]);
  assert.match(linesOf(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`f${i}`, i]))).at(-1)!.value, /6 more fields, not shown/);
});
test("nothing here is JSON", () => { for (const g of [{ a: { b: { c: 1, d: [{ e: 2, f: { g: 3, h: 4 } }] } } }, { x: [[1, 2], [3]] }]) for (const l of linesOf(g as never)) assert.doesNotMatch(l.value, /[{}[\]"]/); });
