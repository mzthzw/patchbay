// A flow from its start to its end in a real n8n: a question answered on its page, a wait that an event ends, a wait that runs
// out, a part of the work given to another agent, two starts for one invoice. The calls are held against what the flow says.
//   N8N_BIN=... N8N_NODE=... N8N_HOME=... node test/exports/n8n/flows.ts [words of a story]
import { createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Test, Turn } from "../../../src/blueprint/types.ts";
import { servePractice } from "../../../src/practice/serve.ts";
import { scripted } from "../../../src/runtime/model.ts";
import { practiceWorld } from "../../../src/runtime/trial.ts";
import { sample } from "../sample.ts";
import { HOME, live, log, me, SIGNING, stage, until, URL_, write } from "./live.ts";

const only = process.argv.slice(2).join(" ").toLowerCase(), { whole, made } = sample("disputed-invoices"), b = whole.blueprint;
const INVOICE = "6f0f5a7e-8e52-4f0c-a8a0-2b7f3f1d0042", given = { "xero.Invoice": [{ InvoiceID: INVOICE, InvoiceNumber: "INV-0042", Type: "ACCREC", Status: "AUTHORISED", AmountDue: 1240.5, Contact: { Name: "Tillerton Homes" } }] };
const short = "Two doors came with the wrong hinges", reason = "Two of the doors have the wrong hinges, and we will not pay for those.";
const wrong: string[] = [], is = (what: string, ok: unknown, saw?: unknown) => { if (!ok) wrong.push(`${what}${saw === undefined ? "" : `: ${JSON.stringify(saw)?.slice(0, 700)}`}`); };
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => { const text = typeof body === "string" ? body : JSON.stringify(body); return fetch(`${URL_}/webhook/${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: text }); };
const dispute = () => post("disputes", { invoice: INVOICE, reason }, { "x-key": "practice-caller" });
const paid = (id: string, key = SIGNING) => { const body = JSON.stringify({ events: [{ resourceId: id, eventCategory: "INVOICE", eventType: "UPDATE" }], firstEventSequence: 1, lastEventSequence: 1, entropy: "K" }); return post("disputed-invoices/waiting/xero-invoice-updated", body, { "x-xero-signature": createHmac("sha256", key).update(body).digest("base64") }); };
const fill = (link: string, fields: Record<string, string>) => fetch(link.split("?")[0]!, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ _q: new URL(link).searchParams.get("q")!, ...fields }) });
const sent = () => stage.now!.sent.map((s) => `${s.method} ${s.path}`), calls = (path: RegExp) => stage.now!.sent.filter((s) => path.test(`${s.method} ${s.path}`)), asked = async (n = 1) => { await until(`question ${n}`, async () => stage.now!.questions.length >= n, 240_000); return stage.now!.questions[n - 1]!; };

await live(whole, { still: false, settings: { "setting.credit_channel": "C0CREDIT01" }, edit: (_, text) => text.replaceAll('within\\": \\"10 working days', 'within\\": \\"3 minutes') }, async ({ out }) => {
  const hears = JSON.parse(readFileSync(join(out, "workflows/agent.json"), "utf8")).nodes.find((n: any) => n.type.endsWith("slackTrigger"));
  // From its database, because its own list leaves out a run that waits while n8n still has it in memory.
  const runs = async () => { const db = new DatabaseSync(join(HOME, ".n8n/database.sqlite"), { readOnly: true }); try { return db.prepare("select e.id, e.status from execution_entity e join workflow_entity w on w.id = e.workflowId where w.name = ? order by e.id desc limit 20").all(`${b.title}: Settle a dispute`).map((x) => ({ id: String(x.id), status: String(x.status) })); } finally { db.close(); } };
  const ended = async (before: string[]) => { let r: { id: string; status: string }[] = []; await until("the end of the run", async () => { r = (await runs()).filter((x) => !before.includes(x.id)); return r.length > 0 && r.every((x) => !["running", "waiting", "new"].includes(x.status)); }, 420_000); return r; };
  const stories: [string, Turn[], (had: string[]) => Promise<void>][] = [
    ["a credit is given, and the rest is paid", [{ give: { kind: "goods", short } }], async (had) => {
      let r = await dispute(); await until("listening", async () => r.status !== 404 || (r = await dispute()).status !== 404, 60_000);
      is("the start is taken", r.ok, r.status); is("without the key it is not", (await post("disputes", { invoice: INVOICE, reason })).status === 403);
      const q = await asked(); is("the question says what it is about", /Tillerton Homes disputes INV-0042, 1240\.5 in all \(goods\)/.test(q.text) && q.text.includes(short), q.text);
      const page = await (await fetch(q.link)).text(); is("the page has the field and the people", /How much is credited/.test(page) && /ines@bramwell\.example/.test(page), page.slice(-900));
      is("a page that is not there says so", (await fetch(q.link.replace(/q=.*/, "q=abc"))).status === 410);
      is("an answer without the amount is not taken", (await fill(q.link, { _who: "ines@bramwell.example", _yes: "yes" })).status === 422);
      is("nor one by somebody else", (await fill(q.link, { _who: "sam@bramwell.example", credit: "10", _yes: "yes" })).status === 422);
      await dispute();
      const thanks = await fill(q.link, { _who: "ines@bramwell.example", credit: "120", _yes: "yes" }); is("the answer is taken", thanks.ok, thanks.status);
      await until("the note and the message", async () => calls(/PUT .*history$/i).length > 0 && calls(/POST slack.*postMessage/).length > 0, 240_000);
      is("the note", calls(/PUT .*history$/i)[0]!.body.HistoryRecords[0].Details === `Credit of 120 agreed by ines@bramwell.example. ${short}`, calls(/PUT .*history$/i)[0]!.body);
      is("the message", /^INV-0042: credit of 120 agreed by ines@bramwell\.example\.$/.test(calls(/POST slack.*postMessage/)[0]!.body.text), calls(/POST slack.*postMessage/)[0]!.body);
      await until("its wait", async () => (await runs()).some((x) => !had.includes(x.id) && x.status === "waiting"), 120_000);
      is("an event with a wrong signature is refused", (await paid(INVOICE, "other")).status === 401);
      is("one about another invoice changes nothing", (await paid("0a0a0a0a-0000-4000-8000-000000000001")).status === 200);
      is("the event is taken", (await paid(INVOICE)).status === 200);
      const all = await ended(had); is("both runs ended well", all.length === 2 && all.every((x) => x.status === "success"), all);
      is("asked once, though it was started twice", stage.now!.questions.length === 1, stage.now!.questions.length); is("nothing was sent to the customer", !calls(/Email$/i).length, sent());
      is("the question is closed", (await fetch(q.link)).status === 410);
    }],
    ["no credit, and another agent writes the letter", [{ give: { kind: "price", short: "They were promised a lower price" } }, { use: "customer_of", with: { invoice: INVOICE } }, { give: { letter: "Dear {results.customer_of.name}, invoice INV-0042 stands." } }], async (had) => {
      await dispute(); const q = await asked(); is("a no needs no amount", (await fill(q.link, { _who: "tom@bramwell.example", _yes: "no" })).ok);
      const all = await ended(had); is("it ended well", all.length === 1 && all[0]!.status === "success", all);
      const note = calls(/PUT .*history$/i); is("what the other agent wrote is kept", note.length === 1 && note[0]!.body.HistoryRecords[0].Details === "No credit. Dear Tillerton Homes, invoice INV-0042 stands.", note.map((x) => x.body));
      is("the other agent had its own instructions", stage.now!.systems.some((s) => /You write to customers of Bramwell Joinery/.test(s)), stage.now!.systems.length); is("the team is not told of a credit", !calls(/POST slack.*postMessage/).length, sent());
    }],
    ["nobody pays in time", [{ give: { kind: "other", short: "They say it was paid" } }], async (had) => {
      await dispute(); const q = await asked(); await fill(q.link, { _who: "tom@bramwell.example", credit: "10", _yes: "yes" });
      await until("a yes for the message to the customer", async () => stage.now!.asked.length > 0, 420_000);
      const all = await ended(had); is("it ended well", all.length === 1 && all[0]!.status === "success", all); is("the invoice was sent again, once", calls(/POST .*\/Email$/i).length === 1, sent());
    }],
    ["asked in Slack", [{ use: "find_invoice", with: { number: "INV-0042" } }, { use: "settle_dispute", with: { invoice: INVOICE, reason } }, { use: "ask_letter_writer", with: { say: "Say hello to the customer" } }, { say: "Hello, Tillerton Homes." }, { give: { kind: "goods", short } }, { say: "It has begun for {results.find_invoice.customer}. They say: {results.ask_letter_writer}" }], async () => {
      await write(hears.webhookId, me(stage.now!.test).id, "Tillerton Homes will not pay INV-0042", `D0FLOW${Date.now()}`); await until("the answer", async () => stage.now!.said.length > 0, 240_000);
      is("it answers with what its tools gave", /^It has begun for Tillerton Homes\. They say: .*Hello, Tillerton Homes\./.test(stage.now!.said[0]!), stage.now!.said); is("the flow asks", (await asked()).text.includes("INV-0042"));
      await fill(stage.now!.questions[0]!.link, { _who: "tom@bramwell.example", _yes: "no" });
    }],
    ["an address it may not give", [{ say: "Look at https://pay.example.net/invoice for it" }, { say: "Then at https://pay.example.net/other" }, { say: "Or at http://pay.example.net" }], async () => {
      await write(hears.webhookId, me(stage.now!.test).id, "Where can they pay?", `D0LINK${Date.now()}`); await until("the answer", async () => stage.now!.said.length > 0, 240_000);
      is("none of the three was sent", stage.now!.said.length === 1 && stage.now!.said[0] === "I cannot give an answer to that which our rules allow.", stage.now!.said);
    }],
    ["what the rules say of an answer", [{ use: "find_invoice", with: { number: "INV-0042" } }, { say: "INV-0042 is written off." }, { say: "INV-0042 has the id {results.find_invoice.id}." }, { say: "They owe {results.find_invoice.owed}." }], async () => {
      const on = `D0RULE${Date.now()}`; await write(hears.webhookId, me(stage.now!.test).id, "What about INV-0042?", on); await until("the answer", async () => stage.now!.said.length > 0, 240_000);
      is("the first was held back, and the id taken out of the second", stage.now!.said.length === 1 && stage.now!.said[0] === "INV-0042 has the id (not shown).", stage.now!.said);
    }],
  ];
  let bad = 0;
  for (const [name, script, tell] of stories) {
    if (only && !name.includes(only)) continue;
    const t: Test = { name, given, script, then: [] }, w = await practiceWorld(made, t, scripted([])), on = await servePractice(w.practice), from = Date.now(); wrong.length = 0;
    stage.now = { practice: w.practice, url: on.url, test: t, script: scripted(structuredClone(script.filter((x) => !("give" in x)))), gives: scripted(structuredClone(script.filter((x) => "give" in x))), said: [], asked: [], questions: [], sent: [], results: {}, told: [], systems: [] };
    try { await tell((await runs()).map((x) => x.id)); } catch (e) { wrong.push((e as Error).message); }
    if (wrong.length) { bad++; writeFileSync(join(HOME, `failed-flow-${name.replace(/\W+/g, "-")}.json`), JSON.stringify({ wrong, ...stage.now, practice: undefined, test: undefined, script: undefined, gives: undefined, runs: await runs().catch(String) }, null, 2)); }
    log(`${wrong.length ? "NOT " : "ok  "}${name} (${Math.round((Date.now() - from) / 1000)} s)${wrong.map((x) => `\n     ${x}`).join("")}`);
    await on.close(); delete stage.now;
  }
  return !bad;
});
