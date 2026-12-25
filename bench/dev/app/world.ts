// A made-up company, for the screens outside one agent: Tarnbrook Joinery, the agents it has made, its people, and what it
// is signed in to. Everybody and everything in it is invented.
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Connection } from "../../../src/server/connect.ts";

export const DAY = 86400e3, HOUR = 3600e3;
export const iso = (t: number) => new Date(t).toISOString();

/** name | title | job | platforms | front ends | host */
const MORE = `
quote-builder|Quotes from site visits|Turn the notes and photos of a site visit into a priced quote for the customer.|hubspot,google-drive,xero|teams|azure-container-apps
showroom-enquiries|Showroom enquiries|Answer people who write from the website, and book them into the showroom.|shopify,hubspot,intercom,google-calendar|widget,whatsapp|vercel
stock-watch|Stock watch|Say when oak, ash or fittings will run out before the next delivery.|shopify,netsuite,slack|slack|aws-lambda
expense-checks|Expense checks|Check each card payment against the travel policy and ask for the receipts that are missing.|pleo,netsuite,slack|slack|aws-lambda
van-bookings|Van bookings|Book the vans for fittings so two teams never want the same one.|google-calendar,google-maps|whatsapp|gcp-cloud-run
holiday-cover|Holiday cover|Find cover when somebody books leave, and tell the site manager.|bamboohr,google-calendar,slack|slack|aws-lambda
month-end|Month end|Gather what is missing for the month's accounts and chase the people who have it.|netsuite,microsoft-graph,power-bi|teams|azure-functions
contract-watch|Contract watch|Watch for supplier contracts about to renew, with the notice each one needs.|docusign,box,microsoft-graph|email|azure-functions
candidate-replies|Replies to applicants|Answer everybody who applies within a day, and find times for the ones we want to meet.|greenhouse,gmail,calendly|email|gcp-cloud-run
delivery-updates|Delivery updates|Tell customers when their order leaves, and when it is going to be late.|shipstation,shopify,twilio|sms|cloudflare-workers
incident-notes|Incident notes|Keep the record while something is down, and write it up afterwards.|pagerduty,jira,confluence,slack|slack|aws-lambda
laptop-requests|Laptop requests|Take requests for laptops and software, get a yes, and set them up.|jira-service-management,jamf,okta|teams|azure-container-apps
card-disputes|Card disputes|Gather the evidence for a disputed payment before the bank's date.|stripe,zendesk,gmail|web|vercel
payroll-questions|Payroll questions|Answer questions about payslips from the handbook and the person's own record.|workday,confluence|teams|azure-container-apps
newsletter-drafts|Newsletter drafts|Draft the monthly letter from what was fitted that month.|mailchimp,notion,figma|slack|vercel
ad-spend-watch|Advert spend|Say when an advert costs more than it brings in.|google-ads,google-analytics,google-sheets|email|gcp-cloud-run
release-notes|Release notes|Write up what changed in the website each week.|github,linear,notion|slack|vercel
cloud-bill|Cloud bill|Explain what made the cloud bill go up.|aws,datadog,slack|slack|aws-lambda
site-safety|Site safety forms|Take the morning safety form by phone and chase the sites that have not rung.|airtable,google-drive|voice,web|gcp-cloud-run
returns-desk|Returns|Decide on returns by the policy, and send the label.|shopify,stripe,shipstation,zendesk|widget,email|vercel
training-days|Training days|Keep certificates in date and book the courses.|cornerstone,google-calendar|teams|azure-functions`;
export function company(chaser: Blueprint, count: number): Blueprint[] {
  return MORE.trim().split("\n").slice(0, count).map((l) => { const [name, title, job, platforms, fronts, host] = l.split("|") as [string, string, string, string, string, string]; const { knowledge: _, settings: __, ...b } = structuredClone(chaser); return { ...b, name, title, job, asked: job, platforms: platforms.split(",").map((id, i) => ({ id, as: i === 1 ? "service" as const : "person" as const, auth: "oauth-code" })), tools: [], fronts: fronts.split(",").map((id) => ({ id: id as "slack" })), host: { id: host as "local" }, tests: [], rules: { ask: {} }, starts: [{ on: "message" as const }] }; });
}

export const PEOPLE = [
  { id: "maren", name: "Maren Holt", email: "maren@tarnbrook.example", groups: ["finance", "directors"] }, { id: "idris", name: "Idris Vane", email: "idris@tarnbrook.example", groups: ["finance"] }, { id: "tove", name: "Tove Lindqvar", email: "tove@tarnbrook.example", groups: ["workshop", "site managers"] },
  { id: "rafe", name: "Rafe Okonjo", email: "rafe@tarnbrook.example", groups: ["sales"] }, { id: "bryn", name: "Bryn Castellow", email: "bryn@tarnbrook.example", groups: ["it"] }, { id: "saskia", name: "Saskia Dunmore", email: "saskia@tarnbrook.example", groups: ["people team", "directors"] }, { id: "osei", name: "Osei Farrant", email: "osei@tarnbrook.example", groups: ["support"] },
];
export const ME = PEOPLE[0]!;

/** What is signed in to, newest first. */
export const SIGNED: Omit<Connection, "agents" | "needs" | "ways">[] = [
  { platform: "docusign", whose: "person", state: "broken", to: "sandbox", account: "Tarnbrook Joinery (demo)", as: "Maren Holt", says: "DocuSign ended the sign-in: nobody used it for 60 days.", fix: "Sign in again." },
  { platform: "xero", whose: "person", state: "connected", to: "sandbox", account: "Demo Company (UK)", as: "Maren Holt", renews: true },
  { platform: "hubspot", whose: "person", state: "connected", to: "live", account: "Tarnbrook Joinery", as: "Rafe Okonjo", renews: true },
  { platform: "slack", whose: "service", state: "connected", to: "live", account: "Tarnbrook Joinery", renews: true },
  { platform: "google-drive", whose: "person", state: "connected", to: "live", account: "maren@tarnbrook.example", as: "Maren Holt", renews: true },
];
