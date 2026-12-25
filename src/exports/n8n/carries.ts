// What becomes of each part of an agent in n8n, line by line, and the logins somebody makes there. Worked out before anything is
// written, and held to every part the blueprint has.
import { unsigned } from "../service/write.ts";
import type { PlatformUse } from "../../blueprint/types.ts";
import type { FlowStep } from "../../flows/types.ts";
import { heldBy } from "../../rules/book.ts";
import { eventsOf } from "../flows.ts";
import { byAmount, movesMoney, partsOf, unnamed } from "../parts.ts";
import { approvalsOf, capsOf } from "../../runtime/settings.ts";
import { quietOf } from "../../runtime/quiet.ts";
import { scopesOf } from "../scopes.ts";
import type { Carry, Login, Whole } from "../types.ts";
import { allOf, backOf, toolName, type One } from "./build.ts";
import { asNode, loginName, SERVICE, throughService } from "./calls.ts";
import { DAYS, EARLIER } from "./done.ts";
import { OWN } from "../../runtime/names.ts";
import { reached, watchTo } from "./hand.ts";
import { startsItself, type FlowFlow } from "./flows.ts";
import type { Kept } from "./knows.ts";
import { loginOf } from "./logins.ts";
import { FRONTS, fronts, modelNode } from "./main.ts";
import { ASKS, tableName } from "./rules.ts";
import { KEY, startLogins } from "./starts.ts";
import { NEXT } from "./tools.ts";

const nameOf = (u: PlatformUse) => u.alias ?? u.id;

