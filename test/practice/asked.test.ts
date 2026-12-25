// What is asked of a made-up platform is answered as the real one would, or it is said that it cannot be.
import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import { shelfAt } from "../../src/blueprint/shelf.ts";
import { PracticePlatform, TOKEN } from "../../src/practice/platform.ts";
import { signed } from "../../src/runtime/signed.ts";
import { answer, blanksOf, build } from "../../src/runtime/wire.ts";

const shelf = shelfAt(join(import.meta.dirname, "../.."));
/** One platform with some records, and a way to call it as the runtime does. */
function on(id: string, calls: string[], given: Record<string, unknown[]>) {
  const platform = shelf.platform(id)!, p = new PracticePlatform({ platform, operations: calls.map((c) => shelf.get(`${id}.${c}`) ?? assert.fail(`no ${id}.${c}`)), facts: shelf.facts(id), today: "2026-06-15", seed: "asked", me: { name: "Ada Quill", email: "ada@quillhouse.example" } });
  for (const [kind, list] of Object.entries(given)) p.give(kind, list);
  return async (call: string, input: Record<string, unknown> = {}) => {
    const op = shelf.get(`${id}.${call}`)!, where = Object.fromEntries(blanksOf(op, platform).map((n) => [n, "quillhouse"]));
    const got = await p.send(signed(build(op, platform, input, { where, always: (shelf.facts(id)?.always ?? []).filter((a) => a.in !== "path").map((a) => ({ in: a.in, name: a.name, value: "1" })) }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN }), op);
    return { status: got.status, headers: got.headers, body: got.body ? JSON.parse(got.body) : undefined };
  };
}

test("Xero finds the bills of a supplier by its id, and none of another's", async () => {
  const bill = (n: string, who: string, Status: string) => ({ InvoiceID: `0000000${n}-aaaa-4bbb-8ccc-00000000000${n}`, InvoiceNumber: `B-${n}`, Type: "ACCPAY", Status, Contact: { ContactID: who } }), A = "11111111-aaaa-4bbb-8ccc-000000000001", B = "11111111-aaaa-4bbb-8ccc-000000000002";
  const ask = on("xero", ["accounting.invoices.list", "accounting.contacts.get"], { Contact: [{ ContactID: A, Name: "Marlow Seeds" }, { ContactID: B, Name: "Fenwick Twine" }], Invoice: [bill("1", A, "PAID"), bill("2", A, "DRAFT"), bill("3", B, "PAID")] });
  const of = async (q: Record<string, unknown>) => (await ask("accounting.invoices.list", { "xero-tenant-id": "11111111-aaaa-4bbb-8ccc-0000000000ff", ...q })).body.Invoices.map((i: any) => i.InvoiceNumber).sort();
  assert.deepEqual(await of({ ContactIDs: [A] }), ["B-1", "B-2"]); assert.deepEqual(await of({ ContactIDs: [A], Statuses: ["PAID"] }), ["B-1"]);
  assert.deepEqual(await of({ ContactIDs: ["11111111-aaaa-4bbb-8ccc-000000000009"] }), []);
});

test("Twilio's texts of a day or later", async () => {
  const ask = on("twilio", ["accounts.messages.list"], { Message: [{ sid: "SM1", date_sent: "Sun, 14 Jun 2026 10:00:00 +0000", body: "one" }, { sid: "SM2", date_sent: "Wed, 10 Jun 2026 10:00:00 +0000", body: "two" }] });
  const got = await ask("accounts.messages.list", { AccountSid: "AC1", "DateSent>": "2026-06-14" });
  assert.deepEqual(got.body.messages.map((m: any) => m.sid), ["SM1"]);
});

