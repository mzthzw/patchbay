import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { patched } from "../../src/blueprint/file.ts";
import type { Allow, Blueprint } from "../../src/blueprint/types.ts";
import { rest, unsaid } from "../../src/basic/rest.ts";
import { asked, madeIn, tell } from "../../src/basic/sentences.ts";
import { partsIn, text, type Act, type Edit, type Known, type Sentence } from "../../src/basic/types.ts";
import { PLATFORM, technical } from "../../src/basic/words.ts";
import { cronOf, when, whenWords } from "../../src/basic/when.ts";

const kept = JSON.parse(readFileSync(join(import.meta.dirname, "sixty.json"), "utf8")) as { names: Record<string, string>; ops: Record<string, Act>; made: { id: string; from: string; b: Blueprint }[] };
const known: Known = { call: (id) => kept.ops[id], platform: (id) => kept.names[id] };
const each = (say: (b: Blueprint, all: Sentence[], id: string) => void) => { const wrong: string[] = []; for (const { id, from, b } of kept.made) try { say(b, tell(b, known), id); } catch (e) { wrong.push(`${id} (${from}): ${(e as Error).message.replace(/\s+/g, " ").slice(0, 330)}`); } assert.equal(wrong.length, 0, `${wrong.length} of ${kept.made.length}\n${wrong.slice(0, 12).join("\n")}`); };
const change = (b: Blueprint, p: Record<string, unknown>) => patched(structuredClone(b), p) as Blueprint;
/** Our own words: what people wrote and the names of products taken out. */
const ours = (s: Sentence) => s.bits.map((x) => typeof x === "string" ? x : "own" in x && x.own ? " " : "platform" in x && x.platform ? " " : "says" in x ? x.says : " ").join("").replace(/“[^”]*”/g, " ");
const said = (b: Blueprint) => tell(b, known).map(text);

test("sixty agents, two from each of thirty areas", () => { assert.equal(kept.made.length, 60); assert.equal(new Set(kept.made.map((m) => m.id.split("/")[0])).size, 30); });

test("every call that does something is told, and none that is not there", () => each((b, all) => {
  const made = madeIn(b, known), writes = new Set(made.filter((m) => !m.known || m.op.effect !== "read").map((m) => m.op.id)), every = new Set(made.map((m) => m.op.id)), told = new Set(all.flatMap((s) => s.tells ?? []));
  for (const w of writes) assert.ok(told.has(w), `not told: ${w}`);
  for (const t of told) assert.ok(every.has(t), `told and not there: ${t}`);
}));

test("whether it asks is said as the runtime would decide it", () => each((b, all) => {
  for (const m of madeIn(b, known)) { if (m.op.effect === "read" && m.known) continue; const s = all.filter((x) => (x.id.startsWith(`does.${m.name}.`) || m.may.go === "no" && x.at[0] === "rules.never") && x.tells?.includes(m.op.id)); assert.ok(s.some((x) => ({ yes: /by itself/, ask: /asks first/, no: /is not allowed to|^It never / })[m.may.go].test(text(x))), `${m.op.id} is ${m.may.go}: ${s.map(text).join(" ")}`); }
}));

test("nothing in the blueprint goes unsaid", () => each((b, all) => assert.deepEqual(unsaid(b, [...all, ...rest(b, known)].flatMap((s) => s.at)), [])));

test("no word from the inside, in sentences, in what stands in Advanced, or in what can be chosen", () => each((b, all) => {
  for (const s of all) assert.deepEqual(technical(ours(s)), [], text(s));
  for (const r of rest(b, known)) assert.deepEqual(technical(Object.values(kept.names).reduce((t, n) => t.replaceAll(n, ""), r.says).replace(/“[^”]*”/g, "")), [], r.says);
  for (const p of all.flatMap(partsIn)) if (p.edit) { const e = p.edit, words = [p.own ? "" : e.ask, ...("options" in e ? e.options.flatMap((o) => [o.says, o.note ?? ""]) : [])].join(" "); assert.deepEqual(technical(words.replace(/“[^”]*”/g, "")), [], words); }
}));

