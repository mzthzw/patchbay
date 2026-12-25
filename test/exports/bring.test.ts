// Files from n8n and Make, as those tools write them, made into the beginning of an agent. Every company, person, id and key in
// them is invented. The page's own steps are taken against the real server: bring the file, make the agent, put the patch in.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, test } from "node:test";
import { check } from "../../src/blueprint/check.ts";
import { patched } from "../../src/blueprint/file.ts";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { bring } from "../../src/exports/bring/index.ts";
import { appOf, callAt, callFor } from "../../src/exports/bring/match.ts";
import { address, meant, shown } from "../../src/exports/bring/seen.ts";
import { serve, type Running } from "../../src/server/start.ts";
import { repo } from "../help/repo.ts";

const open: Running[] = []; after(async () => { for (const s of open) await s.close(); });
const shelf = shelfAt(join(import.meta.dirname, "../.."));
const known = { shelf, events: (p: string) => (p === "stripe" ? [{ id: "invoice.paid" }] : []) }, take = (name: string, file: unknown) => bring(name, typeof file === "string" ? file : JSON.stringify(file), known);
const EMPTY = { patchbay: 1, name: "x", title: "X", job: "", instructions: "", model: { id: "claude-opus-5-6", through: "anthropic" }, starts: [{ on: "message" }], platforms: [], tools: [], rules: { ask: {} }, fronts: [{ id: "web" }], host: { id: "docker" }, tests: [] };
const stops = (patch: unknown) => check(patched(EMPTY, patch) as Blueprint, shelf).filter((p) => p.level === "stop").map((p) => `${p.at}: ${p.says}`);
const node = (name: string, type: string, parameters: object, more: object = {}) => ({ id: "0b7c1e52-3f1d-4c55-9a01-7d2f5b8e6a11", name, type: type.includes("/") ? type : `n8n-nodes-base.${type}`, typeVersion: 1, position: [0, 0], parameters, ...more });
const to = (...names: string[]) => names.map((n) => ({ node: n, type: "main", index: 0 }));

const KEY = "kd83hf7Qm2Lx90ZpTr44", HOOK = "5f0c7a1e-88b2-4d0e-9a53-2c1fd0a7be10";
const ORDERS = {
  name: "Overdue invoices to Slack", active: true, meta: { instanceId: "9f2d7c51ab340e8866d1f0b2c94e75a3" }, settings: { executionOrder: "v1", timezone: "Europe/London" },
  nodes: [
    node("Every weekday", "scheduleTrigger", { rule: { interval: [{ field: "cronExpression", expression: "0 30 8 * * 1-5" }] } }, { typeVersion: 1.2 }),
    node("Get invoices", "httpRequest", { url: "=https://api.xero.com/api.xro/2.0/Invoices?where=Status&key=abc123", sendHeaders: true, headerParameters: { parameters: [{ name: "X-Api-Key", value: KEY }] } }, { typeVersion: 4.2, credentials: { xeroOAuth2Api: { id: "Zq81LmPx03", name: "Tamsin at Northwind Joinery (tamsin@northwind-joinery.example)" } } }),
    node("Is it late?", "if", { conditions: { combinator: "and", conditions: [{ leftValue: "={{ $json.AmountDue }}", rightValue: 500, operator: { type: "number", operation: "gt" } }, { leftValue: "={{ $json.Status }}", rightValue: "PAID", operator: { type: "string", operation: "notEquals" } }] } }, { typeVersion: 2.2 }),
    node("Tell credit control", "slack", { select: "channel", channelId: { __rl: true, value: "C0ABCDE12", mode: "list", cachedResultName: "credit-control" }, text: "={{ $('Get invoices').item.json.Contact.Name }} still owes {{ $json.AmountDue }}", otherOptions: {} }, { typeVersion: 2.3, webhookId: HOOK, credentials: { slackApi: { id: "77", name: "Slack 77" } } }),
    node("Note it", "googleSheets", { operation: "append", documentId: { __rl: true, value: "1AbCdEfG", mode: "list", cachedResultName: "Chasing" }, sheetName: { __rl: true, value: 0, mode: "list", cachedResultName: "Log" }, columns: {} }, { typeVersion: 4.5 }),
    node("Work out the days", "code", { jsCode: "process.exit(1); return items;" }), node("Old step", "gmail", {}, { disabled: true }), node("Why", "stickyNote", { content: "Runs at 8.30" }),
  ],
  connections: { "Every weekday": { main: [to("Get invoices")] }, "Get invoices": { main: [to("Is it late?")] }, "Is it late?": { main: [to("Work out the days"), []] }, "Work out the days": { main: [to("Tell credit control")] }, "Tell credit control": { main: [to("Note it")] } },
};

