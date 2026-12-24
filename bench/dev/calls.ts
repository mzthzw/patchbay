// Made-up calls for every platform, in the catalogue's shape. Ids follow "<platform>.<api>.<record>.<action>".
import type { Category, Effect, Operation, Param, Shape } from "../../src/catalogue/types.ts";
import { LIST } from "./platforms.ts";

type F = [name: string, type: Shape["type"] | "date" | "choice", note: string, extra?: string[]];
interface Rec { word: string; many: string; path: string; fields: F[]; need: string[]; verbs?: [verb: string, title: string, effect: Effect, fields?: F[]][]; only?: string }

const person: F[] = [["name", "string", "Full name"], ["email", "string", "Email address"], ["phone", "string", "Phone number"]];
const rec = (word: string, many: string, path: string, need: string[], fields: F[], verbs?: Rec["verbs"], only?: string): Rec => ({ word, many, path, fields, need, ...(verbs ? { verbs } : {}), ...(only !== undefined ? { only } : {}) });
const line: F = ["lines", "array", "What is being charged for"];
const money: F[] = [["amount", "number", "Amount in the document's currency"], ["currency", "string", "Three-letter currency code"]];

const RECORDS: Record<Category, [api: string, Rec[]]> = {
  "Finance and ERP": ["accounting", [
    rec("Invoice", "invoices", "Invoices", ["contact", "lines", "due"], [["contact", "string", "Customer the invoice is for"], line, ["due", "date", "Date it must be paid by"], ["number", "string", "Invoice number"], ["reference", "string", "Your customer's order number"], ["status", "choice", "Where it is in its life", ["DRAFT", "SUBMITTED", "AUTHORISED", "PAID", "VOIDED"]], ...money], [["send", "Email an invoice to its contact", "send", [["to", "array", "Addresses, if not the contact's own"]]], ["void", "Void an invoice", "delete"], ["history", "Get an invoice's history and notes", "read"], ["attach", "Attach a file to an invoice", "change", [["file", "string", "File name"]]], ["pdf", "Get an invoice as a PDF", "read"]]),
    rec("Bill", "bills", "Bills", ["supplier", "lines"], [["supplier", "string", "Who is to be paid"], line, ["due", "date", "Date it must be paid by"], ...money], [["approve", "Approve a bill", "change"]]),
    rec("Contact", "contacts", "Contacts", ["name"], [...person, ["account_number", "string", "Your number for this contact"], ["terms", "number", "Days they have to pay"]], [["archive", "Archive a contact", "change"]]),
    rec("Payment", "payments", "Payments", ["invoice", "account", "amount", "date"], [["invoice", "string", "Invoice being paid"], ["account", "string", "Bank account the money moves through"], ["date", "date", "Date of payment"], ...money], undefined, "list,get,create,delete"),
    rec("Credit note", "credit-notes", "CreditNotes", ["contact", "lines"], [["contact", "string", "Customer being credited"], line, ...money], [["allocate", "Set a credit note against an invoice", "change", [["invoice", "string", "Invoice to credit"], ["amount", "number", "Amount to set against it"]]]]),
    rec("Bank transaction", "bank-transactions", "BankTransactions", ["account", "lines"], [["account", "string", "Bank account"], line, ["date", "date", "Date of the transaction"]]),
    rec("Bank transfer", "bank-transfers", "BankTransfers", ["from", "to", "amount"], [["from", "string", "Account the money leaves"], ["to", "string", "Account the money goes to"], ...money], undefined, "list,get,create"),
    rec("Account", "accounts", "Accounts", ["code", "name"], [["code", "string", "Account code"], ["name", "string", "Account name"], ["tax", "string", "Default tax rate"]]),
    rec("Purchase order", "purchase-orders", "PurchaseOrders", ["supplier", "lines"], [["supplier", "string", "Who it is sent to"], line, ["delivery", "date", "Date wanted"]]),
    rec("Item", "items", "Items", ["code"], [["code", "string", "Item code"], ["name", "string", "Item name"], ["price", "number", "Selling price"]]),
    rec("Report", "reports", "Reports", [], [["from", "date", "Start date"], ["to", "date", "End date"]], [["aged-receivables", "Get what customers owe, by age", "read"], ["profit-and-loss", "Get profit and loss", "read"], ["balance-sheet", "Get the balance sheet", "read"]], ""),
    rec("User", "users", "Users", ["email"], person, undefined, "list,get"),
  ]],
  "CRM and sales": ["crm", [
    rec("Company", "companies", "companies", ["name"], [["name", "string", "Company name"], ["domain", "string", "Web address"], ["owner", "string", "Person who looks after it"], ["industry", "string", "Industry"]]),
    rec("Contact", "contacts", "contacts", ["email"], [...person, ["company", "string", "Company they work for"], ["owner", "string", "Person who looks after them"]], [["merge", "Merge two contacts", "change", [["keep", "string", "Contact to keep"], ["drop", "string", "Contact to fold in"]]]]),
    rec("Deal", "deals", "deals", ["name", "stage"], [["name", "string", "Deal name"], ["stage", "string", "Stage it is at"], ["close", "date", "Expected close"], ...money]),
    rec("Note", "notes", "notes", ["body", "on"], [["body", "string", "What the note says"], ["on", "string", "Record the note belongs to"], ["at", "date", "When it happened"]]),
    rec("Task", "tasks", "tasks", ["subject", "due"], [["subject", "string", "What is to be done"], ["due", "date", "When it is due"], ["owner", "string", "Who is to do it"]]),
    rec("Email", "emails", "emails", ["to", "body"], [["to", "string", "Contact to write to"], ["subject", "string", "Subject"], ["body", "string", "Message"]], [["send", "Send an email to a contact", "send", [["to", "string", "Contact to write to"], ["subject", "string", "Subject"], ["body", "string", "Message"]]]], "list,get"),
    rec("Owner", "owners", "owners", [], person, undefined, "list,get"),
    rec("Pipeline", "pipelines", "pipelines", ["name"], [["name", "string", "Pipeline name"]]),
  ]],
  "Payments and banking": ["payments", [
    rec("Payment", "payments", "payment_intents", ["amount", "currency"], [...money, ["customer", "string", "Who is paying"], ["about", "string", "Shown on the statement"]], [["capture", "Take a payment that was held", "money", [["amount", "number", "Amount to take, if less than was held"]]], ["cancel", "Cancel a payment", "change"]], "list,get,create"),
    rec("Payment link", "payment-links", "payment_links", ["amount", "currency", "about"], [...money, ["about", "string", "What it pays for"], ["reference", "string", "Your own reference, such as an invoice number"], ["ends", "date", "Last day it can be used"]], [["deactivate", "Stop a payment link", "change"]], "list,get,create,change"),
    rec("Refund", "refunds", "refunds", ["payment"], [["payment", "string", "Payment to give back"], ...money, ["reason", "choice", "Why", ["duplicate", "fraudulent", "requested_by_customer"]]], undefined, "list,get,create"),
    rec("Customer", "customers", "customers", ["email"], person),
    rec("Payout", "payouts", "payouts", ["amount"], [...money, ["to", "string", "Bank account"]], undefined, "list,get,create"),
    rec("Dispute", "disputes", "disputes", [], [["payment", "string", "Payment in dispute"], ["evidence", "object", "What you say about it"]], [["close", "Accept a dispute", "money"]], "list,get,change"),
    rec("Balance", "balance", "balance", [], [], [["get", "Get the balance", "read"]], ""),
  ]],
  "Messages and meetings": ["mail", [
    rec("Message", "messages", "messages", ["to", "body"], [["to", "array", "Who it goes to"], ["cc", "array", "Who gets a copy"], ["subject", "string", "Subject"], ["body", "string", "Message"], ["importance", "choice", "How it is marked", ["low", "normal", "high"]]], [["send", "Send a message", "send", [["to", "array", "Who it goes to"], ["cc", "array", "Who gets a copy"], ["subject", "string", "Subject"], ["body", "string", "Message"], ["attachments", "array", "Files to send with it"]]], ["reply", "Reply to a message", "send", [["body", "string", "Message"]]], ["forward", "Forward a message", "send", [["to", "array", "Who it goes to"]]], ["move", "Move a message to a folder", "change", [["folder", "string", "Folder to move it to"]]]], "list,get,delete"),
    rec("Draft", "drafts", "drafts", ["to"], [["to", "array", "Who it goes to"], ["subject", "string", "Subject"], ["body", "string", "Message"]]),
    rec("Event", "events", "events", ["subject", "start", "end"], [["subject", "string", "What it is about"], ["start", "date", "Start"], ["end", "date", "End"], ["people", "array", "Who is asked"]], [["accept", "Accept an invitation", "send"], ["decline", "Decline an invitation", "send"]]),
    rec("Folder", "folders", "mailFolders", ["name"], [["name", "string", "Folder name"]]),
    rec("Channel", "channels", "channels", ["name"], [["name", "string", "Channel name"], ["private", "boolean", "Whether it is by invitation"]], [["invite", "Add people to a channel", "access", [["people", "array", "Who to add"]]]]),
    rec("Contact", "contacts", "contacts", ["name"], person),
  ]],
  "HR and payroll": ["people", [
    rec("Worker", "workers", "workers", ["name", "start"], [...person, ["start", "date", "First day"], ["position", "string", "Position"], ["manager", "string", "Manager"]], [["terminate", "End a worker's employment", "change", [["last_day", "date", "Last day"], ["reason", "string", "Reason"]]]]),
    rec("Absence", "absences", "absences", ["worker", "from", "to"], [["worker", "string", "Who is away"], ["from", "date", "First day"], ["to", "date", "Last day"], ["type", "string", "Kind of leave"]], [["approve", "Approve time off", "change"]]),
    rec("Position", "positions", "positions", ["title"], [["title", "string", "Job title"], ["team", "string", "Team"]]),
    rec("Pay run", "pay-runs", "payRuns", ["period"], [["period", "string", "Pay period"]], [["submit", "Run payroll", "money"]], "list,get"),
    rec("Pay slip", "pay-slips", "paySlips", [], [], undefined, "list,get"),
    rec("Document", "documents", "documents", ["worker", "file"], [["worker", "string", "Whose document"], ["file", "string", "File name"]]),
    rec("Security group", "security-groups", "securityGroups", ["worker"], [["worker", "string", "Who to add"]], [["add", "Add a worker to a security group", "access"], ["remove", "Remove a worker from a security group", "access"]], "list,get"),
  ]],
  "Service desk": ["desk", []], "Support": ["desk", [
    rec("Ticket", "tickets", "tickets", ["subject", "body"], [["subject", "string", "Subject"], ["body", "string", "What is wrong"], ["priority", "choice", "How urgent", ["low", "normal", "high", "urgent"]], ["assignee", "string", "Who has it"], ["status", "choice", "Where it is", ["new", "open", "pending", "solved"]]], [["reply", "Reply to a ticket", "send", [["body", "string", "Reply"], ["public", "boolean", "Whether the customer sees it"]]], ["merge", "Merge tickets", "change", [["into", "string", "Ticket to keep"]]]]),
    rec("User", "users", "users", ["email"], person),
    rec("Article", "articles", "articles", ["title", "body"], [["title", "string", "Title"], ["body", "string", "Text"]]),
    rec("Group", "groups", "groups", ["name"], [["name", "string", "Group name"]]),
    rec("Asset", "assets", "assets", ["name"], [["name", "string", "Asset name"], ["owner", "string", "Who has it"]]),
  ]],
  "Work management": ["work", [
    rec("Task", "tasks", "tasks", ["title"], [["title", "string", "Title"], ["body", "string", "Details"], ["due", "date", "When it is due"], ["assignee", "string", "Who is to do it"], ["status", "string", "Column it is in"]], [["comment", "Comment on a task", "send", [["body", "string", "Comment"]]]]),
    rec("Project", "projects", "projects", ["name"], [["name", "string", "Project name"], ["owner", "string", "Who runs it"]]),
    rec("Comment", "comments", "comments", ["body"], [["body", "string", "Comment"]], undefined, "list,get,change,delete"),
    rec("Board", "boards", "boards", ["name"], [["name", "string", "Board name"]]),
    rec("Member", "members", "members", ["email"], person, [["add", "Add a member", "access"], ["remove", "Remove a member", "access"]], "list,get"),
  ]],
  "Documents and files": ["files", [
    rec("File", "files", "files", ["name", "folder"], [["name", "string", "File name"], ["folder", "string", "Folder it is in"]], [["share", "Share a file", "access", [["with", "string", "Who to share with"], ["role", "choice", "What they may do", ["view", "comment", "edit"]]]], ["move", "Move a file", "change", [["folder", "string", "Folder to move it to"]]], ["search", "Search files", "read"]]),
    rec("Folder", "folders", "folders", ["name"], [["name", "string", "Folder name"]]),
    rec("Page", "pages", "pages", ["title"], [["title", "string", "Title"], ["body", "string", "Text"]]),
    rec("Comment", "comments", "comments", ["body"], [["body", "string", "Comment"]]),
  ]],
  "Commerce": ["shop", [
    rec("Order", "orders", "orders", ["lines"], [line, ["customer", "string", "Who ordered"], ["address", "object", "Where it goes"]], [["cancel", "Cancel an order", "change"], ["refund", "Refund an order", "money", [["amount", "number", "Amount to give back"]]]]),
    rec("Product", "products", "products", ["title"], [["title", "string", "Name"], ["price", "number", "Price"]]),
    rec("Customer", "customers", "customers", ["email"], person),
    rec("Stock level", "stock", "inventory_levels", ["product", "count"], [["product", "string", "Product"], ["count", "integer", "How many"]], undefined, "list,change"),
    rec("Shipment", "shipments", "fulfillments", ["order"], [["order", "string", "Order it is for"], ["tracking", "string", "Tracking number"]]),
  ]],
  "Marketing": ["marketing", [
    rec("Campaign", "campaigns", "campaigns", ["name"], [["name", "string", "Campaign name"], ["subject", "string", "Subject line"]], [["send", "Send a campaign", "send"]]),
    rec("List", "lists", "lists", ["name"], [["name", "string", "List name"]]),
    rec("Subscriber", "subscribers", "members", ["email"], person),
    rec("Template", "templates", "templates", ["name"], [["name", "string", "Template name"]]),
    rec("Report", "reports", "reports", [], [], undefined, "list,get"),
  ]],
  "Recruiting": ["recruiting", [
    rec("Candidate", "candidates", "candidates", ["name"], person, [["reject", "Reject a candidate", "send"]]),
    rec("Application", "applications", "applications", ["candidate", "job"], [["candidate", "string", "Candidate"], ["job", "string", "Job"]], [["advance", "Move an application on a stage", "change"]]),
    rec("Job", "jobs", "jobs", ["title"], [["title", "string", "Job title"]]),
    rec("Interview", "interviews", "interviews", ["application", "start"], [["application", "string", "Application"], ["start", "date", "Start"]]),
    rec("Offer", "offers", "offers", ["application"], [["application", "string", "Application"], ["salary", "number", "Yearly pay"]]),
  ]],
  "Identity and security": ["identity", [
    rec("User", "users", "users", ["email"], person, [["suspend", "Suspend a user", "access"], ["reset", "Reset a user's password", "access"]]),
    rec("Group", "groups", "groups", ["name"], [["name", "string", "Group name"]], [["add", "Add a user to a group", "access", [["user", "string", "Who to add"]]], ["remove", "Remove a user from a group", "access", [["user", "string", "Who to remove"]]]]),
    rec("App", "apps", "apps", ["name"], [["name", "string", "App name"]], [["assign", "Give a user an app", "access"]]),
    rec("Sign-in", "sign-ins", "logs", [], [], undefined, "list,get"),
  ]],
  "Developer tools": ["dev", [
    rec("Issue", "issues", "issues", ["title"], [["title", "string", "Title"], ["body", "string", "Details"], ["labels", "array", "Labels"]], [["comment", "Comment on an issue", "send", [["body", "string", "Comment"]]]]),
    rec("Pull request", "pulls", "pulls", ["title", "from"], [["title", "string", "Title"], ["from", "string", "Branch with the change"]], [["merge", "Merge a pull request", "change"]]),
    rec("Repository", "repos", "repos", ["name"], [["name", "string", "Repository name"]]),
    rec("Incident", "incidents", "incidents", ["title"], [["title", "string", "Title"], ["urgency", "choice", "How urgent", ["low", "high"]]]),
    rec("Deploy", "deploys", "deployments", ["ref"], [["ref", "string", "Branch or tag"]], undefined, "list,get,create"),
  ]],
  "Cloud": ["cloud", [
    rec("Instance", "instances", "instances", ["size"], [["size", "string", "Machine size"]], [["stop", "Stop an instance", "change"], ["start", "Start an instance", "change"]]),
    rec("Bucket", "buckets", "buckets", ["name"], [["name", "string", "Bucket name"]]),
    rec("Secret", "secrets", "secrets", ["name", "value"], [["name", "string", "Secret name"], ["value", "string", "Secret value"]]),
    rec("Role", "roles", "roles", ["name"], [["name", "string", "Role name"]], [["grant", "Give someone a role", "access"]]),
  ]],
  "Data": ["data", [
    rec("Query", "queries", "queries", ["text"], [["text", "string", "Query text"]], [["run", "Run a query", "read"]], "list,get"),
    rec("Table", "tables", "tables", ["name"], [["name", "string", "Table name"]]),
    rec("Row", "rows", "rows", ["values"], [["values", "object", "Column values"]]),
    rec("Dashboard", "dashboards", "dashboards", ["name"], [["name", "string", "Dashboard name"]]),
  ]],
  "Signing and contracts": ["signing", [
    rec("Envelope", "envelopes", "envelopes", ["documents", "signers"], [["documents", "array", "Files to sign"], ["signers", "array", "Who signs"]], [["send", "Send an envelope for signing", "send"], ["void", "Void an envelope", "delete"]]),
    rec("Template", "templates", "templates", ["name"], [["name", "string", "Template name"]]),
    rec("Contract", "contracts", "contracts", ["name"], [["name", "string", "Contract name"], ["ends", "date", "End date"]]),
  ]],
  "Travel and expenses": ["spend", [
    rec("Expense", "expenses", "expenses", ["amount", "date"], [...money, ["date", "date", "Date"], ["category", "string", "Category"]], [["approve", "Approve an expense", "change"]]),
    rec("Report", "reports", "reports", ["name"], [["name", "string", "Report name"]], [["submit", "Submit a report", "send"], ["pay", "Pay back a report", "money"]]),
    rec("Card", "cards", "cards", ["person", "limit"], [["person", "string", "Who holds it"], ["limit", "number", "Monthly limit"]], [["freeze", "Freeze a card", "access"]]),
    rec("Trip", "trips", "trips", ["from", "to"], [["from", "string", "From"], ["to", "string", "To"]]),
  ]],
  "Other": ["api", [
    rec("Item", "items", "items", ["name"], [["name", "string", "Name"], ["notes", "string", "Notes"]]),
    rec("Shipment", "shipments", "shipments", ["to", "weight"], [["to", "object", "Where it goes"], ["weight", "number", "Weight in kilograms"]], [["track", "Track a shipment", "read"]]),
    rec("Webhook", "webhooks", "webhooks", ["url"], [["url", "string", "Address to call"]]),
  ]],
};
RECORDS["Service desk"] = ["desk", RECORDS.Support[1]];