export function carriesOf(all: One): Carry[] {
  const { whole } = all, b = whole.blueprint, out: Carry[] = [], add = (at: string, says: string, how: Carry["how"], more: Partial<Carry> = {}) => { out.push({ at, says, how, ...more }); };
  const model = modelNode(whole), at = (p: string) => b.platforms.find((u) => nameOf(u) === p)!, asks = all.asking.map((f) => ASKS[f]!.name).join(", ");
  add("instructions", "The system message of the Agent node, with the rules it is told", "own", { part: "Agent" });
  add("model", `${b.model.id}, in n8n's own model node`, "own", { part: "Model", ...(model.so ? { so: model.so } : {}) });
  b.starts.forEach((s, i) => {
    if (s.on === "message") { const h = fronts(whole); return h.length ? add(`starts.${i}`, `Messages in ${h.map((f) => FRONTS[f.id]!.name).join(", ")}`, "own", { part: FRONTS[h[0]!.id]!.hears[0] }) : add(`starts.${i}`, "Messages", "not", { so: "None of the places people meet it has a part in n8n. Add one that has: Slack, Teams, Telegram, WhatsApp, email, a chat page or an API." }); }
    if (s.on === "agent") return add(`starts.${i}`, `Another agent asks it${s.from?.length ? `: ${s.from.join(", ")}` : ""}`, "own", { part: "When another agent asks", so: "The other agent has to be in the same n8n, and calls this workflow with { say, from }." });
    const g = all.main.began[`starts.${i}`]!; add(`starts.${i}`, g.says, g.how, { part: g.part, ...(g.so ? { so: g.so } : {}) });
  });
  for (const u of b.platforms) {
    const n = nameOf(u), title = loginName(whole, u), kind = loginOf(u, whole.platforms[u.id]!), back = throughService(whole, u, all.logins);
    add(`platforms.${n}`, back ? `The sign-in service holds the logins to ${title}` : `n8n keeps the login to ${title}, as ${kind.type}`, back ? "back" : "own", { platform: u.id, part: back ? SERVICE : title });
    const auth = whole.platforms[u.id]!.auth.find((a) => a.kind === u.auth) ?? whole.platforms[u.id]!.auth[0];
    if (unsigned(auth)) add(`platforms.${n}.signing`, `${title} wants every request signed, and neither n8n nor the service does it this way`, "not", { platform: u.id, so: `Its way of signing is: ${auth.scheme}. The service sends one word as a bearer token instead, so its calls work only where ${title} takes that too.` });
    if (u.as === "person") {
      if (back) add(`platforms.${n}.rights`, `Each person signs in to ${title} once, at the sign-in service, and calls are made as them`, "back", { platform: u.id, ...(u.alone ? { so: `Work that begins by itself uses the account signed in for that, and only then.` } : {}) });
      else if (all.logins === "n8n") add(`platforms.${n}.rights`, `Each person connects their own ${title} account in n8n`, "own", { platform: u.id, so: "This needs n8n's end-user credentials, which are a preview in its Enterprise plan. Without them the one login is used for everybody." });
      else add(`platforms.${n}.rights`, `n8n makes every ${title} call with one stored login`, "not", { platform: u.id, so: `Whoever talks to the agent can do in ${title} what that one account can do, and ${title} records the account and not the person. Give it the fewest rights that will do, or write this with the sign-in service.` });
    }
  }
  for (const t of all.tools) {
    const name = t.tool.name;
    add(`tools.${name}`, `A workflow of its own, "${t.flow.name}"`, "own", { part: name });
    const walk = (steps: typeof t.tool.steps, p: string, inside = "") => { for (const s of steps) {
      if ("call" in s) { const c = t.code.calls.find((x) => x.step === inside + s.id)!, n = asNode(whole, c, { logins: all.logins, about: "" }); add(`${p}.${s.id}`, n.own ? `n8n's own node: ${t.nodes[inside + s.id]}` : throughService(whole, c.use, all.logins) ? `A request through the sign-in service: ${t.nodes[inside + s.id]}` : `A request with n8n's login: ${t.nodes[inside + s.id]}`, throughService(whole, c.use, all.logins) ? "back" : "own", { part: t.nodes[inside + s.id]!, platform: at(s.call.split(".")[0]!)?.id ?? c.use.id }); } else add(`${p}.${s.id}`, "each" in s ? "A loop over what was found, in What comes next" : "code" in s ? `The code of ${s.code}, in What comes next` : "Where it stops, in What comes next", "code", { part: "What comes next" });
      if ("each" in s) walk(s.do, `${p}.${s.id}.do`, `${inside}${s.id}.`);
    } };
    walk(t.tool.steps, `tools.${name}.steps`);
  }
  for (const f of all.flows) flowLines(all, f, add);
  for (const s of Object.keys(b.settings ?? {})) add(`settings.${s}`, "A field in the Settings workflow", "own", { part: "Fill these in" });
  add("rules.ask", `Asked in ${asks} with a yes and a no, and the workflow waits. What each call needs is in Go through the rules`, "own", { part: `Ask in ${ASKS[all.asking[0]!]!.name}`, so: "n8n takes a yes from whoever opens the link in the question, and does not say who it was. Ask in a place only the right people can read." });
  b.memory?.forEach((m) => add(`memory.${m.about}`, `Kept for ${m.days} days in the data table ${tableName(whole, "memory")}, with tools to keep and to forget`, "own", { part: "What is remembered", ...(m.about === "case" ? { so: "It looks up what is kept about a case with a tool of its own, look_back. In Patchbay the lines come with the record." } : {}) }));
  if (b.rules.runs === "approver") add("rules.runs", "Calls are made as whoever asked", "not", { so: "n8n does not say who said yes, so it cannot use their sign-in. Let whoever has the rights ask for it themselves." });
  if (b.rules.approver) add("rules.approver", "Who says yes is worked out in Go through the rules", "code", { part: "Go through the rules" });
  if (b.rules.never?.length) add("rules.never", "Calls it may never make are not in the workflows at all, and sentences are in its instructions", "own", { part: "Agent" });
  if (b.guards?.own?.length) add("guards.own", "Written out as code in Go through the rules", "code", { part: "Go through the rules" });
  if (b.guards?.limits?.length) add("guards.limits", `Written out as code in Go through the rules, and counted in the data table ${tableName(whole, "counts")}`, "code", { part: "Go through the rules" });
  if (!b.guards?.links && b.guards?.outside !== "mark") add("guards.links", "Addresses in an answer are not looked at", "not", { so: "Under Guardrails, name the sites it may link to. An answer with another address in it then goes back to be written again." });
  if (b.guards?.links) add("guards.links", "Looked for in The answer: one with another address in it goes back to be written again, twice at most", "code", { part: "The answer", ...(b.guards.links.length ? {} : { so: "None may be given at all. In Patchbay it may also give one that it found itself." }) });
  if (b.tools.length || b.flows?.length || b.guards?.outside) add("guards.outside", "What came from outside is marked as something to read and not to obey", "code", { part: "Before the agent", ...(b.guards?.outside !== "mark" ? { so: "A value that stands only in such text is not held back by itself here. Have every write that could use one ask first." } : {}) });
  for (const m of b.team?.members ?? []) {
    const one = allOf(all).find((o) => o.whole.blueprint.name === m.agent), how = b.team!.how;
    if (all.round.includes(m.agent) && !one) add(`team.${m.agent}`, `${m.agent} is not written with it`, "not", { so: "It has this agent in its own team, and n8n cannot hold two that call each other. Write it out by itself." });
    else add(`team.${m.agent}`, `Its own workflows, in the files that begin with team-${m.agent}, and a tool of the agent to ask it`, "own", { part: `ask_${m.agent.replaceAll("-", "_")}`, so: [
      how === "pass" ? "The conversation stays with this agent, which hands on what is said and gives back the answer." : how === "side" ? "n8n may ask them one after the other and not at once." : "",
      b.team!.shares?.length ? `What they share (${b.team!.shares.join(", ")}) goes with what this agent writes to them, and is not kept for them.` : "", m.most?.minutes ? `Its ${m.most.minutes} minutes are not counted.` : "",
      "What sets it going by itself, and where people meet it, come with it when it is written out as an agent of its own.",
    ].filter(Boolean).join(" ") });
  }
  if (all.tables.some((t) => t.name === tableName(whole, "done"))) add("rules.earlier", `Calls that a rule looks back at are kept in the data table ${tableName(whole, "done")}`, "own", { part: EARLIER, so: `What they gave is kept there too, and passed over after ${DAYS} days. Who can open the data tables of this n8n can read it.` });
  if (b.rules.spend) add("rules.spend", `At most ${b.rules.spend.perDay} ${b.rules.spend.currency} moved in a day: held in Go through the rules, and added up in the data table ${tableName(whole, "counts")}`, "code", { part: "Go through the rules", so: "It is added up before the call is made, so a payment that the platform then refuses counts too, until the next day." });
  settingLines(all, add);
  if (b.rules.hide?.length) add("rules.hide", "Runs that went well are not kept by n8n, so no personal detail stays in its log", "own", { so: "n8n cannot blank single fields. Runs that failed are kept whole, for whoever looks into them." });
  if (b.handover) {
    const h = b.handover, hand = all.hand!, most = h.over && `${h.over.amount}${h.over.currency ? ` ${h.over.currency}` : ""}`, on = (h.on ?? []).filter((x) => ["rule", "amount", "no right to it"].includes(x)), lost = [
      "The colleague is told what the person wrote last and why, and not what was done before.", "After that the agent goes on answering, and the colleague writes to the person themselves.",
      most ? `What moves more than ${most} is not done, which is held as code in Go through the rules.` : "", on.length || h.over ? "It is not handed over by itself for an amount, a rule or a missing right: the model is told why something was not done, and may hand it over." : "", h.after?.length ? "Nobody is reminded when it is not taken." : ""];
    add("handover", `Where the words are plain it is handed over without the model${h.topics?.length ? `, and for ${h.topics.map((t) => t.name).join(", ")}` : ""}. The model may do it too, with ${OWN.hand}`, "code", { part: "Before the agent", so: lost.filter(Boolean).join(" ") });
    h.to.forEach((d, i) => { const t = hand.told.find((x) => x.desk === d); if (t) add(`handover.to.${i}`, `${d.who} is told ${t.how}`, "own", { part: hand.flow.name, ...("tool" in d.where ? { so: "That tool waits here for the same yes as when the agent uses it. Name a channel instead to have it told at once." } : {}) }); else add(`handover.to.${i}`, `${d.who}`, "not", { so: "bench" in d.where ? "It was to wait on the agent's own page, and n8n has none. Name a channel." : "n8n has no part here that writes to that place. Name a channel in Slack, Teams, Telegram, WhatsApp, Google Chat or by email." }); });
  }
  if (b.watch) { const to = watchTo(b.watch); add("watch", to ? `When a workflow fails, ${b.watch.tell.who} is told in ${ASKS[to.front]!.name}` : `When a workflow fails, whoever is named in the settings is told in ${ASKS[all.asking[0]!]!.name}`, "own", { part: `${b.title}: when something fails`, so: `${to ? "" : "n8n cannot write to the place that was named. "}Each failure is told by itself, at any hour. A platform that did not answer, a limit that was reached and a start that was missed are not told: the agent says the first two to whoever is there.` }); }
  if (b.watch?.alarm) add("watch.alarm", "Telling somebody when n8n itself is not running", "not", { so: `n8n cannot say that it is down. Have something outside look at its address /healthz and write to ${b.watch.alarm}.` });
  for (const k of whole.books) for (const r of k.rules) add(`rules.books.${k.name}.${r.id}`, heldBy(r) === "read" ? "Read by a second model, which says whether it is kept" : "Written out as code in Go through the rules", "code", { part: "Go through the rules" });
  for (const f of b.fronts) { const x = FRONTS[f.id]; if (x) add(`fronts.${f.id}`, `${x.name}: ${x.about}`, "own", { part: x.hears[0], ...(WAITS[f.id] && all.asking.length ? { so: WAITS[f.id]! } : {}) }); else add(`fronts.${f.id}`, `People meeting it in ${f.id}`, "not", { so: "n8n has no part for this one. Give the agent a place that has one as well: Slack, Teams, Telegram, WhatsApp, email, a chat page, or an API, whose address your own front end can use." }); }
  for (const t of b.tests) add(`tests.${t.name}`, "Written to tests.json", "not", { so: "n8n has nowhere to run a test against made-up records. They are run here, against the practice platforms, and the file says what each one looks for." });
  for (const k of all.knows?.kept ?? []) knownLine(all, k, add);
  // Steps of a flow that hold code or a loop.
  for (const f of all.flows) for (const p of partsOf(whole)) if (p.at.startsWith(`flows.${f.def.id}.`) && !out.some((c) => c.at === p.at)) add(p.at, `Worked out in ${NEXT}`, "code", { part: NEXT });
  // Anything there is no line for yet is said to be left out, never left unsaid.
  for (const p of partsOf(whole)) if (!out.some((c) => c.at === p.at)) add(p.at, p.says[0]!.toUpperCase() + p.says.slice(1), "not", { so: "It is left out of the workflows. Take it out of the agent if it can do without, or add it by hand in n8n. The list for Make says whether the program that goes with Make has it." });
  return out;
}

