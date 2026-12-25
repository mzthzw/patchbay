import assert from "node:assert/strict";
import { test } from "node:test";
import { begins } from "../../src/server/keep.ts";

test("a try begins with the records of every test, each once", () => {
  const got = begins({ tests: [{ name: "a", given: { "ledger.Invoice": [{ invoiceId: "i-1", total: 1 }] } }, { name: "b", given: { "ledger.Invoice": [{ invoiceId: "i-1", total: 9 }, { invoiceId: "i-2" }], "chat.User": [{ id: "u-1" }] } }] } as never);
  assert.deepEqual(got.given, { "ledger.Invoice": [{ invoiceId: "i-1", total: 1 }, { invoiceId: "i-2" }], "chat.User": [{ id: "u-1" }] });
});
