// What a description does not say and a person who knows the platform would. Nothing here is needed for a platform to work;
// it makes ids look right and fills in records whose fields belong to the customer.
import type { Shape } from "../catalogue/types.ts";
import { BeyondPractice } from "./filter.ts";

export interface Notes {
  /** Another word for the same kind of record. */
  same?: Record<string, string>;
  /** How ids look: "U#########" (# a digit, @ a capital or digit, * a letter or digit). */
  ids?: Record<string, string>;
  /** Fields of records the description leaves open. */
  kinds?: Record<string, { id?: string; fields: Record<string, Shape> }>;
  /** Tables that no call of its own is about, only its query. `by`: the end of that call's id. */
  tables?: { by: string; of: string[] };
  /** Its services all work on the same records: what one writes the others read. */
  shared?: true;
  /** Where an answer keeps its records, when its description says only "a record". By the last word of the call's id. Where its services share their records, this is how the SOAP one answers; the other gives the record as it is. */
  gives?: Record<string, string[]>;
  /** The field that says what a record is listed under, where that is a record of the same kind: a ticket's incidents name it as their problem. By the end of the call's id. */
  under?: Record<string, string>;
  /** The kind of record that is a window on a sheet's cells. */
  cells?: string;
  /** Words of its search box: `subject:bill`, `in:inbox`. */
  search?: Record<string, Word>;
  /** Other names its filters have for a record's fields. "*": all its words. */
  names?: Record<string, [RegExp, string][]>;
  /** Records every account begins with, in place of invented ones. */
  stock?: Record<string, Record<string, unknown>[]>;
  /** What sending a record means where it is not simply its fields: `update: { labels: [{ add: "x" }] }`. */
  sent?: Record<string, (sent: Record<string, unknown>, now: Record<string, unknown>) => Record<string, unknown>>;
  /** What the platform makes of a record by itself. `said`: what was given or sent. `all`: the others, where the record is new. */
  settles?: Record<string, (data: Record<string, unknown>, said: Record<string, unknown>, all?: Record<string, unknown>[]) => void>;
  /** A call that changes what it hangs from, and makes nothing: moving an issue on. Gives what is wrong with it. By the end of the call's id. */
  does?: Record<string, { kind: string; from: string; run(holder: Record<string, unknown>, sent: Record<string, unknown>, all: Record<string, unknown>[]): string | undefined }>;
  /** What of a record comes back, where only what was asked for does. `asked`: the parameters. */
  picked?: Record<string, (shown: Record<string, unknown>, asked: Record<string, unknown>, call: string) => Record<string, unknown>>;
  /** Parameters no longer used by the platform, or filled in by the sign-in. */
  skip?: string[];
}

/** What a word of a search looks at. `is`: how the value stands to it. */
export interface Word {
  at: string; is: "has" | "holds" | "since" | "until" | "newer than" | "older than" | "there";
  /** For a list of { name, value }: the one of this name. */
  named?: string;
  /** Written another way in the record, or a question of its own: `is:read` is that it lacks UNREAD. */
  as?: Record<string, string>; upper?: true;
}

const T: Shape = { type: "string" }, N: Shape = { type: "number" }, B: Shape = { type: "boolean" }, D: Shape = { type: "string", format: "date" }, S: Shape = { type: "string", format: "date-time" };
const pick = (...choices: string[]): Shape => ({ type: "string", choices });
const stages = pick("Prospecting", "Qualification", "Proposal/Price Quote", "Negotiation/Review", "Closed Won", "Closed Lost");
const salesforce = { Id: T, CreatedDate: S, LastModifiedDate: S, OwnerId: T };
const servicenow = { sys_id: T, number: T, short_description: T, description: T, state: pick("1", "2", "3", "6", "7"), priority: pick("1", "2", "3", "4", "5"), urgency: pick("1", "2", "3"), impact: pick("1", "2", "3"), category: pick("inquiry", "software", "hardware", "network", "database"), caller_id: T, assigned_to: T, assignment_group: T, opened_at: S, sys_created_on: S, sys_updated_on: S, active: pick("true"), comments: T, work_notes: T };

