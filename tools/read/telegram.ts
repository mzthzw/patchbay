// Telegram's Bot API: one long page. Each thing on it is a heading with a table: "Field" for a record, "Parameter" for a call.
// The bot's token stands in the address of every call, before the name of the call.
import { decode, FIELD_NOTE, NOTE, plain, type Draft, type Files, type Reading, type Stored } from "./kit.ts";
import { plural, words } from "../../src/catalogue/words.ts";
import type { Param } from "../../src/catalogue/types.ts";

const strip = (html: string) => decode(html.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
/** Calls named by what is done alone, or by "my": said of the bot. */
const BOT: Record<string, [string, string]> = { logOut: ["bot", "log-out"], close: ["bot", "close"], getMe: ["bot", "get"] };
/** These spend or give back stars, which are bought with money. */
const STARS = /^(sendGift|giftPremiumSubscription|refundStarPayment|transferBusinessAccountStars|transferGift|upgradeGift|convertGiftToStars)$/;
/** Who may be in a chat and what they may do there; the bot's own token; what the bot may do for others. */
const RIGHTS = /^(un)?ban|^(restrict|promote)ChatMember$|Permissions$|AdministratorRights$|InviteLink$|JoinRequest$|^replaceManagedBotToken$|^getManagedBotToken$|^set\w*AccessSettings$/;

export function readTelegram(files: Files): Reading {
  const text = files.text(files.main) ?? "", operations: Draft[] = [], shapes: Record<string, Stored> = {};
  const parts = text.split(/<h4>/).slice(1).map((p) => ({ name: strip(p.slice(0, p.indexOf("</h4>"))), body: p.slice(p.indexOf("</h4>") + 5).split(/<h3>/)[0]! })).filter((p) => /^\w+$/.test(p.name));
  const records = new Set(parts.filter((p) => /^[A-Z]/.test(p.name)).map((p) => p.name));
  const rows = (body: string) => { const t = /<table[\s\S]*?<\/table>/.exec(body)?.[0] ?? ""; return [...t.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((r) => [...r[1]!.matchAll(/<td>([\s\S]*?)<\/td>/g)].map((c) => c[1]!)).filter((r) => r.length >= 3); };
  const typed = (said: string): Stored => {
    const list = /^Array of (.+)$/i.exec(said);
    if (list) return { type: "array", items: typed(list[1]!.replace(/^(\w+)s$/, (all, one) => (records.has(one) ? one : all))) };
    const kinds = said.split(/\s*(?:,|\bor\b|\band\b)\s*/).filter(Boolean), first = kinds[0]!;
    // "InputFile or String": a file that is known already, by its id or its address.
    if (first === "InputFile") return { type: "string", format: "binary", ...(kinds.length > 1 ? { or: true as const } : {}) };
    const one: Stored = /^Int(eger)?$/.test(first) ? { type: "integer" } : /^Float/.test(first) ? { type: "number" } : /^(Boolean|True|False)$/.test(first) ? { type: "boolean" } : records.has(first) ? { type: "object", ref: first } : { type: "string" };
    return kinds.length > 1 ? { ...one, or: true } : one;
  };
  const field = (type: string, said: string): Stored => { const note = plain(said.replace(/^<em>Optional<\/em>\.\s*/, ""), FIELD_NOTE); return { ...typed(strip(type)), ...(note ? { note } : {}) }; };
  for (const { name, body } of parts) {
    if (!records.has(name)) continue;
    // "It should be one of": the fields of each that it may be.
    const kinds = rows(body).length ? [] : [...(/<ul>([\s\S]*?)<\/ul>/.exec(body)?.[1] ?? "").matchAll(/<a href="#\w+">(\w+)<\/a>/g)].map((m) => m[1]!).filter((k) => records.has(k));
    const from = kinds.length ? parts.filter((p) => kinds.includes(p.name)) : [{ name, body }];
    const all = from.map((p) => rows(p.body)), fields = Object.fromEntries(all.flat().map(([f, t, d]) => [strip(f!), field(t!, d!)]));
    const needed = Object.keys(fields).filter((f) => all.every((r) => r.some((x) => strip(x[0]!) === f && !/^\s*<em>Optional/.test(x[2]!))));
    shapes[name] = { type: "object", ...(Object.keys(fields).length ? { fields } : {}), ...(needed.length ? { required: needed } : {}) };
  }
  for (const { name, body } of parts) {
    if (records.has(name)) continue;
    const said = /<p>([\s\S]*?)<\/p>/.exec(body)?.[1] ?? "", table = rows(body);
    const [verb, ...rest] = words(name), kept = rest.filter((w) => w !== "my");
    const [noun, does] = BOT[name] ?? [kept.length ? [...kept.slice(0, -1), kept.length < rest.length ? kept.at(-1)! : plural(kept.at(-1)!)].join("-") : "bot", verb!];
    const read = /^get/.test(name), result = answer(said, records, typed);
    const fields = Object.fromEntries(table.map(([f, t, , d]) => [strip(f!), field(t!, d ?? "")])), required = table.filter((r) => /^yes$/i.test(strip(r[2]!))).map((r) => strip(r[0]!));
    const params: Param[] = read ? Object.entries(fields).map(([n, f]) => ({ name: n, in: "query" as const, required: required.includes(n), type: f.type === "array" || f.type === "object" ? "string" : f.type, ...(f.note ? { note: f.note } : {}) })) : [];
    operations.push({
      name, protocol: "rest", method: read ? "GET" : "POST", path: `/${name}`, summary: "", note: plain(said, NOTE), noun: [noun], params, verb: read && Array.isArray(result) ? "list" : does,
      ...(RIGHTS.test(name) ? { effect: "access" as const } : read ? { effect: "read" as const } : STARS.test(name) ? { effect: "money" as const } : /^answer|^sendChatAction$/.test(name) ? { effect: "send" as const } : {}),
      ...(!read && table.length ? { body: { type: "object" as const, fields, ...(required.length ? { required } : {}) }, media: Object.values(fields).some((f) => f.format === "binary") ? "multipart/form-data" : "application/json" } : {}),
      result: { type: "object", fields: { ok: { type: "boolean" }, result: Array.isArray(result) ? { type: "array", items: result[0]! } : result } },
      ...(name === "getUpdates" ? {} : fields.offset && fields.limit ? { pages: { how: "offset" as const, ask: "offset", size: "limit" } } : {}),
    });
  }
  const events = Object.keys(shapes.Update?.fields ?? {}).filter((f) => f !== "update_id");
  return { operations, shapes, skipped: operations.length ? [] : [{ where: files.main, why: "the page has no calls" }], ...(events.length ? { events } : {}) };
}

/** "Returns an Array of Update objects", "the sent Message is returned". A list comes back as a list of one. */
function answer(said: string, records: Set<string>, typed: (s: string) => Stored): Stored | [Stored] {
  const text = strip(said).split(/(?<=\.)\s+/).filter((s) => /\breturn(s|ed)?\b/i.test(s)).join(" ");
  const list = /\bArray of (\w+)/i.exec(text)?.[1];
  if (list) return [typed(records.has(list) ? list : list.replace(/s$/, ""))];
  const named = [...text.matchAll(/\b([A-Z]\w+)\b/g)].map((m) => m[1]!).find((w) => records.has(w));
  return named ? { type: "object", ref: named } : /\bas (a )?String\b/i.test(text) ? { type: "string" } : /\bInt(eger)?\b/.test(text) ? { type: "integer" } : { type: "boolean" };
}
