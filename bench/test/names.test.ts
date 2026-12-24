import assert from "node:assert/strict";
import { test } from "node:test";
import { plainCall } from "../src/data/calls.ts";
import { letters } from "../src/lib/measure.ts";
test("a platform with no mark shows its first letters", () => { assert.deepEqual(["QuickBooks", "HMRC", "Sage Accounting", "folk", "Signal gateway (signal-cli REST API)", "Aha!", "GOV.UK Notify"].map(letters), ["QB", "HMRC", "SA", "F", "SG", "A", "GN"]); });
test("a call is said in plain words from its id", () => { assert.equal(plainCall("xero.accounting.contacts.get"), "Get contacts"); assert.equal(plainCall("stripe.payments.payment-links.create"), "Create payment links"); });
