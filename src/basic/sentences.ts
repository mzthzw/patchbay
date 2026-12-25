// A blueprint in plain sentences. Each says where in the blueprint it stands, so nothing can be said that is not there, and
// each part that can be pressed knows how to put its change back. What has no sentence is named by rest.ts.
import type { Access, Allow, Blueprint, CallUse, PlatformUse, Start, Step, Tool } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import type { Flow, FlowStep } from "../flows/types.ts";
import type { Handover, Place as At, Spend, Watch } from "../live/types.ts";
import { condition, listed as plainList, span, whoWords } from "../path/words.ts";
import { may, type May } from "../runtime/access.ts";
import { isPattern, matches } from "../runtime/rules.ts";
import { putAccess, putGo, putFronts, putMemory, putStart, type Went } from "./change.ts";
import type { Act, Bit, Choice, Edit, Known, Part, Sentence } from "./types.ts";
import { whenWords } from "./when.ts";
import { cap, count, does, field, front, FRONTS, host, human, isLook, isVerb, language, lead, listed, money, open, PER, PLATFORM, plainVerb, several, stop, technical, thing, uniq, zone } from "./words.ts";

/** One call a tool or a flow makes, as far as it is known. */
export interface Made { op: Act; known: boolean; use: PlatformUse | undefined; name: string; tool?: Tool; flow?: Flow; may: May }

const inside = (s: Step): string[] => "call" in s ? [s.call] : "do" in s ? s.do.flatMap(inside) : [];
const steps = (f: FlowStep): FlowStep[] => [f, ..."together" in f ? f.together.flat().flatMap(steps) : "each" in f && "steps" in f ? f.steps.flatMap(steps) : []];
/** Every call, those of a flow's own steps and of what it would undo with them. */
export function madeIn(b: Blueprint, k: Known): Made[] {
  const one = (call: string, from: { tool?: Tool; flow?: Flow }): Made => {
    const name = call.split(".")[0]!, use = b.platforms.find((p) => (p.alias ?? p.id) === name) ?? b.platforms.find((p) => p.id === name), id = use ? use.id + call.slice(name.length) : call, found = k.call(id);
    const op: Act = found ?? { id, title: "", record: "", effect: "change" };
    return { op, known: !!found, use, name: use?.alias ?? use?.id ?? name, ...from, may: may(b, { ...op, ...(found ? {} : { unsure: true }) }, { ...(use ? { platform: use.alias ?? use.id } : {}), ...(from.tool ? { tool: from.tool } : {}) }) };
  };
  return [...b.tools.flatMap((tool) => uniq(tool.steps.flatMap(inside)).map((c) => one(c, { tool }))), ...(b.flows ?? []).flatMap((flow) => uniq(flow.steps.flatMap(steps).flatMap((s) => [...("do" in s && Array.isArray(s.do) ? s.do : []), ...s.undo ?? [], ...s.moved ?? []]).flatMap(inside)).map((c) => one(c, { flow })))];
}
export const nameOf = (use: Pick<PlatformUse, "id" | "alias"> | undefined, name: string, k: Known) => { const own = PLATFORM[use?.id ?? name] ?? k.platform(use?.id ?? name) ?? human(use?.id ?? name).split(" ").map(cap).join(" "); return use?.alias && use.alias !== use.id ? `${own} (${human(use.alias)})` : own; };

const WAY: Record<Effect, string> = { read: "read", create: "create", change: "change", delete: "delete", send: "send", money: "pay", access: "change" };
const FITS: Record<Effect, RegExp> = {
  read: /^$/, create: /^(add|attach|book|charge|copy|create|draft|enter|file|invite|invoice|issue|keep|make|note|open|order|place|plan|post|prepare|publish|put|raise|record|request|reserve|schedule|submit|write)$/, change: /^(accept|apply|approve|archive|arrange|assign|award|cancel|change|clear|close|complete|confirm|correct|decline|extend|finish|fix|flag|freeze|hide|hold|lock|mark|match|merge|move|name|pause|publish|put|reject|release|rename|renew|reopen|replace|reschedule|reserve|restore|resume|reverse|score|set|settle|sort|split|start|stop|submit|swap|switch|tag|tidy|transfer|unlock|void|withdraw|turn on|turn off)$/,
  delete: /^(cancel|clear|delete|remove|void|withdraw)$/, send: /^(ask|chase|email|forward|invite|message|notify|offer|post|publish|remind|reply|request|send|share|submit|tell|text|warn|write)$/, money: /^(charge|collect|pay|refund|release|return|settle|transfer|make)$/, access: /^(add|give|remove|assign|invite|lock|unlock|share|transfer|turn on|turn off)$/,
};
/** What is done, from the call itself: "sends emails", "approves timesheets". `s`: as "it" does it. */
export function act(op: Act, s = true): string {
  const verb = plainVerb(/^[A-Za-z]+/.exec(op.title)?.[0].toLowerCase() ?? ""), fit = op.effect !== "read" && FITS[op.effect].test(verb) ? verb : undefined, say = (v: string) => { const [a, ...r] = v.split(" "); return [s ? does(a!) : a, ...r].join(" "); };
  const what = several(thing(op)); if (op.effect === "read") return `${say("read")} ${what}`;
  if (op.effect === "money") return /refund/i.test(op.title + op.record) ? `${say("pay")} money back` : `${say(fit ?? "pay")} ${fit === "charge" ? "people" : what}`;
  if (op.effect === "access") return `${say("change")} who has access (${what})`;
  return `${say(fit ?? WAY[op.effect])} ${/^(reply|respond)$/.test(fit ?? "") ? "to " : ""}${what}`;
}
const words = (s: string) => human(s).split(" ");
/** The tool's own name, where somebody gave it one that says more than its call: "send_payment_reminder". */
export function named(t: Tool, ops: Act[]): string | undefined {
  const w = words(t.name); if (!w[0] || !isVerb(w[0]) || isLook(w[0]) || w.length < 2 || technical(w.join(" ")).length) return undefined;
  const known = new Set(ops.flatMap((o) => [...words(o.id), ...words(o.title), ...words(o.record)]).flatMap((x) => [x, several(x)])); if (w.every((x) => known.has(x))) return undefined;
  const rest = w.slice(1).join(" "); return `${plainVerb(w[0])} ${/^(on|in|at|to|by|for|of|with|from|up|out|off|back)\b|\b(next|now|today|back|out|up|off|on|to|again|ly)$|ly$|ed$/.test(rest) ? rest : several(rest)}`;
}
const say3 = (phrase: string) => { const [v, ...rest] = phrase.split(" "); return [does(v!), ...rest].join(" "); };

