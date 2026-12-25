// Patchbay's own commands. Every other part keeps its own in src/<part>/commands.ts.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import type { Blueprint } from "../blueprint/types.ts";
import { nearest } from "../blueprint/words.ts";
import { hitsText } from "../catalogue/index.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Known } from "../path/index.ts";
import type { On, Waiting } from "../runtime/run.ts";
import type { Proof } from "../server/connect.ts";
import type { Held } from "../server/really.ts";
import { shelfOf } from "./run.ts";
import { brief, count, problemLines, runLines, testLines, waitingLines } from "./tell.ts";
import { Mistake, type Command, type Here } from "./types.ts";

// Each part is loaded by the command that needs it: together they take three times as long to load as most commands to run.
const shopOf = async (here: Pick<Here, "root">) => (await import("./engine.ts")).shopOf(here), agentsAt = () => import("../blueprint/agents.ts"), usedAt = () => import("../blueprint/used.ts"), pathAt = () => import("../path/index.ts");

const EFFECTS: Effect[] = ["read", "create", "change", "delete", "send", "money", "access"];
const name = { name: "name", about: "The agent's name, which is its folder in agents/", type: "text" as const, place: true, required: true };
const json = (s: unknown, what: string): any => { if (typeof s !== "string") return s; try { return JSON.parse(s); } catch (e) { throw new Mistake(`${what} is not JSON: ${(e as Error).message}`); } };

/** A part of a blueprint by its name: "tools.chase.steps.tell". */
export function partOf(b: unknown, at: string, keyOf: (item: unknown) => string | undefined): unknown {
  let v = b, done: string[] = [];
  for (const k of at.split(".")) {
    const next = Array.isArray(v) ? v.find((x, i) => keyOf(x) === k || String(i) === k) : typeof v === "object" && v !== null && Object.hasOwn(v, k) ? (v as Record<string, unknown>)[k] : undefined;
    if (next === undefined) { const there = Array.isArray(v) ? v.map((x, i) => keyOf(x) ?? String(i)) : typeof v === "object" && v !== null ? Object.keys(v) : []; throw new Mistake(`there is no "${k}" in ${done.join(".") || "it"}${there.length ? `; it has ${nearest(k, there, 12, 0).join(", ")}` : ""}`); }
    v = next; done.push(k);
  }
  return v;
}
/** A file a person or a coding agent named, which has to be in the repo for anyone but a person. */
export function outAt(here: Pick<Here, "root" | "caller">, to: string): string {
  const at = isAbsolute(to) ? to : resolve(here.root, to), rel = relative(here.root, at);
  if (here.caller !== "person" && (rel.startsWith("..") || isAbsolute(rel) || !rel)) throw new Mistake(`"${to}" is outside this repo`);
  return at;
}

/** Runs one of the catalogue's tools, passing on what it says. */
export function tool(here: Pick<Here, "root" | "note" | "signal">, file: string, args: string[]): Promise<{ code: number; out: string }> {
  return new Promise((done, fail) => {
    const p = spawn(process.execPath, [join(here.root, "tools", file), ...args], { cwd: here.root, stdio: ["ignore", "pipe", "pipe"], signal: here.signal });
    let out = "";
    for (const s of [p.stdout, p.stderr]) s.setEncoding("utf8").on("data", (d: string) => { out += d; for (const l of d.split("\n")) if (l.trim()) here.note(l); });
    p.on("error", fail); p.on("close", (code) => done({ code: code ?? 1, out }));
  });
}

/** A live account is a person's to try, since what is read there is real. */
function onOf(g: Record<string, any>, here: Here): On {
  const on = (g.on ?? "practice") as On; if (on === "live" && here.caller !== "person") throw new Mistake("A live account is tried by a person", [`Ask them to run it, or use --on sandbox`]);
  return on;
}
const heldLine = (h: Held) => `${h.state === "failed" ? "FAIL" : h.state}  ${h.call}  ${h.says}`;
const LEVELS: Record<Proof, string> = { described: "fits the description", rules: "keeps the vendor's known rules", practised: "ran on practice", answers: "the real address answers", read: "read from a real account", written: "written to a real account" };