test("an n8n workflow: its start, its steps in order, the calls that are sure, and what was left", () => {
  const b = take("Overdue.json", ORDERS), p = b.patch; assert.equal(b.from, "n8n"); assert.equal(b.name, "Overdue invoices to Slack"); assert.equal(b.steps, 7, "notes are no steps"); assert.deepEqual(b.platforms, ["xero", "slack", "google-sheets"]);
  assert.deepEqual(p.starts, [{ on: "schedule", cron: "30 8 * * 1-5", zone: "Europe/London", do: "Do the work from its first step" }]);
  assert.deepEqual(p.tools!.map((t) => (t.steps[0] as { call: string }).call).sort(), ["google-sheets.spreadsheets.values.append", "slack.chat.post-message", "xero.invoices.list"].map((c) => shelf.get(c)!.id).sort());
  assert.match(p.instructions!, /2\. Is it late\?: see whether the amount due is over 500 and the status is not “PAID”\. If yes, go to step 3\. If no, it is done\./);
  assert.match(p.instructions!, /Tell credit control: post message in Slack \(channel: credit-control; text: \[the contact name from “Get invoices”\] still owes \[the amount due\]\)\. Use \w+\./);
  assert(b.left.some((l) => /“Work out the days” is code/.test(l))); assert(b.left.some((l) => /“Old step” was switched off/.test(l))); assert(b.left.some((l) => /A note on the canvas was not brought/.test(l))); assert.equal(b.left[0], "A key or password stands openly in “Get invoices”. It was not kept here. Whoever has the file has it too: make a new one.");
  // Whatever writes to a platform waits for a yes, as in any new agent.
  assert.equal(p.rules!.ask.send, "always"); assert.deepEqual(stops(p), []);
});
test("no key, login, id of a login or address that is a secret goes on", () => {
  const all = JSON.stringify([take("a.json", ORDERS), take("b.json", MAKE), take("c.json", { nodes: [node("Post", "httpRequest", { method: "POST", url: "https://hooks.slack.com/services/T0AAAAAAA/B0BBBBBBB/zzTop8Hq2LmN4rXw" }), node("Say", "set", { assignments: { assignments: [{ name: "api_key", value: "hunter-two-22" }, { name: "note", value: "use hunter-two-22 or Bearer abcdefghijklmnop1234" }, { name: "long", value: `={{ ${"concat($json.a, ".repeat(7)} 'Wq7Rt5Yu9Io2Pa4Sd' }}` }, { name: "password", value: "Wq7Rt5Yu9Io2Pa4Sd" }] } })], connections: { Post: { main: [to("Say")] } } })]);
  for (const bad of [KEY, HOOK, "Zq81LmPx03", "tamsin@", "9f2d7c51ab34", "key=abc123", "C0ABCDE12", "zzTop8Hq2LmN4rXw", "hunter-two-22", "abcdefghijklmnop1234", "4417203", "petra@", "991155", "s3cr3t-Pa55", "process.exit", "Wq7Rt"]) assert(!all.includes(bad), `${bad} is in the answer`);
});

