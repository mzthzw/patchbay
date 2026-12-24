// Calls the vendors publish, for the fixture alone: by id where the catalogue holds them, and with title and kind of record
// where it does not yet. "effect: id | title | record".
import type { Act } from "../../src/basic/types.ts";

const KNOWN: Record<string, string> = {
  "microsoft-graph": "me.send-mail me.messages.list teams.channels.messages.create me.online-meetings.create me.online-meetings.delete drives.items.content.update groups.app-role-assignments.create",
  xero: "accounting.invoices.list accounting.contacts.list accounting.invoices.create accounting.invoices.email accounting.payments.create accounting.bank-transactions.create",
  slack: "chat.post-message conversations.list conversations.kick admin.users.remove", stripe: "charges.list refunds.create payment-intents.capture subscriptions.delete",
  hubspot: "contacts.create deals.update contacts.list", jira: "issue.create issue.update issue.comment.create issue.get", github: "repos.pulls.create repos.pulls.merge repos.issues.list",
  salesforce: "ui-api.records.create jobs.query", servicenow: "record.create sn-chg-rest.change.create", netsuite: "sales-order.create vendor-bill.list", workday: "absence-management.workers.request-time-off.create common.workers.list compensation.workers.request-one-time-payment",
};
const PUBLISHED: Record<string, string> = {
  gmail: "read: messages.list | List messages | Message; send: messages.send | Send a message | Message; create: drafts.create | Create a draft | Draft; change: messages.modify | Modify the labels of a message | Message; delete: messages.trash | Trash a message | Message",
  "google-drive": "read: files.list | List files | File; create: files.create | Create a file | File; change: files.update | Update a file | File; access: permissions.create | Share a file | Permission; send: files.share | Share a file | File; delete: files.delete | Delete a file | File",
  "google-calendar": "read: events.list | List events | Event; create: events.insert | Insert an event | Event; change: events.patch | Patch an event | Event; send: events.insert | Insert an event | Event; delete: events.delete | Delete an event | Event",
  "google-sheets": "read: spreadsheets.values.get | Get a range of values | ValueRange; create: spreadsheets.values.append | Append values | ValueRange; change: spreadsheets.values.update | Update values | ValueRange",
  twilio: "send: messages.create | Create a message | Message; create: calls.create | Create a call | Call; read: messages.list | List messages | Message",
  whatsapp: "send: messages.send | Send a message | Message; read: media.get | Get media | Media",
  shopify: "read: orders.list | List orders | Order; change: products.update | Update a product | Product; create: draft-orders.create | Create a draft order | DraftOrder; money: refunds.create | Create a refund | Refund; delete: products.delete | Delete a product | Product",
  docusign: "send: envelopes.create | Create an envelope | Envelope; read: envelopes.get | Get an envelope | Envelope; change: envelopes.void | Void an envelope | Envelope; create: envelopes.create | Create an envelope | Envelope",
  sharepoint: "read: files.list | List files | File; create: files.create | Create a file | File; change: files.update | Update a file | File", box: "read: files.get | Get a file | File; create: files.upload | Upload a file | File; send: shared-links.create | Share a link | SharedLink",
  airtable: "read: records.list | List records | Record; create: records.create | Create records | Record; change: records.update | Update records | Record",
  zendesk: "read: tickets.list | List tickets | Ticket; create: tickets.create | Create a ticket | Ticket; change: tickets.update | Update a ticket | Ticket; send: tickets.reply | Reply to a ticket | Ticket",
  "sap-s4hana": "read: purchase-orders.list | List purchase orders | PurchaseOrder; create: supplier-invoices.create | Create a supplier invoice | SupplierInvoice; change: sales-orders.update | Update a sales order | SalesOrder; money: payment-runs.create | Create a payment run | PaymentRun",
  square: "read: payments.list | List payments | Payment; money: refunds.create | Refund a payment | Refund", bamboohr: "read: employees.list | List employees | Employee; change: employees.update | Update an employee | Employee; create: time-off.requests.create | Create a time off request | TimeOffRequest",
  mailchimp: "send: campaigns.send | Send a campaign | Campaign; create: members.create | Add a list member | ListMember; read: reports.list | List reports | Report", procore: "read: rfis.list | List RFIs | Rfi; create: punch-items.create | Create a punch item | PunchItem; change: punch-items.update | Update a punch item | PunchItem",
  okta: "access: groups.users.add | Add a user to a group | GroupMembership; read: users.list | List users | User; delete: users.deactivate | Deactivate a user | User", gocardless: "money: payments.create | Create a payment | Payment; read: mandates.list | List mandates | Mandate; create: mandates.create | Create a mandate | Mandate",
  gusto: "read: employees.list | List employees | Employee; change: payrolls.update | Update a payroll | Payroll; create: payrolls.create | Create an off-cycle payroll | Payroll", confluence: "read: pages.list | List pages | Page; create: pages.create | Create a page | Page; change: pages.update | Update a page | Page",
  ramp: "read: transactions.list | List transactions | Transaction; change: cards.suspend | Suspend a card | Card", asana: "read: tasks.list | List tasks | Task; create: tasks.create | Create a task | Task; change: tasks.update | Update a task | Task", snowflake: "read: statements.run | Run a statement | Statement", datadog: "read: monitors.list | List monitors | Monitor; change: monitors.mute | Mute a monitor | Monitor",
};
export const published: Act[] = Object.entries(PUBLISHED).flatMap(([p, all]) => all.split("; ").map((one) => { const [head, title, record] = one.split(" | "), [effect, id] = head!.split(": "); return { id: `${p}.${id}`, title: title!, record: record!, effect: effect as Act["effect"] }; }));
export const held = (platform: string): string[] => (KNOWN[platform] ?? "").split(" ").filter(Boolean).map((x) => `${platform}.${x}`);
