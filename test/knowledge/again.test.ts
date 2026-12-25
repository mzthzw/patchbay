// Reading a base again: what is as it was costs nothing, and the outcome is the same as if all of it had been read anew.
import assert from "node:assert/strict";
import { unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { build } from "../../src/knowledge/build.ts";
import { BUILT, filesAt, HELD } from "../../src/knowledge/kept.ts";
import { hold } from "../../src/knowledge/report.ts";
import { fileStore } from "../../src/knowledge/store/file.ts";
import type { KeptPiece } from "../../src/knowledge/store/types.ts";
import type { Base, Built } from "../../src/knowledge/types.ts";
import { made } from "./help.ts";

let n = 7; const roll = (m: number) => (n = (n * 48271) % 2147483647) % m, pick = <T>(a: T[]): T => a[roll(a.length)]!;
const who = "Staff,Managers,Drivers,Fitters,Visitors".split(","), can = "must,may,must not,need not,can,never,cannot".split(","), act = "claim travel costs,book annual leave,return a laptop,park at the depot,work from home,report an injury,order boots,use the crew room".split(","), when = ["within 5 days", "within 10 days", "within 2 weeks", "by 5pm", "up to £50", "up to £75", "", "on paper"];
const page = () => `# ${pick(act)} ${roll(90)}\n\n${roll(2) ? `Last updated: 202${roll(6)}-0${1 + roll(9)}-11\n\n` : ""}${Array.from({ length: 3 }, () => `## ${pick(act)}\n${Array.from({ length: 1 + roll(6) }, () => `${pick(who)} ${pick(can)} ${pick(act)} ${pick(when)}.`).join(" ")}\n`).join("\n")}`;
const now = () => new Date("2027-01-05T10:00:00Z"), told = ({ seconds: _, read: __, ...rest }: Built) => rest;

test("after any change a base is, to the last byte, what reading all of it anew would make", async () => {
  const names = new Set(Array.from({ length: 14 }, (_, i) => `p${i}`)), b = await made(Object.fromEntries([...names].map((x) => [`papers/${x}.md`, page()])));
  const at = join(b.dir, "papers"), files = filesAt(join(b.dir, BUILT)), store = fileStore(files), kept = { read: () => files.read(HELD), write: (d: Uint8Array) => files.write!(HELD, d) };
  const base: Base = { patchbay: 1, name: "staff", title: "Staff", about: "", sources: [{ id: "papers", from: "folder", path: "papers" }], tests: [] };
  for (let r = 0; r < 16; r++) {
    for (let k = r % 4; k > 0; k--) { const x = pick([...names]); if (roll(3) === 0) { unlinkSync(join(at, `${x}.md`)); names.delete(x); } else { const y = roll(2) ? x : `a${r}${k}`; names.add(y); writeFileSync(join(at, `${y}.md`), page()); } }
    if (r === 5) base.words = [["crew room", "depot"]];
    if (r === 8) base.title = "Handbook";
    if (r === 9) base.readers = [{ group: "everyone", sources: ["papers"] }, { group: "leads", sources: [`papers/${pick([...names])}.md`] }];
    const one = await build(base, { dir: b.dir, store, kept, now }), fresh = filesAt(join(b.root, `fresh-${r}`)), two = await build(base, { dir: b.dir, store: fileStore(fresh), now });
    assert.deepEqual(told(one), told(two), `round ${r}`);
    assert.ok(Buffer.from((await files.read("index.kb"))!).equals(Buffer.from((await fresh.read("index.kb"))!)), `round ${r}: the same file`);
  }
});

test("where nothing changed no piece is gone through again, and the day it was read is still kept", async () => {
  const b = await made({ "papers/a.md": "# Boots\n\nDrivers may order boots up to £50 a year.", "papers/b.md": "# Boots\n\nDrivers may order boots up to £75 a year." });
  const files = filesAt(join(b.dir, BUILT)), store = fileStore(files), kept = { read: () => files.read(HELD), write: (d: Uint8Array) => files.write!(HELD, d) };
  await b.again({ store, kept }); let put = 0;
  const watched = { ...store, put: ((...a) => { put++; return store.put(...a); }) as typeof store.put };
  const got = await b.again({ store: watched, kept, now });
  assert.equal(put, 0); assert.deepEqual(got.read, { again: 0, same: 2, gone: 0 }); assert.equal(got.against.length, 1);
  assert.equal((await store.head())!.at, now().toISOString()); assert.equal((await b.look("how much for boots?")).found, "yes");
});

test("in a large base a changed page is held against all the others, and the others not against each other", () => {
  const nouns = "ladder,kettle,ledger,mitre,pallet,gasket,trowel,lintel,hinge,socket,varnish,bracket".split(",");
  const word = (i: number) => `zq${[...String(i + 1000)].map((d) => "bcdfghjklm"[+d]).join("a")}`;
  const piece = (i: number, text: string): KeptPiece => ({ id: `d${i}#1`, doc: `d${i}`, heads: [`Item ${i}`], text, sum: text }), docs = new Map(Array.from({ length: 2401 }, (_, i) => [`d${i}`, { title: `Item ${i}` }]));
  const all = Array.from({ length: 2400 }, (_, i) => piece(i, `The ${nouns[i % 12]} ${word(i % 1200)} is returned to shelf ${word((i % 1200) + 5000)} within ${i < 1200 ? 5 : i % 300 ? 5 : 9} days.`));
  const first = hold(all, docs, "en", undefined, { by: "x" }); assert.equal(first.read, 2400); assert.equal(first.against.length, 4);
  const still = hold(all, docs, "en", undefined, { by: "x", was: first.kept }); assert.equal(still.read, 0); assert.deepEqual(still.against, first.against);
  const changed = all.map((p, i) => (i === 7 ? piece(7, all[7]!.text.replace("5 days", "12 days")) : p)).filter((_, i) => i !== 300);
  const next = hold(changed, docs, "en", undefined, { by: "x", was: first.kept }); assert.equal(next.read, 1);
  const pairs = (h: typeof next) => h.against.map((x) => `${x.a} ${x.b}`).sort();
  assert.deepEqual(pairs(next), pairs(hold(changed, docs, "en"))); assert.ok(pairs(next).includes("d7#1 d1207#1")); assert.ok(!pairs(next).some((x) => x.startsWith("d300#")));
  assert.equal(hold(all, docs, "en", undefined, { by: "y", was: first.kept }).read, 2400, "made by other code, it is not used");
  assert.equal(hold(all, docs, "en", undefined, { by: "x", was: new Uint8Array(40) }).read, 2400, "a broken file is not used");
});