const text = (id: string, says: string, ask: string, value: string, put: (v: string) => Record<string, unknown>, long = true): Part => ({ id, says, own: true, edit: { kind: "text", ask, value, long, put } });
const LAZY = /^(do the work that is due|look for what is new since the last time, and do the work): /i;
/** What it does when it starts, as the end of a sentence. */
function job(id: string, say: string, put: (v: string) => Record<string, unknown>): Bit[] {
  const lazy = LAZY.exec(say)?.[1]; if (lazy) return [/due$/i.test(lazy) ? " and " : ", ", { ...text(id, /due$/i.test(lazy) ? "does the work that is due" : "looks for anything new and deals with it", "What it does then", say, put) }, "."];
  const s = lead(open(say)); if (!s) return ["."];
  // "Read it and enter what is in it" follows on: "it starts by itself to read it and enter what is in it".
  const first = words(s)[0]!; return [isVerb(first) || isLook(first) || /^(work|go|try|help|try|ask|do|use|start|decide|choose|run)$/.test(first) ? " to " : " to do this: ", text(id, s, "What it does then", say, put), stop(s)];
}
/** "ticket.created" and "TicketCreated" as something that happens: "a ticket is created". */
function happens(event: string): string {
  const w = words(event), last = w.at(-1)!, done = /(ed|sent|paid|won|lost|made|put|read|begun|taken|left|done|known)$/.test(last) && w.length > 1;
  const what = (done ? w.slice(0, -1) : w).filter((x, i, a) => x !== a[i - 1]).join(" "), a = /^[aeiou]/.test(what) ? "an" : "a";
  return technical(what).length || !what ? "something new" : done ? `${a} ${what} is ${last}` : `there is ${/ing$/.test(last) || several(what) === what ? "" : `${a} `}new ${what}`.replace(/\ba new\b/, "a new").replace(/\ban new\b/, "a new");
}

/** Who says yes, inside a sentence. */
export function asked(b: Blueprint): string {
  const a = b.rules.approver; if (a && a !== "person") return whoWords(a);
  return b.starts.some((s) => s.on === "message") || !b.starts.length ? "whoever it is working for" : "somebody here";
}
const GO: Record<Allow, string> = { yes: "does so by itself", ask: "asks first", no: "is not allowed to" };
export const goChoices = (what: string): Choice[] => [{ id: "yes", says: "Does it by itself", note: "It is written down, and can be looked at later." }, { id: "ask", says: "Asks first", note: "Nothing happens until somebody says yes." }, { id: "no", says: "Never does it", note: `It cannot ${what} at all.` }];

