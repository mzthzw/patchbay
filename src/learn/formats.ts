// Calls, chats and tickets as the tools people use write them out. Every one becomes the same thing: who spoke, when, and the
// words. Each JSON shape below was taken from the maker's public pages in December 2026, but for three noted beside them.
// A shape nobody listed is still read when it is a list of things with a speaker and some words.
import type { SourceKind, Who } from "./types.ts";

export interface Turn {
  words: string;
  /** What the file calls whoever spoke: a name, a number, an address. Taken out later where it is a person's. */
  label: string;
  /** Said by the file itself. */
  who?: Who;
  /** Milliseconds from the start, or a moment as 2026-03-31T14:02:00Z. */
  ms?: number; on?: string;
  inside?: true;
}
/** One conversation out of a file. A file may hold many. */
export interface Talk { kind: SourceKind; tool?: string; title?: string; on?: string; turns: Turn[]; /** What the tool noted beside it: status, tags, reason. */ notes?: Record<string, string> }

type Any = Record<string, any>;
const isObj = (x: unknown): x is Any => typeof x === "object" && x !== null && !Array.isArray(x);
const list = (x: unknown): Any[] => (Array.isArray(x) ? x.filter(isObj) : []);
const str = (x: unknown): string => (typeof x === "string" ? x : typeof x === "number" ? String(x) : "");

