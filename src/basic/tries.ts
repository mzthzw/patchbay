// An example that was tried, told as what came of it: what it looked at, whom it asked, what would have been sent and what it
// answered. And what somebody can say was wrong with it, each with the change that puts it right.
import type { Allow, Blueprint, Test, Turn } from "../blueprint/types.ts";
import type { Met } from "../runtime/trial.ts";
import type { RunFull, RunStep } from "../runtime/run.ts";
import type { Play } from "../path/types.ts";
import { join, putGo } from "./change.ts";
import { act, asked, madeIn, nameOf, type Made } from "./sentences.ts";
import type { Known, Patch } from "./types.ts";
import { whenWords } from "./when.ts";
import { handedOn, written } from "./coins.ts";
import { cap, count, field, human, money, several, technical, thing, uniq } from "./words.ts";

/** What sets an example off, in the words of whoever reads it. */
export function begins(b: Blueprint, t: Pick<Test, "say" | "event">): { by: string; says?: string }[] {
  if (t.say?.length) return t.say.map((s) => typeof s === "string" ? { by: "Somebody writes to it", says: s } : { by: `${cap(s.by)} writes to it`, says: s.say });
  const s = b.starts.find((x) => t.event !== undefined ? ["event", "webhook", "email", "file"].includes(x.on) : x.on === "schedule" || x.on === "nothing" || x.on === "condition");
  if (t.event !== undefined) return [{ by: s?.on === "email" ? "An email arrives" : s?.on === "file" ? "A file is put in the folder" : "Something happens that it waits for" }];
  return [{ by: s && "cron" in s ? `It is time: ${whenWords(s.cron).replace(/^[A-Z]/, (c) => c.toLowerCase())}` : "It starts by itself" }];
}

export type Went = "done" | "waits" | "refused" | "failed" | "stopped";
export interface Letter { /** Names as somebody says them, with what stands there. */ facts: { name: string; is: string }[]; /** The words themselves, where it writes any. */ words?: string }
export type Seen =
  | { kind: "looked"; id: string; platform?: string; says: string; found?: number; names: string[]; went: Went }
  | { kind: "did"; id: string; tool?: string; platform?: string; /** "An email", "A campaign". */ what: string; /** "sent", "paid": what became of it. */ says: string; went: Went; asked: boolean; by?: string; letter: Letter }
  | { kind: "said"; id: string; says: string }
  | { kind: "trouble"; id: string; says: string };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const HIDDEN = /^\[(hidden|email|phone|card|iban|address|name|[a-z ]+)\]$/i, LONG = /^(text|body|message|content|html|description|note|notes|comment|reply|summary)$/i;
const plain = (v: unknown): string => typeof v === "boolean" ? v ? "yes" : "no" : typeof v === "number" ? v.toLocaleString("en-GB") : typeof v === "string" ? v.replace(/<[^>]+>/g, "").trim() : Array.isArray(v) ? v.map(plain).filter(Boolean).join(", ") : isObject(v) ? Object.values(v).map(plain).filter(Boolean).slice(0, 4).join(", ") : "";
const INNER = /(^|_)(id|uuid|guid|key|token|cursor|etag)$|I[dD]$|^[0-9a-f]{8}-[0-9a-f-]{20,}$/;
/** What was given to an action, as a letter would show it. What the record leaves out comes from the example itself, if it is there. `coins`: amounts that count in pence, by their path, as people write them. */
export function letter(sent: Record<string, unknown>, own: Record<string, unknown> = {}, coins: Record<string, string> = {}): Letter {
  const given = written(sent, coins) as Record<string, unknown>;
  const facts: Letter["facts"] = []; let words: string | undefined;
  for (const [k, v] of Object.entries(given)) {
    const is = plain(typeof v === "string" && HIDDEN.test(v) && own[k] !== undefined ? own[k] : v); if (!is) continue;
    if (typeof v === "string" && !(k in coins) && (LONG.test(k) || is.length > 160) && !words) { words = is; continue; }
    const name = field(k); if (INNER.test(k) || INNER.test(is) || name === "one detail") continue;
    facts.push({ name: cap(name), is: HIDDEN.test(is) ? "Kept out of the record" : /amount|total|price/i.test(k) && typeof v === "number" ? money(v, typeof given.currency === "string" ? given.currency : undefined) : is });
  }
  return { facts: facts.sort((a, b) => Number(/^to$/i.test(b.name)) - Number(/^to$/i.test(a.name))), ...(words ? { words } : {}) };
}
/** The list a read gave back, wherever in the answer it is. */
const listIn = (v: unknown, deep = 0): unknown[] | undefined => Array.isArray(v) ? v : isObject(v) && deep < 3 ? Object.values(v).map((x) => listIn(x, deep + 1)).find(Boolean) : undefined;
const NAME = ["InvoiceNumber", "Number", "number", "Name", "name", "title", "subject", "displayName", "dealname", "email"];
const nameIn = (v: unknown): string | undefined => { if (!isObject(v)) return undefined; const from = isObject(v.properties) ? { ...v, ...v.properties } : v; for (const k of NAME) { const x = (from as Record<string, unknown>)[k]; if (typeof x === "string" && x && x.length < 60 && !HIDDEN.test(x)) return x; } return undefined; };