const MANY: Login["whose"] = "one for all";
export function loginsOf(all: One): Login[] {
  const out: Login[] = [], add = (l: Login) => { const had = out.find((x) => x.name === l.name && x.kind === l.kind); if (had) had.scopes = [...new Set([...had.scopes, ...l.scopes])]; else out.push(l); };
  for (const one of allOf(all)) {
    const { whole } = one, b = whole.blueprint, m = modelNode(whole).login;
    add({ platform: "model", name: m[1], kind: m[0], scopes: [], where: "Credentials in n8n: the key of the account that pays for the model", whose: MANY });
    for (const u of b.platforms) {
      const k = loginOf(u, whole.platforms[u.id]!), back = throughService(whole, u, one.logins), scopes = scopesOf(whole, u);
      if (back) add({ platform: nameOf(u), name: loginName(whole, u), kind: u.auth, scopes, where: "The sign-in service: the client of your own app, in its settings", whose: u.as === "person" ? "each person" : MANY });
      else add({ platform: nameOf(u), name: loginName(whole, u), kind: k.type, scopes, where: `Credentials in n8n. ${k.fill}`, whose: MANY });
    }
    const starts = [...b.starts, ...(b.flows ?? []).flatMap((f) => f.starts), ...one.flows.flatMap((f) => eventsOf(f.read)).map((e) => ({ on: "event" as const, platform: e.split(".")[0]!, event: e.split(".").slice(1).join("."), do: "" }))];
    for (const l of startLogins(whole, starts)) add({ ...l, scopes: [], where: l.kind === "crypto" ? "Credentials in n8n: the key the platform shows where you tell it the address" : l.name === KEY ? `Credentials in n8n: a header of your own, such as "x-key", and a long word that whoever calls has to send` : "Credentials in n8n", whose: MANY });
    if (one.answers) add({ platform: "webhook", name: KEY, kind: "httpHeaderAuth", scopes: [], where: `Credentials in n8n: a header of your own, such as "x-key", and a long word that whoever calls has to send`, whose: MANY });
    // Where a conversation is handed over, and where a failure is told, may be a place people do not write in.
    for (const f of new Set([...(one.hand?.told ?? []).map((x) => reached(x.desk.where)?.front), watchTo(b.watch)?.front])) if (f) add({ platform: f, name: ASKS[f]!.name, kind: ASKS[f]!.login, scopes: [], where: "Credentials in n8n", whose: MANY });
    for (const f of new Set([...fronts(whole).map((x) => x.id), ...one.asking])) for (const x of [FRONTS[f]?.login, FRONTS[f]?.hearing]) if (x) add({ platform: f, name: x[1], kind: x[0], scopes: [], where: "Credentials in n8n", whose: MANY });
  }
  if (backOf(all).length) add({ platform: "service", name: SERVICE, kind: "httpHeaderAuth", scopes: [], where: `Credentials in n8n: name "x-key", value the KEY of the sign-in service`, whose: MANY });
  return out;
}

