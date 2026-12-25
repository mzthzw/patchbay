// What sets work going by itself: a timetable, a call, something that happened elsewhere, mail, a file, something that did not
// happen, a figure that passed a line, another agent. Each ends in the same shape and goes on to Settings.
import { SIGNED, SPLIT } from "../events.ts";
import type { Start } from "../../blueprint/types.ts";
import type { Operation } from "../../catalogue/types.ts";
import { condition, expression } from "../code/values.ts";
import { helpersOf, STEPS } from "../code/js.ts";
import { startSays } from "../../runtime/starts.ts";
import type { Whole } from "../types.ts";
import { loginName, type Ways } from "./calls.ts";
import { calling, code, Flow, uuid, type Node } from "./draw.ts";
import { loginOf } from "./logins.ts";
import { toolFlow, type ToolFlow } from "./tools.ts";

export const KEY = "Key for the agent's address", ENTRY = "When another agent asks";
const quoted = (v: unknown) => JSON.stringify(v), words = (s: string) => s.replace(/[^\p{L}\d]+/gu, " ").trim().toLowerCase();

/** Events that n8n has a trigger for, which puts its own address in at the platform. Read from the source of each node. */
const OWN: Record<string, { kind: string; parameters(event: string): Record<string, unknown>; /** The events it knows. Absent: all. */ knows?(event: string): boolean; so?: string }> = {
  stripe: { kind: "stripeTrigger", parameters: (e) => ({ events: [e] }) },
  jira: { kind: "jiraTrigger", parameters: (e) => ({ jiraVersion: "cloud", events: [/^(jira|comment|worklog|sprint|board|project|user|issuelink|option):?/.test(e) && e.includes(":") ? e : JIRA[words(e)] ?? "jira:issue_created"], additionalFields: {} }) },
  slack: { kind: "slackTrigger", knows: (e) => !!slackEvent(e), parameters: (e) => ({ trigger: [slackEvent(e)], watchWorkspace: true, options: {} }), so: "A Slack app sends its events to one address only. Where people also write to the agent in Slack, make a second Slack app for this one." },
};
/** Those n8n can check with its own crypto node: a plain signature of what was sent. */
const checked = (id: string) => (SIGNED[id]?.how ? undefined : SIGNED[id]);
const slackEvent = (e: string) => ["app_home_opened", "app_mention", "file_public", "file_share", "message", "channel_created", "team_join", "reaction_added"].find((x) => x === e || (x === "message" && e.startsWith("message.")));
const JIRA: Record<string, string> = { "issue created": "jira:issue_created", "issue updated": "jira:issue_updated", "issue deleted": "jira:issue_deleted", "comment created": "comment_created", "comment updated": "comment_updated" };
export interface Began { part: string; says: string; how: "own" | "code" | "not"; so?: string; next?: string }
export interface StartsAt {
  flow: Flow; whole: Whole; starts: { s: Start; i: number }[]; top: number; col: number; to: string; key: string; ways: Omit<Ways, "about">;
  settings: { id: string; name: string };
  /** More fields for what each one gives, as code over `event` and `result`. */ more?: string;
  /** The first part of every address and name here: "late-invoices". */ path: string;
}

