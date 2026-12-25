// The guide as plain questions, one line at a time: for a pipe, a log, a screen reader or a terminal that can do no more.
// Nothing is drawn and nothing is said twice.
import { secretIn } from "./reply.ts";
import { createInterface } from "node:readline";
import { Mistake } from "../cli/types.ts";
import type { StepId } from "../server/api.ts";
import { meantBy } from "./reply.ts";
import { told } from "./picture.ts";
import { clean } from "./screen.ts";
import { fellSays, type Session, type Took } from "./session.ts";
import type { Ask, Plan } from "./types.ts";
import { bye, STEP } from "./terminal.ts";
import { forPerson } from "./where.ts";
import { all, askedNext, cap, completed, lead, NOTHING_YET, notPlaced, plural, sent } from "./words.ts";
import { platformName } from "./known.ts";
import { anyKept, filesUnder, KINDS, pathsIn, type Files } from "./files.ts";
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
  const queue: string[] = []; let wake: (() => void) | undefined, over = false, away = false;
  const listen = () => { const l = createInterface({ input: io.input, crlfDelay: Infinity, terminal: false }); l.on("line", (t) => { queue.push(t); wake?.(); }); l.on("close", () => { if (away) return; over = true; wake?.(); }); return l; };
  let lines = listen();
  /** At a terminal nobody else may read the keys while a secret is typed. */
  const alone = async <T>(work: () => Promise<T>): Promise<T> => { if (!(io.input as NodeJS.ReadStream).isTTY) return work(); away = true; lines.close(); try { return await work(); } finally { away = false; lines = listen(); } };
  const next = async (): Promise<string | undefined> => { while (!queue.length) { if (over) return undefined; await new Promise<void>((r) => { wake = r; }); wake = undefined; } return clean(queue.shift()!).trim(); };
  const say = (t = "") => { io.output.write(`${clean(t)}\n`); }, prompt = () => { io.output.write("> "); };
  try {
    if (!s.name) {
      const agents = await s.shop.agents(); let asked = io.asked?.trim();
      if (!asked) { say("What should it do? Say it in a sentence: what, in which systems, when, and who says yes."); if (s.shop.files) say("Or give a folder or a file, as a path: it then starts from what is written there."); if (agents.length) say(`Or name one that is here: ${agents.map((a) => a.name).join(", ")}.`); prompt(); asked = await next(); }
      if (!asked) return bye(s);
      const at = s.shop.files ? pathsIn(asked) : undefined; if (at?.gone) { say(`There is nothing at ${at.gone}.`); return bye(s); }
      if (agents.some((a) => a.name === asked)) await s.open(asked); else if (at?.paths.length) { if (!(await fromFiles(at.paths, at.words))) return bye(s); say(`Kept in agents/${s.name}.`); } else { const p = await filled(asked), off = p && await look(p); if (!p || !off) return bye(s); await s.begin(p, off); say(`Kept in agents/${s.name}.`); }
    }
    say(told(s.blueprint, s.shop.shelf)); await ask(); return bye(s);
  } finally { lines.close(); }

  /** Reads what was given, goes through what was found, and makes the agent of what was kept. */
  async function fromFiles(paths: string[], asked: string): Promise<boolean> {
    const files = s.shop.files!, who = await files.who(), n = filesUnder(paths).length; let plainly = true, now: Files;
    say(`${plural(n, "file")}.`);
    if (who.model) { say(`Shall ${who.name} read them? It finds the most, and costs money. Names and numbers are taken out here first. "y" lets it, and Enter looks for plain patterns only, with nothing leaving this machine.`); prompt(); const t = await next(); if (t === undefined || t === "q") return false; plainly = !/^y(es)?$/i.test(t); }
    let last = ""; const hear = (_: Files, says?: string) => { if (says && says !== last) { last = says; say(`${says.replace(/[.…]+$/, "")}.`); } };
    try { now = await files.add(paths, { ...(asked ? { asked } : {}), plain: plainly }, hear); } catch (e) { if (!(e instanceof Mistake)) throw e; say(`${cap(e.message).replace(/[.]$/, "")}.`); return false; }
    for (const f of now.failed) say(`Not read: ${f.file}${f.says ? `. ${f.says}` : ""}`);
    if (!now.found.length) { say("Nothing was found to go by. Say in a sentence what it should do."); return false; }
    const price = now.open.find((o) => o.id === "price"); if (price) { say(`${price.says} ${price.why} "y" lets it, Enter goes on without.`); prompt(); if (/^y(es)?$/i.test((await next()) ?? "")) { files.answer(now.name, "price", price.choices![0]!); now = await files.again(now.name, hear); } }
    say(`${plural(now.found.length, "finding")}. y keeps one, n leaves it out, l says the lines it came from, a keeps all the rest that nothing speaks against, q stops here.`);
    for (const [i, f] of now.found.entries()) {
      if (now.found.find((x) => x.id === f.id)?.decided) continue;
      say(); say(`${i + 1} of ${now.found.length}. ${KINDS[f.kind]}: ${f.says} (${f.stands})`); if (f.ask) { say(f.ask.says); f.ask.choices.forEach((c, j) => say(`${j + 1}. ${c}`)); }
      for (;;) {
        prompt(); const t = await next(); if (t === undefined || t === "q") { say("Kept as far as it went. `patchbay guide` goes on from here."); return false; }
        if (t === "l") { for (const m of f.more) say(m); for (const g of f.lines) { say(`${g.head}:`); for (const p of g.from) say(`${p.file}${p.at ? `, ${p.at}` : ""}: ${p.words}`); } continue; }
        if (t === "n") { now = files.decide(now.name, f.id, "left out"); break; }
        if (t === "a") { for (const x of now.found) if (!x.decided && x.sure) now = files.decide(now.name, x.id, "kept"); if (!now.found.find((x) => x.id === f.id)?.decided) { say("The rest is kept. This one still needs an answer."); continue; } break; }
        if (f.ask ? Number(t) >= 1 && Number(t) <= f.ask.choices.length : /^y(es)?$/i.test(t)) { now = files.decide(now.name, f.id, "kept", f.ask ? Number(t) - 1 : undefined); break; }
        say(f.ask ? "Give the number of the one that holds, or n to leave it out." : "y, n, l, a or q.");
      }
    }
    if (now.untaken.length) { say(); say(`Offered and not taken: ${plural(now.untaken.length, "thing")}. l lists them with the reasons, and Enter goes on.`); prompt(); let t = await next(); if (t === "l") {
      now.untaken.forEach((u, i) => say(`${i + 1}. ${u.says.replace(/[.]$/, "")}. Not taken: ${lead(u.why)}`)); if (now.untaken.some((u) => u.id)) say("A number takes that one in anyway, and Enter goes on.");
      for (prompt(); (t = await next()); prompt()) { const u = now.untaken[Number(t) - 1]; if (u?.id) { now = files.decide(now.name, u.id, "kept"); say(`Taken in: ${u.says}`); } else say("Give the number of one of them, or Enter to go on."); }
    } }
    for (const o of now.open.filter((x) => x.id !== "price")) { say(); say(`${o.says} ${o.why}`); o.choices?.forEach((c, i) => say(`${i + 1}. ${c}`)); say("Enter leaves it open."); prompt(); const t = await next(); if (t === undefined) break; if (t) files.answer(now.name, o.id, o.choices?.[Number(t) - 1] ?? t); }
    if (!anyKept(now)) { say("Nothing was kept, so there is nothing to make an agent of."); return false; }
    const { plan: p, rules } = s.planRead(now.name); if (rules) say(`${plural(rules, "rule")} from your files ${rules === 1 ? "goes" : "go"} into a rule book of its own.`);
    const off = await look(p); if (!off) return false; await s.beginRead(now.name, p, off); return true;
  }

  /** The plan. Where nothing can be laid out, what is missing is asked first, once. */
  async function filled(asked: string): Promise<Plan | undefined> {
    const p = s.plan(asked); if (!p.missing) return p; say(NOTHING_YET); const got: Parameters<typeof completed>[1] = {};
    for (const m of p.missing) { say(`${m.ask} Such as: ${m.like}. Enter leaves it open, q stops here.`); prompt(); const t = await next(); if (t === undefined || t === "q") return undefined; if (secretIn(t)) { say("That looks like a key or a password. It was not kept."); continue; } if (t) got[m.id] = t; }
    return s.plan(completed(asked, got));
  }

  /** The plan, numbered, so that what is wrong in it can be left out. */
  async function look(p: Plan): Promise<string[] | undefined> {
    const items = [...p.starts, ...p.platforms, ...p.actions, ...p.knowledge, ...p.rules, ...(p.flow ?? []), ...(p.kept ?? []), ...p.fronts, ...(p.host ? [p.host] : [])], off = new Set<string>();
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
    if (t.fell) { for (const f of t.fell) if (!f.held) say(`${f.held === false ? "Got through" : "Showed nothing"}: ${f.says.replace(/[.]$/, "")}${f.why ? `. ${f.why}` : ""}`); say(`${fellSays(t.fell)}.`); }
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
        choices.forEach((c, i) => (few || i < 7 || picks.includes(c.id)) && say(`${i + 1}. ${c.label}${"about" in c && c.about ? `. ${c.about}` : ""}${picks.includes(c.id) ? " (picked)" : ""}`)); if (!few) say(`"more" shows the other ${choices.length - 7}.`); every = false; if (a.other) say(`Or type it: ${lead(a.other)}.`); if (s.waits(a.id)) say("Enter signs in now, l leaves it for later."); if (a.kind === "many") say("More than one may be given: 1 3.");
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
        if (s.waits(a.id)) { if (t === "l") { await took(() => s.answer(a.id, "practice")); continue; } if (!t) { const r = await alone(() => s.signIn(a.id)); say(`${r.says}.`); skipped.add(a.id); continue; } }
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
