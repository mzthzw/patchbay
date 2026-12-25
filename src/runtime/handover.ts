// Hands a conversation, or a piece of work, to a person. When it is time is decided here by code, with the words of the
// person, the rules and the calls in front of it; the model may ask for it too. Whoever takes over is told by code, with
// what was asked, done and tried taken from the record and not from the model.
import { randomUUID } from "node:crypto";
import type { Blueprint } from "../blueprint/types.ts";
import { worked, working, type Working } from "../flows/time.ts";
import type { Desk, Handed, Handover, Known, Reason, Said } from "../live/types.ts";
import { isObject } from "./calls.ts";
import { clockOf } from "./doing.ts";
import type { Person } from "./ports.ts";
import type { Recorder } from "./record.ts";
import type { RunFull } from "./run.ts";
import { update } from "./stores.ts";
import { deliver, hear, hiderOf, openAt, placeSays } from "./telling.ts";
import { evaluate, text, truthy } from "./values.ts";
import type { World } from "./world.ts";

export interface Cause { kind: Reason; says: string; rule?: string; topic?: string; amount?: number; currency?: string; /** What the model wrote about it. */ agentSays?: string }
/** The conversation it stands in. `runs`: its runs so far, oldest first. */
export interface Here { w: World; rec: Recorder; talk: { id: string; front?: string; runs?: string[] }; person?: Person | undefined; open?: string[] }

const KEEP = 90 * 86400;
const keyOf = (b: Pick<Blueprint, "name">, id: string) => `handed/${b.name}/${id}`;

// ---- when

