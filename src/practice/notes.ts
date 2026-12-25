// What a description does not say and a person who knows the platform would. Nothing here is needed for a platform to work;
// it makes ids look right and fills in records whose fields belong to the customer.
import type { Shape } from "../catalogue/types.ts";

export interface Notes {
  /** Another word for the same kind of record. */
  same?: Record<string, string>;
  /** How ids look: "U#########" (# a digit, @ a capital or digit, * a letter or digit). */
  ids?: Record<string, string>;
  /** Fields of records the description leaves open. */
  kinds?: Record<string, { id?: string; fields: Record<string, Shape> }>;
  /** Its services all work on the same records: what one writes the others read. */
  shared?: true;
  /** Where an answer keeps its records, when its description says only "a record". By the last word of the call's id. */
  gives?: Record<string, string[]>;
  /** The field that says what a record is listed under, where that is a record of the same kind: a ticket's incidents name it as their problem. By the end of the call's id. */
  under?: Record<string, string>;
  /** The kind of record that is a window on a sheet's cells. */
  cells?: string;
  /** Words of its search box: `subject:bill`, `in:inbox`. */
  search?: Record<string, Word>;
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
      summary: T, description: { type: "any" }, created: S, updated: S, duedate: D, labels: { type: "array", items: T },
      statusCategory: { type: "object", fields: { id: T, name: pick("To Do", "In Progress", "Done") } }, status: { type: "object", fields: { id: T, name: pick("To Do", "In Progress", "In Review", "Done") } }, priority: { type: "object", fields: { id: T, name: pick("Highest", "High", "Medium", "Low") } }, issuetype: { type: "object", fields: { id: T, name: pick("Task", "Bug", "Story") } },
      project: { type: "object", fields: { id: T, key: pick("OPS"), name: T } }, assignee: { type: "object", fields: { accountId: T, displayName: T, emailAddress: { type: "string", format: "email" } } }, reporter: { type: "object", fields: { accountId: T, displayName: T, emailAddress: { type: "string", format: "email" } } },
    } } } },
  },
};
const LABEL: Word = { at: "labelIds", is: "holds", upper: true, as: { anywhere: "", read: "-UNREAD" } }, header = (named: string): Word => ({ at: "payload.headers", named, is: "has" });
// https://support.google.com/mail/answer/7190
NOTES.gmail = { search: {
  in: LABEL, is: LABEL, label: LABEL, category: { ...LABEL, as: { primary: "CATEGORY_PERSONAL", social: "CATEGORY_SOCIAL", promotions: "CATEGORY_PROMOTIONS", updates: "CATEGORY_UPDATES", forums: "CATEGORY_FORUMS" } },
  from: header("From"), to: header("To"), cc: header("Cc"), bcc: header("Bcc"), subject: header("Subject"), rfc822msgid: header("Message-ID"),
  after: { at: "internalDate", is: "since" }, newer: { at: "internalDate", is: "since" }, before: { at: "internalDate", is: "until" }, older: { at: "internalDate", is: "until" }, newer_than: { at: "internalDate", is: "newer than" }, older_than: { at: "internalDate", is: "older than" },
  has: { at: "payload.parts.filename", is: "there", as: { attachment: "yes" } }, filename: { at: "payload.parts.filename", is: "has" },
} };
NOTES.zendesk = { ...NOTES.zendesk, same: { ...NOTES.zendesk?.same, ticketincident: "ticket" }, gives: { "tickets.incidents.list": ["tickets"] }, under: { "tickets.incidents.list": "problem_id" } };
NOTES.netsuite = { shared: true, gives: { search: ["searchResult", "recordList", "record"], get: ["readResponse", "record"], create: ["writeResponse", "baseRef"], update: ["writeResponse", "baseRef"], upsert: ["writeResponse", "baseRef"], delete: ["writeResponse", "baseRef"] } };
NOTES["google-sheets"] = { cells: "valuerange" };
const NONE: Notes = {};
export const notesFor = (platform: string): Notes => NOTES[platform] ?? NONE;
