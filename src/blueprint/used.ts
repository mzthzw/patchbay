// An agent takes with it the calls it can make and no others: those its tools, starts, settings, flows and rules name, the ones
// that take a write back, and what is inside its reach. A try here sees exactly what the written project will hold.
import { full, told } from "../options/full.ts";
import { fixedOf, houseOf } from "../options/house.ts";
import { loose, path } from "../path/index.ts";
import type { Problem } from "../server/api.ts";
import { knownFor } from "../server/paths.ts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Operation } from "../catalogue/types.ts";
import { Mistake } from "../cli/types.ts";
import { openBook } from "../rules/file.ts";
import { callsOf, keeperFor } from "../knowledge/index.ts";
import { ready } from "../knowledge/work.ts";
import { reader } from "../runtime/doing.ts";
import { nameOf } from "../runtime/logins.ts";
import type { RuleBook } from "../rules/types.ts";
import { undoes } from "../runtime/calls.ts";
import { inReach } from "../runtime/rules.ts";
import type { Made } from "../runtime/trial.ts";
import type { Calls } from "../runtime/world.ts";
import { inspectAgent } from "./agents.ts";
import type { Inspection } from "./check.ts";
import { platformOf, type Light, type Shelf } from "./shelf.ts";
import type { Blueprint } from "./types.ts";

export function usedCalls(b: Blueprint, seen: Pick<Inspection, "calls">, shelf: Shelf): Calls {
  const own = new Map<string, Operation>(seen.calls), reached = new Map<string, Light[]>(), mine = new Set(b.platforms.map((p) => p.id));
  for (const op of seen.calls.values()) { const back = undoes(op, op.effect === "create" || op.effect === "send" ? shelf.calls(platformOf(op.id)) : []), whole = back && shelf.get(back.id); if (whole) own.set(whole.id, whole); }
  const reach = (platform: string): Light[] => {
    if (!b.reach?.length || !mine.has(platform)) return [];
    if (!reached.has(platform)) reached.set(platform, shelf.calls(platform).filter((o) => inReach(b.reach, b.platforms, o)));
    return reached.get(platform)!;
  };
  const allowed = (op: Operation | undefined) => op && (own.has(op.id) || inReach(b.reach, b.platforms, op)) && mine.has(platformOf(op.id)) ? op : undefined;
  return {
    get: (id) => own.get(id) ?? allowed(shelf.get(id)),
    platform: (id) => shelf.platform(id), facts: (id) => shelf.facts(id),
    calls: (platform) => [...new Map([...reach(platform), ...[...own.values()].filter((o) => platformOf(o.id) === platform)].map((o) => [o.id, o])).values()],
    find: (words, o) => shelf.find(words, o).filter((h) => own.has(h.id) || !!inReach(b.reach, b.platforms, h)),
  };
}

/** Everything that is wrong with an agent: what the vendors' descriptions say, and the ways out of its path that nothing deals with. */
export function problemsOf(root: string, name: string, shelf: Shelf): ReturnType<typeof inspectAgent> {
  const seen = inspectAgent(root, name, shelf);
  if (seen.agent.sheet.faults.length) return seen;
  const b = seen.agent.sheet.blueprint, where = seen.agent.sheet.where, had = new Set(seen.problems.map((p) => p.at));
  // A path through something half written says nothing worth reading.
  let left: Problem[] = [];
  if (!seen.problems.some((p) => p.level === "stop")) left = loose(path(b, knownFor(root, seen.agent, shelf))).filter((p) => !had.has(p.at));
  return { ...seen, problems: [...seen.problems, ...left.map((p) => { const at = where(p.at.split(".")); return { ...p, ...(p.line ? {} : { line: at.line }), ...(p.file || !at.file ? {} : { file: at.file }) }; })] };
}

/** An agent of this repo with everything it points at, ready to be tried. Throws where the checker would stop it. */
export function madeOf(root: string, name: string, shelf: Shelf, options: { anyway?: boolean } = {}): Made & { blueprint: Blueprint } {
  const seen = inspectAgent(root, name, shelf), stops = seen.problems.filter((p) => p.level === "stop"), b = seen.agent.sheet.blueprint;
  if (stops.length && (!options.anyway || seen.agent.sheet.faults.length)) throw new Mistake(`${name} has ${stops.length === 1 ? "a mistake" : `${stops.length} mistakes`} to put right first:\n${stops.slice(0, 5).map((p) => `  ${p.file ?? "agent.yaml"}${p.line ? `:${p.line}` : ""}  ${p.at}: ${p.says}`).join("\n")}`, [`patchbay check ${name}`]);
  const code = seen.agent.path, books = (b.rules.books ?? []).map((n): RuleBook => { const f = openBook(root, n); if (f?.book) return f.book; throw new Mistake(f ? `rules/${n}.yaml cannot be used yet: ${f.faults[0]?.says ?? "it has a mistake"}` : `there is no rule book "${n}"`, [f ? `patchbay rules check ${n}` : "patchbay rules list"]); });
  // A base is looked in as it was last read. One that was never read, or was changed since, is refused with what to do.
  const bases = b.knowledge ?? [], mine = new Set(b.platforms.map(nameOf)), checks = new Map(seen.calls);
  for (const k of bases) for (const id of callsOf(ready(root, k.base).base!).look) { const op = shelf.get(id); if (op?.effect === "read" && mine.has(platformOf(id))) checks.set(id, op); }
  const house = houseOf(root), fixed = fixedOf(house), does = effectsOf(b, shelf), says = told(b, house, does);
  return {
    blueprint: full(b, house, does), version: seen.agent.sheet.revision, calls: usedCalls(b, { calls: checks }, shelf), ...(fixed ? { house: fixed } : {}), ...(says.length ? { told: says } : {}),
    ...(books.length ? { books } : {}),
    // Who may see what a platform gave is asked there as the person, so only where the agent signs in to it as them.
    ...(bases.length ? { knows: (w) => keeperFor(bases, { folder: join(root, "knowledge"), store: w.store, read: reader(w), person: (p) => w.blueprint.platforms.some((x) => nameOf(x) === p && x.as === "person"), now: () => new Date(w.clock?.now() ?? Date.now()) }) } : {}),
    code: async (file) => { if (seen.agent.folder.read(file) === undefined) throw new Mistake(`agents/${name}/${file} is not there`); const m = await import(`${pathToFileURL(join(code, file)).href}?v=${seen.agent.sheet.revision}`); if (typeof m.default !== "function") throw new Mistake(`agents/${name}/${file} has no function to export as its default`); return m.default; },
    team: async (other) => (existsSync(join(root, "agents", other)) ? madeOf(root, other, shelf, options) : undefined),
  };
}
/** The kinds of call it makes. Some settings only mean something where it does more than read. */
export function effectsOf(b: Blueprint, shelf: Pick<Shelf, "get">): string[] {
  const of = (all: { call?: string; do?: any[]; steps?: any[]; together?: any[] }[] | undefined): string[] => (all ?? []).flatMap((s) => [...(s.call ? [shelf.get(s.call)?.effect ?? "read"] : []), ...of(s.do), ...of(s.steps), ...of(s.together?.flat())]);
  return [...new Set(["read", ...(b.tools ?? []).flatMap((t) => of(t.steps as never)), ...(b.flows ?? []).flatMap((f) => of(f.steps as never)), ...(b.reach ?? []).flatMap((r) => r.effects ?? [])])];
}
