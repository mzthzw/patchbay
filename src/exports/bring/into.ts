// What was read, made into parts of an agent. The steps go into its instructions in their order; the calls that are sure become
// tools; waits and yeses make a flow, since instructions cannot wait. Whatever is not carried over stands in `left`.
import type { Shelf } from "../../blueprint/shelf.ts";
import type { Blueprint, Start } from "../../blueprint/types.ts";
import type { FlowStep } from "../../flows/types.ts";
import { inspect } from "../../blueprint/check.ts";
import { jobTests } from "../../guide/jobs.ts";
import { asking, callOf, EMPTY, joined, rights, theWork, toolOf, withCalls } from "../../guide/lay.ts";
import type { Plan } from "../../guide/types.ts";
import { cut, lead, spaced, uniq } from "../../guide/words.ts";
import { appOf, callAt, callFor } from "./match.ts";
import { slug, type Clean, type Deed, type Seen, type Step } from "./seen.ts";

export interface Known { shelf: Shelf; /** Ids of what a platform tells about by itself. */ events: (platform: string) => { id: string; says?: string }[] }
export interface Into { platforms: string[]; patch: Partial<Blueprint>; left: string[] }
const MODELS = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"];

export function into(seen: Seen, clean: Clean, { shelf, events }: Known): Into {
  const left = [...seen.left], calls: { call: string; from: string }[] = [], platforms: string[] = [], add = (id: string) => { if (!platforms.includes(id)) platforms.push(id); }, unknown = new Map<string, string[]>(), unsure = new Map<string, string[]>();
  const byHand = new Map<string, string[]>();
  const put = (m: Map<string, string[]>, k: string, v: string) => m.set(k, uniq([...(m.get(k) ?? []), v]));
  const match = (d: Deed, name: string) => {
    if (d.http) { const hit = callAt(shelf, d.http.method, d.http.url), app = hit ? undefined : d.app === "http" ? undefined : appOf(shelf, d.app); if (hit) add(hit.platform); else if (app) add(app.platform); if (hit?.call) calls.push({ call: hit.call, from: name }); else if (hit || app) put(unsure, shelf.platform((hit ?? app)!.platform)!.name, name); else put(unknown, /^https?:\/\/([\w.-]+)/.exec(d.http.url)?.[1] ?? "an address", name); return; }
    const app = appOf(shelf, d.app); if (!app) { put(unknown, d.called || spaced(d.app), name); return; }
    add(app.platform); const call = callFor(shelf, app, d); if (call) calls.push({ call, from: name }); else put(unsure, app.name, name);
  };
  for (const s of [...seen.steps, ...seen.tools]) if (s.deed) match(s.deed, s.name);

  // ---- what sets it going
  const b = structuredClone(EMPTY) as Blueprint; b.title = seen.name; b.name = "";
  for (const s of seen.starts) {
    let start: Start = s.start;
    if (start.on === "event") {
      const app = s.app ? appOf(shelf, s.app) : undefined; if (!app) { left.push(`It started on something new in ${s.app ? spaced(s.app).replace(/\b\w/g, (c) => c.toUpperCase()) : "another system"}, which is not in the catalogue. Choose another start on the Starts page.`); continue; }
      add(app.platform); const flat = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, ""), all = events(app.platform), hit = all.find((e) => flat(e.id) === flat(start.on === "event" ? start.event : "")), mail = /^(gmail|microsoft-graph)$/.test(app.platform) && !/event|calendar|file/i.test(start.event);
      const event = hit?.id ?? (mail ? "message.received" : slug(spaced(start.event)).replace(/-/g, "_") || "changed"); if (!hit && !mail) left.push(`It starts on “${spaced(start.event) || "something new"}” in ${app.name}. See on the Starts page that this is the event you mean.`);
      start = { ...start, platform: app.platform, event };
    }
    if ("do" in start && s.first) start = { ...start, do: `Do the work from step ${s.first + 1}` };
    if (!b.starts.some((x) => JSON.stringify(x) === JSON.stringify(start)) && !(start.on === "agent" && b.starts.some((x) => x.on === "agent"))) b.starts.push(start);
    if (s.front && !b.fronts.some((f) => f.id === s.front)) b.fronts.push({ id: s.front });
  }
  if (!b.starts.length) b.starts.push({ on: "message" });
  if (b.starts.some((s) => s.on === "message") && !b.fronts.length) b.fronts.push({ id: "web" });

  // ---- what it can do
  let x: Blueprint = b;
  for (const id of platforms) if (shelf.count(id)) x = joined(x, id, shelf); else left.push(`${shelf.platform(id)!.name} is known here, and its calls are not. No tool was made for it.`);
  // A tool that would not work as it stands is no help: it is named, and left to be made by hand.
  const bare = x, made = (without: Set<string>) => asking(rights(withCalls(bare, uniq(calls.map((c) => c.call)).filter((c) => !without.has(c)), shelf), shelf), shelf), broken = new Set<string>();
  x = made(broken);
  for (const p of x.tools.length ? inspect(x, shelf).problems : []) { const t = p.level === "stop" && /^tools\.([^.]+)/.exec(p.at)?.[1], had = t ? x.tools.find((y) => y.name === t) : undefined, call = had && callOf(had); if (call) broken.add(call); }
  if (broken.size) x = made(broken);
  const tests = x.tools.length ? jobTests(x, shelf) : []; if (tests.length) { const names = new Set(tests.map((t) => t.name)); x.tests = [...uniq(tests, (t) => t.name), ...x.tests.filter((t) => !names.has(t.name))]; }
  for (const c of calls) if (!toolOf(x, shelf.get(c.call)!.id)) put(broken.has(shelf.get(c.call)!.id) ? byHand : unsure, shelf.platform(c.call.split(".")[0]!)!.name, c.from);
  const some = (all: string[]) => `${all.slice(0, 5).map((n) => `“${n}”`).join(", ")}${all.length > 5 ? ` and ${all.length - 5} more` : ""}`;
  for (const [app, all] of unsure) left.push(`${some(all)}: which call of ${app} this was is not certain. Choose it on the Tools page.`);
  for (const [app, all] of byHand) left.push(`${some(all)}: what to send to ${app} depends on your own fields there. Make this tool on the Tools page.`);
  // Where people write to it, it answers there without a call.
  for (const f of x.fronts) for (const [app, all] of unknown) if (app.toLowerCase() === f.id) { unknown.delete(app); left.push(`${some(all)} wrote in ${app}. The agent answers there by itself, and needs no tool for it.`); }
  for (const [app, all] of unknown) left.push(`${some(all)}: ${/^[\w-]+(\.[\w-]+)+$|^localhost$/.test(app) || app === "an address" ? `no platform in the catalogue is at ${app}` : `${app} is not in the catalogue`}. No tool was made for it.`);

  // ---- how it works
  const lines: string[] = [], single = seen.steps.length === 1 && seen.steps[0]!.told ? seen.steps[0]! : undefined, tool = (s: Step) => { const c = calls.find((y) => y.from === s.name), t = c && toolOf(x, shelf.get(c.call)!.id); return t ? ` Use ${t.name}.` : ""; };
  if (single) lines.push(single.told!);
  else if (seen.steps.length) {
    lines.push(`${b.starts.some((s) => s.on !== "message") ? "Each time it starts" : "Each time somebody asks"}, do these steps in their order.`, "");
    seen.steps.forEach((s, i) => {
      const next = s.then ?? [{ to: i + 1 < seen.steps.length ? i + 1 : ("end" as const) }], plain = next.length === 1 && !next[0]!.when, goes = plain ? (next[0]!.to === i + 1 || (next[0]!.to === "end" && i === seen.steps.length - 1) ? "" : next[0]!.to === "end" ? " Then it is done." : ` Then go to step ${(next[0]!.to as number) + 1}.`)
        : ` ${next.filter((n) => n.when || n.to !== i + 1).map((n) => { const to = n.to === "end" ? "it is done" : `go to step ${n.to + 1}`; return !n.when ? `Then ${to}.` : /^(yes|no)$/.test(n.when) ? `If ${n.when}, ${to}.` : n.when === "always" ? `Always ${to}.` : n.when === "otherwise" ? `Otherwise ${to}.` : /^(for|when) /.test(n.when) ? `${n.when.charAt(0).toUpperCase()}${n.when.slice(1)}, ${to}.` : `If ${n.when}, ${to}.`; }).join(" ")}`;
      const own = s.name && !s.says.toLowerCase().startsWith(s.name.toLowerCase().replace(/ \d+$/, "")) ? `${s.name}: ${lead(s.says)}` : s.says;
      lines.push(`${i + 1}. ${own.replace(/[.!?]?$/, (e) => e || ".")}${tool(s)}${goes}`);
    });
    for (const s of seen.steps) if (s.told) lines.push("", `## ${s.name}`, "", s.told);
  }
  const ways = seen.tools.filter((t) => !lines.some((l) => l.includes(t.name))); if (ways.length) lines.push("", "Use as needed:", ...ways.map((t) => `- ${t.name}: ${lead(t.says).replace(/[.!?]?$/, (e) => e || ".")}${tool(t)}`));
  if (!lines.length) lines.push(`Do what “${seen.name}” does.`);

  // ---- work that waits
  const waits = seen.steps.filter((s) => s.wait || s.asks), straight = seen.steps.every((s, i) => !s.then || s.then.every((n) => !n.when && (n.to === "end" ? i === seen.steps.length - 1 : n.to === i + 1)));
  if (waits.length && x.tools.length) {
    if (straight) {
      const told: NonNullable<Plan["flow"]> = seen.steps.map((s, i) => ({ id: `flow.${i}`, says: s.name || s.says, sure: "said", why: "", step: s.wait ? { is: "wait", words: s.says, long: s.wait } : s.asks ? { is: "ask", words: s.asks } : { is: "do", words: s.told ? `${s.says}: ${cut(s.told, 1500)}` : s.says } })) as NonNullable<Plan["flow"]>;
      const f = theWork(x, told, [], seen.name, shelf);
      if (f) { f.steps = f.steps.map((st: FlowStep, i) => { const s = seen.steps[i], c = s && calls.find((y) => y.from === s.name), t = c && toolOf(x, shelf.get(c.call)!.id); return "think" in st && t ? { ...st, tools: [t.name] } : st; }); x.flows = [f]; lines.push("", `The work goes through “${f.title}”, started once for each thing it is about.`); }
    } else left.push(`It waits in ${some(waits.map((w) => w.name))}, on one of several ways through the work. Lay that out on the Flows page: instructions alone cannot wait.`);
  } else if (waits.length) left.push(`It waits in ${some(waits.map((w) => w.name))}. Lay that out on the Flows page: instructions alone cannot wait.`);

  const claude = seen.models.map((m) => MODELS.find((k) => m.toLowerCase().includes(k.split("-")[1]!) && /claude/i.test(m))).find(Boolean), others = seen.models.filter((m) => !/claude/i.test(m)); if (others.length) left.push(`It asked ${others.slice(0, 3).join(", ")}. Which model answers here is chosen on the Model page.`);
  if (clean.secrets) left.push(`${clean.secrets === 1 ? "A key or password was" : `${clean.secrets} keys or passwords were`} written out in the file. ${clean.secrets === 1 ? "It was" : "They were"} not kept. Whoever has the file has ${clean.secrets === 1 ? "it" : "them"} too: make new ones.`);
  if (seen.tools.length || seen.steps.some((s) => s.deed)) left.push("Logins do not come with the file. Sign in to each platform again.");

  const why = (from: string) => ({ by: "known" as const, why: `From “${from}” in ${seen.from}` }), guide: NonNullable<Blueprint["guide"]> = { instructions: why(seen.name) };
  for (const c of calls) { const t = toolOf(x, shelf.get(c.call)!.id); if (t) guide[`tools.${t.name}`] ??= why(c.from); }
  for (const p of x.platforms) guide[`platforms.${p.id}`] = why(seen.name);
  const first = lines.find((l) => l.trim()) ?? "", job = cut(single ? first.replace(/^#+\s*/, "").replace(/\s+/g, " ") : `${seen.name}: ${uniq(seen.steps.filter((s) => s.deed).map((s) => lead(s.says.replace(/ \([\s\S]*$/, "")))).slice(0, 3).join(", then ") || "what the automation did"}`, 300);
  const patch: Partial<Blueprint> = { job, instructions: lines.join("\n").trim(), starts: x.starts, fronts: x.fronts, platforms: x.platforms, tools: x.tools, rules: x.rules, tests: x.tests, ...(x.flows?.length ? { flows: x.flows } : {}), ...(claude ? { model: { id: claude, through: "anthropic" } } : {}), guide };
  return clean.all({ platforms, patch, left: uniq(left) });
}