/** Words out of HTML mail or chat bodies, line breaks kept. */
export function plain(html: unknown): string {
  const s = str(html);
  if (!/<\/?[a-z][^>]*>|&[a-z#\d]+;/i.test(s)) return tidy(s);
  return tidy(s.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;|&rsquo;/g, "'").replace(/&pound;/g, "£").replace(/&euro;/g, "€")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, "&"));
}
const tidy = (s: string) => s.replace(/\r/g, "").replace(/[ \t ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** A moment from seconds, milliseconds or text. */
export function moment(x: unknown): string | undefined {
  const n = typeof x === "number" ? x : typeof x === "string" && /^\d{10}(\.\d+)?$|^\d{13}$/.test(x) ? +x : NaN;
  if (n > 1e9) return new Date(n > 1e11 ? n : n * 1000).toISOString();
  if (typeof x !== "string" || !/^\d{4}-\d\d-\d\d/.test(x)) return undefined;
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(x) ? x : x.replace(" ", "T") + (x.length > 10 ? "Z" : ""));
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** What a file calls a speaker, where it names the side and not the person. */
export function side(label: unknown): Who | undefined {
  const s = str(label).toLowerCase().replace(/[^\p{L} -]/gu, " ").trim();
  if (/^(ivr|acd|bot|system|machine|virtual (agent|assistant)|assistant|automated.*|auto ?responder|workflow|voicemail|chatbot|operator bot|robot)$/.test(s)) return "machine";
  if (/^(agent|admin|staff|support|advis[eo]r|representative|rep|operator|teammate|user agent|internal|employee|host|csr|clerk|colleague|handler|consultant|receptionist|reception|team ?mate|mitarbeiter(in)?|berater(in)?|conseill(er|ère)|agente|medewerker|konsultant(ka)?|live ?agent)( \w)?$/.test(s)) return "staff";
  if (/^(customer|client|caller|end[ -]?user|external|visitor|contact|requester|lead|guest|patient|kunde|kundin|klant|cliente?|borrower|supplier|buyer|shopper|member|passenger|tenant|klient(ka)?)( \w)?$/.test(s)) return "customer";
  return undefined;
}

// ---- subtitles

const clock = (s: string): number => { const p = s.trim().replace(",", ".").split(":").map(Number); return Math.round((p.length === 3 ? p[0]! * 3600 + p[1]! * 60 + p[2]! : p[0]! * 60 + p[1]!) * 1000); };
const NAMED = /^\s*(?:\[[^\]\n]{1,40}\]\s*)?([\p{Lu}\p{Lo}\d][\p{L}\p{M}\d .,'’()&@_-]{0,48}?)\s*:\s+(?=\S)/u;

/** WebVTT and SubRip. Teams writes <v Name>, Zoom "Name: words". Lines one after another by the same person are joined. */
export function subtitles(text: string): Turn[] {
  const turns: Turn[] = [];
  for (const cue of text.replace(/^\uFEFF/, "").replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = cue.split("\n"), t = lines.findIndex((l) => l.includes("-->"));
    if (t < 0) continue;
    const ms = clock(lines[t]!.split("-->")[0]!.trim()), body = lines.slice(t + 1).join("\n");
    const voices = [...body.matchAll(/<v(?:\.[\w.]+)?\s+([^>]+)>([\s\S]*?)(?=<v[\s.]|<\/v>|$)/g)];
    if (voices.length) { for (const v of voices) push(turns, { label: v[1]!.trim(), words: plain(v[2]!), ms }); continue; }
    const said = plain(body), named = NAMED.exec(said);
    if (named) push(turns, { label: named[1]!, words: said.slice(named[0].length), ms });
    else push(turns, { label: turns.at(-1)?.label ?? "", words: said, ms });
  }
  return turns;
}
function push(turns: Turn[], t: Turn): void {
  if (!t.words.trim()) return;
  const last = turns.at(-1);
  // Joined up to a length people would still call one turn.
  if (last && last.label === t.label && last.inside === t.inside && last.who === t.who && last.words.length + t.words.length < 1200 && t.ms !== undefined) { last.words += (/\n/.test(t.words) ? "\n" : " ") + t.words.trim(); return; }
  turns.push({ ...t, words: t.words.trim() });
}

// ---- plain text

const TIME = String.raw`\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[ap]\.?m\.?)?`, DAY = String.raw`(?:\d{1,4}[./-]\d{1,2}[./-]\d{1,4}|\d{1,2} \p{L}{3,9}\.? \d{4})`;
const WHO = String.raw`([\p{Lu}\p{Lo}\d+~][^:\n\[\]<>]{0,48}?)`;
/** The ways a line begins when somebody speaks, most telling first: [pattern, where the time is, where the name is]. */
const STARTS: [RegExp, number, number, number?][] = [
  // WhatsApp, both phones: "[12/05/2026, 14:03:22] Name: words" and "12/05/2026, 14:03 - Name: words"
  [new RegExp(String.raw`^\u200e?\[(${DAY}),? (${TIME})\] ~? ?${WHO}: ?`, "iu"), 2, 3, 1],
  [new RegExp(String.raw`^\u200e?(${DAY}),? (${TIME}) - ${WHO}: ?`, "iu"), 2, 3, 1],
  [new RegExp(String.raw`^[\[(]?(${TIME})[\])]?\s*[-–|]?\s*${WHO}\s*: ?`, "iu"), 1, 2],
  [new RegExp(String.raw`^${WHO}\s*[\[(](${TIME})[\])]\s*:? ?`, "iu"), 2, 1],
  [new RegExp(String.raw`^${WHO}\s*: ?`, "iu"), 0, 1],
];
/** "Name   0:03" on a line of its own, the words beneath: how Teams, Otter and Word save a transcript. */
const ALONE = new RegExp(String.raw`^${WHO}(?:\s{1,}|\t|, )(${TIME})\s*$`, "iu");
/** Words that end in a colon and are nobody's name. */
const NOBODY = /^(q|a|question|answer|note|notes|important|example|e\.?g|subject|from|to|cc|date|sent|re|step ?\d*|section ?\d*|version|owner|scope|purpose|policy|procedure|warning|tip|status|total|address|phone|email|tel|reason|summary|outcome|result|category|priority|call (id|date|time|reason|type)|duration|order|ref(erence)?|https?|\d+(\.\d+)*)$/i;

interface Started { label: string; words: string; ms?: number; on?: string }
function started(line: string): Started | undefined {
  for (const [re, time, who, day] of STARTS) {
    const m = re.exec(line);
    if (!m) continue;
    const label = m[who]!.trim();
    if (NOBODY.test(label) || label.split(/\s+/).length > 5 || /^\d+$/.test(label) || /[.!?]\s/.test(label)) return undefined;
    const at = time ? m[time]! : undefined, on = day ? dayAnd(m[day]!, at!) : undefined;
    return { label, words: line.slice(m[0].length), ...(on ? { on } : at ? { ms: clock24(at) } : {}) };
  }
  return undefined;
}
const clock24 = (t: string) => { const n = clock(t.replace(/\s?[ap]\.?m\.?$/i, "").replace(/\./g, ":")); return n + (/p\.?m/i.test(t) && n < 12 * 3600_000 ? 12 * 3600_000 : 0); };
/** Day first unless that cannot be: phones write the day as their country does, and nothing in the file says which. */
function dayAnd(day: string, time: string): string | undefined {
  const n = day.split(/[./-]/).map(Number);
  if (n.length !== 3 || n.some(Number.isNaN)) { const t = Date.parse(`${day} ${time} UTC`); return Number.isNaN(t) ? undefined : new Date(t).toISOString(); }
  let [y, m, d] = n[0]! > 31 ? [n[0]!, n[1]!, n[2]!] : [n[2]! < 100 ? 2000 + n[2]! : n[2]!, n[1]!, n[0]!];
  if (m > 12) [m, d] = [d, m];
  const t = Date.UTC(y, m - 1, d) + clock24(time);
  return Number.isNaN(t) ? undefined : new Date(t).toISOString();
}

/** A conversation written as text, or nothing when it reads like a document. */
export function spokenText(text: string): Turn[] | undefined {
  const lines = text.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n"), full = lines.filter((l) => l.trim());
  if (full.length < 2) return undefined;
  const alone = lines.map((l) => ALONE.exec(l.trim())).filter((m) => m && !NOBODY.test(m[1]!.trim()));
  if (alone.length >= 2 && alone.length >= full.length / 5) {
    const turns: Turn[] = [];
    let t: Turn | undefined;
    for (const l of lines) {
      const m = ALONE.exec(l.trim());
      if (m && !NOBODY.test(m[1]!.trim())) { if (t) push(turns, t); t = { label: m[1]!.trim(), words: "", ms: clock24(m[2]!) }; } else if (t && l.trim()) t.words += (t.words ? "\n" : "") + l.trim();
    }
    if (t) push(turns, t);
    if (new Set(turns.map((x) => x.label)).size >= 2) return turns;
  }
  const at = full.map(started), said = at.filter((x) => x !== undefined), by = new Map<string, number>();
  for (const s of said) by.set(s.label, (by.get(s.label) ?? 0) + 1);
  const again = [...by.values()].filter((n) => n > 1).length, timed = said.filter((s) => s.ms !== undefined || s.on).length;
  // Two sides taking turns: names that come back, over a fair part of the lines. A form with "Field: value" lines never comes back.
  if (by.size < 2 || by.size > 12 || said.length < (timed === said.length ? 2 : 3) || said.length < full.length * 0.3 || (again < 1 && said.length > by.size) || (again < 1 && by.size > 3) || (by.size > 3 && again < by.size / 2)) return undefined;
  const turns: Turn[] = [];
  for (const l of lines) {
    const s = l.trim() ? started(l.trim()) : undefined;
    if (s) turns.push({ label: s.label, words: s.words.trim(), ...(s.on ? { on: s.on } : s.ms !== undefined ? { ms: s.ms } : {}) });
    else if (turns.length && l.trim()) turns.at(-1)!.words += "\n" + l.trim();
  }
  return turns.map((t) => ({ ...t, words: t.words.trim() })).filter((t) => t.words && !/^<?(media|image|audio|video|sticker) omitted>?$/i.test(t.words));
}

/** Several conversations saved in one text, each under a line of its own: "=== Call 12 ===", "Ticket #4410". */
const HEAD = /^\s*(?:[=#*_-]{2,}\s*|#+\s*)?((?:call|chat|ticket|conversation|case|transcript|gespräch|appel|llamada)\b[ \t]*(?:id|no\.?|number|#)?[ \t]*[:#]?[ \t]*[\w./-]*\d[\w./-]*[^\n]{0,80}?)\s*[=#*_-]*\s*$/i;
export function severalTexts(text: string): { title: string; text: string }[] | undefined {
  const lines = text.replace(/\r/g, "").split("\n"), heads = lines.map((l, i) => ({ i, m: HEAD.exec(l) })).filter((h) => h.m && !started(lines[h.i]!.trim()));
  if (heads.length < 2) return undefined;
  const parts = heads.map((h, k) => ({ title: h.m![1]!.trim(), text: lines.slice(h.i + 1, heads[k + 1]?.i ?? lines.length).join("\n").trim() }));
  return parts.filter((p) => p.text).length >= 2 ? parts.filter((p) => p.text) : undefined;
}

// ---- letters

/** One letter with what it answers beneath it, as the letters it is made of, oldest first. */
export function letters(first: { from: string; date?: string; text: string }): Turn[] {
  const CUT = /^(?:On .{6,120}wrote:|Am .{6,120}schrieb.*:|Le .{6,120}a écrit\s?:|El .{6,120}escribió:|Op .{6,120}schreef.*:|Il .{6,120}ha scritto:|-{2,}\s*(?:Original Message|Ursprüngliche Nachricht|Message d'origine|Mensaje original)\s*-{2,}|_{10,}|From: .+)$/im;
  const turns: Turn[] = [];
  let label = first.from, on = first.date, rest = first.text.replace(/\r/g, "").replace(/^[ \t]*(?:>[ \t]?)+/gm, "");
  for (let n = 0; n < 40; n++) {
    const m = CUT.exec(rest), own = (m ? rest.slice(0, m.index) : rest).trim();
    if (own) turns.push({ label, words: tidy(own), ...(on ? { on } : {}) });
    if (!m) break;
    rest = rest.slice(m.index + m[0].length);
    const head = /^\s*(?:(?:From|Von|De|Van|Da|Sent|Gesendet|Envoyé|Date|Datum|To|An|À|Cc|Subject|Betreff|Objet)\s?: .*\n?)+/i.exec(m[0].startsWith("From:") ? m[0] + rest : rest)?.[0];
    if (head) {
      label = /^(?:From|Von|De|Van|Da)\s?: (.*)$/im.exec(head)?.[1]?.trim() ?? "";
      const d = /^(?:Sent|Gesendet|Envoyé|Date|Datum)\s?: (.*)$/im.exec(head)?.[1]; on = d ? moment(d) ?? late(d) : undefined;
      rest = m[0].startsWith("From:") ? (m[0] + rest).slice(head.length) : rest.slice(head.length);
    } else {
      const who = /(?:<([^>]+)>|,\s*([^,<]+?))\s*(?:<[^>]+>)?\s*(?:wrote|schrieb|a écrit|escribió|schreef|ha scritto)/i.exec(m[0]);
      label = (/\d{4},?.*?(?:\d\d:\d\d(?: [AP]M)?),?\s+(.+?)\s+(?:wrote|a écrit|escribió)/i.exec(m[0])?.[1] ?? who?.[1] ?? who?.[2] ?? "").trim();
      on = undefined;
    }
  }
  return turns.reverse();
}
const late = (s: string) => { const t = Date.parse(s); return Number.isNaN(t) ? undefined : new Date(t).toISOString(); };

// ---- exports as JSON

interface Shape { tool: string; is(x: Any): boolean; take(x: Any): Talk | undefined }
const known = (users: Any[]) => new Map(users.map((u) => [str(u.id ?? u.speakerId ?? u.user_id), u]));

/** Most telling first: each is told by names no other export has together. */
const SHAPES: Shape[] = [
  // developer.zendesk.com, ticket comments. `users` is there when the export was made with them side by side.
  { tool: "Zendesk", is: (x) => list(x.comments ?? x.ticket?.comments).some((c) => "author_id" in c && ("public" in c || "plain_body" in c)), take(x) {
    const t = x.ticket ?? x, users = known(list(x.users)), cs = list(x.comments ?? t.comments), first = str(t.requester_id ?? cs.find((c) => c.public !== false)?.author_id);
    return { kind: "ticket", title: str(t.subject), ...at(t.created_at ?? cs[0]?.created_at), notes: notes(t, ["status", "priority", "type", "tags"]), turns: cs.map((c) => {
      const u = users.get(str(c.author_id)), role = u?.role === "end-user" ? "customer" : u?.role ? "staff" : str(c.author_id) === first ? "customer" : "staff";
      return { label: str(u?.name) || str(c.author_id), who: c.public === false ? "staff" : role, words: plain(c.plain_body ?? c.html_body ?? c.body), ...at(c.created_at), ...(c.public === false ? { inside: true as const } : {}) };
    }) };
  } },
  // developers.intercom.com, conversations
  { tool: "Intercom", is: (x) => x.type === "conversation" || isObj(x.conversation_parts), take(x) {
    const who = (a: Any | undefined): Who => (a?.type === "bot" ? "machine" : a?.type === "admin" || a?.type === "team" ? "staff" : "customer");
    const one = (p: Any, on: unknown, inside?: boolean): Turn => ({ label: str(p.author?.name) || str(p.author?.email) || str(p.author?.type), who: who(p.author), words: plain(p.body), ...at(on), ...(inside ? { inside: true as const } : {}) });
    const parts = list(x.conversation_parts?.conversation_parts);
    return { kind: "chat", title: plain(x.title ?? x.source?.subject), ...at(x.created_at), notes: notes(x, ["state", "priority"]), turns: [...(x.source ? [one(x.source, x.created_at)] : []), ...parts.filter((p) => p.body).map((p) => one(p, p.created_at, p.part_type === "note"))] };
  } },
  // developers.freshdesk.com, conversations of a ticket
  { tool: "Freshdesk", is: (x) => list(x.conversations).some((c) => "incoming" in c), take: (x) => ({ kind: "ticket", title: str(x.subject), ...at(x.created_at), notes: notes({ ...x, status: ({ 2: "open", 3: "pending", 4: "resolved", 5: "closed" } as Any)[str(x.status)] ?? x.status }, ["status", "type", "tags"]), turns: [
    ...(x.description_text || x.description ? [{ label: str(x.requester?.name) || str(x.requester_id) || "customer", who: "customer" as const, words: plain(x.description_text ?? x.description), ...at(x.created_at) }] : []),
    ...list(x.conversations).map((c) => ({ label: str(c.from_email) || str(c.user_id), who: c.incoming ? "customer" as const : "staff" as const, words: plain(c.body_text ?? c.body), ...at(c.created_at), ...(c.private ? { inside: true as const } : {}) }))] }) },
  // developer.helpscout.com, threads of a conversation
  { tool: "Help Scout", is: (x) => list(x._embedded?.threads ?? x.threads).some((t) => isObj(t.createdBy)), take: (x) => ({ kind: "ticket", title: str(x.subject), ...at(x.createdAt), notes: notes(x, ["status", "tags"]), turns: list(x._embedded?.threads ?? x.threads).filter((t) => t.type !== "lineitem").sort((a, b) => (str(a.createdAt) < str(b.createdAt) ? -1 : 1)).map((t) => ({ label: str(t.createdBy.email) || str(t.createdBy.first) || str(t.createdBy.id), who: t.createdBy.type === "customer" ? "customer" : "staff", words: plain(t.body), ...at(t.createdAt), ...(t.type === "note" ? { inside: true as const } : {}) })) }) },
  // dev.frontapp.com, messages of a conversation
  { tool: "Front", is: (x) => list(x._results ?? x.messages).some((m) => "is_inbound" in m), take: (x) => ({ kind: "email", title: str(x.subject ?? list(x._results)[0]?.subject), turns: list(x._results ?? x.messages).sort((a, b) => a.created_at - b.created_at).map((m) => ({ label: str(m.author?.email ?? list(m.recipients).find((r) => r.role === "from")?.handle) || "customer", who: m.is_inbound ? "customer" : "staff", words: plain(m.text ?? m.body), ...at(m.created_at) })) }) },
  // platform.text.com, chats of LiveChat
  { tool: "LiveChat", is: (x) => list(x.threads ?? (x.thread ? [x.thread] : [])).some((t) => Array.isArray(t.events)) && Array.isArray(x.users), take(x) {
    const users = known(list(x.users)), ts = list(x.threads ?? [x.thread]);
    return { kind: "chat", ...at(ts[0]?.created_at), notes: { tags: ts.flatMap((t) => t.tags ?? []).join(", ") }, turns: ts.flatMap((t) => list(t.events)).filter((e) => e.type === "message" && e.text).map((e) => ({ label: str(users.get(str(e.author_id))?.name) || str(e.author_id), who: users.get(str(e.author_id))?.type === "customer" ? "customer" : "staff", words: plain(e.text), ...at(e.created_at), ...(e.visibility === "agents" ? { inside: true as const } : {}) })) };
  } },
  // help.gong.io: a monologue is a speaker and sentences, times in milliseconds. Who is who is in `parties` of the other call.
  { tool: "Gong", is: (x) => list(x.transcript).some((m) => "speakerId" in m && Array.isArray(m.sentences)), take(x) {
    const by = known(list(x.parties ?? x.call?.parties).map((p) => ({ ...p, id: p.speakerId })));
    return { kind: "call", title: str(x.title ?? x.metaData?.title), ...at(x.started ?? x.metaData?.started), turns: join(list(x.transcript).map((m) => { const p = by.get(str(m.speakerId)); return { label: str(p?.name) || str(m.speakerId), ...(p?.affiliation === "Internal" ? { who: "staff" as const } : p?.affiliation === "External" ? { who: "customer" as const } : {}), ms: Number(list(m.sentences)[0]?.start ?? 0), words: list(m.sentences).map((s) => str(s.text)).join(" ") }; })) };
  } },
  // docs.aws.amazon.com, Contact Lens `Transcript`; chats carry `AbsoluteTime`. The file from post-call analysis has the same names (from its API page, not from a file).
  { tool: "Amazon Connect", is: (x) => list(x.Transcript).some((t) => "ParticipantId" in t || "ParticipantRole" in t), take(x) {
    const roles = new Map(list(x.Participants).map((p) => [str(p.ParticipantId), str(p.ParticipantRole)])), chat = list(x.Transcript).some((t) => t.AbsoluteTime);
    return { kind: chat ? "chat" : "call", ...at(x.CustomerMetadata?.InitiationTimestamp), turns: join(list(x.Transcript).filter((t) => t.Content).map((t) => { const role = str(t.ParticipantRole) || roles.get(str(t.ParticipantId)) || str(t.ParticipantId); return { label: str(t.DisplayName) || role, ...is(role), words: plain(t.Content), ...(t.AbsoluteTime ? at(t.AbsoluteTime) : { ms: Number(t.BeginOffsetMillis ?? 0) }) }; })) };
  } },
  // Genesys Cloud: names from its developer forum, not from a reference page. "internal" also covers machines before a person answers.
  { tool: "Genesys Cloud", is: (x) => list(x.transcripts).some((t) => Array.isArray(t.phrases)), take(x) {
    const ps = list(x.transcripts).flatMap((t) => list(t.phrases)), t0 = Number(ps[0]?.startTimeMs ?? 0);
    return { kind: x.mediaType && x.mediaType !== "call" ? "chat" : "call", ...at(x.startTime ?? ps[0]?.startTimeMs), turns: join(ps.map((p) => ({ label: str(p.participantPurpose), ...is(p.participantPurpose), words: str(p.text ?? p.decoratedText), ms: Number(p.startTimeMs ?? 0) - t0 }))) };
  } },
  // developers.dialpad.com, lines of a call
  { tool: "Dialpad", is: (x) => list(x.lines).some((l) => "content" in l && "contact_id" in l), take: (x) => ({ kind: "call", ...at(list(x.lines)[0]?.time), turns: list(x.lines).filter((l) => l.type === "transcript" || !l.type).map((l) => ({ label: str(l.name), who: l.user_id ? "staff" : l.contact_id ? "customer" : "unknown", words: str(l.content), ...at(l.time) })) }) },
  // twilio.com, sentences: a channel to each side and nothing to say which is which
  { tool: "Twilio", is: (x) => list(x.sentences).some((s) => "media_channel" in s), take: (x) => ({ kind: "call", turns: join(list(x.sentences).map((s) => ({ label: `Speaker ${s.media_channel}`, words: str(s.transcript), ms: secs(s.start_time) }))) }) },
  // developers.deepgram.com, utterances
  { tool: "Deepgram", is: (x) => Array.isArray(x.results?.utterances), take: (x) => ({ kind: "call", ...at(x.metadata?.created), turns: join(list(x.results.utterances).map((u) => ({ label: `Speaker ${u.speaker ?? u.channel}`, words: str(u.transcript), ms: secs(u.start) }))) }) },
  // assemblyai.com, utterances, in milliseconds
  { tool: "AssemblyAI", is: (x) => list(x.utterances).some((u) => "speaker" in u && "text" in u), take: (x) => ({ kind: "call", turns: join(list(x.utterances).map((u) => ({ label: `Speaker ${u.speaker}`, words: str(u.text), ms: Number(u.start) }))) }) },
  // learn.microsoft.com, batch transcription
  { tool: "Azure Speech", is: (x) => Array.isArray(x.recognizedPhrases), take: (x) => ({ kind: "call", ...at(x.timestamp), turns: join(list(x.recognizedPhrases).sort((a, b) => a.offsetInTicks - b.offsetInTicks).map((p) => ({ label: `Speaker ${p.speaker ?? p.channel}`, words: str(p.nBest?.[0]?.display), ms: Math.round(Number(p.offsetInTicks) / 1e4) }))) }) },
  // Whisper's own file: no speakers at all. From the open source program's output, not a page.
  { tool: "Whisper", is: (x) => list(x.segments).some((s) => "text" in s && "start" in s), take: (x) => ({ kind: "call", turns: join(list(x.segments).map((s) => ({ label: s.speaker === undefined ? "" : `Speaker ${s.speaker}`, words: str(s.text).trim(), ms: secs(s.start) }))) }) },
];
const at = (x: unknown): { on?: string } => { const on = moment(x); return on ? { on } : {}; };
const is = (role: unknown): { who?: Who } => { const who = side(role); return who ? { who } : {}; };
const secs = (x: unknown) => Math.round(Number(str(x) || 0) * 1000);
const join = (ts: Turn[]): Turn[] => { const out: Turn[] = []; for (const t of ts) push(out, t); return out; };
function notes(x: Any, names: string[]): Record<string, string> {
  return Object.fromEntries(names.map((n) => [n, Array.isArray(x[n]) ? x[n].filter((v: unknown) => typeof v !== "object").join(", ") : str(x[n])] as const).filter(([, v]) => v));
}

const SAID = ["text", "body", "content", "message", "transcript", "words", "utterance", "Body", "Text", "Content", "comment"], SPOKE = ["speaker", "role", "author", "from", "sender", "user", "name", "participant", "speakerName", "speaker_name", "agent", "type"], WHEN = ["created_at", "createdAt", "timestamp", "time", "ts", "date", "sent_at", "start", "startTime", "start_time", "offset"];
/** Any list of things with somebody and some words. */
function loose(xs: Any[]): Turn[] | undefined {
  if (xs.length < 2) return undefined;
  const pick = (names: string[], ok: (v: unknown) => boolean) => names.find((n) => xs.filter((x) => ok(x[n])).length > xs.length * 0.8);
  const words = pick(SAID, (v) => typeof v === "string" && v.length > 0), who = pick(SPOKE, (v) => typeof v === "string" || typeof v === "number" || isObj(v)), when = pick(WHEN, (v) => typeof v === "string" || typeof v === "number");
  if (!words || !who || words === who) return undefined;
  const name = (v: unknown) => (isObj(v) ? str(v.name ?? v.email ?? v.id ?? v.type) : str(v));
  if (new Set(xs.map((x) => name(x[who]))).size > Math.max(4, xs.length * 0.7)) return undefined;
  return xs.map((x) => {
    const w = isObj(x[who]) ? side(x[who].type ?? x[who].role) : side(x[who]) ?? side(x.role ?? x.type), t = when ? x[when] : undefined, on = moment(t);
    return { label: name(x[who]), ...(w ? { who: w } : {}), words: plain(x[words]), ...(on ? { on } : typeof t === "number" ? { ms: t < 36000 && xs.some((y) => !Number.isInteger(y[when!])) ? Math.round(t * 1000) : t } : {}) };
  }).filter((t) => t.words);
}

/** Slack's export: a file for each day of a channel. A thread is one conversation; so is a message nobody answered. */
function slack(xs: Any[]): Talk[] {
  const by = new Map<string, Any[]>();
  for (const m of xs) if (m.type === "message" && m.text && !m.subtype?.startsWith("channel_")) by.set(str(m.thread_ts ?? m.ts), [...(by.get(str(m.thread_ts ?? m.ts)) ?? []), m]);
  return [...by.values()].map((ms) => ({ kind: "chat", tool: "Slack", ...at(ms[0]!.ts), turns: ms.map((m) => ({ label: str(m.user_profile?.real_name) || str(m.user) || "bot", ...(m.bot_id ? { who: "machine" as const } : {}), words: plain(m.text), ...at(m.ts) })) }));
}

/** Every conversation in an export, or none when it is something else. */
export function exported(x: unknown, depth = 0): Talk[] {
  if (depth > 3) return [];
  if (Array.isArray(x)) {
    const xs = list(x);
    if (xs.some((m) => m.type === "message" && typeof m.ts === "string" && "text" in m)) return slack(xs);
    for (const s of SHAPES) if (xs.length && xs.filter((y) => s.is(y)).length > xs.length / 2) return xs.flatMap((y) => exported(y, depth + 1));
    const one = loose(xs);
    if (one) return [{ kind: one.some((t) => t.ms !== undefined) ? "call" : "chat", turns: one }];
    return xs.flatMap((y) => exported(y, depth + 1));
  }
  if (!isObj(x)) return [];
  // Gong hands transcripts and the people in them over in two answers. Side by side they are put together.
  if (Array.isArray(x.callTranscripts)) { const calls = known(list(x.calls).map((c) => ({ ...c, id: c.metaData?.id ?? c.id }))); return list(x.callTranscripts).flatMap((t) => exported({ ...calls.get(str(t.callId)), ...t }, depth + 1)); }
  for (const s of SHAPES) if (s.is(x)) { const t = s.take(x); if (t && (t.turns = t.turns.filter((y) => y.words)).length) return [{ ...clean(t), tool: s.tool }]; }
  for (const key of ["messages", "turns", "transcript", "conversation", "entries", "events", "utterances", "dialogue", "dialog", "items", "lines", "data", "comments"]) {
    const turns = Array.isArray(x[key]) ? loose(list(x[key])) : undefined;
    if (turns) return [clean({ kind: x.recording || x.duration !== undefined || turns.some((t) => t.ms !== undefined) ? "call" : "chat", title: str(x.subject ?? x.title), ...at(x.created_at ?? x.date ?? x.started_at ?? x.start_time), notes: notes(x, ["status", "tags", "outcome", "reason", "channel"]), turns })];
    if (typeof x[key] === "string" && spokenText(x[key])) return [clean({ kind: "call", title: str(x.subject ?? x.title), ...at(x.created_at ?? x.date), turns: spokenText(x[key])! })];
  }
  for (const key of ["tickets", "conversations", "chats", "calls", "results", "data", "records", "items", "cases"]) if (Array.isArray(x[key])) { const all = exported(x[key], depth + 1); if (all.length) return all; }
  return [];
}
function clean(t: Talk): Talk { if (!t.title) delete t.title; if (t.notes && !Object.keys(t.notes).some((k) => t.notes![k])) delete t.notes; return t; }

/** An automation somebody runs today, by its own export: the name of each step. */
export function automation(x: unknown): { tool: string; title: string; steps: string[] } | undefined {
  if (!isObj(x)) return undefined;
  if (Array.isArray(x.nodes) && isObj(x.connections)) return { tool: "n8n", title: str(x.name), steps: list(x.nodes).filter((n) => !/stickyNote/.test(str(n.type))).map((n) => `${str(n.name)} (${str(n.type).replace(/^.*\./, "")})`) };
  if (Array.isArray(x.flow) && x.metadata) return { tool: "Make", title: str(x.name), steps: list(x.flow).map((n) => str(n.module)) };
  const logic = x.definition?.actions ?? x.properties?.definition?.actions;
  if (isObj(logic)) return { tool: "Power Automate", title: str(x.properties?.displayName ?? x.name), steps: Object.keys(logic).map((k) => k.replace(/_/g, " ")) };
  if (Array.isArray(x.zaps)) return { tool: "Zapier", title: str(x.zaps[0]?.title), steps: x.zaps.flatMap((z: Any) => Object.values(z.nodes ?? {}).map((n: any) => `${str(n.selected_api)} ${str(n.action)}`.trim())) };
  return undefined;
}
