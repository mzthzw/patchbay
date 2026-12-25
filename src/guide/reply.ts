// The guide in a conversation, with no model: what somebody typed and where they are, turned into an answer, changes and the
// next question. It acts only on what it can read for certain and says what it left. The same functions stand behind it as
// behind every form, so nothing can be done here that cannot be done there.
import { patched } from "../blueprint/file.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { between } from "../blueprint/versions.ts";
import type { Blueprint, FrontId } from "../blueprint/types.ts";
import type { Effect } from "../catalogue/types.ts";
import { Mistake } from "../cli/types.ts";
import { companyOf } from "../options/company.ts";
import { said } from "../options/kinds.ts";
import { doesOf, search, set, shown, stands } from "../options/shown.ts";
import { idOf, sayCron, VERB } from "./asks.ts";
import { FRONTS, frontFace, NAMES, platformName } from "./known.ts";
import { amountsOf, amountsText } from "./amounts.ts";
import { amountAnswer } from "./said.ts";
import { DEED } from "./clauses.ts";
import { asking, callOf, joined, whole, withCalls, without } from "./lay.ts";
import { mannersIn } from "./manner.ts";
import { marks, partsOf } from "./parts.ts";
import { actionsIn, platformsIn } from "./plan.ts";
import { limitsIn, read, timesIn } from "./read.ts";
import type { Ask, Done, Here, Reply, Seen, Settled } from "./types.ts";
import { askOf, answer, decide, where, type Mode } from "./where.ts";
import { all, cap, cut, lead, plural, sentences, spaced, telling, uniq } from "./words.ts";