test("a sheet's cells are read, changed and added to by range", async () => {
  const ask = on("google-sheets", ["spreadsheets.values.get", "spreadsheets.values.update", "spreadsheets.values.append", "spreadsheets.values.clear"], { ValueRange: [{ spreadsheetId: "S1", range: "Rota!A1:C3", values: [["Day", "Who", "Hours"], ["Mon", "Ines", 8], ["Tue", "Tom", 6]] }] });
  const at = async (range: string) => (await ask("spreadsheets.values.get", { spreadsheetId: "S1", range })).body.values;
  assert.deepEqual(await at("Rota!A2:B"), [["Mon", "Ines"], ["Tue", "Tom"]]); assert.deepEqual(await at("Rota!C2"), [[8]]); assert.equal(await at("Rota!A9:C9"), undefined);
  assert.equal((await ask("spreadsheets.values.update", { spreadsheetId: "S1", range: "Rota!C3", valueInputOption: "RAW", values: [[7]] })).body.updatedCells, 1);
  assert.equal((await ask("spreadsheets.values.append", { spreadsheetId: "S1", range: "Rota!A1:C1", valueInputOption: "RAW", values: [["Wed", "Ada", 4]] })).body.updates.updatedRange, "Rota!A4:C4");
  assert.deepEqual(await at("Rota"), [["Day", "Who", "Hours"], ["Mon", "Ines", 8], ["Tue", "Tom", 7], ["Wed", "Ada", 4]]);
  const no = await ask("spreadsheets.values.get", { spreadsheetId: "S1", range: "Leave!A1" }); assert.equal(no.status, 400); assert.match(JSON.stringify(no.body), /Unable to parse range/);
});

test("Gmail's search words mean what they say", async () => {
  const mail = (id: string, subject: string, day: string, labelIds: string[], from = "ines@marlowseeds.example") => ({ id, labelIds, internalDate: String(Date.parse(`${day}T08:00:00Z`)), snippet: `About ${subject}`, payload: { headers: [{ name: "Subject", value: subject }, { name: "From", value: from }] } });
  const ask = on("gmail", ["users.messages.list"], { Message: [mail("m1", "Your bill", "2026-06-14", ["INBOX", "UNREAD"]), mail("m2", "Old bill", "2026-05-01", ["INBOX"]), mail("m3", "Rota", "2026-06-14", ["SENT"], "ada@quillhouse.example")] });
  const of = async (q: string) => { const got = await ask("users.messages.list", { userId: "me", q }); return got.status === 200 ? (got.body.messages ?? []).map((m: any) => m.id).sort() : got; };
  assert.deepEqual(await of("in:inbox"), ["m1", "m2"]); assert.deepEqual(await of("in:inbox subject:bill newer_than:7d"), ["m1"]); assert.deepEqual(await of("is:read in:inbox"), ["m2"]);
  assert.deepEqual(await of("from:me"), ["m3"]); assert.deepEqual(await of("-in:inbox"), ["m3"]); assert.deepEqual(await of('subject:"your bill" after:2026/06/01'), ["m1"]);
  const no: any = await of("larger:10M"); assert.equal(no.status, 501); assert.equal(no.headers["x-practice-cannot"], "yes"); assert.match(JSON.stringify(no.body), /made-up Gmail cannot work out/);
});

test("NetSuite's own operators", async () => {
  const ask = on("netsuite", ["customer.list"], { Customer: [{ id: "1", companyName: "Marlow Seeds", dateCreated: "2026-06-01" }, { id: "2", companyName: "Fenwick Twine", dateCreated: "2026-03-01" }] });
  const of = async (q: string) => (await ask("customer.list", { q })).body.items?.map((c: any) => c.id);
  assert.deepEqual(await of('companyName START_WITH "Mar"'), ["1"]); assert.deepEqual(await of('companyName IS "Fenwick Twine"'), ["2"]); assert.deepEqual(await of('id ANY_OF [1, 2] AND dateCreated AFTER "5/1/2026"'), ["1"]);
});

