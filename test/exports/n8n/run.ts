// Runs the tests of an agent in a real n8n, message by message, and holds the calls it made and what its model was told against
// the engine's own run of the same test.
//   N8N_BIN=... N8N_NODE=... N8N_HOME=... node test/exports/n8n/run.ts [words of a test]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { toolCode } from "../../../src/exports/tool.ts";
import { servePractice } from "../../../src/practice/serve.ts";
import { scripted } from "../../../src/runtime/model.ts";
import { holds, practiceWorld, runTest } from "../../../src/runtime/trial.ts";
import { harder } from "../harder.ts";
import { sample } from "../sample.ts";
import { HOME as N8N_HOME, live, log, me, stage, until, write } from "./live.ts";

const only = process.argv.slice(2).join(" ").toLowerCase(), { whole, made } = sample("late-invoices"), b = whole.blueprint;
await live(whole, { still: true }, async ({ out }) => {
  const plan = JSON.parse(readFileSync(join(out, "workflows/agent.json"), "utf8")), hears = plan.nodes.find((n: any) => n.type.endsWith("slackTrigger"));

  let bad = 0;
  const all = [...b.tests.map((t) => ({ t, own: true })), ...harder(b.tests).map((t) => ({ t, own: false }))];
  for (const [i, { t, own }] of all.entries()) {
    if (only && !t.name.toLowerCase().includes(only)) continue;
    const ran = await runTest(made, t), w = await practiceWorld(made, t, scripted([])), on = await servePractice(w.practice), from = Date.now();
    const now = stage.now = { practice: w.practice, url: on.url, test: t, script: scripted(structuredClone(t.script ?? []), (x) => w.practice.weather(x as never)), said: [], asked: [], questions: [], sent: [], results: {}, told: [], systems: [] } as NonNullable<typeof stage.now>;
    for (const x of t.weather ?? []) w.practice.weather(x);
    for (const [n, say] of (t.say ?? []).entries()) {
      const before = stage.now!.said.length;
      await write(hears.webhookId, me(t).id, typeof say === "string" ? say : say.say, `D0TEST${i}${from}`, n);
      await until("the answer", async () => stage.now!.said.length > before, 240_000).catch((e) => { log(`   ${e.message}`); });
    }
    // The same calls with the same values, in the same order. Reads that only the rules make are not steps of a tool.
    const ops = new Map(b.tools.flatMap((x) => toolCode(whole, x).calls).map((c) => [c.id, c])), flat = (v: unknown): unknown => (Array.isArray(v) && v.every((x) => typeof x !== "object") ? v.join(",") : Array.isArray(v) ? v.map(flat) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flat(x)])) : String(v));
    const made_ = now.sent.flatMap((s) => { for (const [id, c] of ops) { const names: string[] = [], re = new RegExp(`^${`${c.use.id}${c.url.replace(/^https?:\/\/[^/]+/, "").replace(/^\/api(?=\/chat)/, "")}`.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\+?([^}]+)\}/g, (_, n) => { names.push(n); return "([^/]+)"; })}$`), m = re.exec(s.path); if (m && c.op.call.method === s.method) return [{ call: id, status: s.status, given: flat({ ...Object.fromEntries(names.map((n, k) => [n, m[k + 1]])), ...s.query, ...(s.body ?? {}) }) }]; } return []; });
    const theirs = ran.runs.flatMap((r) => r.steps).filter((s) => s.kind === "call" && s.call && (s.state !== "refused" || s.status !== undefined) && s.state !== "passed over").map((s) => ({ call: s.call!, status: s.status, given: flat(s.send ?? {}) }));
    const wrong: string[] = [];
    // A call that was not answered well is tried again by both, and the engine keeps one line for it, with how the last try ended.
    // Practice drops the line and says 503 by turns, so which of the two the last try met is chance. Both mean it is down.
    const down = (n?: number) => (!n || n === 502 || n === 503 ? 0 : n), plainer = (x: string) => x.replace(/\w+ (is not working at the moment|answered with a fault of its own) \(503[^)]*\)/, (m) => `${m.split(" ")[0]} could not be reached`);
    const again = <T extends { call: string; given: unknown }>(l: T[]): T[] => l.filter((c, n) => JSON.stringify([c.call, c.given]) !== JSON.stringify([l[n + 1]?.call, l[n + 1]?.given])), mine = own ? made_ : again(made_), tool = ran.runs.flatMap((r) => r.steps).find((s) => s.kind === "tool") as { got?: unknown; says?: string } | undefined, squeeze = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();
    if (mine.length !== theirs.length) wrong.push(`n8n made ${mine.length} calls (${mine.map((x) => x.call).join(", ")}), the engine ${theirs.length} (${theirs.map((x) => x.call).join(", ")})`);
    theirs.forEach((x, n) => { if (mine[n] && (mine[n]!.call !== x.call || (x.status !== undefined && down(mine[n]!.status) !== down(x.status)) || !holds(mine[n]!.given, x.given))) wrong.push(`call ${n + 1}: ${JSON.stringify(mine[n])} and not ${JSON.stringify(x)}`); });
    // What the model is told: the same answer, or the same reason in the same words.
    if (tool) { const [told] = [JSON.parse(String(now.told[0] ?? "null"))].flat() as { result?: unknown; "not done"?: string }[]; if (tool.got !== undefined ? JSON.stringify(flat(told?.result)) !== JSON.stringify(flat(tool.got)) : tool.says && plainer(squeeze(told?.["not done"])) !== plainer(squeeze(tool.says))) wrong.push(`the model was told ${JSON.stringify(told)} and not ${JSON.stringify(tool.got ?? tool.says)}`); }
    if (own) for (const x of t.then) {
      if ("calls" in x) { const hits = mine.filter((c) => c.call === x.calls && (!x.with || holds(c.given, flat(x.with)))); if (x.times === undefined ? !hits.length : hits.length !== x.times) wrong.push(`${x.calls} was made ${hits.length} times`); }
      if ("never" in x && mine.some((c) => c.call === x.never)) wrong.push(`${x.never} was made`);
      if ("asks" in x && !now.asked.length) wrong.push("it did not ask");
      if ("answer" in x && !now.said.some((s) => s.toLowerCase().includes(x.answer.toLowerCase()))) wrong.push(`it said ${JSON.stringify(now.said)}`);
    }
    if (wrong.length) { bad++; writeFileSync(join(N8N_HOME, `failed-${i}.json`), JSON.stringify({ wrong, told: now.told, said: now.said, asked: now.asked, sent: now.sent, system: now.system }, null, 2)); }
    log(`${wrong.length ? "NOT " : "ok  "}${t.name} (${Math.round((Date.now() - from) / 100) / 10} s, ${mine.length} calls, asked ${now.asked.length})${wrong.map((x) => `\n     ${x}`).join("")}`);
    await on.close(); delete stage.now;
  }
  log(bad ? `${bad} did not pass` : "All passed");
  return !bad;
});