test("what was left is said once for a step, keys first, and by the names of the pages", () => {
  const key = (value: string) => ({ url: "https://stock.example/x", sendHeaders: true, headerParameters: { parameters: [{ name: "X-Key", value }] } });
  const b = take("labels.json", { name: "Labels", nodes: [node("When asked", "manualTrigger", {}), node("Old warehouse", "httpRequest", key("wh91Kx7PqZ42mmTr")), node("New warehouse", "httpRequest", key("={{ $env.WAREHOUSE }}")), node("Print label", "n8n-nodes-labels.labelprinter", {})],
    connections: { "When asked": { main: [to("Old warehouse")] }, "Old warehouse": { main: [to("New warehouse")] }, "New warehouse": { main: [to("Print label")] } } });
  assert.match(b.left[0]!, /^A key or password stands openly in “Old warehouse”\./); assert.equal(b.left.filter((l) => l.includes("Print label")).length, 1, b.left.join("\n")); assert(!JSON.stringify(b).includes("wh91Kx7PqZ42mmTr"));
  const m = take("m.json", MAKE), all = [...b.left, ...m.left]; assert.match(m.left[0]!, /stands? openly in “/); assert(!all.some((l) => /(Starts|Flows|Tools|Model) page/.test(l)), all.join("\n"));
});