// Only words that leave no doubt. Anything less plain is for the model, which has a tool for it.
const SOMEBODY = "(?:(?:a|an|the|some|your|another|real|live|actual|human|proper)\\s+)*(?:human(?: being)?|person|colleague|agent|adviser|advisor|operator|representative|rep|manager|supervisor|somebody|someone|member of staff|staff member|people)";
const ASKED = [
  new RegExp(`\\b(?:speak|talk|chat|write|get through|be put through|be transferred|be connected|pass(?:ed)? (?:me|this)(?: on| over)?|transfer(?:red)? me|connect me|put me (?:through|on)|hand (?:me|this) (?:over|on)|escalate(?: this| it| me)?)\\s+(?:to|with)\\s+${SOMEBODY}\\b(?!\\s+(?:called|named|record|details|agent's))`, "i"),
  /\b(?:i\s+(?:want|need|would like|demand)|i'd like|give me|get me|can i (?:have|get))\s+(?:to (?:see|have)\s+)?(?:a|an|some)\s+(?:(?:real|live|actual|proper)\s+)*(?:human(?: being)?|real person|live agent|actual person)\b/i,
  /\bhuman (?:please|now)\b/i, /^\s*(?:human|a human|real person|a real person|operator|agent)\s*[.!?]*\s*$/i,
];
const NOT = /\b(?:don't|do not|no need to|rather not|didn't|did not|never)\b[^.!?]{0,40}\b(?:speak|talk|human|person|somebody|someone|escalate|transfer|pass)/i;
export const asksForPerson = (said: string): boolean => !NOT.test(said) && ASKED.some((re) => re.test(said));

const bare = (s: string) => ` ${s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
/** What in somebody's words means that a person takes over. */
export function causeIn(h: Handover, said: string): Cause | undefined {
  if (asksForPerson(said)) return { kind: "asked", says: "They asked for a person" };
  const words = bare(said);
  for (const t of h.topics ?? []) { const hit = t.words.find((w) => bare(w).trim() && words.includes(bare(w))); if (hit) return { kind: "topic", topic: t.name, says: `It is about ${t.name}: they wrote "${hit}"` }; }
  return undefined;
}
export const wants = (h: Handover | undefined, kind: Reason): boolean => !!h && (kind === "asked" || (kind === "topic" ? !!h.topics?.length : kind === "amount" ? !!h.over : !!h.on?.includes(kind)));

// ---- to whom

const whoIs = (desk: Desk, person?: Person): string | undefined => {
  if (!desk.who.startsWith("person.")) return desk.who;
  const v = desk.who.slice(7).split(".").reduce<unknown>((x, k) => (isObject(x) ? x[k] : undefined), person);
  return text(v) || undefined;
};
interface Choice { desk: Desk; who: string; hours?: Working; open: boolean; until?: number }
/** The desks that fit, those with somebody there first. */
export function desksFor(h: Handover, known: Known, now: number): Choice[] {
  const fit = h.to.flatMap((desk): Choice[] => {
    const who = whoIs(desk, known.person as Person);
    if (!who || (desk.when !== undefined && !truthy(evaluate(desk.when, known as unknown as Record<string, unknown>)))) return [];
    const hours = desk.hours && working(desk.hours), at = hours ? openAt(now, hours) : now;
    return [{ desk, who, ...(hours ? { hours } : {}), open: at === now, ...(at !== undefined && at !== now ? { until: at } : {}) }];
  });
  return [...fit.filter((x) => x.open), ...fit.filter((x) => !x.open)];
}
/** So many minutes on, counting only those in which somebody is there. */
function later(at: number, minutes: number, hours?: Working): number | undefined {
  if (!hours) return at + minutes * 6e4;
  let left = minutes * 6e4, t = openAt(at, hours);
  for (let i = 0; t !== undefined && i < 5000; i++) {
    const did = worked(t, t + 9e5, hours);
    if (did >= left) { for (let m = 1; m <= 15; m++) if (worked(t, t + m * 6e4, hours) >= left) return t + m * 6e4; }
    left -= did; t = openAt(t + 9e5, hours);
  }
  return undefined;
}

// ---- doing it

const line = (s: string, most = 600) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > most ? `${t.slice(0, most)} …` : t; };
/** From the record of its runs. */
async function sofar(here: Here): Promise<Pick<Handed, "wants" | "done" | "tried" | "said">> {
  const { w, rec, talk } = here, runs: RunFull[] = [];
  for (const id of talk.runs ?? []) if (id !== rec.run.id) { const r = (await w.store.get(`run/${w.blueprint.name}/${id}`))?.value as RunFull | undefined; if (r) runs.push(r); }
  runs.push(rec.run);
  const said: Said[] = [], done: Handed["done"] = [], tried: string[] = [];
  for (const r of runs) {
    for (const s of r.steps) {
      if (s.kind === "person" && s.says) said.push({ by: "person", ...(s.as ? { name: s.as } : {}), at: s.at, text: s.says });
      else if (s.kind === "agent" && s.says) said.push({ by: "agent", at: s.at, text: s.says });
      else if (s.kind === "tool" && (s.state === "failed" || s.state === "refused")) tried.push(`${s.tool}: ${line(s.says ?? "it did not work", 200)}`);
    }
    done.push(...r.changed.map(({ what, platform, at }) => ({ what, platform, at })));
  }
  const theirs = said.filter((s) => s.by === "person").map((s) => s.text), plain = theirs.filter((s) => !(asksForPerson(s) && s.length < 80));
  return { wants: line((plain.length ? plain : theirs).slice(-3).join(" / ")), done, tried: [...new Set(tried)].slice(-10), said: said.slice(-100) };
}
const clock = (iso: string) => `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
/** Everything the colleague needs, as one text. */
export function briefOf(h: Handed): string {
  return [
    `${h.title}: ${h.person ? `${h.person} needs a person` : "this needs a person"}. ${h.because.says}.`,
    h.wants ? `${h.person ? "They wrote" : "It was to"}: ${h.wants}` : "", h.agentSays ? `The agent says: ${h.agentSays}` : "",
    h.done.length ? `Done so far:\n${h.done.map((d) => `- ${d.what} (${d.platform}, ${clock(d.at)})`).join("\n")}` : "Nothing was changed so far.",
    h.tried.length ? `Tried and not done:\n${h.tried.map((t) => `- ${t}`).join("\n")}` : "", h.open.length ? `Still waiting:\n${h.open.map((t) => `- ${t}`).join("\n")}` : "",
    `Id ${h.id}`,
  ].filter(Boolean).join("\n");
}

/** Gives it to whoever fits, and tells them. What cannot be said at one desk goes to the next that fits. */
export async function handOver(here: Here, cause: Cause): Promise<Handed> {
  const { w, rec, talk, person } = here, b = w.blueprint, h = b.handover!, now = clockOf(w).now(), at = new Date(now).toISOString(), past = await sofar(here), hide = hiderOf(w);
  const known: Known = { because: cause.kind, ...(cause.topic ? { topic: cause.topic } : {}), ...(cause.rule ? { rule: cause.rule } : {}), ...(cause.amount !== undefined ? { amount: cause.amount } : {}), ...(cause.currency ? { currency: cause.currency } : {}), ...(talk.front ? { front: talk.front } : {}), person: person ? { ...person } : {}, said: past.said.findLast((s) => s.by === "person")?.text ?? "" };
  const desks = desksFor(h, known, now), handed: Handed = hide.clean({
    id: randomUUID(), agent: b.name, title: b.title, run: rec.run.id, at, conversation: talk.id, ...(person ? { person: person.name } : {}), who: desks[0]?.who ?? "nobody",
    because: { kind: cause.kind, says: cause.says, ...(cause.rule ? { rule: cause.rule } : {}), ...(cause.topic ? { topic: cause.topic } : {}) }, ...past, ...(cause.agentSays ? { agentSays: line(cause.agentSays) } : {}), open: here.open ?? [], state: "waiting" as const, told: [],
  });
  const took = await tellDesk(w, handed, desks, rec, person);
  if (took) { const n = nextOf(h, took, now, 0); if (n) handed.next = n; }
  rec.run.handed = handed.who;
  rec.step({ kind: "hand over", state: handed.told.some((t) => !t.failed) ? "done" : "failed", says: `${cause.says}. ${saidOf(handed)}` });
  await w.store.set(keyOf(b, handed.id), handed, { keep: KEEP });
  if (!handed.told.some((t) => !t.failed)) await hear(w, { about: "failed", same: `handed/${handed.id}`, says: `${person?.name ?? "Somebody"} needs a person, and nobody could be told: ${handed.told.map((t) => `${placeSays(t.where)}: ${t.failed}`).join("; ") || "no desk fits"}.`, run: rec.run.id }, rec);
  w.tell?.({ type: "handed", handed });
  return handed;
}
/** Goes down the desks until one could be told. */
async function tellDesk(w: World, handed: Handed, desks: Choice[], rec?: Recorder, person?: Person): Promise<Choice | undefined> {
  for (const c of desks) {
    const now = new Date(clockOf(w).now()).toISOString(), one: Handed["told"][number] = { who: c.who, where: c.desk.where, at: now };
    handed.told.push(one);
    try {
      const got = await deliver(w, c.desk.where, { id: handed.id, about: "handover", title: `${handed.title}: ${handed.person ?? "work"} needs a person`, text: briefOf(handed), who: c.who, whose: c.desk.who, says: `${handed.because.says}.${handed.wants ? ` ${handed.wants}` : ""}` }, rec, person);
      if (got.thread) one.thread = got.thread;
      handed.who = c.who;
      if (got.live) handed.live = true; else delete handed.live;
      if (c.open) delete handed.shut; else handed.shut = c.until !== undefined ? { until: new Date(c.until).toISOString() } : {};
      return c;
    } catch (e) { one.failed = (e as Error).message; }
  }
  return undefined;
}
const nextOf = (h: Handover, c: { hours?: Working | undefined }, now: number, i: number): Handed["next"] => { const l = h.after?.[i], at = l && later(now, l.minutes, c.hours); return at === undefined ? undefined : { at: new Date(at).toISOString(), line: i }; };

/** What became of it, in one sentence for anybody. */
export function saidOf(h: Handed): string {
  if (!h.told.some((t) => !t.failed)) return `It is kept for ${h.who}, who could not be told just now.`;
  return `It is with ${h.who} now${h.shut ? `, and nobody is there ${h.shut.until ? `before ${clock(h.shut.until)}` : "for now"}` : ""}.`;
}
/** For the person, where the model cannot say it. */
export const sentence = (h: Handed): string => (h.told.some((t) => !t.failed) ? `I have passed this on to ${h.who}, with everything said here, so you need not repeat it.${h.shut ? ` Nobody is there ${h.shut.until ? `before ${clock(h.shut.until)}` : "at the moment"}.` : ""}` : `This needs a person, and I could not reach ${h.who} just now. It is kept for them.`);
/** For the model, which then says it to the person in its own words. */
export const noteOf = (h: Handed): string => `[The system has handed this over to a person: ${h.because.says}. ${saidOf(h)} They have been given what was asked, done and tried. Tell the person that in a sentence or two, and promise nothing about when or what they will answer.${h.live ? " After that you say no more until it is given back." : " You may go on helping with anything else."}]`;

// ---- afterwards

export async function handedOf(w: World, id: string): Promise<Handed | undefined> { return (await w.store.get(keyOf(w.blueprint, id)))?.value as Handed | undefined; }
export async function allHanded(w: World): Promise<Handed[]> { const out: Handed[] = []; for (const k of await w.store.list(`handed/${w.blueprint.name}/`)) { const v = (await w.store.get(k))?.value as Handed | undefined; if (v) out.push(v); } return out.sort((a, b) => a.at.localeCompare(b.at)); }
export const changeHanded = (w: World, id: string, change: (h: Handed) => Handed | undefined) => update<Handed>(w.store, keyOf(w.blueprint, id), (h) => h && change(h), KEEP);
export const isOpen = (h: Handed | undefined): h is Handed => !!h && (h.state === "waiting" || h.state === "taken");

export type Act = { act: "take"; by: string } | { act: "say"; by: string; text: string } | { act: "back"; by: string; note?: string } | { act: "close"; by: string; says?: string };
export class NotSo extends Error { override name = "NotSo"; }
/** What the colleague does with it. Two who take it at once: the first has it. */
export async function acted(w: World, id: string, a: Act): Promise<Handed> {
  const at = new Date(clockOf(w).now()).toISOString();
  let wrong: string | undefined;
  const got = await changeHanded(w, id, (h) => {
    wrong = undefined;
    if (h.state === "closed" || h.state === "given back") { wrong = h.state === "closed" ? "It is closed already." : "It was given back already."; return undefined; }
    if (h.taken && h.taken.by !== a.by) { wrong = `${h.taken.by} has it.`; return undefined; }
    const { next: _, ...had } = h, mine: Handed = { ...had, state: "taken", taken: h.taken ?? { by: a.by, at } };
    if (a.act === "say") return { ...mine, said: [...mine.said, { by: "colleague", name: a.by, at, text: a.text, since: true as const }].slice(-200) as Said[], drafts: [] };
    if (a.act === "back") return { ...mine, state: "given back", ...(a.note ? { note: a.note } : {}) };
    if (a.act === "close") return { ...mine, state: "closed", closed: { at, by: a.by, ...(a.says ? { says: a.says } : {}) } };
    return mine;
  });
  if (!got) throw new NotSo("There is no such handover.");
  if (wrong) throw new NotSo(wrong);
  w.tell?.({ type: "handed", handed: got });
  return got;
}

/** Those nobody took in time. `say`: the person is told so. Each is dealt with by one copy of the agent. */
export async function untaken(w: World): Promise<{ handed: Handed; say?: string }[]> {
  const out: { handed: Handed; say?: string }[] = [], h = w.blueprint.handover;
  if (!h) return out;
  for (const x of await allHanded(w)) {
    const now = clockOf(w).now(), due = x.next;
    if (x.state !== "waiting" || !due || Date.parse(due.at) > now) continue;
    let mine = false;
    const got = await changeHanded(w, x.id, (was) => { mine = was.state === "waiting" && was.next?.at === due.at; if (!mine) return undefined; const { next: _, ...rest } = was; return rest; });
    if (!mine || !got) continue;
    const then = h.after![due.line]!.then, who = got.who;
    let say: string | undefined, hours: Working | undefined;
    if (then === "next") {
      const known: Known = { because: got.because.kind, ...(got.because.topic ? { topic: got.because.topic } : {}), ...(got.because.rule ? { rule: got.because.rule } : {}), person: got.person ? { name: got.person } : {}, said: got.wants };
      const took = await tellDesk(w, got, desksFor(h, known, now).filter((c) => !got.told.some((t) => !t.failed && t.who === c.who && placeSays(t.where) === placeSays(c.desk.where))));
      hours = took?.hours;
      if (!took) say = `${who} has not answered yet, and there is nobody else to pass this to. It stays with them.`;
    } else if (then === "say so") say = `${who} has not answered yet. It is still with them.`;
    else { say = `Nobody is free just now. I have left a message for ${who}, with everything said here, and they will find it. I can go on helping with other things.`; got.message = true; delete got.live; }
    const n = nextOf(h, { hours }, now, due.line + 1);
    const kept = await changeHanded(w, x.id, (was) => (was.state === "waiting" ? { ...was, who: got.who, told: got.told, ...(got.live ? { live: true as const } : { live: undefined }), ...(got.message ? { message: true as const } : {}), ...(got.shut ? { shut: got.shut } : {}), ...(n ? { next: n } : {}) } as Handed : undefined));
    if (kept) { w.tell?.({ type: "handed", handed: kept }); out.push({ handed: kept, ...(say ? { say } : {}) }); }
  }
  return out;
}
