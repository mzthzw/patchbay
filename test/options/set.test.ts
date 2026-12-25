import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { full, told } from "../../src/options/full.ts";
import { faults, fixedOf, houseOf, setHouse } from "../../src/options/house.ts";
import { said, takes, typed, wrong } from "../../src/options/kinds.ts";
import { option, options } from "../../src/options/index.ts";
import { GONE } from "../../src/options/read.ts";
import { search, set, shown, stands } from "../../src/options/shown.ts";
import { companyOf, weekCron } from "../../src/options/company.ts";
import { forCompany } from "../../src/options/shown.ts";
import type { House } from "../../src/options/types.ts";

const agent = (more: Partial<Blueprint> = {}): Blueprint => ({ patchbay: 1, name: "chaser", title: "Late invoices", job: "Finds late invoices", instructions: "Look them up.", model: { id: "claude-opus-5-6", effort: "medium" }, starts: [{ on: "message" }], platforms: [{ id: "xero", as: "person", auth: "oauth-code" }], tools: [], rules: { ask: { send: "always" } }, fronts: [{ id: "slack" }], host: { id: "local" }, tests: [], ...more } as Blueprint);
const house = (more: Partial<House> = {}): House => ({ patchbay: 1, name: "company", title: "Harrow & Finch", set: {}, ...more });
const look = (b: Blueprint, id: string, h?: House) => shown({ blueprint: b, house: h }).find((s) => s.id === id)!;