test("NetSuite over SOAP finds, reads and changes the customer that was meant", async () => {
  const platform = shelf.platform("netsuite")!, ops = ["search", "get", "create", "update", "delete"].map((a) => shelf.get(`netsuite.soap.customer.${a}`)!), p = new PracticePlatform({ platform, operations: ops, facts: shelf.facts("netsuite"), today: "2026-06-15", seed: "asked", me: { name: "Ada Quill", email: "ada@quillhouse.example" } });
  p.give("Customer", [{ "@internalId": "41", companyName: "Marlow Seeds" }, { "@internalId": "42", companyName: "Tansy Books" }]);
  const ask = async (a: string, input: Record<string, unknown>) => { const op = ops.find((o) => o.id.endsWith(`.${a}`))!; return answer(op, await p.send(signed(build(op, platform, input, { where: { account: "quillhouse" } }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN }), op)) as { ok: boolean; status?: number; says?: string; value: any }; };
  const found = async (name: string, how: string) => { const r = (await ask("search", { searchRecord: { companyName: { "@operator": how, searchValue: name } } })).value.searchResult?.recordList?.record; return [r ?? []].flat().map((c: any) => c.companyName); };
  assert.deepEqual(await found("Mar", "startsWith"), ["Marlow Seeds"]); assert.deepEqual(await found("Mar", "doesNotStartWith"), ["Tansy Books"]); assert.deepEqual(await found("nobody", "is"), []);
  const id = (await ask("create", { record: { companyName: "Sedge Cycles" } })).value.writeResponse.baseRef["@internalId"]; assert.ok(id);
  assert.equal((await ask("get", { baseRef: { "@internalId": id } })).value.readResponse.record.companyName, "Sedge Cycles");
  await ask("update", { record: { "@internalId": "42", companyName: "Tansy and Son" } }); assert.equal((await ask("get", { baseRef: { "@internalId": "42" } })).value.readResponse.record.companyName, "Tansy and Son");
  assert.equal((await ask("get", { baseRef: { "@internalId": "99" } })).ok, false);
  await ask("delete", { baseRef: { "@internalId": "41" } }); assert.deepEqual(await found("Marlow Seeds", "is"), []);
});

test("an issue made on GitHub has a number of its own, is found by it, and by all of its labels", async () => {
  const where = { owner: "quillhouse", repo: "desk" }, ask = on("github", ["repos.issues.create", "repos.issues.get", "repos.issues.list"], { Issue: [{ number: 7, title: "Old", state: "closed", labels: [{ name: "billing" }] }] });
  const a = (await ask("repos.issues.create", { ...where, title: "First", labels: [{ name: "billing" }] })).body, b = (await ask("repos.issues.create", { ...where, title: "Second", labels: [{ name: "billing" }, { name: "late" }] })).body;
  assert.equal(b.number, a.number + 1); assert.ok(a.number > 7); assert.equal(a.state, "open"); assert.equal((await ask("repos.issues.get", { ...where, issue_number: b.number })).body.title, "Second");
  const of = async (q: object) => (await ask("repos.issues.list", { ...where, ...q })).body.map((i: any) => i.title).sort();
  assert.deepEqual(await of({ state: "all", labels: "billing" }), ["First", "Old", "Second"]); assert.deepEqual(await of({ state: "all", labels: "billing,late" }), ["Second"]); assert.deepEqual(await of({ state: "closed", labels: "billing" }), ["Old"]);
});

test("Zendesk finds a ticket right after it was made, counts, and lists a problem's incidents", async () => {
  const ask = on("zendesk", ["support.tickets.create", "support.search.export", "support.search.count", "support.tickets.incidents.list"], { Ticket: [{ id: 501, subject: "Kettle recall", type: "problem" }, { id: 502, subject: "Mine leaks", type: "incident", problem_id: 501 }] });
  const made = (await ask("support.tickets.create", { ticket: { subject: "Broken kettle", comment: { body: "It leaks" }, tags: ["recall"] } })).body.ticket.id;
  assert.deepEqual((await ask("support.search.export", { query: "subject:kettle tags:recall", "filter[type]": "ticket" })).body.results.map((t: any) => t.id), [made]);
  assert.equal((await ask("support.search.count", { query: "type:ticket subject:kettle" })).body.count, 2);
  assert.deepEqual((await ask("support.tickets.incidents.list", { ticket_id: 501 })).body.tickets.map((t: any) => t.id), [502]);
});

