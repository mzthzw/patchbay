// Runs what Patchbay's own example of a product recall can do in a real n8n, with nobody's account: it is written to through its
// address, asks in Slack, and works in practice platforms, each through the sign-in of the person who wrote. The calls it makes,
// what its model is told and what a look-up in the handbook gives are held against the engine's own run of the same test.
//   N8N_BIN=... N8N_NODE=... N8N_HOME=... node test/exports/n8n/recall.ts [words of a test]
// Left out: tests of its clock and its mailbox, and those where time goes by, since nothing here can move n8n's clock.
import { cpSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Test } from "../../../src/blueprint/types.ts";
import { madeOf } from "../../../src/blueprint/used.ts";
import { toolCode } from "../../../src/exports/tool.ts";
import type { Whole } from "../../../src/exports/types.ts";
import { wholeOf } from "../../../src/exports/whole.ts";
import { keeperFor } from "../../../src/knowledge/index.ts";
import type { Operation } from "../../../src/catalogue/types.ts";
import type { Practice } from "../../../src/practice/index.ts";
import { servePractice } from "../../../src/practice/serve.ts";
import { scripted } from "../../../src/runtime/model.ts";
import { practiceWorld, runTest } from "../../../src/runtime/trial.ts";
import { REAL, repo } from "../../help/repo.ts";
import { CALLER, HOME, live, log, me, stage, until, URL_ } from "./live.ts";

const NAME = "product-recall", only = process.argv.slice(2).join(" ").toLowerCase(), r = await repo();
for (const d of ["agents", "rules", "knowledge"]) cpSync(join(REAL, "examples", NAME, d), join(r.root, d), { recursive: true });
for (const k of readdirSync(join(r.root, "knowledge"))) await r.run(`kb build ${k}`);
const its = wholeOf(r.root, NAME, r.shop.shelf), made = madeOf(r.root, NAME, r.shop.shelf), keeper = keeperFor(its.blueprint.knowledge!, { folder: join(r.root, "knowledge"), store: {} as never, read: async () => { throw new Error("nothing is read"); } });
// People write to it in Teams, which has no stand-in here. It is given an address of its own and Slack to ask in; its clock and its mailbox are shut.
const whole: Whole = { ...its, blueprint: { ...its.blueprint, fronts: [{ id: "api" }, { id: "slack" }], starts: its.blueprint.starts.filter((s) => s.on === "message") } };
const groups = [...new Set(its.books.flatMap((k) => Object.keys(k.groups ?? {})))], to = (g: string) => `C0${g.toUpperCase().replace(/\W/g, "")}`;

// None of its own tests looks anything up, so these do: one that the handbook answers, one that it does not, and one while it works.
const ines = its.blueprint.tests.find((t) => (t.person as { id?: string })?.id === "ines" && t.name.startsWith("A batch that NetSuite"))!, base = its.bases[0]!;
const looks: (Test & { asks: string[] })[] = [...base.tests.filter((t) => t.finds.length).slice(0, 2).map((t) => t.ask), "Who won the regatta at Port Sorrel?"].map((ask) => ({ ...ines, name: `Looks up: ${ask}`, asks: [ask], say: [ask], script: [{ use: "look_up", with: { ask } }, { say: "{results.look_up}" }] as Test["script"], then: [] }));
const plain = (s: unknown) => String(s ?? "").replace(/<<<[0-9a-f]{12}|[0-9a-f]{12}>>>/g, "|").replace(/\s+/g, " ").trim();

