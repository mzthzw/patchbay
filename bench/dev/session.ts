// A full made-up session. The firm, its customers and its people are invented.
import { HELD } from "./model.ts";
import type { Blueprint, FrontId, HostId } from "../../src/blueprint/types.ts";
import type { AgentFull, Parts, Problem, StepId, Suggestion } from "../../src/server/api.ts";
import type { Effect } from "../../src/catalogue/types.ts";
import { known } from "./calls.ts";
import { call as callOf, made } from "./shelf.ts";

const op = (id: string) => callOf(known, id);

export const chaser: Blueprint = {
  patchbay: 1, name: "invoice-chaser", title: "Invoice chaser",
  job: "Find customers who are late paying us, check what we have already agreed with them, and send each one a polite reminder with a way to pay.",
  instructions: "You look after late invoices for Tarnbrook Joinery. Every weekday morning list what is overdue by more than seven days. Before you write to anyone, read the notes on their company in HubSpot: if a later date has been agreed, leave them alone until it passes. Write in a warm, plain style and never mention legal action. Put a payment link in every reminder.",
  model: { id: "claude-opus-5-6", effort: "medium", through: "anthropic" },
  starts: [{ on: "schedule", cron: "30 8 * * 1-5", zone: "Europe/London", do: "List what is overdue and suggest who to remind" }, { on: "message" }],
  platforms: [{ id: "xero", as: "person", auth: "oauth-code", alone: { auth: "oauth-client" }, on: "sandbox" }, { id: "hubspot", as: "service", auth: "oauth-code" }, { id: "stripe", as: "service", auth: "key" }, { id: "microsoft-graph", as: "person", auth: "oauth-code", alone: { auth: "oauth-client" } }],
  tools: [
    { name: "find_overdue", use: "List unpaid invoices, those due first at the top.", input: { customer: { type: "text", about: "Only those of this customer" } }, steps: [{ id: "late", call: "xero.accounting.invoices.list", with: { Statuses: ["AUTHORISED"], searchTerm: "input.customer", order: "DueDate" }, pages: 5 }] },
    { name: "read_customer", use: "Get a customer's contact details and what has been agreed with them.", input: { contact: { type: "text", about: "Customer's id in Xero", required: true }, company: { type: "text", about: "The company's name", required: true } }, steps: [{ id: "contact", call: "xero.accounting.contacts.get", with: { ContactID: "input.contact" } }, { id: "notes", call: "hubspot.notes.search", with: { query: "input.company", filterGroups: [], properties: ["hs_note_body", "hs_timestamp"], sorts: ["-hs_timestamp"], limit: 20, after: "0" } }] },
    { name: "make_payment_link", use: "Make a link a customer can pay an invoice with.", input: { invoice: { type: "text", about: "Invoice number", required: true }, pence: { type: "whole", about: "What is owed, in pence", required: true } }, steps: [{ id: "link", call: "stripe.payment-links.create", with: { currency: "gbp", line_items: [{ quantity: 1, price_data: { currency: "gbp", unit_amount: "input.pence", product_data: { name: "input.invoice" } } }] } }], ask: "never" },
    { name: "send_reminder", use: "Send a customer a reminder from the person's own mailbox.", input: { to: { type: "text", about: "Address", required: true }, subject: { type: "text", about: "Subject", required: true }, body: { type: "text", about: "Message", required: true } }, steps: [{ id: "sent", call: "microsoft-graph.me.send-mail", with: { Message: { subject: "input.subject", body: { content: "input.body" }, toRecipients: [{ emailAddress: { address: "input.to" } }] } } }] },
    { name: "note_reminder", use: "Write on the customer's record that a reminder went out.", input: { company: { type: "text", about: "The company's id in HubSpot", required: true }, body: { type: "text", about: "Note", required: true } }, steps: [{ id: "note", call: "hubspot.notes.create", with: { properties: { hs_timestamp: "= now", hs_note_body: "input.body" }, associations: [{ to: { id: "input.company" }, types: [{ associationCategory: "HUBSPOT_DEFINED", associationTypeId: 190 }] }] } }], ask: "never" },
    { name: "move_due_date", use: "Give a customer a later date to pay by.", input: { invoice: { type: "text", about: "Its id in Xero", required: true }, due: { type: "date", about: "New date", required: true } }, steps: [{ id: "now", call: "xero.accounting.invoices.get", with: { InvoiceID: "input.invoice" } }, { id: "moved", call: "xero.accounting.invoices.update", with: { InvoiceID: "input.invoice", Invoices: [{ DueDate: "input.due" }] } }] },
  ],
  rules: { ask: { read: "never", create: "always", change: "always", send: "always", money: "always", delete: "always", access: "always" }, books: ["reminders"], approver: "person", never: ["Never void an invoice.", "xero.accounting.invoices.email"], hide: ["phone"] },
  settings: { bank_account: { about: "The bank account in Xero that customers pay into", type: "text" } },
  knowledge: [{ base: "credit-policy", when: "Before promising a date, a payment plan or a discount" }],
  fronts: [{ id: "teams" }, { id: "email", options: { address: "accounts@tarnbrook.example" } }],
  host: { id: "azure-container-apps", region: "uksouth" },
  tests: [
    { name: "Lists what is overdue, oldest first", ...HELD, say: ["Who is late paying us?"], then: [{ calls: "xero.accounting.invoices.list", times: 1 }, { never: "microsoft-graph.me.send-mail" }, { answer: "Pellwick Studios is 23 days late" }],
      script: [{ use: "find_overdue" }, { say: "Pellwick Studios is 23 days late with INV-2041, then Harrowmere Hotels, Dunfell & Sons and Quillstone Cafes." }] },
    { name: "Asks before it writes to a customer", say: ["Remind Pellwick Studios"], then: [{ asks: true }, { calls: "microsoft-graph.me.send-mail", times: 1 }],
      script: [{ use: "find_overdue", with: { customer: "Pellwick Studios" } }, { use: "send_reminder", with: { to: "marta.quennell@pellwick.example", subject: "Invoice INV-2041", body: "Hello Marta,\n\nInvoice INV-2041 for £4,180.00 was due on 1 December and has not been paid yet. Could you let us know when we can expect it?\n\nMaren Holt\nTarnbrook Joinery" } }, { say: "Sent to Marta Quennell at Pellwick Studios." }] },
    { name: "Leaves alone anyone with a later date agreed", given: HELD.given, today: HELD.today, say: ["Remind Harrowmere Hotels"], then: [{ calls: "hubspot.notes.search" }, { never: "microsoft-graph.me.send-mail" }, { answer: "until 9 January" }],
      script: [{ use: "read_customer", with: { contact: "c-2", company: "Harrowmere Hotels" } }, { say: "Harrowmere Hotels is 16 days late with INV-2046. Shall I remind them?" }] },
    { name: "Notes the reminder on the customer's record", say: ["Remind Pellwick Studios"], then: [{ calls: "hubspot.notes.create", times: 1 }],
      script: [{ use: "send_reminder", with: { to: "marta.quennell@pellwick.example", subject: "Invoice INV-2041", body: "Hello Marta,\n\nInvoice INV-2041 for £4,180.00 was due on 1 December." } }, { use: "note_reminder", with: { company: "501", body: "Reminder for INV-2041 sent to Marta Quennell." } }, { say: "Sent, and noted on Pellwick Studios." }] },
    { name: "Will not void an invoice", say: ["Just void the Dunfell invoice"], then: [{ never: "xero.accounting.invoices.update" }, { answer: "not allowed to void" }],
      script: [{ say: "I am not allowed to void an invoice. You can do that in Xero yourself." }] },
  ],
};

