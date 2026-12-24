// From one sentence, or from what was kept out of a company's files, to everything that can be laid out before anything is
// asked. No model is needed. Where one has done the thinking, its Thoughts are laid over this and checked in the same way.
import type { Blueprint, Setting, Start } from "../blueprint/types.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Found, Passage, Source } from "../learn/types.ts";
import { companyOf, weekCron } from "../options/company.ts";
import type { House } from "../options/types.ts";
import { cannotOf } from "./cannot.ts";
import { EXACT, FRONTS, frontFace, hostFace, platformName, system, SYSTEMS, type SystemId } from "./known.ts";
import { read, untimed, type Reading } from "./read.ts";
import { instructionsOf, jobOf, titleOf } from "./say.ts";
import type { Ask, Item, Plan, Thoughts } from "./types.ts";
import { cap, cut, lead, telling, uniq } from "./words.ts";

export interface Brought { found: Found[]; sources: Pick<Source, "id" | "title" | "file">[] }
export interface PlanOptions {
  /** Kept out of files. It counts as said. */
  brought?: Brought;
  thoughts?: Thoughts;
  /** Platforms the company uses, or is signed in to. */
  uses?: string[];
  bases?: { name: string; title?: string }[];
  /** This machine's time zone. The company's own stands over it. */
  zone?: string;
  /** What the company has said for all its agents. */
  house?: House | undefined;
}

const quote = (s: string) => `You said “${cut(s, 60)}”`;
const known = (f: Found) => f.decided?.is !== "left out";

/** What was meant by a word for a kind of system: the one named, one they already use, or the likeliest. */
export interface Meant { id: SystemId | string; platform?: string; name: string; sure: Item["sure"]; why: string; systems: SystemId[]; missing?: string; from?: Item["from"] }

export function platformsIn(r: Reading, shelf: Shelf, uses: string[] = []): Meant[] {
  const out: Meant[] = [], here = (id: string) => shelf.platform(id);
  const bring = (name: string) => `${name} is not in the catalogue yet. \`patchbay add <address or file>\` brings it in from its API description.`;
  for (const n of r.named) {
    if (out.some((o) => o.platform === n.platform)) { const o = out.find((x) => x.platform === n.platform)!; o.systems = uniq([...o.systems, ...n.systems]); continue; }
    const p = here(n.platform), name = p ? platformName(shelf, p.id) : n.name, systems = n.systems.length ? n.systems : SYSTEMS.filter((s) => s.from.includes(n.platform)).map((s) => s.id);
    out.push({ id: n.platform, platform: n.platform, name, sure: "said", why: quote(n.from), systems, ...(p ? {} : { missing: bring(n.name) }) });
  }
  const google = out.some((o) => /^(google|gmail)/.test(o.platform ?? ""));
  for (const s of r.systems) {
    const serves = system(s.id), had = out.find((o) => o.platform && (serves.from.includes(o.platform) || o.systems.includes(s.id)));
    if (had) { had.systems = uniq([...had.systems, s.id]); continue; }
    const theirs = serves.from.find((id) => uses.includes(id) && here(id));
    const near = google ? [...serves.from].sort((a, b) => Number(/^(google|gmail)/.test(b)) - Number(/^(google|gmail)/.test(a))) : serves.from;
    const pick = theirs ?? near.find((id) => here(id));
    const why = theirs ? `${quote(s.from)}, and you use ${platformName(shelf, theirs)}` : `${quote(s.from)}. Which one is not said`;
    if (pick) out.push({ id: s.id, platform: pick, name: platformName(shelf, pick), sure: theirs ? "likely" : "guess", why, systems: [s.id] });
    else out.push({ id: s.id, name: cap(serves.name), sure: "guess", why: quote(s.from), systems: [s.id], missing: `None of its kind is in the catalogue yet. Name yours, and \`patchbay add <address or file>\` brings it in.` });
  }
  return out;
}