test("ids a sender makes up are taken, and an account goes by its sid", async () => {
  const env = on("docusign", ["esignature.accounts.envelopes.create"], {}), signers = [{ email: "ines@marlowseeds.example", name: "Ines Marlow", recipientId: "1", routingOrder: "1" }];
  assert.equal((await env("esignature.accounts.envelopes.create", { accountId: "a1", emailSubject: "Terms", status: "sent", documents: [{ documentId: "1", name: "Terms.pdf", documentBase64: "QQ==" }], recipients: { signers } })).status, 201);
  const sid = `AC${"1".padStart(32, "0")}`, text = { AccountSid: sid, To: "+447700900123", From: "+447700900001", Body: "hi" };
  for (const given of [{}, { Account: [{ sid, friendly_name: "Quillhouse" }] }] as Record<string, unknown[]>[]) { const ask = on("twilio", ["accounts.messages.create"], given); for (const n of [1, 2]) assert.equal((await ask("accounts.messages.create", text)).status, 201, `text ${n}`); }
});

test("a product that is not there cannot be changed", async () => {
  const platform = shelf.platform("shopify")!, op = shelf.get("shopify.admin.product.update")!, p = new PracticePlatform({ platform, operations: [op], facts: shelf.facts("shopify"), today: "2026-06-15", seed: "asked", me: { name: "Ada Quill", email: "ada@quillhouse.example" } });
  const got = answer(op, await p.send(signed(build(op, platform, { product: { id: "gid://shopify/Product/99", title: "Jars" } }, { where: Object.fromEntries(blanksOf(op, platform).map((n) => [n, "quillhouse"])), always: [{ in: "header", name: "X-Shopify-Access-Token", value: TOKEN }] }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN }), op));
  assert.equal(got.ok, false, JSON.stringify(got)); assert.match(JSON.stringify(got), /no product/);
});

test("what one of NetSuite's services writes the other reads, and what a test gives is there for both", async () => {
  const platform = shelf.platform("netsuite")!, ops = ["credit-memo.list", "soap.credit-memo.create", "soap.credit-memo.delete"].map((a) => shelf.get(`netsuite.${a}`)!);
  const start = (given?: unknown[]) => { const p = new PracticePlatform({ platform, operations: ops, facts: shelf.facts("netsuite"), today: "2026-06-15", seed: "asked", me: { name: "Ada Quill", email: "ada@quillhouse.example" } }); if (given) p.give("CreditMemo", given);
    return async (i: 0 | 1 | 2, input: Record<string, unknown>) => { const op = ops[i]!, got = answer(op, await p.send(signed(build(op, platform, input, { where: { account: "quillhouse" } }), platform.auth[0], { token: TOKEN, user: TOKEN, secret: TOKEN }), op)); assert.equal(got.ok, true, JSON.stringify(got)); return (got as { value: any }).value; }; };
  const q = (id: string) => ({ q: `externalId IS "${id}"` }), found = async (ask: ReturnType<typeof start>, id: string) => (await ask(0, q(id))).items.map((m: any) => m.id);
  assert.deepEqual(await found(start([]), "R-1"), []); assert.deepEqual(await found(start([{ internalId: "9", externalId: "R-1" }, { internalId: "10", externalId: "R-2" }]), "R-1"), ["9"]);
  const ask = start([]), made = await ask(1, { record: { "@externalId": "R-7", entity: { "@internalId": "41" }, memo: "Returned" } }); assert.equal(made.writeResponse.status["@isSuccess"], true);
  assert.deepEqual(await found(ask, "R-7"), [made.writeResponse.baseRef["@internalId"]]);
  await ask(2, { baseRef: { "@externalId": "R-7" } }); assert.deepEqual(await found(ask, "R-7"), []);
});