/** Everything the blueprint says that a sentence can carry, in the order a person would tell it. */
export function tell(b: Blueprint, k: Known): Sentence[] {
  const out: Sentence[] = [], add = (s: Sentence) => { out.push(s); };
  const made = madeIn(b, k), name = (use: PlatformUse | undefined, n: string) => nameOf(use, n, k), place = (use: PlatformUse | undefined, n: string): Part => ({ id: `platforms.${n}`, says: name(use, n), platform: use?.id ?? n });
  const opOf = (call: string) => { const n = call.split(".")[0]!, use = b.platforms.find((p) => (p.alias ?? p.id) === n); return { op: k.call(use ? use.id + call.slice(n.length) : call), use, n }; };

  // ---- what it is for
  if (b.job) add({ id: "job", about: "job", at: ["job"], open: { step: "job" }, bits: [text("job", b.job.trim(), "What it is for", b.job, (v) => ({ job: v })), stop(b.job.trim())] });

  // ---- when it starts, and who meets it
  const starts: { s: Start; id: string; flow?: Flow; i: number }[] = []; const seen = new Map<string, number>();
  b.starts.forEach((s, i) => { const n = (seen.get(s.on) ?? 0) + 1; seen.set(s.on, n); starts.push({ s, i, id: `starts.${s.on}${n > 1 ? `.${n}` : ""}` }); });
  for (const flow of b.flows ?? []) (flow.starts ?? []).forEach((s, i) => starts.push({ s, i, flow, id: `flows.${flow.id}.starts.${i}` }));
  const talks = b.starts.some((s) => s.on === "message");
  for (const { s, id, i, flow } of starts) {
    const put = (v: Partial<Start>) => putStart(b, i, v, flow), it = flow ? `“${flow.title}”` : "it", about = "when" as const, where = { at: [id], open: { step: flow ? "flow" : "job", part: id } as const }, then = "do" in s ? job(`${id}.do`, s.do, (v) => put({ do: v } as Partial<Start>)) : ["."];
    const clock = "cron" in s ? [{ id: `${id}.cron`, says: whenWords(s.cron), edit: { kind: "when", ask: "When it starts", value: { cron: s.cron, zone: s.zone }, put: (v) => put(v as Partial<Start>) } } as Part, `, ${zone(s.zone)}`] : [];
    const find = "call" in s ? opOf(s.call) : undefined, read = find ? find.op ? several(thing(find.op)) : "something" : "", from = find ? place(find.use, find.n) : undefined;
    switch (s.on) {
      case "message": if (flow || !b.fronts.length) add({ id, about, ...where, bits: flow ? [cap(it), " starts when somebody writes to it."] : ["It answers when somebody writes to it. Where they can do that is not settled yet."] }); break;
      case "schedule": add({ id, about, ...where, bits: [...clock, `, ${it} starts by itself`, ...then] }); break;
      case "event": add({ id, about, ...where, bits: [`When ${happens(s.event)} in `, place(b.platforms.find((p) => (p.alias ?? p.id) === s.platform), s.platform), `, ${it} starts by itself`, ...then] }); break;
      case "webhook": add({ id, about, ...where, bits: [`When another system of yours signals to it, ${it} starts by itself`, ...then] }); break;
      case "email": add({ id, about, ...where, bits: ["When an email arrives at ", { id: `${id}.address`, says: s.address, own: true, edit: { kind: "text", ask: "The address it watches", value: s.address, put: (v) => put({ address: v } as Partial<Start>) } }, `, ${it} starts by itself`, ...then] }); break;
      case "file": add({ id, about, ...where, bits: ["When a file is put in “", { id: `${id}.where`, says: s.where, own: true, edit: { kind: "text", ask: "The folder it watches", value: s.where, put: (v) => put({ where: v } as Partial<Start>) } }, `”, ${it} starts by itself`, ...then] }); break;
      case "nothing": add({ id, about, ...where, bits: [...clock, `, it looks for ${read} in `, from!, s.that ? ". Unless it finds " : ". If there are none", ...(s.that ? [{ own: condition(s.that) }] : []), `, ${it} starts`, ...then] }); break;
      case "condition": {
        const line = s.over !== undefined ? "over" as const : "under" as const, n = s[line];
        add({ id, about, ...where, bits: [`Every ${s.every.replace(/^1 /, "")} it looks at ${read} in `, from!, ". When the ", { own: condition(s.figure).replace(/^the /, "") }, ` goes ${line} `, { id: `${id}.${line}`, says: count(n ?? 0, "", "").trim(), edit: { kind: "number", ask: `Start when it goes ${line}`, value: n ?? null, put: (v) => put({ [line]: v ?? 0 } as Partial<Start>) } }, `, ${it} starts`, ...then] }); break;
      }
      case "agent": add({ id, about, ...where, bits: s.from?.length ? [{ own: plainList(s.from.map((a) => k.agent?.(a) ?? cap(human(a)))) }, ` can pass work to ${it}.`] : [`Other agents of yours can pass work to ${it}.`] }); break;
    }
  }
  if (b.fronts.length) {
    // Those that are said the same way stand together: "write to it in Teams or Slack".
    const by = new Map<string, typeof b.fronts>(); for (const f of b.fronts) by.set(front(f.id).in, [...by.get(front(f.id).in) ?? [], f]);
    const edit: Edit = { kind: "some", ask: "Where people meet it", value: b.fronts.map((f) => f.id), options: FRONTS.map((id) => ({ id, says: cap(front(id).name) })), ...(talks ? { least: "It answers people, so it needs one place where they can write to it." } : {}), put: (v) => putFronts(b, v) };
    const bits: Bit[] = ["People can "]; const verb = (how: string) => how.replace(/ (in|on)$/, "");
    [...by].forEach(([how, all], i, a) => { const same = i && verb(how) === verb(a[i - 1]![0]); bits.push(`${i ? i === a.length - 1 ? same ? " or " : ", or " : ", " : ""}${same ? how.slice(verb(how).length + 1) : how} `); all.forEach((f, n) => bits.push(...(n ? [n === all.length - 1 ? " or " : ", "] : []), { id: `fronts.${f.id}`, says: front(f.id).name, edit })); });
    add({ id: "fronts", about: "who", at: [...b.fronts.map((f) => `fronts.${f.id}`), ...(talks ? ["starts.message"] : [])], open: { step: "front" }, bits: [...bits, talks ? ", and it answers." : "."] });
  }

  // ---- what it looks at and what it does, by platform and by whether it asks
  const where = (m: Made): Went => ({ b, made: m });
  // What a pattern forbids is said once, with what it never does.
  const barred = (m: Made) => m.may.level === "never" && !!m.use;
  // One tool may stand in several sentences; the part that is named after it alone is the first of them.
  const used = new Set<string>(), pid = (id: string, n: string) => { let x = id; for (let i = 2; used.has(x); i++) x = i === 2 ? `${id}.${n}` : `${id}.${n}.${i}`; used.add(x); return x; };
  for (const n of uniq(made.map((m) => m.name))) {
    const here = made.filter((m) => m.name === n && !barred(m)); if (!here.length) continue;
    const use = here[0]!.use, tag = (m: Made) => m.tool ? `tools.${m.tool.name}` : `flows.${m.flow!.id}`;
    // Where a whole action asks because of what it writes, that is said of the writing and not of the looking up before it.
    const eased = (m: Made) => m.op.effect === "read" && m.known && m.may.go === "ask" && m.may.level === "tool" && here.some((x) => x.tool === m.tool && x.op.effect !== "read");
    const only = (m: Made) => { const g = m.may; if (eased(m)) return "yes"; if (!m.known && g.go === "ask") return "ask unknown"; return g.go === "no" ? "no" : m.tool?.ask && typeof m.tool.ask === "object" && g.level === "tool" ? `over ${m.tool.ask.over} ${m.tool.ask.currency ?? ""}` : g.go; };
    for (const kind of ["read", "write"] as const) for (const go of uniq(here.filter((m) => (m.op.effect === "read" && m.known) === (kind === "read")).map(only))) {
      const all = here.filter((m) => (m.op.effect === "read" && m.known) === (kind === "read") && only(m) === go), ids = uniq(all.map(tag)); if (!all.length) continue;
      // One phrase for each tool; reads that come to the same thing are said once.
      const said = new Map<string, Made[]>(), means = new Map<string, string>(), over = go.startsWith("over") ? all[0]!.tool!.ask as { over: number; currency?: string } : undefined;
      /** The same choices at the words that say what it does as at the words that say whether it asks. */
      const asking = (ms: Made[], ask: string): Edit => { const amount = !!over || go !== "ask unknown" && ms.every((m) => m.tool?.input.amount), currency = over?.currency ?? b.rules.spend?.currency ?? "GBP"; return { kind: "one", ask, value: go.split(" ")[0]!, options: [...goChoices("do this").slice(go === "ask unknown" ? 1 : 0, 2), ...(amount ? [{ id: "over", says: "Asks only over an amount", note: "Smaller ones go by themselves." }] : []), goChoices("do this")[2]!], put: (v) => putGo(ms.map(where), v as Allow | "over"), ...(amount ? { amount: { on: "over", value: over?.over ?? null, currency, put: (n: number) => putGo(ms.map(where), { over: n, currency }) } } : {}) }; };
      for (const id of ids) {
        const own = all.filter((m) => tag(m) === id), t = own[0]!.tool, theirs = kind === "write" && t ? named(t, own.map((m) => m.op)) : undefined, calls = own.filter((m) => m.known).map((m) => kind === "read" ? several(thing(m.op)) : act(m.op, go !== "no")), dark = own.some((m) => !m.known);
        const phrases = kind === "read" ? uniq(calls) : theirs && !(dark && !calls.length) ? [go === "no" ? theirs : say3(theirs)] : uniq(calls);
        if (kind === "write" && theirs && calls.length && !sameAs(theirs, own)) means.set(phrases[0]!, listed(uniq(own.filter((m) => m.known).map((m) => act(m.op)))));
        if (dark) phrases.push(`${go === "no" ? "do" : "does"} “${human(t?.name ?? own[0]!.flow!.title)}”`);
        // What a longer piece of work does and a tool has been said to do already is not said again.
        for (const p of phrases) if (said.has(p) || t || ![...said.keys(), ...means.values()].some((x) => x === p || x.startsWith(p) || x.includes(` ${p}`))) said.set(p, [...said.get(p) ?? [], ...own]);
      }
      const phrases: Bit[] = [...said].flatMap(([says, ms], i, a) => { const id = pid(tag(ms[0]!), n); return [...(i ? [i === a.length - 1 ? " and " : ", "] : []), { id, says: i && /^does? “/.test(says) && /^does? “/.test(a[i - 1]![0]) ? says.replace(/^does? /, "") : says, ...(means.has(says) ? { means: means.get(says)! } : {}), ...(ms.every((m) => m.may.level !== "never" && m.may.level !== "platform") ? { edit: kind === "write" ? asking(ms, cap(says)) : { kind: "one", ask: cap(`reading ${says}`), value: go.split(" ")[0]!, options: goChoices(`read ${says}`).filter((c) => (c.id !== "ask" || go === "ask") && (c.id !== "yes" || go !== "ask unknown")), put: (v: string) => putGo(ms.map(where), v as Allow) } as Edit } : {}) } as Part]; });
      const at = [...ids, `platforms.${n}`, ...uniq(all.map((m) => m.may.from).filter(Boolean))], tells = uniq(all.map((m) => m.op.id)), sentence = { id: `${kind === "read" ? "reads" : "does"}.${n}.${go.replace(/\W+/g, "-").replace(/-$/, "")}`, at, tells, open: { step: "actions" as const, part: ids[0]! } };
      if (kind === "read") add({ ...sentence, about: go === "no" ? "limits" : "reads", bits: go === "no" ? ["It is not allowed to read ", ...phrases, " in ", place(use, n), "."] : ["It reads ", ...phrases, " in ", place(use, n), go === "ask" ? ", and asks first." : "."] });
      else if (go === "no") add({ ...sentence, about: "limits", bits: ["In ", place(use, n), ", it is not allowed to ", ...phrases.map((p, i) => typeof p === "string" && i ? p.replace(" and ", " or ") : p), "."] });
      else {
        const asks: Bit[] = [], first = pid(`${tag(all[0]!)}.ask`, n), edit = asking(all, "Before it does this");
        asks.push(", and ", { id: first, says: over ? `asks first when it is over ${money(over.over, over.currency)}` : GO[go.split(" ")[0] as Allow], edit });
        add({ ...sentence, about: "does", bits: ["In ", place(use, n), ", it ", ...phrases, ...asks, "."] });
      }
    }
  }
  const dark = uniq(made.filter((m) => !m.known).map((m) => `“${human(m.tool?.name ?? m.flow!.title)}”`));
  if (dark.length) add({ id: "unknown", about: "does", at: uniq(made.filter((m) => !m.known).map((m) => m.tool ? `tools.${m.tool.name}` : `flows.${m.flow!.id}`)), tells: made.filter((m) => !m.known).map((m) => m.op.id), open: { step: "actions" }, bits: [`What ${listed(dark)} ${dark.length > 1 ? "change" : "changes"} there could not be looked up, so it always asks.`] });
  const writes = made.some((m) => (m.op.effect !== "read" || !m.known) && m.may.go === "ask") || b.rules.approver;
  if (writes) add({ id: "approver", about: "limits", at: b.rules.approver ? ["rules.approver"] : ["rules.ask"], open: { step: "rules", part: "rules.approver" }, bits: ["When it asks, ", { id: "rules.approver", says: asked(b), ...(b.rules.approver && b.rules.approver !== "person" ? { edit: { kind: "one", ask: "Who says yes", value: "them", options: [{ id: "them", says: cap(asked(b)) }, { id: "person", says: "Whoever it is working for", note: "The one who asked it to." }], put: (v: string) => v === "them" ? {} : { rules: { approver: "person" } } } as Edit } : {}) }, " says yes or no.", ...(b.rules.runs === "approver" ? [" It then acts with the rights of the one who said yes."] : [])] });
  // What is said of an effect it has no action for yet still stands.
  for (const [e, v] of Object.entries(b.rules.ask ?? {}) as [Effect, "never" | "always"][]) if (!out.some((s) => s.at.includes(`rules.ask.${e}`)) && (v === "always") === (e === "read") || (v === "never" && e !== "read" && !out.some((s) => s.at.includes(`rules.ask.${e}`))))
    add({ id: `ask.${e}`, about: "limits", at: [`rules.ask.${e}`], open: { step: "rules", part: `rules.ask.${e}` }, bits: [`Whenever it ${ANY[e]}, it `, { id: `rules.ask.${e}`, says: v === "always" ? "asks first" : "does so by itself", edit: { kind: "one", ask: `Whenever it ${ANY[e]}`, value: v, options: [{ id: "never", says: "Does it by itself" }, { id: "always", says: "Asks first" }], put: (x) => ({ rules: { ask: { [e]: x } } }) } }, " unless something here says otherwise."] });
  for (const r of b.reach ?? []) { const use = b.platforms.find((p) => (p.alias ?? p.id) === r.platform); add({ id: `reach.${r.platform}`, about: "does", at: [`reach.${r.platform}`], open: { step: "actions", part: `reach.${r.platform}` }, bits: ["In ", place(use, r.platform), ", it may also find out for itself how to ", { id: `reach.${r.platform}`, says: listed(r.effects.map((e) => BARE[e])) }, `${r.only ? `, but only for ${kinds(r.only, k)}` : ""}${r.except ? `, except for ${kinds(r.except, k)}` : ""}.`] }); }

  // ---- what it knows and what it can do besides
  for (const u of b.knowledge ?? []) add({ id: `knowledge.${u.base}`, about: "knows", at: [`knowledge.${u.base}`], open: { step: "knowledge", part: `knowledge.${u.base}` }, bits: ["It looks things up in ", { id: `knowledge.${u.base}`, says: k.base?.(u.base) ?? cap(human(u.base)), own: true }, ...(u.when ? [/^(before|after|while|during|whenever|when|if|for|to)\b/i.test(u.when) ? " " : `, when it needs to know ${/^(how|what|who|where|why|which|whether)\b/i.test(u.when) ? "" : "about "}`, { own: lead(open(u.when)) }] : []), "."] });
  for (const m of b.memory ?? []) add({ id: `memory.${m.about}`, about: "knows", at: [`memory.${m.about}`], open: { step: "knowledge", part: `memory.${m.about}` }, bits: [`${{ person: "About each person it talks to", team: "For everybody who uses it", case: `About each ${m.of ? human(m.of.split(".").at(-1)!) : "case"}`, corrections: "From what people put right" }[m.about]}, it remembers this for `, { id: `memory.${m.about}.days`, says: days(m.days), edit: { kind: "number", ask: "How long it remembers this", value: m.days, unit: "days", least: 1, put: (v) => putMemory(b, m, { days: v ?? 1 }) } }, ": ", text(`memory.${m.about}.keep`, lead(open(m.keep)), "What it remembers", m.keep, (v) => putMemory(b, m, { keep: v })), "."] });
  const a = b.abilities; if (a) {
    const can: Bit[][] = [];
    if (a.read?.length) can.push([`read ${listed(a.read.map((r) => ({ documents: "documents", scans: "scanned or photographed paper", pictures: "pictures", audio: "recordings of speech", video: "video" })[r]))}`]);
    if (a.web?.search || a.web?.pages) can.push([a.web.search ? "search the web" : "open pages on the web", ...(a.web.only?.length ? [", only on ", { own: listed(a.web.only) }] : []), ...(a.web.never?.length ? [", never on ", { own: listed(a.web.never) }] : []), ...(a.web.most ? [`, up to ${a.web.most} at a time`] : [])]);
    if (a.code) can.push(["do sums and work through figures"]);
    if (a.make?.length) can.push([`make ${listed(a.make.map((m) => ({ document: "documents", pdf: "PDFs", sheet: "spreadsheets", slides: "slides", picture: "pictures" })[m]))}`]);
    if (a.voice?.in || a.voice?.out) can.push([`${a.voice.in ? "answer the phone" : ""}${a.voice.in && a.voice.out ? " and " : ""}${a.voice.out ? "ring people" : ""}${a.voice.language ? ` in ${language(a.voice.language)}` : ""}`]);
    for (const s of a.screens ?? []) can.push(["work the screens of ", { own: listed(s.at) }, " as a person would, for ", { own: lead(open(s.for)) }]);
    can.forEach((bits, i) => add({ id: `abilities.${i}`, about: "knows", at: ["abilities"], open: { step: "job", part: "abilities" }, bits: ["It can ", ...bits, "."] }));
  }
  if (b.team) for (const [i, m] of b.team.members.entries()) add({ id: `team.${m.agent}`, about: "work", at: ["team"], open: { step: "flow", part: "team" }, bits: [i || b.team.how !== "side" ? "" : "Several agents work on this side by side. ", b.team.how === "pass" ? "It passes the conversation to " : b.team.how === "lead" ? "It hands part of the work to " : "It works beside ", { id: `team.${m.agent}`, says: k.agent?.(m.agent) ?? cap(human(m.agent)), own: true }, " when ", { own: lead(open(m.when)) }, m.most ? `, for ${listed([...(m.most.minutes ? [`no more than ${count(m.most.minutes, "minute")}`] : []), ...(m.most.calls ? [`no more than ${count(m.most.calls, "thing")} done`] : [])])}.` : "."] });

  // ---- work that goes on
  for (const f of b.flows ?? []) {
    const all = f.steps.flatMap(steps), asks = all.flatMap((s) => "ask" in s && "who" in s ? [s.who] : []), waits = all.filter((s) => "wait" in s), who = uniq(asks.map((w) => whoWords(w))).filter((w) => w !== "the person asking"), id = `flows.${f.id}`, hands = uniq(all.flatMap((s) => "hand" in s ? [whoWords(s.to)] : [])).map((w) => w === "the person asking" ? "whoever started it" : w);
    const long = uniq(waits.flatMap((s) => { const w = (s as { wait: { for?: string; until?: string; event?: string; within?: string } }).wait; return w.for ? [span(w.for)] : w.within ? [`up to ${span(w.within)} for an answer`] : w.event ? ["for something to happen"] : [`until ${condition(w.until!)}`]; }));
    // Laid from what somebody told in one go: their own words for each step say more than what it is called.
    const own = f.id === "the_work" ? f.steps.flatMap((x) => "think" in x && x.title ? [lead(open(x.title))] : []) : [], told = own.length > 1 ? own.join(", then ") : undefined;
    add({ id, about: "work", at: [id], open: { step: "flow", part: id }, bits: [long.length ? "One piece of its work can last for days, “" : told ? "Its work goes in the same order every time, “" : "One piece of its work always takes the same steps, “", { id, says: f.title, own: true }, "”: ", { own: told ?? lead(open(f.about)) }, ".", ...(long.length ? [` In between it waits ${listed(long)}.`] : []), ...(asks.length ? [` On the way it asks ${who.length ? listed(who) : "somebody here"}.`] : []), ...(hands.length ? [` It passes things on to ${listed(hands)}, who ${hands.length > 1 ? "say" : "says"} when they have them.`] : [])] });
    if (f.most || f.stuck) add({ id: `${id}.most`, about: "limits", at: [`${id}.most`, `${id}.stuck`], open: { step: "flow", part: id }, bits: [{ own: `“${f.title}”` }, f.most ? ` stops ${listed([...(f.most.days ? [`after ${count(f.most.days, "day")}`] : []), ...(f.most.spend ? [`when it has cost ${money(f.most.spend.amount, f.most.spend.currency)}`] : []), ...(f.most.calls ? [`when it has done ${count(f.most.calls, "thing")}`] : [])], "or")}. If it cannot go on,` : " cannot always go on. If so,", ` ${whoWords(f.stuck) === "the person asking" ? "whoever started it" : whoWords(f.stuck)} is told.`] });
  }

  // ---- what it never does, and how far it may go
  for (const n of b.rules.never ?? []) {
    const id = `rules.never.${n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48)}`, gone = { kind: "text", ask: "What it must never do", value: n, long: true, put: (v: string) => ({ rules: { never: (b.rules.never ?? []).flatMap((x) => x === n ? v.trim() ? [v.trim()] : [] : [x]) } }) } as Edit;
    if (!isPattern(n)) { const s = open(n), bare = /^(never|do not|don'?t|it (must|may|should) (never|not)) /i.exec(s); add({ id, about: "limits", at: ["rules.never"], open: { step: "rules", part: id }, bits: bare || !/^(no|only|nothing|nobody|always|not|every|all|must|keep|stay|if|when|unless|there)\b/i.test(s) ? ["It never does this: ", { id, says: lead(s.slice(bare?.[0].length ?? 0)), own: true, edit: gone }, stop(s)] : ["It keeps to this, whatever it is told: ", { id, says: s, own: true, edit: gone }, stop(s)] }); continue; }
    const p = n.trim().split(".")[0]!, use = b.platforms.find((x) => (x.alias ?? x.id) === p || x.id === p), hits = made.filter((m) => m.use && [m.op.id, m.name + m.op.id.slice(m.op.id.indexOf("."))].some((x) => matches(n.trim(), x)));
    add({ id, about: "limits", at: ["rules.never"], tells: hits.map((m) => m.op.id), open: { step: "rules", part: id }, bits: ["It never ", { id, says: neverWords(n.trim(), k, use?.id) }, ...(p.includes("*") ? [] : [" in ", place(use, p)]), "."] });
  }
  for (const r of b.rules.books ?? []) add({ id: `rules.books.${r}`, about: "limits", at: [`rules.books.${r}`], open: { step: "rules", part: `rules.books.${r}` }, bits: ["It keeps to the rules written down in ", { id: `rules.books.${r}`, says: k.book?.(r) ?? cap(human(r)), own: true }, "."] });
  if (b.rules.spend) { const s = b.rules.spend; add({ id: "spend", about: "limits", at: ["rules.spend"], open: { step: "rules", part: "rules.spend" }, bits: ["It never moves more than ", { id: "rules.spend", says: money(s.perDay, s.currency), edit: { kind: "money", ask: "The most it may move in a day", value: s.perDay, currency: s.currency, none: "No limit", put: (v) => ({ rules: { spend: v === null ? null : { perDay: v, currency: s.currency } } }) } }, " in one day."] }); }
  if (b.rules.hide?.length) add({ id: "hide", about: "limits", at: ["rules.hide"], open: { step: "rules", part: "rules.hide" }, bits: ["In its record of what it did, it leaves out ", { id: "rules.hide", says: listed(b.rules.hide.map((x) => ({ phone: "phone numbers", mobile: "mobile numbers", email: "email addresses" }[field(x)] ?? several(field(x))))) }, "."] });
  for (const u of b.platforms) if (u.access) limits(u, u.access);
  const g = b.guards; if (g) {
    const at = ["guards"], to = { step: "guards", part: "guards" } as const, about = "limits" as const;
    if (g.outside) add({ id: "guards.outside", about, at, open: to, bits: ["If something it is about to do rests on words that somebody outside wrote, it ", { id: "guards.outside", says: g.outside === "hold" ? "asks first" : "takes extra care", edit: { kind: "one", ask: "When it rests on words from outside", value: g.outside, options: [{ id: "hold", says: "Asks first" }, { id: "mark", says: "Takes extra care", note: "It is told where the words came from, and goes on." }], put: (v) => ({ guards: { outside: v } }) } }, "."] });
    if (g.links) add({ id: "guards.links", about, at, open: to, bits: g.links.length ? ["It gives people links to ", { own: listed(g.links) }, " and nowhere else."] : ["It gives nobody any links."] });
    for (const [i, o] of (g.own ?? []).entries()) { const f = opOf(o.call); add({ id: `guards.own.${i}`, about, at, open: to, bits: [`It shows people only their own ${f.op ? several(thing(f.op)) : "records"} in `, place(f.use, f.n), "."] }); }
    for (const [i, l] of (g.limits ?? []).entries()) add({ id: `guards.limits.${i}`, about, at, open: to, bits: ["It does no more than ", { id: `guards.limits.${i}`, says: listed([...(l.writes ? [count(l.writes, "change")] : []), ...(l.calls ? [count(l.calls, "thing", "things of any kind")] : [])]), edit: { kind: "number", ask: `The most it may do ${PER[l.per]}`, value: l.writes ?? l.calls ?? null, least: 1, put: (v) => ({ guards: { limits: g.limits!.map((x, n) => n === i ? { ...x, [x.writes ? "writes" : "calls"]: v ?? 1 } : x) } }) } }, ` ${PER[l.per]}.`] });
    for (const [i, r] of (g.accepted ?? []).entries()) add({ id: `guards.accepted.${i}`, about, at, open: to, bits: [{ own: r.by }, " looked at one risk and chose to leave it as it is: ", { own: lead(open(r.why)) }, "."] });
  }
  function limits(u: PlatformUse, x: Access) {
    const n = u.alias ?? u.id, base = `platforms.${n}.access`, here = place(u, n), at = (s: string) => ({ at: [`${base}.${s}`], open: { step: "connect", part: `platforms.${n}` } as const, about: "limits" as const }), line = (v: Allow, what: string, s: string): Bit[] => { const p: Part = { id: `${base}.${s}`, says: { no: "is not allowed to", ask: "asks first", yes: "by itself" }[v], edit: { kind: "one", ask: cap(what), value: v, options: goChoices(what), put: (y) => putAccess(n, s, y) } }; return ["In ", here, ...(v === "yes" ? [`, it may ${what} `, p, "."] : v === "no" ? [", it ", p, ` ${what}.`] : [", it ", p, ` whenever it would ${what}.`])]; };
    // Said already where the action itself is told.
    const told = (s: string) => out.some((o) => o.tells?.length && o.at.includes(`${base}.${s}`));
    if (x.all) add({ id: `${base}.all`, ...at("all"), bits: ["In ", here, { read: `${x.calls || x.records ? ", apart from what is said here," : ","} it can look but change nothing`, none: `, it can do ${x.calls || x.records || x.usual ? "only what is said here" : "nothing"}`, write: ", nothing is turned off as a whole" }[x.all], "."] });
    for (const [e, v] of Object.entries(x.usual ?? {}) as [Effect, Allow][]) if (!told(`usual.${e}`) || v === "no") add({ id: `${base}.usual.${e}`, ...at(`usual.${e}`), bits: line(v, BARE[e], `usual.${e}`) });
    for (const [r, v] of Object.entries(x.records ?? {})) for (const [e, y] of typeof v === "string" ? [["", v] as const] : Object.entries(v)) if (!told(`records.${r}${e && `.${e}`}`)) add({ id: `${base}.records.${r}${e && `.${e}`}`, ...at(`records.${r}${e && `.${e}`}`), bits: line(y as Allow, `${e ? WAY[e as Effect] : "do anything with"} ${several(thing({ id: `${u.id}.x.get`, record: r }))}`, `records.${r}${e && `.${e}`}`) });
    for (const [c, v] of Object.entries(x.calls ?? {})) {
      const hit = opOf(c.startsWith(`${n}.`) || c.startsWith(`${u.id}.`) ? c : `${n}.${c}`).op, what = hit ? act(hit, false) : c.includes("*") ? neverWords(c, k, u.id, true) : "do something this page cannot describe", s = `calls.${c}`, w: CallUse = typeof v === "string" ? { allow: v } : v;
      const call = c.startsWith(`${n}.`) ? u.id + c.slice(n.length) : c.startsWith(`${u.id}.`) ? c : `${u.id}.${c}`;
      // Turned on here and never to be done: the second holds, and rest.ts says that this has no effect.
      if ((b.rules.never ?? []).some((x) => isPattern(x) && (matches(x.trim(), call) || matches(x.trim(), n + call.slice(u.id.length))))) continue;
      if (w.allow && !told(s)) add({ id: `${base}.${s}`, ...at(s), bits: line(w.allow, what, s) });
      const more: Bit[][] = []; if (w.when) more.push(["only when ", { own: condition(w.when) }]); if (w.most) more.push([`no more than ${w.most.n === 1 ? "once" : count(w.most.n, "time", "times")} ${PER[w.most.per]}`]); if (w.who) more.push(["only for people in ", { own: listed(w.who, "or") }]);
      if (w.see?.only) more.push([`seeing only ${listed(w.see.only.map(field))}`]); if (w.see?.never) more.push([`without seeing ${listed(w.see.never.map(field), "or")}`]);
      if (w.send?.only) more.push([`filling in only ${listed(w.send.only.map(field))}`]); if (w.send?.never) more.push([`without filling in ${listed(w.send.never.map(field), "or")}`]);
      for (const [f, y] of Object.entries(w.send?.fixed ?? {})) more.push([`always with ${field(f)} as `, { own: String(y) }]);
      if (more.length) add({ id: `${base}.${s}.limits`, ...at(s), bits: ["In ", here, `, it may ${what} `, ...more.flatMap((m, i) => i ? [i === more.length - 1 ? " and " : ", ", ...m] : m), "."] });
    }
  }

  const live = b as Blueprint & { handover?: Handover; watch?: Watch; spend?: Spend }, at = (p: At | undefined): Bit[] => !p ? [] : "channel" in p ? [" in ", { own: p.channel }, `, ${front(p.front).name}`] : "platform" in p && p.platform ? [" in ", place(b.platforms.find((x) => (x.alias ?? x.id) === p.platform), p.platform)] : [];
  if (live.handover) { const h = live.handover, why = uniq(["somebody asks for a person", ...(h.on ?? []).flatMap((r) => r === "asked" ? [] : [{ rule: "when a rule stops it", unsure: "when it is not sure", upset: "when somebody is upset", "failed twice": "when it has tried twice and failed", topic: `when the talk is about ${listed((h.topics ?? []).map((t) => human(t.name)), "or") || "one of your subjects"}`, amount: h.over ? `when it is about more than ${money(h.over.amount, h.over.currency)}` : "when the amount is large", "no right to it": "when it is not allowed to do what is asked" }[r]])]);
    add({ id: "handover", about: "limits", at: ["handover"], open: { step: "guards", part: "handover" }, bits: [`When ${listed(why, "or")}, it hands over to `, ...h.to.flatMap((d, i): Bit[] => [...(i ? [i === h.to.length - 1 ? " or " : ", "] : []), { own: d.who === "person.manager" ? "their manager" : d.who }, ...at(d.where), ...(d.when ? [" where ", { own: condition(d.when) }] : [])]), `${h.to.length ? "" : "a person"}, with everything that was said and done.${h.meanwhile === "draft" ? " While they have it, it drafts answers for them to send." : ""}`] }); }
  if (live.watch) { const w = live.watch; add({ id: "watch", about: "limits", at: ["watch"], open: { step: "guards", part: "watch" }, bits: ["If it fails, or does not start when it should, ", { own: w.tell.who }, " is told", ...at(w.tell.where), "."] }); }
  if (live.spend) { const s = live.spend, n = (v: number) => s.in === "tokens" ? `about ${Number((v * 0.75).toPrecision(2)).toLocaleString("en-GB")} words read and written` : money(v, s.in); add({ id: "cost", about: "limits", at: ["spend"], open: { step: "guards", part: "spend" }, bits: [`It stops when its own thinking has come to ${listed([...(s.run ? [`${n(s.run)} in one go`] : []), ...(s.day ? [`${n(s.day)} in a day`] : []), ...(s.person ? [`${n(s.person)} for one person in a day`] : [])], "or")}.`] }); }

  // ---- as whom, on what, and where it runs
  for (const u of b.platforms) {
    const n = u.alias ?? u.id, id = `platforms.${n}`;
    add({ id: `as.${n}`, about: "signing", at: [id], open: { step: "connect", part: id }, bits: ["It works in ", place(u, n), ...(u.as === "person" ? [" as whoever is using it, so it sees and does there only what they may."] : [" with one account of its own, whoever is using it."]), ...(u.as === "person" && u.alone ? [" When it starts by itself, it uses an account of its own."] : [])] });
    if (u.on) add({ id: `on.${n}`, about: "signing", at: [`${id}.on`], open: { step: "connect", part: id }, bits: ["In ", place(u, n), ", it works on ", { id: `${id}.on`, says: { practice: "made-up records, for practice", sandbox: "your trial copy", live: "your real records" }[u.on] }, "."] });
  }
  if (b.host) add({ id: "host", about: "where", at: ["host"], open: { step: "host", part: "host" }, bits: ["It runs on ", { id: "host", says: host(b.host.id) }, "."] });
  return out;
}

const ANY: Record<Effect, string> = { read: "reads something", create: "adds something", change: "changes something", delete: "deletes something", send: "sends something", money: "moves money", access: "changes who has access" };
/** "2 years" for 730, and days for what is no whole number of years. */
const days = (n: number) => n >= 365 && n % 365 === 0 ? count(n / 365, "year") : count(n, "day");
const BARE: Record<Effect, string> = { read: "read things", create: "add things", change: "change things", delete: "delete things", send: "send things", money: "move money", access: "change who has access" };
const sameAs = (phrase: string, own: Made[]) => own.length === 1 && own[0]!.known && phrase.startsWith(act(own[0]!.op, false).split(" ")[0]!);
const kinds = (ids: string[], k: Known) => listed(uniq(ids.map((i) => { const op = k.call(i); return several(op ? thing(op) : thing({ id: i.replace(/\*/g, "x"), record: human(i.replace(/\*/g, "").split(".").filter(Boolean).slice(1, -1).at(-1) ?? i.replace(/\*/g, "").split(".").filter(Boolean).at(-1) ?? "").replace(/(?<=[^s])s$/, "") })); })));
/** "xero.*.delete" as "deletes anything". `bare`: "delete anything". */
function neverWords(p: string, k: Known, platform?: string, bare = false): string {
  const s = (v: string) => { const [a, ...r] = v.split(" "); return [bare ? a : does(a!), ...r].join(" "); }, op = k.call(platform ? platform + p.slice(p.indexOf(".")) : p); if (op) return act(op, !bare);
  const parts = p.split(".").slice(1), last = parts.at(-1)!.replace(/\*/g, ""), what = parts.slice(0, -1).filter((x) => !x.includes("*")).at(-1), verb = plainVerb(last.split("-")[0]!);
  if (!last && !what) return s("do anything at all"); const noun = what ? several(thing({ id: `${platform ?? "x"}.${what}.x`, record: human(what).replace(/(?<=[^s])s$/, "") })) : "anything";
  return !last ? s(`touch ${noun}`) : /^(list|get|search|find)$/.test(verb) ? s(`read ${noun}`) : isVerb(verb) ? s(`${verb} ${noun}`) : s(`touch ${noun}`);
}
