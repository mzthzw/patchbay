// Files as people have them, brought in: what each is, who speaks, and one conversation at a time. Everybody here is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { piecesOf, settle, kindOfDocument, type Piece } from "../../src/learn/bring.ts";

const file = (name: string, text: string | object) => ({ name, data: new TextEncoder().encode(typeof text === "string" ? text : JSON.stringify(text)) });
const one = async (name: string, text: string | object): Promise<Piece> => { const all = await piecesOf(file(name, text)); assert.equal(all.length, 1, JSON.stringify(all).slice(0, 300)); return all[0]!; };
const sides = (p: Piece) => p.talk!.turns.map((t) => t.who ?? t.label);
const who = (ps: Piece[]) => settle(ps).map((s) => s.opened.lines.map((l) => l.who));

test("each main tool's export is known by its own shape, with who is staff and what is only for staff", async () => {
  const t = "2026-03-02T10:00:00Z", cases: [string, object, string, string, string[]][] = [
    ["zendesk.json", { ticket: { subject: "Late", requester_id: 7, created_at: t, status: "solved" }, comments: [{ author_id: 7, public: true, plain_body: "Where is it?", created_at: t }, { author_id: 9, public: false, plain_body: "Check the depot", created_at: t }, { author_id: 9, public: true, plain_body: "On its way", created_at: t }], users: [{ id: 7, name: "Orla Venn", role: "end-user" }, { id: 9, name: "Sam Pike", role: "agent" }] }, "Zendesk", "ticket", ["customer", "staff", "staff"]],
    ["intercom.json", { type: "conversation", created_at: 1772445600, source: { body: "<p>Hello</p>", author: { type: "user", name: "Orla" } }, conversation_parts: { conversation_parts: [{ part_type: "comment", body: "<p>Hi</p>", author: { type: "bot", name: "Fin" }, created_at: 1772445660 }, { part_type: "comment", body: "Hello from us", author: { type: "admin", name: "Sam" }, created_at: 1772445720 }] } }, "Intercom", "chat", ["customer", "machine", "staff"]],
    ["fresh.json", { subject: "Bill", description_text: "It is wrong", status: 4, created_at: t, conversations: [{ body_text: "Looking", incoming: false, private: false, user_id: 3, created_at: t }, { body_text: "Thanks", incoming: true, private: false, user_id: 5, created_at: t }] }, "Freshdesk", "ticket", ["customer", "staff", "customer"]],
    ["scout.json", { subject: "Hi", createdAt: t, _embedded: { threads: [{ type: "message", createdBy: { type: "user", email: "sam@fir.example" }, body: "Yes", createdAt: "2026-03-02T11:00:00Z" }, { type: "customer", createdBy: { type: "customer", email: "o@mail.example" }, body: "Can I?", createdAt: t }] } }, "Help Scout", "ticket", ["customer", "staff"]],
    ["front.json", { _results: [{ is_inbound: false, created_at: 200, text: "Yes", author: { email: "sam@fir.example" } }, { is_inbound: true, created_at: 100, text: "Can I?", recipients: [{ role: "from", handle: "o@mail.example" }] }] }, "Front", "email", ["customer", "staff"]],
    ["livechat.json", { users: [{ id: "c", type: "customer", name: "Orla" }, { id: "a", type: "agent", name: "Sam" }], threads: [{ created_at: t, events: [{ type: "message", author_id: "c", text: "Hi", created_at: t }, { type: "message", author_id: "a", text: "Hello", created_at: t }] }] }, "LiveChat", "chat", ["customer", "staff"]],
    ["gong.json", { callTranscripts: [{ callId: "1", transcript: [{ speakerId: "10", sentences: [{ start: 0, end: 900, text: "Good morning." }] }, { speakerId: "20", sentences: [{ start: 1000, end: 2000, text: "Morning." }] }] }], calls: [{ metaData: { id: "1", title: "Renewal", started: t }, parties: [{ speakerId: "10", name: "Sam", affiliation: "Internal" }, { speakerId: "20", name: "Orla", affiliation: "External" }] }] }, "Gong", "call", ["staff", "customer"]],
    ["connect.json", { Participants: [{ ParticipantId: "A", ParticipantRole: "AGENT" }, { ParticipantId: "C", ParticipantRole: "CUSTOMER" }], Transcript: [{ ParticipantId: "A", Content: "Hello", BeginOffsetMillis: 0 }, { ParticipantId: "C", Content: "Hi", BeginOffsetMillis: 1200 }] }, "Amazon Connect", "call", ["staff", "customer"]],
    ["genesys.json", { transcripts: [{ phrases: [{ text: "Hello", participantPurpose: "agent", startTimeMs: 1772445600000 }, { text: "Hi", participantPurpose: "external", startTimeMs: 1772445602000 }] }] }, "Genesys Cloud", "call", ["staff", "customer"]],
    ["dialpad.json", { lines: [{ type: "transcript", content: "Hello", name: "Sam", user_id: "1", contact_id: null, time: t }, { type: "transcript", content: "Hi", name: "Orla", user_id: null, contact_id: "2", time: t }] }, "Dialpad", "call", ["staff", "customer"]],
    ["twilio.json", { sentences: [{ media_channel: 1, transcript: "Hello", start_time: "0.4" }, { media_channel: 2, transcript: "Hi", start_time: "2.1" }] }, "Twilio", "call", ["Speaker 1", "Speaker 2"]],
    ["deepgram.json", { metadata: { created: t }, results: { utterances: [{ speaker: 0, transcript: "Hello", start: 0.2 }, { speaker: 1, transcript: "Hi", start: 1.5 }] } }, "Deepgram", "call", ["Speaker 0", "Speaker 1"]],
    ["assembly.json", { utterances: [{ speaker: "A", text: "Hello", start: 200 }, { speaker: "B", text: "Hi", start: 1500 }] }, "AssemblyAI", "call", ["Speaker A", "Speaker B"]],
    ["azure.json", { timestamp: t, recognizedPhrases: [{ speaker: 1, offsetInTicks: 2e6, nBest: [{ display: "Hello" }] }, { speaker: 2, offsetInTicks: 9e6, nBest: [{ display: "Hi" }] }] }, "Azure Speech", "call", ["Speaker 1", "Speaker 2"]],
  ];
  for (const [name, x, tool, kind, w] of cases) { const p = await one(name, x); assert.deepEqual([p.tool, p.kind, sides(p)], [tool, kind, w], name); }
  const z = await one("zendesk.json", cases[0]![1]); assert.equal(z.talk!.turns[1]!.inside, true); assert.equal(z.notes?.status, "solved"); assert.equal(z.on?.slice(0, 10), "2026-03-02");
  const many = await piecesOf(file("export.jsonl", [cases[0]![1], cases[0]![1]].map((x) => JSON.stringify(x)).join("\n"))); assert.equal(many.length, 2);
});