/** Where the one who wrote is kept waiting for the answer. */
const WAITS: Partial<Record<string, string>> = {
  api: "Whoever calls gets the answer in the same request. Where somebody has to say yes first, the request stays open until they have, so let the caller wait that long.",
  web: "Where somebody has to say yes first, n8n's chat page may show nothing afterwards. What was done is then in n8n's list of runs, and the person can ask again.",
};

/** The lines of one flow: what sets it going, and what each step became. */
function flowLines(all: One, f: FlowFlow, add: (at: string, says: string, how: Carry["how"], more?: Partial<Carry>) => void): void {
  const { whole } = all, d = f.def, at = `flows.${d.id}`, asks = [...new Set(all.asking.map((x) => ASKS[x]!.name))].join(", "), wait = "Until somebody answers, or it is time";
  add(at, `A workflow of its own, "${f.flow.name}". What keeps it going, over days and restarts, is carried whole in ${NEXT}`, "own", { part: f.flow.name, so: [`A run that n8n itself loses cannot be taken up again. It is told to whoever looks after it, and has to be started anew.`, d.most?.spend ? `What it moves is added up in ${NEXT}, and it goes no further once that is ${d.most.spend.amount} ${d.most.spend.currency}.` : "", "Stopping a run by hand in n8n leaves its lines in the data table; delete them there, or the same work cannot be started again."].filter(Boolean).join(" ") });
  d.starts.forEach((s, i) => {
    const p = `${at}.starts.${i}`;
    if (s.on === "message") return add(p, `The agent starts it, with its tool ${toolName(d.id)}`, "own", { part: toolName(d.id) });
    if (s.on === "agent") return add(p, "Another agent starts it, through this one", "own", { part: toolName(d.id), so: "The other agent asks this one, which has the tool to start it." });
    const own = startsItself(d, s), g = own ? f.starts[i]! : all.main.began[p]!;
    add(p, own ? g.says : `${g.says}. The agent reads it and starts the flow, since the event does not say all it needs`, g.how, { part: g.part, ...(g.so ? { so: g.so } : {}) });
  });
  for (const w of f.read.work) if (w.flow === d.id) {
    const n = asNode(whole, w.made, { logins: all.logins, about: "" }), back = throughService(whole, w.made.use, all.logins);
    add(w.at, n.own ? `n8n's own node: ${w.node}` : back ? `A request through the sign-in service: ${w.node}` : `A request with n8n's login: ${w.node}`, back ? "back" : "own", { part: w.node, platform: w.made.use.id });
  }
  const line = (s: FlowStep, p: string) => {
    const code = (says: string) => add(p, says, "code", { part: NEXT });
    if ("do" in s) code(`Its calls are nodes of their own. When it runs, how often it is tried again${s.undo ? " and what takes it back" : ""} is in ${NEXT}`);
    else if ("think" in s) { const t = f.read.thinks.find((x) => x.flow === d.id && x.step.id === s.id)!; add(p, s.agent && s.agent !== whole.blueprint.name ? `The agent ${s.agent} does it, in its own workflow` : "An agent node with only the tools of this step, held to the fields it must give back", "own", { part: t.node }); }
    else if ("ask" in s || "hand" in s) add(p, `Asked in ${asks} with a link to a page where it is answered${"hand" in s ? ", and kept in a chain that shows every change" : ""}`, "own", { part: `Write to them in ${ASKS[all.asking[0]!]!.name}`, so: "Whoever opens the link answers as the one it was sent to: n8n does not know who that is. Send it only where the right people read." });
    else if ("wait" in s) { const e = "event" in s.wait ? all.answers?.lines[s.wait.event] : undefined; add(p, e ? `The run waits until it is told. ${e.says}` : "The run waits in n8n until the time has come", "own", { part: e ? e.part : wait, ...(e ? { so: ["What happened before the run began is not seen.", (e.so ?? "").replace("An event that is sent twice starts it twice.", "").trim()].filter(Boolean).join(" ") } : {}) }); }
    else if ("run" in s) code(`Worked through in the same run, in ${NEXT}`);
    else if ("together" in s) add(p, `Gone on with side by side, in ${NEXT}`, "code", { part: NEXT, so: "A call that needs a yes first holds up the others until it is answered." });
    else code(`Worked out in ${NEXT}`);
  };
  const walk = (all_: FlowStep[], p: string) => { for (const s of all_) { line(s, `${p}.${s.id}`); if ("together" in s) s.together.forEach((x) => walk(x, `${p}.${s.id}.together`)); if ("steps" in s) walk(s.steps, `${p}.${s.id}.steps`); } };
  walk(d.steps, `${at}.steps`);
  for (const c of Object.keys(d.clocks ?? {})) add(`${at}.clocks.${c}`, `Counted in ${NEXT}`, "code", { part: NEXT });
}