test("an agent in n8n keeps what it was told, its model, its tools and where people are", () => {
  const b = take("desk.json", { name: "Service desk", connections: {
    "Slack Trigger": { main: [to("Desk")] }, Model: { ai_languageModel: [[{ node: "Desk", type: "ai_languageModel", index: 0 }]] }, "Find ticket": { ai_tool: [[{ node: "Desk", type: "ai_tool", index: 0 }]] }, Diary: { ai_tool: [[{ node: "Desk", type: "ai_tool", index: 0 }]] }, Memory: { ai_memory: [[{ node: "Desk", type: "ai_memory", index: 0 }]] } }, nodes: [
    node("Slack Trigger", "slackTrigger", { trigger: ["app_mention"] }), node("Desk", "@n8n/n8n-nodes-langchain.agent", { promptType: "define", text: "={{ $json.text }}", options: { systemMessage: "=You answer for the service desk of Harrowgate Lifts.\nToday is {{ $now.toISODate() }}. Never give {anyone} a refund." } }, { typeVersion: 1.7 }),
    node("Model", "@n8n/n8n-nodes-langchain.lmChatAnthropic", { model: { __rl: true, value: "claude-sonnet-4-5", mode: "list" } }), node("Memory", "@n8n/n8n-nodes-langchain.memoryBufferWindow", {}),
    node("Find ticket", "zendeskTool", { operation: "get", id: "={{ $fromAI('ticket_id', 'The number', 'string') }}" }), node("Diary", "googleCalendarTool", { operation: "getAll", toolDescription: "Look up who is on duty" })] });
  assert.deepEqual(b.patch.starts, [{ on: "message" }]); assert.deepEqual(b.patch.fronts, [{ id: "slack" }]); assert.equal(b.patch.model?.id, "claude-sonnet-5-6"); assert.deepEqual(b.platforms, ["zendesk", "google-calendar"]);
  assert.match(b.patch.instructions!, /^You answer for the service desk of Harrowgate Lifts\.\nToday is \[today's date\]\. Never give \(anyone\) a refund\.\n\nUse as needed:\n- Find ticket: get ticket in Zendesk\. Use \w+\.\n- Diary: .*Look up who is on duty\. Use \w+\.$/);
  assert.equal(b.patch.platforms![0]!.as, "person", "each person signs in as themselves"); assert.deepEqual(stops(b.patch), []); assert.match(b.patch.job!, /^You answer for/);
});
test("a wait and a yes become a flow", () => {
  const b = take("refund.json", { name: "Refund requests", nodes: [node("Asked", "webhook", { path: HOOK, httpMethod: "POST" }, { webhookId: HOOK }), node("Look it up", "stripe", { resource: "charge", operation: "get", chargeId: "=1" }), node("May we?", "slack", { operation: "sendAndWait", message: "Refund this one?" }), node("Leave it a day", "wait", { amount: 1, unit: "days" }), node("Write", "gmail", { sendTo: "={{ $json.email }}", subject: "Your refund", message: "It is on its way." })],
    connections: { Asked: { main: [to("Look it up")] }, "Look it up": { main: [to("May we?")] }, "May we?": { main: [to("Leave it a day")] }, "Leave it a day": { main: [to("Write")] } } });
  const [f] = b.patch.flows!; assert.deepEqual(f!.steps.map((s) => Object.keys(s).find((k) => ["think", "ask", "wait", "stop"].includes(k))), ["think", "ask", "wait", "think", "stop"]); assert.deepEqual((f!.steps[2] as { wait: object }).wait, { for: "1 day" });
  assert.deepEqual((b.patch.starts![0] as { path: string }).path, "/asked"); assert(b.left.some((l) => /address of its own here/.test(l))); assert.deepEqual(stops(b.patch), []);
});

const mod = (id: number, module: string, mapper: object, more: object = {}) => ({ id, module, version: 1, parameters: {}, mapper, metadata: { designer: { x: id * 300, y: 0 } }, ...more });
const MAKE = { name: "Orders to the workshop", metadata: { version: 1, instant: true, scenario: { roundtrips: 1 } }, flow: [
  mod(1, "gateway:CustomWebHook", {}, { parameters: { hook: 991155, maxResults: 1 }, metadata: { designer: { x: 0, y: 0, name: "New order" }, restore: { parameters: { hook: { label: "orders hook 991155" } } } } }),
  mod(2, "google-sheets:addRow", { mode: "select", values: { 0: "{{1.order.number}}", 1: "{{1.email}}" }, sheetId: "Orders", spreadsheetId: "/1AbC" }, { parameters: { __IMTCONN__: 4417203 }, metadata: { designer: { x: 1, y: 0 }, restore: { expect: { sheetId: { label: "Orders" }, mode: { label: "Select from the list" } }, parameters: { __IMTCONN__: { label: "Petra (petra@marlowe-tiles.example)", data: { connection: "google" } } } } } }),
  mod(3, "builtin:BasicRouter", null as never, { routes: [
    { flow: [mod(4, "slack:CreateMessage", { channel: "C09", text: "Big order {{1.order.number}} for {{formatDate(1.due; \"DD/MM\")}}" }, { filter: { name: "Big", conditions: [[{ a: "{{1.total}}", b: "1000", o: "number:greater" }]] } }), mod(5, "util:FunctionSleep", { duration: 120 }), mod(6, "google-email:ActionSendEmail", { to: ["{{1.email}}"], subject: "We have it", html: "<p>Thank you</p>" })] },
    { flow: [mod(7, "http:ActionSendData", { url: "https://api.stripe.com/v1/customers?key=s3cr3t-Pa55", method: "get", headers: [{ name: "Authorization", value: "Bearer s3cr3t-Pa55" }] }, { filter: { conditions: [[{ a: "{{1.total}}", b: "1000", o: "number:lessorequal" }]] }, onerror: [mod(8, "builtin:Break", { retry: true })] }), mod(9, "tilemaker:cutSample", {})] }] })] };
test("a Make scenario: routes with their conditions, modules by their names, and the same answer in its other wrappings", () => {
  const b = take("orders.json", MAKE); assert.equal(b.from, "Make"); assert.equal(b.name, "Orders to the workshop"); assert.equal(b.steps, 8); assert.deepEqual(b.platforms, ["google-sheets", "slack", "gmail", "stripe"]);
  assert.deepEqual(b.patch.starts, [{ on: "webhook", path: "/new-order", do: "Do the work from its first step" }]);
  assert.match(b.patch.instructions!, /1\. Add row in Google Sheets \(sheet: Orders\)\. Use \w+\.\n2\. Router: go each of these ways whose condition holds\. If the total from “New order” is over 1000, go to step 3\. If the total from “New order” is at most 1000, go to step 6\./);
  assert.match(b.patch.instructions!, /Big order \[the order number from “New order”\] for \[worked out: formatDate\(1\.due; "DD\/MM"\)\]/); assert.match(b.patch.instructions!, /Request to api\.stripe\.com/);
  assert.deepEqual(b.patch.tools!.map((t) => (t.steps[0] as { call: string }).call), ["google-sheets.spreadsheets.values.append", "slack.chat.post-message", "gmail.users.messages.send", "stripe.customers.list"]);
  assert(b.left.some((l) => /Tilemaker is not in the catalogue/.test(l))); assert(b.left.some((l) => /had its own way on when it fails/.test(l))); assert(b.left.some((l) => /It waits in “Wait 2 minutes|It waits in/.test(l))); assert.deepEqual(stops(b.patch), []);
  assert.deepEqual(take("orders.json", { response: { blueprint: MAKE } }).patch, b.patch);
});

test("a broken file, one of another kind and an empty one are refused in plain words", () => {
  const whole = JSON.stringify(ORDERS); assert.throws(() => take("Cut off.json", whole.slice(0, 900)), { name: "Unread", message: /“Cut off” cannot be read: it breaks off or is not JSON/ });
  for (const other of [{ hello: 1 }, [1, 2], "null", { flow: "x" }, { flow: [{ no: 1 }] }]) assert.throws(() => take("Other.json", other), { name: "Unread" });
  assert.throws(() => take("None.json", { nodes: [] }), { message: "There is no step in “None”." }); assert.throws(() => take("Two.json", [ORDERS, ORDERS]), { message: /holds 2 workflows/ }); assert.equal(take("One.json", [ORDERS]).steps, 7);
});
test("a file made to do harm does none", () => {
  const odd = take("odd.json", `{"name":"{{evil}}","nodes":[{"name":"__proto__","type":"n8n-nodes-base.set","parameters":{"__proto__":{"x":1}}},{"name":"constructor","type":"n8n-nodes-base.constructor","parameters":null},{"name":"toString","type":"hasOwnProperty","parameters":7},{"name":5},null],"connections":{"__proto__":{"main":[[{"node":"constructor"}]]},"constructor":{"main":[[{"node":"__proto__"}],null,[null]]}}}`);
  assert.equal(odd.steps, 3); assert.equal(({} as { x?: number }).x, undefined); assert.equal(odd.name, "evil");
  const deep = (n: number) => `${'{"flow":[{"id":1,"module":"builtin:BasicRouter","routes":['.repeat(n)}${"]}]}".repeat(n)}`; assert.equal(take("deep.json", deep(30)).steps, 30); assert.throws(() => take("deep.json", deep(60)), /^Unread: “deep” is nested deeper/);
  try { take("deeper.json", deep(200_000)); } catch (e) { assert.equal((e as Error).name, "Unread"); }
  const loop = take("loop.json", { nodes: Array.from({ length: 400 }, (_, i) => node(`n${i}`, "noOp", {})), connections: Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`n${i}`, { main: [to(...Array.from({ length: 20 }, (_, k) => `n${(i + k) % 400}`))] }])) }); assert.equal(loop.steps, 400);
  const t0 = performance.now(); take("long.json", { nodes: [node("a", "set", { assignments: { assignments: [{ name: "x", value: `={{ ${"$json.".repeat(20_000)}` }, { name: "y", value: "{{".repeat(40_000) }, { name: "z", value: "a.".repeat(40_000) }] } }), node("b", "gmail", { message: "<".repeat(100_000) })], connections: {} }); assert(performance.now() - t0 < 4000);
});