test("transcripts as subtitles and as plain text, the ways the usual tools save them", async () => {
  const teams = await one("call.vtt", "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v Sam Pike>Good morning, Fir Parcels.</v>\n\n00:00:03.200 --> 00:00:05.000\n<v Orla Venn>Hi, my parcel is late.</v>\n");
  assert.deepEqual(teams.talk!.turns.map((t) => [t.label, t.ms]), [["Sam Pike", 1000], ["Orla Venn", 3200]]);
  const zoom = await one("zoom.srt", "1\n00:00:01,000 --> 00:00:02,000\nSam Pike: Good morning\n\n2\n00:00:02,500 --> 00:00:03,000\nSam Pike: Fir Parcels\n\n3\n00:00:04,000 --> 00:00:05,000\nOrla Venn: Hello");
  assert.equal(zoom.talk!.turns.length, 2); assert.equal(zoom.talk!.turns[0]!.words, "Good morning Fir Parcels");
  const texts: [string, string, string][] = [
    ["whatsapp", "[12/05/2026, 14:03:22] Orla: hi is it open today\n[12/05/2026, 14:04:01] Fir Desk: Hello, yes until 6\nand tomorrow from 9\n[12/05/2026, 14:05:10] Orla: great", "chat"],
    ["android", "12/05/2026, 14:03 - Orla: hi is it open today\n12/05/2026, 14:04 - Fir Desk: Hello, yes until 6\n12/05/2026, 14:05 - Orla: great", "chat"],
    ["otter", "Sam Pike  0:03\nGood morning, how can I help?\n\nOrla Venn  0:07\nMy parcel is late.\n\nSam Pike  0:12\nI will look.", "call"],
    ["colon", "Agent: Thank you for calling Fir Parcels\nCustomer: hi, my parcel is late\nAgent: I will look\nCustomer: thanks", "call"],
    ["timed", "[00:01] Agent: Hello\n[00:04] Customer: hi\n[00:09] Agent: I will look", "call"],
  ];
  for (const [name, text, kind] of texts) { const p = await one(`${name}.txt`, text); assert.equal(p.kind, kind, name); assert.equal(new Set(p.talk!.turns.map((t) => t.label)).size, 2, name); }
  assert.match((await one("whatsapp.txt", texts[0]![1])).talk!.turns[1]!.words, /tomorrow from 9/);
  assert.equal((await one("whatsapp.txt", texts[0]![1])).on?.slice(0, 10), "2026-05-12");
  const two = await piecesOf(file("calls.txt", "=== Call 12 ===\nAgent: Hello\nCustomer: hi\nAgent: bye\n\n=== Call 13 ===\nAgent: Hello\nCustomer: ho\nAgent: bye")); assert.equal(two.length, 2);
});