export const commands: Command[] = [
  {
    name: "find", about: "Find calls of any platform by what they do, in plain words. Gives their ids; read one with `show` before using it", does: "read",
    args: [{ name: "words", about: "What it should do: \"email an invoice\"", type: "text", place: true, required: true }, { name: "platform", about: "Only these platforms", type: "list" }, { name: "effect", about: "Only calls with these effects", type: "list", choices: EFFECTS }, { name: "limit", about: "How many; 12 if left out", type: "number" }],
    async run(g, here) {
      const shelf = shelfOf(here);
      for (const p of g.platform ?? []) if (!shelf.platform(p)) throw new Mistake(`there is no platform "${p}"; nearest: ${nearest(p, shelf.platforms().map((x) => x.id), 3, 0).join(", ")}`, ["patchbay platforms"]);
      const hits = here.catalogue.find(g.words, { ...(g.platform ? { platforms: g.platform } : {}), ...(g.effect ? { effects: g.effect } : {}), limit: g.limit ?? 12 });
      const not = unspoken(here, g, (hits.length < 12 ? here.catalogue.find(g.words, { ...(g.platform ? { platforms: g.platform } : {}), limit: 12 }) : hits).map((h) => h.id));
      return { text: [hitsText(hits), ...not.says].join("\n\n"), data: hits, ok: true, next: [...(hits[0] ? [`patchbay show ${hits[0].id}`] : []), ...not.next, ...(hits[0] ? [] : ["patchbay platforms"])] };
    },
  },
  {
    name: "show", about: "Read one call in full (what it takes, what comes back, its limits), or a platform, or an agent", does: "read",
    args: [{ name: "id", about: "A call's id from `find`, a platform's, or an agent's name; several with commas between", type: "text", place: true, required: true }, { name: "part", about: "Only a part of a call: \"body.lines\", \"result.Invoices\"", type: "text", place: true }],
    async run(g, here) {
      const shelf = shelfOf(here), id = String(g.id);
      if (/.,./.test(id)) { const all = []; for (const one of id.split(",").map((x) => x.trim()).filter(Boolean)) all.push(await this.run({ ...g, id: one }, here)); return { text: all.map((x) => x.text).join("\n\n"), data: all.map((x) => x.data) }; }
      if (shelf.get(id)) return { text: here.catalogue.text(id, g.part), data: g.part ? here.catalogue.get(id, g.part) : shelf.get(id) };
      const p = shelf.platform(id);
      if (p) {
        const s = here.catalogue.summary(id), f = shelf.facts(id);
        return { text: [`${p.name}  (${p.id})`, s ? `${count(s.operations, "call")}: ${EFFECTS.filter((e) => s.effects[e]).map((e) => `${s.effects[e]} ${e}`).join(", ")}` : "Its calls are not here yet", `Signs in with: ${p.auth.map((a) => a.kind).join(", ")}`, ...(f ? [`Facts: ${brief(f, 2500)}`] : [])].join("\n"), data: { platform: p, summary: s ?? null, facts: f ?? null }, next: s ? [`patchbay find "..." --platform ${id}`] : [`patchbay pull ${id}`] };
      }
      const { agentsIn } = await agentsAt(); if (agentsIn(here.root).includes(id)) return reads(here, id, g.part);
      const near = shelf.near(id), others = nearest(id, [...agentsIn(here.root), ...shelf.platforms().map((x) => x.id)], 3, 0.5);
      throw new Mistake(`there is no call, platform or agent "${id}"${near.length || others.length ? `; nearest: ${[...near, ...others].slice(0, 5).join(", ")}` : ""}`, [`patchbay find "${id.split(".").slice(1).join(" ").replace(/-/g, " ") || id}"`]);
    },
  },
  {
    name: "platforms", about: "Which platforms are known, and how many calls each has here", does: "read", args: [{ name: "words", about: "Only those whose name holds this", type: "text", place: true }],
    async run(g, here) {
      const shelf = shelfOf(here), all = shelf.platforms().filter((p) => !g.words || `${p.id} ${p.name}`.toLowerCase().includes(String(g.words).toLowerCase())).map((p) => ({ id: p.id, name: p.name, calls: here.catalogue.summary(p.id)?.operations ?? 0 }));
      const have = all.filter((p) => p.calls), not = all.filter((p) => !p.calls);
      return { text: [...have.map((p) => `${p.id.padEnd(22)}${String(p.calls).padStart(6)}  ${p.name}`), ...(not.length ? [`Not fetched yet: ${not.map((p) => p.id).join(", ")}`] : [])].join("\n") || "None.", data: all, ...(not[0] && !have.length ? { next: [`patchbay pull ${not[0].id}`] } : {}) };
    },
  },
  {
    name: "new", about: "Make an agent from one sentence that says what it is for, or as a copy of an example. From a sentence it is a first layout to go on from, never a finished one", does: "files",
    args: [name, { name: "job", about: "What it should do, in the person's own words. Needed unless it is a copy", type: "text" }, { name: "platforms", about: "Platforms it uses, where the sentence does not say", type: "list" }, { name: "empty", about: "Only its name and job, with nothing laid out", type: "yes/no" }, { name: "from", about: "An example to copy, as in examples/<name>, with the rule books and knowledge it needs", type: "text" }, { name: "instead", about: "With --from, for a name that is taken here: rules/payables=here to use the one that is here, rules/payables=other-name to bring the example's under another", type: "list" }],
    async run(g, here) {
      if (g.from) return copied(g, here);
      if (!g.job) throw new Mistake("Say what it is for, or which example to copy", [`patchbay new ${g.name} --job "..."`, `patchbay new ${g.name} --from <example>`]);
      if (g.instead) throw new Mistake("--instead goes with --from");
      const shelf = shelfOf(here);
      for (const p of g.platforms ?? []) if (!shelf.platform(p)) throw new Mistake(`there is no platform "${p}"; nearest: ${nearest(p, shelf.platforms().map((x) => x.id), 3, 0).join(", ")}`);
      const by = here.caller === "person" ? "person" as const : "agent" as const, zone = Intl.DateTimeFormat().resolvedOptions().timeZone, base = { name: g.name, title: titled(g.name), job: g.job, asked: g.job };
      const [{ lay, whole }, { plan }, { makeAgent }, { problemsOf }] = await Promise.all([import("../guide/lay.ts"), import("../guide/plan.ts"), agentsAt(), usedAt()]);
      const p = g.empty ? undefined : plan(g.job, shelf, { ...(g.platforms ? { given: g.platforms } : {}), zone });
      let b = whole(base as Partial<Blueprint>);
      if (p) { const { patched } = await import("../blueprint/file.ts"); b = patched(b, lay(p, shelf, { base: b, by, zone, now: new Date().toISOString() })) as Blueprint; }
      makeAgent(here.root, g.name, b);
      const all = problemsOf(here.root, g.name, shelf).problems;
      const can = (p?.cannot ?? []).map((c) => `cannot: ${c.what}. ${c.why}${c.instead ? ` Instead: ${c.instead}` : ""}`), asks = (p?.asks ?? []).slice(0, 6).map((a) => `ask the person: ${(a as { says?: string; title?: string }).says ?? (a as { title?: string }).title ?? ""}`);
      return { text: [`Made agents/${g.name}/agent.yaml`, ...can, ...asks, all.length ? problemLines(g.name, all) : "Nothing wrong with it."].join("\n"), data: { name: g.name, plan: p ?? null, problems: all }, next: [`patchbay agent read ${g.name}`, `patchbay check ${g.name}`] };
    },
  },
  {
    name: "agent list", about: "The agents in this repo, with how each stands", does: "read", args: [],
    async run(_, here) {
      const none = () => ({ text: "There are no agents yet.", data: [], next: ['patchbay new <name> --job "..."'] }); if (!existsSync(join(here.root, "agents")) || !readdirSync(join(here.root, "agents")).some((n) => !n.startsWith("."))) return none();
      const [{ agentsIn }, { problemsOf }, { shelf, tries }] = await Promise.all([agentsAt(), usedAt(), shopOf(here)]), all = agentsIn(here.root).map((n) => { const s = problemsOf(here.root, n, shelf), t = tries.tests(n), b = s.agent.sheet.blueprint, now = t?.revision === s.agent.sheet.revision ? t : undefined; return { name: n, title: b.title, job: b.job, stops: s.problems.filter((p) => p.level === "stop").length, notes: s.problems.filter((p) => p.level === "note").length, tests: b.tests?.length ?? 0, passed: now ? Object.values(now.by).filter(Boolean).length : null }; });
      if (!all.length) return none();
      return { text: all.map((a) => `${a.name}  ${a.stops ? `${count(a.stops, "problem")}` : "checks out"}, ${a.tests ? (a.passed === null ? `${count(a.tests, "test")} not run since it changed` : `${a.passed} of ${a.tests} tests pass`) : "no tests"}\n  ${a.job}`).join("\n") , data: all, next: [`patchbay agent read ${all[0]!.name}`] };
    },
  },
  { name: "agent read", about: "An agent's agent.yaml, or one part of it, with the revision a change is made from", does: "read", args: [name, { name: "part", about: "\"tools.send_reminder\", \"rules\", \"tests\"", type: "text", place: true }], run: (g, here) => reads(here, g.name, g.part) },
  {
    name: "agent change", about: "Change an agent. Give only what changes, as JSON: lists of named things are changed by name, null takes something out. Refused if somebody changed it since", does: "files",
    args: [name, { name: "patch", about: "{\"rules\":{\"ask\":{\"send\":\"always\"}}} or {\"tools\":{\"old_tool\":null}}", type: "text", place: true, required: true }, { name: "from", about: "The revision it was read at", type: "text", required: true }, { name: "because", about: "Why, in a few words a person will read", type: "text", required: true }],
    async run(g, here) {
      const [{ patchAgent }, { problemsOf }] = await Promise.all([agentsAt(), usedAt()]), shelf = shelfOf(here), before = new Set(problemsOf(here.root, g.name, shelf).problems.map((p) => `${p.at} ${p.says}`));
      const r = patchAgent(here.root, g.name, json(g.patch, "the patch"), g.from, { by: here.caller === "person" ? "terminal" : here.caller, why: g.because }), all = problemsOf(here.root, g.name, shelf).problems, fresh = all.filter((p) => !before.has(`${p.at} ${p.says}`));
      if (r.changed.length) here.tell({ type: "changed", agent: g.name, revision: r.agent.sheet.revision, files: r.changed, by: here.caller === "person" ? "terminal" : here.caller } as never);
      return { text: [r.changed.length ? `Changed ${r.changed.map((f) => `agents/${g.name}/${f}`).join(", ")}` : "Nothing was different, so nothing was written.", ...(r.said ?? []), `revision ${r.agent.sheet.revision}`, fresh.length ? `New since this change:\n${problemLines(g.name, fresh)}` : "", all.length > fresh.length ? `${count(all.length - fresh.length, "thing")} it already had to put right` : ""].filter(Boolean).join("\n"), data: { changed: r.changed, revision: r.agent.sheet.revision, problems: all }, next: [`patchbay check ${g.name}`, `patchbay test ${g.name}`] };
    },
  },
  {
    name: "check", about: "Hold an agent against the vendors' own descriptions: wrong calls, missing fields, scopes, limits, ways out that nothing deals with. Each with its file, line and a fix", does: "read", args: [{ ...name, required: false, about: "One agent; all of them if left out" }],
    async run(g, here) {
      const [{ agentsIn }, { problemsOf }] = await Promise.all([agentsAt(), usedAt()]), shelf = shelfOf(here), names = g.name ? [String(g.name)] : agentsIn(here.root), seen = names.map((n) => ({ name: n, at: problemsOf(here.root, n, shelf) })), all = seen.map((x) => ({ name: x.name, problems: x.at.problems }));
      const flows = names.length === 1 && Array.isArray(seen[0]!.at.agent.sheet.blueprint.flows) ? seen[0]!.at.agent.sheet.blueprint.flows.filter((f) => typeof f?.id === "string") : [], begun: string[] = [];
      if (flows.length) { const { begunWords, knownFrom } = await pathAt(), known = knownFrom(seen[0]!.at.agent.sheet.blueprint, shelf); for (const f of flows) begun.push(`flow ${f.id}: ${begunWords(f, known, flows)}.`); }
      const stops = all.flatMap((a) => a.problems).filter((p) => p.level === "stop").length, notes = all.flatMap((a) => a.problems).length - stops;
      return { text: [...all.filter((a) => a.problems.length).map((a) => problemLines(a.name, a.problems)), names.length ? (stops || notes ? `${count(stops, "stop")}, ${count(notes, "note")}` : `${names.join(", ")}: nothing wrong`) : "There are no agents yet.", ...begun].join("\n"), data: all, ok: !stops, ...(names.length === 1 ? { next: [...await looks(all[0]!.problems), stops ? `patchbay agent change ${names[0]} '<patch>' --from <revision> --because "..."` : `patchbay test ${names[0]}`] } : {}) };
    },
  },
  {
    name: "try", about: "Try an agent: say something to it, play one of its tools, or make one call. On practice platforms, unless --on says otherwise", does: "files",
    args: [name, { name: "say", about: "What a person says to it", type: "text", place: true }, { name: "then", about: "What they say next; several apart by //", type: "text" }, { name: "approve", about: "What is answered each time it asks", type: "text", choices: ["yes", "no"] }, { name: "as", about: "One of the people its tests know", type: "text" }, { name: "tool", about: "Play this tool, with no model", type: "text" }, { name: "call", about: "Make this one call", type: "text" }, { name: "with", about: "What the tool or call is given, as JSON", type: "text" }, { name: "start", about: "Set it going by its start with this number, from 0; hire.0 is the first start of the flow hire", type: "text" }, { name: "event", about: "What the start brings, as JSON", type: "text" }, { name: "form", about: "What its flows ask for beside a yes, as JSON", type: "text" }, { name: "after", about: "Then let time pass, on practice: \"3 days\"; several apart by //", type: "text" }, { name: "on", about: "Which accounts it works in. sandbox and live are those signed in to with `connect`; a person tries it on live, and is asked before every change", type: "text", choices: ["practice", "sandbox", "live"] }, { name: "values", about: "Show all that was sent and came back", type: "yes/no" }],
    async run(g, here) {
      const on = onOf(g, here), person = on === "live" ? (await import("../server/typed.ts")).asker(here.signal) : undefined;
      if (on !== "practice" && g.call) throw new Mistake("One call is only tried on practice", [`patchbay test ${g.name} --on ${on}`, `patchbay try ${g.name} "..." --on ${on}`]);
      if (on === "live" && g.tool) throw new Mistake("One tool by itself is tried on practice or a sandbox. On a live account, say something to it", [`patchbay try ${g.name} --tool ${g.tool} --on sandbox`, `patchbay try ${g.name} "..." --on live`]);
      if (on === "live" && g.approve === "yes") throw new Mistake("On a live account each change is answered by itself, so --approve yes is not taken");
      const { tries } = await shopOf(here), given = g.with === undefined ? {} : json(g.with, "--with"), n = String(g.name);
      if (g.call) { const r = await tries.one(n, g.call, given); return { text: `${r.sent.method} ${r.sent.url}\n${r.sent.body === undefined ? "" : `sent ${brief(r.sent.body, 3000)}\n`}${r.says ? `not done: ${r.says}` : `${r.status} in ${r.ms} ms\ngot ${brief(r.got, 4000)}`}`, data: r, ok: !r.says }; }
      if (g.tool) {
        const { openAgent } = await agentsAt(), b = openAgent(here.root, n).sheet.blueprint, t = b.tools.find((x) => x.name === g.tool);
        if (!t) throw new Mistake(`${n} has no tool "${g.tool}"; it has ${b.tools.map((x) => x.name).join(", ") || "none"}`);
        const r = await tries.plays(n, [{ use: g.tool, with: given }], { on: on === "sandbox" ? on : "practice", ...(g.approve ? { yes: g.approve === "yes" } : {}) }), runs = r.turned.map((t) => t.run);
        return { text: [runs.map((x) => runLines(x, { values: g.values })).join("\n"), waitingLines(r.waiting)].filter(Boolean).join("\n"), data: r.full, ok: runs.at(-1)?.state !== "failed" };
      }
      const show: string[] = [], runs: unknown[] = [];
      let c: string | undefined, by = "", ok = true;
      const form = g.form === undefined ? undefined : json(g.form, "--form") as Record<string, unknown>, spans = String(g.after ?? "").split("//").map((x) => x.trim()).filter(Boolean);
      const after = async (id: string) => {
        for (let i = 0; (g.approve || person) && i < 12; i++) { const w = (await tries.waiting(n, id)).find((x) => !lacks(x).length || g.approve === "no"); if (!w) break; let yes = g.approve === "yes"; if (person) { person.say(waitingLines([w])); yes = /^y(es)?$/i.test(await person.ask("Do this in the live account? yes or no", { was: "no" })); } show.push(waitingLines([w]), `answered ${yes ? "yes" : "no"}`); const r = await tries.say(n, { conversation: id, approve: w.id, yes, ...(yes && form && w.form ? { form: Object.fromEntries(Object.entries(form).filter(([k]) => w.form![k])) } : {}) }); if (r.turned) { show.push(runLines(r.turned.run, { values: g.values })); runs.push(r.turned.run); ok &&= r.turned.run.state !== "failed"; } }
        const left = await tries.waiting(n, id); if (left.length) show.push(waitingLines(left), left.some((w) => lacks(w).length) ? `It asks for more than a yes: --approve yes --form '${JSON.stringify(Object.fromEntries(lacks(left.find((w) => lacks(w).length)!).map((k) => [k, "..."])))}'` : `Say what is answered with --approve yes or --approve no.`);
      };
      /** What a question asks for that was not given. */
      const lacks = (w: Waiting) => Object.entries(w.form ?? {}).filter(([k, f]) => f.required && form?.[k] === undefined).map(([k]) => k);
      const later = async (id: string) => { for (const span of spans) { let r: Awaited<ReturnType<typeof tries.say>>;
        // What happened up to here is worth more than that nothing is left to wait for.
        try { r = await tries.say(n, { conversation: id, after: span }); } catch (e) { if (!(e instanceof Mistake) || !/waits for time/.test(e.message)) throw e; show.push(`${span} later: nothing changed, since nothing it began was still under way`); return; }
        show.push(`${span} later`, runLines(r.turned!.run, { values: g.values }), r.unread ?? ""); runs.push(r.turned!.run); ok &&= r.turned!.run.state !== "failed"; await after(id); } };
      if (g.start !== undefined) {
        const r = await tries.start(n, g.start, { on, ...(g.event === undefined ? {} : { event: json(g.event, "--event") }) });
        if (!("turned" in r)) return { text: r.says, data: r };
        show.push(runLines(r.turned.run, { values: g.values })); runs.push(r.turned.run); ok = r.turned.run.state !== "failed"; await after(r.conversation); await later(r.conversation);
      } else {
        if (!g.say) throw new Mistake("Say something to it, or name a --tool, a --call or a --start", [`patchbay try ${n} "..."`]);
        for (const text of [String(g.say), ...String(g.then ?? "").split("//").map((x) => x.trim()).filter(Boolean)]) {
          const r = await tries.say(n, { text, on, ...(c ? { conversation: c } : {}), ...(g.as ? { as: g.as } : {}) });
          c = r.conversation; by = r.full?.by ?? by; show.push(runLines(r.turned!.run, { values: g.values })); runs.push(r.turned!.run); ok &&= r.turned!.run.state !== "failed"; await after(c);
        }
        if (c) await later(c);
      }
      return { text: [...(by === "no model" ? ["No model is signed in: tools were picked by matching words. Run its tests to see it as written."] : []), ...show].filter(Boolean).join("\n"), data: { conversation: c, runs }, ok, next: [`patchbay try list ${n}`] };
    },
  },
  { name: "try list", about: "What was tried with an agent, newest first", does: "read", args: [name, { name: "limit", about: "How many; 20 if left out", type: "number" }], async run(g, here) { const { tries } = await shopOf(here), all = tries.list(g.name, { limit: g.limit ?? 20 }); return { text: all.map((t) => `${t.id}  ${t.at.slice(0, 16).replace("T", " ")}  ${t.kind}  ${t.ok === undefined ? t.state : t.ok ? "pass" : "FAIL"}  ${brief(t.says, 90)}`).join("\n") || "Nothing has been tried yet.", data: all, ...(all[0] ? { next: [`patchbay try show ${g.name} ${all[0].id}`] } : { next: [`patchbay test ${g.name}`] }) }; } },
  { name: "try show", about: "One try in full: every call with what was sent and what came back", does: "read", args: [name, { name: "id", about: "From `try list`", type: "text", place: true, required: true }], async run(g, here) { const { tries } = await shopOf(here), t = tries.get(g.name, g.id); return { text: [`${t.kind}: ${t.says}`, ...t.runs.map((r) => runLines(r, { values: true })), ...(t.tested ? [testLines(t.tested as never)] : [])].join("\n"), data: t }; } },
  {
    name: "test", about: "Run an agent's tests on practice platforms, or hold its calls to a real account with --on", does: "files",
    args: [{ ...name, required: false, about: "One agent; all of them if left out" }, { name: "only", about: "One test, by its name or a part of it", type: "text", place: true }, { name: "model", about: "Play them with the real model, which costs money", type: "yes/no" }, { name: "on", about: "Hold its calls to this account, reads first", type: "text", choices: ["practice", "sandbox", "live"] }, { name: "writes", about: "In a sandbox: make there what its tests create, too", type: "yes/no" }],
    async run(g, here) {
      const on = onOf(g, here);
      if (on !== "practice") { if (!g.name) throw new Mistake("Name the agent", [`patchbay test <agent> --on ${on}`]); const { tries } = await shopOf(here), r = await tries.hold(g.name, on, { ...(g.writes ? { writes: true } : {}), signal: here.signal, each: (h) => here.note(heldLine(h)) }), bad = r.held.filter((h) => h.state === "failed").length; return { text: [...r.notes, ...r.held.map(heldLine), `${r.held.length - bad - r.held.filter((h) => h.state === "left").length} of ${count(r.held.length, "call")} held to ${on === "live" ? "the live account" : "the sandbox"}`].join("\n"), data: r, ok: !bad, next: [`patchbay proof ${g.name}`, ...(g.writes ? [`patchbay made ${g.name}`] : [])] }; }
      if (g.model && here.caller !== "person") throw new Mistake("A test with the real model costs money, so a person runs it", [`Ask them to run: patchbay test ${g.name ?? ""} --model`]);
      const { unproved } = await import("../runtime/trial.ts"), { agentsIn, openAgent } = await agentsAt(), { tries } = await shopOf(here), names = g.name ? [String(g.name)] : agentsIn(here.root), out: { name: string; by: string; tested: Awaited<ReturnType<typeof tries.test>>["tested"] }[] = [];
      for (const n of names) { if (!g.name && !openAgent(here.root, n).sheet.blueprint.tests?.length) continue; out.push({ name: n, ...(await tries.test(n, { ...(g.only ? { tests: [g.only] } : {}), ...(g.model ? { model: true } : {}), signal: here.signal, each: (t) => here.note(`${n}: ${t.ok ? "pass" : "FAIL"} ${t.test}`) })) }); }
      const all = out.flatMap((o) => o.tested), bad = all.filter((t) => !t.ok).length;
      return { text: [...out.map((o) => `${o.name}, ${o.by === "script" ? "from the scripts, with no model" : `with ${o.by}`}\n${[...o.tested.map(testLines), ...unproved(o.tested)].join("\n")}`), all.length ? `${all.length - bad} of ${count(all.length, "test")} pass` : "There are no tests."].join("\n"), data: out, ok: !bad, ...(g.name ? { next: bad ? [`patchbay try list ${g.name}`] : [`patchbay path ${g.name}`] } : {}) };
    },
  },
  {
    name: "proof", about: "How far each call of an agent has been proved, against what, and what is still a guess", does: "read", args: [name],
    async run(g, here) {
      const { accounts, tries } = await shopOf(here), rows = accounts.proof(g.name, tries.practised(g.name));
      return { text: rows.map((r) => { const p = r.proved.at(-1); return `${r.call}  ${r.effect}  ${p ? `${LEVELS[p.level]}${p.against ? ` (${p.against})` : ""} ${p.at.slice(0, 10)}` : "nothing yet"}${r.open.map((o) => `\n  a guess: ${o}`).join("")}${r.next ? `\n  next: ${r.next}` : ""}`; }).join("\n") || "It makes no calls yet.", data: rows };
    },
  },
  {
    name: "made", about: "What tries of an agent did in a real account: made, sent, changed and paid, which of it cannot be taken back, and taking out the rest", does: "outside", args: [name, { name: "clear", about: "Take out all that can be", type: "yes/no" }, { name: "only", about: "With --clear: these ids, apart by commas", type: "text" }],
    async run(g, here) {
      const { accounts, tries } = await shopOf(here), all = accounts.made(g.name), left = all.filter((m) => !m.undone);
      if (!g.clear) return { text: all.map((m) => `${m.id}  ${m.at.slice(0, 16).replace("T", " ")}  ${m.to}  ${m.name}  ${m.undone ? "taken out" : m.take ? "there" : `${m.effect && m.effect !== "create" ? "done" : "there"}, and it stays so. ${m.cannot}`}`).join("\n") || "Nothing was made or changed in a real account.", data: all, ...(left.some((m) => m.take) ? { next: [`patchbay made ${g.name} --clear`] } : {}) };
      if (here.caller !== "person" && left.some((m) => m.to === "live")) throw new Mistake("Some of it is in a live account, so a person takes it out", [`Ask them to run: patchbay made ${g.name} --clear`]);
      const r = await tries.takeOut(g.name, g.only ? String(g.only).split(",").map((x) => x.trim()) : left.filter((m) => m.take).map((m) => m.id));
      return { text: r.map((x) => `${x.name}: ${x.says}`).join("\n") || "There is nothing to take out.", data: r, ok: r.every((x) => x.ok) };
    },
  },
  {
    name: "path", about: "An agent's path: every way from what sets it going to each end, with what is held at every step", does: "files",
    args: [name, { name: "all", about: "With what is folded away", type: "yes/no" }, { name: "to", about: "Write it as a picture to this .svg file", type: "text" }, { name: "ground", about: "What the picture stands on", type: "text", choices: ["light", "dark"] }],
    async run(g, here) {
      const { loose, picture, print } = await pathAt(), { p, known } = await pathOf(here, g.name), left = loose(p);
      if (g.to) { const at = outAt(here, g.to.endsWith(".svg") ? g.to : `${g.to}.svg`); if (!existsSync(dirname(at))) throw new Mistake(`there is no folder ${dirname(at)}`); writeFileSync(at, picture(p, { ground: g.ground ?? "light" })); return { text: `Wrote ${at}, ${statSync(at).size.toLocaleString("en-GB")} bytes`, data: { file: at } }; }
      return { text: [print(p, { known, all: g.all === true, width: 110 }), left.length ? problemLines(g.name, left) : ""].filter(Boolean).join("\n\n"), data: { path: p, loose: left }, next: [`patchbay path play ${g.name}`] };
    },
  },
  {
    name: "path play", about: "Run one of an agent's tests and show the way it took through the path", does: "files",
    args: [name, { name: "test", about: "The test, by its name or a part of it; the first if left out", type: "text", place: true }, { name: "expected", about: "Only the way it is written to take, without running it", type: "yes/no" }],
    async run(g, here) {
      const { planned, play, print } = await pathAt(), { p, known, b } = await pathOf(here, g.name), t = b.tests?.find((x) => !g.test || x.name.toLowerCase().includes(String(g.test).toLowerCase()));
      if (!t) throw new Mistake(b.tests?.length ? `${g.name} has no test "${g.test}"; it has ${b.tests.map((x) => `"${x.name}"`).join(", ")}` : `${g.name} has no tests`);
      if (g.expected) { const way = planned(p, t); return { text: print(p, { known, play: way, width: 110 }), data: way }; }
      const { tries } = await shopOf(here), { tested } = await tries.test(g.name, { tests: [t.name], signal: here.signal }), run = tested[0]!.runs[0];
      if (!run) return { text: `${testLines(tested[0]!)}\n\nIt did not begin, so there is no way to show. The way it is written to take: patchbay path play ${g.name} "${t.name}" --expected`, data: { tested: tested[0] }, ok: false };
      const way = play(p, run);
      return { text: `${testLines(tested[0]!)}\n\n${print(p, { known, play: way, width: 110 })}`, data: { tested: tested[0], play: way }, ok: tested[0]!.ok };
    },
  },
  {
    name: "pull", about: "Fetch a vendor's published description again and read it into the catalogue", does: "outside",
    args: [{ name: "platform", about: "The platform's id, from `platforms`", type: "text", place: true, required: true }],
    async run(g, here) {
      const { shelf, fresh } = await shopOf(here);
      if (!shelf.platform(g.platform)) throw new Mistake(`there is no platform "${g.platform}"; nearest: ${nearest(g.platform, shelf.platforms().map((x) => x.id), 3, 0).join(", ")}`, ["patchbay platforms"]);
      for (const f of ["pull.ts", "compile.ts"]) { const r = await tool(here, f, ["--only", g.platform]); if (r.code) throw new Mistake(`${f === "pull.ts" ? "It could not be fetched" : "It was fetched and could not be read"}: ${r.out.trim().split("\n").slice(-3).join(" ")}`); }
      fresh();
      const n = JSON.parse((await import("node:fs")).readFileSync(join(here.root, "catalogue/index.json"), "utf8")).platforms.find((x: { id: string }) => x.id === g.platform)?.operations ?? 0;
      return { text: `${g.platform}: ${count(n, "call")}`, data: { platform: g.platform, calls: n }, next: [`patchbay find "..." --platform ${g.platform}`] };
    },
  },
  {
    name: "doctor", about: "What is ready on this machine and what is not, each with what to do about it", does: "read", args: [],
    async run(_, here) {
      const { shelf, models, vault } = await shopOf(here), [major = 0, minor = 0] = process.versions.node.split(".").map(Number), rows: { what: string; ok: boolean; says: string }[] = [];
      rows.push({ what: "node", ok: major > 22 || (major === 22 && minor >= 18), says: `${process.versions.node}${major > 22 || (major === 22 && minor >= 18) ? "" : ". It needs 22.18 or newer"}` });
      const have = shelf.platforms().filter((p) => here.catalogue.summary(p.id)); rows.push({ what: "catalogue", ok: have.length > 0, says: have.length ? `${have.reduce((n, p) => n + here.catalogue.summary(p.id)!.operations, 0).toLocaleString("en-GB")} calls of ${count(have.length, "platform")}` : "Empty. Run: npm run compile" });
      const [{ agentsIn, booksIn }, { problemsOf }] = await Promise.all([agentsAt(), usedAt()]), names = agentsIn(here.root), bad = names.filter((n) => problemsOf(here.root, n, shelf).problems.some((p) => p.level === "stop")); rows.push({ what: "agents", ok: !bad.length, says: names.length ? `${names.length}${bad.length ? `, of which ${bad.join(", ")} cannot run yet. Run: patchbay check` : ", all check out"}` : 'None yet. Run: patchbay new <name> --job "..."' });
      rows.push({ what: "rule books", ok: true, says: String(booksIn(here.root).length || "None") });
      const m = await models.state(), ready = m.filter((x) => x.state === "ready" && x.through !== "openai"); rows.push({ what: "model", ok: ready.length > 0, says: ready.length ? `ready through ${ready.map((x) => x.through).join(", ")}` : "None is signed in, so tests play from their scripts. A person runs: patchbay connect anthropic" });
      const coders = ["claude", "codex"].flatMap((c) => { const r = spawnSync(c, ["--version"], { encoding: "utf8", timeout: 10_000 }); return r.status === 0 ? [`${c} ${r.stdout.trim().split("\n")[0]!.replace(/^codex-cli |\s*\(Claude Code\)$/g, "")}`] : []; }); rows.push({ what: "coding agent", ok: coders.length > 0, says: coders.join(", ") || "Neither claude nor codex is installed, so suggestions come from search alone" });
      rows.push({ what: "secrets", ok: true, says: await vault.where() });
      return { text: rows.map((r) => `${r.ok ? "ok " : "no "} ${r.what.padEnd(14)}${r.says}`).join("\n"), data: rows, ok: rows.every((r) => r.ok || r.what === "model" || r.what === "coding agent") };
    },
  },
];

