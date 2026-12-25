// What a vendor calls the thing somebody spoke of: "when a deal is won" is deal.propertyChange at one, and nothing at another.
// An agent told to start on a name its platform does not send would never start, so a name is taken from the vendor's own list.
import type { Shelf } from "../blueprint/shelf.ts";
import type { PlatformEvent } from "../catalogue/types.ts";
import { slug } from "./words.ts";

/** Empty: the vendor's events were not found, which is not that it has none. */
export const eventsOf = (shelf: Shelf, platform: string): PlatformEvent[] => (shelf as Shelf & { events?(platform: string): PlatformEvent[] }).events?.(platform) ?? [];

/** The words vendors use for what people say happened, best first. */
const SENT: Record<string, RegExp[]> = {
  created: [/\b(create[ds]?|creation|opened|received|submitted|placed|added|new|triggered|incoming|scheduled|booked|started)\b/], signed: [/\b(signed|completed?)\b/], paid: [/\b(paid|succeeded|settled|captured|completed?)\b/],
  cancelled: [/\b(cancel(?:l?ed|lation|s)?)\b/, /\b(voided|deleted?|deletion)\b/], failed: [/\b(failed|failure|bounced|declined|errored)\b/], approved: [/\b(approved?|accepted)\b/],
  closed: [/\b(closed?|resolved?|completed?|finished|ended|solved)\b/], due: [/\b(overdue|due|expired?|expiring|past)\b/], left: [/\b(terminated|deleted?|deletion|removed|left)\b/], updated: [/\b(updated?|edited|changed?|change|modified)\b/],
};
/** Where the vendor has no event of its own for it, but tells of every change, and the agent looks what changed. */
const CHANGED = /\b(updated?|edited|changed?|change|modified)\b/, ALSO: Record<string, string[]> = { bill: ["invoice"], payment: ["payment intent", "charge", "invoice payment"], card: ["charge"], refund: ["charge refund", "refund"], sale: ["order", "deal"], order: ["orders"], booking: ["appointment", "booking", "invitee"], bug: ["issue"], task: ["issue", "task"], case: ["ticket", "case"], enquiry: ["contact", "lead"], lead: ["lead", "contact"], customer: ["customer", "contact"], call: ["call"] };
const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), one = (s: string) => s.replace(/ies$/, "y").replace(/([^s])s$/, "$1");

/** The event of this platform that tells of a thing: `record` "order", `did` "cancelled". Undefined where its list has none. */
export function eventFor(events: PlatformEvent[], record: string, did: string): { event: PlatformEvent; /** It tells of more than was asked. */ wider?: true } | undefined {
  // "Won" or "shipped": the vendor's word is looked for as it was said.
  const sent = SENT[did] ?? [new RegExp(`\\b${did.replace(/(?:ed|en|d)$/, "")}\\w*`)];
  const names = [record, ...(ALSO[record] ?? [])].map((r) => one(words(r))), says = (e: PlatformEvent) => `${words(e.id)} ${words(e.says)}`;
  // "A customer is created" is about customers; "A customer tag is added" is not.
  for (const name of names) {
    const about = events.filter((e) => e.record && one(words(e.record)) === name); if (!about.length) continue;
    for (const re of sent) { const hit = about.filter((e) => re.test(says(e))).sort((a, b) => a.says.length - b.says.length || a.id.length - b.id.length)[0]; if (hit) return { event: hit }; }
    // "An order payment failed", said of the order.
    const near = events.find((e) => e.record && one(words(e.record)).startsWith(`${name} `) && did !== "created" && did !== "updated" && sent.some((re) => re.test(says(e)))); if (near) return { event: near };
    if (did !== "created") { const any = about.find((e) => CHANGED.test(says(e))) ?? events.find((e) => e.record && one(words(e.record)) === `${name} property` && CHANGED.test(says(e))); if (any) return { event: any, wider: true }; }
  }
  return undefined;
}
/** The name such an event would have where the vendor's own list was not found. */
export const eventName = (record: string, did: string) => `${slug(record) || "record"}.${did}`;