/** A GraphQL request is for the one field it asks for. Over HTTP practice takes the first call whose name stands anywhere in it, such as "fulfillmentOrder" in what an order gives back. */
const byField = (p: Practice): Practice => ({ platforms: p.platforms, on: (n: string) => p.on(n), transport: (n: string) => ({ send: (wire: Parameters<ReturnType<Practice["transport"]>["send"]>[0], op: Operation) => {
  const field = op.call.protocol === "graphql" ? /\{\s*(?:\w+\s*:\s*)?(\w+)/.exec(JSON.parse(String(wire.body)).query)?.[1] : undefined;
  return p.transport(n).send(wire, field === undefined ? op : p.on(n).calls().find((o) => o.call.action === field) ?? op);
} }) }) as unknown as Practice;

const settings = Object.fromEntries([...groups.map((g) => [`setting.asked.${g}`, to(g)]), ["setting.asked.keeper", to("keeper")]]);
await live(whole, { still: true, day: String(ines.today), settings }, async () => {
  let bad = 0;
  const all: (Test & { asks?: string[] })[] = [...looks, ...its.blueprint.tests.filter((t) => t.say?.length && t.say.every((x) => typeof x === "string") && !t.later)], ran: string[] = [];
  for (const [i, t] of all.entries()) {
    if (only && !t.name.toLowerCase().includes(only)) continue;
    const ours = t.asks ? undefined : await runTest(made, t), w = await practiceWorld(made, t, scripted([])), on = await servePractice(byField(w.practice)), from = Date.now(), wrong: string[] = [], by = t.approve;
    const named = typeof by === "object" ? { ...(t.people?.[by.by] as { id?: string; groups?: string[] }) } : undefined;
    const reads = (channel: string) => (typeof by === "object" ? (named!.groups?.some((g) => to(g) === channel) || named!.id === channel ? (by.yes ? "yes" : "no") : undefined) : by === "wait" ? undefined : by === "no" ? "no" : "yes");
    const now = stage.now = { practice: w.practice, url: on.url, test: t, script: scripted(structuredClone(t.script ?? []), (x) => w.practice.weather(x as never)), said: [], asked: [], questions: [], sent: [], results: {}, told: [], systems: [], reads } as unknown as NonNullable<typeof stage.now>;
    let waits = false;
    for (const say of t.say as string[]) {
      const before = now.asked.length, post = () => fetch(`${URL_}/webhook/${NAME}`, { method: "POST", headers: { "content-type": "application/json", "x-key": CALLER }, body: JSON.stringify({ say, session: `${i}-${from}`, person: me(t) }) });
      let done = false; const answer = (async () => { let got = await post(); await until("listening", async () => got.status !== 404 || (got = await post()).status !== 404, 60_000).catch(() => {}); now.said.push(String(((await got.json().catch(() => ({}))) as { text?: string }).text ?? "")); })().finally(() => { done = true; });
      answer.catch((e) => { wrong.push(`it was not answered: ${(e as Error).message}`); });
      // Where nobody is there to say yes, it goes on waiting, as it should, and so does whoever wrote.
      await until("the answer", async () => done || (waits = now.asked.slice(before).some((a) => !reads(a.to ?? "")) && Date.now() > from + 10_000), 240_000).catch((e) => { wrong.push((e as Error).message); });
      if (waits) break;
    }
    const log_ = w.practice.log(), ops = new Set(its.blueprint.tools.flatMap((x) => toolCode(whole, x).calls).map((c) => c.id));
    if (!t.asks) {
      // Done is done: SOAP says 200 where practice writes down 201. How often one that is down was tried again is n8n's own affair.
      const down = (n?: number) => (!n || n >= 500 ? "down" : n < 300 ? "done" : n), mine = log_.filter((e) => ops.has(e.call) && e.status !== 501).map((e) => `${e.call} ${down(e.status)}`).sort(), steps = ours!.runs.flatMap((x) => x.steps).filter((s) => s.kind === "call" && s.call && s.status !== undefined && s.state !== "passed over");
      const theirs = steps.map((s) => `${its.calls[s.call!]?.id ?? s.call} ${down(s.status)}`).sort(), count = (l: string[]) => l.reduce<Record<string, number>>((o, x) => ({ ...o, [x]: x.endsWith(" down") ? 1 : (o[x] ?? 0) + 1 }), {}), a = count(mine), e = count(theirs);
      // The engine reads ahead while n8n takes one step after the other, so n8n may read less, and never more. What practice cannot work out says nothing of either.
      const read = (k: string) => k.endsWith(" done") && its.calls[k.split(" ")[0]!]?.effect === "read";
      for (const k of new Set([...mine, ...theirs])) if (read(k) ? (a[k] ?? 0) > (e[k] ?? 0) : a[k] !== e[k]) wrong.push(`${k}: n8n ${a[k] ?? 0}, the engine ${e[k] ?? 0}`);
      if (!waits && now.said.length && ours!.said?.at(-1) !== undefined && plain(now.said.at(-1)) !== plain(ours!.said.at(-1))) wrong.push(`it said ${plain(now.said.at(-1)).slice(0, 300)} and not ${plain(ours!.said.at(-1)).slice(0, 300)}`);
      for (const x of t.then) {
        if ("calls" in x && x.times !== undefined && !x.with) { const hits = log_.filter((c) => c.call === x.calls && c.status < 400).length; if (hits !== x.times) wrong.push(`${x.calls} was made ${hits} times and not ${x.times}`); }
        if ("never" in x) { const re = new RegExp(`^${x.never.replace(/[.]/g, "\\.").replace(/\*/g, ".*")}$`), hit = log_.find((c) => re.test(c.call)); if (hit) wrong.push(`${hit.call} was made`); }
        if ("asks" in x && now.asked.length > 0 !== x.asks) wrong.push(`it asked ${now.asked.length} times`);
        if ("answer" in x && !waits && !now.said.some((s) => plain(s).toLowerCase().includes(plain(x.answer).toLowerCase()))) wrong.push(`it said ${JSON.stringify(now.said).slice(0, 400)}`);
      }
      const down_ = (n: number) => n > 0 && n < 500;
      // Each call goes out with the sign-in of whoever wrote, and with nobody else's.
      const other = log_.filter((e) => !e.call.startsWith("twilio.") && down_(e.status) && e.as !== (me(t).id as string)); if (other.length) wrong.push(`${other[0]!.call} was signed in as ${other[0]!.as ?? "nobody"}`);
    } else for (const [n, ask] of t.asks.entries()) {
      const own = (await keeper.look({ ask }, me(t))).text, told: any = [JSON.parse(String(now.told[n] ?? "null"))].flat()[0], got = told?.result ?? told;
      if (plain(got) !== plain(own)) wrong.push(`the look-up gave ${plain(got).slice(0, 300)} and not ${plain(own).slice(0, 300)}`);
      if (!now.system?.includes(keeper.prompt)) wrong.push("the model is not told what it can look up");
    }
    // Its book has sentences for what it says, so each answer goes past the second reader before anybody has it.
    if (!waits && now.system && now.said.some(Boolean) && !now.judged) wrong.push("no answer was read against the rules that are sentences");
    if (wrong.length) { bad++; writeFileSync(join(HOME, `failed-${i}.json`), JSON.stringify({ wrong, told: now.told, said: now.said, asked: now.asked, sent: now.sent, system: now.system, log: log_ }, null, 2)); } else ran.push(t.name);
    log(`${wrong.length ? "NOT " : "ok  "}${t.name} (${Math.round((Date.now() - from) / 100) / 10} s, ${log_.length} calls, asked ${now.asked.map((a) => a.to).join(", ") || "nobody"}${waits ? ", and waits" : ""})${wrong.map((x) => `\n     ${x}`).join("")}`);
    await on.close(); delete stage.now;
  }
  log(bad ? `${bad} did not pass, ${ran.length} did` : `All ${ran.length} passed`);
  rmSync(r.root, { recursive: true, force: true });
  return !bad;
});
