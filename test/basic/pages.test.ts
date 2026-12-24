import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { patched } from "../../src/blueprint/file.ts";
import type { Blueprint } from "../../src/blueprint/types.ts";
import { keep } from "../../src/guide/parts.ts";
import type { Connection } from "../../src/server/connect.ts";
import { pageOf, sentenceOf, toAdvanced, toBasic } from "../../src/basic/pages.ts";
import { rest } from "../../src/basic/rest.ts";
import { tell } from "../../src/basic/sentences.ts";
import { open, said, settled } from "../../src/basic/settled.ts";
import { doors, mail, request } from "../../src/basic/signin.ts";
import { partsIn, text, type Act, type Known } from "../../src/basic/types.ts";
import { technical } from "../../src/basic/words.ts";
import { across } from "../../bench/src/basic/across.ts";
import { connection } from "./signins.ts";

const f = JSON.parse(readFileSync(new URL("./sixty.json", import.meta.url), "utf8")) as { names: Record<string, string>; ops: Record<string, Act>; made: { id: string; from: string; b: Blueprint }[] };
const k: Known = { call: (id) => f.ops[id], platform: (id) => f.names[id] };

test("a part is found again on the other side, and on the way back", () => {
  let there = 0;
  for (const { id, b } of f.made) { const all = tell(b, k); for (const s of all) for (const p of partsIn(s)) {
    const place = toAdvanced(pageOf(s), all, p.id), back = toBasic(place.step, all, p.id); there++;
    assert.equal(back.page, pageOf(sentenceOf(all, p.id)!), `${id} ${p.id}`); assert.ok(place.part, `${id} ${p.id}`);
  } }
  assert.ok(there > 300);
});
test("what basic has no page for keeps its name on the way over", () => { const { b } = f.made[0]!; assert.deepEqual(toBasic("host", tell(b, k), "model"), { page: "take", part: "model" }); assert.deepEqual(toAdvanced("sign-in", []), { step: "connect" }); });

test("everything the guide settled is shown once, with its reason and a place to change it", () => {
  for (const { id, b } of f.made.filter((m) => m.from === "guide")) {
    const groups = settled(b, k), ids = groups.flatMap((g) => g.rows.flatMap((r) => r.ids)), marks = Object.entries(b.guide ?? {}).filter(([, m]) => m.by !== "person").map(([x]) => x);
    assert.deepEqual([...ids].sort(), marks.sort(), id); assert.equal(new Set(ids).size, ids.length, id);
    for (const r of groups.flatMap((g) => g.rows)) { assert.ok(r.sentence || r.says, id); assert.ok(r.why.length, `${id} ${r.ids}`); for (const w of r.why) assert.ok(!/\.\.$/.test(said(w)), said(w)); }
  }
});
test("keeping all leaves nothing to look at, and one undo is one patch", () => {
  const { b } = f.made.find((m) => m.from === "guide" && Object.keys(m.b.guide ?? {}).length > 6)!; const ids = open(settled(b, k)); assert.ok(ids.length > 4);
  const after = patched(b, keep(b, ids, "2026-12-24T10:00:00.000Z")) as Blueprint; assert.deepEqual(open(settled(after, k)), []); assert.deepEqual(tell(after, k).map(text), tell(b, k).map(text));
});

