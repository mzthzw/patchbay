// The words of the basic pages: verbs, things, days, amounts and names as somebody says them who has never seen the inside of
// one of these systems. What must not be said is kept here too, and held to by the tests.
import type { FrontId, HostId } from "../blueprint/types.ts";
import type { Act } from "./types.ts";

/** Words that belong to the inside. None may stand in a sentence, a label or a message of ours. */
export const INSIDE = "api apis endpoint endpoints webhook webhooks cron json yaml xml payload payloads schema schemas oauth token tokens scope scopes sql graphql mcp a2a url urls uri http https server servers parameter parameters param params boolean null undefined runtime deploy deployed deployment container containers kubernetes docker lambda serverless repo sdk cli config configuration configure instance instances tenant tenants blueprint blueprints patch metadata regex string strings integer array query queries prompt prompts model models llm inference latency polling poll async sync synced middleware backend frontend localhost env variable variables id ids uuid guid slug cta rest soap rpc auth authenticate authentication authorise authorisation authorization credential credentials crud upsert batch enum timeout retry retries".split(" ");
const INNER = new Set(INSIDE);
/** The inside words in a text of ours. Names of products and words people wrote are taken out before. */
export const technical = (s: string): string[] => [...new Set((s.toLowerCase().match(/[a-z\d]+/g) ?? []).filter((w) => INNER.has(w)).concat(/[a-z]_[a-z]|[a-z]\.[a-z]+\.[a-z]|[{}<>=]|[a-z][A-Z]/.exec(s.replace(/WhatsApp/g, ""))?.[0] ?? []))];

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const listed = (all: string[], and = "and") => all.length < 2 ? all[0] ?? "" : `${all.slice(0, -1).join(", ")} ${and} ${all.at(-1)}`;
export const uniq = <T>(all: T[]) => [...new Set(all)];
/** Names in capitals that stay so inside a sentence. */
const LOUD = new Set("VAT PO CV PDF HR GB UK US EU SMS ID IT PAYE P60 P45 RTI IBAN BACS SEPA GP NHS".split(" "));
/** "PurchaseOrder" and "purchase_order" as words, small but for names in capitals. */
export const human = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/[_\-./:]+/g, " ").replace(/\s+/g, " ").trim().split(" ").map((w) => LOUD.has(w.toUpperCase()) && w.toUpperCase() !== "US" && w.toUpperCase() !== "IT" ? w.toUpperCase() : w.toLowerCase()).join(" ");
/** The first letter small, where the word is not a name or "I". */
export const lead = (s: string) => /^[A-Z][a-z]*('[a-z]+)?\b/.test(s) && !/^(I|I'[a-z]+|January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
/** Without the stop at its end, for use inside a sentence. */
export const open = (s: string) => s.replace(/\s+/g, " ").trim().replace(/[.;:]+(”?)$/, "$1");
/** Ends as a sentence does, whatever it ended with. */
export const stop = (s: string) => /[.!?…]["”')]?$/.test(s) ? "" : ".";

// ---- verbs
const ODD: Record<string, string> = { be: "is", have: "has", do: "does", go: "goes" };
export const does = (verb: string) => ODD[verb] ?? (/(s|x|z|ch|sh)$/.test(verb) ? `${verb}es` : /[^aeiou]y$/.test(verb) ? `${verb.slice(0, -1)}ies` : `${verb}s`);
/** Verbs a tool's name or a call's title may begin with and that say to anybody what is done. */
const PLAIN = new Set("accept add agree answer apply approve archive arrange ask assign attach award book bring call cancel change charge chase check clear close collect complete confirm copy correct count create cut decline delete dismiss draft email enter extend file fill finish fix flag follow forward free freeze generate give hand hide hold invite invoice issue join keep leave link list lock log look make mark match merge message move name note notify offer open order pause pay pick place plan post prepare print propose publish put raise read receive record refund refuse reject release remind remove rename renew reopen replace reply report request reschedule resend reserve restore resume return reverse ring save schedule score send set settle share show sign sort split start stop submit swap switch tag take tell text ticket tidy transfer turn undo unlock update upload void warn watch withdraw write".split(" "));
const LOOK = new Set("find get list look read search see fetch check count show view watch".split(" "));
const SAME: Record<string, string> = { update: "change", modify: "change", edit: "change", patch: "change", insert: "add", store: "keep", dispatch: "send", generate: "make", notify: "tell", upload: "add", resend: "send", ticket: "raise", activate: "turn on", deactivate: "turn off", enable: "turn on", disable: "turn off" };
export const isVerb = (w: string) => PLAIN.has(w) || w in SAME;
export const plainVerb = (w: string) => SAME[w] ?? w;
export const isLook = (w: string) => LOOK.has(w);

// ---- things
const ALONE = /^(equipment|feedback|stock|staff|time off|leave|sick leave|payroll|pay|information|mail|post|news|help|money|cash|software|training|progress|history|weather|data|advice|work|access|research|insurance|furniture|traffic|content|media|payroll)$|\b(history|information|data|stock|leave|pay|availability|equipment|feedback|staff|access|work|time|money|software|insurance|weather|progress|people|settings|details)$/;
/** More than one of it. Only the last word changes, or the one before "of". */
export function several(s: string): string {
  const of = /^(.+?)( (?:of|in|for|on|by|to) .+)$/.exec(s); if (of) return several(of[1]!) + of[2];
  if (ALONE.test(s)) return s;
  const last = s.split(" ").at(-1)!, head = s.slice(0, -last.length), odd = ({ person: "people", child: "children", man: "men", woman: "women", foot: "feet", criterion: "criteria", analysis: "analyses", status: "statuses", leaf: "leaves", datum: "data", half: "halves" } as Record<string, string>)[last];
  if (odd) return head + odd;
  if (/[^s]s$/.test(last) && !/(us|is|as|os)$/.test(last)) return s;
  return head + (/(s|x|z|ch|sh)$/.test(last) ? `${last}es` : /[^aeiou]y$/i.test(last) ? `${last.slice(0, -1)}ies` : `${last}s`);
}
/** What a record is called by the people who work with it, where the vendor calls it something else. The more exact id comes first. */
const CALLED: [RegExp, string][] = [
  [/(^|\.)send-mail$/, "email"], [/^(microsoft-graph|gmail|google-gmail)\..*(messages?|mail-folders|drafts?|threads?)\b/, "email"], [/^microsoft-graph\.(chats|teams)\..*messages?/, "message in Teams"],
  [/calendar-?view|calendar\.events|\.events?\b.*calendar|^(google-calendar|cal-com|calendly)\..*events?/, "calendar entry"], [/get-schedule|free-?busy/, "calendar"], [/mailbox-settings/, "mailbox setting"],
  [/workbook.*rows?|spreadsheets?\.values|\.rows\b/, "spreadsheet row"], [/workbook|spreadsheets?/, "spreadsheet"], [/(drives?|shares)\..*(items?|content)|^google-drive\.|^(dropbox|box|sharepoint)\..*(files?|content)/, "file"],
  [/^slack\.(chat|conversations\.(history|replies)|search)/, "message"], [/^slack\.conversations/, "channel"], [/^stripe\..*charges/, "card payment"], [/payment-intents/, "payment"], [/^twilio\..*messages/, "text message"], [/^twilio\..*calls/, "phone call"],
  [/groups\.members\.ref|members\.ref/, "member of a group"], [/pulls?\b/, "pull request"], [/issues\.comments|\.comments\b/, "comment"],
];
/** Records whose own name tells an outsider nothing. */
const HOLLOW = /^(item|object|resource|ref|value|entity|entry|line|child|content|body|node|instance|operation|function|action|extension|set|property|record|row|element|relation|association|attribute|detail|result|response|dff|smart action|setting|settings|rtm|batch|status|search|job|session|scope|config|configuration|metadata|definition|type|key|data|query|request|model)$/;
export function thing(op: Pick<Act, "id" | "record">): string {
  const said = CALLED.find(([re]) => re.test(op.id))?.[1]; if (said) return said;
  const own = human(op.record), parts = op.id.split(".").slice(1, -1).map(human), words = (s: string) => technical(s).length > 0;
  if (own && !HOLLOW.test(own) && !words(own)) return own;
  // The record it belongs to says more: a "line" of an invoice.
  const above = parts.reverse().map((p) => p.replace(/ies$/, "y").replace(/(?<=[^s])s$/, "")).find((p) => p !== own && !HOLLOW.test(p) && !words(p) && !/^v?\d+$/.test(p));
  if (above) return own && !words(own) && /^(line|row|status|setting|settings|detail|content|item)$/.test(own) ? `${own === "content" ? "text" : own} of ${/^[aeiou]/.test(above) ? "an" : "a"} ${above}` : above;
  return own && !words(own) && !HOLLOW.test(own) ? own : "record";
}

// ---- amounts
const SIGN: Record<string, string> = { GBP: "£", EUR: "€", USD: "$" };
export const sign = (currency: string | undefined) => SIGN[currency ?? ""];
export function money(n: number, currency?: string): string {
  const s = n.toLocaleString("en-GB", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return SIGN[currency ?? ""] ? `${SIGN[currency!]}${s}` : currency ? `${s} ${currency}` : s;
}
export const count = (n: number, one: string, more = several(one)) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : more}`;
export const PER = { conversation: "in one conversation", person: "for one person", day: "in a day", month: "in a month" } as const;

// ---- places
/** Platforms whose name in the catalogue is that of their inside. */
export const PLATFORM: Record<string, string> = { "microsoft-graph": "Microsoft 365", whatsapp: "WhatsApp" };
const FRONT: Record<FrontId, { in: string; name: string }> = {
  teams: { in: "write to it in", name: "Microsoft Teams" }, slack: { in: "write to it in", name: "Slack" }, "google-chat": { in: "write to it in", name: "Google Chat" }, webex: { in: "write to it in", name: "Webex" }, zoom: { in: "write to it in", name: "Zoom chat" }, discord: { in: "write to it in", name: "Discord" }, telegram: { in: "write to it in", name: "Telegram" }, whatsapp: { in: "write to it in", name: "WhatsApp" },
  sms: { in: "send it", name: "text messages" }, email: { in: "send it", name: "emails" }, voice: { in: "speak to it", name: "on the phone" }, web: { in: "write to it on", name: "a page of its own" }, widget: { in: "write to it on", name: "your website" },
  cli: { in: "write to it in", name: "a window on their own computer" }, api: { in: "reach it from", name: "software of your own" }, mcp: { in: "reach it from", name: "other AI apps they use" }, a2a: { in: "reach it through", name: "other agents" },
};
export const front = (id: string) => FRONT[id as FrontId] ?? { in: "write to it in", name: cap(human(id)) };
export const FRONTS = Object.keys(FRONT) as FrontId[];
const HOST: Record<HostId, string> = { "azure-container-apps": "Microsoft's cloud, Azure", "azure-functions": "Microsoft's cloud, Azure", "aws-lambda": "Amazon's cloud, AWS", "aws-ecs": "Amazon's cloud, AWS", "aws-agentcore": "Amazon's cloud, AWS", "gcp-cloud-run": "Google's cloud", cloudflare: "Cloudflare", vercel: "Vercel", kubernetes: "machines your own IT looks after", docker: "a machine of your own", "claude-managed-agents": "Anthropic's own service, Claude Managed Agents", local: "this computer, for as long as it is on" };
export const host = (id: string) => HOST[id as HostId] ?? cap(human(id));
export const zone = (z: string) => z === "UTC" || z === "Etc/UTC" ? "UTC" : `${z.split("/").at(-1)!.replace(/_/g, " ")} time`;
export const language = (code: string) => { try { return new Intl.DisplayNames("en-GB", { type: "language" }).of(code) ?? code; } catch { return code; } };
/** A field of a record: "AmountDue" is "amount due". */
export const field = (s: string) => { const w = human(s.split(".").at(-1)!).replace(/\b(id|uuid|guid)$/, "number").replace(/\burl\b/, "link"); return technical(w).length ? "one detail" : w; };