const DONE: Record<string, string> = { send: "sent", create: "made", change: "changed", delete: "deleted", money: "paid", access: "changed" };
const wentOf = (s: RunStep | undefined): Went => { const a = s?.asked?.answer; return a === "no" || a === "too late" || s?.state === "refused" ? "refused" : a === "waiting" || s?.state === "asking" && !a ? "waits" : s?.state === "failed" ? "failed" : s?.state === "passed over" ? "stopped" : "done"; };

/** One try, in the order it went. */
export function seen(b: Blueprint, k: Known, runs: RunFull[], t?: Pick<Test, "script">): Seen[] {
  const made = madeIn(b, k), out: Seen[] = [], use = (alias: string | undefined) => b.platforms.find((p) => (p.alias ?? p.id) === alias || p.id === alias);
  const scripts = (t?.script ?? []).filter((x): x is Extract<Turn, { use: string }> => "use" in x); let at = 0, who = (n: string | undefined) => n ?? "somebody";
  const one = (s: RunStep, calls: RunStep[], ms: Made[], tool?: string) => {
    const own = tool ? scripts.slice(at).find((x) => x.use === tool)?.with : undefined; if (tool && own !== undefined) at = scripts.findIndex((x, i) => i >= at && x.use === tool) + 1;
    const write = ms.find((m) => m.op.effect !== "read" || !m.known), main = write ?? ms[0], platform = main?.use?.id ?? use(calls[0]?.platform)?.id ?? calls[0]?.platform, where = platform ? nameOf(main?.use ?? use(calls[0]?.platform), platform, k) : "", went = wentOf(s);
    if (!write) {
      const got = s.got ?? calls.at(-1)?.got, list = listIn(got), what = main ? several(thing(main.op)) : "something";
      out.push({ kind: "looked", id: s.id, ...(platform ? { platform } : {}), went, names: uniq((list ?? []).map(nameIn).filter((x): x is string => !!x)).slice(0, 3), ...(list ? { found: list.length } : {}), says: went === "failed" ? `It could not read ${what}${where && ` in ${where}`}.` : went === "refused" ? `It was not allowed to read ${what}${where && ` in ${where}`}.` : `It looked at ${what}${where && ` in ${where}`}${list ? list.length ? ` and found ${count(list.length, "one").replace(/ ones?$/, "")}` : " and found none" : ""}.` });
      return;
    }
    const w = write.known ? thing(write.op) : human(tool ?? "something"), what = write.known ? cap(`${/^[aeiou]/.test(w) ? "an" : "a"} ${w}`) : `“${cap(w)}”`, done = !write.known ? "done" : DONE[write.op.effect] ?? "done", a = s.asked ?? calls.find((c) => c.asked)?.asked;
    const given = isObject(s.send) ? s.send : {}, call = s.kind === "call" ? s : calls.findLast((c) => c.call === write.op.id || c.call === `${write.name}${write.op.id.slice(write.op.id.indexOf("."))}`), sent = isObject(call?.send) ? call.send : given, coins = write.known ? handedOn(given, sent, k.coins?.(write.op.id, sent, write.use?.money) ?? {}) : {};
    const says = went === "waits" ? `waits for a yes from ${a?.who ? who(a.who) : asked(b)}` : went === "refused" ? a?.answer === "too late" ? `was not ${done}, because nobody answered` : a ? `was not ${done}, because ${who(a.by)} said no` : `was not ${done}: it is not allowed to` : went === "failed" ? `could not be ${done}` : went === "stopped" ? `was not ${done}` : a?.answer === "yes" ? `was ${done} once ${who(a.by ?? a.who)} had said yes` : `was ${done} without asking`;
    out.push({ kind: "did", id: s.id, ...(tool ? { tool } : {}), ...(platform ? { platform } : {}), what: `${what}${where && ` in ${where}`}`, says, went, asked: !!a, ...(a?.by ? { by: a.by } : {}), letter: letter(given, own, coins) });
  };
  for (const run of runs) {
    const me = run.steps.find((s) => s.kind === "person")?.as; who = (n) => n === me || !n ? "the person asking" : n;
    const inner = new Map<string, RunStep[]>(); for (const s of run.steps) if (s.in) inner.set(s.in, [...inner.get(s.in) ?? [], s]);
    for (const s of run.steps) {
      if (s.kind === "tool" && s.tool) one(s, (inner.get(s.id) ?? []).filter((x) => x.kind === "call"), made.filter((m) => m.tool?.name === s.tool), s.tool);
      else if (s.kind === "call" && !(s.in && run.steps.some((x) => x.id === s.in && x.kind === "tool"))) { const id = s.call ?? "", hit = made.filter((m) => m.op.id === id || `${m.name}${m.op.id.slice(m.op.id.indexOf("."))}` === id), op = hit.length ? hit : k.call(id) ? [{ op: k.call(id)!, known: true, use: use(s.platform), name: s.platform ?? "", may: { go: "yes", level: "rules", from: "", says: "" } } as Made] : []; one(s, [s], op); }
      else if (s.kind === "agent" && s.says?.trim()) out.push({ kind: "said", id: s.id, says: s.says.trim() });
      else if (s.kind === "hand over") out.push({ kind: "trouble", id: s.id, says: "It handed this over to a person." });
      else if (s.kind === "error") out.push({ kind: "trouble", id: s.id, says: s.says && !technical(s.says).length ? cap(s.says).replace(/[.]?$/, ".") : "It could not go on." });
    }
  }
  return out;
}

