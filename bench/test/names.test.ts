import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { FRONTS } from "../../src/guide/known.ts";
import { plainCall } from "../src/data/calls.ts";
import { letters } from "../src/lib/measure.ts";
test("a platform with no mark shows its first letters", () => { assert.deepEqual(["QuickBooks", "HMRC", "Sage Accounting", "folk", "Signal gateway (signal-cli REST API)", "Aha!", "GOV.UK Notify"].map(letters), ["QB", "HMRC", "SA", "F", "SG", "A", "GN"]); });
test("a call is said in plain words from its id", () => { assert.equal(plainCall("xero.accounting.contacts.get"), "Get contacts"); assert.equal(plainCall("stripe.payments.payment-links.create"), "Create payment links"); assert.equal(plainCall("microsoft-graph.me.send-mail"), "Send mail"); });
test("a way to reach it that is nobody's product has a drawing, never a letter", () => { const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8"), drawn = read("../src/ui/Icon.tsx"), marks = JSON.parse(read("../../catalogue/logos/logos.json")) as object; for (const f of FRONTS) if (!(f.id in marks)) assert.ok(drawn.includes(`"${f.name.toLowerCase()}": "`), f.name); });