/** Keys and passwords, by the look of them. Better one too many: nothing is lost by opening the field. */
const SECRET = [
  /\b(sk|pk|rk|ghp|gho|ghs|github_pat|glpat|xox[abprs]|shp(at|ss|ca|pa)|key|whsec|EAA|SG|AKIA|AIza)[-_.]?[A-Za-z0-9_-]{14,}/, /\beyJ[\w-]{8,}\.[\w-]{8,}/, /-----BEGIN [A-Z ]*PRIVATE KEY/,
  /\b(pass(word|code|phrase)?|secret|api[- ]?key|access[- ]?key|token|credentials?)\b\s*(is|are|:|=)\s*["'`]?(?=\S*[\d\W])\S{6,}/i, /\bbearer\s+[A-Za-z0-9._~+/-]{16,}/i,
];
export function secretIn(text: string): boolean {
  if (SECRET.some((r) => r.test(text))) return true;
  // One long word of letters and digits mixed, that is no address, no id and no name of ours.
  return text.split(/\s+/).some((w) => w.length >= 28 && /[a-z]/.test(w) && /[A-Z]/.test(w) && /\d/.test(w) && !/^https?:|[@/]|^[0-9a-f-]{36}$/i.test(w));
}

const COUNT = ["first", "second", "third", "fourth", "fifth", "sixth"];
const DECIDE = /\b(you (decide|choose|pick)|your (call|choice)|up to you|whatever you (think|like)|pick (one )?for me|(i )?(don'?t|do not) (mind|know|care)|(i'?m )?not sure|no idea|surprise me)\b/i;
const REST = /\b((decide|settle|choose|do|fill( in)?|finish) (all )?(the rest|everything( else)?|all of (it|them)|what('s| is) left|whatever is left)|decide (it )?all)\b/i;
const YES = /^(yes|yep|yeah|ok(ay)?|fine|sure|sounds good|go (ahead|with (that|it))|do (that|it)|that('s| is) (fine|right|good)|that one|correct|right|agreed|please do)\b[\s.,!]*(please)?[\s.!]*$/i;
const NO = /^(no|nope|none|nothing|not needed|don'?t|leave it( out)?|skip( it| this)?)\b[\s.!]*$/i;

/** The answer somebody meant to a question that has choices, or nothing where it is not plain. */
export function meantBy(ask: Ask, typed: string, shelf: Shelf): { value: unknown } | undefined {
  const t = typed.trim().replace(/[.!]+$/, ""), low = t.toLowerCase(), words = t.split(/\s+/).length;
  if (YES.test(t)) return ask.kind === "yes/no" ? { value: true } : ask.pick ? { value: ask.pick.value } : undefined;
  if (ask.kind === "yes/no") return NO.test(t) ? { value: false } : undefined;
  if (ask.kind === "words") return ask.id === "job" || ask.id.startsWith("settings.") && words <= 6 && !DEED.test(t) && !/^(make|do|put|it|the|our|use|remove|drop|speak|keep)\b/i.test(t) && !/\?$/.test(typed.trim()) ? { value: t } : undefined;
  if (ask.kind !== "one" && ask.kind !== "many") return undefined;
  const choices = ask.choices ?? [], none = choices.find((c) => c.id === "none" || c.id === "leave");
  if (NO.test(t)) return ask.kind === "many" ? { value: ask.id === "added" ? [] : none ? ["none"] : [] } : none ? { value: none.id } : undefined;
  if (ask.kind === "many" && /^(all|both|everything|all of (them|it)|keep (them|it|everything)( all)?)$/i.test(t)) return { value: choices.filter((c) => c.id !== "none").map((c) => c.id) };
  const nth = /^(?:the )?(?:(\d{1,2})|(first|second|third|fourth|fifth|sixth))(?: one)?$/i.exec(low);
  if (nth && ask.kind === "one") { const c = choices[nth[1] ? Number(nth[1]) - 1 : COUNT.indexOf(nth[2]!)]; if (c && !choices.some((x) => x.id === nth[1])) return { value: c.id }; }
  if (ask.kind === "many" && /^\d{1,2}([\s,]+(and )?\d{1,2})*$/.test(low)) { const got = low.match(/\d+/g)!.map((n) => choices[Number(n) - 1]?.id); if (got.every(Boolean)) return { value: got }; }
  const names = (c: { id: string; label: string }) => [c.id.toLowerCase(), c.label.toLowerCase(), spaced(c.id), ask.plain?.choices?.[c.id]?.label.toLowerCase()].filter((x): x is string => !!x);
  const whole_ = choices.filter((c) => names(c).includes(low));
  if (whole_.length === 1) return { value: ask.kind === "many" ? [whole_[0]!.id] : whole_[0]!.id };
  if (words <= 10) {
    const word = (n: string) => new RegExp(`(^|[^\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}\\p{N}])`, "iu").test(low);
    const in_ = choices.filter((c) => names(c).some((n) => n.length > 2 && word(n)) || FRONTS.find((f) => f.id === c.id && ask.id === "front")?.says.test(t));
    if (grasped(t, in_.flatMap(names)) >= 0.5 && (ask.kind === "many" ? in_.length : in_.length === 1)) return { value: ask.kind === "many" ? in_.map((c) => c.id) : in_[0]!.id };
  }
  if (!ask.other || words > 9 || /\?$/.test(typed.trim())) return undefined;
  if (ask.id === "starts") { const [c] = timesIn(t); return c ? { value: c.cron } : undefined; }
  if (/^platforms/.test(ask.id)) { const id = idOf(t.replace(/^(we use|it'?s|use|in)\s+/i, ""), shelf); return shelf.platform(id) ? { value: ask.kind === "many" ? [id] : id } : undefined; }
  if (ask.id === "rules.spend") return amountAnswer(t) ? { value: t } : undefined;
  if (ask.id === "spend") return /^\d/.test(t) ? { value: t.replace(/\s*tokens?$/i, "").replace(/\s*million/i, "m") } : undefined;
  if (ask.id === "flow.wait") { const m = /\d+ ?(hours?|days?|weeks?)/i.exec(t); return m ? { value: m[0] } : undefined; }
  if (/^(rules\.approver|handover|watch)$/.test(ask.id)) { const m = /\S+@\S+\.[a-z]{2,}|#[\w-]+/i.exec(t); return m ? { value: m[0] } : undefined; }
  return undefined;
}

/** Words an order is made of, whatever it is about. */
const ORDER = new Set("also add let make have use put get give do does keep set start begin run work works always never only just too well as instead please now from be been being new more people they everybody everyone customer customers staff team reach talk write contact message ring call live lives should shall may might part bit thing things completely altogether anything anyone something someone somebody ask asks asking asked check before after first without needs need needed yes approval ok okay every each day over under above more than up time".split(" "));
const rootOf = (w: string) => w.replace(/'s$/, "").replace(/(ies|y|es|s|ing|ed|e)$/, "");
/** How much of a sentence is accounted for by what was made out of it, from 0 to 1. One word that happens to fit is no order. */
export function grasped(s: string, by: string[]): number {
  const words = telling(s), known = new Set(by.flatMap((x) => [...telling(x), ...telling(spaced(x))].map(rootOf))), open = words.filter((w) => !ORDER.has(w));
  return open.length ? open.filter((w) => known.has(rootOf(w)) || /^[\d.,:£$€]+(am|pm|k|m)?$/.test(w)).length / open.length : 1;
}
const MOST = 0.6;
/** What an agent holds in a place of its own. Told to the model as a sentence it would look settled, and nothing would hold it. */
const PLACES: { when: RegExp; ask?: string; step: NonNullable<Reply["open"]>["step"]; says: string }[] = [
  { when: /\bhand(s|ed|ing)? (it |them |this |that |him |her )?(over|on) to\b|\btakes? over\b|\b(asks?|asking|wants?|insists?) (for|to (talk|speak) (to|with)) (a |an )?(person|human|somebody|someone|manager|colleague)\b/i, ask: "handover", step: "guards", says: "Who takes over is a setting of its own, with a way to reach them" },
  { when: /\b(tell|let|text|e-?mail|ring|call|warn|notify|alert|message|page)\b.{0,60}\b(if|when|whenever|once|as soon as)\b.{0,30}\b(stops?|fails?|failed|breaks?|broken|goes down|is down|crash\w*|gets? stuck|is stuck|not (work|well|run)\w*|nothing happens)\b/i, ask: "watch", step: "guards", says: "Who hears when it stops or fails is a setting of its own, with a way to reach them" },
  { when: /\b(has|have|had|is|are|does|do)(n'?t| not)\b.{0,30}\b(answer|repl|respon|sign|agree|pa(y|id)|done)\w*.{0,30}\b(in|within|after|by|for)\b.{0,20}\b(minutes?|hours?|days?|weeks?)\b|\b(no|without) (answer|reply|word)\b.{0,20}\b(in|within|after|for)\b|\bclocks?\b.{0,40}\b(each|every|per|for)\b|\bhalf ?-?time\b|\bescalat\w+/i, step: "flow", says: "A deadline is held by a step with a clock" },
];
/** About how it speaks. That is the model's to follow, so it is told to it as it was said. */
const MANNER = /\b(answers?|answering|repl(y|ies|ying)|says?|saying|write|writes|writing|speaks?|talks?|mention\w*|words?|wording|tone|polite\w*|friendly|formal\w*|informal\w*|short|brief\w*|languages?|english|greet\w*|hello|goodbye|signs?( off)?|signature|names?|address (them|people|customers)|apologi[sz]\w*|sorry|thank\w*|offers?|explain\w*|links?|emojis?|sentences?|paragraphs?|jargon|jokes?|ask (them|for (their|the))|refer|begin|start with|end with)\b/i;

interface Turn { b: Blueprint; done: Done[]; says: string[]; missed: string[]; open?: Reply["open"]; undo?: true }

const NUMBERS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fourteen: 14 };
/** A front end by any of the names people give it. */
const frontsIn = (s: string) => FRONTS.filter((f) => f.says.test(s) || [f.id, f.name, f.name.split(" ").at(-1)!].some((n) => n.length > 3 && !/^(page|chat|line|call|agents|message)$/i.test(n) && new RegExp(`\\b${n}\\b`, "i").test(s)));

export function reply(text: string, seen: Seen, here: Here, shelf: Shelf): Reply {
  if (secretIn(text)) return { says: "That looks like a key or a password, so it was not kept. The field for it is open: it is locked away on this machine, and in no chat.", done: [], understood: true, secret: true, open: { step: "connect", ...(here.at?.startsWith("platforms.") ? { at: here.at } : {}) } };
  const now = new Date().toISOString(), mode: Mode = here.level ? { level: here.level } : {}, t: Turn = { b: seen.blueprint, done: [], says: [], missed: [] };
  const at = () => ({ ...seen, blueprint: t.b });
  const stand = () => where(at(), shelf, mode);
  const current = (): Ask | undefined => { const w = stand(); return here.ask ? [w.next, ...w.also].find((a) => a?.id === here.ask) ?? w.settled.find((s) => s.ask.id === here.ask)?.ask : w.next; };
  /** One question by its id, wherever it stands, or nothing where it does not matter for this agent. */
  const asked = (id: string): Ask | undefined => { try { return askOf(at(), shelf, id, mode.level); } catch { return undefined; } };
  const take = (id: string, value: unknown) => { const c = answer(at(), shelf, id, value, { now, ...mode }); t.b = patched(t.b, c.patch) as Blueprint; t.done.push(...c.done); return c; };
  /** A change that answers no question: the person said it, so it is theirs. */
  const edit = (id: string, value: unknown, after: Blueprint, did: string) => {
    const was = whole(t.b), put = marks(was, after, "person", { now }), next = { ...after, guide: { ...after.guide } } as Blueprint;
    for (const [k, v] of Object.entries(put)) if (v === null) delete next.guide![k]; else next.guide![k] = v as never;
    const patch = between(was, next) as Record<string, unknown>;
    if (!Object.keys(patch).length) return false;
    t.b = patched(t.b, patch) as Blueprint; t.done.push({ ask: id, value, patch, did }); return true;
  };

  const first = current();
  // The whole of it may be one answer: a sentence about the job, a name, a time.
  if (first?.id === "job" && !here.ask?.includes(".") && text.trim().split(/\s+/).length > 3 && !/\?$/.test(text.trim())) { take("job", text); return finish(); }
  for (const s of sentences(text).filter((x) => !/^(hi|hello|hey|thanks?( you)?|thank you|please|great|good|cheers)\b[\s\S]{0,12}$/i.test(x) || x.split(/\s+/).length > 3)) {
    const before = t.done.length + t.says.length;
    try { if (!one(s)) t.missed.push(s); } catch (e) { if (!(e instanceof Mistake)) throw e; if (t.done.length + t.says.length === before) t.says.push(`${cap(e.message)}.`); }
  }
  return finish();

  function one(s: string): boolean {
    const asks = stand(), cur = current(), bare = s.trim().replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fourteen)(?= (minutes?|hours?|days?|weeks?|months?|working)\b)/gi, (w) => String(NUMBERS[w.toLowerCase()]));
    if (/^(please )?(undo|take (that|it) back|put (that|it) back|go back|revert)\b/i.test(bare)) { t.undo = true; t.says.push("The last change is taken back"); return true; }
    // ---- left to a person
    if (/\b(delete|remove|get rid of|bin) (this|the|my) (whole )?agent\b/i.test(bare)) { t.open = { step: "write" }; t.says.push("Removing an agent is for you to do. Its page is open"); return true; }
    if (/^(please )?(sign (me )?in|log ?in|connect|authori[sz]e)\b/i.test(bare)) { const p = named(bare)[0]; t.open = { step: "connect", ...(p ? { at: `platforms.${p}` } : {}) }; t.says.push(`Signing in is for you to do. The page for ${p ? platformName(shelf, p) : "it"} is open`); return true; }
    if (/\b(go live|put (it|this) (live|to work)|switch (it|this) on|use (the )?real (accounts?|data)|deploy|release (it|this))\b/i.test(bare) && !/\?$/.test(bare)) { t.open = { step: "write" }; t.says.push("Putting it to work on real accounts is for you to do. The page is open"); return true; }
    if (/^(approve|say yes to|accept) (it|this|that|the)\b/i.test(bare)) { t.open = { step: "try" }; t.says.push("The yes has to come from you, on the page that shows what it is about to do"); return true; }
    // ---- questions back
    if (/^why\b/i.test(bare) || /\bwhy (is|did|does|do|was|have|are)\b.*\?$/i.test(bare)) return why(bare, cur);
    if (/\b(what('s| is| do i| do you| else)?( still)? (left|next|missing|needs? (doing|deciding))|what (now|next)|what do(es)? (it|you) (still )?need)\b/i.test(bare)) { t.says.push(asks.left ? `${plural(asks.left, "question")} left before it can go to work` : "Nothing is left to decide. Try it, or write it out"); return true; }
    if (/^(what (does|will|can) (it|this)( do| actually do)?|what have (we|you|i) (got|done)( so far)?|where are we|show me what|sum(marise| up))\b/i.test(bare) && named(bare).length === 0) { t.says.push(sums()); return true; }
    if (/\?$/.test(bare) || /^(how|what|which|who|whose|where|does|is|will) /i.test(bare) && !bare.includes(":")) return !/^(who|whose|where|which|how) /i.test(bare) && can(bare) || about_(bare);
    // ---- the guide decides
    if (REST.test(bare)) { const c = decide(at(), shelf, "all", { now }); t.b = patched(t.b, c.patch) as Blueprint; t.done.push(...c.done); if (!c.done.length) t.says.push("Nothing was left that I can settle"); else t.says.push(`${plural(c.done.length, "thing")} settled, each with its reason beside it`); return true; }
    if (DECIDE.test(bare) && cur) { if (!cur.pick) { t.says.push("Only you can answer that one"); return true; } const c = decide(at(), shelf, cur.id, { now }); t.b = patched(t.b, c.patch) as Blueprint; t.done.push(...c.done); t.says.push(`${c.done[0]!.did}. ${cap(cur.pick.why)}`); return true; }
    // ---- an answer to what is asked, or to what is asked beside it
    const about = named(bare), of = (a: Ask) => /^(access|actions|connect)\.(.+)$/.exec(a.id)?.[2];
    for (const a of uniq([cur, ...asks.also].filter((x): x is Ask => !!x && !(of(x) && about.length && !about.includes(of(x)!))), (x) => x.id)) { const m = meantBy(a, bare, shelf); if (m) { take(a.id, m.value); return true; } }
    return change(bare);
  }

  /** Platforms named in a sentence. */
  function named(s: string): string[] { return uniq([...read(s, shelf.platforms()).named.map((n) => n.platform), ...whole(t.b).platforms.map((p) => p.id).filter((id) => s.toLowerCase().includes(platformName(shelf, id).toLowerCase()))]); }

  function change(s: string): boolean {
    // Said to be told as it stands.
    const tell = /^(?:please )?(?:tell (?:it|the model|the agent)|instructions?|add to (?:its|the) instructions?)\s*:\s*["“]?(.{3,}?)["”]?$/i.exec(s);
    if (tell) return edit("instructions", tell[1]!, { ...whole(t.b), instructions: line(whole(t.b).instructions, tell[1]!) }, `It is told: “${cut(tell[1]!.replace(/[.!]$/, ""), 80)}”`);
    const own = PLACES.find((p) => p.when.test(s));
    if (own) {
      const q = own.ask ? asked(own.ask) : undefined, value = q && /\S+@\S+\.[a-z]{2,}|(?<!\w)#[\w-]+/i.exec(s)?.[0];
      if (q && value) { take(q.id, value.replace(/[.,]$/, "")); return true; }
      t.open = { step: own.step }; t.says.push(`${own.says}, so nothing was changed. ${q ? `Say it again with an email address or a channel` : own.step === "flow" ? "It is made on the page of steps" : own.ask === "handover" ? "It matters once people talk to it, and nobody does yet" : "It matters once it works by itself, and it does not yet"}`); return true;
    }
    let did = false; const b = () => whole(t.b), r = read(s, shelf.platforms()), here_ = named(s), names = here_.map((id) => platformName(shelf, id)), has = (id: string) => b().platforms.some((p) => p.id === id);
    const to = (m: RegExpExecArray | null) => m?.[1]?.trim().replace(/[.!"'”]+$/, "").replace(/^["'“]/, "");
    // Its name.
    const title = to(/^(?:please )?(?:call|name|rename) (?:it|this|the agent)(?: to)? (.{2,60})$/i.exec(s)); if (title && !/^(off|a day|quits|in|back|out)\b/i.test(title)) return edit("title", title, { ...b(), title: cap(title) }, `It is called ${cap(title)}`);
    // One system in place of another: "use Slack instead of Teams", "Gmail, not Outlook".
    const turned = /^(?:please )?(?:swap|replace|switch|change|exchange) (?:out )?(.+?) (?:for|with|to|by) (.+)$/i.exec(s);
    const swap = turned ? [s, turned[2]!, turned[1]!] : /\b(.+?)(?:,? (?:instead of|rather than|not) )(.+)$/i.exec(s);
    if (swap) {
      const add = named(swap[1]!), go = named(swap[2]!), put = frontsIn(swap[1]!), off = frontsIn(swap[2]!);
      if (put.length && off.some((f) => b().fronts.some((x) => x.id === f.id))) { take("front", uniq([...b().fronts.map((f) => f.id).filter((id) => !off.some((f) => f.id === id)), ...put.map((f) => f.id)])); did = true; }
      if (add.length && go.some(has)) {
        const open = stand(), q = [open.next, ...open.also, ...open.settled.map((x) => x.ask)].find((a) => a && /^platforms\./.test(a.id) && a.choices?.some((c) => c.id === add[0]) && a.choices.some((c) => go.includes(c.id)));
        if (fetched(add[0]!)) { /* Its actions come first, and the same is said again. */ }
        else if (q) take(q.id, add[0]);
        else { const works = read(b().asked ?? b().job, shelf.platforms()), out = without(b(), go.filter(has).map((id) => `platforms.${id}`), shelf), x = asking(withCalls(joined(out.blueprint, add[0]!, shelf), actionsIn(works, [{ id: add[0]!, platform: add[0]!, name: add[0]!, sure: "said", why: "", systems: NAMES.find((n) => n.id === add[0])?.systems ?? [] }], shelf, false).map((a) => ({ call: a.call, says: a.says })), shelf, seen.zone, companyOf(seen.house).currency), shelf); edit(`platforms.${add[0]}`, add[0], x, `${platformName(shelf, add[0]!)} takes the place of ${all(go.map((id) => platformName(shelf, id)))}`); }
        did = true;
        // "HubSpot, Stripe and Gmail, not Outlook": the first takes its place, and the others come in beside it.
        for (const id of add.slice(1).filter((x) => !b().platforms.some((p) => p.id === x))) if (!fetched(id)) { const works = read(b().asked ?? b().job, shelf.platforms()); edit(`platforms.${id}`, id, asking(withCalls(joined(b(), id, shelf), actionsIn(works, [{ id, platform: id, name: id, sure: "said", why: "", systems: NAMES.find((n) => n.id === id)?.systems ?? [] }], shelf, false).map((a) => ({ call: a.call, says: a.says })), shelf, seen.zone, companyOf(seen.house).currency), shelf), `It works in ${platformName(shelf, id)} too`); }
      }
      if (did) return true;
    }
    // Taking something out.
    const less = /^(?:please )?(?:remove|take (?:out|off|away)|drop|leave out|get rid of|don'?t (?:use|need)|do not (?:use|need)|without|no(?: need for)?|it (?:doesn'?t|does not) need) (.+)$/i.exec(s);
    if (less && !(here_.length && grasped(less[1]!, names) < MOST)) {
      const words = telling(less[1]!), parts = partsOf(b()).filter((p) => /^(platforms|tools|fronts|knowledge|flows|starts|rules\.never|memory|watch|handover|spend)/.test(p.id));
      const hit = parts.filter((p) => { const names = p.id.startsWith("platforms.") ? [platformName(shelf, p.id.slice(10)), p.id.slice(10)] : p.id.startsWith("fronts.") ? [frontFace(p.id.slice(7) as FrontId)?.name ?? ""] : [p.says]; return names.some((n) => { const have = telling(spaced(n)); return have.length > 0 && words.length > 0 && (words.every((w) => have.includes(w)) || have.every((w) => words.includes(w))); }); });
      // The system itself before the things it does there.
      const top = hit.filter((p) => /^(platforms|fronts)\./.test(p.id)); if (top.length === 1) hit.splice(0, hit.length, top[0]!);
      else if (top.length === 2 && top.some((p) => p.id.startsWith("platforms.")) && top.some((p) => p.id.startsWith("fronts."))) { const { blueprint } = without(b(), top.map((p) => p.id), shelf); return edit(top[0]!.id, null, blueprint, `${platformName(shelf, top.find((p) => p.id.startsWith("platforms."))!.id.slice(10))} is taken out, and nobody reaches it there`); }
      if (hit.length === 1 || hit.length > 1 && hit.every((p) => p.says === hit[0]!.says)) { const { blueprint, also } = without(b(), [hit[0]!.id], shelf); edit(hit[0]!.id, null, blueprint, `${hit[0]!.says.replace(/^(Works in|People reach it by) /, "")} is taken out${also.length ? `, and with it ${also.length > 2 ? plural(also.length, "thing") + " that hung on it" : all(also)}` : ""}`); return true; }
      if (hit.length > 1) { t.says.push(`More than one thing fits: ${all(hit.slice(0, 4).map((p) => lead(p.says)), "or")}`); return true; }
    }
    // How freely.
    const free = /\b(without asking|don'?t (have to |need to )?ask|do not ask|no need to ask|go ahead)\b/i.test(s), only = /\bonly (ever )?(read|look)s?\b|\bread[- ]only\b/i.test(s), ask = /\b(ask|check with|wait for|run it (by|past))\b.{0,30}\b(me|us|first|before|yes|somebody|someone)\b/i.test(s);
    if (free && here_.length && r.works.some((w) => w.work.when.source !== ".")) { t.open = { step: "actions", at: `platforms.${here_[0]}` }; t.says.push(`That would let it do everything in ${all(names)} unasked, and you named one thing, so nothing was changed. One action can be let go on the page of what it may do`); return true; }
    if ((free || only || ask && !r.limits.length) && grasped(s, [...names, "read look change send create delete pay act anything thing do me us my our"]) >= MOST) {
      const ids = (here_.length ? here_ : b().platforms.map((p) => p.id)).filter(has), value = only ? "read" : free ? "free" : "ask", open = stand(), known = new Set([open.next, ...open.also, ...open.settled.map((x) => x.ask), ...ids.map((id) => ({ id: `access.${id}` }) as Ask)].map((a) => a?.id));
      for (const id of ids) if (known.has(`access.${id}`)) try { take(`access.${id}`, value); did = true; } catch (e) { if (!(e instanceof Mistake)) throw e; }
      if (did) return true;
      if (ids.length) { const there = all(ids.map((id) => platformName(shelf, id))); t.says.push(only ? `It only reads in ${there} as it is` : `It changes nothing in ${there} as it is, so there is nothing to ${free ? "let go" : "ask about"} yet. Name the work it should do there first`); return true; }
    }
    // "Over 500 needs a yes."
    const limits = limitsIn(s), table = amountsOf(s); if ("rows" in table && asked("rules.amounts")) { take("rules.amounts", amountsText(table.rows)); return true; }
    if (limits.length > 1 || "rows" in table) { t.open = { step: "rules" }; t.says.push("Several amounts with somebody for each are a table of who agrees, so nothing was changed. Give each an email address: up to 1000 ines@example.com, above that osric@example.com"); return true; }
    for (const l of limits) { const x = b(), with_ = x.tools.filter((y) => y.input.amount && callOf(y) && shelf.get(callOf(y)!)?.effect !== "read"); if (!with_.length) { t.says.push("Nothing it does has an amount to hold that against"); did = true; continue; } const next = structuredClone(x); for (const y of next.tools) if (with_.some((w) => w.name === y.name)) y.ask = { over: l.amount, field: "input.amount", currency: l.currency }; did = edit(`rules.${l.way}-${l.amount}`, l.amount, next, `Over ${l.amount.toLocaleString("en-GB")} ${l.currency} waits for a yes`) || did; }
    if (did) return true;
    const never = r.told.filter((y) => y.kind === "never" && grasped(s, [y.says]) >= 0.8 && !/^(never|not|don'?t|do not)( ever)? (the|a|an|two|more|less|on|in|at|from|to|for|before|after)\b/i.test(y.says)).map((y) => y.says);
    if (never.length) { const x = b(), more = never.filter((n) => !x.rules.never?.includes(n)); if (more.length) return edit("rules.never", more, { ...x, rules: { ...x.rules, never: [...(x.rules.never ?? []), ...more] } }, cap(more[0]!)); t.says.push("It is told that already"); return true; }
    // When, where, on what.
    if (r.times.length && grasped(s, [r.times[0]!.from, "weekday weekdays working morning evening afternoon night noon midnight week month"]) >= MOST) {
      const w = stand(); if ([w.next, ...w.also, ...w.settled.map((x) => x.ask)].some((a) => a?.id === "starts")) take("starts", r.times[0]!.cron);
      // It is set off by something else already, and goes by the clock as well.
      else { const x = b(), start = { on: "schedule" as const, cron: r.times[0]!.cron, zone: companyOf(seen.house).zone ?? seen.zone ?? "UTC", do: `Do the work that is due: ${lead(cut(x.job.replace(/[.…]$/, ""), 180))}` }; edit("starts.schedule", start.cron, { ...x, starts: [...x.starts.filter((y) => y.on !== "schedule"), start] }, `It also starts ${r.times[0]!.says}`); }
      did = true;
    }
    const fronts = r.fronts.map((f) => f.front.id).filter((id) => !b().fronts.some((f) => f.id === id));
    if (fronts.length && grasped(s, [...r.fronts.map((f) => f.from), ...fronts.map((id) => frontFace(id).name), "page site website app line number"]) >= MOST && /\b(on|in|by|via|through|from|over|reach|talk|add|also|too|as well)\b/i.test(s) && (!r.works.some((w) => w.work.when.source !== ".") || /\b(people|they|customers|staff|we|us) (can |should )?(reach|talk|write|ask|use|message|ring|call)/i.test(s))) { take("front", [...b().fronts.map((f) => f.id), ...fronts]); did = true; }
    if (r.host && grasped(s, [r.host.from, r.host.host.name]) >= MOST) { take("out", r.host.host.id); did = true; }
    // More work: "also book it in the calendar", "add Stripe".
    const uses = uniq([...b().platforms.map((p) => p.id), ...(seen.uses ?? [])]), firm = { ...r, works: r.works.filter((w) => w.work.when.source !== ".") };
    if (!did || firm.works.length) {
      let x = b(); const meant = platformsIn(r, shelf, uses).filter((m) => m.platform && !m.missing && (m.sure === "said" || !m.weak && uses.includes(m.platform))), said: string[] = [];
      for (const m of meant) {
        const id = m.platform!, every = actionsIn(firm, [m], shelf, false), acts = every.filter((a) => !x.tools.some((y) => callOf(y) === a.call));
        if (grasped(s, [platformName(shelf, id), m.name, ...names, ...every.flatMap((a) => [a.says, a.title, a.from])]) < MOST) continue;
        if (!has(id) && fetched(id)) { did = true; continue; }
        if (!acts.length && has(id) && every.length) { t.says.push(`It can do that in ${platformName(shelf, id)} already`); return true; }
        if (!acts.length && (has(id) || m.sure !== "said")) continue;
        x = asking(withCalls(joined(x, id, shelf), acts.map((a) => ({ call: a.call, says: a.says })), shelf, seen.zone, companyOf(seen.house).currency), shelf);
        said.push(acts.length ? `${acts.length === 1 ? acts[0]!.says : `${plural(acts.length, "thing")} it can do`} in ${platformName(shelf, id)}` : platformName(shelf, id));
      }
      if (said.length) { if (firm.works.length) x = { ...x, instructions: line(x.instructions, s) }; did = edit("actions", said, x, `Added: ${lead(all(said))}`) || did; }
    }
    if (!did && /^(also|and|add|let it|it should( also)?|have it|make it)\b/i.test(s)) { const ids = (here_.length ? here_ : b().platforms.map((p) => p.id)).filter(has), a = byWords(s, ids, !/^\W*(also |and |add |let it |it should (also )?)*(read|look|find|get|list|check|see)\b/i.test(s)); if (a) did = edit(`actions.${a.call}`, a.call, asking(withCalls(b(), [{ call: a.call, says: a.says }], shelf, seen.zone, companyOf(seen.house).currency), shelf), `Added: ${lead(a.says)} in ${platformName(shelf, a.platform)}`); }
    if (did) return true;
    // ---- settings
    const manners = mannersIn(s.replace(/,? please[.!]*$/i, "")); if (manners) { let any = false; for (const [id, v] of manners) any = setting(id, v) || any; if (!any) t.says.push("It is set that way already"); return true; }
    // How it behaves is told to the model as it was said.
    if (!/^(please )?(write|tell|say|read|sing|show|give) (me|us)\b|^(please )?(write|say) (an?|some|something) (poem|story|song|joke|essay|letter|email|post)\b/i.test(s) && /^(please )?(always|be|keep|don'?t|do not|make sure|use|write|speak|talk|reply|answer|sign|address|mention|say|tell|when|if|start|end|treat|offer|refer|it should|they should|it must)\b/i.test(s) && s.split(/\s+/).length > 1 && MANNER.test(s)) return edit("instructions", s, { ...b(), instructions: line(b().instructions, s) }, `It is told: “${cut(s.replace(/[.!]$/, ""), 80)}”`);
    return about_(s);
  }

  function about() { return { blueprint: t.b, house: seen.house, does: doesOf(whole(t.b), (c) => shelf.get(c)?.effect) }; }
  function settings() { return shown(about()); }
  /** Nothing in it can be read for certain, and there may still be a setting for it. */
  function about_(s: string): boolean {
    const near = search(telling(s).filter((w) => w.length > 3 && !/^(what|about|how|who|which|where|whose|does|will|many|much|agent|can|could|would)$/.test(w)).join(" ")).find((o) => settings().some((x) => x.id === o.id)), as = near && settings().find((x) => x.id === near.id); if (!as || grasped(s, /\?$|^(how|what|which|who|where|does|is|will) /i.test(s) ? [near.label, near.about ?? "", near.id] : [near.label]) < MOST) return false;
    const v = stands(as).value; t.says.push(`${/\?$/.test(s) ? "" : "Nothing was changed. "}There is a setting for that: “${as.label}”${v === null || v === undefined ? "" : `, now ${lead(said(as.value, v))}`}. ${as.about}`); t.open = { step: "rules", at: `options.${as.id}` }; return true;
  }
  function setting(id: string, value: unknown): boolean { const r = set(about(), id, value); return edit(id, value, r.blueprint, r.did); }

  /** True where its calls are not here yet: the command that gets them is handed back. */
  function fetched(id: string): boolean {
    if (shelf.count(id)) return false;
    t.done.push({ ask: `platforms.${id}`, value: "get", patch: {}, did: `${platformName(shelf, id)}'s actions have to be fetched first`, run: { command: `pull ${id}`, says: `Gets ${platformName(shelf, id)}'s calls onto this machine`, again: true } }); return true;
  }

  function why(s: string, cur: Ask | undefined): boolean {
    const words = telling(s).filter((w) => w !== "why"), w = stand(), b = whole(t.b);
    const mark = here.at ? (b.guide?.[here.at] as Settled | undefined) : undefined;
    const score = (x: string) => { const have = telling(spaced(x)); return words.filter((y) => have.some((h) => h === y || h.length > 4 && y.length > 4 && h.slice(0, 5) === y.slice(0, 5))).length; };
    const all_ = [...w.settled.filter((x) => x.why).map((x) => ({ says: x.did, why: x.why!, n: score(`${x.did} ${x.ask.ask}`) })), ...partsOf(b).flatMap((p) => { const m = b.guide?.[p.id] as Settled | undefined; return m?.why ? [{ says: p.says, why: m.why, n: score(p.says) }] : []; })].sort((a, c) => c.n - a.n);
    if (mark?.why && !all_[0]?.n) t.says.push(`${cap(mark.why)}`);
    else if (all_[0]?.n) t.says.push(`${all_[0].says}: ${lead(all_[0].why)}`);
    else if (cur) t.says.push(`${cur.why.replace(/\.$/, "")}${cur.pick ? `. I would pick ${lead(pickLabel(cur))}: ${lead(cur.pick.why)}` : ""}`);
    else return false;
    return true;
  }
  /** "Can it refund somebody?" is answered from the catalogue, for the systems it works in. */
  function can(s: string): boolean {
    const b = whole(t.b), r = read(s.replace(/^(can|could|does|will|would) (it|this|the agent) /i, "").replace(/\?$/, ""), shelf.platforms()), ids = uniq([...named(s), ...b.platforms.map((p) => p.id)]);
    if (!/\b(can|could|able|possible|does|will|would|do)\b/i.test(s) || !ids.length) return false;
    if (/\bworks? (in|with|on)\b/i.test(s) && named(s).length) { const [yes, no] = [named(s).filter((id) => b.platforms.some((p) => p.id === id)), named(s).filter((id) => !b.platforms.some((p) => p.id === id))].map((x) => all(x.map((id) => platformName(shelf, id)))); t.says.push(no ? `Not in ${no} yet. Say “add ${no}” and it does${yes ? `. It works in ${yes} already` : ""}` : `Yes, it works in ${yes}`); return true; }
    const systems = uniq([...r.systems.map((x) => x.id), ...ids.flatMap((id) => NAMES.find((n) => n.id === id)?.systems ?? [])]);
    const wants = /\b(creat|add|rais|send|enter|chang|updat|book|pay|refund|repl|post|write|draft|make|cancel|move|assign|delet|remov|approv|clos)\w*/i.test(s) || /\b(?:can|could|does|will|would) (?:it|this|the agent|\w+) (?!only |just |also )(?!read|look|find|see|search|show|tell|know|count|list|get|check|open|answer|say|give|work|help|understand|speak|handle|use)[a-z]+/i.test(s);
    const a = actionsIn({ ...r, works: r.works.filter((w) => w.work.when.source !== ".") }, ids.map((id) => ({ id, platform: id, name: id, sure: "said" as const, why: "", systems })), shelf, false).find((x) => (x.effect !== "read") === wants) ?? byWords(s, ids, wants);
    if (!a) { if (!wants && !r.works.length) return false; t.says.push(`I find nothing in ${all(ids.map((id) => platformName(shelf, id)), "or")} that does that. The search on the actions page looks through every call`); t.open = { step: "actions" }; return true; }
    const have = b.tools.some((y) => callOf(y) === a.call), does = lead(a.says);
    t.says.push(have ? `Yes, it does that now, in ${platformName(shelf, a.platform)}` : `Not yet, but ${platformName(shelf, a.platform)} allows it: ${does}. Say “also ${does} in ${platformName(shelf, a.platform)}” to add it`); return true;
  }
  /** A call whose own title holds every word that was used, but for the system's name. */
  function byWords(s: string, ids: string[], writes: boolean): { call: string; platform: string; effect: Effect; says: string } | undefined {
    const names_ = ids.flatMap((id) => telling(`${platformName(shelf, id)} ${spaced(id)}`)), words = telling(s.replace(/\b(can|could|will|would|does|do|it|also|and|please|add|able to|possible to|somebody|someone|new)\b/gi, " ")).filter((w) => !names_.includes(w));
    if (!words.length) return undefined;
    const root = (w: string) => w.replace(/(ies|y|es|s|ing|ed|e)$/, "");
    const h = shelf.find(words.join(" "), { platforms: ids, effects: writes ? (Object.keys(VERB) as Effect[]).filter((e) => e !== "read") : ["read"], limit: 12 }).filter((x) => { const have = telling(spaced(`${x.title} ${x.id}`)).map(root); return words.every((w) => have.includes(root(w))); }).sort((x, y) => x.title.length - y.title.length)[0];
    const op = h && shelf.get(h.id); return op ? { call: op.id, platform: op.id.split(".")[0]!, effect: op.effect, says: cap(op.title.replace(/\.$/, "")) } : undefined;
  }
  function sums(): string {
    const b = whole(t.b), effects = uniq(b.tools.flatMap((y) => { const c = callOf(y); return c ? [shelf.get(c)?.effect ?? "read"] : []; })) as Effect[], timed = b.starts.find((x) => x.on === "schedule");
    return b.tools.length ? `It can ${all(effects.map((e) => VERB[e]))} in ${all(b.platforms.map((p) => platformName(shelf, p.id)))}${timed && "cron" in timed ? `, ${lead(sayCron(timed.cron))}` : ""}${b.fronts.length ? `. People reach it by ${all(b.fronts.map((f) => frontFace(f.id)?.name ?? f.id))}` : ""}` : "It has no actions yet, so it can do nothing";
  }

  function finish(): Reply {
    const next = t.undo ? undefined : stand().next, shown = t.done.map((d) => d.did).filter((d) => d && !t.says.some((s) => s.startsWith(d))), said = [...t.says];
    if (shown.length && !said.some((s) => /settled, each/.test(s))) said.unshift(shown.length > 2 ? `${shown.slice(0, 2).join(". ")}, and ${plural(shown.length - 2, "more change")}` : shown.join(". "));
    const missed = t.missed.length;
    if (missed) said.push(said.length ? `I did not follow “${cut(t.missed[0]!.replace(/[.!]$/, ""), 60)}”${missed > 1 ? ` and ${plural(missed - 1, "more sentence")}` : ""}` : `I cannot tell what to change from that, so nothing was changed. Name a system, a time, a rule or something it should do. To have it told to the model as it stands, begin with “tell it:”`);
    const patch = t.done.length ? (between(seen.blueprint, t.b) as Record<string, unknown>) : undefined;
    return { says: said.map((s) => (/[.?!”]$/.test(s) ? s : `${s}.`)).join(" ") || (next ? "Nothing changed." : "Nothing is left to decide."), done: t.done, ...(patch && Object.keys(patch).length ? { patch } : {}), ...(next ? { next } : {}), understood: !missed, ...(t.open ? { open: t.open } : {}), ...(t.undo ? { undo: true as const } : {}) };
  }
}
const line = (instructions: string, s: string) => (instructions.includes(s.replace(/[.]$/, "")) ? instructions : `${instructions.trimEnd()}\n- ${cap(s.trim().replace(/^(please|also|and)\s+/i, "").replace(/([^.!?])$/, "$1."))}\n`);
const pickLabel = (a: Ask) => { const v = a.pick!.value, list = Array.isArray(v) ? v : [v]; return all(list.map((x) => a.choices?.find((c) => c.id === x)?.label ?? String(x === true ? "yes" : x))); };