/**
 * The way through the picture held to what is told: for each thing, the beat at which it is done, and the one at which its
 * question stands open. What somebody answered is what the question came to.
 */
export function follows(way: Play, run: RunFull, all: Seen[]): { play: Play; at: { open: number; done: number }[] } {
  const order = new Map(run.steps.map((s, i) => [s.id, i])), first = way.beats[0]?.station,
    // Begun by the clock, it still works for somebody; that is not a second beginning.
    beats = way.beats.filter((x, i) => !i || x.station === first || run.steps[order.get(x.step ?? "") ?? -1]?.kind !== "person").map((x) => ({ ...x })); let last = 0;
  const at = all.map((x, j) => {
    const from = order.get(x.id); if (from === undefined) return { open: last, done: last };
    const next = all.slice(j + 1).map((y) => order.get(y.id)).find((n) => n !== undefined && n > from) ?? Infinity, kind = (b: Play["beats"][number]) => run.steps[order.get(b.step ?? "") ?? -1]?.kind;
    const mine = beats.flatMap((b, i) => { const n = order.get(b.step ?? ""); return n !== undefined && n >= from && n < next && kind(b) !== "think" ? [i] : []; }), yes = mine.find((i) => kind(beats[i]!) === "yes"), done = mine.at(-1) ?? last; last = done;
    if (x.kind === "did" && x.asked && yes !== undefined) { beats[yes]!.state = x.went === "waits" ? "asking" : x.went === "refused" ? / nobody answered$/.test(x.says) ? "failed" : "refused" : "done"; for (const i of mine) if (i !== yes && beats[i]!.state === "asking" && x.went !== "waits") beats[i]!.state = "passed over"; }
    return { open: yes ?? done, done };
  });
  return { play: { ...way, beats }, at };
}
/** In a line: what came of it. `written`: its words are the example's own and no model's, so nothing is said of them. */
export function came(seen: Seen[], written = false): string {
  const all = written ? seen.filter((x) => x.kind !== "said") : seen; if (!all.length && seen.length) return "Nothing was looked up or changed.";
  const did = all.filter((x) => x.kind === "did"), waits = did.find((x) => x.went === "waits"), done = did.filter((x) => x.went === "done");
  if (waits) return `${waits.what} ${waits.says}.`;
  if (done.length) return done.length === 1 ? `${done[0]!.what} ${done[0]!.says}.` : `${count(done.length, "thing")} were done${done.every((x) => x.asked) ? ", each after a yes" : ""}.`;
  if (did.length) return `${did[0]!.what} ${did[0]!.says}.`;
  const looked = all.filter((x) => x.kind === "looked"), not = looked.find((x) => x.went !== "done"); return not ? not.says : looked.length ? `It looked things up${all.some((x) => x.kind === "said") ? " and answered" : ""}. Nothing was changed.` : all.some((x) => x.kind === "said") ? "It answered. Nothing was looked up or changed." : "Nothing came of it.";
}