test("the agent's word stands over the company's, unless it is fixed", () => {
  const b = agent({ answers: { length: "full" } } as never), h = house({ set: { "answers.length": "line", "answers.manner": "formal" } });
  assert.deepEqual(stands(look(b, "answers.length", h)), { value: "full", by: "agent" });
  assert.deepEqual(stands(look(b, "answers.manner", h)), { value: "formal", by: "company" });
  assert.deepEqual(stands(look(b, "answers.length")), { value: "full", by: "agent" });
  const f = { ...h, fixed: ["answers.length"] };
  assert.deepEqual(stands(look(b, "answers.length", f)), { value: "line", by: "company" }); assert.equal((full(b, f) as any).answers.length, "line");
  assert.throws(() => set({ blueprint: b, house: f }, "answers.length", "short"), /Harrow & Finch has settled this/);
});
test("full gives the usual values, the same object again, and leaves the agent as it was", () => {
  const b = agent(), was = JSON.stringify(b), a = full(b) as any;
  assert.equal(a.answers.manner, "plain"); assert.equal(a.calls.timeout, 30); assert.equal(full(b), a); assert.equal(full(a), a); assert.equal(JSON.stringify(b), was);
  assert.equal(a.host.options, undefined, "a host with no settings gets none");
  assert.equal((full(agent({ fronts: [{ id: "whatsapp" }] })) as any).answers.manner, "warm");
});
test("the model is told what applies, and not what does not", () => {
  const says = told(agent()).join("\n"); assert.match(says, /one colleague to another/); assert.doesNotMatch(says, /On a call|\{value\}|undefined|null/);
  assert.match(told(agent({ fronts: [{ id: "voice" }] })).join("\n"), /On a call/);
  assert.match(told(agent({ answers: { neverSay: ["we guarantee"] } } as never)).join("\n"), /Never write any of these, in any form: we guarantee/);
});
test("a value is put in and taken out again, and nothing else moves", () => {
  const b = agent(), one = set({ blueprint: b }, "answers.length", "line"); assert.equal((one.blueprint as any).answers.length, "line"); assert.match(one.did, /A line or two/);
  assert.deepEqual((set({ blueprint: one.blueprint }, "answers.length", null).blueprint as any).answers, {});
  assert.throws(() => set({ blueprint: b }, "answers.length", "huge"), /choose one of line, short or full/);
  assert.throws(() => set({ blueprint: b }, "answers.lenght", "line"), /nearest: answers.length/);
});
test("a setting there is one of for each platform says which", () => {
  const b = agent({ platforms: [{ id: "xero", as: "person", auth: "oauth-code" }, { id: "slack", as: "person", auth: "oauth-code" }] });
  assert.throws(() => set({ blueprint: b }, "platforms.as", "service"), /platforms.as\[xero\]/);
  assert.deepEqual(set({ blueprint: b }, "platforms.as[slack]", "service").blueprint.platforms.map((p) => p.as), ["person", "service"]);
});
test("memory comes with what it keeps, and goes with it", () => {
  const b = set({ blueprint: agent() }, "memory.person-keep", "How they like reports").blueprint; assert.deepEqual(b.memory, [{ about: "person", keep: "How they like reports", days: 180 }]);
  assert.equal(set({ blueprint: b }, "memory.person-keep", null).blueprint.memory, undefined);
});
test("who is told and who takes over come first, and what goes with them after", () => {
  for (const [id, v, part] of [["records.tell-every", 30, "watch"], ["handover.meanwhile", "draft", "handover"]] as const) {
    assert.throws(() => set({ blueprint: agent() }, id, v), /say who first/); assert.ok(!shown({ blueprint: agent() }, { group: id.split(".")[0] as "records" }).some((x) => x.id === id));
    const to = { who: "Ines Corley", where: { bench: true as const } }, a = { blueprint: agent({ [part]: part === "watch" ? { tell: to } : { to: [to] } } as never) }, b = set(a, id, v).blueprint as unknown as Record<string, Record<string, unknown>>;
    assert.ok(shown(a, { group: id.split(".")[0] as "records" }).some((x) => x.id === id)); assert.equal(Object.values(b[part]!).at(-1), v);
  }
  const { watch } = set({ blueprint: agent({ watch: { tell: { who: "Ines Corley", where: { bench: true } } } } as never) }, "records.tell-empty", false).blueprint; assert.deepEqual(watch!.about, { empty: false });
});
test("typed words become values", () => {
  const t = (id: string, s: string) => typed(option(id)!.value, s);
  assert.equal(t("approvals.remind", "4 h"), "4 hours"); assert.equal(t("approvals.remind", "an hour"), "1 hour"); assert.equal(t("limits.sends", "1,000"), 1000); assert.equal(t("release.share", "20%"), 20);
  assert.deepEqual(t("answers.advice", "Health, tax"), ["health", "tax"]); assert.deepEqual(t("answers.never-say", "none"), []); assert.equal(t("answers.links", "off"), false);
  assert.equal(wrong({ is: "time" }, typed({ is: "time" }, "6pm")), undefined); assert.equal(typed({ is: "time" }, "6pm"), "18:00"); assert.equal(typed({ is: "time" }, "12am"), "00:00");
  assert.match(wrong(option("limits.sends")!.value, 0)!, /at least 1/); assert.equal(said(option("limits.sends")!.value, 1000), "1,000");
});
test("a setting of several fields is typed in words, and reads back as it is said", () => {
  const k = (id: string) => option(id)!.value, t = (id: string, s: string) => typed(k(id), s);
  assert.deepEqual(t("starts.quiet", "20:00 to 8am"), [{ from: "20:00", to: "08:00" }]); assert.deepEqual(t("starts.quiet", "from 8pm until 08:00, weekend, Europe/Dublin"), [{ from: "20:00", to: "08:00", days: ["weekend"], zone: "Europe/Dublin" }]);
  assert.deepEqual(t("starts.quiet", "20:00-08:00 weekdays; 18:00 to 10:00 weekend"), [{ from: "20:00", to: "08:00", days: ["weekdays"] }, { from: "18:00", to: "10:00", days: ["weekend"] }]); assert.deepEqual(t("starts.quiet", "none"), []);
  assert.deepEqual(t("approvals.two", "£5,000"), { over: 5000, currency: "GBP" }); assert.deepEqual(t("approvals.two", "over 5k EUR, the second finance@fernmill.example"), { over: 5000, currency: "EUR", who: "finance@fernmill.example" });
  assert.deepEqual(t("limits.amount", "at most 250 USD"), { most: 250, currency: "USD" }); assert.match(wrong(k("limits.amount"), t("limits.amount", "250"))!, /^Currency: it is missing/);
  assert.deepEqual(t("limits.amount", '{"most":1,"currency":"GBP"}'), { most: 1, currency: "GBP" });
  // What cannot be read whole is not half taken.
  for (const s of ["1.234,50 EUR", "a lot", "250 GBP unless it is Friday"]) assert.ok(wrong(k("limits.amount"), t("limits.amount", s)), s);
  const like: Record<string, unknown> = { time: "07:30", number: 60, text: "Fern", list: ["Fern", "Moss"] }, pick: Record<string, string> = { currencies: "GBP", zones: "Europe/London" };
  for (const o of options()) if (o.value.is === "rows") {
    const one = Object.fromEntries(Object.entries(o.value.fields).map(([f, d]) => [f, d.value.is === "choice" ? (d.value.many ? [d.value.of[0]!.id] : d.value.of[0]!.id) : d.value.is === "pick" ? pick[d.value.from] ?? "Finance" : like[d.value.is]])), v = o.value.single ? one : [one];
    assert.equal(wrong(o.value, v), undefined, o.id); assert.deepEqual(typed(o.value, said(o.value, v)), v, `${o.id}: ${said(o.value, v)}`);
    const words = /such as "([^"]+)"/.exec(takes(o.value))![1]!; assert.equal(wrong(o.value, typed(o.value, words)), undefined, `${o.id}: ${words}`); assert.doesNotMatch(takes(o.value), /[{}]|JSON/);
  }
});
test("settings are found by the words people use", () => { for (const [w, id] of [["quiet hours", "starts.quiet"], ["how long answers", "answers.length"], ["recording calls", "voice.record"], ["holidays", "starts.holidays"], ["logo", "front.logo"]] as const) assert.ok(search(w).slice(0, 3).some((o) => o.id === id), `${w}: ${search(w).slice(0, 3).map((o) => o.id)}`); });
test("the company's file keeps its comments, and what is fixed reaches every call", () => {
  const root = mkdtempSync(join(tmpdir(), "patchbay-options-")); assert.equal(houseOf(root), undefined);
  setHouse(root, "company", "rules.delete", "always", { fixed: true, title: "Harrow & Finch" });
  const file = join(root, "options/company.yaml"); writeFileSync(file, readFileSync(file, "utf8").replace("fixed:", "# Agreed in March\nfixed:") + "access:\n  xero:\n    usual:\n      delete: no\n");
  setHouse(root, "company", "answers.manner", "formal"); assert.match(readFileSync(file, "utf8"), /# Agreed in March/);
  assert.deepEqual(fixedOf(houseOf(root)), { ask: { delete: "always" }, access: { xero: { usual: { delete: "no" } } } });
  setHouse(root, "company", "rules.delete", null); assert.deepEqual(houseOf(root)!.set, { "answers.manner": "formal" }); assert.deepEqual(houseOf(root)!.fixed ?? [], []);
  mkdirSync(join(root, "options"), { recursive: true }); writeFileSync(file, "patchbay: 1\nname: company\nset:\n  answers.manner: loud\n"); assert.throws(() => houseOf(root), /How it sounds: choose one of/);
  assert.match(faults({ patchbay: 1, set: {}, fixed: ["answers.length"] })[0]!, /nothing is set for it/);
});
test("a company's file that names a setting there is no more still opens", () => {
  const root = mkdtempSync(join(tmpdir(), "patchbay-options-")); mkdirSync(join(root, "options")); writeFileSync(join(root, "options/company.yaml"), "patchbay: 1\nname: company\nset:\n  approvals.away: true\n  limits.warn: 70\n  answers.manner: formal\nfixed: [limits.warn, answers.manner]\n");
  const h = houseOf(root)!; assert.deepEqual([h.set, h.fixed], [{ "answers.manner": "formal" }, ["answers.manner"]]); for (const id of Object.keys(GONE)) assert.equal(option(id), undefined, id);
});
test("what is true of the company is kept beside its settings, and checked", () => {
  const root = mkdtempSync(join(tmpdir(), "patchbay-options-"));
  setHouse(root, "company", "company.zone", "Europe/Berlin"); setHouse(root, "company", "company.week", ["sun", "mon", "tue", "wed", "thu"]); setHouse(root, "company", "company.signs", { name: "Ines Falk", email: "ines@harrowfinch.example" });
  const c = companyOf(houseOf(root)); assert.equal(c.zone, "Europe/Berlin"); assert.equal(weekCron(c), "0-4"); assert.equal(weekCron({}), "1-5"); assert.equal(weekCron({ week: ["mon", "wed"] }), "1,3");
  assert.throws(() => setHouse(root, "company", "company.zone", "Atlantis"), /Time zone: give a time zone/); assert.throws(() => setHouse(root, "company", "company.zone", "UTC", { fixed: true }), /nothing in an agent to fix/);
});
test("the company's page gets every setting that can be said for all, with its own word laid in", () => {
  const all = forCompany(house({ set: { "answers.manner": "formal" }, fixed: ["answers.manner"] })), m = all.find((s) => s.id === "answers.manner")!;
  assert.equal(m.now, "formal"); assert.equal(m.house!.fixed, true); assert.ok(all.every((s) => s.used)); assert.ok(!all.some((s) => s.id === "answers.name" || s.id.startsWith("platforms.")));
});