test("a request says what to do, what to send back, and never asks for a secret by mail", () => {
  let n = 0;
  for (const { id, b } of f.made) for (const d of doors(b, k, b.platforms.flatMap((p) => { try { return [connection(p.id, p.as)]; } catch { return []; } }))) {
    if (!d.connection) { assert.equal(d.press, "none"); continue; } n++;
    const a = request(b, d); assert.ok(a.steps.length || a.back.length, `${id} ${d.n}`); assert.ok(a.pages[0]?.startsWith("https://"), `${id} ${d.n}`);
    assert.equal(/do not send a secret/.test(a.text), a.back.some((x) => x.secret)); assert.doesNotMatch(a.text, /undefined|\.\.|\bnull\b/, `${id} ${d.n}`); assert.ok(a.text.includes(b.job.trim())); assert.ok(mail(a).startsWith("mailto:?subject="));
  }
  assert.ok(n > 40, String(n));
  const { b } = f.made.find((m) => m.b.platforms.some((p) => p.id === "xero"))!, c = connection("xero", "person"); c.ways[0]!.steps = [{ says: "Copy what it shows into the fields here." }];
  const t = request(b, doors(b, k, [c]).find((d) => d.platform === "xero")!).text; assert.doesNotMatch(t, /fields here/); assert.match(t, /Send back what it shows/);
});
test("how each system stands, in words", () => {
  const { b } = f.made.find((m) => m.b.platforms.some((p) => p.id === "xero"))!, use = b.platforms.find((p) => p.id === "xero")!, was = connection("xero", use.as), of = (c: Partial<Connection>, on?: "practice") => { const b2 = { ...b, platforms: b.platforms.map((p) => p === use ? { ...p, ...(on ? { on } : {}) } : p) }; return doors(b2, k, [{ ...was, ...c }]).find((d) => d.platform === "xero")!; };
  assert.equal(of({}).standing, "practice"); assert.equal(of({ state: "connected", as: "Ruth Alder", account: "Alder Joinery" }).says, "Signed in as Ruth Alder, Alder Joinery."); assert.equal(of({ state: "connected" }, "practice").standing, "practice"); assert.equal(of({ state: "broken", says: "Nobody used it for 60 days." }).says, "Nobody used it for 60 days.");
  assert.equal(of({ ways: [{ ...was.ways[0]!, kind: "mcp", fields: [] }] }).press, "one"); assert.equal(of({}).press, "made");
  // Somebody else's sign-in is not this agent's.
  assert.equal(of({ state: "connected", whose: use.as === "person" ? "service" : "person" }).standing, "practice");
});
test("nothing under Settled for you or Signing in speaks of insides", () => {
  const bad: string[] = [];
  for (const { id, b } of f.made) { for (const r of settled(b, k).flatMap((g) => g.rows)) for (const s of [...(r.says ? [r.says] : []), ...r.why.map(said)]) { const own = s.replace(/“[^”]*”/g, ""); if (technical(own).length) bad.push(`${id}: ${s} (${technical(own)})`); } for (const d of doors(b, k, [])) if ([d.says, d.mind ?? ""].some((s) => technical(s.replaceAll(d.name, "it")).length)) bad.push(`${d.says} | ${d.mind}`); }
  assert.deepEqual(bad, []);
});
test("what is left for Advanced has a name there", () => { for (const { b } of f.made) for (const r of rest(b, k)) assert.ok(r.open.step); });
test("several words of theirs are told in one breath, and no sentence ends twice", () => {
  const b = { ...f.made[0]!.b, tools: [], platforms: [{ id: "xero", as: "person", auth: "key" }], guide: { "platforms.xero": { by: "guide", why: "You said “Xero”" }, "platforms.xero.as": { by: "guide", why: "You said “ask me first.”" } } } as unknown as Blueprint, row = settled(b, k).flatMap((g) => g.rows)[0]!;
  assert.deepEqual(row.why.map(said), ["You said “Xero” and “ask me first”."]);
});
test("the switch leads to the same thing on the other side and back", () => {
  const { b } = f.made[0]!, part = partsIn(tell(b, k).find((s) => s.about === "does")!)[0]!.id, over = across("a b", b, `/a/a%20b/basic/job#${encodeURIComponent(part)}`);
  assert.match(over, /^\/a\/a%20b\/actions#/); assert.match(across("a b", b, over), /^\/a\/a%20b\/basic\/job#/); assert.equal(across("x", b, "/a/x/basic/take"), "/a/x/outputs"); assert.equal(across("x", b, "/a/x/outputs"), "/a/x/basic/take");
  assert.equal(across("x", b, "/a/x/guide"), "/a/x/basic/job"); assert.equal(across("x", undefined, "/a/x/basic/sign-in", ["job", "actions"]), "/a/x/guide");
});
