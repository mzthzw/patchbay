// The guide as plain questions, one line at a time: for a pipe, a log, a screen reader or a terminal that can do no more.
// Nothing is drawn and nothing is said twice.
import { createInterface } from "node:readline";
import { Mistake } from "../cli/types.ts";
import type { StepId } from "../server/api.ts";
import { meantBy } from "./reply.ts";
import { told } from "./picture.ts";
import { clean } from "./screen.ts";
import type { Session, Took } from "./session.ts";
import type { Ask, Plan } from "./types.ts";
import { bye, STEP } from "./terminal.ts";
import { forPerson } from "./where.ts";
import { all, askedNext, cap, lead, notPlaced, plural, sent } from "./words.ts";
import { platformName } from "./known.ts";
import type { Heard1 } from "./workshop.ts";

const HELP = `A number or the words of an answer takes it. Enter takes the answer marked "picked".
?        why it is asked
d        you decide this one. "d rules" decides a step, "d all" decides all that is left
t        talk to it on practice platforms
o        write it out for the place it should live
b        take the last answer back
s        what is settled, and why
see      the agent in one sentence
q        leave. Everything so far is kept
Anything else is read as a change: "only read in Xero", "every Friday at 4", "what is left?"`;

export async function plain(s: Session, io: { input: NodeJS.ReadableStream; output: NodeJS.WritableStream; asked?: string }): Promise<string> {
  const lines = createInterface({ input: io.input, crlfDelay: Infinity, terminal: false }), queue: string[] = []; let wake: (() => void) | undefined, over = false;
  lines.on("line", (l) => { queue.push(l); wake?.(); }); lines.on("close", () => { over = true; wake?.(); });
  const next = async (): Promise<string | undefined> => { while (!queue.length) { if (over) return undefined; await new Promise<void>((r) => { wake = r; }); wake = undefined; } return clean(queue.shift()!).trim(); };
  const say = (t = "") => { io.output.write(`${clean(t)}\n`); }, prompt = () => { io.output.write("> "); };
  try {
    if (!s.name) {
      const agents = await s.shop.agents(); let asked = io.asked?.trim();
      if (!asked) { say("What should it do? Say it in a sentence: what, in which systems, when, and who says yes."); if (agents.length) say(`Or name one that is here: ${agents.map((a) => a.name).join(", ")}.`); prompt(); asked = await next(); }
      if (!asked) return bye(s);
      if (agents.some((a) => a.name === asked)) await s.open(asked); else { const p = s.plan(asked), off = await look(p); if (!off) return bye(s); await s.begin(p, off); say(`Kept in agents/${s.name}.`); }
    }
    say(told(s.blueprint, s.shop.shelf)); await ask(); return bye(s);
  } finally { lines.close(); }

  /** The plan, numbered, so that what is wrong in it can be left out. */
  async function look(p: Plan): Promise<string[] | undefined> {
    const items = [...p.starts, ...p.platforms, ...p.actions, ...p.knowledge, ...p.rules, ...(p.flow ?? []), ...p.fronts, ...(p.host ? [p.host] : [])], off = new Set<string>();
    say(); say(`${p.title}. This is what it comes to:`); items.forEach((x, i) => say(`${i + 1}. ${x.says}. ${x.why}${x.sure === "guess" ? " (a guess)" : ""}`));
    for (const c of p.cannot) say(`It cannot ${lead(c.what)}. ${c.why}${c.instead ? ` ${c.instead}` : ""}`);
    for (const x of [askedNext(p), notPlaced(p)]) if (x) say(x);
    for (;;) {
      say("Enter makes it. Numbers leave those out. q leaves."); prompt(); const t = await next(); if (t === undefined || t === "") return [...off]; if (t === "q") return undefined;
      const n = t.match(/\d+/g)?.map((x) => items[Number(x) - 1]).filter((x) => x !== undefined) ?? []; if (!n.length) { say("Give the numbers of what should be left out, or press Enter."); continue; }
      for (const x of n) off.add(x.id); say(`Left out: ${all(n.map((x) => lead(x.says)))}.`);
    }
  }

  /** The files it becomes, and what to do with them. */
  async function writeIt(): Promise<void> {
    try { const w = await s.write(); if (!w) return say("Writing out is not part of this build."); say(`Written to ${w.path}, ${plural(w.files.length, "file")}. It works without Patchbay.`); for (const n of w.next) say(n.command ? `${n.say}: ${n.command}` : n.say); }
    catch (e) { if (!(e instanceof Error)) throw e; say(sent(e.message)); }
  }
  /** A conversation with it on practice platforms, a line at a time. */
  async function tryIt(): Promise<void> {
    const { shop } = s; if (!shop.say) return say("It cannot be tried from here.");
    say("On practice platforms. Nothing real is touched. Say something to it. \"tests\" runs its tests, and an empty line goes back.");
    let talk: string | undefined, line = ""; const flush = () => { if (line.trim()) say(line.trim()); line = ""; };
    const hear = (h: Heard1) => { if (h.is === "text") line += h.text; else { flush(); if (h.is === "call") say(`${h.says}, ${platformName(shop.shelf, h.platform)}${h.state === "refused" ? ": not allowed" : h.state === "failed" ? ": did not work" : ""}.`); else if (h.is === "wrong") say(h.says); } };
    for (;;) {
      prompt(); const t = await next(); if (!t || t === "q") return;
      try {
        if (t === "tests") { for (const x of (await s.test()) ?? []) say(`${x.passed ? "Passed" : "Not passed"}: ${x.name}${x.says ? `. ${x.says}` : ""}`); continue; }
        let r = await shop.say(s.name, { ...(talk ? { conversation: talk } : {}), text: t }, hear); flush(); talk = r.conversation;
        if (r.by === "no model") say("No model is signed in, so it picks what to do by matching words.");
        for (let w = r.waiting[0]; w; w = r.waiting[0]) {
          say(`It asks ${w.who}: ${w.says}`); for (const x of w.writes) say(`${x.title} in ${platformName(shop.shelf, x.platform)}: ${sent(x.send)}`); say("yes or no?"); prompt();
          const a = await next(); if (a === undefined) return; if (!/^(y|yes|n|no)$/i.test(a)) { say("Answer yes or no."); continue; }
          r = await shop.say(s.name, { conversation: r.conversation, approve: w.id, yes: /^y/i.test(a) }, hear); flush();
        }
      } catch (e) { if (!(e instanceof Mistake)) throw e; say(`${cap(e.message)}.`); }
    }
  }
  async function took(work: () => Promise<Took>): Promise<boolean> {
    const t = await s.through(work, (l) => say(`${l.replace(/[.…]+$/, "")}.`)); for (const d of t.did) say(`${d}.`);
    if (t.stuck) say(`${t.stuck}.`); return !t.stuck;
  }

  async function ask(): Promise<void> {
    const skipped = new Set<string>(); let shown = "", every = false;
    for (;;) {
      const w = s.where(), a = [w.next, ...w.also].find((x): x is Ask => !!x && !skipped.has(x.id));
      if (!a) { for (const p of w.problems.slice(0, 5)) say(`In the way: ${p.at}: ${p.says}`); if (w.left) return; say(`Nothing is left to decide. ${s.shop.say ? "t tries it, " : ""}o writes it out, Enter leaves.`); prompt(); const t = await next(); if (t === "t" && s.shop.say) await tryIt(); else if (t === "o") await writeIt(); else return; continue; }
      const picks = (Array.isArray(a.pick?.value) ? a.pick.value : [a.pick?.value]).map(String), choices = a.kind === "yes/no" ? [{ id: "true", label: "Yes" }, { id: "false", label: "No" }] : a.choices ?? [];
      if (shown !== a.id) {
        const few = every || choices.length <= 9; if (shown !== `more ${a.id}`) say(); shown = a.id; say(`${STEP[a.step]}, ${plural(w.left, "question")} left. ${a.ask}`); say(a.why);
        choices.forEach((c, i) => (few || i < 7 || picks.includes(c.id)) && say(`${i + 1}. ${c.label}${"about" in c && c.about ? `. ${c.about}` : ""}${picks.includes(c.id) ? " (picked)" : ""}`)); if (!few) say(`"more" shows the other ${choices.length - 7}.`); every = false; if (a.other) say(`Or type it: ${lead(a.other)}.`); if (a.kind === "many") say("More than one may be given: 1 3.");
      }
      prompt(); const t = await next(); if (t === undefined) { say(); return; }
      try {
        if (t === "o") { await writeIt(); shown = ""; continue; }
        if (t === "q") return; if (t === "t") { await tryIt(); shown = ""; continue; } if (t === "help" || t === "h") { say(HELP); continue; }
        if (t === "more") { every = true; shown = `more ${a.id}`; continue; }
        if (t === "?") { say(a.pick ? `It would pick ${lead(label(a, a.pick.value))}. ${cap(a.pick.why)}.` : "Only you can answer this."); continue; }
        if (t === "b") { say((await s.back()) ? "Taken back." : "There is nothing to take back."); shown = ""; continue; }
        if (t === "s") { for (const x of w.settled) say(`${x.did}.${x.why ? ` ${cap(x.why)}.` : ""}`); continue; }
        if (t === "see") { say(told(s.blueprint, s.shop.shelf)); continue; }
        const d = /^d(?: (.+))?$/.exec(t);
        if (d) { if (d[1] && d[1] !== "all") { const step = (Object.keys(STEP) as StepId[]).find((x) => x === d[1] || STEP[x].toLowerCase() === d[1]!.toLowerCase()); if (!step) { say(`There is no step "${d[1]}". There is ${Object.values(STEP).map(lead).join(", ")}.`); continue; } await took(() => s.decide(step)); } else if (d[1]) { if (!(await took(() => s.decide("all")))) return; } else if (forPerson(a)) say("Only you can answer this one."); else await took(() => s.decide(a.id)); continue; }
        if (a.kind === "wait") { await s.look(); skipped.add(a.id); continue; }
        if (!t) { if (forPerson(a)) { skipped.add(a.id); say("Left for later."); } else if (!(await took(() => s.answer(a.id, a.pick!.value)))) skipped.add(a.id); continue; }
        const m = meantBy(a, t, s.shop.shelf) ?? (a.kind === "words" || a.kind === "file" ? { value: t } : undefined);
        if (m) { if (!(await took(() => s.answer(a.id, m.value)))) skipped.add(a.id); continue; }
        const r = await s.say(t, { ask: a.id }); say(r.says); if (r.patch) shown = "";
      } catch (e) { if (!(e instanceof Mistake)) throw e; say(`${cap(e.message)}.`); }
    }
  }
}
const label = (a: Ask, v: unknown): string => (typeof v === "boolean" ? (v ? "yes" : "no") : Array.isArray(v) ? (v.length ? all(v.map((x) => label(a, x))) : "none of them") : a.choices?.find((c) => c.id === v)?.label ?? String(v));
