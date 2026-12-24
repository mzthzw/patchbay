// Checks catalogue/facts/mcp.json: the shape of each entry, that each id is a platform we know, and that
// every page cited is on the vendor's own domain. It reads only the repository; it fetches nothing.
//   node tools/check-mcp.ts [file]
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const read = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

// The vendor's own domains, by platform. A new platform needs its line here, so that a page from anyone else fails.
const DOMAINS: Record<string, string> = {
  airtable: "airtable.com", amplitude: "amplitude.com", apollo: "apollo.io", asana: "asana.com",
  ashby: "ashbyhq.com", attio: "attio.com", auth0: "auth0.com", aws: "aws.amazon.com", axiom: "axiom.co",
  "azure-devops": "microsoft.com", bamboohr: "bamboohr.com", basecamp: "basecamp.com",
  "better-stack": "betterstack.com", bitly: "bitly.com", box: "box.com", brevo: "brevo.com", brex: "brex.com",
  buildkite: "buildkite.com", "cal-com": "cal.com", calendly: "calendly.com", canva: "canva.dev",
  checkly: "checklyhq.com", clerk: "clerk.com", "clickhouse-cloud": "clickhouse.com", clickup: "clickup.com",
  close: "close.com", cloudflare: "cloudflare.com", confluence: "atlassian.com", "customer-io": "customer.io",
  datadog: "datadoghq.com", "dbt-cloud": "getdbt.com", deel: "deel.com", digitalocean: "digitalocean.com",
  dropbox: "dropbox.com dropboxapi.com", "dynamics-365-business-central": "microsoft.com",
  "dynamics-365-sales": "microsoft.com", dynatrace: "dynatrace.com", easypost: "easypost.com",
  figma: "figma.com", fireflies: "fireflies.ai", "fly-io": "fly.io", freshdesk: "freshdesk.com",
  front: "frontapp.com", github: "github.com", gitlab: "gitlab.com", gmail: "google.com",
  gocardless: "gocardless.com", "google-bigquery": "google.com", "google-calendar": "google.com",
  "google-chat": "google.com", "google-docs": "google.com", "google-drive": "google.com",
  "google-maps": "google.com", "google-sheets": "google.com", "google-slides": "google.com",
  granola: "granola.ai", greenhouse: "greenhouse.io", helpscout: "helpscout.com", hex: "hex.tech",
  honeycomb: "honeycomb.io", hubspot: "hubspot.com", "incident-io": "incident.io", intercom: "intercom.com",
  jira: "atlassian.com", klaviyo: "klaviyo.com", launchdarkly: "launchdarkly.com", linear: "linear.app",
  mailchimp: "mailchimp.com", make: "make.com", "mercado-pago": "mercadopago.com.br", mercury: "mercury.com",
  "microsoft-graph": "microsoft.com", "microsoft-learn": "microsoft.com", miro: "miro.com",
  mixpanel: "mixpanel.com", mollie: "mollie.com", monday: "monday.com", n8n: "n8n.io", neon: "neon.com",
  netlify: "netlify.com", netsuite: "oracle.com", newrelic: "newrelic.com", notion: "notion.com",
  okta: "okta.com", otter: "otter.ai", paddle: "paddle.com", pagerduty: "pagerduty.com",
  pandadoc: "pandadoc.com", paypal: "paypal.com", pipedrive: "pipedrive.com", plaid: "plaid.com",
  posthog: "posthog.com", "power-bi": "microsoft.com", pylon: "usepylon.com", ramp: "ramp.com",
  razorpay: "razorpay.com", remote: "remote.com", render: "render.com", resend: "resend.com",
  rootly: "rootly.com", salesforce: "salesforce.com", sanity: "sanity.io", sentry: "sentry.dev",
  shortcut: "shortcut.com", slack: "slack.dev", smartsheet: "smartsheet.com", snowflake: "snowflake.com",
  spotify: "spotify.com", square: "squareup.com", storyblok: "storyblok.com", stripe: "stripe.com",
  stytch: "stytch.com", supabase: "supabase.com", tableau: "tableau.github.io",
  thoughtspot: "thoughtspot.com", trello: "atlassian.com", typeform: "typeform.com", upstash: "upstash.com",
  vercel: "vercel.com", webex: "webex.com", webflow: "webflow.com", wix: "wix.com",
  wordpress: "wordpress.com", workday: "workday.com", workos: "workos.com", wrike: "wrike.com",
  xero: "xero.com", zapier: "zapier.com", zoom: "zoom.us",
};

