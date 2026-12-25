// The guide as commands. `patchbay guide` is the screen for a person at a terminal; the rest ask and answer one question at a
// time, for a coding agent over MCP or for a script. They go through the same Session, so the next question is the same.
import { Mistake, type Arg, type Command, type Here, type Result } from "../cli/types.ts";
import { companyOf } from "../options/company.ts";
import { fetched, local } from "./local.ts";
import { added } from "./parts.ts";
import { meantBy, secretIn } from "./reply.ts";
import { fellSays, Session } from "./session.ts";
import type { Fell } from "./workshop.ts";
import type { Ask, Plan, Thoughts, Where } from "./types.ts";
import { forPerson } from "./where.ts";
import type { Shop } from "../cli/engine.ts";
import { all, askedNext, cap, completed, lead, NOTHING_YET, notPlaced, plural } from "./words.ts";

const LEVEL: Arg = { name: "level", type: "text", choices: ["basic", "advanced"], about: "basic: only what somebody who knows the work can answer is asked, and the rest is settled with a reason" };
const AGENT: Arg = { name: "agent", type: "text", place: true, required: true, about: "The agent, as in agents/<name>" };
const WHY: Arg = { name: "why", type: "text", about: "Your reason, in a few plain words. It is kept with the part and shown to the person" };
const SAID: Arg = { name: "said", type: "text", about: "What the person said, word for word, where they answered it. Without it the answer counts as yours, and is listed for them to keep or to change" };

const mode = (level?: string) => (level === "basic" || level === "advanced" ? { level } as const : {});
const at = (here: Here, level?: string) => new Session(local(here.root, { run: fetched(here) }), mode(level));
/** What the tries at making it do wrong showed, those that did not hold one by one. */
const tries = (fell?: Fell[]) => (fell ? `\n${[...fell.filter((f) => !f.held).map((f) => `${f.held === false ? "Got through" : "Showed nothing"}: ${f.says}${f.why ? ` (${f.why})` : ""}`), `${fellSays(fell)}.`].join("\n")}` : "");
async function sit(here: Here, agent: string, level?: string) { const s = at(here, level); await s.open(agent); return s; }
const whose = (here: Here, given: { said?: string; why?: string }) => (here.caller === "person" || given.said ? { by: "person" as const } : { by: "agent" as const, ...(given.why ? { why: given.why } : {}) });

const choices = (a: Ask) => (a.choices ?? []).map((c) => `  ${c.id}: ${c.label}${c.about ? `. ${c.about}` : ""}`);
function asked(a: Ask): string {
  return [`${a.id}: ${a.ask}`, `  ${a.why}`, ...choices(a), ...(a.other ? [`  Or in words: ${lead(a.other)}`] : []), ...(a.kind === "many" ? ["  More than one may be given, with commas between."] : []),
    forPerson(a) ? "  Only the person can answer this. Ask them." : `  Would pick: ${JSON.stringify(a.pick!.value)}. ${cap(a.pick!.why)}.`].join("\n");
}
/** Where it stands, for somebody who will read it once: what is asked now, and what stands in the way. */
export function standing(w: Where, agent: string): Result {
  const now = [w.next, ...w.also].filter((a): a is Ask => !!a), text = [
    now.length ? `${plural(w.left, "question")} left.` : w.problems.length ? "Every question is answered, and this stands in the way:" : "Nothing is left to decide.",
    ...now.map(asked), ...w.problems.slice(0, 8).map((p) => `${p.at}: ${p.says}`),
  ].join("\n\n");
  return { text, data: { agent, left: w.left, ...(w.next ? { next: w.next, also: w.also } : {}), settled: w.settled.map((x) => ({ ask: x.ask.id, did: x.did, by: x.by, ...(x.why ? { why: x.why } : {}) })), problems: w.problems },
    next: now.length ? [`patchbay guide answer ${agent} ${now[0]!.id} "…"`, `patchbay guide decide ${agent}`] : [`patchbay guide added ${agent}`, `patchbay check ${agent}`] };
}
export function planned(p: Plan): string {
  const list = (head: string, items: { id: string; says: string; why: string; sure: string }[] | undefined) => (items?.length ? [head, ...items.map((x) => `  ${x.id}: ${x.says}. ${x.why}${x.sure === "guess" ? " (a guess)" : ""}`)] : []);
  return [p.title, p.job, ...(p.missing ? [NOTHING_YET, ...p.missing.map((m) => `  Ask: ${m.ask} Such as: ${m.like}`)] : []), ...p.cannot.map((c) => `It cannot ${lead(c.what)}. ${c.why}${c.instead ? ` ${c.instead}` : ""}`), ...list("When", p.starts), ...list("Where", p.platforms), ...list("What it does", p.actions), ...list("What it answers from", p.knowledge), ...list("Rules", p.rules), ...list("Work that lasts", p.flow), ...list("Could be several agents", p.team), ...list("People meet it", p.fronts), ...list("Lives", p.host ? [p.host] : []), ...[askedNext(p), notPlaced(p)].filter((x) => x !== undefined)].join("\n");
}

