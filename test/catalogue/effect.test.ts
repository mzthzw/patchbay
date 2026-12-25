// The rules that say what a call does, and the words an event is told in.
import assert from "node:assert/strict";
import { test } from "node:test";
import { effectOf } from "../../tools/effect.ts";
import { inWords } from "../../tools/events.ts";
import { name, titleOf } from "../../tools/name.ts";
import type { Draft } from "../../tools/read/kit.ts";
import { source } from "./kit.ts";

const effect = (method: Draft["method"], path: string, summary = "", more: Partial<Draft> = {}) => {
  const draft: Draft = { name: "", protocol: "rest", method, path, summary, note: "", params: [], ...more };
  return effectOf(draft, name(draft, source("openapi"), new Set([method])), "Finance and ERP");
};

test("a GET that says it does something, in its address and in words, is no read", () => {
  assert.equal(effect("GET", "/invoices/{number}/email", "Send an invoice as email"), "send");
  assert.equal(effect("GET", "/workflows/{id}/disable", "Disable a workflow"), "change");
  assert.equal(effect("GET", "/orders/{id}/cancel", "Cancel an order"), "change");
});

test("a GET whose words only sound like doing stays a read", () => {
  assert.equal(effect("GET", "/orders", "List orders"), "read");
  assert.equal(effect("GET", "/orders/{id}/updates", "Get the updates of an order"), "read");
  assert.equal(effect("GET", "/orders/find", "Enables an app to find an order"), "read");
  assert.equal(effect("GET", "/exports/{id}/download", "Download an export"), "read");
});

test("a thing named after a deed is still only read", () => {
  assert.equal(effect("GET", "/orders/{id}/change-requests"), "read");
  assert.equal(effect("GET", "/timetables/schedule-b"), "read");
  assert.equal(effect("GET", "/clients/{id}/edit", "Shows a client for editing"), "read");
  assert.equal(effect("GET", "/messages/sync", "Synchronize messages"), "read");
  assert.equal(effect("GET", "/users/following", "People the user follows"), "read");
  assert.equal(effect("POST", "/files/delete-batch/check", "Delete batch check", { note: "Returns the status of a job" }), "read");
  assert.equal(effect("GET", "/statistics/link-click", "Link click statistics"), "read");
  assert.notEqual(effect("GET", "/stock/delete-variation-group"), "read", "it has no words, and its address leaves no doubt");
});

test("a PUT that only checks is a read, and one that is told to keep something is not", () => {
  assert.equal(effect("PUT", "/addresses/validate", "Address validation"), "read");
  assert.notEqual(effect("PUT", "/addresses/validate", "Address validation", { note: "Updates the address to its checked form" }), "read");
  assert.equal(effect("POST", "/projects/{id}/logs/query", "", { name: "logs_query_create" }), "read");
  assert.notEqual(effect("POST", "/users/verify-email", "", { name: "users_verify_email_create" }), "read");
});

test("a search sent as POST is a read, and a thing kept under the name of one is not", () => {
  assert.equal(effect("POST", "/orders/search", "Search orders"), "read");
  assert.notEqual(effect("PUT", "/access/denylist", "Update the deny list"), "read");
  assert.notEqual(effect("POST", "/messages/read", "Mark messages as read"), "read");
});

test("what moves money, gives a right or reaches a person is said as such", () => {
  assert.equal(effect("POST", "/payments/{id}/refund", "Refund a payment"), "money");
  assert.equal(effect("POST", "/api-keys", "Create an API key"), "access");
  assert.equal(effect("POST", "/messages/send", "Send a message"), "send");
  assert.equal(effect("POST", "/payments/{id}/retry", "Retry a failed payment"), "money", "it takes the money again");
  assert.equal(effect("POST", "/webhooks/{id}/generate-hmac", "Generate an HMAC key"), "access");
  assert.equal(effect("POST", "/push/templated", "Create a push", { note: "Send notification messages to people" }), "send");
  assert.equal(effect("POST", "/events", "Create an event", { note: "Sends custom events to the bus" }), "create");
  assert.equal(effect("DELETE", "/orders/{id}", "Delete an order"), "delete");
});

test("an event is told in a sentence, from its name alone", () => {
  for (const [id, says] of [["invoice.created", "An invoice is created"], ["orders/partially_fulfilled", "An order is partially fulfilled"], ["contact_deleted", "A contact is deleted"], ["invoices.paid", "An invoice is paid"]] as const) assert.equal(inWords(id).says, says);
  for (const id of ["invoice.payment_failed", "dispute.pending", "customer.subscription.trial_will_end", "webhook", "PING", "ticket.status_changed"]) {
    const { says } = inWords(id);
    assert.match(says, /^[A-Z].*[^\s.]$/, `${id} is told as "${says}"`);
    assert.doesNotMatch(says, /[_{}/]|undefined| {2}/);
  }
});

test("the title of a call that changes something does not say that it lists", () => {
  const title = (method: Draft["method"], path: string, does: "read" | "create" | "change") => titleOf(name({ name: "", protocol: "rest", method, path, summary: "", note: "", params: [] }, source("openapi"), new Set(["GET", method])), "Contact", method, does, path);
  assert.equal(title("POST", "/contact/list", "create"), "Create contacts in bulk");
  assert.equal(title("PUT", "/contact/list", "change"), "Change contacts in bulk");
  assert.equal(title("GET", "/contact/list", "read"), "List contacts");
});
