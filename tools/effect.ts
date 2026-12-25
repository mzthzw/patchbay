// What a call does to the platform's records, by rule. When in doubt it is not a read.
import { singular, words } from "../src/catalogue/words.ts";
import type { Category, Effect } from "../src/catalogue/types.ts";
import type { Draft } from "./read/kit.ts";
import type { Named } from "./name.ts";

const set = (s: string) => new Set(s.split(" "));
/** What the vendor's own first sentence says is done, where the path does not. */
const LOOKS = set("get list return retrieve read search find fetch query lookup preview estimate calculate validate compare count evaluate assess show view display describe obtain"), OPENS = set("create add insert clone copy duplicate generate register import upload");
const CHANGES = set("disable enable update set unset reset bind unbind convert shut stop start restart pause resume run rerun trigger cancel close reopen open move rename assign unassign apply attach detach link unlink lock unlock mark acknowledge approve reject confirm complete finish activate deactivate archive unarchive restore sync synchronize refresh recalculate rescore modify change edit replace patch merge tag untag rebuild reboot resize migrate scale suspend void revert turn switch reorder pin unpin mute unmute hide unhide follow unfollow vote skip retry advance");
const WRITES = /\b(creat|updat|delet|remov|modif|chang|sav(e|ing)|stor(e|ing)|submit|send|sent|trigger|start|import|upload|regist|enabl|disabl|assign|add(s|ed|ing)?\b|set(s|ting)?\b)/i;
const READS = set("get list search query find read lookup count preview validate check calculate estimate describe fetch retrieve compare evaluate view select introspect verify quote simulate scan");
const SENDS = set("send resend email publish reply forward broadcast notify remind invite dispatch deliver post respond redeliver");
const SENT = set("message mail email sms mms fax invitation notification reply broadcast announcement");
const PAYS = set("pay refund charge capture disburse withdraw payout transfer settle");
const PAID = set("payment refund payout disbursement withdrawal charge payrun remittance");
/** Said of a payment, these move it. */
const MOVES = set("create submit confirm approve execute release finalize process run send start complete issue make schedule authorize insert add post initiate upsert import");
const UNPAID = /payment-?(method|term|option|link|type|profile|setting|request|term|instrument|source|gateway|schedule|configuration|domain|token|reason|code|format|status)|charge-?(type|code|rule)|(service|shipping|delivery|tax|carrier)-?charge/;
const KEYS = set("permission role token credential credentials password secret mfa factor passkey grant acl collaborator sso membership authorization impersonation login logout logon scim privilege apikey accesskey otp delegate");
const SIGN = /(api|access|hmac|ssh|gpg|deploy|signing|encryption|private|public|service|license|secret|account)-?keys?$|^keys?$|role-?assignment|service-?(principal|account)|access-?(polic|level|right|token|grant|control|request)|sharing|app-?role|(user|group|team|org|workspace|space|project)-?(member|role|permission|access|owner)|oauth/;
const USER = set("suspend unsuspend activate deactivate create delete remove disable enable invite lock unlock block unblock revoke reset provision reactivate add insert terminate offboard ban unban");
const DELETES = set("delete remove purge destroy erase discard undeploy deregister unregister uninstall drop clear trash");
const CREATES = set("create add insert new import upload copy clone generate duplicate submit register book order schedule start record request open launch provision enqueue ingest save install extract translate export fork");

