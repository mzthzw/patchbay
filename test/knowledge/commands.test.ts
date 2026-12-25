// `patchbay kb …` as a person types it and as a coding agent calls it.
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fit } from "../../src/cli/parse.ts";
import { readBase } from "../../src/knowledge/base.ts";
import { repo } from "../help/repo.ts";
import { ANSWERS, BASE, FILES, HANDBOOK, OLDER, PAY, RATES, scanned } from "./fernhollow.ts";

const refused = (says: RegExp, next?: RegExp) => (e: any) => { assert.equal(e.name, "Mistake", e.stack); assert.match(e.message, says); if (next) assert.match((e.next ?? []).join(), next); return true; };
const yaml = (root: string, name = "staff") => readFileSync(join(root, `knowledge/${name}/base.yaml`), "utf8");

test("new, add, ask: from nothing to an answer", async () => {
  const r = await repo({ "in/handbook.md": HANDBOOK, "in/more/old.md": OLDER, "in/more/plan.numbers": "x", "in/.hidden.md": "# No", "rates.csv": RATES, "agreed.yaml": ANSWERS });
  assert.match((await r.run(["kb", "list"])).text, /There are no knowledge bases yet/); await assert.rejects(r.run(["kb", "check"]), refused(/no knowledge bases yet/, /kb new/));
  await assert.rejects(r.run(["kb", "new", "Staff Handbook"]), refused(/lowercase letters/)); await assert.rejects(r.run(["kb", "new", "../x"]), refused(/lowercase letters/));
  const made = await r.run(["kb", "new", "staff", "--title", "Staff handbook", "--about", "Leave and pay"]); assert.match(made.next!.join(), /kb add staff/); await assert.rejects(r.run(["kb", "new", "staff"]), refused(/already/));
  assert.match((await r.run(["kb", "list"])).text, /staff: Staff handbook, not read yet/); await assert.rejects(r.run(["kb", "ask", "staff", "leave"]), refused(/has not been read yet/, /kb build staff/));
  const one = await r.run(["kb", "add", "staff", "in/handbook.md"]); assert.match(one.text, /handbook\.md is in it as papers\/handbook\.md/); assert.match((await r.run(["kb", "ask", "staff", "days of annual leave"])).text, /27 days/);
  await assert.rejects(r.run(["kb", "add", "staff", "in/handbook.md"]), refused(/has a file handbook\.md already: --over/)); await r.run(["kb", "add", "staff", "in/handbook.md", "--over"]);
  const all = await r.run(["kb", "add", "staff", "in/more"]); assert.match(all.text, /1 file is in it as papers\/more/); assert.match(all.text, /plan\.numbers:/); assert.match(all.text, /2 places where two pages disagree/);
  await assert.rejects(r.run(["kb", "add", "staff", "rates.csv", "--as", "table"]), refused(/which columns pick out a row/)); await r.run(["kb", "add", "staff", "rates.csv", "--as", "table", "--key", "Country,Grade"]); await r.run(["kb", "add", "staff", "agreed.yaml", "--as", "answers"]);
  assert.match((await r.run(["kb", "ask", "staff", "day rate for a fitter in Norway"])).text, /4100/); assert.match((await r.run(["kb", "ask", "staff", "I lost my site key"])).text, /extension 4410/);
  const no = await r.run(["kb", "ask", "staff", "who won the regatta"]); assert.equal(no.text, '"Staff handbook" does not say.'); assert.equal((no.data as any).found, "no");
  assert.deepEqual(readBase(yaml(r.root), "staff").raw.sources?.map((s) => s.id), ["papers", "rates", "agreed"]); assert.match((await r.run(["kb", "show", "staff"])).text, /papers\/more\/old\.md: Staff handbook 2024/); assert.match((await r.run(["kb", "show", "staff", "2024"])).text, /24 days of annual leave/);
});
test("add refuses what is outside, hidden, unreadable or not there, and changes nothing", async () => {
  const r = await repo({ ...FILES, "junk.numbers": "x", ".env": "KEY=1", "empty/x.numbers": "x" }), was = yaml(r.root), out = join(tmpdir(), "patchbay-kb-outside.md"); writeFileSync(out, "# Out\n\nThe vault word is marigold.\n"); symlinkSync(out, join(r.root, "linked.md")); writeFileSync(join(r.root, "old.pdf"), scanned());
  await assert.rejects(r.run(["kb", "add", "staff", out]), refused(/is outside this folder: copy it in first/)); await assert.rejects(r.run(["kb", "add", "staff", "linked.md"]), refused(/outside this folder/)); await assert.rejects(r.run(["kb", "add", "staff", "nope.md"]), refused(/There is no file nope\.md/));
  await assert.rejects(r.run(["kb", "add", "staff", "junk.numbers"]), refused(/cannot be read/)); await assert.rejects(r.run(["kb", "add", "staff", "old.pdf"]), refused(/only pictures of pages/)); await assert.rejects(r.run(["kb", "add", "staff", "empty"]), refused(/nothing in empty that can be read/)); await assert.rejects(r.run(["kb", "add", "staff", ".env"]), refused(/./)); await assert.rejects(r.run(["kb", "add", "staff", "."]), refused(/holds the base itself/));
  await assert.rejects(r.run(["kb", "add", "nope", "in.md"]), refused(/There is no knowledge base "nope"\. There is: staff/, /kb list/)); assert.equal(yaml(r.root), was); assert(!existsSync(join(r.root, "knowledge/staff/papers/old.pdf")));
  // A coding agent may not send this machine to its own addresses, nor to where a cloud keeps its keys.
  for (const u of ["http://169.254.169.254/latest/meta-data", "http://localhost:4000/", "http://127.0.0.1/", "http://10.0.0.4/", "http://[::1]/", "http://metadata.google.internal/"]) await assert.rejects(r.run(["kb", "add", "staff", u], "coding agent"), refused(/a person has to add it/), u);
});
test("readers: a page can be kept to a group as it is added, and the rest stays as it was", async () => {
  const r = await repo({ "knowledge/staff/base.yaml": BASE.replace(/# Pay is[\s\S]*?(?=tests:)/, "").replace(/tests:[\s\S]*$/, "tests: []\n"), "knowledge/staff/papers/handbook.md": HANDBOOK, "knowledge/staff/agreed.yaml": ANSWERS, "knowledge/staff/rates.csv": RATES, "pay.md": PAY });
  await r.run(["kb", "add", "staff", "pay.md", "--readers", "managers"]); const ask = (as: string[]) => r.run(["kb", "ask", "staff", "what is the zinnia allowance", ...as]);
  assert.match((await ask([])).text, /does not say/); assert.match((await ask(["--as", "fitters"])).text, /does not say/); assert.match((await ask(["--as", "managers"])).text, /1,250 GBP/); assert.match((await r.run(["kb", "ask", "staff", "days of annual leave"])).text, /27 days/);
  assert.match((await r.run(["kb", "show", "staff"])).text, /papers\/pay\.md: Pay bands, 1 piece, seen by managers/);
});
test("check: pages that disagree, are out of date, or answer nothing, each with what to do", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/papers/copy.md": HANDBOOK.replace("updated: 2026-03-02", "updated: 2025-01-01") }); writeFileSync(join(r.root, "knowledge/staff/papers/old-lease.pdf"), scanned());
  const never = await r.run(["kb", "check", "staff"]); assert.equal(never.ok, false); assert.match(never.text, /has not been read yet: patchbay kb build staff/); await r.run(["kb", "build", "staff"]);
  const got = await r.run(["kb", "check"]), kinds = new Set((got.data as any).findings.map((f: any) => f.kind)); assert.equal(got.ok, true, got.text); for (const k of ["disagree", "old", "nothing", "copy", "order"]) assert(kinds.has(k), k);
  assert.match(got.text, /old-lease\.pdf is not in it: there is no text in the file/); assert.match(got.text, /"Staff handbook 2024" \(papers\/handbook-2024\.md\) was last changed on 2024-02-12/); assert.match(got.text, /\(papers\/copy\.md\) answers nothing: a newer page says all of it/); assert.match(got.text, /keep: "papers\/handbook-2026\.md#annual-leave", drop: "papers\/handbook-2024\.md#annual-leave"/);
  // A file that changed since, and a test that fails.
  writeFileSync(join(r.root, "knowledge/staff/papers/new.md"), "# New\n\nThe quarry opens in May.\n"); assert.match((await r.run(["kb", "check"])).text, /1 file changed since it was read \(papers\/new\.md\)/);
  writeFileSync(join(r.root, "knowledge/staff/base.yaml"), BASE.replace("finds: [27 days]", "finds: [30 days]")); const bad = await r.run(["kb", "test", "staff"]); assert.equal(bad.ok, false); assert.match(bad.text, /3 of 4 passed/); const after = await r.run(["kb", "check"]); assert.equal(after.ok, false); assert.match(after.text, /wrong {2}staff:14 .*How many days of annual leave/);
});
test("base.yaml: what is wrong is named with its line, and nothing is read until it is right", async () => {
  const faults = (t: string) => readBase(t, "staff").faults.map((f) => `${f.line} ${f.says}`).join("\n");
  assert.match(faults(BASE.replace("from: folder", "from: foldr")), /6 "from" should be one of folder/); assert.match(faults(BASE.replace("path: papers }", "path: ../../secret }")), /6 .*must be inside knowledge\/staff/); assert.match(faults(BASE.replace("path: papers }", "path: /etc }")), /must be inside/); assert.match(faults(BASE.replace("path: papers }", "path: .built }")), /must be inside/);
  assert.match(faults(BASE.replace("papers/managers/**", "paperz/managers/**")), /12 there is no source "paperz"; there are papers, agreed, rates/); assert.match(faults(BASE.replace("id: rates", "id: papers")), /two sources called "papers"/); assert.match(faults(BASE.replace("name: staff", "name: other")), /the folder is called staff/); assert.match(faults("a: [1"), /^1 /); assert.match(faults(`${BASE}refresh: { every: sometimes }\n`), /"every" cannot be "sometimes"/); assert.match(faults(`${BASE}refrsh: { every: 1 day }\n`), /did you mean "refresh"/); assert.equal(faults(BASE), "");
  const r = await repo({ ...FILES, "knowledge/staff/base.yaml": BASE.replace("from: folder", "from: foldr") }); await assert.rejects(r.run(["kb", "build", "staff"]), refused(/cannot be used yet:\n {2}line 6/, /kb check staff/)); assert.match((await r.run(["kb", "check"])).text, /wrong {2}staff:6/); assert.match((await r.run(["kb", "list"])).text, /cannot be read \(1 mistake\)/);
});
test("a platform's read becomes a source that nobody sees until it is said who may", async () => {
  const r = await repo({}), id = "servicenow.knowledge-article.list", op = { id }; assert.equal(r.shop.shelf.get(id)?.effect, "read"); await r.run(["kb", "new", "help", "--about", "Help pages"]);
  await assert.rejects(r.run(["kb", "add", "help", op.id]), refused(/Say which field/)); await assert.rejects(r.run(["kb", "add", "help", op.id, "--title", "title", "--text", "body"]), refused(/Say who may see/));
  const got = await r.run(["kb", "add", "help", op.id, "--title", "title", "--text", "body", "--readers", "everyone"]); assert.match(got.text, /came from a practice platform, so what it holds is invented/); assert.match(yaml(r.root, "help"), /readers:/);
});
test("the same commands over MCP: every one has a name a model can call and takes named values", async () => {
  const r = await repo(FILES), kb = r.shop.commands.filter((c) => c.name.startsWith("kb ")); assert.deepEqual(kb.map((c) => c.name).sort(), ["kb add", "kb ask", "kb build", "kb check", "kb list", "kb new", "kb show", "kb test"]);
  for (const c of kb) { assert(!c.person); assert(c.about.length < 220, c.name); } const ask = kb.find((c) => c.name === "kb ask")!; assert.deepEqual(fit(ask, { base: "staff", ask: "leave", as: ["managers"] }), { base: "staff", ask: "leave", as: ["managers"] }); assert.throws(() => fit(ask, { base: "staff", ask: "x", person: "mira" }), /no --person/);
  assert.match((await r.run(["kb", "build", "staff"], "coding agent")).text, /4 of 4 test questions passed/);
  // A live account is a person's to read: for a coding agent nothing of it comes in, and it is told why.
  const live = await repo({ "knowledge/help/base.yaml": `patchbay: 1\nname: help\ntitle: Help\nabout: Help pages\nreaders: everyone\nsources:\n  - { id: pages, from: platform, call: servicenow.knowledge-article.list, title: title, text: [body] }\ntests: []\n` }), got = await live.run(["kb", "build", "help", "--on", "live"], "coding agent"); assert.equal((got.data as any).pieces, 0, got.text); assert.match(got.text, /only by a person/);
});
test("a file keeps its own day out of it: only a day the page gives itself is told", async () => {
  const r = await repo({ ...FILES, "plain.md": "# Plain\n\nThe quarry opens in May.\n" }), when = new Date("2019-05-01"); utimesSync(join(r.root, "plain.md"), when, when); await r.run(["kb", "add", "staff", "plain.md"]);
  const got = await r.run(["kb", "ask", "staff", "when does the quarry open"]); assert.doesNotMatch(got.text, /changed/); assert(statSync(join(r.root, "knowledge/staff/papers/plain.md")).isFile());
});
test("check: a new source that nobody was named for is a mistake with its line, and pages left out by parts are named", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/more/yard.md": "# Yard\n\nThe quarry opens in May.\n" }), at = join(r.root, "knowledge/staff/base.yaml"), check = async () => (await r.run(["kb", "check", "staff"])).text.split("\n").filter((l) => /nobody may see/.test(l));
  writeFileSync(at, yaml(r.root).replace("sources:\n", "sources:\n  - { id: yard, from: folder, path: more }\n")); await r.run(["kb", "build", "staff"]);
  const got = await check(); assert.equal(got.length, 1, got.join("\n")); assert.match(got[0]!, /^wrong\s+staff:\d+ .*nobody may see what is in yard/);
  writeFileSync(at, yaml(r.root).replace("readers:\n", 'readers:\n  - { group: yard, sources: ["yard/other/**"] }\n')); await r.run(["kb", "build", "staff"]);
  const part = await check(); assert.equal(part.length, 1, part.join("\n")); assert.match(part[0]!, /^note.*nobody may see yard\/yard\.md: "readers" names parts of the source, and not this one/);
});
test("how long: a time is the answer, though the page says no such word; one word in common is not an answer", async () => {
  const r = await repo({ ...FILES, "knowledge/staff/papers/kilns.md": "# Kilns\n\n## Classes\n\n| Class | What it is | Cool it for |\n|---|---|---|\n| 1 | Small | 4 hours |\n| 2 | Large | 30 hours |\n\n## Who does what\n\n- Orla Fenn fires class 1 and class 2 kilns.\n- Bram Tolley checks a class 1 kiln.\n\n## Returns\n\nA cracked tile is booked in and sent back.\n" }); await r.run(["kb", "build", "staff"]);
  const got = await r.run(["kb", "ask", "staff", "how long must a class 1 kiln stand"]); assert.match(got.text.split("\n").slice(0, 12).join("\n"), /4 hours/, got.text);
  const none = await r.run(["kb", "ask", "staff", "how do I book a helicopter"]); assert.doesNotMatch(none.text, /cracked tile/, none.text);
});
