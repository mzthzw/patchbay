// What a company has said for all its agents, one agent's settings, and the keys to models.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { booksIn } from "../blueprint/agents.ts";
import { changeText } from "../blueprint/file.ts";
import { between } from "../blueprint/versions.ts";
import { effectsOf } from "../blueprint/used.ts";
import { Mistake } from "../cli/types.ts";
import { faults, houseOf, houses } from "../options/house.ts";
import { forCompany, set, shown, type About } from "../options/shown.ts";
import type { House } from "../options/types.ts";
import type { Settings } from "./api.ts";
import { workersHere } from "./parts.ts";
import { peopleAt } from "./people.ts";
import type { Route, World } from "./route.ts";
import { readBook } from "../rules/file.ts";

/** Who the rule books name, group by group, and who may open these pages. */
function namesIn(w: World): Pick<Settings, "people" | "groups"> {
  const groups = new Map<string, { id: string; about: string; people: number }>(), people = new Map<string, Settings["people"][number]>(peopleAt(w.vault.home).all().map((p) => [p.name, { id: p.id, name: p.name, groups: [] }]));
  for (const n of booksIn(w.root)) for (const [id, g] of Object.entries(readBook(readFileSync(join(w.root, "rules", `${n}.yaml`), "utf8"), n).book?.groups ?? {})) {
    const list = g.people ?? []; groups.set(id, { id, about: g.about, people: Math.max(groups.get(id)?.people ?? 0, list.length) });
    for (const who of list) { const p = people.get(who) ?? { id: who, name: who, ...(who.includes("@") ? { email: who } : {}), groups: [] }; if (!p.groups.includes(id)) p.groups.push(id); people.set(who, p); }
  }
  return { people: [...people.values()], groups: [...groups.values()] };
}
const NONE: House = { patchbay: 1, name: "company", title: "", set: {}, fixed: [] };
const all = async (w: World): Promise<Settings> => { const h = houseOf(w.root); return { house: h ?? NONE, options: forCompany(h), ...namesIn(w), models: await w.models.state(), workers: await workersHere() }; };

/** One change, of everything sent or of nothing. The file keeps its notes. */
function say(root: string, b: any): void {
  const isSet = (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v);
  if (b.title !== undefined && typeof b.title !== "string") throw new Mistake("The company's name is a text"); if (b.set !== undefined && !isSet(b.set)) throw new Mistake("What to set is named values"); if (b.fixed !== undefined && !(Array.isArray(b.fixed) && b.fixed.every((x: unknown) => typeof x === "string"))) throw new Mistake("What is fixed is a list of settings");
  const name = houses(root).at(-1) ?? "company", file = join(root, "options", `${name}.yaml`), was = existsSync(file) ? readFileSync(file, "utf8") : `# What holds for every agent of this company. An agent may differ, but not in what is fixed.\npatchbay: 1\nname: ${name}\ntitle: ""\n`;
  const next = changeText(was, { ...(b.title !== undefined ? { title: b.title } : {}), ...(b.set ? { set: b.set } : {}), ...(b.fixed ? { fixed: b.fixed } : {}) }), bad = faults(parse(next)); if (bad.length) throw new Mistake(bad.join("; "));
  mkdirSync(join(root, "options"), { recursive: true }); writeFileSync(`${file}.new`, next); renameSync(`${file}.new`, file);
}
const aboutOf = (w: World, name: string): About => { const blueprint = w.books.stand(name).agent.sheet.blueprint; return { blueprint, house: houseOf(w.root), does: effectsOf(blueprint, w.shelf) }; };

export const settings: Route[] = [
  { at: "GET /api/settings", may: "owner", run: (_, w) => all(w) },
  { at: "PATCH /api/settings", run({ body }, w) { say(w.root, body); w.books.stale(); return all(w); } },
  { at: "GET /api/options", apart: ({ q }) => (q.get("agent") ? "look" : undefined), may: "owner", run: ({ q }, w) => { const n = q.get("agent"); if (!n) return all(w).then((s) => s.options); return shown(aboutOf(w, n)); } },
  { at: "GET /api/agents/:name/options", apart: "look", run: ({ at }, w) => shown(aboutOf(w, at.name!)) },
  {
    at: "PATCH /api/agents/:name/options", apart: "look", run(a, w) {
      const name = a.at.name!, from = a.from(); let x = aboutOf(w, name); const was = x.blueprint;
      for (const [id, v] of Object.entries(a.body)) x = { ...x, blueprint: set(x, id, v).blueprint };
      const p = between(was, x.blueprint); return typeof p === "object" && p !== null && !Object.keys(p).length ? w.books.full(name) : w.books.patch(name, p, from, "page");
    },
  },
  {
    // Straight to the keychain. It is in no answer, event, log or error.
    at: "POST /api/models/:through", may: "owner", most: 10_000, async run({ at, body }, w) {
      const t = at.through!; if (t !== "anthropic" && t !== "openai") throw new Mistake("A key is kept for Anthropic and for OpenAI. The others sign in with their own tools.");
      const key = String(body.key ?? "").trim(); if (!key) throw new Mistake("There is no key in that"); if (/\s/.test(key) || key.length > 500) throw new Mistake("That is not a key. It is one word, as the vendor shows it once.");
      await w.vault.set(`model/${t}`, key); return {};
    },
  },
  { at: "DELETE /api/models/:through", may: "owner", async run({ at }, w) { await w.vault.delete(`model/${at.through}`); return {}; } },
];