/** Puts a trigger in for each, and what leads from it. `looks`: small workflows that read what a start has to know. */
export function addStarts(o: StartsAt): { lines: Record<number, Began>; looks: ToolFlow[] } {
  const { flow, whole, key } = o, lines: Record<number, Began> = {}, looks: ToolFlow[] = [], many = o.starts.length > 1;
  o.starts.forEach(({ s, i }, n) => {
    const y = o.top + n, no = many ? ` (${n + 1})` : "", says = startSays(s), does = "do" in s && s.do ? s.do : "";
    const plain = (with_: string[], lead = "") => [`// It begins by itself, so nobody is there to answer.`, ...(lead ? [lead] : []), `return [{ json: { front: null, session: "start:" + $execution.id, person: null, by: ${quoted(says)}, start: ${quoted(s.on)}, say: ${quoted(does)}${["", ...with_, ...(o.more ? [o.more] : [])].join(", ")} } }];`].join("\n"), item = (with_: string[], lead = "") => { const js = plain(with_, lead), h = helpersOf(js, [], STEPS); return code([h.first, js, h.rest].filter(Boolean).join("\n\n")); };
    const gives = (from: string, js: Record<string, unknown>, col = 3) => { const name = flow.add(`What it is to do${no}`, "code", js, [o.col + col, y]); flow.join(from, name); flow.join(name, o.to); };
    const headers: Partial<Node> = { webhookId: "", credentials: { httpHeaderAuth: { id: null, name: KEY } } };
    if (s.on === "schedule") { const t = flow.add(`On a timetable${no}`, "scheduleTrigger", { rule: { interval: [{ field: "cronExpression", expression: s.cron }] } }, [o.col, y]); gives(t, item([])); lines[i] = { part: t, how: "own", says: `A schedule, ${s.cron} in ${s.zone}` }; }
    else if (s.on === "webhook") { const path = s.path.replace(/^\//, ""), t = flow.add(`When it is called${no}`, "webhook", { httpMethod: "POST", path, authentication: "headerAuth", responseMode: "onReceived", options: {} }, [o.col, y], headers); gives(t, item(["event"], "const event = $input.first().json.body;")); lines[i] = { part: t, how: "own", says: `An address of its own, /webhook/${path}` }; }
    else if (s.on === "event") { const e = eventStart(o, s, y, no); gives(e.last, item(["event"], `const event = $input.first().json.event;`)); lines[i] = e.line; }
    else if (s.on === "email") {
      const outlook = whole.blueprint.platforms.some((p) => /outlook|microsoft-graph|microsoft-365/.test(p.id)) && !whole.blueprint.platforms.some((p) => /gmail|google/.test(p.id)), name = `Mail to ${s.address}${no}`;
      const t = outlook ? flow.add(name, "microsoftOutlookTrigger", { pollTimes: { item: [{ mode: "everyMinute" }] }, output: "raw", filters: {}, options: {} }, [o.col, y], { credentials: { microsoftOutlookOAuth2Api: { id: null, name: "Microsoft Outlook" } } }) : flow.add(name, "gmailTrigger", { pollTimes: { item: [{ mode: "everyMinute" }] }, simple: false, filters: { q: `to:${s.address}` }, options: {} }, [o.col, y], { credentials: { gmailOAuth2: { id: null, name: "Gmail" } } });
      gives(t, item(["event"], outlook ? `const m = $input.first().json, event = { from: m.from?.emailAddress?.address, to: (m.toRecipients ?? []).map((r) => r.emailAddress?.address), subject: m.subject, text: (m.body?.content ?? "").replace(/<[^>]+>/g, " ").trim() };\n// The mailbox may have mail for others.\nif (!event.to.some((a) => a?.toLowerCase() === ${quoted(s.address.toLowerCase())})) return [];` : `const m = $input.first().json, event = { from: m.from?.value?.[0]?.address, to: ${quoted(s.address)}, subject: m.subject, text: m.text };`));
      lines[i] = { part: t, how: "own", says: `Mail to ${s.address}, looked for every minute`, ...(outlook ? {} : { so: `It reads the mailbox that is signed in as Gmail. Where ${s.address} is another kind of mailbox, put n8n's trigger for it in its place.` }) };
    } else if (s.on === "file") {
      const [, home, folder] = /^([\w-]+):(.*)$/.exec(s.where) ?? [undefined, "", s.where], drive = /google/.test(home!) || (!home && whole.blueprint.platforms.some((p) => /google-drive/.test(p.id)));
      const one = /onedrive|sharepoint|microsoft/.test(home!) || (!home && whole.blueprint.platforms.some((p) => /onedrive|sharepoint|microsoft/.test(p.id))), name = `A new file in ${folder!.replace(/^\//, "") || "the folder"}${no}`;
      const t = drive ? flow.add(name, "googleDriveTrigger", { pollTimes: { item: [{ mode: "everyMinute" }] }, triggerOn: "specificFolder", folderToWatch: { __rl: true, mode: "list", value: "", cachedResultName: folder }, event: "fileCreated", options: {} }, [o.col, y], { credentials: { googleDriveOAuth2Api: { id: null, name: "Google Drive" } } })
        : one ? flow.add(name, "microsoftOneDriveTrigger", { pollTimes: { item: [{ mode: "everyMinute" }] }, event: "fileCreated", simple: true, watchFolder: true, folderId: { __rl: true, mode: "id", value: "", cachedResultName: folder }, options: {} }, [o.col, y], { credentials: { microsoftOneDriveOAuth2Api: { id: null, name: "Microsoft OneDrive" } } })
        : flow.add(name, "webhook", { httpMethod: "POST", path: `${o.path}/file${no.replace(/\D/g, "")}`, authentication: "headerAuth", responseMode: "onReceived", options: {} }, [o.col, y], headers);
      gives(t, item(["event"], drive || one ? `const f = $input.first().json, event = { name: f.name, id: f.id, link: f.webViewLink ?? f.webUrl, type: f.mimeType, size: f.size };` : `const event = $input.first().json.body;`));
      lines[i] = drive || one ? { part: t, how: "own", says: `A new file in ${folder}, looked for every minute`, so: "n8n knows a folder by its id: pick it in the node before it is published.", next: `Open "${flow.name}" in n8n and pick the folder ${folder} in "${t}"` } : { part: t, how: "own", says: `An address that is told of each new file in ${s.where}`, so: `n8n does not watch ${s.where}. Whatever puts the file there has to call this address with { name, link }.` };
    } else if (s.on === "nothing" || s.on === "condition") {
      const cron = s.on === "nothing" ? s.cron : everyCron(s.every), t = flow.add(s.on === "nothing" ? `When it is time to look${no}` : `Look at the figure${no}`, "scheduleTrigger", { rule: { interval: [{ field: "cronExpression", expression: cron }] } }, [o.col, y]);
      const look = toolFlow(whole, { name: `look_${o.path.split("/").at(-1)!.replace(/\W+/g, "_")}_${i + 1}`, use: `What is looked at to know whether there is a reason to start: ${says}.`, input: {}, steps: [{ id: "looked", call: s.call, ...(s.with ? { with: s.with } : {}) }] }, undefined, o.ways, key); looks.push(look);
      const set = flow.add(`Settings for the look${no}`, "executeWorkflow", { ...calling(o.settings, { asked: "={{ { } }}" }, { asked: "object" }), options: { waitForSubWorkflow: true } }, [o.col + 0.9, y]), zone = "zone" in s ? s.zone : "UTC";
      const see = flow.add(`Look${no}`, "executeWorkflow", { ...calling(look.flow, { about: `={{ { setting: $json.setting, today: $now.setZone(${quoted(zone)}).toISODate(), now: $now.toISO(), session: "look" } }}` }, { about: "object" }), options: { waitForSubWorkflow: true } }, [o.col + 1.8, y]);
      flow.join(t, set); flow.join(set, see);
      const scope = "const input = {}, steps = {}, person = {}, event = undefined, memory = undefined;", js = [
        `// ${says}: whether that is a reason to start.`, `const looked = $input.first().json, { setting } = $(${quoted(set)}).first().json, now = new Date().toISOString(), today = new Intl.DateTimeFormat("en-CA", { timeZone: ${quoted(zone)} }).format(new Date());`,
        `if (looked["not done"]) throw new Error(looked["not done"]);`, `const result = looked.result === "Done." ? undefined : looked.result; ${scope}`,
        ...(s.on === "nothing" ? [
          s.that ? `if (${condition(s.that)}) return [];` : `const some = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? Object.values(v).some((x) => Array.isArray(x) && x.length > 0) || (Object.keys(v).length > 0 && !Object.values(v).some(Array.isArray)) : !!v);\nif (some(result)) return [];`,
        ] : [
          `const seen = ${expression(`= ${s.figure}`)}, n = empty(seen) ? NaN : Number(seen), past = ${s.over !== undefined ? `n > ${s.over}` : `n < ${s.under}`};`, `if (Number.isNaN(n)) throw new Error(${quoted(`${s.figure} is not a number in the answer of ${s.call}`)});`,
          `// Once each time it passes the line, and not again until it has been back.`, `const kept = $getWorkflowStaticData("global"), was = kept[${quoted(`past ${i}`)}]; kept[${quoted(`past ${i}`)}] = past;`, `if (!past || was) return [];`,
        ]),
      ].join("\n"), last = plain(["result"]).split("\n").slice(1).join("\n"), h = helpersOf(`${js}\n${last}`, [], STEPS);
      gives(see, code(`${h.first ? `${h.first}\n\n` : ""}${js}\n${last}\n\n${h.rest}`), 2.8);
      lines[i] = { part: t, how: "own", says: s.on === "nothing" ? `A schedule, ${s.cron} in ${s.zone}, that looks and starts only where nothing is there` : `A look at the figure every ${s.every}, that starts once when it goes ${s.over !== undefined ? `over ${s.over}` : `under ${s.under}`}`, ...(s.on === "condition" ? { so: "n8n keeps whether the line was passed only for runs that begin by themselves, not for those started by hand while trying it." } : {}) };
    }
  });
  return { lines, looks };
}
/** The nearest timetable for "15 minutes", "2 hours", "1 day". */
function everyCron(s: string): string { const m = /^(\d+)\s*(minute|hour|day)s?$/.exec(s.trim()), n = Number(m?.[1] ?? 1); return m?.[2] === "minute" ? (n < 60 ? `*/${n} * * * *` : `0 */${Math.max(1, Math.round(n / 60))} * * *`) : m?.[2] === "day" ? `0 6 */${n} * *` : `0 */${Math.min(n, 23)} * * *`; }

/** Something that happened at a platform. Ends in items with `event`. */
export function eventStart(o: Pick<StartsAt, "flow" | "whole" | "col" | "path" | "ways">, s: { platform: string; event: string }, y: number, no: string): { last: string; line: Began } {
  const { flow, whole } = o, use = whole.blueprint.platforms.find((p) => (p.alias ?? p.id) === s.platform || p.id === s.platform), id = use?.id ?? s.platform, platform = whole.platforms[id]!, own = OWN[id]?.knows?.(s.event) === false ? undefined : OWN[id], login = use && loginOf(use, platform), name = `${s.event.replace(/[._]/g, " ")} in ${use ? loginName(whole, use) : s.platform}${no}`.slice(0, 90);
  if (own && login?.own && login.type) {
    const t = flow.add(name, own.kind, own.parameters(s.event), [o.col, y], { webhookId: "", credentials: { [login.type]: { id: null, name: loginName(whole, use!) } } }), last = flow.add(`The event${no}`, "code", code("return $input.all().map((i) => ({ json: { event: i.json.body ?? i.json } }));"), [o.col + 1, y]);
    flow.join(t, last);
    return { last, line: { part: t, how: "own", says: `n8n's own trigger for ${platform.name}, on ${s.event}`, so: ["An event that is sent twice starts it twice.", own.so ?? ""].filter(Boolean).join(" ") } };
  }
  const path = `${o.path}/${words(id).replaceAll(" ", "-")}-${words(s.event).replaceAll(" ", "-")}`, sign = checked(id), address = `/webhook/${path}`;
  const t = flow.add(name, "webhook", { httpMethod: "POST", path, responseMode: sign ? "responseNode" : "onReceived", options: sign ? { rawBody: true } : {} }, [o.col, y], { webhookId: "" });
  const pick = (from: string) => code([`// What ${platform.name} sent${SPLIT[id] ? ", taken apart: one call may hold several" : ""}.`, `const body = ${from};`, ...(SPLIT[id] ? [`const same = (a, b) => a.toLowerCase().replace(/[^a-z\\d]+/g, " ").trim() === b.toLowerCase().replace(/[^a-z\\d]+/g, " ").trim();`, `return ${SPLIT[id]}.filter((e) => same(e.name, ${quoted(s.event)})).map((e) => ({ json: { event: e.body } }));`] : ["return [{ json: { event: body } }];"])].join("\n"));
  const subscribe = `Tell ${platform.name} to send ${s.event} to https://<your n8n>${address}`;
  if (!sign) {
    const last = flow.add(`The event${no}`, "code", pick("$input.first().json.body"), [o.col + 1, y]); flow.join(t, last);
    return { last, line: { part: t, how: "own", says: `An address that ${platform.name} is told to send ${s.event} to, ${address}`, so: `${whole.facts[id]?.events?.signed ? `${platform.name} signs what it sends, and this does not check it, so whoever knows the address can start it.` : "Whoever knows the address can start it."} An event that is sent twice starts it twice.`, next: subscribe } };
  }
  const mark = flow.add(`Work out the signature${no}`, "crypto", { action: "hmac", type: "SHA256", binaryData: true, binaryPropertyName: "data", dataPropertyName: "expected", encoding: sign.encoding }, [o.col + 0.8, y], { credentials: { crypto: { id: null, name: `${platform.name} signing key` } } });
  const same = flow.add(`From ${platform.name}?${no}`, "if", { conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 3 }, combinator: "and", conditions: [{ id: uuid(`${flow.id}/${name}/same`), leftValue: `={{ $json.expected }}`, rightValue: `={{ ($(${quoted(t)}).first().json.headers[${quoted(sign.header)}] ?? "")${sign.before ? `.replace(${quoted(sign.before)}, "")` : ""} }}`, operator: { type: "string", operation: "equals", name: "filter.operator.equals" } }] }, options: {} }, [o.col + 1.5, y]);
  const yes = flow.add(`Taken${no}`, "respondToWebhook", { respondWith: "noData", options: { responseCode: 200 } }, [o.col + 2.2, y - 0.25]), noNode = flow.add(`Not from there${no}`, "respondToWebhook", { respondWith: "noData", options: { responseCode: 401 } }, [o.col + 2.2, y + 0.35]);
  const last = flow.add(`The event${no}`, "code", pick(`JSON.parse(Buffer.from($(${quoted(t)}).first().binary.data.data, "base64").toString("utf8"))`), [o.col + 2.7, y - 0.25]);
  flow.join(t, mark); flow.join(mark, same); flow.join(same, yes, 0); flow.join(same, noNode, 1); flow.join(yes, last);
  return { last, line: { part: t, how: "own", says: `An address that ${platform.name} is told to send ${s.event} to, ${address}. Its signature is checked first`, so: "An event that is sent twice starts it twice.", next: `${subscribe}, and keep its signing key in n8n as the login "${platform.name} signing key"` } };
}
/** Logins that starts need beside those of the platforms. */
export function startLogins(whole: Whole, starts: Start[]): { platform: string; name: string; kind: string }[] {
  const b = whole.blueprint, out: { platform: string; name: string; kind: string }[] = [];
  for (const s of starts) {
    if (s.on === "webhook") out.push({ platform: "webhook", name: KEY, kind: "httpHeaderAuth" });
    if (s.on === "event") { const use = b.platforms.find((p) => (p.alias ?? p.id) === s.platform || p.id === s.platform), id = use?.id ?? s.platform, own = OWN[id] && OWN[id].knows?.(s.event) !== false && use && loginOf(use, whole.platforms[id]!).own; if (own) out.push({ platform: s.platform, name: loginName(whole, use), kind: loginOf(use, whole.platforms[id]!).type }); else if (checked(id)) out.push({ platform: s.platform, name: `${whole.platforms[id]!.name} signing key`, kind: "crypto" }); }
    if (s.on === "email") out.push(b.platforms.some((p) => /outlook|microsoft-graph|microsoft-365/.test(p.id)) && !b.platforms.some((p) => /gmail|google/.test(p.id)) ? { platform: "outlook", name: "Microsoft Outlook", kind: "microsoftOutlookOAuth2Api" } : { platform: "email", name: "Gmail", kind: "gmailOAuth2" });
    if (s.on === "file") { if (/google/.test(s.where) || b.platforms.some((p) => /google-drive/.test(p.id))) out.push({ platform: "google-drive", name: "Google Drive", kind: "googleDriveOAuth2Api" }); else if (/onedrive|sharepoint|microsoft/.test(s.where) || b.platforms.some((p) => /onedrive|sharepoint|microsoft/.test(p.id))) out.push({ platform: "onedrive", name: "Microsoft OneDrive", kind: "microsoftOneDriveOAuth2Api" }); else out.push({ platform: "file", name: KEY, kind: "httpHeaderAuth" }); }
  }
  return out;
}
export type { Operation };
