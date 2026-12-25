// An invented accounts service, small enough to know by heart, so tests say exactly what should happen.
import type { Facts } from "../../src/catalogue/facts.ts";
import type { Operation, Platform, Shape } from "../../src/catalogue/types.ts";
import type { Shelf } from "../../src/blueprint/shelf.ts";
import { words } from "../../src/catalogue/words.ts";

const T: Shape = { type: "string" }, N: Shape = { type: "number" }, D: Shape = { type: "string", format: "date" };
export const ledger: Platform = {
  id: "ledger", name: "Ledger", vendor: "Ledger", category: "Finance and ERP", does: "Accounts", site: "https://ledger.example", host: "https://{site}.ledger.example/v1",
  blanks: [{ name: "site", label: "Site name", example: "northwind" }],
  auth: [{ kind: "oauth-code", authorize: "https://ledger.example/authorize", token: "https://ledger.example/token", pkce: true, refresh: true }, { kind: "key", in: "header", name: "X-Key" }],
};
export const chat: Platform = { id: "chat", name: "Chat", vendor: "Chat", category: "Messages and meetings", does: "Messages", site: "https://chat.example", host: "https://api.chat.example", blanks: [], auth: [{ kind: "oauth-code", authorize: "https://chat.example/authorize", token: "https://chat.example/token", pkce: true, refresh: true }, { kind: "oauth-client", token: "https://chat.example/token" }] };

const customer: Shape = { type: "object", fields: { customerId: { ...T, readOnly: true }, name: T, email: { type: "string", format: "email" } }, required: ["name"] };
const line: Shape = { type: "object", fields: { description: T, quantity: N, unitAmount: N, accountCode: T }, required: ["description", "unitAmount"] };
const invoice: Shape = { type: "object", required: ["customerId", "lines"], fields: { invoiceId: { ...T, readOnly: true }, number: T, customerId: T, status: { type: "string", choices: ["DRAFT", "APPROVED", "PAID", "VOID"] }, dueDate: D, date: D, termDays: N, total: { ...N, readOnly: true }, amountDue: { ...N, readOnly: true }, currency: { type: "string", choices: ["GBP", "EUR"] }, reference: T, lines: { type: "array", items: line } } };
const payment: Shape = { type: "object", required: ["invoiceId", "amount"], fields: { paymentId: { ...T, readOnly: true }, invoiceId: T, amount: N, date: D } };
const message: Shape = { type: "object", required: ["channel", "text"], fields: { channel: T, text: T } };
const path = (name: string) => ({ name, in: "path" as const, required: true, type: "string" });
const query = (name: string, more: Partial<Operation["params"][number]> = {}) => ({ name, in: "query" as const, required: false, type: "string", ...more });
const op = (id: string, title: string, record: string, effect: Operation["effect"], method: string, at: string, more: Partial<Operation> = {}): Operation => ({ id, source: "made-up", title, record, effect, call: { protocol: "rest", method, path: at }, params: [], money: { number: "whole" }, ...more });
const page = { how: "cursor" as const, ask: "cursor", next: "next", size: "limit" };
const many = (name: string, items: Shape): Shape => ({ type: "object", fields: { [name]: { type: "array", items }, next: T } });

export const operations: Operation[] = [
  op("ledger.invoices.list", "List invoices", "Invoice", "read", "GET", "/invoices", { alias: "getInvoices", params: [query("status", { choices: ["DRAFT", "APPROVED", "PAID", "VOID"] }), query("customerId"), query("cursor"), query("limit", { type: "integer" })], result: many("invoices", invoice), pages: page, scopes: ["invoices.read", "invoices"] }),
  op("ledger.invoices.get", "Get an invoice", "Invoice", "read", "GET", "/invoices/{invoiceId}", { params: [path("invoiceId")], result: invoice, scopes: ["invoices.read", "invoices"] }),
  op("ledger.invoices.create", "Create an invoice", "Invoice", "create", "POST", "/invoices", { body: invoice, result: invoice, scopes: ["invoices"] }),
  op("ledger.invoices.update", "Update an invoice", "Invoice", "change", "PATCH", "/invoices/{invoiceId}", { params: [path("invoiceId")], body: { ...invoice, required: [] }, result: invoice, scopes: ["invoices"] }),
  op("ledger.invoices.delete", "Delete an invoice", "Invoice", "delete", "DELETE", "/invoices/{invoiceId}", { params: [path("invoiceId")], scopes: ["invoices"] }),
  op("ledger.customers.list", "List customers", "Customer", "read", "GET", "/customers", { params: [query("cursor"), query("limit", { type: "integer" })], result: many("customers", customer), pages: page }),
  op("ledger.customers.get", "Get a customer", "Customer", "read", "GET", "/customers/{customerId}", { params: [path("customerId")], result: customer }),
  op("ledger.payments.create", "Record a payment", "Payment", "money", "POST", "/payments", { body: payment, result: payment, scopes: ["payments"] }),
  op("chat.messages.send", "Send a message", "Message", "send", "POST", "/messages", { body: message, result: { type: "object", fields: { messageId: T, ...message.fields } } }),
  op("chat.channels.list", "List channels", "Channel", "read", "GET", "/channels", { result: many("channels", { type: "object", fields: { channelId: T, name: T } }) }),
];

