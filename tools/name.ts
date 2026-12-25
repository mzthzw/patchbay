// Ids, titles and records, by rule, from the method and the path. The rules are written out in docs/catalogue.md.
import { isPlural, kebab, plural, singular, words } from "../src/catalogue/words.ts";
import type { Effect, Source } from "../src/catalogue/types.ts";
import type { Draft } from "./read/kit.ts";
export { words };

/** Words that do something. As the last step of a path they are the action: /invoices/{id}/email. */
export const VERBS = new Set(("abort accept acknowledge activate add adjust allocate amend apply approve archive assign associate attach authorize authorise backfill ban batch begin bind block book bulk calculate cancel capture change charge check checkin checkout claim clear clone close combine commit compare complete compute confirm connect convert copy count create deactivate decline decrypt delete deliver deny deploy describe destroy detach diagnose disable disassociate disconnect discard dismiss dispatch download duplicate edit email enable encrypt end enqueue enrich escalate estimate evaluate exchange execute expire export extend extract fail fetch fill finalize finalise find finish flag follow force forward freeze generate get give grant hide hold ignore import increment ingest insert install introspect invalidate invite invoke issue join kick label launch leave link list load lock login logout lookup mark match merge migrate modify move mute notify offboard open optimize order pause pay permanently ping pin populate post preview print process promote provision publish purge put query quote rank read reassign rebuild recalculate receive reconcile record recover redeem redeliver refresh refund register reinstate reject release reload remind remove rename renew reopen reorder replace replay reply report reprocess request rerun resend reserve reset resolve respond restart restore resubmit resume retrieve retry return reveal reverse revert review revoke rollback rotate run save scan schedule search select send set share sign simulate skip snooze split star start stop stream submit subscribe suspend swap switch sync synchronize tag terminate test track transfer transition translate trigger unarchive unassign unban unblock undelete undo unfollow unfreeze unhide uninstall unlink unlock unmute unpin unpublish unregister unshare unstar unsubscribe unsuspend update upgrade upload upsert use validate verify view void vote watch withdraw write correct rescind reactivate hire dispute reschedule postpone waive unschedule unsend").split(" "));
/** Those that are the action even where they are the whole path: POST /search. */
const ALONE = new Set("search query lookup validate calculate convert translate send upload download export import login logout verify sync".split(" "));
/** Those that also make sense after GET. After GET any other last word is a thing. */
const GET_VERBS = new Set("calculate check compare count describe download estimate evaluate export fetch find get list lookup preview query read retrieve search validate verify".split(" "));
/** Verbs in a vendor's own name for the call that outrank the plain reading of POST, PUT and PATCH. */
const NAMED = new Set("update upsert search query list find get read send delete remove cancel replace set merge copy move import export upload download publish approve reject submit archive restore validate calculate preview verify enable disable revoke assign unassign link unlink start stop run retry count lookup fetch sync transfer refund pay".split(" "));

const VERSION = /^v?\d+([._]\d+)*([._-]?(alpha|beta|preview|rc|dev|private|public|p\d+)([._-]?\d+)*)*$|^v?\d{4}[-_]\d\d([-_]\d\d)?([._-]?\w+)?$|^(latest|unstable|\{(api-?_?)?version(_?id)?\}|v\{?version\}?|\{(api|version)[^}]*version[^}]*\})$/i;
/** Steps that say nothing about the record. The second set only at the start of a path, and neither where it is all there is. */
const EMPTY = new Set(["api", "rest", "json", "ws", "rpc", "child", "action"]), EMPTY_FIRST = new Set(["services", "resources"]);

interface Step { word: string; blank?: string; more?: string[] }

/** The path without the start that every path of this API shares. */
function steps(path: string, root: Source["root"]): Step[] {
  const all = split(path);
  for (const start of [root ?? []].flat().map((r) => split(r).map((s) => s.word)).sort((a, b) => b.length - a.length)) {
    if (!start.length || !start.every((w, i) => w && all[i]?.word === w)) continue;
    const rest = all.slice(start.length);
    return rest[0]?.word ? rest : [{ word: start.at(-1)! }, ...rest];
  }
  return all;
}