test("a file too long is refused at once and in plain words, not read in part", () => {
  const n8n = (n: number) => ({ nodes: Array.from({ length: n }, (_, i) => node(`Tell ${i}`, "httpRequest", { method: "POST", url: "https://slack.com/api/chat.postMessage", jsonBody: "x" })), connections: {} });
  const make = (n: number) => ({ name: "Long", metadata: {}, flow: Array.from({ length: n }, (_, i) => ({ id: i + 1, module: "http:ActionSendData", version: 3, mapper: { url: "https://slack.com/api/chat.postMessage", method: "post" } })) });
  for (const file of [n8n, make]) {
    assert.equal(take("whole.json", file(500)).steps, 500);
    assert.throws(() => take("long.json", file(501)), { name: "Unread", message: "“long” has more than 500 steps, which is more than one agent should do. Take it apart in the tool it is from, and bring one part." });
  }
  const t0 = performance.now(); assert.throws(() => take("long.json", make(20_000)), /more than 500 steps/); assert(performance.now() - t0 < 15_000);
  assert.throws(() => take("wide.json", `{"nodes":[],"x":"${"a".repeat(8_500_000)}"}`), /“wide” is over 8 MB/);
});

test("what an expression stands for, and which call an address is", () => {
  const is = (e: string, w: string | undefined, of?: (id: string) => string) => assert.equal(meant(e, of), w, e);
  is("$json.customer.email", "the customer email"); is('$json["Order Number"]', "the order number"); is("$node['Get it'].json.id", "the id from “Get it”"); is("$('A b').first().json.x.toLowerCase()", "the x from “A b”"); is("$json.items.map(x => x.a)", undefined); is("$now.toISO()", "today's date"); is("3.`Order ID`", "the order id from “Three”", () => "Three"); is("add(1.a; 2)", undefined, () => "One");
  assert.deepEqual(callAt(shelf, "GET", address("=https://api.stripe.com/v1/customers/{{ $json.id }}?expand=x")), { platform: "stripe", call: "stripe.customers.get" }); assert.equal(callAt(shelf, "GET", "https://unknown.example/v1/customers"), undefined);
  assert.equal(shown("https://hook.eu1.make.com/k79frh2qdwix26jcj48edrt"), "https://hook.eu1.make.com/…"); assert.equal(shown("https://api.example.com/v1/projects/a8f3k2m9x7q1w5z0/runs"), "https://api.example.com/v1/projects/…/runs"); assert.equal(address("https://ada:pw12345@example.com/x?key=1#y"), "https://example.com/x");
  assert.equal(appOf(shelf, "googleSheets")?.platform, "google-sheets"); assert.equal(appOf(shelf, "microsoftOutlook")?.platform, "microsoft-graph"); assert.equal(appOf(shelf, "googleBusinessNothing"), undefined);
  const slack = appOf(shelf, "slack")!; assert.equal(callFor(shelf, slack, { verb: "post", record: "message" }), "slack.chat.post-message"); assert.equal(callFor(shelf, slack, { verb: "fly", record: "message" }), undefined);
});