export function effectOf(d: Draft, n: Named, category: Category): Effect {
  if (d.effect) return d.effect;
  const doing = n.action.split("-");
  const verb = doing[0]!;
  const read = d.protocol === "rest" ? d.method === "GET" : false;
  const last = n.nouns.at(-1) ?? "";
  const things = [last, ...(n.nouns.length > 1 && /^(batch|bulk|me)$/.test(last) ? [n.nouns.at(-2)!] : [])];
  const heads = things.flatMap((t) => [singular(t.split("-").at(-1)!), singular(t)]);
  const extra = doing.slice(1).map(singular);

  const said = deed(d);
  if (read) {
    // Some vendors change records with a GET, and say so both in the address and in words: GET /invoices/{n}/email.
    if (said) { const step = lastStep(d.path); return effectOf({ ...d, method: "POST" }, { ...n, action: SENT.has(step) || step === "einvoice" ? "send" : /^(cancel|convert|unban|trigger|change|disable|enable|send)-/.test(step) || KNOWN.has(step) ? step : said }, category); }
    // GET is a promise not to change anything. A few vendors break it, and say so in the last word.
    if (!SENDS.has(verb) && !DELETES.has(verb) && !PAYS.has(verb) && !/^(create|update|set|cancel|approve|revoke|disable|enable|reset)$/.test(verb)) return "read";
  }
  // Search, lookups and dry runs sent as POST. "Mark as read" and "check in" are not among them.
  if (d.method !== "DELETE" && !said && READS.has(verb) && !/^(check-?(in|out)|read-?(all|state)|post-)/.test(n.action) && !(verb === "read" && d.method === "PUT") && !(verb === "scan" && d.protocol === "rest") && !(verb === "verify" && /^(create|post)/i.test(d.name)) && !/-(run|start|execute|trigger)$/.test(n.action) && !(d.method !== "GET" && /^(create|add|update|delete|start|run)[A-Z_\- ]/.test(d.name.replace(/^.*[/.]/, "")) && !/^run\w*(query|search)$/i.test(d.name.replace(/^.*[/.]/, "")) && !/^(create|run|start)[-_ ]?(search|query|lookup|report|preview|estimate|calculation|validation)([-_ ]?(request|quer(y|ies)))?s?$/i.test(d.name.replace(/^.*[/.]/, "")))) return "read";
  if (d.method === "POST" && !said && n.action === "create" && /^(search|query|lookup|find|preview|estimate)$/.test(singular(last)) && !/^creates? (an? )?(new )?([\w-]+ )?(index|database|service|instance)\b/i.test(d.note || d.summary)) return "read";

  // The address ends in "list" or "query", which is a thing here and not what is done.
  if (said && READS.has(verb)) return effectOf(d, { ...n, action: said, nouns: /^(list|read|search|query|lookup|preview)$/.test(n.action) ? n.nouns : [...n.nouns, verb] }, category);

  const money = category === "Payments and banking" || category === "Finance and ERP" || category === "HR and payroll" || category === "Commerce" || category === "Travel and expenses";
  const wire = [...n.nouns, n.action].join("-");
  // Where the path names no deed, or only the plain one of its method, the vendor's own sentence says what it is.
  const plainly = /^(create|update|replace|invoke|post|call|run|process|execute|submit)$/.test(n.action), text = `${sentence(d.summary)}. ${sentence(d.note)}`;
  const does = leading(d.summary) ?? leading(d.note);
  const named = lemma(words(d.name.replace(/^.*[/.]/, "").replace(/^(post|put|patch|get|delete)[-_/ ]/i, ""))[0] ?? "", KNOWN);
  if (/\bdrafts?\b/i.test(text) && !/\bsends?\b.{0,30}\bdraft/i.test(text) && heads.some((h) => SENT.has(h)) && /^(create|create-reply(-all)?|create-forward)$/.test(n.action)) return "create";
  const guarded = heads.some((h) => KEYS.has(h)) || GATE.test(last), testing = /^(test|check|validate|verify|list|get|search|find|preview)(-|$)/.test(n.action);
  if (d.method === "POST" && does && LOOKS.has(does) && !WRITES.test(text) && !/\b(write|post|crop|put|enqueue|copies|clear|configure)\b/i.test(text) && !(guarded && !testing) && !(named && !LOOKS.has(named)) && (plainly || !KNOWN.has(verb)) && !/^(run|execute|submit)$/.test(n.action)) return "read";
  if (d.method !== "DELETE" && !DELETES.has(verb)) {
    if (/pay-?roll|pay-?run/.test(wire) && /^(run|submit|process|approve|pay|complete|finalize|post|calculate-and)/.test(n.action)) return "money";
    if (PAYS.has(verb) && !UNPAID.test(wire) && (verb !== "transfer" || money) && (verb !== "charge" || money) && (verb !== "capture" || money) && (verb !== "settle" || money)) return "money";
    // A payment begun or taken further, and a trip that is booked.
    if (/^payment-?(session|intent|attempt|order)s?$/.test(last) && /^(submit|confirm|capture|pay|complete|execute|process|authorize)/.test(n.action)) return "money";
    if (/^payment-?intents?$/.test(last) && n.action === "create") return "money";
    if (category === "Travel and expenses" && TRIP.test(last) && /^(create|book|confirm|commit)$/.test(verb)) return "money";
    if (!UNPAID.test(last) && (heads.some((h) => PAID.has(h)) || (money && heads.includes("transfer"))) && MOVES.has(verb)) return "money";
    if (extra.some((x) => PAID.has(x)) && MOVES.has(verb) && !UNPAID.test(n.action)) return "money";
  }
  // A payment tried again takes the money again.
  if (/^retry(-(payment|charge))?s?$/.test(n.action) && money && (/payment|charge/.test(n.action) || /^(payment|charge|invoice|subscription)s?$/.test(last) && !/generat|notif|webhook|event/i.test(text))) return "money";
  if (/^(fund|top-?up)$/.test(verb) && money) return "money";
  // What goes to somebody goes to them, whatever is in it.
  if (last === "send" && /^(create|update)$/.test(n.action)) return "send";
  if (/^(send|resend|deliver|redeliver|email)$/.test(verb) && !/^(send|resend)-?(event|batch|data|metric)s?$/.test(n.action)) return "send";
  if (/^(authorize|capture)$/.test(verb) && /^(order|payment|charge)s?$/.test(last) && money) return "money";
  if ((plainly || /^(test|start|push)(-|$)/.test(n.action)) && [d.summary, d.note].some((s) => /^(re)?sends? (an? |the |out |your )?([\w-]+ ){0,4}(messages?|e?mails?|sms|invitations?|invites?|notifications?|reminders?|fax|reply|connection request|newsletters?)\b/i.test(sentence(s)))) return "send";
  const scim = n.nouns.includes("scim") && heads.some((h) => h === "user" || h === "group"), gate = n.nouns.some((w) => /^(oauth2?|authn|auth)$/.test(w)) && !/^(thumbnail|logo|backtest|log|setting)s?$/.test(last) && /^(create|update|replace|logon|login|logout)$/.test(n.action);
  if (scim || gate || GATE.test(last) || GATE.test(n.action) || POLICY.test(last) || POLICY.test(n.nouns.slice(-2).join("-")) || /(^|-)(iam|access|bucket|role|resource|key)-polic(y|ies)$/.test(n.action) || (/polic(y|ies)$/.test(last) && (/^(attach|detach)/.test(n.action) || /\b(iam|permissions?|access control|privileges|service control)\b/i.test(text))) || (/^(add|remove)-(users?|members?)$/.test(n.action) && /(group|role|team)s?$/.test(last)) || (category === "Identity and security" && /^(polic(y|ies)|sessions?)$/.test(last)) || verb === "logon") return "access";
  if (!NO_KEY.test(last) && heads.some((h) => KEYS.has(h)) || SIGN.test(last) || extra.some((x) => KEYS.has(x)) || /^(grant|revoke|login|logout|impersonate|authorize|authenticate|share|unshare)$/.test(verb) && !money) return "access";
  if (heads.includes("user") && USER.has(verb)) return "access";
  if (d.method === "DELETE" || DELETES.has(verb) && !(/cache/.test(wire) && verb !== "delete") || (/-(delete|purge|erase|remove)$/.test(n.action) && !/^un/.test(n.action)) || (verb === "archive" && /recycling bin/i.test(`${d.summary} ${d.note}`)) || (plainly && does && DELETES.has(does) && !/cache/.test(wire) && !AGAIN(last) && !WRITES.test(text.replace(/\b(delet|remov)\w*/gi, "")))) return "delete";
  if (AGAIN(last) && n.action === "create") return "change";
  if (SENDS.has(verb) && !(verb === "post" && money) && !(verb === "publish" && /(app|repo|version|package|module|function|extension|theme|policy|flow|workflow|schema|form|page|table)s?$/.test(last))) return "send";
  if (heads.some((h) => SENT.has(h)) && /^(create|add|submit|insert|new|start|schedule|run)$/.test(verb)) return "send";
  if (extra.some((x) => SENT.has(x)) && /^(send|create|post)$/.test(verb)) return "send";
  if (n.action === "create" && /^invit(ation|e)s?$/.test(last)) return "send";
  // Done to a record that is there: /linodes/{id}/shutdown, /receipts/{id}/open.
  const there = /\}\/[^/{}]+$/.test(d.path) || (n.action !== "create" && /\/[^/{}]+\/\{[^{}]+\}$/.test(d.path));
  if (/^creates? (or|and) (update|replace)s?\b/i.test(d.summary || d.note)) return "change";
  if ((/^(open|start|launch|schedule|request)$/.test(verb) && (there || /-now$/.test(n.action)) && !(does && OPENS.has(does)))) return "change";
  if (n.action === "create" && does && CHANGES.has(does) && !(named && OPENS.has(named))) return "change";
  if (/^(update|replace)$/.test(n.action) && d.method === "PUT" && does && /^(clone|copy|duplicate)$/.test(does)) return "create";
  if (CREATES.has(verb)) return "create";
  return "change";
}

