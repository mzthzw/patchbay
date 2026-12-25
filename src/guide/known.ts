// What people call things: products by the names they are known by, the kinds of system behind everyday words, and the work
// done in each. The catalogue says what a product can do; this only says which one is meant.
import type { FrontId, HostId } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";

export type SystemId = "mail" | "calendar" | "files" | "chat" | "accounts" | "payments" | "shop" | "crm" | "support" | "work" | "hr" | "hiring" | "texts" | "phone" | "sign" | "code" | "data" | "forms" | "website" | "marketing" | "identity" | "trips" | "monitor" | "status" | "stock" | "site" | "social" | "maps" | "rota" | "fleet" | "own";

export interface System {
  id: SystemId;
  /** "What do you keep your accounts in?" */
  ask: string;
  /** As said in a sentence: "an accounts system". */
  name: string;
  /** Most used first. Each of them is in the catalogue, since they are offered as answers. */
  from: string[];
  /** Everyday words that mean one is needed, though none is named. */
  when: RegExp;
}
/**
 * Words that point to a system only in a wish for a whole desk's work, where each thing is spoken of once and in passing:
 * "deposits, contracts, suppliers". Whatever comes of them is a guess, and is asked about.
 */
export const HINTS: Partial<Record<SystemId, RegExp>> = {
  sign: /\b(contracts?|agreements?|consents?|permits?|waivers?|tenanc(y|ies)|ndas?|offer letters?|declarations?|licen[cs]es?|signatures?|signing)\b/i,
  accounts: /\b(fees?|wages|budgets?|spend\w*|payouts?|paid|pay(s|ing)?|owes?|royalt\w+|credits?|(customs|import|excise|stamp) dut(y|ies)|duties|vat|tax|grants?|funders?|funding|receipts?|costs?|rent|rates|reserves?|premiums?|month end|commissions?|deposits?|stage payments?)\b/i,
  texts: /\b(drivers?|volunteers?|famil(y|ies)|residents?|tenants?|patients?|crews?|guests?|parents|carers?|stewards?|on shift|travellers?|freelancers?)\b/i,
  work: /\b(checklists?|obligations?|conditions|milestones?|deadlines?|programme|what'?s (stuck|late|slipping|waiting|due|left|open)|project|actions?|lead times?)\b/i,
  crm: /\b(customers?|clients?|funders?|brokers?|members?|residents?|landlords?|leaseholders?|supporters?|franchisees?|tenants?)\b/i,
  support: /\b((customers?|clients?|tenants?|residents?|guests?) (says?|complains?|reports?|tells? us)|complaints?|concerns?|defects?|queries|enquir\w+|deviations?|cases?|reports? of|claims?)\b/i,
  data: /\b(transactions?|histor(y|ies)|datasets?|cohorts?|figures|statistics|data)\b/i,
  hr: /\b(staff|nurses|teachers|training|certificates?|inductions?|visas?|supervisions?|sick\w*)\b/i,
  identity: /\b(devices?|laptops?|encrypt\w*|starters|leavers)\b/i,
  payments: /\b(refunds?|deposits?|by direct debit|take payment)\b/i,
};

// Order matters where two could be meant: the first says more about the work.
export const SYSTEMS: System[] = [
  { id: "accounts", ask: "What are your accounts kept in?", name: "an accounts system", from: ["xero", "quickbooks-online", "netsuite", "dynamics-365-business-central", "zoho-books", "oracle-fusion"], when: /\b(invoic\w*|bills?|billing|bookkeep\w*|accounts? (payable|receivable|package|software|system)|the accounts|ledger|owes?|owed|owing|overdue|unpaid|late pay\w*|paid (us|me|late)|pays? (us |me )?late|hasn'?t paid|credit (control|notes?)|reconcil\w*|(the|our) books|vat|tax return|purchase orders?|suppliers? (bills?|invoices?|payments?)|pay run|journals?|month[- ]end|year[- ]end|expenses?|remittance|petty cash|bank (statement|feed|rec)\w*)\b/i },
  { id: "payments", ask: "How do people pay you?", name: "a payment service", from: ["stripe", "gocardless", "square", "paypal", "adyen"], when: /\b(card payments?|payment links?|take (a |the )?(payment|deposit)s?|deposits?|direct debits?|subscriptions?|refunds?|chargebacks?|checkout|donations?|standing orders?|card reader|disputes?)\b/i },
  { id: "shop", ask: "What does your shop run on?", name: "a shop", from: ["shopify", "woocommerce", "bigcommerce", "square", "amazon-seller", "etsy"], when: /\b(online (shop|store)|web ?shop|orders?|stock|baskets?|parcels?|deliver(y|ies)|(?<!(annual|tax|monthly|vat|aid|statutory|quarterly|music) )returns?|products?|catalogue|warehouse|dispatch\w*|shipping|sizes?|skus?|wholesale|listings?)\b/i },
  { id: "crm", ask: "Where do you keep your customers and deals?", name: "a customer system", from: ["hubspot", "salesforce", "pipedrive", "zoho-crm", "dynamics-365-sales", "attio", "close"], when: /\b(crm|leads?|prospects?|deals?|pipeline|quotes?|proposals?|clients?|customers? (list|record|history)|donors?|members?|membership|opportunit\w+|sales (team|calls?|people|reps?)|account managers?|renewals?|enquir\w+|supporters?|policyholders?|viewings?|tenants?)\b/i },
  { id: "support", ask: "Where do requests for help land?", name: "a help desk", from: ["zendesk", "freshdesk", "intercom", "jira-service-management", "servicenow", "freshservice", "hubspot", "gorgias", "front"], when: /\b(tickets?|help ?desk|service desk|support (queue|requests?|team|desk)|complaints?|incidents?|(?<!(whose|my|our|their|your) )faults?|repairs?|reports? (a|of) (fault|problem)|it (help|support|requests?)|triage)\b/i },
  { id: "work", ask: "Where is the work kept track of?", name: "a task board", from: ["asana", "trello", "jira", "monday", "clickup", "notion", "linear", "smartsheet"], when: /\b(tasks?|to-?dos?|projects?|(task|project|kanban|job|planning|our) boards?|boards (for|with)|on (the|a) board|actions? (list|log|points?)|job sheets?|milestones?|sprints?|backlog|deadlines?|snag\w*|rota|rotas|roster\w*|shifts?)\b/i },
  { id: "hr", ask: "Where are your staff records?", name: "a staff system", from: ["bamboohr", "hibob", "personio", "workday", "rippling", "gusto", "sap-successfactors", "deel"], when: /\b(hr\b|staff (records?|files?|list)|employees?|new (starters?|joiners?|hires?)|leavers?|onboard\w*|offboard\w*|holiday (requests?|days?|allowance)|annual leave|time off|absen(ce|ces|t)|sick(ness| leave| days?)?|payroll|payslips?|timesheets?|appraisals?|probation|dbs|right to work)\b/i },
  { id: "hiring", ask: "Where do applications come in?", name: "a recruiting system", from: ["greenhouse", "lever", "ashby", "workable", "teamtailor", "smartrecruiters"], when: /\b(applicants?|candidates?|cvs?|resumes?|recruit\w*|vacanc\w+|job ads?|interviews?|hiring|references?)\b/i },
  { id: "sign", ask: "What do people sign with?", name: "a signing service", from: ["docusign", "adobe-acrobat-sign", "dropbox-sign", "pandadoc"], when: /\b(e-?sign\w*|signatures?|countersign\w*|get (it|them|this) signed|sign(s|ed|ing)? (the|a|their|our|off the) (contract|form|agreement|lease|letter|waiver|consent)\w*|signed (form|contract|agreement|copy|copies))\b/i },
  { id: "code", ask: "Where is your code?", name: "a code host", from: ["github", "gitlab", "bitbucket", "azure-devops"], when: /\b(pull requests?|prs?|repo(s|sitor\w+)?|commits?|code ?base|(the|a|every|each|failed|failing|broken|nightly) builds?|builds? (fail|break|broke)\w*|deploy\w*|bugs?|releases? (notes?|branch\w*|candidates?)|new releases?|merge requests?|ci\b)\b/i },
  { id: "data", ask: "Where are the figures kept?", name: "a database", from: ["snowflake", "google-cloud", "microsoft-fabric", "airtable", "supabase"], when: /\b(database|sql|data ?warehouse|warehouse tables?|dashboards?|metrics|kpis?|dataset|query|queries)\b/i },
  { id: "marketing", ask: "What do you send mailings with?", name: "a mailing service", from: ["mailchimp", "klaviyo", "hubspot", "sendgrid", "brevo"], when: /\b(newsletters?|campaigns?|mailing list|subscribers?|mail ?shots?|social (posts?|media)|unsubscribe\w*|open rates?)\b/i },
  { id: "identity", ask: "What decides who can sign in to what?", name: "a sign-in service", from: ["microsoft-graph", "okta", "google-workspace-admin", "auth0"], when: /\b(user accounts?|(set\w* up|creat\w*|mak\w*|open\w*|disabl\w*|clos\w*|turn\w* off|remov\w*) (\w+ ){0,3}(user )?(accounts?|log ?ins?) (in|on|for|across)|log ?ins?|passwords?|permissions?|access (to|for|reviews?)|mfa|two[- ]factor|licen[cs]es? for|deactivat\w*|badges?)\b/i },
  { id: "status", ask: "What is your status page run by?", name: "a status page", from: ["statuspage", "better-stack", "incident-io"], when: /\b(status ?pages?|service status)\b/i },
  { id: "monitor", ask: "What watches your systems and calls people out?", name: "monitoring", from: ["datadog", "pagerduty", "grafana", "sentry", "opsgenie", "azure-monitor-data"], when: /\b(monitoring|on[- ]call|uptime|outages?|(we'?re|service is|site is|goes|is|are) down\b|error rates?|alerts? (from|in|that)|raises? an alert|fires? an alert|server\w*)\b/i },
  { id: "stock", ask: "What runs your stock, parts and works orders?", name: "a system for stock and works orders", from: ["sap-s4hana", "netsuite", "katana", "dynamics-365-business-central", "zoho-inventory"], when: /\b(batch(es)?|spares?|parts|works? orders?|production (line|run|plan|order|schedule)s?|factory|bill of materials|bom|lead times?|purchase orders?|raw materials?)\b/i },
  { id: "site", ask: "What runs your building work?", name: "a system for building work", from: ["procore", "fieldwire", "autodesk", "primavera-p6"], when: /\b(subbies|subcontractors?|building (site|control)|site (diary|manager)|snag\w*|drawings?|method statements?|rfis?)\b/i },
  { id: "rota", ask: "Where are shifts and rotas kept?", name: "a system for shifts", from: ["deputy", "when-i-work", "rotacloud", "connecteam", "google-calendar", "google-sheets"], when: /\b(rotas?|rosters?|rostering|shifts?|cover for)\b/i },
  { id: "maps", ask: "What works out journeys?", name: "maps", from: ["google-maps", "geotab", "samsara"], when: /\b(routes?|route (them|it)|van rounds?|drive times?|driving|directions|nearest|distance)\b/i },
  { id: "fleet", ask: "What are your vehicles tracked by?", name: "a system for vehicles", from: ["samsara", "geotab", "smartcar"], when: /\b(lorr(y|ies)|trucks?|fleet|tachos?|tachographs?|telematics|mots?|vehicles?)\b/i },
  { id: "social", ask: "Where do you post?", name: "social media", from: ["meta", "x", "tiktok", "youtube", "pinterest"], when: /\b(instagram|facebook|tiktok|linked ?in|social (media|posts?|channels?)|posts? on social|reels?)\b/i },
  { id: "trips", ask: "Where are trips booked?", name: "a travel system", from: ["sap-concur", "travelperk", "brex", "ramp"], when: /\b(flights?|hotels?|travel (requests?|bookings?|policy)|business trips?|expense (claims?|reports?)|receipts?)\b/i },
  { id: "forms", ask: "What are your forms made with?", name: "a form", from: ["google-forms", "microsoft-graph", "airtable"], when: /\b(fills? (in|out) (the|a|our|my|this) (online |web )?form|web ?forms?|online forms?|questionnaires?|surveys?|sign-?up forms?|booking form|contact form)\b/i },
  { id: "website", ask: "What is your website made with?", name: "a website", from: ["wordpress", "webflow", "sanity"], when: /\b((on|to|update) (the|our|my) (web ?site|web ?page|blog)|publish\w* (it|them|the)|blog posts?|on the website)\b/i },
  { id: "texts", ask: "What do you send texts from?", name: "a text message service", from: ["twilio", "vonage", "bird"], when: /\b(texts?|sms|text messages?|texted|texting)\b/i },
  { id: "phone", ask: "What do your phones run on?", name: "a phone line", from: ["twilio", "vonage", "ringcentral"], when: /\b(phones?|rings?|ringing|rang|calls? (us|me|in|them|people|round|back)|voicemails?|telephone|switchboard|hotline)\b/i },
  { id: "calendar", ask: "Whose calendar should it use?", name: "a calendar", from: ["microsoft-graph", "google-calendar", "calendly", "cal-com"], when: /\b(calendars?|diar(y|ies)|appointments?|meetings?|book(s|ed|ing|ings)?( (a|the|them|people|in))?|reschedul\w*|availability|slots?|visits?|viewings?|double[- ]book\w*|no[- ]shows?)\b/i },
  { id: "files", ask: "Where do your files live?", name: "a file store", from: ["microsoft-graph", "google-drive", "dropbox", "box"], when: /\b(folders?|shared? drives?|the drive|files?|documents?|spreadsheets?|sheets?|pdfs?|photos?|scans?|scanned|contracts?|(?<!\d |\bhalf |\bfew |\bof |[a-z]ty |\bfive |\bten |every )minutes(?= (of|from|and|to|for)\b|[.,;]|$)|paperwork|certificates?|reports?|packs?|registers?|forms?|agendas?|records?)\b/i },
  { id: "mail", ask: "Whose email should it use?", name: "a mailbox", from: ["microsoft-graph", "gmail"], when: /\b(e-?mails?|e-?mailed|inbox|mailbox|letters?|remind\w*|chas(e|es|ing|ers?)|nag\w*|repl(y|ies|ied)|let (them|people|everyone|\w+) know|tell(s|ing)? (the|them|everyone|people|parents|customers?|clients?|staff)|send(s|ing)?|newsletters?|write (back|to)|nudg\w*|notif\w*|told|telling|answer (them|people|every))\b/i },
  { id: "chat", ask: "Where does your team talk?", name: "a team chat", from: ["slack", "microsoft-graph", "google-chat"], when: /\b(channels?|team chat|post(s|ed)? (it|a|the|to|in)|the team knows?|tells? the team|message (the|our) team|ping\w*)\b/i },
];
/** The kinds of system a product named by hand is, by where the catalogue has it. */
const KINDS: Record<string, SystemId[]> = { "Finance and ERP": ["accounts"], "Payments and banking": ["payments"], Commerce: ["shop"], "CRM and sales": ["crm"], Support: ["support"], "Service desk": ["support"], "Work management": ["work"], "HR and payroll": ["hr"], Recruiting: ["hiring"], "Signing and contracts": ["sign"], Data: ["data"], Marketing: ["marketing"], "Identity and security": ["identity"], "Travel and expenses": ["trips"], "Documents and files": ["files"], "Messages and meetings": ["chat"], "Developer tools": ["code"] };
export const kindsOf = (p: { id: string; category?: string } | undefined): SystemId[] => { if (!p) return []; const own = SYSTEMS.filter((s) => s.from.includes(p.id)).map((s) => s.id); return own.length ? own : KINDS[p.category ?? ""] ?? []; };
export const system = (id: SystemId) => SYSTEMS.find((s) => s.id === id)!;

/** Names people use, for the products most often named. Others are known by the names the catalogue gives them. `does`: which of its several parts is meant. */
interface Name { id: string; name: string; says: RegExp; systems: SystemId[]; front?: FrontId; host?: HostId }
const n = (id: string, name: string, says: RegExp, systems: SystemId[], more: Partial<Name> = {}): Name => ({ id, name, says, systems, ...more });
/** Those the catalogue lacks are here too where people name them: the plan then says so, and why, and what can be done. */
export const NAMES: Name[] = [
  n("microsoft-graph", "Microsoft 365", /\b(microsoft ?365|office ?365|m365|o365|microsoft graph)\b/i, ["mail", "calendar", "files", "chat"]),
  n("microsoft-graph", "Outlook", /\boutlook\b/i, ["mail", "calendar"]),
  n("microsoft-graph", "Teams", /\b(microsoft teams|ms teams)\b|\b(in|on|to|from|via|through|over|our|use) Teams\b|\bTeams (channel|chat|message|meeting|call)s?\b/, ["chat"], { front: "teams" }),
  n("microsoft-graph", "SharePoint", /\b(share ?point|one ?drive)\b/i, ["files"]),
  n("microsoft-graph", "Excel", /\bexcel\b/i, ["files"]),
  n("microsoft-graph", "Planner", /\bmicrosoft planner\b|\b(in|on|our) Planner\b/, ["work"]),
  n("microsoft-graph", "Entra ID", /\b(entra( id)?|azure ad|active directory)\b/i, ["identity"]),
  n("gmail", "Gmail", /\b(gmail|g ?mail|google mail)\b/i, ["mail"]),
  n("google-calendar", "Google Calendar", /\b(google calendar|gcal)\b/i, ["calendar"]),
  n("google-drive", "Google Drive", /\b(google (drive|docs?|sheets?|slides)|g ?drive|gsheets?)\b/i, ["files"]),
  n("google-chat", "Google Chat", /\bgoogle chat\b/i, ["chat"], { front: "google-chat" }),
  n("slack", "Slack", /\bslack\b/i, ["chat"], { front: "slack" }),
  n("xero", "Xero", /\bxero\b/i, ["accounts"]),
  n("quickbooks-online", "QuickBooks", /\b(quick ?books|qbo)\b/i, ["accounts"]),
  n("sage-accounting", "Sage", /\b(sage (accounting|50|200|business cloud)|in sage|on sage|our sage)\b/i, ["accounts"]),
  n("netsuite", "NetSuite", /\bnet ?suite\b/i, ["accounts"]),
  n("dynamics-365-business-central", "Business Central", /\b(business central|navision)\b/i, ["accounts"]),
  n("freeagent", "FreeAgent", /\bfree ?agent\b/i, ["accounts"]),
  n("zoho-books", "Zoho Books", /\bzoho books\b/i, ["accounts"]),
  n("oracle-fusion", "Oracle Fusion", /\boracle (fusion|cloud|erp|hcm)\b/i, ["accounts"]),
  n("stripe", "Stripe", /\bstripe\b/i, ["payments"]),
  n("gocardless", "GoCardless", /\bgo ?cardless\b/i, ["payments"]),
  n("square", "Square", /\b(in|on|from|our|use) Square\b|\bsquare (till|reader|pos)\b/, ["payments", "shop"]),
  n("paypal", "PayPal", /\bpay ?pal\b/i, ["payments"]),
  n("shopify", "Shopify", /\bshopify\b/i, ["shop"]),
  n("woocommerce", "WooCommerce", /\bwoo ?commerce\b/i, ["shop"]),
  n("bigcommerce", "BigCommerce", /\bbig ?commerce\b/i, ["shop"]),
  n("hubspot", "HubSpot", /\bhub ?spot\b/i, ["crm", "marketing", "support"]),
  n("salesforce", "Salesforce", /\b(salesforce|sales force|sfdc)\b/i, ["crm"]),
  n("pipedrive", "Pipedrive", /\bpipe ?drive\b/i, ["crm"]),
  n("zoho-crm", "Zoho CRM", /\bzoho( crm)?\b(?! books)/i, ["crm"]),
  n("dynamics-365-sales", "Dynamics 365", /\bdynamics( 365)?( sales| crm)?\b/i, ["crm"]),
  n("zendesk", "Zendesk", /\bzen ?desk\b/i, ["support"]),
  n("freshdesk", "Freshdesk", /\bfresh ?desk\b/i, ["support"]),
  n("freshservice", "Freshservice", /\bfresh ?service\b/i, ["support"]),
  n("intercom", "Intercom", /\bintercom\b/i, ["support"]),
  n("servicenow", "ServiceNow", /\b(service ?now|snow ticket)\b/i, ["support"]),
  n("jira-service-management", "Jira Service Management", /\b(jira service (management|desk)|jsm)\b/i, ["support"]),
  n("jira", "Jira", /\bjira\b(?! service)/i, ["work"]),
  n("asana", "Asana", /\basana\b/i, ["work"]),
  n("trello", "Trello", /\btrello\b/i, ["work"]),
  n("monday", "monday.com", /\bmonday\.com\b/i, ["work"]),
  n("clickup", "ClickUp", /\bclick ?up\b/i, ["work"]),
  n("notion", "Notion", /\b(in|on|from|to|our|use|a) notion\b|\bNotion\b/, ["work", "files"]),
  n("linear", "Linear", /\b(in|on|from|to|our|use) Linear\b/, ["work"]),
  n("confluence", "Confluence", /\bconfluence\b/i, ["files"]),
  n("bamboohr", "BambooHR", /\bbamboo ?(hr)?\b/i, ["hr"]),
  n("hibob", "HiBob", /\b(hi ?bob|in Bob|on Bob)\b/, ["hr"]),
  n("personio", "Personio", /\bpersonio\b/i, ["hr"]),
  n("workday", "Workday", /\bWorkday\b/, ["hr", "accounts"]),
  n("rippling", "Rippling", /\brippling\b/i, ["hr"]),
  n("gusto", "Gusto", /\b(in|on|from|our|use) Gusto\b/, ["hr"]),
  n("deel", "Deel", /\bDeel\b/, ["hr"]),
  n("sap-successfactors", "SuccessFactors", /\bsuccess ?factors\b/i, ["hr"]),
  n("greenhouse", "Greenhouse", /\b(in|on|from|our|use) Greenhouse\b/, ["hiring"]),
  n("lever", "Lever", /\b(in|on|from|our|use) Lever\b/, ["hiring"]),
  n("ashby", "Ashby", /\bAshby\b/, ["hiring"]),
  n("docusign", "Docusign", /\bdocu ?sign\b/i, ["sign"]),
  n("github", "GitHub", /\bgit ?hub\b/i, ["code"]),
  n("gitlab", "GitLab", /\bgit ?lab\b/i, ["code"]),
  n("snowflake", "Snowflake", /\bsnowflake\b/i, ["data"]),
  n("google-cloud", "BigQuery", /\bbig ?query\b/i, ["data"]),
  n("airtable", "Airtable", /\bair ?table\b/i, ["data", "work"]),
  n("mailchimp", "Mailchimp", /\bmail ?chimp\b/i, ["marketing"]),
  n("klaviyo", "Klaviyo", /\bklaviyo\b/i, ["marketing"]),
  n("sendgrid", "SendGrid", /\bsend ?grid\b/i, ["marketing"]),
  n("okta", "Okta", /\bokta\b/i, ["identity"]),
  n("dropbox", "Dropbox", /\bdropbox\b/i, ["files"]),
  n("box", "Box", /\b(in|on|from|to|our|use) Box\b/, ["files"]),
  n("twilio", "Twilio", /\btwilio\b/i, ["texts", "phone"]),
  n("zoom", "Zoom", /\bZoom\b/, ["calendar"], { front: "zoom" }),
  n("pagerduty", "PagerDuty", /\bpager ?duty\b/i, ["monitor"]),
  n("datadog", "Datadog", /\bdata ?dog\b/i, ["monitor"]),
  n("statuspage", "Statuspage", /\bstatuspage(\.io)?\b|\batlassian status ?page\b/i, ["status"]),
  n("procore", "Procore", /\bprocore\b/i, ["site", "work"]),
  n("samsara", "Samsara", /\bsamsara\b/i, ["fleet", "maps"]),
  n("sap-s4hana", "SAP S/4HANA", /\b(sap ?s\/?4( ?hana)?|(in|on|from|our|into|use) SAP)\b/i, ["stock", "accounts"]),
  n("sap-concur", "SAP Concur", /\bconcur\b/i, ["trips"]),
  n("brex", "Brex", /\bBrex\b/, ["trips"]),
  n("ramp", "Ramp", /\b(in|on|from|our|use) Ramp\b/, ["trips"]),
  n("wordpress", "WordPress", /\bword ?press\b/i, ["website"]),
  n("typeform", "Typeform", /\btype ?form\b/i, ["forms"]),
  n("google-forms", "Google Forms", /\bgoogle forms?\b/i, ["forms"]),
];

export interface FrontFace { id: FrontId; name: string; says: RegExp; does: string; needs: string[]; /** Whose platform it lives on, so that one sign-in serves both. */ on?: string; outside: boolean }
const f = (id: FrontId, name: string, says: RegExp, does: string, needs: string[], outside: boolean, on?: string): FrontFace => ({ id, name, says, does, needs, outside, ...(on ? { on } : {}) });
export const FRONTS: FrontFace[] = [
  f("teams", "Microsoft Teams", /\b(microsoft teams|ms teams)\b|\b(in|on|via|through|over|inside) Teams\b/, "A chat with it, or a mention in a channel", ["A Microsoft 365 admin to approve the app"], false, "microsoft-graph"),
  f("slack", "Slack", /\bslack\b/i, "A direct message, or a mention in a channel", ["A workspace admin to approve the app"], false, "slack"),
  f("web", "Web page", /\b(web ?page of its own|a page (where|we|i|to)|portal)\b/i, "n8n's own chat page, for people signed in to your n8n. Anywhere else you connect a page yourself", [], false),
  f("widget", "Website chat", /\b(on|in|from) (the|our|my) (web ?site|site|web ?page|shop|store)\b|\b(website|web|site) (chat|widget|visitors?)\b|\bchat ?(box|bubble|widget)\b/i, "A panel on a site you have", ["One line added to the site"], true),
  f("email", "Email", /\be-?mails? (it|the agent|come|comes|coming)\b|\b(inbox|mailbox)\b/i, "Mail to an address of its own", ["An address of its own. Whoever looks after your web domain sets it up"], true),
  f("whatsapp", "WhatsApp", /\bwhats ?app\b/i, "A chat with a business number", ["A verified Meta business", "A phone number"], true),
  f("sms", "Text message", /\b(by text|text (us|me|it|in)|texts? (us|in|me)|sms)\b/i, "Texts to a phone number", ["A Twilio number"], true),
  f("voice", "Phone call", /\b(ring(s|ing)? (us|in|up|me)|phone (line|calls?|us)|answer(s|ing)? (the|our) phones?|calls? (us|in)|the phone (rings|line|is|goes)|people ring|(who|they|customers|patients|guests) (ring|call)s?|voicemails?|hotline)\b/i, "A call to a phone number", ["A Twilio number", "A voice account"], true),
  f("google-chat", "Google Chat", /\bgoogle chat\b/i, "A direct message, or a mention in a space", ["A Google Cloud project"], false, "google-chat"),
  f("webex", "Webex", /\bwebex\b/i, "A message or a mention in a space", ["A Webex bot account"], false),
  f("zoom", "Zoom", /\bzoom (chat|team chat)\b/i, "A Team Chat message", ["A Zoom app"], false, "zoom"),
  f("discord", "Discord", /\bdiscord\b/i, "A message or a command in a server", ["A Discord app"], true),
  f("telegram", "Telegram", /\btelegram\b/i, "A chat with a bot", ["A bot name from BotFather"], true),
  f("api", "API", /\b(from our (own )?(app|software|system)|via (an|our|the) api|over an api)\b/i, "Calls from your own software", [], false),
  f("mcp", "MCP", /\bmcp\b/i, "Tools for Claude, Cursor and other clients", [], false),
  f("a2a", "Other agents", /\b(a2a|other agents (can )?(ask|call|use))\b/i, "Work passed on by other agents", [], false),
  f("cli", "Command line", /\b(command line|in (a|the|my) terminal|cli)\b/i, "A command in a terminal", [], false),
];
/** As people call it, where the catalogue has the name of its interface. */
const CALLED: Record<string, string> = { "microsoft-graph": "Microsoft 365" };
export const platformName = (shelf: { platform(id: string): { name: string } | undefined }, id: string) => CALLED[id] ?? shelf.platform(id)?.name ?? id;
/** A name for a platform where there is no catalogue to ask. */
export const plainName = (id: string) => CALLED[id] ?? NAMES.find((x) => x.id === id)?.name ?? id.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
export const frontFace = (id: FrontId) => FRONTS.find((x) => x.id === id)!;
/** The front ends that some output writes: n8n or Make. test/guide/order.test.ts holds this to what they say they carry. */
export const WRITTEN: readonly FrontId[] = ["slack", "teams", "email", "telegram", "whatsapp", "web", "api", "mcp"];
/** Said beside a front end that nothing is written for. */
export const UNWRITTEN = "It is written as a setting; you connect it yourself";

export interface HostFace { id: HostId; name: string; says: RegExp; does: string; needs: string[]; cloud: "azure" | "aws" | "gcp" | "cloudflare" | "vercel" | "own"; /** Can be woken by a clock and keep waiting for days without a machine of your own left on. */ alone: boolean }
const h = (id: HostId, name: string, says: RegExp, does: string, needs: string[], cloud: HostFace["cloud"], alone = true): HostFace => ({ id, name, says, does, needs, cloud, alone });
export const HOSTS: HostFace[] = [
  h("azure-container-apps", "Azure Container Apps", /\b(azure)\b(?! (ad|devops|functions?))/i, "A container that sleeps when idle", ["An Azure subscription", "The az command"], "azure"),
  h("azure-functions", "Azure Functions", /\bazure functions?\b/i, "Runs only when called", ["An Azure subscription", "The az command"], "azure"),
  h("aws-lambda", "AWS Lambda", /\b(aws|amazon web services|lambda)\b/i, "Runs only when called", ["An AWS account", "The aws command"], "aws"),
  h("aws-ecs", "Amazon ECS", /\b(ecs|fargate)\b/i, "A container that is always on", ["An AWS account", "The aws command"], "aws"),
  h("aws-agentcore", "Bedrock AgentCore", /\b(agent ?core)\b/i, "Amazon's own service for agents", ["An AWS account with Bedrock on"], "aws"),
  h("gcp-cloud-run", "Google Cloud Run", /\b(google cloud|gcp|cloud run)\b/i, "A container that sleeps when idle", ["A Google Cloud project", "The gcloud command"], "gcp"),
  h("cloudflare", "Cloudflare Workers", /\bcloud ?flare\b/i, "Runs only when called", ["A Cloudflare account"], "cloudflare"),
  h("vercel", "Vercel", /\bvercel\b/i, "Runs only when called", ["A Vercel account"], "vercel"),
  h("docker", "Docker", /\b(docker|(on|in|inside) (our|my) own (server|servers|network|building|machine)|on[- ]prem\w*|self[- ]host\w*)\b/i, "One container on any machine", ["Docker"], "own"),
  h("kubernetes", "Kubernetes", /\b(kubernetes|k8s|helm|our cluster)\b/i, "A Helm chart for a cluster you have", ["A cluster", "The helm command"], "own"),
  h("claude-managed-agents", "Claude Managed Agents", /\bclaude managed agents?\b/i, "Anthropic runs it", ["An Anthropic account"], "own"),
  h("local", "This computer", /\b(on (my|this) (laptop|computer|mac|pc|machine))\b/i, "Runs while this computer is on", ["Node 22"], "own", false),
];
export const hostFace = (id: HostId) => HOSTS.find((x) => x.id === id)!;

/**
 * Work people describe in their own words, and how the catalogue names it. Search finds "list invoices"; it cannot find "who
 * owes us". Each is a phrase to look for in whichever platform of that kind they use.
 */
export interface Work { in: SystemId; when: RegExp; find: string; effect: Effect; /** For a person: "Read invoices". */ says: string }
const w = (where: SystemId, effect: Effect, find: string, says: string, when: RegExp): Work => ({ in: where, when, find, effect, says });
export const WORK: Work[] = [
  w("accounts", "read", "list invoices", "Read invoices and bills", /\b(invoic\w*|bills?|owes?|owed|owing|overdue|unpaid|late|paid|pays?|statements?|credit control|vat|aged|remittance)\b/i),
  w("accounts", "read", "list contacts customers", "Read customers and suppliers", /\b(customers?|suppliers?|clients?|contacts?|vendors?|shops?|chas\w*|remind\w*)\b/i),
  w("accounts", "create", "create an invoice", "Enter an invoice or a bill", /\b(rais\w*|creat\w*|enter\w*|make|draft|issue|key\w*|post|put)\b.{0,40}\b(invoices?|bills?)\b|\b(invoice|bill) (them|people|monthly|the|for|each|every|families|customers|clients)\b|\binvoices? (come|comes|arrive|land)\w*\b/i),
  w("accounts", "read", "list payments", "Read payments", /\b(payments?|paid|remittance|receipts?|money comes in|been paid)\b/i),
  w("accounts", "money", "create a payment", "Enter a payment", /\b(pay run|pay (the |our |your )?(suppliers?|bills?|invoices?|them|people|staff|contractors?)|make (the |a )?payments?|payments? (one|to|for) (at|suppliers?)|into payments)\b/i),
  w("accounts", "read", "list bank transactions", "Read bank transactions", /\b(bank|reconcil\w*|standing order|statement lines?|transactions?)\b/i),
  w("accounts", "read", "get profit and loss report", "Read reports", /\b(profit|month[- ]end|year[- ]end|management accounts|budget|cash ?flow|variance|figures|p&l|board (report|pack))\b/i),
  w("accounts", "create", "create a manual journal", "Post a journal", /\b(journals?|accruals?|prepayments?)\b/i),
  w("accounts", "create", "create a purchase order", "Raise a purchase order", /\b(purchase orders?|raise (a |the )?pos?|order (more|stock|supplies))\b/i),
  w("accounts", "create", "create an expense claim", "Enter an expense", /\b(expenses?|receipts?|mileage)\b/i),
  w("accounts", "create", "create a credit note", "Raise a credit note", /\bcredit notes?\b/i),
  w("payments", "read", "list payments charges", "Read payments", /\b(payments?|paid|charges?|deposits?|donations?|refunds?|subscriptions?|disputes?|money)\b/i),
  w("payments", "money", "create a refund", "Refund a payment", /\brefund\w*\b/i),
  w("payments", "create", "create a payment link", "Make a payment link", /\b(payment links?|take (a |the )?(payment|deposit)s?|let them pay|deposits?|pay (online|by card))\b/i),
  w("payments", "read", "list subscriptions", "Read subscriptions", /\b(subscriptions?|memberships?|direct debits?|renew\w*)\b/i),
  w("payments", "read", "list disputes", "Read disputes", /\b(disputes?|chargebacks?)\b/i),
  w("shop", "read", "list orders", "Read orders", /\b(orders?|parcels?|deliver\w*|returns?|refunds?|sales|where('s| is) my|dispatch\w*|shipping|shipp\w*|wholesale)\b/i),
  w("shop", "read", "list products", "Read products", /\b(products?|stock|sizes?|items?|catalogue|prices?|listings?|skus?)\b/i),
  w("shop", "read", "list inventory levels", "Read stock levels", /\b(stock|inventory|run(ning|s)? (low|out)|re-?order\w*|warehouse)\b/i),
  w("shop", "change", "update a product", "Change a product", /\b((updat|chang|rewrit|fix|edit)\w*.{0,30}(products?|prices?|listings?|descriptions?)|put (it|them) (up|on) (the|our) (site|shop|store))\b/i),
  w("shop", "money", "create a refund for an order", "Refund an order", /\brefund\w*\b/i),
  w("shop", "read", "list customers", "Read customers", /\b(customers?|buyers?|shoppers?|regulars?)\b/i),
  w("shop", "change", "update an order", "Change an order", /\b(chang\w* (the|their|an?) (order|address)|hold (the|an?|their) order|stop\w* .{0,20}(shipping|order))\b/i),
  w("crm", "read", "list contacts", "Read contacts", /\b(contacts?|customers?|clients?|donors?|members?|leads?|prospects?|enquir\w*|people|supporters?|tenants?|policyholders?)\b/i),
  w("crm", "read", "list deals opportunities", "Read deals", /\b(deals?|pipeline|quotes?|proposals?|opportunit\w*|renewals?|sales)\b/i),
  w("crm", "create", "create a contact", "Add a contact", /\b((new|add|creat|captur|log|put)\w* .{0,30}(leads?|contacts?|enquir\w*|customers?|donors?|members?)|leads? (come|comes|coming) in)\b/i),
  w("crm", "change", "update a deal opportunity", "Change a deal", /\b((updat|mov|chang|mark)\w* .{0,30}(deals?|stages?|pipeline|opportunit\w*)|keep\w* .{0,20}(crm|pipeline) (up to date|tidy|clean))\b/i),
  w("crm", "create", "create a note", "Add a note", /\b(notes?|log (the|a|each|every) (call|meeting|visit)|write (it|that) up|call notes)\b/i),
  w("crm", "create", "create a task", "Add a task", /\b(follow[- ]?ups?|tasks?|reminds? me|call back)\b/i),
  w("support", "read", "list tickets incidents", "Read tickets", /\b(tickets?|requests?|complaints?|incidents?|queue|triage|faults?|repairs?|cases?|claims?)\b/i),
  w("support", "create", "create a ticket incident", "Open a ticket", /\b((open|rais|log|creat|report)\w* .{0,30}(tickets?|incidents?|requests?|complaints?|faults?|cases?|claims?|it)|written down|report(s|ed|ing)? (a|broken|faults?))\b/i),
  w("support", "change", "update a ticket incident", "Change a ticket", /\b(assign\w*|rout\w*|clos\w*|escalat\w*|priorit\w*|right (team|person|people|place)|sort\w*|triage\w*|tag\w*|updat\w*)\b/i),
  w("support", "send", "reply to a ticket conversation", "Reply on a ticket", /\b(repl(y|ies)|answer\w*|respond\w*|write back|let (them|people|customers) know|tell (them|the person|customers))\b/i),
  w("work", "read", "list tasks issues", "Read tasks", /\b(tasks?|projects?|jobs?|boards?|deadlines?|actions?|what('s| is) (late|due|left)|sprints?|issues?|backlog|shifts?|rotas?)\b/i),
  w("work", "create", "create a task issue", "Add a task", /\b(creat\w*|add\w*|rais\w*|turn\w* .{0,30}into|open\w*|mak\w*|log\w*|actions? (points?|items?|log)|assign\w*)\b/i),
  w("work", "change", "update a task issue", "Change a task", /\b(updat\w*|mov\w*|mark\w*|clos\w*|assign\w*|re-?cover\w*|reschedul\w*|tick\w* off)\b/i),
  w("work", "create", "add a comment to a task issue", "Comment on a task", /\b(comment\w*|ask\w* (the|whoever|for)|chas\w*|nudg\w*|nag\w*)\b/i),
  w("hr", "read", "list employees workers", "Read staff records", /\b(staff|employees?|people|hires?|starters?|joiners?|leavers?|team|workers?|manager|carers?|teachers?|drivers?)\b/i),
  w("hr", "read", "list time off absence requests", "Read time off", /\b(holidays?|leave|time off|absen\w*|sick\w*|off (on|this|next)|cover)\b/i),
  w("hr", "change", "approve a time off request", "Answer a time off request", /\b((approv|declin|book|request|answer)\w* .{0,25}(holidays?|leave|time off|absence)|(holiday|leave|time off) requests?)\b/i),
  w("hr", "change", "update an employee", "Change a staff record", /\b((updat|chang|correct)\w* .{0,25}(records?|details|address|salary|manager|employees?|staff)|change of address)\b/i),
  w("hr", "create", "create an employee", "Add a member of staff", /\b((set|sett)\w* up .{0,20}(new )?(starters?|joiners?|employees?|staff)|new (starters?|joiners?|hires?))\b/i),
  w("hr", "read", "list timesheets time entries", "Read timesheets", /\b(timesheets?|hours (worked|they)|overtime|clock\w* (in|out))\b/i),
  w("hiring", "read", "list candidates applications", "Read applications", /\b(applicants?|candidates?|cvs?|applications?|recruit\w*|shortlist\w*|vacanc\w*)\b/i),
  w("hiring", "change", "move an application to a stage", "Move an applicant on", /\b(mov\w*|shortlist\w*|reject\w*|stage|progress\w*|screen\w*)\b/i),
  w("hiring", "create", "schedule an interview", "Book an interview", /\binterviews?\b/i),
  w("sign", "send", "create an envelope", "Prepare for signing", /\b(sign\w*|contracts?|agreements?|consent)\b/i),
  w("sign", "read", "list envelopes status", "See what is signed", /\b(signed|signatures?|who has(n'?t)? signed|chas\w*|sign\w*)\b/i),
  w("code", "read", "list pull requests", "Read pull requests", /\b(pull requests?|prs?|reviews?|merge)\b/i),
  w("code", "read", "get repository contents", "Read files", /\b(code|files?|repo\w*|readme|docs|changelog|release notes?)\b/i),
  w("code", "create", "create an issue comment", "Comment", /\b(comment\w*|review\w*|answer\w*|repl\w*|suggest\w*)\b/i),
  w("code", "read", "list issues", "Read issues", /\b(issues?|bugs?|reports?|triage\w*|backlog)\b/i),
  w("code", "create", "create an issue", "Open an issue", /\b(open\w*|rais\w*|fil\w*|creat\w*) .{0,20}(issues?|bugs?)\b/i),
  w("code", "change", "add labels to an issue", "Label an issue", /\b(label\w*|triage\w*|sort\w*|tag\w*)\b/i),
  w("code", "create", "create a pull request", "Open a pull request", /\b((fix|writ|open|propos|updat|bump|upgrad)\w* .{0,30}(prs?|pull requests?|it|them|bugs?|tests?|dependenc\w*|docs))\b/i),
  w("code", "read", "list workflow runs", "Read builds", /\b(builds?|ci|pipelines?|fail\w*|deploy\w*)\b/i),
  w("data", "read", "query list records rows", "Read records", /./),
  w("data", "create", "create a record", "Add a record", /\b(add\w*|log\w*|enter\w*|record\w*|keep\w* a (list|log|record)|write\w* (it|them) (down|in))\b/i),
  w("data", "change", "update a record", "Change a record", /\b(updat\w*|chang\w*|mark\w*|correct\w*|tidy\w*|clean\w*|dedup\w*)\b/i),
  w("marketing", "create", "create a campaign", "Draft a mailing", /\b(newsletters?|campaigns?|mail ?shots?|mailings?|mail ?outs?|bulletins?|e-?shots?)\b/i),
  w("marketing", "read", "list members of a list audience", "Read the mailing list", /\b(subscribers?|lists?|audience|members?|unsubscrib\w*|people)\b/i),
  w("marketing", "read", "get campaign report", "Read results", /\b(results?|open rates?|clicks?|report\w*|how .{0,20}did|perform\w*)\b/i),
  w("identity", "read", "list users", "Read user accounts", /\b(users?|accounts?|log ?ins?|who has|access|licen[cs]es?|leavers?|starters?)\b/i),
  w("identity", "create", "create a user", "Make a user account", /\b((set\w* up|creat\w*|mak\w*|add\w*) (\w+ ){0,3}(accounts?|users?|log ?ins?)|new (starters?|joiners?|hires?))\b/i),
  w("identity", "access", "add a member to a group", "Give access", /\b(giv\w* .{0,20}access|right (groups?|access|teams?)|permissions?|add\w* .{0,20}(group|team))\b/i),
  w("identity", "access", "remove a member from a group", "Take access away", /\b(remov\w*|revok\w*|turn\w* off|leavers?|leaves?|offboard\w*|take .{0,20}(access )?away)\b/i),
  w("status", "read", "list incidents status page", "Read the status page", /./),
  w("status", "change", "update an incident status page", "Update the status page", /\b(keep\w*|updat\w*|post\w*|chang\w*|tell\w*|status page)\b/i),
  w("monitor", "read", "list monitors alerts incidents", "Read alerts and monitoring", /./),
  w("monitor", "create", "create an incident", "Call out an engineer", /\b(on[- ]call|page (the|an|whoever)|call\w* out|escalat\w*|(get|gets|wake|find)s? (the|an|a) (\w+ )?engineer)\b/i),
  w("stock", "read", "list products materials stock", "Read stock and parts", /./),
  w("stock", "read", "list production orders work orders", "Read works orders", /\b(works? orders?|production|jobs?|batch(es)?|lots?|shutdown)\b/i),
  w("stock", "create", "create a purchase order", "Raise a purchase order", /\b(purchase orders?|order\w* (parts|more|the)|re-?order\w*|buy)\b/i),
  w("site", "read", "list projects drawings documents", "Read project papers", /./),
  w("site", "read", "list inspections", "Read inspections", /\b(inspect\w*|checks?|photos?|proof|snag\w*|handover)\b/i),
  w("site", "create", "create an observation item", "Record something on site", /\b(record\w*|log\w*|snag\w*|rais\w*|gather\w*)\b/i),
  w("rota", "read", "list shifts schedules rosters", "Read the rota", /./),
  w("rota", "create", "create a shift", "Put a shift on the rota", /\b(put|add|fill|plan\w*|replan\w*|build\w*|make|cover|roster\w*|schedul\w*|allocat\w*)\b/i),
  w("maps", "read", "compute routes directions distance", "Work out a journey", /./),
  w("fleet", "read", "list vehicles", "Read vehicles", /./),
  w("fleet", "read", "list inspections defects", "Read inspections and defects", /\b(defects?|inspections?|mots?|checks?)\b/i),
  w("social", "create", "create a post", "Draft or put up a post", /\b(posts?|posting|publish\w*|writ\w*|captions?|content)\b/i),
  w("social", "read", "list posts comments", "Read posts and comments", /\b(comments?|messages?|repl\w*|how .{0,20} did|insights?|likes?)\b/i),
  w("trips", "read", "list expense reports", "Read expense claims", /\b(expenses?|receipts?|claims?|spend\w*|cards?)\b/i),
  w("forms", "read", "list form responses", "Read answers to a form", /./),
  w("website", "create", "create a post", "Draft a page or a post", /\b(posts?|blog|publish\w*|pages?|writ\w*|put\w*|news)\b/i),
  w("website", "change", "update a page post", "Change a page", /\b(updat\w*|chang\w*|fix\w*|correct\w*)\b/i),
  w("texts", "send", "send a message", "Send a text", /./),
  w("texts", "read", "list messages", "Read texts", /\b(repl\w*|answer\w*|texts? (us|me|in|back)|if (they|nobody|no)|chas\w*|people (text|tell|message))\b/i),
  w("phone", "send", "create a call", "Ring someone", /\b(ring\w* (them|people|round|back|him|her|the|patients|customers)|calls? (them|people|round|back|patients|customers|the)|rings? out)\b/i),
  w("phone", "read", "list calls recordings", "Read calls", /\b(calls?|recordings?|voicemails?|missed|who rang)\b/i),
  w("calendar", "read", "list calendar events", "Read the calendar", /./),
  w("calendar", "read", "get free busy schedule availability", "Find free times", /\b(free|availab\w*|slots?|times?|find (a|us)|double[- ]book\w*|book\w*|fit\w* (in|round))\b/i),
  w("calendar", "create", "create a calendar event", "Book a time", /\b(book\w*|schedul\w*|(set\w* up|arrang\w*|sort out) (\w+ ){0,3}(meetings?|calls?|visits?|viewings?|interviews?|appointments?|times?|dates?|slots?|chats?)|put (it|them) in .{0,12}(calendars?|diar(y|ies))|appointments?|slots?|visits?|viewings?|interviews?|meetings?|invit\w* .{0,20}(to|for))\b/i),
  w("calendar", "change", "update a calendar event", "Move a booking", /\b(reschedul\w*|mov\w*|chang\w*|re-?book\w*|swap\w*|cancel\w*|re-?cover\w*)\b/i),
  w("files", "read", "search files in drive", "Find files", /./),
  w("files", "read", "download file content", "Open files", /\b(read\w*|check\w*|pull\w*|compar\w*|files?|pdfs?|documents?|contracts?|forms?|reports?|photos?|scans?|(?<!\d |\bhalf |\bfew |\bof |[a-z]ty |\bfive |\bten |every )minutes(?! (of|from)? ?(notice|late|early|before|after|until))|sheets?|spreadsheets?|certificates?|excel|polic\w*)\b/i),
  w("files", "create", "upload a file to a drive folder", "Save files", /\b(sav\w*|fil(e|es|ed|ing) (it|them|away)|put (it|them) in|mak\w*|writ\w*|draft\w*|produc\w*|prepar\w*|packs?|reports?|keep\w*|ready|log|agenda|the minutes|form)\b/i),
  w("files", "read", "read worksheet range rows", "Read sheets", /\b(spreadsheets?|sheets?|excel|rows?|columns?|csv|registers?|trackers?|list)\b/i),
  w("files", "change", "update worksheet range append rows", "Write to sheets", /\b((updat|add|log|tick|record|fill|enter|mark)\w* .{0,40}(spreadsheets?|sheets?|excel|rows?|registers?|trackers?|lists?|off)|(log|record|tracker|register) of)\b/i),
  w("mail", "send", "send an email", "Send email", /./),
  w("mail", "read", "list messages in mailbox", "Read email", /\b(inbox|mailbox|by e-?mail|e-?mails? (come|comes|coming|in|us|from|me|that|arrive|and|asking|saying)|e-?mailed|repl(y|ies|ied)|answers?|answered|hasn'?t|haven'?t|if nothing|when they|read\w*|sort\w*|come in|comes? back|arriv\w*|enquir\w*|chas\w*)\b/i),
  w("mail", "create", "create a draft message", "Draft email", /\b(draft\w*|before (it|anything|they) (go|goes|sends?)|show me|let me (see|check|read)|i('ll)? (check|read|send|press)|suggest\w*|ready for me)\b/i),
  w("chat", "send", "send a message to a channel", "Post a message", /./),
  w("chat", "read", "list messages in a channel conversation history", "Read messages", /\b(summar\w*|read\w*|catch (me )?up|questions? (in|from)|thread|what (was|did)|said|ask\w* in)\b/i),
];

/**
 * Where a search by those phrases finds the wrong call, or none. By platform, then by phrase; null: the platform has none.
 * Checked against the catalogue by test/guide/known.test.ts, so a call that is renamed is noticed.
 */
export const EXACT: Record<string, Record<string, string | null>> = {
  docusign: { "create an envelope": "esignature.accounts.envelopes.create" },
  "microsoft-graph": {
    "create a user": "users.create", "list users": "users.list", "add a member to a group": "groups.members.ref.create", "remove a member from a group": "groups.members.ref.delete-by-directory-object-id", "list form responses": null,
    "list calendar events": "me.calendar-view.list", "create a calendar event": "me.calendar.events.create", "update a calendar event": "me.events.update", "get free busy schedule availability": "me.calendar.get-schedule",
    "search files in drive": "drives.items.search", "download file content": "drives.items.content.get", "upload a file to a drive folder": "drives.items.content.update", "read worksheet range rows": "drives.items.workbook.tables.rows.list", "update worksheet range append rows": "drives.items.workbook.tables.rows.add",
    "list messages in mailbox": "me.messages.list", "create a draft message": "me.messages.create", "send an email": "me.send-mail", "send a message to a channel": "teams.channels.messages.create", "list messages in a channel conversation history": "teams.channels.messages.list",
  },
  slack: { "list messages in a channel conversation history": "conversations.history" },
  stripe: { "list payments charges": "charges.list" },
  jira: { "list tasks issues": "search.jql.list", "create a task issue": "issue.create", "update a task issue": "issue.update" },
  workday: { "list time off absence requests": "absence-management.workers.time-off-details.list", "approve a time off request": null, "update an employee": null, "create an employee": null },
  netsuite: { "list payments": "customer-payment.list", "get profit and loss report": "suiteql.query", "create a manual journal": "journal-entry.create", "list bank transactions": "suiteql.query" },
  "oracle-fusion": { "list contacts customers": null, "list bank transactions": "financials.cash-external-transactions.list", "get profit and loss report": null, "create a manual journal": null, "create a purchase order": null },
  salesforce: { "list contacts": "query", "list deals opportunities": "query", "create a note": "task.create" },
  servicenow: { "list tickets incidents": "incident.list", "reply to a ticket conversation": "incident.update" },
  zendesk: { "reply to a ticket conversation": "support.tickets.update" },
  hubspot: { "list members of a list audience": "lists.memberships.list", "reply to a ticket conversation": "conversations.threads.messages.create" },
};
