// What a call does to the platform's records, by rule. When in doubt it is not a read.
import { singular, words } from "../src/catalogue/words.ts";
import type { Category, Effect } from "../src/catalogue/types.ts";
import type { Draft } from "./read/kit.ts";
import type { Named } from "./name.ts";

const set = (s: string) => new Set(s.split(" "));
const READS = set("get list search query find read lookup count preview validate check calculate estimate describe fetch retrieve compare evaluate view select introspect verify quote simulate scan");
const SENDS = set("send resend email publish reply forward broadcast notify remind invite dispatch deliver post respond redeliver");
const SENT = set("message mail email sms mms fax invitation notification reply broadcast announcement");
const PAYS = set("pay refund charge capture disburse withdraw payout transfer settle");
const PAID = set("payment refund payout disbursement withdrawal charge payrun remittance");
/** Said of a payment, these move it. */
const MOVES = set("create submit confirm approve execute release finalize process run send start complete issue make schedule authorize insert add post initiate upsert import");
const UNPAID = /payment-?(method|term|option|link|type|profile|setting|request|term|instrument|source|gateway|schedule|configuration|domain|token|reason|code|format|status)|charge-?(type|code|rule)|(service|shipping|delivery|tax|carrier)-?charge/;
const KEYS = set("permission role token credential credentials password secret mfa factor passkey grant acl collaborator sso membership entitlement authorization impersonation login logout session scim policy privilege apikey accesskey otp delegate");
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
  if (d.method !== "DELETE" && READS.has(verb) && !/^(check-?(in|out)|read-?(all|state)|post-)/.test(n.action) && !(verb === "read" && d.method === "PUT") && !(verb === "scan" && d.protocol === "rest") && !(verb === "verify" && /^(create|post)/i.test(d.name))) return "read";
  if (d.method === "POST" && n.action === "create" && /^(search|query|lookup|find|preview|estimate)$/.test(singular(last))) return "read";

  const money = category === "Payments and banking" || category === "Finance and ERP" || category === "HR and payroll" || category === "Commerce" || category === "Travel and expenses";
  const wire = [...n.nouns, n.action].join("-");
  if (d.method !== "DELETE" && !DELETES.has(verb)) {
    if (/pay-?roll|pay-?run/.test(wire) && /^(run|submit|process|approve|pay|complete|finalize|post|calculate-and)/.test(n.action)) return "money";
    if (PAYS.has(verb) && !UNPAID.test(wire) && (verb !== "transfer" || money) && (verb !== "charge" || money) && (verb !== "capture" || money) && (verb !== "settle" || money)) return "money";
    if (!UNPAID.test(last) && (heads.some((h) => PAID.has(h)) || (money && heads.includes("transfer"))) && MOVES.has(verb)) return "money";
    if (extra.some((x) => PAID.has(x)) && MOVES.has(verb) && !UNPAID.test(n.action)) return "money";
  }
  if (heads.some((h) => KEYS.has(h)) || SIGN.test(last) || extra.some((x) => KEYS.has(x)) || /^(grant|revoke|login|logout|impersonate|authorize|authenticate|share|unshare)$/.test(verb) && !money) return "access";
  if (heads.includes("user") && USER.has(verb)) return "access";
  if (d.method === "DELETE" || DELETES.has(verb)) return "delete";
  if (SENDS.has(verb) && !(verb === "post" && money)) return "send";
  if (heads.some((h) => SENT.has(h)) && /^(create|add|submit|insert|new|start|schedule|run)$/.test(verb)) return "send";
  if (extra.some((x) => SENT.has(x)) && /^(send|create|post)$/.test(verb)) return "send";
  if (CREATES.has(verb)) return "create";
  return "change";
}

/** Every word that bears on a call, for the search. */
export const said = (d: Draft) => [...new Set(words(`${d.name} ${d.path}`))];