/** Deeds that leave something behind, beside those above. */
const DEEDS = new Set([...CHANGES, ...DELETES, ...SENDS, ..."create add insert save submit persist connect disconnect ban unban accept decline join leave invite unsubscribe opt block unblock revoke grant rotate schedule unschedule finalize flip complete upload import register clone copy duplicate initiate begin edit append".split(" ")].filter((w) => !/^(run|rerun|turn|scale|resume|notify|post|reply|respond|vote|open|switch|move)$/.test(w)));
/** Said with a word of doing, and yet nothing is left behind: "Create a search request", "Sends a GET request". */
const LOOKING = /^\w+ (a |an |the |your |new |second )*((http|get|post|api) )*(request|get|post)\b(?! (a|for a) (refund|payment|return))|^(enables?|allows?) .*\b(find|return|retriev\w*|get|view|list|search|fetch|preview|look ?up|specify)\b|^(converts?|register the operation to (get|list|find))\b|^(create|generate|submit|start|perform|send|trigger|initiate|enqueue|schedule|sync)s? [^.]{0,70}\b(search(es)?|quer(y|ies)|reports?|previews?|lookups?|estimates?|estimation|quotes?|calculations?|recommendations?|simulations?|validations?|comparisons?|forecasts?|analys[ie]s|inputs|ur[il]|link)\b|^e-?mail (verification|validation|address|routing|settings?)\b|^\w+( \w+)? (statistics|history|status)$|^accepts? (the same|an? (array|list))\b|^(send|submit|post)s? [^.]{0,40}\bquery\b|^confirms? (that\b|(the )?(funds|availability)\b)|^set (the )?(active|current)|^(add|use|apply) [^.]{0,40}\b(param|parameter|filter|header|field)s?\b/i;
const ONLY_LOOKS = new Set("query search preview validate calculate estimate simulate count lookup quote compare precheck".split(" "));
const LASTING = /\b(named|saved|persist|later use|query ?pack|webhook|test (event|notification)|definition)\b/i;