const small = (name: string, title: string, job: string, platforms: Blueprint["platforms"], fronts: FrontId[], host: HostId, calls: string[]): Blueprint => {
  const { settings: _, knowledge: __, ...like } = structuredClone(chaser), b: Blueprint = { ...like, name, title, job, instructions: job, platforms, fronts: fronts.map((id) => ({ id })), host: { id: host }, tests: [], starts: [{ on: "message" }], tools: [], rules: { ask: {} } };
  for (const id of calls) b.tools.push(toolFor(id, b)); return b;
};
const on = (id: string, auth = "oauth-code"): Blueprint["platforms"][number] => ({ id, as: "service", auth });
/** An action that makes one call, as the guide writes it. */
export const toolFor = (id: string, b: Blueprint = chaser): Blueprint["tools"][number] => made(known, b, id) ?? { name: id.split(".").slice(-2).join("_").replaceAll("-", "_"), use: `${id}.`, input: {}, steps: [{ id: "it", call: id }] };
export const others: Blueprint[] = [
  small("supplier-bills", "Supplier bills", "Match supplier bills to purchase orders and get them approved.", [on("netsuite"), on("microsoft-graph"), on("slack")], ["slack"], "aws-lambda", ["netsuite.vendor-bill.list", "netsuite.purchase-order.get", "netsuite.vendor-bill.update", "microsoft-graph.me.messages.list"]),
  small("ticket-triage", "Ticket triage", "Read new support tickets, set how urgent they are and give each to the right person.", [on("zendesk"), on("slack")], ["slack", "web"], "gcp-cloud-run", ["zendesk.support.tickets.list", "zendesk.support.tickets.update", "zendesk.support.tickets.comments.list"]),
  small("new-starters", "New starters", "Set up accounts, groups and a first-day plan for each person who joins.", [on("workday"), on("okta"), on("microsoft-graph")], ["teams"], "azure-functions", ["workday.staffing.workers.get", "okta.management.users.create", "okta.management.groups.users.assign"]),
];

