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
const SIGN = /(api|access|ssh|gpg|deploy|signing|encryption|private|public|service|license|secret|account)-?keys?$|^keys?$|role-?assignment|service-?(principal|account)|access-?(polic|level|right|token|grant|control|request)|sharing|app-?role|(user|group|team|org|workspace|space|project)-?(member|role|permission|access|owner)|oauth/;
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

  if (read) {
    // GET is a promise not to change anything. A few vendors break it, and say so in the last word.
    if (!SENDS.has(verb) && !DELETES.has(verb) && !PAYS.has(verb) && !/^(create|update|set|cancel|approve|revoke|disable|enable|reset)$/.test(verb)) return "read";
  }
  // Search, lookups and dry runs sent as POST. "Mark as read" and "check in" are not among them.
  if (d.method !== "DELETE" && READS.has(verb) && !/^(check-?(in|out)|read-?(all|state)|post-)/.test(n.action) && !(verb === "read" && d.method === "PUT") && !(verb === "scan" && d.protocol === "rest") && !(verb === "verify" && /^(create|post)/i.test(d.name)) && !/-(run|start|execute|trigger)$/.test(n.action) && !(d.method !== "GET" && /^(create|add|update|delete|start|run)[A-Z_\- ]/.test(d.name.replace(/^.*[/.]/, "")) && !/^run\w*(query|search)$/i.test(d.name.replace(/^.*[/.]/, "")) && !/^(create|run|start)[-_ ]?(search|query|lookup|report|preview|estimate|calculation|validation)([-_ ]?(request|quer(y|ies)))?s?$/i.test(d.name.replace(/^.*[/.]/, "")))) return "read";
  if (d.method === "POST" && n.action === "create" && /^(search|query|lookup|find|preview|estimate)$/.test(singular(last)) && !/^creates? (an? )?(new )?([\w-]+ )?(index|database|service|instance)\b/i.test(d.note || d.summary)) return "read";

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
  // What goes to somebody goes to them, whatever is in it.
  if (/^(send|resend|deliver|redeliver|email)$/.test(verb) && !/^(send|resend)-?(event|batch|data|metric)s?$/.test(n.action)) return "send";
  if (/^(authorize|capture)$/.test(verb) && /^(order|payment|charge)s?$/.test(last) && money) return "money";
  if (plainly && /^(re)?sends? (an? |the |out )?([\w-]+ ){0,4}(message|e?mail|sms|invitation|invite|notification|reminder|fax|reply|connection request|newsletter)\b/i.test(d.summary)) return "send";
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

/** Words that go by the name of a right and give nobody one. */
const NO_KEY = /(rate-?card|crew|job|contact|billing|payment|resource-?planning)-?roles?$|(payment|card|device|push|design|fcm|apns|registration|page|sync|continuation)-?tokens?$|(^|-)(e|direct)?-?mail-?password$/;
/** A policy or a session is about access only by its first word, or where the whole platform is. */
const POLICY = /(iam|access|user|role|auth|authorization|authentication|bucket|resource|key|security|password|org|organization|scp|sign-?in|login|conditional|session|mfa|trust)-?polic(y|ies)$|(user|login|auth|sso|admin|web|sign-?in|impersonation|console)-?sessions?$/;
const GATE = /(^|-)(credentials?|sip-?credentials|client-?certs?|client-?certificates?|private-?keys?)$|(regenerate|rotate|reset|roll|revoke|create|generate)-(\w+-)*(keys?|secrets?|tokens?|passwords?)$/;
const TRIP = /^(bookings?|itinerar(y|ies)|reservations?|flight-?orders?|hotel-?orders?|hotel-?bookings?|transfer-?orders?)$/;

const lemma = (w: string, among: Set<string>): string | undefined => [w, w.replace(/s$/, ""), w.replace(/es$/, ""), w.replace(/ies$/, "y"), w.replace(/ing$/, ""), w.replace(/ing$/, "e")].find((x) => among.has(x));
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
