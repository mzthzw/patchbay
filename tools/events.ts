// The events each platform tells about, for `catalogue/data`: from the vendor's own list where the file has one, and
// from the choices of the field that says what to be told about, on the call that asks for it. Said in our own words.
import type { PlatformEvent } from "../src/catalogue/types.ts";
import { singular, words } from "../src/catalogue/words.ts";
import type { Draft, Reading, Stored } from "./read/kit.ts";
import type { Named } from "./name.ts";

const HOOK = /(^|-)(web-?)?hooks?($|-)|(event|webhook|notification)-?(subscriptions?|endpoints?|destinations?)$|^subscriptions?$/;
/** "enabled_events", "event_types", "topic", "triggers", "webhookSubscriptionEvents": nothing but words that say "which events". */
const ASKS = /^((enabled|subscribed|selected|webhook|hook|subscription|notification|trigger|events?|topics?|triggers|types?|names?|categor(y|ies))-?)+$/, MUST = /event|topic|trigger/;
/** In a call that makes a webhook these will do as well. */
const HOOKS_OWN = /^(webhook-?type|subscriptions|subscription-?types)$/;
const NOT = /^(\*|all|any|none|unknown|ping|test|default|.*unspecified|invalid|other)$/i;

export function eventsOf(list: { reading: Reading; entries: { draft: Draft; named: Named }[] }[]): PlatformEvent[] {
  const ids = new Set<string>();
  for (const { reading, entries } of list) {
    for (const e of reading.events ?? []) ids.add(e);
    const open = (s: Stored | undefined): Stored | undefined => { for (let i = 0; i < 6 && s?.ref !== undefined; i++) s = reading.shapes[s.ref]; return s; };
    for (const { draft: d, named: n } of entries) {
      if (d.method === "GET" || d.method === "DELETE" || d.effect === "read") continue;
      const last = n.nouns.at(-1) ?? "", whole = [last, n.action].join("-"), own = /hook/.test(whole);
      if (!HOOK.test(last) && !/(^|-)(web-?)?hook($|-)/.test(n.action) && !/^webhook-/.test(whole)) continue;
      if (!/^(create|add|update|replace|register|subscribe|set|upsert|run|webhook)/.test(n.action)) continue;
      const seen = new Set<unknown>();
      const walk = (raw: Stored | undefined, name: string, deep: number) => {
        const s = open(raw), item = s?.items ? open(s.items) : undefined, at = words(name).join("-");
        if (!s || seen.has(s)) return;
        const choices = s.all ?? s.choices ?? item?.all ?? item?.choices;
        if (choices && choices.length > 1 && name && ((ASKS.test(at) && MUST.test(at)) || (own && HOOKS_OWN.test(at)))) for (const c of choices) if (!NOT.test(c)) ids.add(c);
        seen.add(s);
        if (deep > 0) for (const [k, f] of Object.entries(s.fields ?? item?.fields ?? {})) walk(f, k, deep - 1);
      };
      walk(d.body, "", 4);
    }
  }
  // Where the vendor writes a name two ways, the file's own list comes first.
  return [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map((id) => { const { says, record } = inWords(id); return { id, says, ...(record ? { record } : {}) }; });
}

/** What was done, by the word a vendor uses for it. */
const DONE: Record<string, string> = Object.fromEntries("create:created creation:created unskip:unskipped skip:skipped load:loaded unload:unloaded add:added update:updated edit:edited change:changed modify:changed modified:changed delete:deleted deletion:deleted remove:removed cancel:cancelled canceled:cancelled submit:submitted hire:hired approve:approved reject:rejected complete:completed completion:completed close:closed open:opened archive:archived unarchive:unarchived restore:restored assign:assigned unassign:unassigned publish:published unpublish:unpublished activate:activated activation:activated deactivate:deactivated enable:enabled disable:disabled merge:merged start:started stop:stopped expire:expired fail:failed failure:failed receive:received capture:captured refund:refunded pay:paid sign:signed send:sent resend:resent finish:finished move:moved void:voided connect:connected disconnect:disconnected install:installed uninstall:uninstalled register:registered upload:uploaded download:downloaded share:shared lock:locked unlock:unlocked schedule:scheduled fulfill:fulfilled accept:accepted decline:declined verify:verified redact:redacted reopen:reopened renew:renewed pause:paused resume:resumed".split(" ").map((p) => p.split(":")));
const IRREGULAR = /^(sent|paid|unpaid|won|lost|made|begun|held|read|unread|bought|sold|met|left|taken|given|written|hidden|withdrawn|resent|drawn|shown|found|built|overdue|due|ready)$/;
const PART = (w: string) => DONE[w] ?? (IRREGULAR.test(w) || (/[^aeiou]?[a-z]{2}ed$/.test(w) && !/^(need|feed|seed|speed|embed|bed|shed|breed)$/.test(w)) ? w : undefined);
/** Done by itself, not to it: "A payment failed", "A subscription expired". */
const ITSELF = /^(failed|expired|started|finished|ended|succeeded|bounced|left|joined|logged|occurred|begun|stopped|arrived|departed|returned|resumed|churned|matured|settled|responded|replied|clicked|visited|changed)$/;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const an = (s: string) => (/^(a[bcdfgilmnpqrstuvwx]|e(?!u)|i|o(?!ne)|u(?!ni|s[aei]|r[il]|tm))/i.test(s) ? "An" : "A");

/** How a thing stands, where nothing was done to it: "A refund is pending". */
const STANDS = /^(pending|active|inactive|done|incoming|approaching|expiring|retrying|processing|upcoming|awaiting|ending|starting|overdue|due|ready|available|unavailable|successful|invalid|low|high|delinquent)$/;
/** "partially_booked", "auto_approved": how it was done. */
const HOW = /^(partially|fully|partly|auto|automatically|manually|successfully|almost|not|first|now|already|temporarily|permanently)$/;
const MASS = /^(status|stock|inventory|data|settings|information|payroll|balance|metadata|money|media|content|feedback|availability|access)$/;

/** Names that no rule reads rightly. */
const SAID: Record<string, { says: string; record: string }> = {
  "zen:event-type:access_log.created": { says: "Somebody's access is logged", record: "access log" },
  "zen:event-type:agent.channel_created": { says: "An agent is given a channel", record: "agent" },
  "zen:event-type:agent.channel_deleted": { says: "A channel is taken from an agent", record: "agent" },
  "zen:event-type:omnichannel_config.omnichannel_routing_feature_changed": { says: "Omnichannel routing is turned on or off", record: "omnichannel routing" },
  "zen:event-type:ticket.attachment_linked_to_comment": { says: "An attachment is linked to a ticket's comment", record: "ticket attachment" },
  "zen:event-type:ticket.attachment_redacted_from_comment": { says: "An attachment is redacted from a ticket's comment", record: "ticket attachment" },
  "zen:event-type:ticket.comment_made_private": { says: "A ticket comment is made private", record: "ticket comment" },
  "zen:event-type:ticket.marked_as_spam": { says: "A ticket is marked as spam", record: "ticket" },
  "zen:event-type:ticket.soft_deleted": { says: "A ticket is deleted, and can still be brought back", record: "ticket" },
  "zen:event-type:ticket.task_due_at_changed": { says: "The due date of a ticket changed", record: "ticket" },
  "zen:event-type:ticket.type_changed": { says: "The type of a ticket changed", record: "ticket" },
  "zen:event-type:user.active_changed": { says: "A user is made active or inactive", record: "user" },
  "zen:event-type:user.suspended_changed": { says: "A user is suspended, or no longer so", record: "user" },
};

export function inWords(id: string): { says: string; record?: string } {
  if (SAID[id]) return SAID[id];
  // Figures, not things that happen: "messaging_live_metrics.average_handle_time_all".
  const figure = /^zen:event-type:messaging_live_metrics\.(\w+)$/.exec(id)?.[1];
  if (figure) return { says: `Live messaging figure: ${figure.replace(/_all$/, "_over_all").replace(/_group$/, "_by_group").replace(/_via_type$/, "_by_channel").replace(/_/g, " ")}`, record: "live messaging figure" };
  const bare = id.replace(/^zen:event-type:/, "").replace(/^[a-z]+(\.[a-z]+)+\.webhooks\./, "").replace(/^(jira|com):/, "").replace(/^com\.[a-z]+\./, "").replace(/[._](v?\d+)$/, "");
  const split = (keep: boolean) => bare.split(/[:/.]+/).map((g) => words(g).map((w) => w.toLowerCase()).filter((w) => keep || !/^(events?|webhooks?|type)$/.test(w))).filter((g) => g.length);
  // "event.updated" and "webhook_failed" are about nothing else.
  let groups = split(false);
  if (groups.flat().every((w) => PART(w) || HOW.test(w))) groups = split(true);
  // What stands before a dot is one thing: "users.invite_accepted" is of a user.
  const said = groups.flatMap((g, i) => (i < groups.length - 1 && !PART(g.at(-1)!) && !g.includes("with") ? [...g.slice(0, -1), singular(g.at(-1)!)] : g)).filter((w, i, all) => w !== all[i - 1] && !(i > 0 && singular(w) === all[i - 1] && i < all.length - 1));
  if (!said.length) return { says: upper(id) };
  const say = (noun: string[], did: string, more: string[] = []) => {
    const how: string[] = [];
    while (noun.length > 1 && HOW.test(noun.at(-1)!)) how.unshift(noun.pop()!.replace(/^auto$/, "automatically"));
    // "orders" is "An order"; "order status" and "employee with fields" stay as they are.
    const thing = noun.includes("with") ? noun.join(" ") : [...noun.slice(0, -1), singular(noun.at(-1)!)].join(" "), last = noun.at(-1)!;
    const of = groups.length > 1 ? groups.at(-1)!.filter((w) => !PART(w) && !HOW.test(w)) : [];
    const more1 = !more.length ? "" : /^(in|out|to|from|off|on|by|for|with)$/.test(more[0]!) || STANDS.test(did) ? ` ${more.join(" ")}` : /^(awaiting|pending)$/.test(more[0]!) ? `, ${more.join(" ")}` : `: ${more.join(" ")}`;
    const done = `${how.length ? `${how.join(" ")} ` : ""}${did}${more1}`;
    // "person.groups_updated": several things of one.
    if (of.length === 1 && of[0] === last && singular(last) !== last && !MASS.test(last) && noun.length > 1) { const one = noun.slice(0, -1).join(" "); return { says: `The ${last} of ${an(one).toLowerCase()} ${one} ${ITSELF.test(did) ? done : `are ${done}`}`, record: thing }; }
    return { says: `${MASS.test(singular(last)) || MASS.test(last) ? "The" : an(thing)} ${thing} ${ITSELF.test(did) ? done : `is ${done}`}`, record: thing };
  };
  const last = said.at(-1)!, end = PART(last);
  if (end && said.length > 1) { const noun = said.slice(0, -1).filter((w) => !/^(is|was|has|been)$/.test(w)); if (noun.length) return say(noun, end); }
  const stands = said.findIndex((w, i) => i > 0 && STANDS.test(w) && !(w === "invalid" || w === "low" || w === "high" ? i < said.length - 1 : false));
  if (stands > 0 && !said.slice(1, stands).some((w) => PART(w)) && (stands === said.length - 1 || /^(approaching|awaiting)$/.test(said[stands]!))) return say(said.slice(0, stands), said[stands]!, said.slice(stands + 1));
  const needs = said.findIndex((w, i) => i > 0 && /^(requires|needs|exceeds|reaches)$/.test(w));
  if (needs > 0 && needs < said.length - 1) { const thing = said.slice(0, needs).join(" "); return { says: `${an(thing)} ${thing} ${said.slice(needs).join(" ")}`, record: thing }; }
  // NEW_TASK, DELETE_ACCOUNT, new-invoice.
  const first = said[0] === "new" ? "created" : DONE[said[0]!];
  if (first && said.length > 1) return say(said.slice(1), first);
  // order.updated.status
  const at = said.findIndex((w, i) => i > 0 && !DONE[w] && !!PART(w));
  if (at > 0) return say(said.slice(0, at), PART(said[at]!)!, said.slice(at + 1));
  // No word of doing: the thing, and what is told of it.
  if (groups.length > 1) { const tail = groups.at(-1)!.join(" "), thing = said.slice(0, said.length - groups.at(-1)!.length).join(" "); if (thing) return { says: `${upper(thing)}: ${tail}`, record: thing }; }
  return { says: upper(said.join(" ")) };
}