/** An answer as it was typed: JSON, the id of a choice, its words, or free words where the question takes them. */
export function valueOf(a: Ask, typed: string, s: Session): unknown {
  const t = typed.trim(), ids = new Set((a.choices ?? []).map((c) => c.id));
  if (a.kind === "yes/no" && /^(true|false)$/i.test(t)) return t.toLowerCase() === "true";
  if (a.kind === "many") { const list = /^\[/.test(t) ? json(t) : t.split(/\s*,\s*/); if (Array.isArray(list) && list.every((x) => ids.has(x))) return list; }
  if (ids.has(t)) return t; if (/^[[{]/.test(t)) return json(t);
  const m = meantBy(a, t, s.shop.shelf); if (m) return m.value;
  if (a.kind === "words" || a.kind === "file" || a.other) return a.kind === "many" ? [t] : t;
  throw new Mistake(`"${t}" is not an answer to "${a.ask}"${ids.size ? `; it takes ${all([...ids].slice(0, 12), "or")}` : ""}`);
}
function json(t: string): unknown { try { return JSON.parse(t); } catch (e) { throw new Mistake(`this is not JSON: ${(e as Error).message}`); } }

/** The first questions on this terminal, or from a pipe. */
async function beginning(root: string, shop: Pick<Shop, "shelf" | "models">) {
  const [{ begin }, { createInterface }, { workersHere }, { clean }] = await Promise.all([import("./begin.ts"), import("node:readline"), import("../server/parts.ts"), import("./screen.ts")]);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false }), it = lines[Symbol.asyncIterator]();
  try {
    return await begin({ say: (t = "") => { process.stdout.write(`${clean(t)}\n`); }, next: async () => { process.stdout.write("> "); const l = await it.next(); return l.done ? undefined : clean(l.value); } },
      { root, shelf: shop.shelf, workers: () => workersHere(), models: () => shop.models.state(), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: Intl.DateTimeFormat().resolvedOptions().locale });
  } finally { lines.close(); }
}

export const commands: Command[] = [
  {
    name: "guide", person: true, does: "files", about: "From a sentence to a finished agent, one question at a time, on a full screen or as plain questions",
    args: [{ name: "agent", type: "text", place: true, about: "An agent to go on with. Without one: a new one, or one from the list" }, { name: "say", type: "text", about: "What a new one should do" }, { name: "plain", type: "yes/no", about: "One question a line, for a screen reader or a pipe" }, LEVEL],
    async run(given, here) {
      const [{ open }, { shopAt }, { whole }, { signIns }] = await Promise.all([import("./terminal.ts"), import("../cli/engine.ts"), import("./full.ts"), import("./signin.ts")]);
      const shop = await shopAt(here.root), s = new Session(whole(shop, here.signal, { connections: async (name) => shop.signins.list({ agent: name }), signIn: signIns(shop, here.signal) }), mode(given.level));
      if (!given.agent && !given.say && process.stdin.isTTY && process.stdout.isTTY) {
        const { first } = await import("./begin.ts"); if (first(here.root, (await s.shop.agents()).length)) { const b = await beginning(here.root, shop); if (b.left) return { text: "Kept as far as it went. `patchbay guide begin` goes on from here.", data: { agent: null } }; if (b.level && !given.level) s.level = b.level; }
      }
      const text = await open(s, { ...(given.agent ? { agent: String(given.agent) } : {}), ...(given.say ? { asked: String(given.say) } : {}), ...(given.plain ? { plain: true } : {}) });
      return { text, data: { agent: s.name || null } };
    },
  },
  {
    name: "guide begin", person: true, does: "files", about: "The first questions, once for a company: its name, money, clock and week, who says yes to money, how models are reached, and what it works with. What is answered already is not asked again",
    args: [],
    async run(_given, here) {
      const { shopAt } = await import("../cli/engine.ts"), b = await beginning(here.root, await shopAt(here.root));
      return { text: b.left ? "Kept as far as it went." : "That is all of it. `patchbay options` finds every other setting.", data: { platforms: b.platforms, ...(b.level ? { level: b.level } : {}) }, next: ["patchbay guide"] };
    },
  },
  {
    name: "guide plan", does: "files", about: "Lay out an agent from what somebody asked for, in their own words: when it starts, platforms, actions, rules, front ends, and what cannot be done. Start here. With `make` it is written down",
    args: [{ name: "asked", type: "text", place: true, required: true, about: "What the person asked for, word for word" }, { name: "thoughts", type: "text", about: "What you would put in or take out, as JSON: Thoughts in src/guide/types.ts. Calls that do not exist are refused" }, { name: "without", type: "list", about: "Parts of the plan to leave out, by id" }, { name: "make", type: "yes/no", about: "Make the agent of it" }, LEVEL],
    async run(given, here) {
      if (secretIn(given.asked)) throw new Mistake("there is a key or a password in that; leave it out, and use it only where the sign-in asks for it");
      const s = at(here, given.level), p = s.plan(given.asked, given.thoughts ? (json(given.thoughts) as Thoughts) : undefined);
      const again = `patchbay guide plan "${completed(p.asked, { where: "<systems>", who: "<who agrees>", when: "<when>" }).replace(/"/g, "'")}"`; if (p.missing && given.make) throw new Mistake(`${lead(NOTHING_YET.replace(/[.]$/, ""))}. Ask the person first: ${p.missing.map((m) => m.ask).join(" ")} Where it needs none, say "It needs no system"`, [again]);
      if (!given.make) return { text: planned(p), data: p, next: p.missing ? [again] : [`patchbay guide plan "${p.asked.replace(/"/g, "'")}" --make`] };
      await s.begin(p, given.without ?? [], here.caller === "person" ? "person" : "agent"); const at_ = standing(s.where(), s.name);
      return { ...at_, text: `Made agents/${s.name}.\n${planned(p)}\n\n${at_.text}`, data: { ...(at_.data as object), plan: p } };
    },
  },
  {
    name: "guide amounts", does: "files", about: "Write down who agrees to how much, as a table in a rule book of the agent's own. A smaller amount never waits for somebody larger",
    args: [AGENT, { name: "rows", type: "text", place: true, required: true, about: "\"1000:ines@example.com,10000:osric@example.com,more:helena@example.com\", or in words: up to 1000 ines@example.com, above that osric@example.com" }, { name: "currency", type: "text", about: "Such as GBP. Without it, the company's own" }],
    async run(given, here) {
      const [{ amountsBook, amountsIn, amountsOf, amountsRules, amountsText }, { bookPath, readBook, save }, { checkFiles }, { stringify }, { mkdirSync }] = await Promise.all([import("./amounts.ts"), import("../rules/file.ts"), import("../rules/commands.ts"), import("yaml"), import("node:fs")]);
      const s = await sit(here, given.agent), b = s.blueprint, got = amountsOf(given.rows); if ("wrong" in got) throw new Mistake(got.wrong);
      const where = amountsIn(b, (c) => (s.shop.shelf.get(c)?.effect ?? "read") !== "read"); if (!Object.keys(where).length) throw new Mistake("Nothing this agent does is given an amount, so there is nothing for a table to hold", [`patchbay agent read ${s.name} tools`]);
      const currency = (given.currency ?? companyOf(s.shop.house?.()).currency ?? b.rules.spend?.currency ?? "GBP").toUpperCase(), name = amountsBook(s.name);
      const text = stringify(amountsRules(s.name, b.title || s.name, got.rows, where, currency), { lineWidth: 0 }), found = checkFiles([readBook(text, name)], here).findings.filter((f) => f.level === "stop");
      if (found.length) throw new Mistake(`The table does not hold: ${found.map((f) => f.says).join("; ")}`);
      mkdirSync(`${here.root}/rules`, { recursive: true }); save(bookPath(here.root, name), text);
      await s.change({ rules: { books: [...new Set([...(b.rules.books ?? []), name])] }, guide: { "rules.amounts": { by: here.caller === "person" ? "person" : "agent", value: amountsText(got.rows) } } });
      return { text: `Wrote rules/${name}.yaml: ${got.rows.map((r) => `${r.most === "more" ? "above that" : `up to ${r.most.toLocaleString("en-GB")} ${currency}`} ${r.who}`).join(", ")}. It holds for ${all(Object.keys(where))}.`, data: { book: name, rows: got.rows, calls: Object.keys(where) }, next: [`patchbay rules check ${name}`, `patchbay guide next ${s.name}`] };
    },
  },
  {
    name: "guide next", does: "read", about: "The question that matters most now for an agent, with its choices, what would be picked and why; and what is settled already",
    args: [AGENT, { name: "step", type: "text", choices: ["job", "platforms", "actions", "connect", "knowledge", "rules", "guards", "flow", "front", "write"], about: "Only the questions of one step" }, LEVEL],
    async run(given, here) { const s = await sit(here, given.agent, given.level); return standing(s.where(given.step), s.name); },
  },
  {
    name: "guide answer", does: "files", about: "Answer one question of the guide, or change an answer given before. Gives the next question",
    args: [AGENT, { name: "question", type: "text", place: true, required: true, about: "Its id, as `guide next` gives it" }, { name: "value", type: "text", place: true, required: true, about: "The id of a choice, several with commas, true or false, or words where it takes them" }, SAID, WHY, LEVEL],
    async run(given, here) {
      const s = await sit(here, given.agent, given.level), a = s.ask(given.question), how = whose(here, given);
      if (secretIn(String(given.value))) throw new Mistake("that looks like a key or a password; it is given where the sign-in asks for it, and nowhere else");
      if (how.by === "agent" && forPerson(a)) throw new Mistake(`only the person can answer "${a.ask}"; ask them, and give their words in \`said\``);
      const value = valueOf(a, String(given.value), s), t = await s.through(() => s.answer(a.id, value, how), here.note); if (t.stuck) throw new Mistake(lead(t.stuck));
      const w = standing(s.where(), s.name); return { ...w, text: `${t.did.map((d) => `${d}.`).join("\n")}${tries(t.fell)}\n\n${w.text}`, data: { ...(w.data as object), did: t.did, ...(t.fell ? { tried: t.fell } : {}) } };
    },
  },
  {
    name: "guide decide", does: "files", about: "Let the guide settle one question, one step, or all that is left, each with its reason. Never what only the person can answer",
    args: [AGENT, { name: "which", type: "text", place: true, about: "The id of a question, a step such as rules, or nothing for all" }],
    async run(given, here) {
      const s = await sit(here, given.agent), t = await s.through(() => s.decide(given.which ?? "all"), here.note), w = standing(s.where(), s.name);
      return { ...w, text: `${t.did.map((d) => `${d}.`).join("\n") || "There was nothing to settle."}${t.stuck ? `\n${t.stuck}.` : ""}${tries(t.fell)}\n\n${w.text}`, data: { ...(w.data as object), did: t.did, ...(t.fell ? { tried: t.fell } : {}) } };
    },
  },
  {
    name: "guide say", does: "files", about: "Give the guide a change or a question in plain words: \"only read in Xero\", \"every Friday at 4\", \"what is left?\"",
    args: [AGENT, { name: "text", type: "text", place: true, required: true, about: "The words" }, LEVEL],
    async run(given, here) { const s = await sit(here, given.agent, given.level), r = await s.say(given.text); return { text: r.says, data: { understood: r.understood, says: r.says, did: r.done.map((d) => d.did), ...(r.open ? { open: r.open } : {}) }, ok: r.understood }; },
  },
  {
    name: "guide added", does: "files", about: "What went into an agent that nobody asked for, by whom and why. Show it to the person when you have built something; `out` takes parts out, `keep` marks the rest as wanted",
    args: [AGENT, { name: "out", type: "list", about: "Parts to take out, by name" }, { name: "keep", type: "yes/no", about: "The person has seen the rest and wants it" }],
    async run(given, here) {
      const s = await sit(here, given.agent), list = added(s.blueprint), out: string[] = given.out ?? [];
      if (given.keep && here.caller !== "person" && !out.length && list.length) here.note("Keeping is the person's to say. It is written down as theirs.");
      if (!out.length && !given.keep) return { text: list.length ? list.map((a) => `${a.at}: ${a.says}. ${cap(a.why ?? "No reason was given")}.`).join("\n") : "Everything in it was asked for.", data: list, next: list.length ? [`patchbay guide added ${s.name} --out ${list[0]!.at}`, `patchbay guide added ${s.name} --keep`] : [] };
      const known = new Set(added(s.blueprint, { all: true }).map((a) => a.at)), odd = out.find((x) => !known.has(x)); if (odd) throw new Mistake(`${odd} is not on the list`, [`patchbay guide added ${s.name}`]);
      const also = await s.sift(out, given.keep ? undefined : []); return { text: `${out.length ? `Taken out: ${all([...out, ...also])}.` : ""}${given.keep ? " The rest is kept." : ""}`.trim(), data: { out, also, left: added(s.blueprint) } };
    },
  },
];