export const facts: Record<string, Facts> = {
  ledger: {
    platform: "ledger", read: "2026-06-01", before: [], ways: [], errors: { reason: "error.message", known: [] },
    holds: [
      { on: "Invoice", needs: ["reference"], says: "A new invoice needs a reference.", from: "https://ledger.example/docs/invoices" },
      { on: "Invoice", field: "status", moves: { DRAFT: ["APPROVED", "VOID"], APPROVED: ["PAID", "VOID"], PAID: [], VOID: [] }, says: "A paid invoice stays paid.", from: "https://ledger.example/docs/invoices" },
      { on: "Invoice", field: "reference", most: 20, says: "A reference is at most 20 characters.", from: "https://ledger.example/docs/invoices" },
      { on: "Payment", after: "Invoice", says: "Only an approved invoice can be paid.", from: "https://ledger.example/docs/payments" },
    ],
    repeat: { header: "Idempotency-Key", on: { effects: ["money"] }, says: "Send a key with each payment.", from: "https://ledger.example/docs/repeat" } as Facts["repeat"],
  } as unknown as Facts,
};

/** The two services as the checker sees a catalogue. */
export function shelf(): Shelf {
  const ops = new Map(operations.map((o) => [o.id, structuredClone(o)]));
  const all = [ledger, chat];
  const score = (ask: string, o: Operation) => { const has = new Set(words(`${o.id} ${o.title}`)); return words(ask).filter((w) => has.has(w)).length; };
  return {
    platforms: () => all, platform: (id) => all.find((p) => p.id === id),
    calls: (p) => [...ops.values()].filter((o) => o.id.startsWith(`${p}.`)),
    count: (p) => [...ops.keys()].filter((id) => id.startsWith(`${p}.`)).length,
    get: (id) => ops.get(id) ?? [...ops.values()].find((o) => o.alias && `${o.id.split(".")[0]}.${o.alias}` === id),
    part: () => undefined,
    find: (ask, o = {}) => [...ops.values()].filter((x) => (!o.platforms || o.platforms.includes(x.id.split(".")[0]!)) && (!o.effects || o.effects.includes(x.effect)) && score(ask, x)).sort((a, b) => score(ask, b) - score(ask, a)).slice(0, o.limit ?? 10) as never,
    near: (id, o = {}) => [...ops.values()].filter((x) => x.id.startsWith(id.split(".")[0]!) && (!o.effects || o.effects.includes(x.effect))).sort((a, b) => score(id, b) - score(id, a)).slice(0, o.limit ?? 3).map((x) => x.id),
    related: (id) => (id === "ledger.invoices.create" ? [{ needs: "body.customerId", required: true, id: "ledger.customers.list", title: "List customers", record: "Customer" } as never] : []),
    facts: (p) => facts[p],
    products: () => all.map((p) => ({ platform: p.id, name: p.name, says: [p.name] })), named: () => [],
  };
}

/** A sound agent for the two services. */
export const CHASER = `patchbay: 1
name: invoice-chaser
title: Invoice chaser
job: Finds overdue invoices and chases them.   # one sentence
instructions: |
  Look for overdue invoices when asked.
  Never chase one that is in dispute.
model: { id: claude-opus-5-6, effort: medium, through: anthropic }
starts:
  - on: message
platforms:
  # The books
  - id: ledger
    as: person
    auth: oauth-code
  - { id: chat, as: person, auth: oauth-code }
settings:
  channel: { about: Where to say so, call: chat.channels.list, give: result.channels.0.channelId }
tools:
  # Reads only
  - name: find_overdue
    use: Finds overdue invoices, with who owes what and since when
    input:
      over: { type: number, about: Only above this amount }
    steps:
      - id: find
        call: ledger.invoices.list
        with: { status: APPROVED }
        pages: 3
    give:
      invoices: steps.find.invoices[amountDue > input.over]
  - name: chase
    use: Tells the channel that an invoice is late
    input:
      invoice: { type: text, about: Its id, required: true }
    steps:
      - { id: get, call: ledger.invoices.get, with: { invoiceId: input.invoice } }
      - { id: paid, when: steps.get.amountDue = 0, stop: "{steps.get.number} is paid" }
      - { id: tell, call: chat.messages.send, with: { channel: setting.channel, text: "{steps.get.number} is late" } }
rules:
  ask: { read: never, send: always }
  hide: [email]
fronts:
  - id: web
host: { id: docker }
tests:
  - name: chases a late one
    given:
      ledger.Invoice: [{ invoiceId: i-1, number: INV-0042, status: APPROVED, total: 120, amountDue: 120 }]
    say: [Chase INV-0042]
    script: [{ use: find_overdue, with: { over: 5 } }, { use: chase, with: { invoice: i-1 } }, { say: Done }]
    then: [{ calls: chat.messages.send, times: 1 }, { asks: true }, { never: ledger.payments.create }, { answer: Done }]
`;
