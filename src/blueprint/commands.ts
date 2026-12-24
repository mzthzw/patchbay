// `patchbay show blueprint`: what agent.yaml may hold, looked up, so that nobody has to guess a field.
import { Mistake, type Command } from "../cli/types.ts";
import { findPart, jsonOf } from "./describe.ts";
import { PAGES, pageText } from "./languages.ts";
import { frontPage, nextOf, partPage } from "./page.ts";
import { sampleOf } from "./samples.ts";

export const commands: Command[] = [{
  name: "show blueprint", does: "read",
  about: "What agent.yaml may hold: every field with what it takes and a true example. Say which part, such as tools.steps, or `values` or `conditions` for how expressions are written",
  args: [{ name: "part", about: "The field, from the top: tools, tools.steps, starts.schedule. All top fields if left out", type: "text", place: true }],
  run: async ({ part = "" }) => {
    const asked = String(part).trim(), page = PAGES[asked.toLowerCase()];
    if (page) { const p = page(); return { text: pageText(p), data: p, next: ["patchbay show blueprint"] }; }
    const found = findPart(asked);
    if ("near" in found) {
      const under = found.under.path, there = found.under.parts.map((p) => p.name), next = found.near.map((n) => `patchbay show blueprint ${n}`);
      throw new Mistake(`there is no "${found.missing}" in ${under || "agent.yaml"}${there.length ? `; there is ${there.join(", ")}` : under ? "; it has no fields of its own" : ""}`, next.length ? next : [`patchbay show blueprint${under ? ` ${under}` : ""}`]);
    }
    if (!found.part.path) return { text: frontPage(), data: jsonOf(found.part), next: ["patchbay show blueprint tools", "patchbay show blueprint values"] };
    return { text: partPage(found.part, found.as), data: jsonOf(found.part, sampleOf(found.part)?.value), next: nextOf(found.part) };
  },
}];
