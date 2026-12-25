// What AGENTS.md and the skills tell a coding agent to type is there, and so is every part and file they name.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { findPart } from "../../src/blueprint/describe.ts";
import { PAGES } from "../../src/blueprint/languages.ts";
import { commandsOf } from "../../src/cli/engine.ts";
import { typed } from "../../src/cli/parse.ts";
import { REAL } from "../help/repo.ts";

const PAGES_OF = ["AGENTS.md", "CLAUDE.md", ...readdirSync(join(REAL, "skills"), { recursive: true }).map(String).filter((f) => f.endsWith(".md")).map((f) => `skills/${f}`)];
const text = (f: string) => readFileSync(join(REAL, f), "utf8");
const lines = (f: string) => [...text(f).matchAll(/`(?:\.\/)?patchbay ([^`\n]+)`|^(?:\.\/)?patchbay (.+)$/gm)].map((m) => (m[1] ?? m[2])!);
/** As a shell cuts it: quotes hold together, and a <name> to fill in is one word. */
const words = (line: string) => [...line.matchAll(/"([^"]*)"|'([^']*)'|<[^>]*>|\S+/g)].map((m) => m[1] ?? m[2] ?? (m[0].startsWith("<") ? "x" : m[0]));
const commands = await commandsOf(), names = new Set(commands.map((c) => c.name));
/** Its own words, before anything to fill in. `patchbay find` alone is only its name. */
const wrong = (line: string): string | undefined => {
  if (/^(help|mcp|serve)\b/.test(line) || line === "<command>") return;
  if (names.has(line)) return;
  try { const t = typed(words(line), commands); if ("list" in t) return `there is no "patchbay ${line}"`; } catch (e) { return `patchbay ${line}: ${(e as Error).message}`; }
  const part = /^show blueprint ([\w.,]+)/.exec(line)?.[1];
  for (const p of part?.split(",") ?? []) if (!(p in PAGES) && p !== "example" && "near" in findPart(p)) return `there is no part ${p}`;
};
test("every command they name is there and takes what it is given", () => {
  let n = 0;
  for (const f of PAGES_OF) for (const line of lines(f)) { n++; assert.equal(wrong(line), undefined, f); }
  assert.ok(n > 40, `only ${n} were found`);
  assert.ok(wrong("rules drat x") && wrong("test x --modle") && wrong("show blueprint tols"), "a wrong one is seen");
});

/** What a message of ours tells somebody to type: `patchbay ...` after a quote or a backtick. */
const told = (src: string) => [...src.matchAll(/["'`]patchbay ([a-z][a-z-]*)(?: ([a-z][a-z-]*))?/g)].filter((m) => m[1] !== "makes").map((m) => [m[1]!, m[2]] as const);
test("every command that a message of ours suggests is there", () => {
  const groups = new Set([...names].filter((n) => n.includes(" ")).map((n) => n.split(" ")[0]!)), there = ([a, b]: readonly [string, string | undefined]) => names.has(a) || (b ? names.has(`${a} ${b}`) : groups.has(a)) || ["help", "mcp", "serve"].includes(a);
  let n = 0; const wrong: string[] = [];
  for (const f of readdirSync(join(REAL, "src"), { recursive: true }).map(String).filter((f) => /\.(ts|mjs)$/.test(f))) for (const t of told(text(`src/${f}`))) { n++; if (!there(t)) wrong.push(`${f}: patchbay ${t.filter(Boolean).join(" ")}`); }
  assert.deepEqual(wrong, []); assert.ok(n > 150, `only ${n} were found`); assert.ok(!there(["add", undefined]) && !there(["kb", "nwe"]), "a wrong one is seen");
});

test("find says when no call speaks of what was asked", async () => {
  const find = commands.find((c) => c.name === "find")!, catalogue = await import("../../src/catalogue/index.ts"), run = async (words: string, more = {}) => ((await find.run({ words, ...more }, { catalogue, root: REAL } as never)) as { text: string }).text;
  assert.match(await run("look up a nurse's registration"), /No call of any platform here speaks of "nurse"\. These are only the nearest/);
  assert.match(await run("check a criminal record of a worker"), /None of these speaks of "criminal"; others do/);
  assert.doesNotMatch(await run("email an invoice"), /speaks of/); assert.doesNotMatch(await run("create a refund in stripe"), /speaks of/);
});

test("every file of the repo they name is there", () => {
  for (const f of PAGES_OF) for (const [, at] of text(f).matchAll(/`((?:skills|src|flows|rules|docs|test)\/[\w./-]+)`/g)) assert.ok(existsSync(join(REAL, at!)), `${f} names ${at}`);
});

test("help says what is near when it does not know a word, and lists a group", () => {
  const says = (line: string) => { try { const t = typed(line.split(" "), commands); return "list" in t ? `list ${t.list}` : `help ${t.command.name}`; } catch (e) { return `${(e as Error).message} | ${(e as { next?: string[] }).next?.join(" | ")}`; } };
  assert.equal(says("help check"), "help check"); assert.equal(says("help show blueprint"), "help show blueprint"); assert.equal(says("help kb"), "list kb");
  assert.match(says("help chek"), /there is no command "chek"; nearest: check.*patchbay help check/);
  assert.match(says("help handover"), /there is no command "handover".*patchbay show blueprint handover/);
  assert.match(says("help rules chek"), /patchbay help rules check/); assert.match(says("help zzqqx"), /there is no command "zzqqx" \| patchbay help$/);
});

test("AGENTS.md is short, and CLAUDE.md only points to it", () => {
  assert.ok(text("AGENTS.md").split("\n").length < 120); assert.equal(text("CLAUDE.md").trim(), "@AGENTS.md");
});