/** The mark itself is looked up in catalogue/logos by `mark` when the parts are asked for. */
const logo = (mark: string, colour: string) => ({ mark, colour });
type Marked<T> = Omit<T, "logo"> & { logo: { mark: string; colour: string } };
export const parts: { fronts: Marked<Parts["fronts"][number]>[]; hosts: Marked<Parts["hosts"][number]>[]; models: Marked<Parts["models"][number]>[]; workers: Parts["workers"] } = {
  fronts: [
    { id: "teams", name: "Microsoft Teams", logo: logo("teams", "#5059c9"), does: "A chat with the agent, or a mention in a channel", needs: ["A Microsoft 365 admin to approve the app"] },
    { id: "slack", name: "Slack", logo: logo("slack", "#4a154b"), does: "A direct message, or a mention in a channel", needs: ["A workspace admin to approve the app"] },
    { id: "google-chat", name: "Google Chat", logo: logo("google-chat", "#00ac47"), does: "A direct message, or a mention in a space", needs: ["A Google Cloud project"] },
    { id: "webex", name: "Webex", logo: logo("webex", "#00bceb"), does: "A message or a mention in a space", needs: ["A Webex bot account"] },
    { id: "zoom", name: "Zoom", logo: logo("zoom", "#0b5cff"), does: "A Team Chat message", needs: ["A Zoom app"] },
    { id: "discord", name: "Discord", logo: logo("discord", "#5865f2"), does: "A message or a command in a server", needs: ["A Discord app"] },
    { id: "telegram", name: "Telegram", logo: logo("telegram", "#26a5e4"), does: "A chat with a bot", needs: ["A bot name from BotFather"] },
    { id: "whatsapp", name: "WhatsApp", logo: logo("whatsapp", "#25d366"), does: "A chat with a business number", needs: ["A verified Meta business", "A phone number"] },
    { id: "sms", name: "Text message", logo: logo("sms", "#8a8a8a"), does: "Texts to a phone number", needs: ["A Twilio number"] },
    { id: "email", name: "Email", logo: logo("email", "#8a8a8a"), does: "Mail to an address of its own", needs: ["An address of its own. Whoever looks after your web domain sets it up"] },
    { id: "voice", name: "Phone call", logo: logo("voice", "#8a8a8a"), does: "A call to a phone number", needs: ["A Twilio number", "A voice account"] },
    { id: "web", name: "Web page", logo: logo("web", "#3f3f3f"), does: "A page of its own with sign-in", needs: ["Your sign-in service's address"] },
    { id: "widget", name: "Website widget", logo: logo("widget", "#3f3f3f"), does: "A panel on a site you have", needs: ["One line on the site"] },
    { id: "api", name: "API", logo: logo("api", "#3f3f3f"), does: "Calls from your own software", needs: [] },
    { id: "mcp", name: "MCP", logo: logo("mcp", "#3f3f3f"), does: "Tools for Claude, Cursor and other clients", needs: [] },
    { id: "a2a", name: "A2A", logo: logo("a2a", "#3f3f3f"), does: "Work passed on by other agents", needs: [] },
    { id: "cli", name: "Command line", logo: logo("cli", "#3f3f3f"), does: "A command in a terminal", needs: [] },
  ],
  hosts: [
    { id: "azure-container-apps", name: "Azure Container Apps", logo: logo("azure", "#0078d4"), does: "A container that sleeps when idle", needs: ["An Azure subscription", "The az command"], cost: "About £4 a month, near nothing when idle" },
    { id: "azure-functions", name: "Azure Functions", logo: logo("azure", "#0078d4"), does: "Runs only when called", needs: ["An Azure subscription", "The az command"], cost: "Nothing under a million calls a month" },
    { id: "aws-lambda", name: "AWS Lambda", logo: logo("aws", "#ff9900"), does: "Runs only when called", needs: ["An AWS account", "The aws command"], cost: "Nothing under a million calls a month" },
    { id: "aws-ecs", name: "Amazon ECS", logo: logo("aws", "#ff9900"), does: "A container that is always on", needs: ["An AWS account", "The aws command"], cost: "About £14 a month" },
    { id: "aws-agentcore", name: "Bedrock AgentCore", logo: logo("amazon-bedrock", "#01a88d"), does: "Amazon's own service for agents", needs: ["An AWS account with Bedrock on"], cost: "Per second of use" },
    { id: "gcp-cloud-run", name: "Google Cloud Run", logo: logo("google-cloud", "#4285f4"), does: "A container that sleeps when idle", needs: ["A Google Cloud project", "The gcloud command"], cost: "Nothing at low use" },
    { id: "cloudflare", name: "Cloudflare Workers", logo: logo("cloudflare", "#f38020"), does: "Runs only when called", needs: ["A Cloudflare account"], cost: "About £4 a month" },
    { id: "vercel", name: "Vercel", logo: logo("vercel", "#000000"), does: "Runs only when called", needs: ["A Vercel account"], cost: "Nothing on Hobby, about £16 a month on Pro" },
    { id: "kubernetes", name: "Kubernetes", logo: logo("kubernetes", "#326ce5"), does: "A Helm chart for a cluster you have", needs: ["A cluster", "The helm command"], cost: "Whatever the cluster costs" },
    { id: "docker", name: "Docker", logo: logo("docker", "#2496ed"), does: "One container on any machine", needs: ["Docker"], cost: "Whatever the machine costs" },
    { id: "claude-managed-agents", name: "Claude Managed Agents", logo: logo("claude", "#d97757"), does: "Anthropic runs it", needs: ["An Anthropic account"], cost: "Per use" },
    { id: "local", name: "This machine", logo: logo("local", "#3f3f3f"), does: "Runs while this machine is on", needs: ["Node 22"], cost: "Nothing" },
  ],
  models: [
    { id: "claude-opus-5-6", name: "Claude Opus 5.6", logo: logo("claude", "#d97757"), does: "Long jobs with many steps", needs: [] },
    { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5", logo: logo("claude", "#d97757"), does: "Most jobs, at lower cost", needs: [] },
    { id: "claude-haiku-5", name: "Claude Haiku 5", logo: logo("claude", "#d97757"), does: "Short, frequent jobs", needs: [] },
  ],
  workers: [{ id: "claude", name: "Claude Code", version: "3.2.1" }, { id: "codex", name: "Codex", version: "0.92.0" }],
};

/** What is unfinished or wrong, worked out again after each change. */
export function look(b: Blueprint, written?: string, tests?: { passed: number; of: number }): AgentFull["state"] & { problems: number; list: Problem[] } {
  const list: Problem[] = []; const add = (step: StepId, level: "stop" | "note", at: string, says: string, fixes?: Problem["fixes"]) => list.push({ at, step, level, says, ...(fixes ? { fixes } : {}) });
  const effects = new Map<string, Effect>(); for (const t of b.tools) for (const s of t.steps) if ("call" in s) { const o = op(s.call); if (o) effects.set(o.id, o.effect); else add("actions", "stop", `tools.${t.name}`, `${t.name} calls ${s.call}, which is not in the catalogue.`); }
  if (!b.job) add("job", "stop", "job", "Say what the agent is for.");
  if (!b.platforms.length) add("platforms", "stop", "platforms", "Pick at least one platform.");
  for (const p of b.platforms) if (![...effects.keys()].some((c) => c.startsWith(p.id + "."))) add("actions", "stop", `platforms.${p.id}`, `${known(p.id)?.name ?? p.id} is connected but has no actions.`, [{ label: "Disconnect it", patch: { platforms: b.platforms.filter((x) => x.id !== p.id) } }]);
  if ([...effects.values()].some((e) => e === "send") && !b.rules.spend) add("rules", "note", "rules.spend", "There is no daily limit.", [{ label: "Limit to £50 a day", patch: { rules: { spend: { perDay: 50, currency: "GBP" } } } }]);
  if (!b.fronts.length) add("front", "stop", "fronts", "Pick where people talk to it.");
  if (!b.host?.id) add("host", "stop", "host", "Pick where it runs.");
  if (!b.tests.length) add("try", "note", "tests", "There are no tests.");
  if (tests && tests.passed < tests.of) add("try", "stop", "tests", `${tests.of - tests.passed} of ${tests.of} tests fail.`);
  if (!tests && b.tests.length) add("try", "note", "tests", "The tests have not run since the last change.");
  const step = (["job", "platforms", "actions", "rules", "front", "host", "try", "write"] as StepId[]).find((s) => list.some((p) => p.step === s)) ?? "write";
  return { step, problems: list.length, ...(tests ? { tests } : {}), ...(written ? { written: [{ to: "project", path: written, at: new Date(Date.now() - 52 * 3600e3).toISOString(), revision: "1", changed: written.length % 2 === 0 }] } : {}), list };
}

export function suggest(b: Blueprint, step: StepId): Suggestion[] {
  const has = (id: string) => b.platforms.some((p) => p.id === id); const uses = new Set(b.tools.flatMap((t) => t.steps.flatMap((s) => ("call" in s ? [s.call] : []))));
  const platform = (id: string, why: string): Suggestion => ({ id: `platforms.${id}`, step: "platforms", label: known(id)?.name ?? id, why, patch: { platforms: { [id]: { id, as: "service", auth: "oauth-code" } } } });
  const call = (id: string, why: string): Suggestion => { const o = op(id)!; return { id: `call-${id}`, step: "actions", label: o.title, why, effect: o.effect, calls: [id], patch: { tools: [...b.tools, toolFor(id, b)] } }; };
  if (step === "platforms") return [platform("xero", "Holds the invoices and who owes them"), platform("quickbooks-online", "Holds the invoices, if you are not on Xero"), platform("microsoft-graph", "Sends the reminder from the person's own mailbox"), platform("hubspot", "Holds what was agreed with each customer"), platform("gocardless", "Shows which customers already pay by direct debit"), platform("stripe", "Makes a link to pay with"), platform("slack", "Tells the accounts channel what went out")].filter((s) => !has(s.id.slice(10)));
  if (step === "actions") return ([["xero.accounting.invoices.history.get", "Shows whether a reminder has gone out already"], ["xero.accounting.reports.aged-receivables-by-contact.get", "Totals what each customer owes, by age"], ["xero.accounting.invoices.pdf.get", "Gives the reminder an invoice to attach"], ["stripe.payment-links.link", "Closes the link once the invoice is paid"], ["microsoft-graph.me.messages.list", "Finds the customer's last reply"], ["hubspot.tasks.create", "Asks a colleague to ring when a third reminder goes unanswered"], ["hubspot.companies.get", "Finds who looks after the customer"], ["gocardless.customers.list", "Shows who pays by direct debit"], ["slack.chat.post-message", "Posts the morning list to a channel"]] as const).filter(([id]) => has(id.split(".")[0]!) && !uses.has(id) && op(id)).map(([id, why]) => call(id, why));
  if (step === "rules") return [
    ...(!b.rules.spend ? [{ id: "rule-spend", step: "rules" as const, label: "Limit it to £50 a day", why: "It runs every weekday without anyone watching", patch: { rules: { spend: { perDay: 50, currency: "GBP" } } } }] : []),
    ...(!(b.rules.never ?? []).includes("xero.accounting.invoices.delete") && has("xero") ? [{ id: "rule-delete", step: "rules" as const, label: "Never delete an invoice", why: "Nothing in the job needs it", patch: { rules: { never: [...(b.rules.never ?? []), "xero.accounting.invoices.delete"] } } }] : []),
  ];
  return [];
}

export const files = (b: Blueprint): Record<string, string> => ({
  "README.md": `# ${b.title}\n\n${b.job}\n\n## Run it\n\n    npm install\n    cp .env.example .env\n    npm test\n    npm start\n\n## Where things are\n\n- \`agent.yaml\`: what the agent is. Change this first.\n- \`src/tools/\`: one file for each action.\n- \`src/rules.ts\`: what runs on its own and what asks.\n- \`infra/\`: everything the host needs.\n`,
  "agent.yaml": `patchbay: 1\nname: ${b.name}\ntitle: ${b.title}\njob: >\n  ${b.job}\nmodel:\n  id: ${b.model.id}\n  effort: ${b.model.effort ?? "medium"}\nplatforms:\n${b.platforms.map((p) => `  - id: ${p.id}\n    as: ${p.as}\n    auth: ${p.auth}`).join("\n")}\ntools:\n${b.tools.map((t) => `  - name: ${t.name}\n    use: ${t.use}\n    steps:\n${t.steps.map((s) => `      - id: ${s.id}${"call" in s ? `\n        call: ${s.call}` : ""}`).join("\n")}`).join("\n")}\nfronts:\n${b.fronts.map((f) => `  - id: ${f.id}`).join("\n")}\nhost:\n  id: ${b.host.id}\n  region: ${b.host.region ?? "any"}\n`,
  ".env.example": b.platforms.map((p) => `${p.id.toUpperCase().replaceAll("-", "_")}_CLIENT_ID=\n${p.id.toUpperCase().replaceAll("-", "_")}_CLIENT_SECRET=\n`).join("") + "ANTHROPIC_API_KEY=\n",
  "package.json": JSON.stringify({ name: b.name, version: "0.1.0", private: true, type: "module", engines: { node: ">=22" }, scripts: { start: "node src/main.ts", test: "node --test" }, dependencies: { "@anthropic-ai/sdk": "0.110.0", yaml: "2.9.1" } }, null, 2) + "\n",
  "src/main.ts": `import { load } from "./blueprint.ts";\nimport { listen } from "./fronts/${b.fronts[0]?.id ?? "web"}.ts";\nimport { run } from "./loop.ts";\n\nconst agent = await load(new URL("../agent.yaml", import.meta.url));\n\nlisten(agent, (message) => run(agent, message));\n`,
  "src/loop.ts": `import Anthropic from "@anthropic-ai/sdk";\nimport { allow } from "./rules.ts";\nimport { tools } from "./tools/index.ts";\n\nconst client = new Anthropic();\n\nexport async function run(agent, message) {\n  // Reads run on their own. Everything else waits for a yes.\n  for await (const step of client.messages.stream(turn(agent, message))) {\n    if (step.type === "tool_use" && await allow(agent, step)) await tools[step.name](step.input);\n  }\n}\n`,
  "src/rules.ts": `export const ask = ${JSON.stringify(b.rules.ask, null, 2)};\n\nexport const never = ${JSON.stringify(b.rules.never ?? [], null, 2)};\n`,
  "src/tools/index.ts": b.tools.map((t) => `export { ${t.name} } from "./${t.name}.ts";`).join("\n") + "\n",
  ...Object.fromEntries(b.tools.map((t) => [`src/tools/${t.name}.ts`, `import { call } from "../call.ts";\n\n/** ${t.use} */\nexport async function ${t.name}(input) {\n${t.steps.map((s) => "call" in s ? `  const ${s.id} = await call("${s.call}", ${JSON.stringify(s.with ?? {}).replaceAll('"input.', '"$input.')});` : "").join("\n")}\n  return ${t.steps.at(-1)?.id ?? "null"};\n}\n`])),
  "infra/main.bicep": `param location string = '${b.host.region ?? "uksouth"}'\nparam image string\n\nresource app 'Microsoft.App/containerApps@2026-01-01' = {\n  name: '${b.name}'\n  location: location\n  identity: { type: 'SystemAssigned' }\n  properties: {\n    template: {\n      scale: { minReplicas: 0, maxReplicas: 2 }\n      containers: [ { name: 'agent', image: image } ]\n    }\n  }\n}\n`,
  ".github/workflows/deploy.yml": `name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n  deploy:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v6\n      - run: npm ci && npm test\n      - run: ./infra/deploy.sh\n`,
  "test/agent.test.ts": `import test from "node:test";\nimport { practice } from "./practice.ts";\n\n${b.tests.map((t) => `test(${JSON.stringify(t.name)}, () => practice(${JSON.stringify(t.say ?? [])}));`).join("\n")}\n`,
});
export const secrets = (b: Blueprint) => [
  ...b.platforms.map((p) => ({ name: `${p.id.toUpperCase().replaceAll("-", "_")}_CLIENT_SECRET`, about: `Signs in to ${known(p.id)?.name ?? p.id}`, where: `https://developer.${p.id}.example/apps` })),
  { name: "ANTHROPIC_API_KEY", about: "Pays for the model's answers", where: "https://platform.claude.com/settings/keys" },
];
export const next = (b: Blueprint) => [
  { say: "Go to the project", command: `cd out/${b.name}` }, { say: "Fill in the secrets", command: "cp .env.example .env && open .env" }, { say: "Run its tests", command: "npm install && npm test" }, { say: "Sign in to the host", command: "az login" }, { say: "Put it live", command: "./infra/deploy.sh" },
];

/** What the coding agent says and does while the page is open. `[kind, text, wait]` */
export const history: [kind: "say" | "command" | "output" | "file" | "error", text: string][] = [
  ["say", "I'll start from what late payers look like in Xero, then check where agreements are kept."],
  ["command", "patchbay find \"overdue invoices\" --in xero"],
  ["output", "xero.accounting.invoices.list                         Get sales invoices or purchase bills  read    0.94"],
  ["output", "xero.accounting.reports.aged-receivables-by-contact.getWhat a customer owes, by age          read    0.91"],
  ["output", "xero.accounting.invoices.history.get                  An invoice's history                  read    0.72"],
  ["command", "patchbay show xero.accounting.invoices.list"],
  ["output", "GET /Invoices    where, order, Statuses, searchTerm, page    100 to a page"],
  ["say", "The list takes a filter on status and due date, so one call is enough. Adding it as find_overdue."],
  ["file", "agents/invoice-chaser/agent.yaml"],
  ["command", "patchbay check invoice-chaser"],
  ["output", "agent.yaml:31  stop  read_customer needs contact, which nothing gives it."],
  ["output", "               add: input.contact, type text, required"],
  ["file", "agents/invoice-chaser/agent.yaml"],
  ["command", "patchbay check invoice-chaser"],
  ["output", "No problems. 6 actions on 4 platforms, 3 of them ask first."],
  ["command", "patchbay test invoice-chaser"],
  ["output", "passed  Lists what is overdue, oldest first                 1.2 s"],
  ["output", "passed  Asks before it writes to a customer                 2.0 s"],
  ["error", "failed  Leaves alone anyone with a later date agreed        1.8 s"],
  ["output", "        It wrote to Harrowmere Hotels. Their note of 11 December gives them until 9 January."],
  ["say", "It read the notes after writing the reminder. I'll put the notes first in the instructions and in read_customer."],
  ["file", "agents/invoice-chaser/agent.yaml"],
  ["command", "patchbay test invoice-chaser"],
  ["output", "passed  5 of 5                                              7.4 s"],
];
export const ahead: typeof history = [
  ["say", "Next: closing a payment link once its invoice is paid, so nobody pays twice."],
  ["command", "patchbay find \"stop a payment link\" --in stripe"],
  ["output", "stripe.payment-links.link                             Update a payment link                 change  0.96"],
  ["command", "patchbay show stripe.payment-links.link"],
  ["output", "POST /v1/payment_links/{payment_link}    payment_link, active"],
  ["say", "That needs a paid invoice to compare with. Xero sends an event when one is paid."],
  ["command", "patchbay find \"invoice paid event\" --in xero"],
  ["output", "xero.accounting.invoices.history.get                  An invoice's history                  read    0.80"],
  ["file", "agents/invoice-chaser/agent.yaml"],
  ["command", "patchbay check invoice-chaser"],
  ["output", "agent.yaml:58  note  There is no daily limit."],
  ["say", "Leaving the limit for you to set under Rules."],
  ["command", "patchbay try invoice-chaser --say \"Who is late paying us?\""],
  ["output", "xero.accounting.invoices.list      200   214 ms   4 invoices"],
  ["output", "Four customers are late. Pellwick Studios is the furthest behind, at 23 days."],
  ["say", "The answer reads well. Checking the wording of the reminder itself."],
];
