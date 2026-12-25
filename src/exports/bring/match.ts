// Which call of which platform a step made. Only one that is sure is given: a step whose call is not known is said, not guessed.
import type { Light, Shelf } from "../../blueprint/shelf.ts";
import { spaced } from "../../guide/words.ts";
import { table, type Deed } from "./seen.ts";

export interface App { platform: string; name: string; in?: string[] }
/** Names of apps in n8n and Make that people, and so the catalogue, write in another way. */
const ALSO: Record<string, string> = table({
  "google email": "gmail", "microsoft email": "outlook", "hubspotcrm": "hubspot", "hubspot crm": "hubspot", "microsoft excel": "excel", "microsoft 365 excel": "excel", "microsoft one drive": "onedrive", "microsoft to do": "microsoft to do", "aws s3": "s3",
  "openai gpt 3": "openai", "open ai": "openai", "anthropic claude": "anthropic", "gemini ai": "google gemini", "facebook lead ads": "meta", "facebook pages": "meta", "instagram business": "meta", "facebook graph api": "meta", "whats app business cloud": "whatsapp", "whats app": "whatsapp", "one drive": "onedrive",
  "send in blue": "brevo", "sendinblue": "brevo", "quick books": "quickbooks", "intuit quickbooks": "quickbooks", "git hub": "github", "git lab": "gitlab", "you tube": "youtube", "linked in": "linkedin", "click up": "clickup", "pay pal": "paypal", "mail chimp": "mailchimp", "mongo db": "mongodb", "next cloud": "nextcloud", "microsoft teams": "teams", "microsoft outlook": "outlook", "microsoft entra": "entra id", "microsoft share point": "sharepoint", "cal": "cal com",
});
const memo = new WeakMap<Shelf, Map<string, App | undefined>>();
/** The platform behind an app's name: "googleSheets", "google-sheets", "Microsoft Outlook". */
export function appOf(shelf: Shelf, app: string): App | undefined {
  const known = memo.get(shelf) ?? memo.set(shelf, new Map()).get(shelf)!, key = spaced(app); if (!key || key.length > 80) return;
  if (!known.has(key)) {
    const tries = [ALSO[key], key, key.replace(/^microsoft /, "")].filter((x): x is string => !!x);
    let hit: App | undefined; const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
    // The whole name, and not one word of it: "Google Business Profile" is not all of Google.
    for (const t of tries) { const whole = shelf.products().find((p) => [p.name, p.platform, ...p.says].some((s) => flat(s) === flat(t))); if (whole) { hit = { platform: whole.platform, name: whole.name, ...(whole.in ? { in: whole.in } : {}) }; break; } }
    known.set(key, hit && shelf.platform(hit.platform) ? hit : undefined);
  }
  return known.get(key);
}