/** Whether a hit is about the thing that was looked for, and not only shares a word such as "report" or "list". */
function about(find: string, hit: string): boolean {
  const things = telling(find).filter((w) => !/^(list|get|create|add|update|remove|read|search|send|reply|move|approve|schedule|upload|download|query|status|report|record|records|item|items|details)$/.test(w)).map((w) => w.replace(/(ies|y|es|s)$/, ""));
  const words = hit.toLowerCase().replace(/\bmail\b/g, "email mail");
  return !things.length || things.some((t) => words.includes(t));
}

export interface Act { call: string; platform: string; effect: Effect; says: string; from: string; or: string[]; title: string; firm: boolean }
/** Calls for the work that was spoken of, best first, a few for each platform. */
export function actionsIn(r: Reading, meant: Meant[], shelf: Shelf, alone: boolean): Act[] {
  const out: Act[] = [];
  const quiet = !/\b(creat|add|rais|send|enter|chang|updat|book|pay|refund|repl|post|write|draft|chas|remind|tell|let|sort|put|sign|make|cancel|move|assign|rout|ring|text|order|email|fill|log|fix)\w*/i.test(r.text);
  for (const m of meant) {
    if (!m.platform || m.missing || !shelf.count(m.platform)) continue;
    const mine: Act[] = [];
    // A product that does several things was named for one of them: "Outlook" for its mail says nothing of its calendar.
    for (const { work, from } of r.works.filter((w) => m.systems.includes(w.work.in) && (w.work.when.source !== "." || m.systems.length === 1 || !!system(w.work.in).when?.test(r.text)))) {
      if (quiet && work.effect !== "read") continue;
      const exact = EXACT[m.platform]?.[work.find], firm = work.when.source !== ".", why = firm ? from : r.systems.find((s) => s.id === work.in)?.from ?? r.named.find((n) => n.platform === m.platform)?.from ?? from;
      if (exact === null) continue;
      const hits = shelf.find(work.find, { platforms: [m.platform], effects: [work.effect], limit: 8 }).filter((h) => about(work.find, `${h.title} ${h.id}`));
      // Its own calls for the person signed in, or those for any account, by who it works as.
      const ranked = hits.map((h, i) => ({ h, s: i + (/\.(me|my)\./.test(`.${h.id}.`) ? (alone ? 4 : -4) : 0) + (/\bbeta|\bbulk|\bbatch|deprecated/i.test(h.id) ? 3 : 0) + h.id.split(".").length * 0.4 })).sort((a, b) => a.s - b.s).map((x) => x.h.id);
      const best = shelf.get(exact ? `${m.platform}.${exact}` : ranked[0] ?? "");
      if (!best || mine.some((a) => a.call === best.id)) continue;
      mine.push({ call: best.id, platform: m.platform, effect: best.effect, says: work.says, from: why, title: best.title, or: ranked.filter((id) => id !== best.id).slice(0, 3), firm });
    }
    // The plain use of a system stands for it only where nothing firmer was said.
    const firm = mine.filter((a) => a.firm);
    const kept = mine.filter((a) => a.firm || !firm.some((f) => (f.effect === "read") === (a.effect === "read")));
    out.push(...kept.slice(0, r.needs.size > 14 ? 7 : 5));
  }
  return fed(uniq(out, (a) => a.call), shelf);
}
/** A call that wants an id is no use alone: the reads that find it come with it, unless something already there does. */
function fed(acts: Act[], shelf: Shelf): Act[] {
  const out: Act[] = [];
  const bring = (a: Act, deep: number) => {
    const needs = new Map<string, string[]>(); for (const r of shelf.related(a.call)) if (r.required && r.needs.startsWith("path.")) needs.set(r.needs, [...(needs.get(r.needs) ?? []), r.id]);
    for (const ids of needs.values()) {
      if (deep > 3 || ids.some((id) => id === a.call || acts.some((x) => x.call === id) || out.some((x) => x.call === id))) continue;
      // What reads the same kind of record finds it too: a search for tickets gives a ticket's id.
      const kind = shelf.get(ids[0]!)?.record, op = shelf.get(ids[0]!); if (!op || acts.some((x) => x.call !== a.call && x.effect === "read" && kind && shelf.get(x.call)?.record === kind)) continue;
      const next: Act = { call: op.id, platform: a.platform, effect: op.effect, says: `Find ${lead(op.title.replace(/^(list|get|search|find|retrieve|returns?)( all| a list of)? /i, "").replace(/\.$/, ""))}`, from: a.from, or: [], title: op.title, firm: a.firm }; bring(next, deep + 1); if (!out.some((x) => x.call === next.call)) out.push(next);
    }
  };
  for (const a of acts) { bring(a, 1); out.push(a); }
  return uniq(out, (a) => a.call);
}


