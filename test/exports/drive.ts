// Runs what an exporter writes for a tool and its rules the way a workflow does: every turn starts from plain data, every
// call goes over HTTP to the practice platforms, and each question is answered by the test.
import { helpersFor, CHECK, STEPS } from "../../src/exports/code/js.ts";
import { rulesCode } from "../../src/exports/rules.ts";
import { toolCode } from "../../src/exports/tool.ts";
import type { Whole } from "../../src/exports/types.ts";
import { tokenFor } from "../../src/practice/index.ts";
import type { Person } from "../../src/runtime/ports.ts";
import { hostOf } from "../../src/runtime/wire.ts";

// Every use of a tool is one of its own, as every run of a workflow is.
let runs = 0;
const again = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)) as T);
type Step = { do: string; state: any; [k: string]: any };
export interface Sent { call: string; given: unknown; status: number }
export interface Driven { out: { result?: unknown; "not done"?: string; notes?: string[] }; sent: Sent[]; asked: { key: string; label: string; text: string; until?: string }[] }

export function opened(whole: Whole) {
  const rules = rulesCode(whole), tools = new Map(whole.blueprint.tools.map((t) => [t.name, toolCode(whole, t)]));
  const checkIt = new Function(`${rules.js}\n${helpersFor(rules.js, ["check"], CHECK)}\nreturn (was, back) => check(rules, was, back);`)() as (was: unknown, back: unknown[]) => Step;
  const turns = new Map([...tools].map(([name, t]) => [name, new Function(`${t.js}\n${helpersFor(t.js, ["turn", "begin"], STEPS)}\nreturn (was, back) => turn(tool, calls, was.begin ? begin(tool, was.begin, was.input, was.once) : was, back);`)() as (was: unknown, back: unknown[]) => Promise<Step>]));
  return { rules, tools, checkIt, turns };
}

export async function drive(whole: Whole, on: { url: string; now: number; person: Person; conversation?: string; answer(ask: { key: string; label: string }): { yes?: boolean; late?: boolean; by?: unknown }; counts?: Map<string, number>; reader?(check: any): unknown }, name: string, input: Record<string, unknown>): Promise<Driven> {
  const { rules, tools, checkIt, turns } = opened(whole), made = tools.get(name)!, sent: Sent[] = [], asked: Driven["asked"] = [], counts = on.counts ?? new Map<string, number>();
  const today = new Date(on.now).toISOString().slice(0, 10), setting = Object.fromEntries(Object.entries(whole.blueprint.settings ?? {}).map(([k, x]) => [k, x.value]));
  const send = async (call: { op: { call: { method: string } }; use: { id: string; as: string; alias?: string }; url: string; how?: Record<string, unknown> }, r: any) => {
    const path = call.url.slice(new URL(call.url.replace(/\{[^}]+\}/g, "x")).origin.length).replace(/\{\+?([^}]+)\}/g, (_, n: string) => r.path[n]);
    const own = path.slice(platformPath(whole, call.use.id).length);
    let res: Response;
    try { res = await fetch(`${on.url}/${call.use.alias ?? call.use.id}${own}${r.query}`, { method: call.op.call.method, headers: { authorization: `Bearer ${tokenFor(call.use.as === "person" ? on.person.id : undefined)}`, "xero-tenant-id": "1", ...(r.body !== undefined ? { "content-type": String(call.how?.media ?? "application/json") } : {}), ...r.headers }, ...(r.body !== undefined ? { body: typeof r.body === "string" ? r.body : JSON.stringify(r.body) } : {}) }); } catch { return { error: "could not be reached" }; }
    return { statusCode: res.status, headers: Object.fromEntries(res.headers), body: await res.text() };
  };
  let state: any = { begin: { person: on.person, today, now: new Date(on.now).toISOString(), setting }, input, once: `k${++runs}` }, back: unknown[] = [];
  for (let i = 0; i < 200; i++) {
    const now = again(await turns.get(name)!(again(state), again(back)));
    ({ state } = now);
    if (now.do === "done") return { out: now.out, sent, asked };
    if (now.do === "wait") { back = []; continue; }
    if (now.do === "show") throw new Error("not driven here");
    if (now.do === "call") {
      const how = made.calls.find((c) => c.step === now.step)!;
      back = [];
      for (const [k, r] of now.requests.entries()) { const reply = await send(how, r); sent.push({ call: how.id, given: now.calls[k].given, status: reply.statusCode ?? 0 }); back.push(reply); }
      continue;
    }
    let was: any = { writes: now.writes, ...(now.before ? { before: now.before } : {}), yes: state.yes, scope: state.scope, conversation: on.conversation ?? "c", now: on.now }, heard: unknown[] = [];
    for (let n = 0; ; n++) {
      if (n > 60) throw new Error("the rules went round and round");
      const v = again(checkIt(again(was), again(heard)));
      was = v.state;
      if (v.do === "yes") { for (const c of v.count) counts.set(c.key, c.n); back = [{ go: "yes", writes: v.writes, yes: v.yes }]; break; }
      if (v.do === "stop") { back = [{ go: "stop", tell: v.tell }]; break; }
      if (v.do === "count") heard = v.keys.map((key: string) => ({ key, n: counts.get(key) ?? 0 }));
      else if (v.do === "read") { const r = rules.reads.find((x) => x.id === v.call)!, url = toolUrl(whole, r); heard = [await send({ ...r, url }, v.request)]; sent.push({ call: r.id, given: "rule", status: (heard[0] as any).statusCode ?? 0 }); } else if (v.do === "reader") heard = [on.reader?.(v.check)]; else { asked.push(v.ask); heard = [on.answer(v.ask)]; }
    }
  }
  throw new Error("it went round and round");
}
const toolUrl = (whole: Whole, r: { op: any; use: any }) => hostOf(r.op, whole.platforms[r.use.id]!) + r.op.call.path;
const platformPath = (whole: Whole, id: string) => { const host = whole.platforms[id]!.host.replace(/\{[^}]+\}/g, "x"); return new URL(host).pathname.replace(/\/$/, ""); };