type Intent = "get" | "many" | "create" | "update" | "delete" | "send" | "upsert";
const INTENT: [RegExp, Intent][] = [
  [/^(get all|get many|list|search|find|query|select|watch|retrieve (all|many|multiple))\b/, "many"], [/^(create or update|upsert|append or update)\b/, "upsert"], [/^(get|retrieve|fetch|info|read|lookup|download|return)\b/, "get"],
  [/^(send|post|reply|notify|publish|message)\b/, "send"], [/^(create|add|append|insert|upload|new|make|copy)\b/, "create"], [/^(update|edit|modify|change|rename|set|patch)\b/, "update"], [/^(delete|remove|trash)\b/, "delete"],
];
const DOES: Record<Intent, string[]> = { many: ["list", "search", "query", "get-many", "get-records", "find"], get: ["get", "info", "read", "retrieve"], create: ["create", "insert", "add"], update: ["update", "patch", "change", "modify"], delete: ["delete", "remove"], send: ["send", "post", "post-message", "create"], upsert: ["upsert", "create-or-update"] };
/** Steps that these tools name in their own way, by platform, verb and record. Each call is in the catalogue (test/exports/bring.test.ts). */
const OWN: [RegExp, string][] = [
  [/^google-sheets (append|append or update|add|create) (sheet|row|a row|multiple rows|rows)$/, "google-sheets.spreadsheets.values.append"], [/^google-sheets (read|get|get all|get many|search|filter|lookup) (sheet|rows?|range values|cell|range)$/, "google-sheets.spreadsheets.values.get"], [/^google-sheets update (sheet|rows?|cell)$/, "google-sheets.spreadsheets.values.update"], [/^google-sheets (clear|delete) (sheet|rows?|values from a range)$/, "google-sheets.spreadsheets.values.clear"],
  [/^slack (post|send|create|send and wait) message$/, "slack.chat.post-message"], [/^slack update message$/, "slack.chat.update"], [/^slack delete message$/, "slack.chat.delete"], [/^slack (info|get) user$/, "slack.users.info"], [/^slack get all user$/, "slack.users.list"], [/^slack (get all|get many) channel$/, "slack.conversations.list"], [/^slack history channel$/, "slack.conversations.history"], [/^slack create channel$/, "slack.conversations.create"], [/^slack add reaction$/, "slack.reactions.add"], [/^slack upload file$/, "slack.files.get-upload-url-external"],
  [/^gmail (send|reply|send and wait) (message|email|an email|thread)$|^gmail reply$/, "gmail.users.messages.send"], [/^gmail (get all|get many|search|watch new) (message|emails?)$/, "gmail.users.messages.list"], [/^gmail get message$/, "gmail.users.messages.get"], [/^gmail (add labels|remove labels|mark as read|mark as unread) message$/, "gmail.users.messages.modify"], [/^gmail (create|create a) draft$/, "gmail.users.drafts.create"],
  [/^airtable (create|append|add) record$/, "airtable.create"], [/^airtable (search|list|get all) records?$/, "airtable.list"], [/^airtable (get|read) record$/, "airtable.get"], [/^airtable (update|upsert) record$/, "airtable.upsert-records.update"], [/^airtable delete record$/, "airtable.delete-records"],
  [/^notion create (database page|page|a database item|database item)$/, "notion.pages.create"], [/^notion (get|get a) (page|database page)$/, "notion.pages.get"], [/^notion update (database page|page|a database item)$/, "notion.pages.update"], [/^notion (get all|get many|search) database page$/, "notion.data-sources.query"], [/^notion append block$/, "notion.blocks.children.update"], [/^notion search page$/, "notion.search"],
  [/^google-drive (upload|create|create from text|upload a) (file|folder|a file|a folder)$/, "google-drive.files.create"], [/^google-drive (download|get|get a) (file|a file)$/, "google-drive.files.get"], [/^google-drive (search|list|search for files|search for) (file folder|files?|files folders)$/, "google-drive.files.list"], [/^google-drive share (file|folder)$/, "google-drive.permissions.create"], [/^google-drive (move|update) file$/, "google-drive.files.update"], [/^google-drive copy file$/, "google-drive.files.copy"],
  [/^google-calendar (create|create an) event$/, "google-calendar.events.insert"], [/^google-calendar (update|update an) event$/, "google-calendar.events.patch"], [/^google-calendar (get all|get many|search|list) events?$/, "google-calendar.events.list"], [/^google-calendar availability calendar$/, "google-calendar.freebusy.query"],
  [/^google-docs (create|create a) document$/, "google-docs.documents.create"], [/^google-docs (get|get a) document$/, "google-docs.documents.get"], [/^google-docs update document$/, "google-docs.documents.batch-update"],
  [/^microsoft-graph send (message|email|an email)$/, "microsoft-graph.me.send-mail"], [/^microsoft-graph (get all|get many|search) message$/, "microsoft-graph.me.messages.list"], [/^microsoft-graph reply message$/, "microsoft-graph.me.messages.reply"], [/^microsoft-graph create draft$/, "microsoft-graph.me.messages.create"], [/^microsoft-graph (create|send|post) channel message$/, "microsoft-graph.teams.channels.messages.create"],
  [/^openai generate image$/, "openai.images.generations.create"], [/^openai transcribe audio$/, "openai.audio.transcriptions.create"], [/^openai generate audio$/, "openai.audio.speech.create"], [/^twilio send sms$/, "twilio.accounts.messages.create"], [/^google-analytics get report$/, "google-analytics.data.properties.run-report"], [/^microsoft-graph move message$/, "microsoft-graph.me.messages.move"],
  [/^notion get all block$/, "notion.blocks.children.list"], [/^jira add issue comment$/, "jira.issue.comment.create"], [/^jira get all issue comment$/, "jira.issue.comment.list"], [/^slack list channels$/, "slack.conversations.list"], [/^github get file$/, "github.repos.contents.get"],
];
const single = (s: string) => s.replace(/ies$/, "y").replace(/(ch|sh|ss|x)es$/, "$1").replace(/([^s])s$/, "$1");
const plainly = (s: string) => spaced(s).replace(/\b(an?|the|one|many|multiple|single|legacy|v\d+)\b/g, " ").replace(/\s+/g, " ").trim();