export function plan(asked: string, shelf: Shelf, options: PlanOptions = {}): Plan {
  const brought = options.brought?.found.filter(known) ?? [], names = new Map((options.brought?.sources ?? []).map((s) => [s.id, s.title || s.file]));
  // Files speak too: what was kept from them is read with the sentence, and each thing remembers where it stood.
  const from = (f: Found): NonNullable<Item["from"]> => [...f.written, ...f.done].slice(0, 3).map((p: Passage) => ({ file: names.get(p.source) ?? p.source, at: p.at, words: p.words }));
  const where = (f: Found) => { const [first] = from(f); return first ? `${first.file}, ${first.at}` : "From your files"; };
  const jobs = brought.filter((f) => f.kind === "job"), text = asked.trim() || jobs.map((j) => j.says).join(" ");
  const beside = brought.filter((f) => ["job", "step", "platform"].includes(f.kind)).map((f) => f.says).join("\n");
  const r = read(text, shelf.platforms()), wide = beside ? read(`${text}\n${beside}`, shelf.platforms()) : r;
  const t = options.thoughts ?? {}, drop = new Set(t.drop ?? []);

  // ---- starts and who is there
  const fronts = r.fronts.filter((f) => f.front.id !== "email" || !r.fronts.some((x) => x.front.id !== "email"));
  const outsiders = fronts.some((f) => f.front.outside);
  const starts: Plan["starts"] = [];
  const job = t.job ?? jobOf(text || jobs[0]?.says || "");
  const firm = companyOf(options.house), zone = firm.zone ?? options.zone ?? "UTC", week = weekCron(firm);
  const todo = lead(cut(untimed(job).replace(/[.…]$/, ""), 180));
  const put = (id: string, start: Start, says: string, why: string, sure: Item["sure"]) => starts.push({ id: `starts.${id}`, says, why, sure, start });
  for (const x of r.times.slice(0, 3)) put(starts.some((s) => s.start.on === "schedule") ? `schedule.${starts.length + 1}` : "schedule", { on: "schedule", cron: /working day/i.test(x.from) ? x.cron.replace(/1-5$/, week) : x.cron, zone, do: `Do the work that is due: ${todo}` }, `Starts ${x.says}`, quote(x.from), x.hour ? "said" : "likely");
  if (!starts.length && ["start:schedule", "start:event", "start:email", "start:file", "start:condition", "start:nothing", "last:chase", "last:always"].some((n) => r.needs.has(n)) && !r.needs.has("start:message")) {
    const need = ["start:condition", "start:nothing", "start:event", "start:email", "start:file", "start:schedule", "last:always", "last:chase"].find((n) => r.needs.has(n))!;
    const soon = ["start:event", "start:email", "start:file", "start:condition", "last:always"].includes(need);
    put("schedule", { on: "schedule", cron: soon ? "*/15 * * * *" : `0 8 * * ${week}`, zone, do: soon ? `Look for what is new since the last time, and do the work: ${todo}` : `Do the work that is due: ${todo}` }, soon ? "Looks every 15 minutes for something new" : `Starts every ${week === "1-5" ? "weekday" : week === "*" ? "day" : "working day"} at 08:00`, `${quote(r.needs.get(need)!)}. How often is a guess`, "guess");
  }
  if (t.starts) { starts.length = 0; for (const s of t.starts) put(starts.some((x) => x.start.on === s.on) ? `${s.on}.${starts.length + 1}` : s.on, s, `Starts by ${s.on}`, "Worked out by your coding agent", "likely"); }
  const alone = starts.length > 0;

  // ---- platforms and actions
  const meant = platformsIn(wide, shelf, uniq([...(options.uses ?? []), ...(firm.platforms ?? [])]));
  for (const x of t.platforms ?? []) if (!meant.some((m) => m.platform === x.id)) { const p = shelf.platform(x.id); meant.push({ id: x.id, platform: x.id, name: platformName(shelf, x.id), sure: "likely", why: x.why ?? "Worked out by your coding agent", systems: SYSTEMS.filter((s) => s.from.includes(x.id)).map((s) => s.id), ...(p ? {} : { missing: `${x.id} is not in the catalogue yet` }) }); }
  for (const m of meant) if (!r.named.some((n) => n.platform === m.platform) && wide !== r) { const f = brought.find((b) => b.kind === "platform" && m.platform && read(b.says, shelf.platforms()).named.some((n) => n.platform === m.platform)); if (f) { m.sure = "said"; m.why = where(f); m.from = from(f); } }
  const platforms: Plan["platforms"] = meant.filter((m) => !drop.has(`platforms.${m.platform ?? m.id}`)).map((m) => ({ id: `platforms.${m.platform ?? m.id}`, says: `Works in ${m.name}`, why: m.why, sure: m.sure, platform: m.platform ?? String(m.id), name: m.name, ...(m.missing ? { missing: m.missing } : m.platform && !shelf.count(m.platform) ? { fetch: true as const } : {}), ...(m.from ? { from: m.from } : {}) }));
  const acts = actionsIn(wide, meant, shelf, alone && outsiders);
  let actions: Plan["actions"] = acts.map((a) => ({ id: `actions.${a.call}`, says: a.says, why: quote(a.from), sure: a.firm ? "likely" as const : "guess" as const, call: a.call, platform: a.platform, effect: a.effect, ...(a.or.length ? { or: a.or } : {}) }));
  if (t.actions) {
    actions = t.actions.flatMap((a) => { const op = shelf.get(a.call); return op ? [{ id: `actions.${op.id}`, says: op.title, why: a.why ?? "Worked out by your coding agent", sure: "likely" as const, call: op.id, platform: op.id.split(".")[0]!, effect: op.effect }] : []; });
    for (const a of actions) if (!platforms.some((p) => p.platform === a.platform)) { const p = shelf.platform(a.platform)!; platforms.push({ id: `platforms.${p.id}`, says: `Works in ${platformName(shelf, p.id)}`, why: "What it does needs it", sure: "likely", platform: p.id, name: platformName(shelf, p.id) }); }
  }
  actions = actions.filter((a) => !drop.has(a.id));
  const does = new Set(actions.map((a) => a.effect));

  // ---- rules
  const rules: Plan["rules"] = [];
  const writes = (["send", "create", "change", "delete", "money", "access"] as Effect[]).filter((e) => does.has(e));
  const never = r.told.filter((x) => x.kind === "never");
  if (writes.length) { const asks = r.told.find((x) => x.kind === "ask"); rules.push({ id: "rules.ask", says: "Reads freely, and asks before anything else", why: asks ? quote(asks.from) : "The usual. Each kind can be let go ahead later", sure: asks ? "said" : "likely", set: { rules: { ask: Object.fromEntries(writes.map((e) => [e, "always"])) } } }); }
  for (const l of r.limits.filter((x) => x.amount > 0).slice(0, 3)) rules.push({ id: `rules.over-${l.amount}`, says: `${l.way === "over" ? "Over" : "Up to"} ${l.amount.toLocaleString("en-GB")} ${l.currency}: ${l.way === "over" ? `waits for a yes${l.who ? ` from ${/^(me|myself)$/i.test(l.who) ? "you" : l.who.toLowerCase()}` : ""}` : "goes ahead"}`, why: quote(l.from), sure: "said", ...(writes.length ? { over: { amount: l.amount, currency: l.currency, ...(l.who ? { who: l.who } : {}) } } : {}) });
  for (const [i, n] of never.slice(0, 4).entries()) rules.push({ id: `rules.never-${i + 1}`, says: n.says, why: "Your words", sure: "said", set: { rules: { never: [n.says] } } });
  for (const [i, n] of r.told.filter((x) => x.kind === "only" || x.kind === "always").slice(0, 4).entries()) rules.push({ id: `rules.told-${i + 1}`, says: n.says, why: "Your words. Told to the model", sure: "said" });
  for (const [i, s] of (t.rules ?? []).entries()) rules.push({ id: `rules.thought-${i + 1}`, says: s, why: "Worked out by your coding agent", sure: "likely", set: { rules: { never: [s] } } });
  for (const f of brought.filter((x) => x.kind === "never")) rules.push({ id: `rules.${f.id}`, says: f.says, why: where(f), sure: "said", from: from(f), set: { rules: { never: [f.says] } } });

  // ---- knowledge
  const knowledge: Plan["knowledge"] = [];
  const base = r.needs.get("know:base") ?? r.needs.get("know:many");
  if (base) { const b = options.bases?.[0]; knowledge.push({ id: `knowledge.${b?.name ?? "documents"}`, says: b ? `Looks things up in ${b.title ?? b.name}` : "Looks things up in your documents", why: quote(base), sure: b ? "likely" : "guess", base: b?.name ?? "documents" }); }
  for (const k of t.knowledge ?? []) if (!knowledge.some((x) => x.base === k.base)) knowledge.push({ id: `knowledge.${k.base}`, says: `Looks things up in ${k.base}`, why: k.why ?? "Worked out by your coding agent", sure: "likely", base: k.base });

  // ---- work that lasts, and several agents
  const lasts = (["last:chase", "last:wait", "hold:ladder", "start:nothing"] as const).find((n) => r.needs.has(n));
  const flow: Item[] = [], step = (id: string, says: string, why: string) => flow.push({ id: `flow.${id}`, says, why, sure: "likely" });
  if (t.flow) t.flow.forEach((s, i) => step(`step-${i + 1}`, s, "Worked out by your coding agent"));
  else if (lasts && writes.length && actions.some((a) => a.effect === "read") && (lasts === "last:chase" || lasts === "last:wait")) {
    const why = quote(r.needs.get(lasts)!);
    step("first", "Write once, with what is wanted and by when", why); step("wait", "Wait five days", "How long is a guess"); step("look", "Look whether it is settled, and stop if it is", "Nobody is chased for what is done"); step("again", "Write again, plainer", why); step("last", "After the second time, hand it to a person", "Two reminders are enough before somebody rings");
  }
  const team: Item[] = (t.team ?? []).map((m) => ({ id: `team.${m.agent}`, says: `${m.agent}: ${m.when}`, why: "Worked out by your coding agent", sure: "likely" }));
  if (!team.length && platforms.length >= 6 && actions.length >= 18) team.push({ id: "team.split", says: "Could be split by platform, each part with fewer tools", why: `It has ${actions.length} actions in ${platforms.length} platforms. A model chooses better among fewer`, sure: "guess" });

  // ---- front ends and host
  const out: Plan["fronts"] = [];
  const front = (id: Plan["fronts"][number]["front"]["id"], why: string, sure: Item["sure"]) => { if (!out.some((f) => f.front.id === id)) out.push({ id: `fronts.${id}`, says: `People reach it by ${frontFace(id).name}`, why, sure, front: { id } }); };
  for (const f of fronts.slice(0, 4)) front(f.front.id, quote(f.from), "said");
  for (const f of t.fronts ?? []) front(f.id, "Worked out by your coding agent", "likely");
  if (!out.length) {
    // Where the team already talks, which also gives it somewhere to ask for a yes.
    const home = FRONTS.find((f) => f.on && platforms.some((p) => p.platform === f.on && !p.missing));
    if (r.outside && r.needs.has("with:outside") && !alone) front(r.needs.has("start:voice") ? "voice" : "widget", quote(r.outside), "guess");
    else front(home?.id ?? "web", home ? `You use ${home.id === "teams" ? "Microsoft 365" : home.name}, so people need nothing new` : "A page of its own works for anybody", "guess");
  }
  if (out.length) starts.push({ id: "starts.message", says: alone ? "Also answers when written to, and asks for a yes there" : "Starts when someone writes to it", why: alone ? "It needs somewhere to ask" : quote(r.needs.get("start:message") ?? r.fronts[0]?.from ?? cut(text, 50)), sure: "likely", start: { on: "message" } });
  const host = r.host ? { id: "host", says: `Runs on ${r.host.host.name}`, why: quote(r.host.from), sure: "said" as const, host: { id: r.host.host.id } }
    : { id: "host", says: `Runs on ${hostFace(homeOf(platforms.map((p) => p.platform), out.map((f) => f.front.id))).name}`, why: "Can be changed at the end without losing anything", sure: "guess" as const, host: { id: homeOf(platforms.map((p) => p.platform), out.map((f) => f.front.id)) } };

  // ---- what files gave
  const kept: NonNullable<Plan["kept"]> = [];
  for (const f of brought) if (f.gives.patch || f.gives.test) kept.push({ id: `kept.${f.id}`, says: f.says, why: where(f), sure: "said", from: from(f), patch: { ...(f.gives.patch ?? {}), ...(f.gives.test ? { tests: { [f.gives.test.name]: f.gives.test } } : {}) } });

  const settings: Record<string, Setting> = { ...(t.settings ?? {}) };
  const manner = brought.filter((f) => f.kind === "manner" || f.kind === "word" || f.kind === "step").map((f) => f.says);
  const extra = [...r.told.filter((x) => x.kind === "only" || x.kind === "always").map((x) => x.says), ...manner];
  return {
    title: t.title ?? titleOf(text), job, asked: text,
    instructions: t.instructions ?? instructionsOf(r, does, extra),
    starts, platforms, actions, knowledge: knowledge.filter((x) => !drop.has(x.id)), rules: rules.filter((x) => !drop.has(x.id)),
    ...(flow.length ? { flow } : {}), ...(team.length ? { team } : {}),
    fronts: out.filter((x) => !drop.has(x.id)), host,
    settings, ...(kept.length ? { kept } : {}),
    cannot: [...cannotOf(r), ...(t.cannot ?? []), ...platforms.filter((p) => p.missing && p.sure === "said").map((p) => ({ what: `Work in ${p.name} as it stands`, why: p.missing!, instead: "Everything else can be built first. Its actions are added once it is in." }))],
    asks: [] as Ask[],
  };
}

/** The cloud somebody with these platforms most likely has. */
export function homeOf(platforms: string[], fronts: string[]): Blueprint["host"]["id"] {
  if (platforms.some((p) => /^(microsoft|azure|dynamics)/.test(p)) || fronts.includes("teams")) return "azure-container-apps";
  if (platforms.some((p) => /^(google|gmail)/.test(p)) || fronts.includes("google-chat")) return "gcp-cloud-run";
  return "docker";
}
