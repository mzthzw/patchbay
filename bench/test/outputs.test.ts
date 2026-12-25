import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { changed, lines, near } from "../src/outputs/diff.ts";
import { drawings, nearest, type Drawing } from "../src/outputs/drawing.ts";
import { LEVELS, place, setOut, shown, solid } from "../src/outputs/place.ts";
import type { Carry } from "../src/outputs/shapes.ts";
import { langOf, tokens } from "../src/outputs/tokens.ts";
import { groupsOf, pairs, shownKids, waysIn } from "../src/outputs/ways.ts";
import { zip } from "../src/outputs/zip.ts";

const own = (at: string, more: Partial<Carry> = {}): Carry => ({ at, says: "The same", how: "own", ...more });
test("steps stand under their tool and rules under their book; what is missing is never folded away", () => {
  const g = groupsOf([own("instructions"), own("platforms.xero"), own("platforms.xero.rights", { how: "not", so: "One account" }), own("tools.find_overdue"), own("tools.find_overdue.steps.find", { platform: "xero" }), own("tools.find_overdue.steps.mail", { how: "not", so: "Do it by hand" }), own("rules.books.payables.PAY-04", { how: "code" })], undefined, (id) => id === "xero" ? "Xero" : id);
  assert.deepEqual(g.map((x) => x.id), ["told", "platforms", "tools", "rules"]); const tool = g[2]!.rows[0]!; assert.equal(tool.name, "Find overdue"); assert.equal(tool.kids.length, 2); assert.deepEqual(shownKids(tool, false).map((k) => k.name), ["Mail"]); assert.ok(waysIn(tool).has("not"));
  assert.equal(g[1]!.rows[1]!.name, "Whose rights in Xero"); assert.equal(g[1]!.rows[1]!.rights, true); assert.equal(g[3]!.rows[0]!.name, "Payables"); assert.equal(g[3]!.rows[0]!.kids[0]!.name, "PAY-04");
});
test("limits, approvals and guards have names of their own, in groups of their own", () => {
  const g = groupsOf(["platforms.xero", "platforms.xero.perDay", "guards.twice", "approvals.expires", "limits.recordDay", "work.quiet", "handover", "handover.to.0"].map((at) => own(at)), undefined, (id) => id === "xero" ? "Xero" : id);
  assert.deepEqual(g.map((x) => [x.says, ...x.rows.map((r) => r.name)]), [["Platforms", "Xero", "Requests to Xero in a day"], ["Approvals", "How long a question stands"], ["Guardrails", "The same money twice"], ["Limits", "Changes to one record in a day", "Quiet hours"], ["Where people meet it", "Handing over to a person", "Who it hands over to"]]);
});
test("a scenario of Make's is drawn with what its agent may use, and what follows when it fails", () => {
  const m = (id: number, module: string, more = {}) => ({ id, module, mapper: {}, metadata: { designer: { x: id * 300, y: 0, name: `No ${id}` } }, ...more }), text = JSON.stringify({ name: "Late invoices: answer", metadata: {}, flow: [m(1, "gateway:CustomWebHook"), m(2, "ai-local-agent:RunLocalAIAgent", { tools: [{ name: "find", flow: [m(3, "http:ActionSendDataAPIKeyAuth")] }], onerror: [m(4, "builtin:Ignore")] }), m(5, "google-email:ActionSendEmail")] });
  const [d] = drawings([{ path: "scenarios/answer.json", text }]); assert.deepEqual(d!.boxes.map((b) => b.id).sort(), ["1", "2", "3", "4", "5"]); assert.deepEqual(d!.lines.map((l) => [l.from, l.to, l.hangs, l.says ?? ""]).sort(), [["1", "2", false, ""], ["2", "4", false, "If it fails"], ["2", "5", false, ""], ["3", "2", true, ""]]);
});
test("two outputs side by side: which has a part the other has not", () => {
  const p = pairs([own("a"), own("b"), own("c", { how: "code" })], [own("a"), own("b", { how: "not", so: "x" }), own("d")]); assert.deepEqual(p.map((x) => [x.at, x.same, x.better]), [["a", true, null], ["b", false, "a"], ["c", false, "a"], ["d", false, "b"]]);
});
test("line by line: putting the pieces together gives both texts back, whatever they are", () => {
  let s = 7; const r = (n: number) => (s = (s * 48271) % 2147483647) % n, text = () => Array.from({ length: r(30) }, () => "abcde"[r(5)]!).join("\n");
  for (let i = 0; i < 400; i++) { const a = text(), b = text(), d = lines(a, b); assert.equal(d.filter((x) => x.how !== "new").map((x) => x.text).join("\n"), a); assert.equal(d.filter((x) => x.how !== "gone").map((x) => x.text).join("\n"), b); let u = 0, w = 0; for (const x of d) { if (x.a) assert.equal(x.a, ++u); if (x.b) assert.equal(x.b, ++w); } }
  const d = lines("a\nb\nc", "a\nx\nc"); assert.deepEqual(d.map((x) => x.how), ["same", "gone", "new", "same"]); const long = Array.from({ length: 50 }, (_, i) => String(i)); assert.deepEqual(near(lines(long.join("\n"), long.with(20, "x").join("\n"))).filter((x) => typeof x === "number"), [17, 26]);
  assert.deepEqual(changed([{ path: "a", text: "1" }, { path: "b", text: "1" }, { path: "c", text: "1" }], [{ path: "a", text: "1" }, { path: "b", text: "2" }, { path: "d", text: "1\n2" }]).map((c) => [c.path, c.how, c.plus, c.minus]), [["b", "changed", 1, 1], ["d", "new", 2, 0], ["c", "gone", 0, 1]]);
});
test("the zip is taken by unzip, names and texts whole", () => {
  const dir = mkdtempSync(join(tmpdir(), "outs-")), at = join(dir, "a.zip"); writeFileSync(at, zip([{ path: "x/1 Invoice chaser.json", text: "{\"a\": \"é €\"}\n" }, { path: "x/empty", text: "" }])); execFileSync("unzip", ["-t", at]); assert.equal(execFileSync("unzip", ["-p", at, "x/1 Invoice chaser.json"], { encoding: "utf8" }), "{\"a\": \"é €\"}\n");
});
test("colouring loses no letter and no line, and knows notes, texts and words", () => {
  const js = "// one\nconst a = `two\nlines`; /* a\nb */ let n = 12;", t = tokens(js, langOf("a.ts")); assert.equal(t.map((l) => l.map((x) => x[1]).join("")).join("\n"), js); assert.deepEqual(t[0], [["note", "// one"]]); assert.equal(t[1]![0]![0], "word"); assert.deepEqual(t[2]![0], ["text", "lines`"]); assert.equal(t[3]![0]![0], "note");
  for (const [f, s] of [["a.json", "{\"k\": \"v\", \"n\": [1, true]}"], ["c.yaml", "a: 1 # x\n- b: \"c\""], ["x.py", "def f():\n    \"\"\"a\n    b\"\"\"\n    return 1"], ["Dockerfile", "FROM node\nCMD [\"node\"]"], ["a.md", "# A\n\ntext `x`"], ["x.txt", "a\n\nb"]] as const) assert.equal(tokens(s, langOf(f)).map((l) => l.map((x) => x[1]).join("")).join("\n"), s); assert.equal(tokens("{\"k\": \"v\"}", "json")[0]![1]![0], "name");
});
test("n8n, Make and Node-RED files are drawn from the places they hold; other files are not drawn", () => {
  const n8n = { id: "w1", name: "Main", nodes: [{ name: "Ask", type: "n8n-nodes-base.webhook", position: [0, 0], parameters: {} }, { name: "Agent", type: "@n8n/n8n-nodes-langchain.agent", position: [240, 0], parameters: {} }, { name: "Find", type: "@n8n/n8n-nodes-langchain.toolWorkflow", position: [240, 200], parameters: { workflowId: { __rl: true, value: "w2" } } }, { name: "Note 1", type: "n8n-nodes-base.stickyNote", position: [-50, -200], parameters: { content: "x", width: 300, height: 100 } }], connections: { Ask: { main: [[{ node: "Agent", type: "main", index: 0 }]] }, Find: { ai_tool: [[{ node: "Agent", type: "ai_tool", index: 0 }]] } } };
  const mod = (id: number, x: number, y: number, more = {}) => ({ id, module: "xero:MakeAPICall", metadata: { designer: { x, y, name: `M${id}` } }, ...more }), make = { name: "S", metadata: {}, flow: [mod(1, 0, 0), { ...mod(2, 300, 0), module: "builtin:BasicRouter", routes: [{ flow: [mod(3, 600, -100, { filter: { name: "One" } })] }, { flow: [mod(4, 600, 100), mod(5, 900, 100)] }] }] }, red = [{ id: "t", type: "tab", label: "Flow" }, { id: "a", z: "t", type: "inject", x: 100, y: 40, wires: [["b"]] }, { id: "b", z: "t", type: "function", name: "Do", x: 300, y: 40, wires: [] }];
  const d = drawings([{ path: "a.json", text: JSON.stringify(n8n) }, { path: "b.json", text: JSON.stringify(make) }, { path: "c.json", text: JSON.stringify(red) }, { path: "package.json", text: "{\"name\":\"x\"}" }, { path: "bad.json", text: "{" }]); assert.deepEqual(d.map((x) => [x.tool, x.boxes.length, x.lines.length]), [["n8n", 3, 2], ["Make", 5, 4], ["Node-RED", 2, 1]]);
  const [a, b] = d as [typeof d[0], typeof d[0]]; assert.equal(a!.boxes[2]!.opens, "w2"); assert.ok(a!.boxes[2]!.round && a!.lines[1]!.hangs && a!.boxes[1]!.inside); assert.equal(b!.lines.find((l) => l.to === "3")!.says, "One"); assert.deepEqual(b!.lines.map((l) => `${l.from}>${l.to}`), ["1>2", "2>3", "2>4", "4>5"]); assert.equal(a!.boxes[2]!.tool, "Find"); const at = setOut(b!, 1000, 500).spots; assert.equal(nearest(at, "2", "ArrowRight"), "3"); assert.equal(nearest(at, "3", "ArrowDown"), "4");
});
/** What is wrong with how a drawing stands: a step or a name over another, or a line through one that is not its own end. */
function wrong(d: Drawing, level: number, across: number): string[] {
  const p = place(d, level, across), all = [...p.spots].map(([id, s]) => [id, solid(s, LEVELS[level]!.name)] as const), out: string[] = [];
  all.forEach(([id, rs], i) => { for (const [other, os] of all.slice(i + 1)) if (rs.some((a) => os.some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h))) out.push(`${id} over ${other}`); });
  for (const w of p.ways) w.points.forEach((q, i) => { const o = w.points[i - 1]; if (!o) return; for (const [id, rs] of all) if (rs.some((r) => Math.min(o[0], q[0]) < r.x + r.w - .5 && Math.max(o[0], q[0]) > r.x + .5 && Math.min(o[1], q[1]) < r.y + r.h - .5 && Math.max(o[1], q[1]) > r.y + .5)) out.push(`${w.from} to ${w.to} through ${id}`); });
  return out;
}
const mod = (id: number, name: string, x: number, y: number, more = {}) => ({ id, module: "http:MakeRequest", mapper: { url: "https://agent.example/tools/x" }, metadata: { designer: { x: x * 300, y: y * 220, name } }, ...more });
const withTools = (n: number) => ({ name: "S", metadata: {}, flow: [mod(1, "Somebody asked", 0, 0), mod(2, "Late invoices", 1, 0, { module: "ai-local-agent:RunLocalAIAgent", tools: Array.from({ length: n }, (_, i) => ({ name: `find_overdue_${i}`, flow: [mod(100 + i, `find_overdue_${i}`, 1 + i % 4, 1 + Math.floor(i / 4))] })), onerror: [mod(50, "Say that it did not work", 2, 1), mod(51, "Go on", 3, 1, { module: "builtin:Ignore" })] }), mod(3, "Give the answer", 2, 0, { filter: { name: "Not told already" } })] });
const node = (id: string, name: string, x: number, y: number, ...wires: string[][]) => ({ id, z: "t", type: "function", name, x, y, wires });
const loops = [{ id: "t", type: "tab", label: "Loops" }, node("1", "Every weekday at 8:30", 140, 120, ["3"]), node("2", "When somebody writes", 140, 200, ["3"]), node("3", "Who is asking", 380, 160, ["4"]), node("4", "What comes next", 600, 160, ["5"], ["6"], ["7"]), node("5", "Xero: Get sales invoices or purchase bills", 860, 80, ["4"]), node("6", "Stripe: Create a payment link", 860, 160, ["4"]), node("7", "Give it back", 860, 240)];
test("no step, name or line of a drawing runs into another, however tight it is drawn and however many tools there are", () => {
  const all = drawings([...[0, 1, 2, 3, 5, 7, 8, 11, 57].map((n) => ({ path: `${n}.json`, text: JSON.stringify(withTools(n)) })), { path: "loops.json", text: JSON.stringify(loops) }]); assert.equal(all.length, 10);
  for (const d of all) for (let level = 0; level < LEVELS.length; level++) for (const n of [2, 4, 6, 8, 57]) assert.deepEqual(wrong(d, level, n), [], `${d.path}, level ${level}, ${n} side by side`);
});
test("an agent's tools hang on one trunk, and what follows a failure goes the other way", () => {
  const d = drawings([{ path: "a.json", text: JSON.stringify(withTools(7)) }])[0]!, p = setOut(d, 1100, 560), agent = p.spots.get("2")!, trunk = agent.x + agent.w / 2, hung = p.ways.filter((w) => w.hangs); assert.equal(hung.length, 7); assert.ok(hung.every((w) => w.points.at(-1)![0] === trunk && w.points.at(-1)![1] === agent.y + agent.h)); assert.ok(p.spots.get("50")!.y + p.spots.get("50")!.h < agent.y + agent.h / 2); assert.ok(hung.every((w) => p.spots.get(w.from)!.y > agent.y + agent.h));
  assert.equal(p.spots.get("50")!.says, "If it fails"); const t = d.boxes.find((b) => b.id === "100")!; assert.deepEqual([t.name, t.tool, t.glyph], ["Find overdue 0", "find_overdue_0", "tool"]);
});
test("a drawing opens with all of it in view and every name, on a wide screen and a telephone; a large one opens where it can be read", () => {
  const d = drawings([{ path: "a.json", text: JSON.stringify(withTools(7)) }])[0]!, big = drawings([{ path: "b.json", text: JSON.stringify(withTools(57)) }])[0]!;
  for (const [w, h] of [[1100, 560], [374, 420]] as const) { const p = setOut(d, w, h); assert.ok(p.all && p.w * p.k <= w + 1 && p.h * p.k <= h + 1); assert.equal(shown(p, p.k, () => false).size, d.boxes.length); }
  const p = setOut(big, 1100, 560); assert.ok(!p.all && p.k === 1); const far = shown(p, .3, (id) => id === "140"); assert.ok(far.has("140") && far.size > 1 && far.size < big.boxes.length);
});
