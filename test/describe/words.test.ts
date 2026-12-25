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
  const part = /^show blueprint ([\w.]+)$/.exec(line)?.[1];
  if (part && !(part in PAGES) && "near" in findPart(part)) return `there is no part ${part}`;
};
/** Written by others and wrong when this was made. Take it out here once it is mended there. */
const KNOWN = ["skills/write-a-rule-book/SKILL.md: rules draft <policy file> <book>"];

test("every command they name is there and takes what it is given", () => {
  let n = 0;
  for (const f of PAGES_OF) for (const line of lines(f)) { n++; if (!KNOWN.includes(`${f}: ${line}`)) assert.equal(wrong(line), undefined, f); }
  assert.ok(n > 40, `only ${n} were found`);
  assert.ok(wrong("rules drat x") && wrong("test x --modle") && wrong("show blueprint tols"), "a wrong one is seen");
});

test("every file of the repo they name is there", () => {
  for (const f of PAGES_OF) for (const [, at] of text(f).matchAll(/`((?:skills|src|flows|rules|docs|test)\/[\w./-]+)`/g)) assert.ok(existsSync(join(REAL, at!)), `${f} names ${at}`);
});

test("help says what is near when it does not know a word, and lists a group", () => {
  const says = (line: string) => { try { const t = typed(line.split(" "), commands); return "list" in t ? `list ${t.list}` : `help ${t.command.name}`; } catch (e) { return `${(e as Error).message} | ${(e as { next?: string[] }).next?.join(" | ")}`; } };
  assert.equal(says("help check"), "help check"); assert.equal(says("help show blueprint"), "help show blueprint"); assert.equal(says("help kb"), "list kb");
  assert.match(says("help chek"), /there is no command "chek"; nearest: check.*patchbay help check/);
  assert.match(says("help guards"), /there is no command "guards".*patchbay show blueprint guards/);
  assert.match(says("help rules chek"), /patchbay help rules check/); assert.match(says("help zzqqx"), /there is no command "zzqqx" \| patchbay help$/);
});

test("AGENTS.md is short, and CLAUDE.md only points to it", () => {
  assert.ok(text("AGENTS.md").split("\n").length < 120); assert.equal(text("CLAUDE.md").trim(), "@AGENTS.md");
});