test("letters: the answers under a letter are turns of their own, and a mailbox is put together by matter", async () => {
  const eml = "From: Sam Pike <refunds@fir.example>\nTo: o.venn@mail.example\nSubject: Re: Late parcel\nDate: Mon, 02 Mar 2026 11:00:00 +0000\nContent-Type: text/plain\n\nWe will pay it back.\n\nOn Mon, 2 Mar 2026 at 10:00, Orla Venn <o.venn@mail.example> wrote:\n> My parcel is late.\n> Can I have my money back?\n";
  const p = await one("a.eml", eml); assert.equal(p.kind, "email"); assert.equal(p.talk!.turns.length, 2); assert.match(p.talk!.turns[0]!.words, /money back/);
  const m = (from: string, to: string, s: string, d: string, b: string) => `From x@y Mon Mar  2 10:00:00 2026\nFrom: ${from}\nTo: ${to}\nSubject: ${s}\nDate: ${d}\n\n${b}\n\n`;
  const box = await piecesOf(file("all.mbox", m("o@mail.example", "help@fir.example", "Late", "Mon, 02 Mar 2026 10:00:00 +0000", "Where is it?") + m("help@fir.example", "o@mail.example", "Re: Late", "Mon, 02 Mar 2026 11:00:00 +0000", "On its way.") + m("p@post.example", "help@fir.example", "Late", "Mon, 02 Mar 2026 12:00:00 +0000", "Mine too?")));
  assert.deepEqual(box.map((b) => b.talk!.turns.length).sort(), [1, 2]);
});

test("tables: decisions, conversations spread over rows, a conversation in a cell, and only a table", async () => {
  const d = await one("refunds.csv", "ref,days late,value,decision\nA1,6,80,refunded\nA2,1,20,refused\n"); assert.equal(d.kind, "decisions"); assert.deepEqual(d.columns, ["ref", "days late", "value", "decision"]); assert.equal(d.lines![1]!.at, "row 2");
  const rows = await piecesOf(file("chats.csv", "ticket id,sender,message,time\n1,customer,hi there,2026-03-02 10:00\n1,agent,hello,2026-03-02 10:01\n2,customer,help,2026-03-02 10:00\n2,agent,yes,2026-03-02 10:02\n")); assert.equal(rows.length, 2); assert.deepEqual(rows.map(sides), [["customer", "staff"], ["customer", "staff"]]);
  const cell = await piecesOf(file("calls.csv", 'call id,reason,transcript\n1,late,"Agent: Hello, Fir Parcels here\nCustomer: hi my parcel is late\nAgent: I will look at it now"\n2,lost,"Agent: Hello, Fir Parcels here\nCustomer: hi my parcel is lost\nAgent: I will look at it now"\n')); assert.equal(cell.length, 2); assert.equal(cell[0]!.notes?.reason, "late");
  assert.equal((await one("prices.csv", "size,price\nsmall,4\nlarge,9\n")).kind, "sheet");
});