function split(path: string): Step[] {
  const p = path.replace(/[?#].*$/, "");
  // Slashes and dots inside brackets belong to one step.
  const parts = p.match(/(?:\{[^{}]*\}|\((?:'[^']*'|[^)])*\)|[^/{(])+/g) ?? [];
  const out: Step[] = [];
  parts.forEach((raw, i) => {
    if (!raw || (VERSION.test(raw) && !(i === parts.length - 1 && i > 0 && /^(\d+|latest)$/.test(raw)))) return;
    const blanks = [...raw.matchAll(/\{\+?([^{}]+)\}/g)].map((m) => m[1]!);
    let still = raw.replace(/^graph\.(?=\w)/, "").replace(/\((?:'[^']*'|[^)])*\)/g, "").replace(/\{[^{}]*\}/g, " ").replace(/\.(json|xml|svc)$/i, "").replace(/^\s*\.(json|xml)$/i, "");
    // "microsoft.graph.assign" is "assign" in a name space.
    if (/^[a-z]\w*(\.\w+){2,}$/i.test(still.trim()) && blanks.length === 0) still = still.trim().split(".").at(-1)!;
    const word = kebab(still);
    const next = parts.slice(i + 1).find((x) => !VERSION.test(x));
    const empty = next !== undefined && !next.startsWith("{") && (EMPTY.has(word) || (EMPTY_FIRST.has(word) && !out.length));
    if (word && !(empty || (word.length === 1 && !blanks.length))) out.push({ word });
    if (blanks.length) out.push({ word: "", blank: blanks[0]!.replace(/:.*$/, ""), more: blanks.slice(1) });
    // "{id}:cancel" says what is done after the blank.
    if (blanks.length && word && /^\s*\{/.test(raw) === true && out.length > 1) { const b = out.pop()!, w = out.pop()!; out.push(b, w); }
  });
  return out;
}

/** The first word of the vendor's name that says what is done, or the last. */
function namedVerb(name: string): string | undefined {
  const w = words(name.replace(/^(post|put|patch|get|delete)[-_/ ](?=[/a-z])/i, ""));
  const first = w[0] ?? "", last = w.at(-1) ?? "";
  if (w[0] === "update" && w[1] === "or" && w[2] === "create") return "upsert";
  if (w[0] === "create" && w[1] === "or" && /^(update|replace|patch)$/.test(w[2] ?? "")) return "upsert";
  if (first === "create" || first === "add" || first === "insert") return "create";
  if (NAMED.has(first)) return first;
  return NAMED.has(last) || last === "create" ? last : undefined;
}

export interface Named { nouns: string[]; action: string; /** The record a deeper one hangs from, where a blank stands between them. */ parent?: string; lastBlank?: string; version: number }

const ADDS = /^(creates?|adds?|new|inserts?|posts?|submits?|registers?|records?|makes?)$/;
/** "Leave" and "refund" name records as well as deeds. After "create" or "add" in the vendor's own words, it is the record. */
function isNoun(end: string, d: Draft, before: string | undefined): boolean {
  if (end === "leave") return !/(channel|conversation|group|room|chat|meeting|team|call|space|org|organization|server|board)s?$/.test(before ?? "");
  const [verb = "", ...rest] = words(d.summary || d.name.replace(/^.*[/.]/, ""));
  return ADDS.test(verb) && verb !== end && rest.slice(0, 5).some((w) => singular(w) === singular(end.split("-").at(-1)!));
}

/** `methods`: every method the vendor offers on the same path. */
export function name(d: Draft, source: Source, methods: Set<string>): Named {
  const version = Math.max(0, ...[...`${d.server ?? ""}${d.path}`.matchAll(/\/v?(\d{1,4}(?:[.-]\d+)*)(?=\/|$|-)/gi)].map((m) => Number.parseFloat(m[1]!.replace("-", "."))));
  if (d.noun) {
    let nouns = d.noun.map(kebab).filter(Boolean);
    let action = d.verb === undefined ? "" : kebab(d.verb);
    if (d.protocol === "graphql" && !action) {
      const w = nouns, at = VERBS.has(w.at(-1)!) && w.length > 1 ? w.length - 1 : VERBS.has(w[0]!) && w.length > 1 ? 0 : -1;
      if (at >= 0) { action = w[at]!; nouns = [w.filter((_, i) => i !== at).join("-")]; } else { action = "run"; nouns = [w.join("-")]; }
    } else if (d.protocol === "graphql" || d.protocol === "soap" || d.protocol === "rpc") nouns = nouns.length ? [nouns.join("-")] : [];
    return { nouns, action: action || "call", version };
  }
  // HubSpot calls deals "0-3" in some files. A step that is only such a code goes by the name of its file.
  const all = steps(d.path.replace(/\/0-\d+(?=\/|$)/, `/${source.id.slice(source.platform.length + 1) || "record"}`), source.root);
  const last = all.at(-1);
  const item = last?.blank !== undefined;
  let fixed = all.filter((s) => s.word);
  const lastBlank = [...all].reverse().find((s) => s.blank)?.blank;
  let action: string | undefined;
  // /reservation/update/{id}
  const said = item ? all.at(-2)?.word : undefined;
  if (said && fixed.length > 1 && /^(create|update|delete|add|remove|edit|get|cancel|approve|reject|upload|download|search|find|close|assign)$/.test(said) && (d.method !== "GET" || GET_VERBS.has(said))) { action = said; fixed = fixed.slice(0, -1); }
  const end = !item && last ? last.word : "";
  const first = end.split("-")[0]!;
  // /payments/{id}/actions/cancel: what follows "actions" is what is done. GitHub's own Actions hold things: /actions/runners.
  if (!action && d.method === "POST" && end && fixed.length > 2 && fixed.at(-2)!.word === "actions" && all.at(-3)?.blank !== undefined && !isPlural(end.split("-").at(-1)!)) { action = end; fixed = fixed.slice(0, -1); }
  if (d.acts && end && !action && fixed.length > 1) { action = end; fixed = fixed.slice(0, -1); }
  const doing = action ? false : d.method === "GET" ? GET_VERBS.has(first) && (end === first || first === "get" || first === "list" || first === "export" || first === "download") : d.method !== "DELETE" && VERBS.has(first) && (end === first || !isPlural(end.split("-").at(-1)!) || /^(get|list|send|create|update|delete|set|add|remove|search|find)-/.test(end));
  const alone = fixed.length === 1 && (end === first ? ALONE.has(end) : d.method === "POST");
  if (!item && !doing && d.method === "POST" && fixed.length > 1 && /^[a-z]+-(delete|remove|purge|search|merge|cancel|approve|reject|update|create)$/.test(end)) { action = end; fixed = fixed.slice(0, -1); }
  else if (doing && (fixed.length > 1 || alone) && !(d.method === "POST" && isNoun(end, d, fixed.at(-2)?.word))) { action = end; fixed = fixed.slice(0, -1); }
  if (!action) {
    const verb = d.method === "GET" || d.method === "DELETE" ? undefined : namedVerb(d.name);
    if (d.method === "GET") action = item ? (/^(list|lists|search)\b/i.test(d.summary) || /^(list|search)([A-Z_\-.]|s?$)/.test(d.name) ? "list" : "get") : isMany(d, end, fixed.at(-2)?.word) ? "list" : "get";
    else if (d.method === "DELETE") action = "delete";
    else if (verb) action = verb;
    else if (d.method === "POST") action = item ? "update" : "create";
    else action = d.method === "PUT" && methods.has("PATCH") ? "replace" : "update";
  }
  // "?type=archive" says which of several calls on one address this is.
  const asked = /[?&]([\w-]+)(?:=([\w.-]+))?$/.exec(d.path.replace(/^([^?]*\?)([^?]*\{.*)$/, "$1")), which = asked && kebab(asked[2] && !/^(true|\d+)$/.test(asked[2]) ? asked[2] : asked[1]!);
  if (which && which !== action) action = VERBS.has(which.split("-")[0]!) ? which : `${action}-${which}`;
  const nouns = fixed.map((s) => s.word).filter((w, i, a) => w !== a[i - 1]);
  const lastNoun = [...all].reverse().find((s) => s.word && s.word !== action);
  const at = lastNoun ? all.lastIndexOf(lastNoun) : -1;
  const before = all.slice(0, Math.max(0, at));
  const parent = before.at(-1)?.blank !== undefined ? [...before].reverse().find((s) => s.word)?.word : undefined;
  return { nouns, action, ...(parent && parent !== lastNoun?.word ? { parent } : {}), ...(lastBlank ? { lastBlank } : {}), version };
}

/** Words that say which, not what: /customers/active. */
const ONE = /^(latest|current|default|primary|first|last|next|previous)$/, WHICH = /^(latest|current|active|inactive|recent|available|pending|open|all|mine|unread|upcoming|due|overdue|public|private|own|favorite|popular|trending|eligible|(?!feed|seed|embed|speed|need|breed|newsfeed|bed)[a-z]{3,}ed)$/;
const whichOf = (n: Pick<Named, "nouns" | "parent">) => { const last = n.nouns.at(-1), before = n.nouns.at(-2); return last && before && !n.parent && WHICH.test(last) && !/^(users?|me|accounts?)$/.test(before) ? { which: last, noun: before } : undefined; };

function isMany(d: Draft, end: string, before = ""): boolean {
  if (d.pages || d.result?.type === "array") return true;
  if (ONE.test(end)) return false;
  const w = (WHICH.test(end) && before ? before : end).split("-").at(-1) ?? "";
  return isPlural(w) && !/^(settings|analytics|status|details|preferences|statistics|stats|totals|permissions|credits)$/.test(w);
}

export function idOf(n: Named, source: Source): string {
  const api = source.api ?? (source.id === source.platform ? "" : source.id.startsWith(source.platform + "-") ? source.id.slice(source.platform.length + 1) : source.id);
  let nouns = n.nouns;
  // The API's own name is not said twice: hubspot.contacts.create, not hubspot.contacts.contacts.create.
  if (api && nouns.length && singular(nouns[0]!) === singular(api.split(".").at(-1)!)) nouns = nouns.slice(1);
  return [source.platform, api, ...nouns, n.action].filter(Boolean).join(".").normalize("NFD").replace(/\p{M}/gu, "");
}

const ID_LIKE = /(^|[-_ ])(id|ids|uuid|guid|key|sid|gid|name|number|code|slug)$|id$|uuid$/i;
export interface Entry { draft: Draft; named: Named; id: string }

/** Two calls that would share an id: the plainest keeps it, the others say what sets them apart. */
export function settle(entries: Entry[], others: Iterable<string> = []): { shared: number; numbered: number } {
  const groups = new Map<string, Entry[]>();
  for (const e of entries) groups.set(e.id, [...(groups.get(e.id) ?? []), e]);
  const elsewhere = new Set(others);
  const taken = new Set([...groups.keys(), ...elsewhere]);
  let shared = 0, numbered = 0;
  for (const [id, group] of [...groups].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (group.length < 2 && !elsewhere.has(id)) continue;
    shared += group.length - 1;
    const blanks = (e: Entry) => (e.draft.path.match(/\{/g) ?? []).length;
    group.sort((a, b) => Number(!!a.draft.deprecated) - Number(!!b.draft.deprecated) || b.named.version - a.named.version || blanks(a) - blanks(b) || Number(!ID_LIKE.test(a.named.lastBlank ?? "")) - Number(!ID_LIKE.test(b.named.lastBlank ?? "")) || order(a.draft) - order(b.draft) || (a.draft.path < b.draft.path ? -1 : a.draft.path > b.draft.path ? 1 : 0) || (a.draft.name < b.draft.name ? -1 : 1));
    const keeper = group[0]!;
    for (const e of elsewhere.has(id) ? group : group.slice(1)) {
      const tries: string[] = [];
      if (e.named.version !== keeper.named.version && e.named.version) tries.push(`${id}-v${String(e.named.version).replace(".", "-")}`);
      if (e.named.lastBlank && e.named.lastBlank !== keeper.named.lastBlank) tries.push(`${id}-by-${kebab(e.named.lastBlank)}`);
      if (e.named.parent && blanks(e) !== blanks(keeper)) tries.push(`${id}-in-${singular(e.named.parent)}`);
      if (e.draft.method !== keeper.draft.method) tries.push(`${id}-${e.draft.method.toLowerCase()}`);
      const vendor = kebab(e.draft.name).normalize("NFD").replace(/\p{M}/gu, "");
      if (vendor && vendor.length <= 40 && !/[/{]/.test(e.draft.name)) tries.push(`${id.slice(0, id.lastIndexOf("."))}.${vendor}`);
      for (let i = 2; i < 2000; i++) tries.push(`${id}-${i}`);
      const pick = tries.find((t) => !taken.has(t))!;
      if (/-\d+$/.test(pick) && pick === `${id}-${pick.split("-").at(-1)}`) numbered++;
      e.id = pick;
      taken.add(pick);
    }
  }
  return { shared, numbered };
}
const order = (d: Draft) => ["GET", "POST", "PATCH", "PUT", "DELETE", "MERGE"].indexOf(d.method);

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const spaced = (s: string) => s.replace(/-/g, " ");
const SMALL = new Set(["info", "information", "data", "metadata", "settings", "history", "content", "status", "access", "analytics", "usage", "time off", "sales", "inventory", "payroll", "feedback", "progress", "credentials", "media", "software", "health"]);
const an = (s: string) => (s === "me" ? "the signed-in user" : SMALL.has(s) || SMALL.has(s.split(" ").at(-1)!) ? s : /^(a[^s]|[eio]|un(?!i)|unid|unim|unin|up|ultra|umb|ur(?![il])|hour|sms\b|sso\b|mfa\b|a?s3\b|xml|html|rss|as[a-z])/i.test(s) ? `an ${s}` : `a ${s}`);
/** "leaves of absence" is counted by its first word, most others by their last. */
const counted = (s: string, how: (w: string) => string) => { const w = s.split(" "), of = w.indexOf("of"), at = of > 0 ? of - 1 : w.length - 1; return w.map((x, i) => (i === at ? how(x) : x)).join(" "); };
const oneOf = (s: string) => counted(s, singular), manyOf = (s: string) => counted(s, plural);

/** What the call is about, singular, in the vendor's word. */
export function recordOf(n: Named, source: Source): string {
  const noun = whichOf(n)?.noun ?? [...n.nouns].reverse().find((w) => !/^(batch|bulk|search|list|query|me|self|count|ref|value)$/.test(w)) ?? n.nouns.at(-1) ?? (source.api ? kebab(source.api) : "item");
  return upper(source.records?.[noun] ?? oneOf(spaced(noun)));
}

const SAY: Record<string, string> = { update: "Change", replace: "Replace", upsert: "Create or change", get: "Get", list: "List", create: "Create", delete: "Delete" };
/** An address that ends in "list" may add to it: where the call is no read, its title does not say that it looks. */
const DOES: Partial<Record<Effect, string>> = { create: "create", change: "update", delete: "delete", send: "send" };
/** A title made only from the method and the path, so it is ours to ship. */
export function titleOf(n: Named, record: string, method = "", effect: Effect = "read", path = ""): string {
  const does = DOES[effect];
  if (does && method !== "GET" && /^(list|get|find|search|query|read|lookup)$/.test(n.action)) return titleOf({ ...n, action: does, nouns: /[/]list$/.test(path) ? [...n.nouns, "bulk"] : n.nouns }, record, method);
  const which = whichOf(n)?.which;
  const thing = `${which ? `${which} ` : ""}${record.charAt(0).toLowerCase()}${record.slice(1)}`;
  const under = n.parent && singular(n.parent) !== kebab(record) ? ` of ${an(oneOf(spaced(n.parent)))}` : "";
  const batch = n.nouns.some((w) => w === "batch" || w === "bulk") ? " in bulk" : "";
  const [verb = "", ...rest] = n.action.split("-");
  let title: string;
  // "Bulk" alone does not say what is done: the thing may ("get-image"), and else the method does.
  const many = /^(bulk|batch)(-(put|patch|post))?$/.exec(n.action), [deed = "", ...of] = (n.nouns.at(-1) ?? "").split("-");
  if (many && of.length && VERBS.has(deed)) return `${SAY[deed] ?? upper(deed)} many ${manyOf(spaced(of.join("-")))}`.slice(0, 79);
  if (many) title = `${/^(PUT|PATCH)$/.test(method) || /-(put|patch)$/.test(n.action) ? "Change" : "Create or change"} many ${manyOf(thing)}`;
  else if (WHICH.test(thing) && !which) title = `${SAY[n.action] ?? upper(spaced(n.action))} ${thing}`;
  else if (n.action === "delta") title = `List what changed in ${manyOf(thing)}`;
  else if (n.action === "count" || n.action === "list" || n.action === "search" || n.action === "query" || n.action === "find") title = `${upper(n.action)} ${manyOf(thing)}`;
  else if (batch && !rest.length) title = `${SAY[verb] ?? upper(verb)} ${manyOf(thing)}`;
  else if (SAY[n.action]) title = `${SAY[n.action]} ${an(thing)}`;
  else if (rest.length) title = `${upper(spaced(n.action))}${VERBS.has(rest.at(-1)!) && !VERBS.has(verb) ? ` ${an(thing)}` : VERBS.has(verb) ? ` for ${an(thing)}` : `: ${thing}`}`;
  else title = `${upper(verb)} ${an(thing)}`;
  if (!many) title += batch;
  if (title.length + under.length < 80) title += under;
  return title.slice(0, 79);
}

const BASE: Record<string, string> = { retrieves: "Get", retrieve: "Get", returns: "Get", return: "Get", fetch: "Get", fetches: "Get", modifies: "Modify", applies: "Apply", copies: "Copy", queries: "Query", verifies: "Verify", notifies: "Notify" };
const LOOKS = /^(get|list|search|find|read|view|fetch|lookup|show|query|check|count|download|return)$/, ADDING = /^(create|add|insert|new)$/, TAKING = /^(delete|remove|purge)$/;
/** The vendor's own summary, where it may be shipped, starts by saying what is done, and does not say something else than the call. */
export function vendorTitle(summary: string, n: Named, method: string): string | undefined {
  if (/\.\.$|…$/.test(summary)) return;
  const s = summary.replace(/\s+/g, " ").replace(/\.$/, "").trim();
  if (s.length < 6 || s.length > 79 || !s.includes(" ") || /^(invoke (action|function)|get .* from |get the number of the resource|.*navigation property|create new navigation property|delete navigation property|post v|get v\d)|deprecated|[/{}]/i.test(s)) return;
  // Microsoft gives several calls the heading of a page about extensions of them.
  if (/\bextension$/i.test(s) && !n.nouns.some((w) => /extension/.test(w))) return;
  const [first = "", ...rest] = s.split(" ");
  const low = first.toLowerCase();
  const verb = BASE[low] ?? (VERBS.has(low) ? low : VERBS.has(low.replace(/s$/, "")) ? low.replace(/s$/, "") : VERBS.has(low.replace(/es$/, "")) ? low.replace(/es$/, "") : undefined);
  if (!verb || /^(report|record|label|order|test|view|batch|bulk|return)$/.test(low)) return;
  const v = verb.toLowerCase(), action = n.action.split("-")[0]!;
  if (method === "GET" ? ADDING.test(v) || TAKING.test(v) || v === "update" : LOOKS.test(v) && /^(create|update|upsert|delete|replace|set|add|remove)$/.test(action)) return;
  if ((ADDING.test(v) && TAKING.test(action)) || (TAKING.test(v) && /^(create|add|insert|new|update|replace|upsert)$/.test(action))) return;
  // "Updates or creates" loses both endings, not one.
  const bare = rest.map((w, i) => (i && /^(or|and)$/.test(rest[i - 1]!) && /^(creates|updates|deletes|removes|adds|replaces|modifies|sets|returns)$/.test(w) ? (w === "modifies" ? "modify" : w.slice(0, -1)) : i === 1 && /^(or|and)$/.test(rest[0]!) && VERBS.has(w.replace(/s$/, "")) ? w.replace(/s$/, "") : w));
  return [upper(verb), ...bare].join(" ");
}