/** One base that it can look things up in: what went along, who is given which part of it there, and how old it is. */
function knownLine({ whole }: One, k: Kept, add: (at: string, says: string, how: Carry["how"], more?: Partial<Carry>) => void): void {
  const at = `knowledge.${k.base}`, title = whole.bases.find((x) => x.name === k.base)?.title ?? k.base, again = `patchbay kb build ${k.base}`;
  if (k.why === "not read") return add(at, `${title} is not in it`, "not", { so: `Its pages have not been read yet, so there is nothing to look in. Read them on its Knowledge page, or with ${again}, and write the agent out again.` });
  if (k.why === "too large") return add(at, `${title} is not in it`, "not", { so: "It is too large to stand in a workflow. Make two bases of it, or fewer pages, and write the agent out again." });
  const b = whole.blueprint, known = new Set(whole.books.flatMap((x) => Object.entries(x.groups ?? {}).filter(([, g]) => g.people?.length).map(([n]) => n))), api = b.fronts.some((f) => f.id === "api"), groups = k.only.filter((l) => l.startsWith("g:")).map((l) => l.slice(2)).filter((g) => !k.only.includes(`p:${g.toLowerCase()}`)), lost = groups.filter((g) => !known.has(g));
  add(at, `${title}, looked in with Patchbay's own search, which stands in the workflow with the pages`, "code", { part: "Look it up", so: [
    `It holds the pages as they were read on ${k.head!.at.slice(0, 10)}, and n8n does not read them again. After a change, read them here (${again}), write the agent out again and run set-up.mjs again.`,
    k.head!.practice ? "Some of them were read from a practice platform and hold made-up records. Read them again from the real one first." : "",
    k.held ? "What only its own platform can say who may see is left out, since n8n cannot ask it as the person who is asking." : "",
    k.only.length ? `Parts that are not for everybody are given only to the people they are for, by the address or the groups of whoever is asking. Work that begins by itself is given only what is for everybody.` : "",
    lost.length ? `Who is in ${lost.join(", ")} is not known there${api ? " unless your own front end says so at the API address" : ""}, so what is for them alone is given to nobody${api ? " else" : ""}. Name their people in a group of the rules.` : "",
    k.only.length ? "Whoever can open the workflow in n8n can read all of it." : "",
  ].filter(Boolean).join(" ") });
}