export function callFor(shelf: Shelf, app: App, deed: Pick<Deed, "record" | "verb">): string | undefined {
  const verb = spaced(deed.verb).replace(/^get (many|multiple)\b/, "get all"), record = plainly(deed.record), key = `${app.platform} ${verb} ${record}`.trim();
  const own = OWN.find(([re]) => re.test(key))?.[1]; if (own && shelf.get(own)) return own;
  const intent = INTENT.find(([re]) => re.test(verb))?.[1]; if (!intent || !record) return;
  const want = record.split(" ").map(single).join("-"), wanted = DOES[intent];
  const fits = shelf.calls(app.platform).flatMap((o) => {
    const parts = o.id.split(".").slice(1), act = parts.pop()!, on = parts.at(-1), at = wanted.indexOf(act);
    if (!on || at < 0 || single(on.split("-").map(single).join("-")) !== want || (app.in && !app.in.some((i) => parts.join(".").startsWith(i)))) return [];
    return [{ o, rank: parts.length * 10 + at - (parts[0] === "me" ? 5 : 0) }];
  }).sort((a, b) => a.rank - b.rank);
  // Two as near as each other, in different parts of the platform: nobody can tell which it was.
  return fits.length && fits[0]!.rank !== fits[1]?.rank ? fits[0]!.o.id : undefined;
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pathOf = (o: Light) => `${o.call.base ? o.call.base.replace(/^https?:\/\/[^/]+/, "") : ""}${o.call.path}`.split("?")[0]!;
/** The call behind a request made by its address, where the catalogue has one with the same method and path. */
export function callAt(shelf: Shelf, method: string, url: string): { platform: string; call?: string } | undefined {
  const m = /^https?:\/\/([^/:]+)(?::\d+)?(\/.*)?$/i.exec(url); if (!m) return;
  if (/^hooks?\./i.test(m[1]!)) return;
  const host = m[1]!.toLowerCase(), path = (m[2] ?? "").replace(/\/+$/, "").split("/").filter(Boolean);
  const near = shelf.platforms().filter((p) => { const h = /^https?:\/\/([^/]+)/.exec(p.host ?? "")?.[1]?.toLowerCase(); return h && !/^\{[^}]+\}$/.test(h) && new RegExp(`^${h.split(/\{[^}]+\}/).map(escaped).join("[^/]{1,80}?")}$`).test(host); });
  let best: { id: string; platform: string; sure: number } | undefined, twice = false;
  for (const p of near) {
    const under = (/^https?:\/\/[^/]+(\/.*)?$/.exec(p.host ?? "")?.[1] ?? "").split("/").filter(Boolean);
    for (const o of shelf.calls(p.id)) {
      if (o.call.protocol !== "rest" || o.call.method !== method) continue;
      const own = pathOf(o).split("/").filter(Boolean), full = under.length && !own.slice(0, under.length).every((x, i) => x === under[i]) ? [...under, ...own] : own;
      for (const t of full === own ? [own] : [full, own]) {
        if (t.length !== path.length) continue;
        let sure = 0; if (!t.every((x, i) => { const y = path[i]!; if (/^\{[^}]+\}$/.test(x)) return true; if (/[{}]/.test(x)) return new RegExp(`^${x.split(/\{[^}]+\}/).map(escaped).join(".{1,200}?")}$`).test(y); if (x === y) { sure++; return true; } return false; })) continue;
        if (!sure) continue;
        if (!best || sure > best.sure) { best = { id: o.id, platform: p.id, sure }; twice = false; } else if (sure === best.sure && best.id !== o.id) twice = true;
      }
    }
  }
  return best && !twice ? { platform: best.platform, call: best.id } : near.length === 1 ? { platform: near[0]!.id } : undefined;
}
