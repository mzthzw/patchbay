// `patchbay show blueprint`: what agent.yaml may hold, looked up, so that nobody has to guess a field.
import { Mistake, type Command } from "../cli/types.ts";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { findPart, jsonOf } from "./describe.ts";
import { PAGES, pageText } from "./languages.ts";
import { frontPage, nextOf, partPage } from "./page.ts";
import { EXAMPLES, sampleOf } from "./samples.ts";

const HERE = join(import.meta.dirname, "../..", EXAMPLES, "agents");
/** A whole agent to read: the smallest, or the one that is named. */
function example(name: string) {
  const all = readdirSync(HERE).filter((n) => existsSync(join(HERE, n, "agent.yaml"))).map((n) => { const text = readFileSync(join(HERE, n, "agent.yaml"), "utf8"); return { name: n, text, job: String((parse(text) as { job?: unknown }).job ?? "") }; }).sort((a, b) => a.text.length - b.text.length);
  const one = name ? all.find((x) => x.name === name) : all[0], rest = all.filter((x) => x !== one).map((x) => `patchbay show blueprint example ${x.name}`);
  if (!one) throw new Mistake(`there is no example "${name}"; there is ${all.map((x) => x.name).join(", ")}`, rest);
  return { text: `${EXAMPLES}/agents/${one.name}/agent.yaml\n\n${one.text.trimEnd()}\n\nOther whole agents\n${all.filter((x) => x !== one).map((x) => `  ${x.name.padEnd(16)}${x.job}`).join("\n")}`, data: { name: one.name, text: one.text }, next: rest };
}
/** What was asked for as separate parts: with commas between them, or as words that are no part when put together. */
function apart(asked: string): string[] {
  if (asked.includes(",")) return asked.split(",").map((x) => x.trim()).filter(Boolean);
  const words = asked.split(/\s+/), there = (x: string) => Boolean(PAGES[x.toLowerCase()]) || !("near" in findPart(x));
  return words.length > 1 && !there(asked) && words.every(there) ? words : [asked];
}

export const commands: Command[] = [{
  name: "show blueprint", does: "read",
  about: "What agent.yaml may hold: every field with what it takes and a true example. Say which part, such as tools.steps, `values` or `conditions` for how expressions are written, or `example` for a whole agent",
  args: [{ name: "part", about: "The field, from the top: tools, tools.steps, starts.schedule. Several with commas between them. All top fields if left out", type: "text", place: true }],
  run: async ({ part = "" }) => {
    const parts = apart(String(part).trim());
    if (parts.length > 1) { const all = parts.map(one); return { text: all.map((x) => x.text).join("\n\n----\n\n"), data: Object.fromEntries(parts.map((p, i) => [p, all[i]!.data])), next: ["patchbay show blueprint"] }; }
    return one(parts[0] ?? "");
  },
}];
function one(asked: string): { text: string; data: unknown; next: string[] } {
  const whole = /^examples?(?:\s+(\S+))?$/i.exec(asked); if (whole) return example(whole[1] ?? "");
  const page = PAGES[asked.toLowerCase()];
  if (page) { const p = page(); return { text: pageText(p), data: p, next: ["patchbay show blueprint"] }; }
  const found = findPart(asked);
  if ("near" in found) {
    const under = found.under.path, there = found.under.parts.map((p) => p.name), next = found.near.map((n) => `patchbay show blueprint ${n}`);
    throw new Mistake(`there is no "${found.missing}" in ${under || "agent.yaml"}${there.length ? `; there is ${there.join(", ")}` : under ? "; it has no fields of its own" : ""}`, next.length ? next : [`patchbay show blueprint${under ? ` ${under}` : ""}`]);
  }
  if (!found.part.path) return { text: frontPage(), data: jsonOf(found.part), next: ["patchbay show blueprint example", "patchbay show blueprint tools", "patchbay show blueprint values"] };
  return { text: partPage(found.part, found.as), data: jsonOf(found.part, sampleOf(found.part)?.value), next: nextOf(found.part) };
}