test("written as a person writes: one stop, no gaps, British, no praise", () => each((_b, all) => {
  for (const s of all) {
    const t = text(s), o = ours(s); if (s.id !== "job") assert.match(t, /^[A-Z“\d]/, t); assert.match(t, /[.?!…]["”')]?$/, t);
    if (s.id !== "job") { assert.doesNotMatch(t, / {2,}| [,.;:](?!\d)|\.\.(?!\.)|,,|\(\)|undefined|\[object/, t); assert.ok(o.length < 420, `${o.length} letters: ${t}`); }
    assert.doesNotMatch(o, /\b(\w{3,}) \1\b|\b(color|favorite|center|organiz|authoriz|recogniz|customiz|canceled|fulfill|catalog|behavior|gotten)\w*\b|!|\b(simply|seamless|powerful|great|easily|just|please|awesome)\b/i, t);
    assert.doesNotMatch(o, /\ba [aeio]\w+|\ban [bcdfgjklmnpqrstvwxyz]\w+/i, t);
  }
}));

test("ids hold for sentences and parts, once each", () => each((_b, all) => {
  const ids = all.map((s) => s.id); assert.equal(new Set(ids).size, ids.length, ids.filter((x, i) => ids.indexOf(x) !== i).join(", "));
  const parts = all.flatMap((s) => partsIn(s).filter((p) => p.edit).map((p) => p.id)); assert.equal(new Set(parts).size, parts.length, parts.filter((x, i) => parts.indexOf(x) !== i).join(", "));
}));

test("a figure in a sentence stands in the blueprint", () => each((b, all) => {
  const whole = JSON.stringify(b), has = new Set((whole.match(/\d+(\.\d+)?/g) ?? []).map(Number)); for (const m of b.memory ?? []) has.add(m.days / 365);
  const live = (b as { spend?: { day?: number; run?: number; person?: number } }).spend; for (const v of [live?.day, live?.run, live?.person]) if (v) has.add(Number((v * 0.75).toPrecision(2)));
  for (const s of all) for (const n of ours(s).replace(/\b\d\d:\d\d\b|\b\d+(st|nd|rd|th)\b/g, "").match(/\d[\d,]*(\.\d+)?/g) ?? []) assert.ok(has.has(Number(n.replace(/,/g, ""))), `${n} in: ${text(s)}`);
}));

test("what is taken out of the blueprint is no longer said", () => each((b, all) => {
  for (const t of b.tools) { const less = { ...b, tools: b.tools.filter((x) => x !== t) }, still = madeIn(less, known).map((m) => m.op.id); for (const s of tell(less, known)) for (const c of s.tells ?? []) assert.ok(still.includes(c), `${c} after ${t.name}`); }
  for (const [key, about] of [["starts", "when"], ["memory", "knows"], ["knowledge", "knows"], ["flows", "work"], ["team", "work"]] as const) { if (!b[key]) continue; const less = { ...b, [key]: key === "team" ? undefined : [] } as Blueprint, n = tell(less, known).filter((s) => s.about === about).length, was = all.filter((s) => s.about === about).length; assert.ok(n < was || key === "starts" && b.starts.every((s) => s.on === "message") || key === "flows" && !b.flows!.length, `${key}: ${was} and ${n}`); }
  for (const n of b.rules.never ?? []) assert.equal(tell({ ...b, rules: { ...b.rules, never: b.rules.never!.filter((x) => x !== n) } }, known).filter((s) => s.at[0] === "rules.never").length, all.filter((s) => s.at[0] === "rules.never").length - 1, n);
}));

/** Another value than the one there, for every kind of field. */
const other = (e: Edit): { p: Record<string, unknown>; shows?: RegExp } | undefined => {
  switch (e.kind) {
    case "text": return { p: e.put("Something else entirely"), shows: /something else entirely/i };
    case "number": return { p: e.put(41), shows: /\b41\b/ };
    case "money": return { p: e.put(4321), shows: /4,321/ };
    case "when": return { p: e.put({ cron: "15 10 * * 2", zone: "Europe/Paris" }), shows: /Every Tuesday at 10:15, Paris time/ };
    case "some": return { p: e.put([...e.value, e.options.find((o) => !e.value.includes(o.id))!.id]) };
    case "one": { const o = e.options.find((x) => x.id !== e.value); return o && { p: e.put(o.id) }; }
  }
};
test("a change of one part comes back as a change of the blueprint, and nothing else moves", () => each((b, all) => {
  const before = said(b), numbers = all.reduce((n, s) => n + partsIn(s).filter((p) => p.edit).length, 0); assert.ok(numbers > 0);
  for (const s of all) for (const p of partsIn(s)) {
    const e = p.edit; if (!e) continue;
    const same = change(b, e.put(e.value as never)); assert.deepEqual(said(same), before, `${p.id} put back as it was`);
    const o = other(e); if (!o) continue; const after = said(change(b, o.p)); assert.notDeepEqual(after, before, `${p.id} changed and nothing is said of it: ${JSON.stringify(o.p)}`);
    if (o.shows) assert.ok(after.some((x) => o.shows!.test(x)), `${p.id}: ${JSON.stringify(o.p)}`);
    // What has nothing to do with it reads as it did.
    const mine = new Set(all.filter((x) => x === s || x.id === "approver" || x.id === "unknown" || x.about === "does" || x.about === "reads" || x.about === "limits").map((x) => x.id)); if (!p.id.startsWith("starts") && !p.id.startsWith("fronts")) for (const x of all) if (!mine.has(x.id)) assert.ok(after.includes(text(x)), `${p.id} moved: ${text(x)}`);
  }
}));

test("asks first, by itself and never do as they say, for every call they stand for", () => each((b, all) => {
  for (const s of all) for (const p of partsIn(s)) { const e = p.edit; if (e?.kind !== "one" || !s.tells?.length || !p.id.endsWith(".ask")) continue;
    for (const v of e.options.map((o) => o.id).filter((o) => o !== "over") as Allow[]) for (const m of madeIn(change(b, e.put(v)), known)) if (s.tells.includes(m.op.id) && s.id.startsWith(`does.${m.name}.`) && (m.tool ? s.at.includes(`tools.${m.tool.name}`) : s.at.includes(`flows.${m.flow!.id}`)) && m.op.effect !== "read") assert.equal(m.may.go, v, `${p.id} to ${v}: ${m.op.id} is ${m.may.go} from ${m.may.from}`); }
}));

test("times of day and week, there and back", () => {
  for (const [cron, words] of [["30 8 * * 1-5", "On weekdays at 08:30"], ["0 9 * * 1", "Every Monday at 09:00"], ["0 9 1 * *", "On the 1st of every month at 09:00"], ["0 6 * * *", "Every day at 06:00"], ["*/15 * * * *", "Every 15 minutes"]] as const) { assert.ok(whenWords(cron).startsWith(words), whenWords(cron)); const w = when(cron); assert.ok(w, cron); assert.equal(whenWords(cronOf(w)), whenWords(cron)); }
});
test("names nobody outside knows are not used", () => { for (const [id, n] of Object.entries(PLATFORM)) assert.notEqual(kept.names[id], n); assert.equal(typeof asked(kept.made[0]!.b), "string"); });
test("handing over with nothing said of when still says who takes it", () => {
  const b = { patchbay: 1, name: "desk", title: "Desk", job: "Answer people.", instructions: "", platforms: [], tools: [], fronts: [{ id: "teams" }], starts: [{ on: "message" }], rules: { ask: {} }, tests: [], handover: { to: [{ who: "Front desk", where: { tool: "open_ticket" } }] } } as never;
  const s = tell(b, { call: () => undefined, platform: () => undefined }).find((x) => x.id === "handover")!; assert.match(s.bits.map((x) => typeof x === "string" ? x : "own" in x && typeof x.own === "string" ? x.own : (x as { says: string }).says).join(""), /When somebody asks for a person, it hands over to Front desk, with everything/);
});