test("documents: what each is, and a place for every line that is there once", async () => {
  const p = await one("refund policy.md", "# Refund policy\n\nVersion 3\n\n## 4 Late parcels\n\n4.1 A customer may claim when a parcel is more than 5 days late.\n\n4.2 The claim must be made within 14 days.\n\n- Business accounts are not covered.\n");
  assert.equal(p.kind, "policy"); const ats = p.lines!.map((l) => l.at).filter(Boolean); assert.equal(new Set(ats).size, ats.length); assert.ok(p.lines!.some((l) => l.at === "4.2" && /within 14 days/.test(l.words)));
  assert.equal(kindOfDocument("How to pay a claim", "1. Open the claim\n2. Check the amount\n3. Send it"), "procedure");
  const n = await one("flow.json", { name: "Refunds", nodes: [{ name: "New ticket", type: "n8n-nodes-base.zendeskTrigger" }], connections: {} }); assert.deepEqual([n.kind, n.tool, n.lines![0]!.words], ["automation", "n8n", "New ticket (zendeskTrigger)"]);
});

test("what cannot be read says so and what to do, and the rest goes on", async () => {
  for (const [name, data, says] of [["call.mp3", "x", /transcript is needed/], ["a.json", "{oops", /damaged/], ["b.txt", "", /empty/], ["c.json", { a: 1 }, /no conversation/]] as const) { const p = await one(name, data); assert.match(p.failed!, says); assert.equal(settle([p])[0]!.source.state, "failed"); }
});

test("staff are told from customers by what they say, and by coming back in other calls, never by name", async () => {
  const call = (a: string, c: string, i: number) => file(`call ${i}.vtt`, `WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v ${a}>Good morning, Fir Parcels, how can I help you today?</v>\n\n00:00:03.200 --> 00:00:05.000\n<v ${c}>Hi, my parcel has not come and I want my money back.</v>\n\n00:00:06.000 --> 00:00:08.000\n<v ${a}>Can I take your order number please? I will check that for you.</v>\n`);
  const ps = (await Promise.all([["Sam Pike", "Orla Venn"], ["Sam Pike", "Will Teasel"], ["Ida Holm", "Rhys Quill"]].map(([a, c], i) => piecesOf(call(a!, c!, i))))).flat();
  assert.deepEqual(who(ps), Array(3).fill(["staff", "customer", "staff"]));
  const out = JSON.stringify(settle(ps).map((s) => [s.opened, s.source.speakers])); for (const n of ["Venn", "Teasel", "Quill", "Pike"]) assert.ok(!out.includes(n), n);
});

test("enough calls: a share is kept back, the same ones each time; too few: none", async () => {
  const mk = async (n: number) => (await Promise.all(Array.from({ length: n }, (_, i) => piecesOf(file(`c${i}.txt`, `Agent: Thank you for calling, call ${i}\nCustomer: hi, my parcel ${i} is late\nAgent: I will look at it\nCustomer: thanks`))))).flat();
  const a = settle(await mk(40)).filter((s) => s.source.held).map((s) => s.source.id), b = settle(await mk(40)).filter((s) => s.source.held).map((s) => s.source.id);
  assert.deepEqual(a, b); assert.equal(a.length, 12); assert.equal(settle(await mk(9)).filter((s) => s.source.held).length, 0);
});
