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
const DONE: Record<string, string> = Object.fromEntries("create:created creation:created add:added update:updated edit:edited change:changed modify:changed modified:changed delete:deleted deletion:deleted remove:removed cancel:cancelled canceled:cancelled submit:submitted hire:hired approve:approved reject:rejected complete:completed completion:completed close:closed open:opened archive:archived unarchive:unarchived restore:restored assign:assigned unassign:unassigned publish:published unpublish:unpublished activate:activated activation:activated deactivate:deactivated enable:enabled disable:disabled merge:merged start:started stop:stopped expire:expired fail:failed failure:failed receive:received capture:captured refund:refunded pay:paid sign:signed send:sent resend:resent finish:finished move:moved void:voided connect:connected disconnect:disconnected install:installed uninstall:uninstalled register:registered upload:uploaded download:downloaded share:shared lock:locked unlock:unlocked schedule:scheduled fulfill:fulfilled accept:accepted decline:declined verify:verified redact:redacted reopen:reopened renew:renewed pause:paused resume:resumed".split(" ").map((p) => p.split(":")));
const IRREGULAR = /^(sent|paid|unpaid|won|lost|made|begun|held|read|unread|bought|sold|met|left|taken|given|written|hidden|withdrawn|resent|drawn|shown|found|built|overdue|due|ready)$/;
const PART = (w: string) => DONE[w] ?? (IRREGULAR.test(w) || (/[^aeiou]?[a-z]{2}ed$/.test(w) && !/^(need|feed|seed|speed|embed|bed|shed|breed)$/.test(w)) ? w : undefined);
/** Done by itself, not to it: "A payment failed", "A subscription expired". */
const ITSELF = /^(failed|expired|started|finished|ended|succeeded|bounced|left|joined|logged|occurred|begun|stopped|arrived|departed|returned|resumed|churned|matured|settled|responded|replied|clicked|visited|changed)$/;
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const an = (s: string) => (/^(a[bcdfgilmnpqrstuvwx]|e(?!u)|i|o(?!ne)|u(?!ni|s[aei]|r[il]|tm))/i.test(s) ? "An" : "A");

export function inWords(id: string): { says: string; record?: string } {
  const bare = id.replace(/^[a-z]+(\.[a-z]+)+\.webhooks\./, "").replace(/^(jira|com):/, "").replace(/^com\.[a-z]+\./, "").replace(/[._](v?\d+)$/, "");
  const all = words(bare.replace(/[:/.]/g, " ")).filter((w) => !/^(events?|webhooks?|type)$/.test(w)), said = all.map((w) => w.toLowerCase()).filter((w, i) => w !== all[i - 1]);
  if (!said.length) return { says: upper(id) };
  const say = (noun: string[], did: string, more: string[] = []) => {
    // "orders" is "An order"; "order status" stays as it is.
    const thing = [...noun.slice(0, -1), singular(noun.at(-1)!)].join(" "), mass = /^(status|stock|inventory|data|settings|information|payroll|balance|metadata)$/.test(thing);
    return { says: `${mass ? "The" : an(thing)} ${thing} ${ITSELF.test(did) ? did : /^(overdue|due|ready)$/.test(did) ? `is ${did}` : `is ${did}`}${more.length ? `: ${more.join(" ")}` : ""}`, record: thing };
  };
  const last = said.at(-1)!, end = PART(last);
  if (end && said.length > 1) return say(said.slice(0, -1).filter((w) => w !== "is" && w !== "was" && w !== "has" && w !== "been"), end);
  // NEW_TASK, DELETE_ACCOUNT, new-invoice.
  const first = said[0] === "new" ? "created" : DONE[said[0]!];
  if (first && said.length > 1) return say(said.slice(1), first);
  // order.updated.status
  const at = said.findIndex((w, i) => i > 0 && !DONE[w] && !!PART(w));
  if (at > 0) return say(said.slice(0, at), PART(said[at]!)!, said.slice(at + 1));
  return { says: upper(said.join(" ")) };
}
