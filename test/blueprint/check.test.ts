import assert from "node:assert/strict";
import { test } from "node:test";
import { check, inspect } from "../../src/blueprint/check.ts";
import { change, patched, read } from "../../src/blueprint/file.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { CHASER, shelf } from "../help/ledger.ts";

const s = shelf();
/** Checks the agent with one thing changed. */
const found = (patch: unknown, options = {}) => check(patched(read(CHASER).blueprint, patch) as never, s, options);
const at = (patch: unknown, place: string, options = {}) => { const all = found(patch, options), p = all.find((x) => x.at === place); assert.ok(p, `nothing at ${place}; there is ${all.map((x) => `${x.at}: ${x.says}`).join(" | ") || "nothing"}`); return p; };
/** The first fix put in, and the agent checked again. */
const mended = (patch: unknown, place: string, n = 0) => { const p = at(patch, place), next = patched(patched(read(CHASER).blueprint, patch), p.fixes![n]!.patch); return check(next as never, s).filter((x) => x.at === place && x.says === p.says); };

test("a sound agent has nothing wrong with it", () => assert.deepEqual(check(read(CHASER).blueprint, s), []));

test("a call that does not exist names the nearest, and the fix puts one in", () => {
  const patch = { tools: { find_overdue: { steps: { find: { call: "ledger.invoice.lst" } } } } };
  assert.match(at(patch, "tools.find_overdue.steps.find.call").says, /there is no call "ledger\.invoice\.lst"; nearest: ledger\.invoices\./);
  assert.deepEqual(mended(patch, "tools.find_overdue.steps.find.call"), []);
});
test("a missing field, an unknown one, a wrong type and a wrong choice", () => {
  const make = (w: unknown) => ({ tools: { make: { name: "make", use: "Makes an invoice and gives its number", input: { who: { type: "text", about: "Customer" } }, steps: [{ id: "a", call: "ledger.invoices.create", with: w }] } } });
  const good = { customerId: "input.who", reference: "R-1", lines: [{ description: "Work", unitAmount: 5 }] };
  assert.match(at(make({ ...good, customerId: undefined }), "tools.make.steps.a.with.customerId").says, /"customerId" is needed; found with ledger\.customers\.list/);
  assert.match(at(make({ ...good, lines: [{ description: "Work" }] }), "tools.make.steps.a.with.lines.0.unitAmount").says, /is needed/);
  const slip = make({ ...good, lines: [{ description: "Work", unitAmount: 5, quantty: 2 }] });
  assert.match(at(slip, "tools.make.steps.a.with.lines.0.quantty").says, /nearest: quantity/);
  assert.deepEqual(mended(slip, "tools.make.steps.a.with.lines.0.quantty"), []);
  assert.match(at(make({ ...good, lines: [{ description: "Work", unitAmount: "five" }] }), "tools.make.steps.a.with.lines.0.unitAmount").says, /number/);
  assert.match(at(make({ ...good, currency: "USD" }), "tools.make.steps.a.with.currency").says, /it takes GBP, EUR/);
});
test("what the vendor's service insists on, with the page that says so", () => {
  const make = (w: unknown) => ({ tools: { make: { name: "make", use: "Makes an invoice and gives its number", input: {}, steps: [{ id: "a", call: "ledger.invoices.create", with: { customerId: "c", lines: [{ description: "x", unitAmount: 1 }], ...(w as object) } }] } } });
  const p = at(make({}), "tools.make.steps.a.with.reference");
  assert.match(p.says, /A new invoice needs a reference/); assert.equal(p.from, "https://ledger.example/docs/invoices"); assert.equal(p.level, "stop");
  assert.match(at(make({ reference: "R".repeat(21) }), "tools.make.steps.a.with.reference").says, /at most 20/);
  // Something not known yet is not wrong.
  assert.ok(!found(make({ reference: "input.ref" })).some((x) => x.from));
});
test("values read from what is not there", () => {
  const give = (v: string) => ({ tools: { find_overdue: { give: { invoices: v } } } });
  const p = "tools.find_overdue.give.invoices";
  assert.match(at(give("steps.find.invoces"), p).says, /nearest: invoices/); assert.deepEqual(mended(give("steps.find.invoces"), p), []);
  assert.match(at(give("steps.fnd.invoices"), p).says, /no earlier step is called "fnd"; there is "find"/);
  assert.match(at(give("input.ovr"), p).says, /nearest: over/); assert.deepEqual(mended(give("input.ovr"), p), []);
  assert.match(at(give("steps.find.amountDue"), p).says, /it is in steps\.find\.invoices/);
  assert.match(at(give("setting.chanel"), p).says, /nearest: channel/);
  assert.match(at(give("nothing here"), p).says, /reads nothing/);
});
test("scopes that were not asked for, and ones nothing needs", () => {
  const p = at({ platforms: { ledger: { scopes: ["payments"] } } }, "platforms.ledger.scopes");
  assert.match(p.says, /one of the scopes "invoices\.read" or "invoices"/); assert.deepEqual(mended({ platforms: { ledger: { scopes: ["payments"] } } }, "platforms.ledger.scopes"), []);
  assert.match(at({ platforms: { ledger: { scopes: ["invoices", "payments"] } } }, "platforms.ledger.scopes").says, /asks for "payments", which nothing it does needs/);
});
test("a sign-in the platform does not have", () => {
  assert.match(at({ platforms: { chat: { auth: "basic" } } }, "platforms.chat.auth").says, /use "oauth-code" or "oauth-client"/);
  // A platform with no sign-in for people.
  const whole = shelf(), one = whole.platforms().map((p) => (p.id === "chat" ? { ...p, auth: p.auth.filter((a) => a.kind === "oauth-client") } : p));
  const bare: typeof whole = { ...whole, platforms: () => one, platform: (id) => one.find((p) => p.id === id) };
  const b = patched(read(CHASER).blueprint, { platforms: { chat: { auth: "oauth-client" } } }), p = check(b as never, bare).find((x) => x.at === "platforms.chat.auth")!;
  assert.match(p.says, /use one account for all/);
  assert.deepEqual(check(patched(b, p.fixes![0]!.patch) as never, bare).filter((x) => x.level === "stop"), []);
});
test("a write with no rule, money with no limit, and a platform left out", () => {
  assert.match(at({ rules: { ask: { send: null } } }, "rules.ask.send").says, /"chase" sends and no rule says/);
  const pay = { tools: { pay: { name: "pay", use: "Pays an invoice and gives the payment", input: { id: { type: "text", about: "x" } }, steps: [{ id: "p", call: "ledger.payments.create", with: { invoiceId: "input.id", amount: 5 } }] } }, rules: { ask: { money: "never" } } };
  assert.match(at(pay, "rules.ask.money").says, /moves money without asking anyone/);
  assert.match(at(pay, "rules.spend").says, /no daily limit/);
  assert.equal(at({ ...pay, rules: { ask: { money: "always" } } }, "rules.approver").open, "approver");
  assert.match(at({ platforms: { chat: null } }, "platforms").says, /works in "chat"/); assert.deepEqual(mended({ platforms: { chat: null } }, "platforms"), []);
});
test("what nothing uses, and tests that name what is not there", () => {
  assert.match(at({ tests: { "chases a late one": { script: [{ say: "Done" }], then: [{ answer: "Done" }] } } }, "tools.chase").says, /no test uses/);
  assert.match(at({ tests: { "chases a late one": { script: [{ use: "chse", with: {} }] } } }, "tests.chases a late one.script.0.use").says, /nearest: chase/);
  assert.match(at({ tests: { "chases a late one": { then: [{ calls: "ledger.invoices.delete" }] } } }, "tests.chases a late one.then.0.calls").says, /nothing it does makes/);
  assert.match(at({ tests: { "chases a late one": { given: { "ledger.Invoce": [{}] } } } }, "tests.chases a late one.given.ledger.Invoce").says, /nearest: Invoice/);
  assert.match(at({ tests: { "chases a late one": { given: { "ledger.Invoice": [{ amountDew: 5 }] } } } }, "tests.chases a late one.given.ledger.Invoice.amountDew").says, /nearest: amountDue/);
});
test("codes and fields only the customer has are open, with a setting or a lookup offered", () => {
  const patch = { tools: { chase: { steps: { tell: { with: { channel: "C0123" } } } } } }, p = at(patch, "tools.chase.steps.tell.with.channel");
  assert.equal(p.open, "code"); assert.equal(p.level, "note");
  const next = patched(patched(read(CHASER).blueprint, patch), p.fixes![0]!.patch) as any;
  assert.equal(next.tools[1].steps[2].with.channel, "setting.channel"); assert.equal(next.settings.channel.value, "C0123");
});
test("reach is counted, and warned about where it covers money or deleting", () => {
  const got = inspect(patched(read(CHASER).blueprint, { reach: [{ platform: "ledger", effects: ["read", "money", "delete"], except: ["ledger.customers.*"] }] }) as never, s);
  assert.deepEqual(got.reach, [{ platform: "ledger", calls: { read: 2, delete: 1, money: 1 }, scopes: ["invoices", "payments"] }]);
  assert.match(got.problems.find((p) => p.at === "reach.ledger" && /money/.test(p.says))!.says, /covers 1 call that move/);
  assert.match(at({ reach: [{ platform: "ledger", effects: ["read"], only: ["ledger.ghosts.*"] }] }, "reach.ledger.only.0").says, /matches no call/);
  // Reach alone is enough to be of use; neither is not.
  assert.ok(!found({ tools: null, reach: [{ platform: "ledger", effects: ["read"] }] }).some((p) => p.at === "tools"));
  assert.match(at({ tools: null }, "tools").says, /it can do nothing yet/);
});
test("starts that read", () => {
  assert.match(at({ starts: [{ on: "nothing", call: "chat.messages.send", with: { channel: "x", text: "y" }, cron: "0 9 * * *", zone: "Europe/London", do: "Look" }] }, "starts.0.call").says, /may only read/);
  assert.match(at({ starts: [{ on: "condition", call: "ledger.invoices.list", figure: "result.nothing", over: 3, every: "2 hours", do: "Look" }] }, "starts.0.figure").says, /result has no "nothing"/);
  assert.match(at({ starts: [{ on: "schedule", cron: "0 9 * *", zone: "Europe/London", do: "Look" }] }, "starts.0.cron").says, /has 4 parts/);
});
test("flows: steps that go nowhere, answers that are not there, and approvals that never end", () => {
  const flow = (steps: unknown[]) => ({ flows: [{ id: "close", title: "Close", about: "Closes an invoice", starts: [], input: { id: { type: "text", about: "Invoice" } }, stuck: "person", steps }] });
  assert.match(at(flow([{ id: "a", title: "A", choose: [{ when: "input.id = 1", go: "b" }], else: "a" }]), "flows.close.steps.a.choose.0.go").says, /no step "b" to go to/);
  assert.match(at(flow([{ id: "a", title: "A", do: [{ id: "g", call: "ledger.invoices.get", with: { invoiceId: "input.id" } }] }, { id: "s", title: "S", stop: "It is ${steps.a.g.totl}" }]), "flows.close.steps.s.stop").says, /nearest: total/);
  assert.match(at(flow([{ id: "a", title: "A", ask: "Close it?", who: "person", late: { stop: "No answer" } }]), "flows.close.steps.a.late").says, /how long to wait/);
  assert.match(at(flow([{ id: "a", title: "A", think: "Is it fine?", tools: ["chse"], gives: { ok: { type: "yes/no", about: "Fine" } } }]), "flows.close.steps.a.tools.0").says, /nearest: chase/);
});
/** A flow with every part a flow can have. */
const LONG = {
  id: "collect", title: "Collect a late invoice", about: "Follows one late invoice until it is paid or handed on", one: "input.invoice", stuck: "person",
  starts: [{ on: "event", platform: "ledger", event: "invoice.overdue", do: "Collect it", input: { invoice: "= event.data.id", due: "= event.data.due" } }],
  input: { invoice: { type: "text", about: "Its id", required: true }, due: { type: "date", about: "The day it was due", required: true } },
  calendar: { zone: "Europe/London", week: "mon-fri", hours: "09:00-17:00", off: ["2026-08-31"] },
  dates: { due: { about: "The day it is due", is: "input.due" } },
  clocks: { reply: { about: "Time to answer", lasts: "1 month", from: "dates.due", warn: { before: ["3 working days"], who: "person" }, out: { go: "write_off" } } },
  most: { days: 60 },
  steps: [
    { id: "look", title: "Look it up", do: [{ id: "it", call: "ledger.invoices.get", with: { invoiceId: "= input.invoice" } }], moved: [{ id: "tell", call: "chat.messages.send", with: { channel: "= setting.channel", text: "It was due on {was.due} and is now due on {dates.due}" } }] },
    { id: "count", title: "Start counting", clock: "reply", set: "start" },
    { id: "dispute", title: "Ask the customer's manager", ask: "Is {steps.look.it.number} in dispute, with {steps.look.it.amountDue} still owed?", who: "person", form: { why: { type: "text", about: "What it is about", required: true } }, within: "5 working days", remind: ["2 working days"], late: { go: "chase" }, no: { go: "chase" }, pauses: ["reply"] },
    { id: "paper", title: "Pass the file to the clerk", hand: "\"file \" + input.invoice", to: { group: "clerks" }, say: "Do you have the file for {steps.look.it.number}?", within: "2 days", late: { stop: "Nobody took the file" }, no: { stop: "{steps.paper.who} does not have it" }, then: "stop_count" },
    { id: "chase", title: "Chase it", do: [{ id: "say", call: "chat.messages.send", with: { channel: "= setting.channel", text: "{steps.look.it.number} was due on {dates.due}" } }] },
    { id: "week", title: "Give it a week", wait: { for: "5 working days" }, pauses: ["reply"] },
    { id: "stop_count", title: "Stop counting", clock: "reply", set: "stop" },
    { id: "after", title: "Look again later", run: "again", with: { invoice: "= input.invoice" }, ends: true, then: "end" },
    { id: "write_off", title: "Say that it ran out", stop: "Nobody answered in time" },
  ],
};
const AGAIN = { id: "again", title: "Look again", about: "Looks at an invoice once more", starts: [], input: { invoice: { type: "text", about: "Its id", required: true } }, stuck: "person", steps: [{ id: "see", title: "See", do: [{ id: "it", call: "ledger.invoices.get", with: { invoiceId: "= input.invoice" } }] }] };
const OWN = { ledger: { alone: { auth: "key" } }, chat: { alone: { auth: "oauth-client" } } };
const USED = { platforms: OWN, approvals: { standIn: "sam@northmoor.example" }, tests: { "over three weeks": { name: "over three weeks", event: { data: { id: "i-1", due: "2026-06-01" } }, later: [{ answers: "dispute", form: { why: "The price" } }, { after: "3 working days" }, { answers: "paper", yes: false }, { moves: "due", to: "2026-07-01" }, { event: "ledger.invoice.paid" }], then: [{ run: "collect", is: "stopped" }, { run: "again", is: "done" }] } } };
test("flows: a file with every part a flow can have is accepted", () => assert.deepEqual(found({ flows: [LONG, AGAIN], ...USED }).map((x) => `${x.level} ${x.at}: ${x.says}`), []));
test("flows: what the flow's own checks find is said at its place, once", () => {
  const bend = (step: string, more: Record<string, unknown>) => ({ flows: [{ ...LONG, steps: LONG.steps.map((x) => (x.id === step ? { ...x, ...more } : x)) }, AGAIN], ...USED });
  const once = (patch: unknown, place: string, says: RegExp) => { const all = found(patch).filter((x) => x.at === place || x.at.startsWith(`${place}.`)); assert.equal(all.length, 1, all.map((x) => `${x.at}: ${x.says}`).join(" | ") || `nothing at ${place}`); assert.match(all[0]!.says, says); return all[0]!; };
  once(bend("week", { pauses: ["replies"] }), "flows.collect.steps.week.pauses", /no clock called "replies"/);
  assert.deepEqual(once(bend("count", { clock: "repy" }), "flows.collect.steps.count.clock", /no clock called "repy"/).fixes?.[0]?.label, "Use reply");
  once(bend("dispute", { no: { go: "chaise" } }), "flows.collect.steps.dispute.no.go", /no step "chaise" to go to/);
  once(bend("paper", { then: "nowhere" }), "flows.collect.steps.paper.then", /no step "nowhere"/);
  once(bend("after", { with: {} }), "flows.collect.steps.after.with", /"again" needs invoice/);
  once(bend("dispute", { ask: "Is {steps.look.it.numbr} in dispute?" }), "flows.collect.steps.dispute.ask", /nearest: number/);
  once(bend("week", { wait: { until: "dates.dew + 1 day" } }), "flows.collect.steps.week.wait.until", /no date called "dew"/);
  once({ flows: [{ ...LONG, calendar: { zone: "Europe/Lundon" } }, AGAIN], ...USED }, "flows.collect.calendar", /Lundon/);
  once({ flows: [{ ...LONG, starts: [{ ...LONG.starts[0], input: { invoice: "= event.data.id" } }] }, AGAIN], ...USED }, "flows.collect.starts.ledger.input.due", /needs "due" to start/);
  assert.match(at({ flows: [LONG, AGAIN], tests: { t: { ...USED.tests["over three weeks"], name: "t", later: [{ answers: "disputes" }] } } }, "tests.t.later.0.answers").says, /nearest: dispute|no step "disputes"/);
});
test("flows: the yes for taking a step back is answered in a test under the name of the call that does it", () => {
  const of = (answers: string) => found({ flows: [{ ...LONG, steps: LONG.steps.map((x) => (x.id === "chase" ? { ...x, undo: [{ id: "gone", call: "chat.messages.send", with: { channel: "= setting.channel", text: "Forget it" } }] } : x)) }, AGAIN], platforms: OWN, tests: { t: { ...USED.tests["over three weeks"], name: "t", later: [{ answers }] } } }).filter((x) => x.at === "tests.t.later.0.answers");
  assert.deepEqual(of("gone"), []); assert.match(of("gome")[0]!.says, /no step "gome"/);
});
test("flows: one that no test plays is said, with how a test starts it", () => {
  assert.match(at({ flows: [LONG, AGAIN], platforms: OWN, tests: { t: { name: "t", say: "Hello", script: [{ say: "Hello" }], then: [{ writes: 0 }] } } }, "flows.collect").says, /no test uses "collect"; .*use: collect .*as the model would.*later/);
});