test("Jira finds an issue by its key, status, own fields and age, and changes only what was asked", async () => {
  const issue = { id: "10012", key: "INC-12", fields: { project: { key: "INC" }, labels: ["customer-incident"], summary: "Payments are down", status: { name: "Open" }, created: "2026-06-10T10:00:00.000+0000" }, properties: { desk: { ticket: 7003 } } };
  const ask = on("jira", ["search.jql.search", "issue.create", "issue.get", "issue.update", "issue.transitions.list", "issue.transitions.create"], { Issue: [issue] });
  const of = async (jql: string) => { const got = await ask("search.jql.search", { jql, fields: ["summary"] }); assert.equal(got.status, 200, `${jql}: ${JSON.stringify(got.body)}`); return got.body.issues.map((i: any) => i.key).sort(); };
  for (const q of ["key = INC-12", "issuekey in (INC-12, INC-99)", 'statusCategory = "To Do"', "statusCategory != Done", "created >= -7d", 'created >= "-1w"', "created >= startOfMonth()", "resolution = Unresolved", "text ~ payments", "issue.property[desk].ticket = 7003"]) assert.deepEqual(await of(q), ["INC-12"], q);
  for (const q of ["key = INC-99", "statusCategory = Done", "created >= -2d", "created >= startOfDay(-1d)", "created >= startOfWeek()", "text ~ kettle", "issue.property[desk].ticket = 7004"]) assert.deepEqual(await of(q), [], q);
  // Its search gives ids alone unless it is asked for more.
  assert.deepEqual((await ask("search.jql.search", { jql: "key = INC-12" })).body.issues, [{ id: "10012" }]);

  const made = await ask("issue.create", { fields: { project: { key: "INC" }, issuetype: { name: "Task" }, summary: "New one" }, properties: [{ key: "desk", value: { ticket: 7004 } }, { key: "other", value: 1 }] });
  assert.equal(made.body.key, "INC-13"); assert.deepEqual(await of("project = INC AND status = \"To Do\""), ["INC-13"]); assert.deepEqual(await of("issue.property[desk].ticket = 7004"), ["INC-13"]);

  const at = { issueIdOrKey: "INC-12" };
  assert.equal((await ask("issue.update", { ...at, update: { labels: [{ add: "seen" }, { remove: "customer-incident" }] } })).status, 204);
  const seen = (await ask("issue.get", { ...at, fields: ["labels", "status"], properties: ["desk"] })).body; assert.deepEqual(seen.fields.labels, ["seen"]); assert.equal(seen.fields.status.name, "Open"); assert.deepEqual(seen.properties, { desk: { ticket: 7003 } });
  assert.equal((await ask("issue.update", { ...at, update: { comment: [{ add: { body: "x" } }] } })).status, 501, "what it cannot do it says");

  const done = (await ask("issue.transitions.list", at)).body.transitions.find((t: any) => t.name === "Done").id;
  assert.equal((await ask("issue.transitions.create", { ...at, transition: { id: "99" } })).status, 400);
  assert.equal((await ask("issue.transitions.create", { ...at, transition: { id: done } })).status, 204);
  assert.deepEqual(await of("statusCategory = Done"), ["INC-12"]); assert.deepEqual(await of("resolution = Unresolved"), ["INC-13"]);
});

test("who is on call is found by the escalation policy", async () => {
  const ask = on("pagerduty", ["oncalls.list"], { Oncall: [{ escalation_policy: { id: "P1" }, escalation_level: 1, user: { id: "U1", summary: "Ada Quill" } }, { escalation_policy: { id: "P2" }, escalation_level: 1, user: { id: "U2", summary: "Bo Marsh" } }] });
  const got = await ask("oncalls.list", { "escalation_policy_ids[]": ["P1"] }); assert.deepEqual(got.body.oncalls.map((o: any) => o.user.summary), ["Ada Quill"], JSON.stringify(got.body));
});

test("a file is sent as it is and names no record", async () => {
  const ask = on("eu-ted", ["notices.validate"], {}); assert.equal((await ask("notices.validate", { notice: "PG5vdGljZS8+" })).status, 200);
});