const lastStep = (path: string) => words((path.replace(/\/?\{[^{}]*\}\)?/g, "").replace(/[?].*$/, "").split(/[/:]/).filter(Boolean).at(-1) ?? "").replace(/\.\w+$/, "")).join("-");
/** What a call does by the vendor's own words, where its address or its method would have it a read. Undefined: nothing, as far as is said. */
function deed(d: Draft): string | undefined {
  if (d.protocol !== "rest" || d.method === "DELETE") return;
  const lead = (told: string): string | undefined => { const text = told.replace(/^use this (endpoint|method|api|call|request) to /i, ""); const w = lemma(/^[a-z]+/.exec(text.toLowerCase())?.[0] ?? "", ALL) ?? leading(text); return w && DEEDS.has(w) ? (LOOKING.test(sentence(text)) && !LASTING.test(sentence(text)) ? undefined : w) : w && LOOKS.has(w) && w !== "evaluate" && w !== "validate" ? "" : undefined; };
  const parts = d.name.split(/[/._]/).filter((x) => !/^(get|post|put|patch)?$/i.test(x) && !/^v?\d+$/.test(x));
  // Some tools name every POST "…_create": what stands before it says what is done, where that only looks.
  if (parts.length > 1 && /^(create|update|partial|partial_update)$/.test(parts.at(-1)!) && ONLY_LOOKS.has(singular(parts.at(-2)!.toLowerCase())) && !/viewset/i.test(d.note)) parts.pop();
  const name = words(parts.at(-1) ?? "").filter((w, i) => i || !/^(post|put|patch|do)$/.test(w)), word = lemma(name[0] ?? "", ALL);
  // "incident_tags" names things: the deed is said in the singular. A name that only repeats the title is no second word for it.
  const called = word && word !== name[0] && /s$/.test(name[0] ?? "") && DEEDS.has(word) ? undefined : word === "email" ? undefined : d.method === "GET" && word && DEEDS.has(word) && (d.name.trim() === d.summary.trim()) ? undefined : word;
  const title = lead(d.summary), note = lead(d.note);
  if (d.method === "GET") {
    const step = lastStep(d.path).split("-"), done = lemma(step[0] ?? "", ALL), at = step.length > 1 ? /^(create|delete|add|remove|ban|unban|disable|enable|cancel|send|activate|deactivate|approve|reject|trigger|revoke|convert)$/.test(step[0]!) && !/^(commands?|requests?|events?|histor(y|ies)|previews?|quer(y|ies))$/.test(step.at(-1)!) : !/^(set|share|issue|post|store|link|process|request|release|register|import|copy|report|update|complete|start|submit|pin|tag|open|close|merge|move|reply|remind|invite|schedule|block|respond|sync|join|edit|follow)$/.test(done ?? "");
    // The page to edit a record on, a feed that keeps a copy up to date, and a timetable only look.
    if ((called && LOOKS.has(called)) || step.join("") === "edit" || /^(change|advance|sending)-([a-z]+-)*(events|history|requests?|tasks?|payments|domains|ips)$/.test(step.join("-")) || step.at(-1) === "preview" || /^(sync|synchronize|schedule|follow)$/.test(title || note || "")) return;
    if (/^(e-?mail|einvoice|sms|fax)$/.test(step.join("")) && title && SENDS.has(title)) return "send";
    const witness = (done && DEEDS.has(done) ? done : undefined) ?? (called && DEEDS.has(called) ? called : undefined);
    // Two say so: the address or the call's name, and the vendor's words. Where there are no words, a plain address is enough.
    if (witness && (title || note) && title !== "") return title || note || undefined;
    return done && DEEDS.has(done) && at && title === undefined && !d.note && !LOOKING.test(d.summary) && !/^(update|set|sync|register)$/.test(done) && step.length < 4 && !/(ed|s)$/.test(step[0]!) ? done : undefined;
  }
  // "Delete batch check", which returns how it went.
  if (title && note === "" && /^(check|status|get|list)$/.test(lastStep(d.path).split("-")[0]!)) return;
  if (title) return title;
  if (title === "") return;
  if (called && LOOKS.has(called) && !/^(validate|evaluate|verify|preview)$/.test(called)) return;
  if (note) return note;
  if (d.method !== "POST" && !(called && DEEDS.has(called)) && (ONLY_LOOKS.has(lastStep(d.path).split("-")[0]!) || /^(get|find|check-for)-\w/.test(lastStep(d.path)))) return;
  if (d.method !== "POST" && note === undefined) return called && DEEDS.has(called) ? called : "update";
  // "Verify" with a code that was sent settles something; "verify an address" only looks.
  if (/^(verify|confirm)/.test(name.join(" ")) && /\b(otp|one-time|verification code|micro-?deposits?|registration|ownership|use code)\b/i.test(`${d.path} ${d.summary} ${d.note}`)) return "confirm";
  return called && DEEDS.has(called) && !LOOKING.test(name.join(" ")) && !/\b(search|query|report|preview|estimate|quote|calculat\w*|validat\w*|simulat\w*)\b/.test(name.join(" ")) ? called : undefined;
}