test("the outside of the file: unknown parts, wrong kinds and what is missing", () => {
  assert.match(at({ plaforms: [] }, "plaforms").says, /platforms/);
  assert.match(at({ model: { effort: "huge" } }, "model.effort").says, /"low"/);
  assert.match(at({ host: null }, "host").says, /say where it runs/);
  assert.match(at({ tools: { chase: { steps: { tell: { do: [] } } } } }, "tools.chase.steps.tell.do").says, /./);
});
test("half a blueprint, or nonsense, is told what is wrong and never throws", () => {
  const whole = read(CHASER).blueprint as any;
  for (const v of [null, 5, "x", [], {}, [null], [[]], [{}]]) for (const key of Object.keys(whole)) assert.ok(Array.isArray(check({ ...whole, [key]: v }, s)));
  for (const key of ["name", "use", "input", "steps", "give", "ask"]) for (const v of [null, 5, "x", [], {}, [null], [5], [{ id: 1 }], [{ call: 5 }]]) assert.ok(Array.isArray(check({ ...whole, tools: [{ ...whole.tools[1], [key]: v }] } as never, s)));
  assert.ok(check({} as never, s).length > 5);
});
test("lines point at the place", () => {
  const text = CHASER.replace("status: APPROVED }", "statis: APPROVED }"), sheet = read(text);
  const p = check(sheet.blueprint, s, { where: sheet.where }).find((x) => x.at.endsWith("statis"))!;
  assert.equal(text.split("\n")[p.line! - 1]!.trim(), "with: { statis: APPROVED }");
  assert.match(change(text, p.fixes![0]!.patch)["agent.yaml"]!, /with: \{ status: APPROVED \}/);
});