const shape = (fields: F[], need: string[]): Shape => ({
  type: "object", required: need,
  fields: Object.fromEntries(fields.map(([name, type, note, choices]) => [name,
    type === "date" ? { type: "string", format: "date", note } : type === "choice" ? { type: "string", choices: choices ?? [], note }
    : name === "lines" ? { type: "array", note, items: { type: "object", required: ["about", "amount"], fields: { about: { type: "string", note: "Description" }, quantity: { type: "number" }, amount: { type: "number", note: "Price for one" }, account: { type: "string", note: "Account code" } } } }
    : type === "array" ? { type, note, items: { type: "string" } } : { type, note }] as [string, Shape])),
});
const a = (word: string) => (/^[aeiou]/i.test(word) && !/^us/i.test(word) ? "an " : "a ") + word.toLowerCase();

const made = new Map<string, Operation[]>();
export function callsOf(platform: { id: string; category: Category }): Operation[] {
  const had = made.get(platform.id); if (had) return had;
  const [api, records] = RECORDS[platform.category] ?? RECORDS.Other; const out: Operation[] = [];
  for (const r of records) {
    const add = (action: string, title: string, effect: Effect, method: string, path: string, params: Param[], body?: Shape) => out.push({
      id: `${platform.id}.${api}.${r.many}.${action}`, source: `${platform.id}-${api}`, title, record: r.word, effect,
      call: { protocol: "rest", method, path }, params, ...(body ? { body } : {}), result: effect === "delete" ? { type: "object", fields: { id: { type: "string" } } } : { ...shape(r.fields, []), fields: { id: { type: "string", readOnly: true, note: `The ${r.word.toLowerCase()}'s id` }, ...shape(r.fields, []).fields } },
      ...(action === "list" ? { pages: { how: "page" as const, ask: "page", size: "limit" } } : {}),
      scopes: [`${api}.${r.many}${effect === "read" ? ".read" : ""}`],
    });
    const id: Param = { name: "id", in: "path", required: true, type: "string", note: `The ${r.word.toLowerCase()}'s id` }; const only = r.only === undefined ? "list,get,create,change,delete" : r.only; const paid = /Payment$|Payout|Refund|Bank transfer/.test(r.word);
    if (only.includes("list")) add("list", `List ${r.word === "Query" ? "queries" : r.word === "Company" ? "companies" : r.word.toLowerCase() + "s"}`, "read", "GET", `/${r.path}`, [{ name: "where", in: "query", required: false, type: "string", note: "Filter, such as status == \"AUTHORISED\"" }, { name: "order", in: "query", required: false, type: "string", note: "Field to sort by" }, { name: "page", in: "query", required: false, type: "integer", note: "Page number, 100 to a page" }, { name: "limit", in: "query", required: false, type: "integer", note: "How many to return" }]);
    if (only.includes("get")) add("get", `Get ${a(r.word)}`, "read", "GET", `/${r.path}/{id}`, [id]);
    if (only.includes("create")) add("create", `Create ${a(r.word)}`, paid ? "money" : "create", "POST", `/${r.path}`, [], shape(r.fields, r.need));
    if (only.includes("change")) add("change", `Change ${a(r.word)}`, "change", "PATCH", `/${r.path}/{id}`, [id], shape(r.fields, []));
    if (only.includes("delete")) add("delete", `Delete ${a(r.word)}`, "delete", "DELETE", `/${r.path}/{id}`, [id]);
    for (const [verb, title, effect, fields] of r.verbs ?? []) add(verb, title, effect, effect === "read" ? "GET" : "POST", `/${r.path}/{id}/${verb}`, [id], fields ? shape(fields, [fields[0]![0]]) : undefined);
  }
  made.set(platform.id, out); return out;
}
export const count = (ops: Operation[]) => { const n: Record<Effect, number> = { read: 0, create: 0, change: 0, delete: 0, send: 0, money: 0, access: 0 }; for (const o of ops) n[o.effect]++; return n; };
export const known = (id: string) => LIST.find((p) => p.id === id);