const NOTES: Record<string, Notes> = {
  slack: { same: { member: "user", conversation: "channel", chat: "message", chatpostmessage: "message", im: "channel" }, ids: { user: "U@@@@@@@@@@", channel: "C@@@@@@@@@@", team: "T@@@@@@@@@@", bot: "B@@@@@@@@@@", file: "F@@@@@@@@@@", usergroup: "S@@@@@@@@@@" }, skip: ["token"] },
  stripe: { ids: { invoice: "in_1****************", customer: "cus_**************", charge: "ch_3***************", paymentintent: "pi_3***************", refund: "re_3***************", product: "prod_**************", price: "price_1***************", subscription: "sub_1***************", payout: "po_1***************" } },
  salesforce: {
    ids: { opportunity: "006*********AAA", account: "001*********AAA", contact: "003*********AAA", lead: "00Q*********AAA", case: "500*********AAA", user: "005*********AAA", task: "00T*********AAA", event: "00U*********AAA" },
    kinds: {
      opportunity: { id: "Id", fields: { ...salesforce, Name: T, StageName: stages, Amount: N, CloseDate: D, AccountId: T, Probability: N, NextStep: T, LastActivityDate: D, IsClosed: B, IsWon: B, Description: T, Type: pick("New Customer", "Existing Customer - Upgrade") } },
      account: { id: "Id", fields: { ...salesforce, Name: T, Industry: T, Phone: T, Website: T, BillingCity: T, BillingCountry: T, NumberOfEmployees: { type: "integer" } } },
      contact: { id: "Id", fields: { ...salesforce, FirstName: T, LastName: T, Name: T, Email: T, Phone: T, Title: T, AccountId: T } },
      lead: { id: "Id", fields: { ...salesforce, FirstName: T, LastName: T, Name: T, Company: T, Email: T, Phone: T, Status: pick("Open - Not Contacted", "Working - Contacted", "Closed - Converted"), LeadSource: pick("Web", "Phone Inquiry", "Partner Referral") } },
      case: { id: "Id", fields: { ...salesforce, CaseNumber: T, Subject: T, Description: T, Status: pick("New", "Working", "Escalated", "Closed"), Priority: pick("High", "Medium", "Low"), AccountId: T, ContactId: T } },
      task: { id: "Id", fields: { ...salesforce, Subject: T, Status: pick("Not Started", "In Progress", "Completed"), Priority: pick("High", "Normal", "Low"), ActivityDate: D, WhatId: T, WhoId: T, Description: T } },
      user: { id: "Id", fields: { Id: T, Name: T, Email: T, Username: T, Title: T, IsActive: B } },
    },
  },
  servicenow: {
    ids: { "*": "################################" },
    kinds: { incident: { id: "sys_id", fields: servicenow }, changerequest: { id: "sys_id", fields: { ...servicenow, risk: pick("1", "2", "3", "4"), start_date: S, end_date: S } }, problem: { id: "sys_id", fields: servicenow }, sysuser: { id: "sys_id", fields: { sys_id: T, user_name: T, name: T, first_name: T, last_name: T, email: T, title: T, department: T, active: pick("true") } }, sysusergroup: { id: "sys_id", fields: { sys_id: T, name: T, description: T, active: pick("true") } } },
  },
  hubspot: {
    kinds: {
      deal: { id: "id", fields: { id: T, properties: { type: "object", other: T, fields: { dealname: T, dealstage: pick("appointmentscheduled", "qualifiedtobuy", "presentationscheduled", "decisionmakerboughtin", "contractsent", "closedwon", "closedlost"), amount: T, closedate: S, hubspot_owner_id: T, pipeline: pick("default"), hs_lastmodifieddate: S, notes_last_updated: S } }, createdAt: S, updatedAt: S, archived: B } },
      contact: { id: "id", fields: { id: T, properties: { type: "object", other: T, fields: { firstname: T, lastname: T, email: T, phone: T, company: T, jobtitle: T, lifecyclestage: pick("lead", "customer", "opportunity"), hubspot_owner_id: T } }, createdAt: S, updatedAt: S, archived: B } },
      company: { id: "id", fields: { id: T, properties: { type: "object", other: T, fields: { name: T, domain: T, city: T, industry: T, phone: T } }, createdAt: S, updatedAt: S, archived: B } },
      ticket: { id: "id", fields: { id: T, properties: { type: "object", other: T, fields: { subject: T, content: T, hs_pipeline_stage: pick("1", "2", "3", "4"), hs_ticket_priority: pick("HIGH", "MEDIUM", "LOW"), hubspot_owner_id: T } }, createdAt: S, updatedAt: S, archived: B } },
    },
  },
};
NOTES.jira = {
  kinds: {
    issue: { id: "id", fields: { id: T, key: T, fields: { type: "object", other: { type: "any" }, fields: {
      resolution: { type: "object", fields: { id: T, name: T } }, resolutiondate: S,
      summary: T, description: { type: "any" }, created: S, updated: S, duedate: D, labels: { type: "array", items: T },
      statusCategory: { type: "object", fields: { id: T, name: pick("To Do", "In Progress", "Done") } }, status: { type: "object", fields: { id: T, name: pick("To Do", "In Progress", "In Review", "Done"), statusCategory: { type: "object", fields: { id: { type: "integer" }, key: T, name: T } } } }, priority: { type: "object", fields: { id: T, name: pick("Highest", "High", "Medium", "Low") } }, issuetype: { type: "object", fields: { id: T, name: pick("Task", "Bug", "Story") } },
      project: { type: "object", fields: { id: T, key: pick("OPS"), name: T } }, assignee: { type: "object", fields: { accountId: T, displayName: T, emailAddress: { type: "string", format: "email" } } }, reporter: { type: "object", fields: { accountId: T, displayName: T, emailAddress: { type: "string", format: "email" } } },
    } } } },
  },
};
const isSet = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const GROUPS = { new: { id: 2, key: "new", name: "To Do" }, indeterminate: { id: 4, key: "indeterminate", name: "In Progress" }, done: { id: 3, key: "done", name: "Done" } };
/** Which of Jira's three groups a status stands in, by its name where nobody says. */
const groupOf = (name: unknown) => structuredClone(/^(done|closed|resolved|complete|cancel|declined|won'?t)/i.test(String(name)) ? GROUPS.done : /^(to ?do|open|new|backlog|reopened|selected|waiting|draft)/i.test(String(name)) ? GROUPS.new : GROUPS.indeterminate);
const step = (id: string, name: string) => ({ id, name, to: { id: String(10_000 + Number(id)), name, statusCategory: groupOf(name) } });
Object.assign(NOTES.jira!, {
  names: { issue: [[/^(issue|issuekey)$/i, "key"], [/^(type)$/i, "fields.issuetype"], [/^statuscategory$/i, "fields.status.statusCategory"], [/^due$/i, "fields.duedate"], [/^(text|textfields)$/i, "*"], [/^resolved$/i, "fields.resolutiondate"], [/^issue\.property\[([\w-]+)\]\./i, "properties.$1."], [/^parentepic$/i, "fields.parent"]] },
  // The transitions of Jira's own simple workflow. Give `jira.Transition` in a test for others.
  stock: { transition: [step("11", "To Do"), step("21", "In Progress"), step("31", "Done")] },
  sent: { issue(sent, now) {
    const { update, properties, ...rest } = sent, was = isSet(now.fields) ? now.fields : {}, fields: Record<string, unknown> = { ...(isSet(sent.fields) ? sent.fields : {}) };
    for (const [k, l] of Object.entries(isSet(update) ? update : {})) for (const x of Array.isArray(l) ? l : [l]) {
      const [verb, v] = Object.entries(isSet(x) ? x : {})[0] ?? [], list = Array.isArray(fields[k] ?? was[k]) ? [...((fields[k] ?? was[k]) as unknown[])] : [];
      if (verb === "set") fields[k] = v; else if (/^(comment|worklog|issuelinks)$/.test(k) || !/^(add|remove)$/.test(verb ?? "")) throw new BeyondPractice(`\`update\` with ${k}: ${verb}; use the call of its own`);
      else fields[k] = verb === "add" ? (list.includes(v) ? list : [...list, v]) : list.filter((y) => y !== v && !(isSet(y) && isSet(v) && Object.entries(v).every(([a, b]) => y[a] === b)));
    }
    // One property replaces the whole of what stood under its key.
    const kept = Array.isArray(properties) ? Object.fromEntries(properties.filter(isSet).map((p) => [p.key, p.value])) : isSet(properties) ? properties : undefined;
    if (kept) { const has = isSet(now.properties) ? now.properties : {}; for (const k of Object.keys(kept)) delete has[k]; }
    return { ...rest, ...(Object.keys(fields).length ? { fields } : {}), ...(kept ? { properties: kept } : {}) };
  } },
  settles: { issue(data, said, all) {
    const f = isSet(data.fields) ? data.fields : (data.fields = {}), g = isSet(said.fields) ? said.fields : {};
    if (all) {
      const project = isSet(f.project) ? f.project.key ?? "OPS" : "OPS", used = all.map((x) => new RegExp(`^${project}-(\\d+)$`).exec(String(x.key))?.[1]).map(Number).filter(Boolean);
      data.key = `${project}-${Math.max(0, ...used) + 1}`; f.status = { id: "10011", name: "To Do" };
    }
    if (isSet(f.status)) { const group = isSet(g.status) && isSet(g.status.statusCategory) ? g.status.statusCategory : isSet(g.statusCategory) && !isSet(g.status) ? g.statusCategory : isSet(g.statusCategory) ? g.statusCategory : groupOf(f.status.name); f.status = { ...f.status, statusCategory: group }; f.statusCategory = structuredClone(group); }
    const done = isSet(f.status) && f.status.statusCategory?.name === "Done"; if (!g.resolution) { if (!done) { f.resolution = null; f.resolutiondate = null; } else { if (!isSet(f.resolution) || !f.resolution.name) f.resolution = { id: "10000", name: "Done" }; f.resolutiondate ??= f.updated; } }
    if (!isSet(data.properties) || (!("properties" in said) && !Object.keys(data.properties).length)) delete data.properties;
  } },
  picked: { issue(shown, asked, call) {
    const words = (v: unknown): string[] | undefined => (v === undefined ? undefined : (Array.isArray(v) ? v : [v]).flatMap((x) => String(x).split(",")).map((x) => x.trim()).filter(Boolean));
    // Its search gives ids alone unless it is told what else: https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-search
    const list = words(asked.fields) ?? (/^jira\.search\.jql\./.test(call) ? ["id"] : ["*all"]), more = words(asked.expand) ?? [], props = words(asked.properties) ?? []; if (list.length === 1 && list[0] === "id" && !props.length) return { id: shown.id };
    const all = list.some((x) => /^\*(all|navigable)$/.test(x)), out: Record<string, unknown> = { ...shown };
    if (isSet(shown.fields)) out.fields = Object.fromEntries(Object.entries(shown.fields).filter(([k]) => (all || list.includes(k)) && !list.includes(`-${k}`)));
    for (const k of ["changelog", "transitions", "operations", "editmeta", "names", "schema", "renderedFields", "versionedRepresentations"]) if (!more.includes(k)) delete out[k];
    if (isSet(shown.properties) && props.length) out.properties = Object.fromEntries(Object.entries(shown.properties).filter(([k]) => props.includes(k) || props.includes("*all"))); else delete out.properties;
    return out;
  } },
  does: { "issue.transitions.create": { kind: "transition", from: "issue", run(issue, sent, all) {
    const id = isSet(sent.transition) ? sent.transition.id : undefined, to = all.find((x) => String(x.id) === String(id)); if (!to) return `Transition id '${String(id)}' is not valid for this issue. It has ${all.map((x) => `${x.id} (${x.name})`).join(", ")}`;
    const f = (issue.fields ??= {}) as Record<string, unknown>; Object.assign(f, isSet(sent.fields) ? sent.fields : {}); f.status = structuredClone(isSet(to.to) ? to.to : { name: to.name }); delete f.statusCategory; NOTES.jira!.settles!.issue!(issue, { fields: { status: f.status } }); return undefined;
  } } },
} satisfies Notes);
const LABEL: Word = { at: "labelIds", is: "holds", upper: true, as: { anywhere: "", read: "-UNREAD" } }, header = (named: string): Word => ({ at: "payload.headers", named, is: "has" });
// https://support.google.com/mail/answer/7190
NOTES.gmail = { search: {
  in: LABEL, is: LABEL, label: LABEL, category: { ...LABEL, as: { primary: "CATEGORY_PERSONAL", social: "CATEGORY_SOCIAL", promotions: "CATEGORY_PROMOTIONS", updates: "CATEGORY_UPDATES", forums: "CATEGORY_FORUMS" } },
  from: header("From"), to: header("To"), cc: header("Cc"), bcc: header("Bcc"), subject: header("Subject"), rfc822msgid: header("Message-ID"),
  after: { at: "internalDate", is: "since" }, newer: { at: "internalDate", is: "since" }, before: { at: "internalDate", is: "until" }, older: { at: "internalDate", is: "until" }, newer_than: { at: "internalDate", is: "newer than" }, older_than: { at: "internalDate", is: "older than" },
  has: { at: "payload.parts.filename", is: "there", as: { attachment: "yes" } }, filename: { at: "payload.parts.filename", is: "has" },
} };
NOTES.zendesk = { ...NOTES.zendesk, same: { ...NOTES.zendesk?.same, ticketincident: "ticket" }, gives: { "tickets.incidents.list": ["tickets"] }, under: { "tickets.incidents.list": "problem_id" } };
// NetSuite's tables of transactions, as its query language names them. No call reads them.
NOTES.netsuite = { tables: { by: "suiteql.query", of: ["transaction", "transactionline", "inventoryassignment", "item"] }, kinds: {
  transaction: { id: "id", fields: { id: T, tranid: T, trandate: D, type: pick("SalesOrd", "PurchOrd", "ItemShip", "ItemRcpt", "Build", "CustInvc", "VendBill"), entity: T, status: T, memo: T } }, transactionline: { id: "uniquekey", fields: { uniquekey: T, id: T, transaction: T, item: T, quantity: N, mainline: pick("F", "T") } },
  inventoryassignment: { id: "id", fields: { id: T, transaction: T, transactionline: T, inventorynumber: T, quantity: N } }, item: { id: "id", fields: { id: T, itemid: T, displayname: T, itemtype: pick("InvtPart", "Assembly", "NonInvtPart") } },
}, shared: true, gives: { search: ["searchResult", "recordList", "record"], get: ["readResponse", "record"], create: ["writeResponse", "baseRef"], update: ["writeResponse", "baseRef"], upsert: ["writeResponse", "baseRef"], delete: ["writeResponse", "baseRef"] } };
NOTES["google-sheets"] = { cells: "valuerange" };
// Shopify names the call after what is let go of, and works on the order that is held.
NOTES.shopify = { ...NOTES.shopify, same: { ...NOTES.shopify?.same, fulfillmentorderreleasehold: "fulfillmentorder" } };
const NONE: Notes = {};
export const notesFor = (platform: string): Notes => NOTES[platform] ?? NONE;