test("one account for everybody: said, with each person signing in as the way out", () => {
  const p = at({ platforms: { ledger: { as: "service" } } }, "platforms.ledger.as");
  assert.equal(p.level, "note"); assert.match(p.says, /whoever talks to it can read Invoice in Ledger, whatever their own rights/);
  assert.deepEqual(mended({ platforms: { ledger: { as: "service" } } }, "platforms.ledger.as"), []);
});
test("work that starts with nobody there needs an account of its own, beside each person's", () => {
  const timed = { starts: [{ on: "message" }, { on: "schedule", cron: "0 9 * * 1", zone: "Europe/London", do: "Look for late invoices" }] };
  const p = at(timed, "platforms.ledger.alone");
  assert.equal(p.level, "stop"); assert.match(p.says, /starts on a timetable, with nobody there to sign in to Ledger/); assert.deepEqual(mended(timed, "platforms.ledger.alone"), []);
  assert.match(at({ platforms: { ledger: { alone: { auth: "key" } } } }, "platforms.ledger.alone").says, /never used/);
  assert.match(at({ ...timed, platforms: { ledger: { alone: { auth: "basic" } } } }, "platforms.ledger.alone.auth").says, /use "oauth-code" or "key"/);
});
test("a tool that needs a call which is off, at every level, and the fix that turns it on", () => {
  const spot = "tools.find_overdue.steps.find.call", off = (access: unknown) => ({ platforms: { ledger: { access } } });
  for (const [access, says] of [[{ all: "none" }, /Ledger|ledger is off/], [{ usual: { read: "no" } }, /reading is off in ledger/], [{ records: { Invoice: "no" } }, /reading Invoice is off/], [{ records: { invoice: { read: "no" } } }, /reading Invoice is off/], [{ calls: { "ledger.invoices.*": "no" } }, /this call is off/], [{ calls: { "ledger.getInvoices": "no" } }, /this call is off/]] as const) {
    const p = at(off(access), spot); assert.equal(p.level, "stop"); assert.match(p.says, says); assert.deepEqual(mended(off(access), spot), [], JSON.stringify(access));
  }
  assert.match(at({ rules: { never: ["ledger.invoices.list"] } }, spot).says, /the rules say it may never make/);
});
test("access that names what is not there", () => {
  const set = (access: unknown) => ({ platforms: { ledger: { access } } });
  assert.match(at(set({ records: { Invoce: "ask" } }), "platforms.ledger.access.records.Invoce").says, /nearest: Invoice/);
  assert.deepEqual(mended(set({ records: { Invoce: "ask" } }), "platforms.ledger.access.records.Invoce"), []);
  assert.match(at(set({ calls: { "ledger.invoces.list": "ask" } }), "platforms.ledger.access.calls.ledger.invoces.list").says, /matches no call; nearest/);
  assert.match(at(set({ calls: { "ledger.invoices.create": { send: { never: ["curency"] } } } }), "platforms.ledger.access.calls.ledger.invoices.create.send.never.0").says, /takes no "curency"; nearest: currency/);
  assert.match(at(set({ calls: { "ledger.invoices.create": { when: "totl > 5" } } }), "platforms.ledger.access.calls.ledger.invoices.create.when").says, /sends no "totl"/);
  assert.match(at(set({ calls: { "ledger.invoices.create": { when: "total >" } } }), "platforms.ledger.access.calls.ledger.invoices.create.when").level, /stop/);
  assert.match(at(set({ calls: { "ledger.invoices.list": { see: { never: ["amountDue"] } } } }), "platforms.ledger.access.calls.ledger.invoices.list").says, /reads .*amountDue, which is left out/);
});
test("weather, people and rights in a test name what the agent has", () => {
  const set = (more: unknown) => ({ tests: { "chases a late one": more } });
  assert.match(at(set({ weather: [{ platform: "ledgr", does: "is down" }] }), "tests.chases a late one.weather.ledgr.platform").says, /does not work in "ledgr"/);
  assert.match(at(set({ weather: [{ platform: "ledger", does: "is down", call: "ledger.invoces.*" }] }), "tests.chases a late one.weather.ledger.call").says, /matches no call/);
  assert.match(at(set({ people: { Ama: { name: "Ama Boateng" } }, say: [{ by: "Amma", say: "Chase it" }] }), "tests.chases a late one.say.0.by").says, /"Amma" is not one of its people; there is "Ama"/);
  assert.match(at(set({ person: { name: "Ama Boateng", rights: { xero: { all: "read" } } } }), "tests.chases a late one.person.rights.xero").says, /does not work in "xero"/);
  assert.deepEqual(found(set({ weather: [{ platform: "ledger", does: "is slow" }], people: { Ama: { name: "Ama Boateng", rights: { ledger: { all: "read", not: ["Invoice INV-0042"] } } } }, approve: { by: "Ama", yes: true } })), []);
});
test("a rule that reads from a call the agent does not have is stopped before it runs", () => {
  const book = (call: string) => ({ book: () => ({ line: () => 7, book: { patchbay: 1 as const, name: "pay", title: "Pay", about: "", facts: { credit: { type: "number" as const, about: "", read: { call, give: "x" } } }, rules: [{ id: "PAY-1", says: "x", on: "*", when: "credit > 5", then: { do: "stop" as const, tell: "No" } }] } }), books: ["pay"] });
  const patch = { rules: { books: ["pay"] } }, on = (call: string, more: object = {}) => found({ ...patch, ...more }, book(call)).filter((p) => p.at.startsWith("rules.books"));
  const [p] = on("ledger.customers.get"); assert.equal(p!.level, "stop"); assert.match(p!.says, /it has no call "ledger\.customers\.get", and the fact credit is read from it \(rules\/pay\.yaml:7, PAY-1\)/);
  assert.deepEqual(check(patched(patched(read(CHASER).blueprint, patch), p!.fixes![0]!.patch) as never, s, book("ledger.customers.get")).filter((x) => x.level === "stop"), []);
  assert.match(on("ledger.customer.gt")[0]!.says, /there is no call .*nearest: ledger\.customers/); assert.match(on("payroll.workers.get")[0]!.says, /there is no call|does not work in/);
  assert.deepEqual(on("ledger.invoices.list"), []);
});
test("an event the platform never sends is noted, with the nearest it does, and nothing is said where its list is not known", () => {
  const events = (list: string[]) => ({ ...shelf(), events: () => list.map((id) => ({ id, says: id })) }), b = structuredClone(read(CHASER).blueprint) as Blueprint;
  b.starts.push({ on: "event", platform: "ledger", event: "invoice.overdu", do: "Chase it" } as never);
  const said = (list: string[]) => inspect(b, events(list) as never).problems.filter((p) => p.at.endsWith(".event"));
  const [p] = said(["invoice.overdue", "payment.made"]); assert.equal(p!.level, "note"); assert.match(p!.says, /sends no event called "invoice\.overdu".*nearest: invoice\.overdue/); assert.equal(p!.fixes!.length > 0, true);
  assert.deepEqual(said([]), []); assert.deepEqual(said(["invoice.overdu"]), []);
});
test("a setting that was taken out is told of, stops nothing, and the fix takes it out", () => {
  for (const [patch, place] of [[{ approvals: { away: "stand-in" } }, "approvals.away"], [{ limits: { warn: 80 } }, "limits.warn"], [{ calls: { share: 10 } }, "calls.share"]] as const) {
    const p = at(patch, place); assert.equal(p.level, "note"); assert.match(p.says, /no setting .* any more, and nothing is done with it/); assert.deepEqual(mended(patch, place), []);
    assert.deepEqual(found(patch).filter((x) => x.level === "stop"), []);
  }
  assert.equal(at({ approvals: { awy: "x" } }, "approvals.awy").level, "stop");
});
test("a payment that names nobody cannot be added up, and the check says so where an amount decides something", () => {
  const ops = shelf(), pay = structuredClone(ops.get("ledger.payments.create")!); pay.body = { type: "object", fields: { amount: { type: "number" }, invoiceId: { type: "string" }, note: { type: "string" } }, required: ["amount"] };
  const own = { ...ops, get: (id: string) => (id === pay.id ? pay : ops.get(id)) } as never, notes = (w: object, more: object) => check(patched(read(CHASER).blueprint, { platforms: { ledger: { money: "whole" } }, tools: { pay: { name: "pay", use: "Pays an invoice and gives the payment", input: { id: { type: "text", about: "x" } }, steps: [{ id: "p", call: pay.id, with: { amount: 5, ...w } }] } }, ...more }) as never, own).filter((x) => /added up/.test(x.says));
  const two = { approvals: { two: { over: 1000, currency: "GBP", who: "osric.bell@brightwater.example" } } };
  const [p] = notes({ note: "Rent" }, two); assert.equal(p?.at, "tools.pay.steps.p.with"); assert.equal(p.level, "note"); assert.match(p.says, /neither who is paid nor what for, .*asking a second person looks at each one by itself/);
  assert.equal(notes({ note: "Rent" }, {}).length, 0); assert.equal(notes({ invoiceId: "input.id" }, two).length, 0);
  assert.equal(notes({ invoiceId: "input.id" }, { ...two, reach: [{ platform: "ledger", effects: ["money"] }] }).length, 0);
  delete pay.body.fields!.invoiceId; assert.match(notes({}, { ...two, reach: [{ platform: "ledger", effects: ["money"] }] }).find((x) => x.at === "reach.ledger")!.says, /1 call in its reach .*ledger\.payments\.create/);
});