/** Words that go by the name of a right and give nobody one. */
const NO_KEY = /(rate-?card|crew|job|contact|billing|payment|resource-?planning)-?roles?$|(payment|card|device|push|design|fcm|apns|registration|page|sync|continuation)-?tokens?$|(^|-)(e|direct)?-?mail-?password$/;
/** A policy or a session is about access only by its first word, or where the whole platform is. */
const POLICY = /(iam|access|user|role|auth|authorization|authentication|bucket|resource|key|security|password|org|organization|scp|sign-?in|login|conditional|session|mfa|trust)-?polic(y|ies)$|(user|login|auth|sso|admin|web|sign-?in|impersonation|console)-?sessions?$/;
const GATE = /(^|-)(credentials?|sip-?credentials|client-?certs?|client-?certificates?|private-?keys?)$|(regenerate|rotate|reset|roll|revoke|create|generate)-(\w+-)*(keys?|secrets?|tokens?|passwords?|hmac)$/;
const TRIP = /^(bookings?|itinerar(y|ies)|reservations?|flight-?orders?|hotel-?orders?|hotel-?bookings?|transfer-?orders?)$/;

const lemma = (w: string, among: Set<string>): string | undefined => [w, w.replace(/s$/, ""), w.replace(/es$/, ""), w.replace(/ies$/, "y"), w.replace(/ing$/, ""), w.replace(/ing$/, "e")].find((x) => among.has(x));
const ALL = new Set([...LOOKS, ...OPENS, ...CHANGES, ...DELETES, ...SENDS, ...DEEDS]);
const KNOWN = new Set([...LOOKS, ...OPENS, ...CHANGES, ...DELETES, ...SENDS]);
/** The verb a sentence begins with, or the one after "This API is used to". */
function leading(text: string): string | undefined {
  const first = text.split(/(?<=[.!?])\s/)[0]!.toLowerCase();
  const own = lemma(/^[a-z]+/.exec(first)?.[0] ?? "", KNOWN);
  if (own) return own;
  const after = /^(?:this|use|the|an?|endpoint|api|allows?|lets?)\b.{0,60}?\b(?:to|lets you|allows you to|will)\s+([a-z]+)/.exec(first)?.[1];
  return after ? lemma(after, KNOWN) : undefined;
}
/** "unignore", "resync": a deed done again or undone, though it stands where a record would. */
const AGAIN = (w: string) => /^(un|re)/.test(w) && (CHANGES.has(w) || CHANGES.has(w.replace(/^(un|re)-?/, "")) || SENDS.has(w.replace(/^un-?/, "")) || w === "unignore");
const sentence = (s: string) => s.split(/(?<=[.!?])\s/)[0]!;

/** Every word that bears on a call, for the search. */
export const said = (d: Draft) => [...new Set(words(`${d.name} ${d.path}`))];