// Ids are those of catalogue/platforms.json, catalogue/facts and catalogue/logos. These are platforms of the
// search list that none of the three holds yet.
const ALSO = (
  "amplitude auth0 axiom better-stack bitly brevo buildkite cal-com calendly canva checkly clerk clickhouse-cloud " +
  "customer-io dbt-cloud digitalocean dynatrace easypost fireflies fly-io granola helpscout hex honeycomb " +
  "launchdarkly make mercury microsoft-learn mixpanel mollie n8n neon netlify newrelic otter pandadoc posthog " +
  "pylon razorpay render resend rootly sentry spotify storyblok stytch supabase tableau thoughtspot typeform " +
  "upstash wix wordpress workos wrike zapier"
).split(" ");

const platforms = read(at("../catalogue/platforms.json")) as { id: string }[];
const known = new Set([
  ...platforms.map((p) => p.id),
  ...readdirSync(at("../catalogue/facts/")).filter((f) => f.endsWith(".json") && f !== "mcp.json").map((f) => f.slice(0, -5)),
  ...Object.keys(read(at("../catalogue/logos/logos.json")) as object),
  ...ALSO,
]);

const SERVER = ["url", "transport", "auth", "register", "read", "write", "note", "page"];
const AUTH = ["oauth", "key", "none"];
const REGISTER = ["self", "document", "own app", "approved only", "not stated"];
const TRANSPORT = ["streamable-http", "sse", "not stated"];

let problems = 0;
const bad = (id: string, says: string) => { problems++; console.log(`${id}: ${says}`); };

function page(id: string, value: unknown): void {
  const domains = DOMAINS[id]?.split(" ");
  if (!domains) return bad(id, "no vendor domain is listed for it in tools/check-mcp.ts");
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (url?.protocol !== "https:") return bad(id, `page is not an https address: ${String(value)}`);
  // GitHub serves anyone's files from its own domain: only the vendor's own organisation counts.
  if (url.hostname === "github.com" && !url.pathname.startsWith("/github/")) return bad(id, `page is not the vendor's: ${url.href}`);
  if (!domains.some((d) => url.hostname === d || url.hostname.endsWith(`.${d}`))) bad(id, `page is not on the vendor's domain: ${url.hostname}`);
}

const file = process.argv[2] ?? at("../catalogue/facts/mcp.json");
const entries = Object.entries(read(file) as Record<string, Record<string, unknown>>);
let servers = 0;
for (const [id, entry] of entries) {
  if (!known.has(id)) bad(id, "not a platform we know");
  for (const key of Object.keys(entry)) if (![...SERVER, "public", "read_on"].includes(key)) bad(id, `unknown field ${key}`);
  if (!/^\d{4}-\d\d-\d\d$/.test(String(entry["read_on"]))) bad(id, "read_on is not a date");
  // An entry is a server, a note on the vendor's ordinary OAuth, or both.
  const server = SERVER.some((key) => key in entry);
  const open = entry["public"] as { kind?: unknown; page?: unknown } | undefined;
  if (!server && !open) bad(id, "says nothing");
  if (open) {
    if (open.kind !== "pkce" && open.kind !== "device") bad(id, "public.kind is not pkce or device");
    page(id, open.page);
  }
  if (!server) continue;
  servers++;
  // A {name} stands for the part of the address that belongs to one account.
  const url = typeof entry["url"] === "string" ? URL.parse(entry["url"].replace(/\{\w+\}/g, "x")) : null;
  if (url?.protocol !== "https:") bad(id, "url is not an https address");
  if (!TRANSPORT.includes(entry["transport"] as string)) bad(id, "transport is not one we use");
  if (!AUTH.includes(entry["auth"] as string)) bad(id, "auth is not oauth, key or none");
  if (!REGISTER.includes(entry["register"] as string)) bad(id, "register is not one we use");
  if (typeof entry["read"] !== "boolean" || typeof entry["write"] !== "boolean") bad(id, "read and write are not both true or false");
  if (typeof entry["note"] !== "string") bad(id, "note is missing");
  page(id, entry["page"]);
}

console.log(`${entries.length} entries, ${servers} with a server, ${problems} problems`);
if (problems) process.exitCode = 1;