test("New agent's own way: the file over HTTP, an agent made, the patch put in", async () => {
  const r = await repo({ "page/index.html": "<!doctype html>" }), s = await serve(r.shop, { port: 0, page: join(r.root, "page"), talk: false, watch: false }); open.push(s);
  const ask = async (method: string, path: string, body: unknown, more: Record<string, string> = {}) => { const a = await fetch(`http://localhost:${s.port}${path}`, { method, headers: { cookie: `patchbay-${s.port}=${s.key}`, "content-type": "application/json", ...more }, body: JSON.stringify(body) }); return { status: a.status, json: (await a.json()) as any }; };
  for (const [file, was] of [["Orders.json", MAKE], ["Overdue.json", ORDERS]] as const) {
    const got = await ask("POST", "/api/new/automation", { name: file, text: JSON.stringify(was) }); assert.equal(got.status, 200, JSON.stringify(got.json)); assert.deepEqual(Object.keys(got.json).sort(), ["from", "id", "left", "name", "patch", "platforms", "steps"]);
    const made = await ask("POST", "/api/agents", { job: got.json.name }); assert(made.status < 300, JSON.stringify(made.json));
    const name = made.json.blueprint.name, kept = await ask("PATCH", `/api/agents/${name}`, { ...got.json.patch, title: got.json.name }, { "if-match": made.json.revision }); assert.equal(kept.status, 200, JSON.stringify(kept.json).slice(0, 600));
    const text = readFileSync(join(r.root, `agents/${name}/agent.yaml`), "utf8"); assert.match(text, /append/); assert(!text.includes("s3cr3t")); assert(!text.includes(KEY));
  }
  const bad = await ask("POST", "/api/new/automation", { name: "Broken.json", text: '{"nodes":[{' }); assert.equal(bad.status, 422); assert.match(bad.json.error, /^“Broken” cannot be read/); assert.equal((await ask("POST", "/api/new/automation", {})).status, 422);
  // Longer than most addresses take: a file with a picture in it.
  const big = await ask("POST", "/api/new/automation", { name: "Big.json", text: JSON.stringify({ ...ORDERS, pinData: { x: "a ".repeat(2_000_000) } }) }); assert.equal(big.status, 200, JSON.stringify(big.json).slice(0, 300));
});