export type Wrong = { id: string; says: string; note?: string } & ({ patch: Patch } | { ask: string; put: (v: string) => Patch | null });
const usesIt = (t: Test, tool: string) => (t.script ?? []).some((x) => "use" in x && x.use === tool);
/** The examples in which it does this, held to what is now wanted. One whose whole point was the yes or the no goes. */
function hold(b: Blueprint, tool: string, calls: string[], now: Allow): Patch {
  const tests: Patch = {}, others = (t: Test) => (t.script ?? []).some((x) => "use" in x && x.use !== tool && b.tools.find((y) => y.name === x.use)?.ask === "always");
  for (const t of b.tests) if (usesIt(t, tool)) {
    if (t.approve === "no" && now !== "ask" && !others(t)) { tests[t.name] = null; continue; }
    const rest = t.then.filter((x) => !("asks" in x && !others(t)) && !("calls" in x && calls.includes(x.calls) && now === "no") && !("never" in x && calls.includes(x.never)));
    tests[t.name] = { then: [...(now === "ask" ? [{ asks: true as const }] : []), ...rest, ...(now === "no" ? calls.map((c) => ({ never: c })) : [])] };
  }
  return Object.keys(tests).length ? { tests } : {};
}
/** What may have been wrong. Each changes the agent, and the example with it, so that it is held to from then on. */
export function wrongs(b: Blueprint, k: Known, all: Seen[]): Wrong[] {
  const out: Wrong[] = [], made = madeIn(b, k), many = all.filter((x) => x.kind === "did").length > 1;
  for (const s of all) {
    if (s.kind !== "did" || !s.tool || out.some((x) => x.id.endsWith(`.${s.tool}`))) continue;
    const ms = made.filter((m) => m.tool?.name === s.tool), writes = ms.filter((m) => m.op.effect !== "read" || !m.known), went = ms.map((m) => ({ b, made: m })), calls = writes.map((m) => m.op.id); if (!writes.length) continue;
    const it = many ? act(writes[0]!.op, false) : "do this";
    if (s.asked) { if (writes.every((m) => m.known)) out.push({ id: `free.${s.tool}`, says: many ? `It need not ask before it does this: ${it}` : "It need not ask for this", note: "From now on it does it by itself.", patch: join(putGo(went, "yes"), hold(b, s.tool, calls, "yes")) }); }
    else if (s.went === "done") out.push({ id: `ask.${s.tool}`, says: many ? `It should have asked before it did this: ${it}` : "It should have asked first", note: "From now on nothing happens until somebody says yes.", patch: join(putGo(went, "ask"), hold(b, s.tool, calls, "ask")) });
    out.push({ id: `never.${s.tool}`, says: many ? `It should never do this: ${it}` : "It should never do this at all", note: "It is switched off.", patch: join(putGo(writes.map((m) => ({ b, made: m })), "no"), hold(b, s.tool, calls, "no")) });
  }
  const add = (v: string): Patch | null => { const s = v.trim().replace(/\s+/g, " "); return s ? { instructions: `${b.instructions.trimEnd()}${b.instructions.trim() ? "\n" : ""}${/[.!?]$/.test(s) ? s : `${s}.`}\n` } : null; };
  out.push({ id: "words", says: "What it wrote is not right", ask: "How should it have been written?", put: add }, { id: "else", says: "Something else", ask: "What should it have done?", put: add });
  return out;
}

/** What an example was to show and did not, said for somebody who never saw how it is written down. */
export function missed(b: Blueprint, k: Known, met: Met[] = []): string[] {
  const what = (id: string) => { const op = k.call(id) ?? k.call(madeIn(b, k).find((m) => m.op.id === id)?.op.id ?? ""); return op ? act(op, false) : "do one thing"; };
  return uniq(met.filter((m) => !m.ok).map(({ then: t }) => "asks" in t ? "It was to ask first, and did not." : "calls" in t ? `It was to ${what(t.calls)}${t.times !== undefined && t.times !== 1 ? ` ${t.times} times` : ""}, and that is not what happened.` : "never" in t ? `It was never to ${what(t.never)}, and it did.` : "answer" in t ? `It was to say “${t.answer}”, and did not.` : "refused" in t ? `It was to be held back when it tried to ${what(t.refused)}, and was not.` : "A record does not look as it was to look afterwards."));
}
/** What was done, without how it was worded: a model never words it twice the same. To whom, how much and when stay. */
export const deeds = (all: Seen[]): Seen[] => all.filter((x) => x.kind !== "said").map((x) => x.kind === "did" ? { ...x, letter: { facts: x.letter.facts.filter((f) => /@/.test(f.is) || /^[^\p{L}]*\d[^\p{L}]*$/u.test(f.is)) } } : x);
/** What came of it, small enough to keep: if it is another one next time, the page says that it has changed. */
export const print = (all: Seen[]): string => { let h = 5381; for (const c of JSON.stringify(all.map(({ id: _, ...x }) => x))) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