/** The agent's settings: those that decide about money are held as code, and what n8n has no part for is named with what to do. */
function settingLines({ whole, team }: One, add: (at: string, says: string, how: Carry["how"], more?: Partial<Carry>) => void): void {
  const all = [{ whole }, ...team], b = whole.blueprint, { two, notOwn, standIn, expires, nobody, remind } = approvalsOf(b), caps = capsOf(b), held = { part: "Go through the rules" };
  if (all.some((o) => byAmount(o.whole))) add("limits.each payment on its own", "Amounts are held for each payment on its own, and not added up over the day", "not", { so: "Two payments of 400 to the same place both pass a limit of 500. In Patchbay's own tests they are added up, so more is asked about there than here. For a limit over several payments, set how much money it may move in a day: that one is added up here." });
  if (all.some((o) => o.whole.blueprint.guards?.limits?.some((l) => l.writes !== undefined))) add("limits.a list counts as one", "A limit on writes counts calls, and not the records in them", "not", { so: "One call that changes a list of 50 records counts as one write. Have calls that take a list ask first, where that matters." });
  if (unnamed(all.map((o) => o.whole))) add("approvals.nobody named", "Work that starts by itself can be agreed to by whoever has the link to the question", "not", { so: "Nobody is named who says yes when no person asked for it, so the question goes to whoever looks after the agent. Name somebody: under Rules, who says yes, and in a flow, who each question goes to. Put the question where only they can read it." });
  const count = "Under Guardrails, a limit on calls or writes for each conversation or day is carried: set one there.";
  if (caps.amount) add("limits.amount", `Never more than ${caps.amount.most} ${caps.amount.currency} in one payment, whoever says yes: held in Go through the rules. What cannot be told is not done`, "code", held);
  if (b.guards?.twice !== "mark" && movesMoney(whole)) add("guards.twice", `The same payment within six days asks first, and says when it went before: held in Go through the rules, and remembered in the data table ${tableName(whole, "counts")}`, "code", { ...held, so: "It is remembered before the call is made, so one that the platform then refuses is asked about too when it is tried again." });
  if (two) add("approvals.two", `Over ${two.over} ${two.currency} two are asked, one after the other: held in Go through the rules`, "code", { ...held, so: "n8n does not say who pressed the button. So two have to be asked in two places: where both questions would go to the same person or group, nothing is done. Somebody who can read both places could still answer both." });
  if (notOwn === "no") add("approvals.notOwn", "A payment is never put to whoever asked for it: held in Go through the rules, where the question goes to somebody else, or nothing is done", "code", { ...held, so: "n8n does not say who pressed the button. Where a group or a channel is asked, somebody in it could agree to their own request. Name a person instead, or a group they are not in." });
  if (standIn) add("approvals.standIn", "Who is asked instead is worked out in Go through the rules", "code", held);
  if (expires) add("approvals.expires", "The question ends then, in n8n's own waiting", "own", { part: "Go through the rules" });
  if (nobody === "stand-in") add("approvals.nobody", standIn && expires ? "The question goes to the stand-in, once" : "Nothing is done, and the agent says so", standIn && expires ? "code" : "not", standIn && expires ? held : { so: "Say who stands in and how long a question stands." });
  if (nobody === "owner") add("approvals.nobody", "Nothing is done, and the agent says so", "not", { so: "Whoever answers for the agent is not told. Name a stand-in, who is then asked." });
  if (remind) add("approvals.remind", "It asks once", "not", { so: "n8n sends a question once and waits. Give a shorter time for it to stand, and a stand-in who is asked after that." });
  if (caps.writes !== undefined) add("limits.writes", `Changes in one run are not counted against ${caps.writes}`, "not", { so: count });
  if (caps.sends !== undefined) add("limits.sends", `Messages in one run are not counted against ${caps.sends}`, "not", { so: count });
  if (caps.samePerson !== undefined) add("limits.samePerson", "How often one person is written to is not counted", "not", { so: `${count} Or have messages it sends by itself ask first.` });
  if (caps.recordDay !== undefined) add("limits.recordDay", "How often one record is changed is not counted", "not", { so: `${count} Or have such changes ask first.` });
  if (caps.personDay !== undefined) add("limits.personDay", "Messages of one person are not counted", "not", { so: "Anybody who can reach it may write as often as they like, and each answer costs. Keep it where only the right people are." });
  if (caps.talk !== undefined) add("limits.talk", "Messages of one conversation are not counted", "not", { so: "A conversation goes on for as long as somebody writes, and each answer costs. Set a spending limit where the model is paid for." });
  for (const p of b.platforms) if (p.perDay !== undefined) add(`platforms.${nameOf(p)}.perDay`, `Requests to ${whole.platforms[p.id]!.name} are not counted against ${p.perDay} a day`, "not", { platform: p.id, so: `${whole.platforms[p.id]!.name} answers with its own limit when it is reached. ${count}` });
  if (quietOf(b).length) add("work.quiet", "It writes at any hour", "not", { so: "On the Job page, choose times of day for it to begin that are outside those hours." });
}