/** `new --from`: an example, under a new name. */
async function copied(g: Record<string, any>, here: Here) {
  if (g.job || g.platforms || g.empty) throw new Mistake("A copy brings its own job and platforms: give --from without --job, --platforms and --empty");
  const instead: Record<string, string> = {}; for (const x of g.instead ?? []) { const [, k, v] = /^([^=]+)=([^=]+)$/.exec(String(x).trim()) ?? []; if (!k || !v) throw new Mistake(`"${x}" is not one of these: rules/payables=here, rules/payables=other-name`); instead[k.trim()] = v.trim(); }
  const { copyExample, readBases } = await import("../server/examples.ts"), got = copyExample(here.root, g.from, { name: g.name, ...(g.name === g.from ? {} : { title: titled(g.name) }), instead }, shelfOf(here), here.caller === "person" ? "terminal" : here.caller);
  const { readIt } = await import("../knowledge/commands.ts"), read = await readBases(here.root, got.bases, (b) => { here.note(`Reading knowledge/${b}`); return readIt(here, b); }), n = (x: number, one: string) => `${x} ${one}${x === 1 ? "" : "s"}`;
  const says = read.flatMap((r) => (r.why ? [`NOT READ: knowledge/${r.base}. ${r.why}. The copy stands, but it cannot look there until this has been read: patchbay kb build ${r.base}`] : [`Read knowledge/${r.base}: ${n(r.pieces, "piece")} from ${n(r.documents, "document")}`, ...r.left.slice(0, 5).map((l) => `  not in it: ${l.what}, ${l.why}`), ...(r.left.length > 5 ? [`  and ${r.left.length - 5} more`] : [])]));
  return { text: [`Made agents/${got.name}, a copy of examples/${g.from}`, ...got.brought.map((x) => `With it: ${x}`), ...got.used.map((x) => `Uses what is here: ${x}`), ...says].join("\n"), data: { ...got, read }, next: [...read.flatMap((r) => (r.why ? [`patchbay kb build ${r.base}`] : [])), `patchbay check ${got.name}`, `patchbay test ${got.name}`] };
}
const titled = (n: string) => { const s = n.replace(/-/g, " "); return s[0]!.toUpperCase() + s.slice(1); };
/** The parts of agent.yaml to look up for what is wrong with its shape, and for the two notes about nobody being there. */
async function looks(all: { at: string; says: string; level: string }[]): Promise<string[]> {
  const shape = all.filter((p) => (p.level === "stop" ? /^"[^"]*" (is needed|should be|cannot be)|^there is no "[^"]*" here; it takes/.test(p.says) : /^(handover|watch)$/.test(p.at)));
  if (!shape.length) return [];
  const { partAt } = await import("../blueprint/describe.ts"), at = [...new Set(shape.map((p) => partAt(p.at)).filter(Boolean))].slice(0, 4);
  return at.length ? [`patchbay show blueprint ${at.join(",")}`] : [];
}
/** Words of what was asked that none of the calls found speaks of: the nearest calls are always found, and may do something else. */
const SMALL = new Set("the and for from with who whose what when where which that this their them they our his her its are was were has have had not all any each every one new old into onto over under out off back about after before than then can may must should will does did some somebody someone anyone person people day days today week month year".split(" "));
function unspoken(here: Here, g: Record<string, any>, found: string[]): { says: string[]; next: string[] } {
  if (!found.length) return { says: [], next: [] };
  const said = here.catalogue.named(g.words), of: string[] = g.platform ?? [...new Set(said.map((n) => n.platform))], only = { ...(of.length ? { platforms: of } : {}), limit: 5000 }, named = said.flatMap((n) => [n.name, n.platform]).join(" ").toLowerCase();
  const words = [...new Set(String(g.words).toLowerCase().split(/[^\p{L}]+/u).slice(1).filter((w) => w.length > 2 && !SMALL.has(w) && !named.includes(w)))];
  const lost: string[] = [], elsewhere: string[] = [];
  for (const w of words) { const all = here.catalogue.find(w, only), ids = new Set(all.map((h) => h.id)); if (!all.length) lost.push(w); else if (!of.length && !found.some((id) => ids.has(id))) elsewhere.push(w); }
  const quoted = (l: string[]) => l.map((w) => `"${w}"`).join(" or ");
  return {
    says: [...(lost.length ? [of.length ? `No call of ${of.join(" or ")} speaks of ${quoted(lost)}. One of these may take it as a filter or a field; if none does, say so.` : `No call of any platform here speaks of ${quoted(lost)}. These are only the nearest: if none does what was asked, say so, and do not use one that is like it.`] : []),
      ...(elsewhere.length ? [`None of these speaks of ${quoted(elsewhere)}; others do.`] : [])],
    next: elsewhere.slice(0, 2).map((w) => `patchbay find "${w}"`),
  };
}
async function reads(here: Here, n: string, part?: string) {
  const [{ openAgent }, { keyOf }, { stringify }] = await Promise.all([agentsAt(), import("../blueprint/file.ts"), import("yaml")]);
  const a = openAgent(here.root, n), v = part ? partOf(a.sheet.blueprint, part, keyOf) : undefined;
  return { text: `${part ? stringify(v, { lineWidth: 0 }).trimEnd() : (a.folder.read("agent.yaml") ?? "").trimEnd()}\n\nrevision ${a.sheet.revision}`, data: { name: n, revision: a.sheet.revision, ...(part ? { part, value: v } : { blueprint: a.sheet.blueprint }) }, next: [`patchbay check ${n}`] };
}
async function pathOf(here: Here, n: string) { const [{ openAgent }, { knownFor }, { path }] = await Promise.all([agentsAt(), import("../server/paths.ts"), pathAt()]), shelf = shelfOf(here), a = openAgent(here.root, n), b = a.sheet.blueprint, known: Known = knownFor(here.root, a, shelf); return { b, known, p: path(b, known) }; }
