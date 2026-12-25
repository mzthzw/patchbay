// The agents of a repo, on disk: agents/<name>/agent.yaml and the files beside it. Everything that reads or changes one comes
// through here, so a path never leaves the agent's own folder and nobody's newer change is written over.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { parse } from "yaml";
import { Mistake } from "../cli/types.ts";
import { inspect, type CheckOptions, type Inspection } from "./check.ts";
import { marks } from "../guide/parts.ts";
import { change, insideOnly, MAIN, patched, read, write, type Folder, type Sheet } from "./file.ts";
import { openBook } from "../rules/file.ts";
import type { Team } from "../flows/types.ts";
import { openBase, standing, unseen } from "../knowledge/base.ts";
import type { Shelf } from "./shelf.ts";
import type { Blueprint } from "./types.ts";
import { clashOf, shelfOfCopies, type By, type Clash } from "./versions.ts";
import { nearest } from "./words.ts";

export const AGENT_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const MOST = 2_000_000;

export interface Agent { name: string; path: string; folder: Folder; sheet: Sheet }

/** A folder read by relative paths that stay in it, links included. */
export function folderAt(path: string): Folder & { write(files: Record<string, string | null>): string[]; list(): { path: string; bytes: number }[] } {
  const full = (rel: string) => {
    if (!insideOnly(rel)) throw new Mistake(`"${rel}" is outside the agent's folder`);
    const at = join(path, rel);
    // The nearest part that exists tells where a link would lead.
    let there = at;
    while (!existsSync(there) && dirname(there) !== there) there = dirname(there);
    if (existsSync(path) && there.startsWith(path)) { const home = realpathSync(path), real = realpathSync(there); if (real !== home && !real.startsWith(home + sep)) throw new Mistake(`"${rel}" is a link that leads outside the agent's folder`); }
    return at;
  };
  return {
    read(rel) { if (!insideOnly(rel)) return undefined; const at = full(rel); return existsSync(at) && statSync(at).isFile() && statSync(at).size <= MOST ? readFileSync(at, "utf8") : undefined; },
    write(files) {
      const ready = Object.entries(files).map(([rel, text]) => [rel, full(rel), text] as const);
      for (const [, at, text] of ready) {
        if (text === null) { rmSync(at, { force: true }); continue; }
        mkdirSync(dirname(at), { recursive: true });
        // Whole or not at all: something else may be reading it.
        const half = `${at}.${process.pid}.part`;
        writeFileSync(half, text);
        renameSync(half, at);
      }
      return ready.map(([rel]) => rel);
    },
    list() {
      const out: { path: string; bytes: number }[] = [];
      const go = (dir: string, deep: number) => { for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) { if (e.name.startsWith(".") || e.name === "node_modules" || e.name.endsWith(".part")) continue; const at = join(dir, e.name); if (e.isDirectory()) { if (deep < 6) go(at, deep + 1); } else if (e.isFile()) out.push({ path: relative(path, at).split(sep).join("/"), bytes: lstatSync(at).size }); } };
      go(path, 0);
      return out.sort((a, b) => a.path.localeCompare(b.path));
    },
  };
}

const names = (dir: string, holds: (name: string) => boolean) => (existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith(".") && holds(n)).sort() : []);
export const agentsIn = (root: string) => names(join(root, "agents"), (n) => AGENT_NAME.test(n) && existsSync(join(root, "agents", n, MAIN)));
export const booksIn = (root: string) => names(join(root, "rules"), (n) => n.endsWith(".yaml")).map((n) => n.slice(0, -5));
export function basesIn(root: string): { name: string; sources: string[] }[] {
  return names(join(root, "knowledge"), (n) => existsSync(join(root, "knowledge", n, "base.yaml"))).map((name) => {
    let base: any;
    try { base = parse(readFileSync(join(root, "knowledge", name, "base.yaml"), "utf8")); } catch { /* Its own check says what is wrong with it. */ }
    return { name, sources: Array.isArray(base?.sources) ? base.sources.map((s: any) => String(s?.id)) : [] };
  });
}

/** The same with what is wrong in each one's own file, for the checker. */
function basesHeld(root: string): NonNullable<CheckOptions["bases"]> {
  return basesIn(root).map((b) => {
    const f = openBase(root, b.name), wrong = (f?.faults ?? []).map((x) => ({ says: `${x.at ? `${x.at}: ` : ""}${x.says}`, ...(x.line ? { line: x.line } : {}) }));
    if (f?.base) for (const [i, s] of f.base.sources.entries()) if ("path" in s && s.path && !existsSync(join(f.dir, s.path))) wrong.push({ says: `sources.${s.id}: there is nothing at knowledge/${b.name}/${s.path}`, ...(f.line(["sources", i]) ? { line: f.line(["sources", i])! } : {}) });
    return { ...b, wrong, ...(f?.base && !wrong.length ? { read: standing(f), unseen: (uses) => unseen(f.base!, uses) } : {}) };
  });
}

function placeOf(root: string, name: string): string {
  if (!AGENT_NAME.test(name)) throw new Mistake(`"${name}" cannot be an agent's name: lowercase letters, digits and dashes, e.g. invoice-chaser`);
  return join(root, "agents", name);
}
export function openAgent(root: string, name: string): Agent {
  const path = placeOf(root, name);
  if (!existsSync(join(path, MAIN))) { const all = agentsIn(root), near = nearest(name, all, 3, 0.3); throw new Mistake(`there is no agent "${name}"${near.length ? `; nearest: ${near.join(", ")}` : all.length ? `; there is ${all.slice(0, 8).join(", ")}` : ""}`, all.length ? [] : [`patchbay new ${name}`]); }
  const folder = folderAt(path);
  return { name, path, folder, sheet: read(folder) };
}

/** The teams under an agent's own, by who leads them. One that cannot be read leads nobody. */
function teamsOf(root: string, agent: Agent): Record<string, Team> {
  const out: Record<string, Team> = {}, visit = (name: string, sheet: Sheet | undefined) => { const team = (sheet?.blueprint as Partial<Blueprint> | undefined)?.team; if (!team || out[name] || !Array.isArray(team.members)) return; out[name] = team; for (const m of team.members) if (typeof m?.agent === "string") { let next: Sheet | undefined; try { next = openAgent(root, m.agent).sheet; } catch { continue; } visit(m.agent, next); } };
  visit(agent.name, agent.sheet);
  return out;
}

/** Everybody in those teams. One that cannot be read is left out: the check says so where it is named. */
const crewOf = (root: string, agent: Agent): Blueprint[] => [...new Set(Object.values(teamsOf(root, agent)).flatMap((t) => t.members.map((m) => m?.agent)))].flatMap((n) => { if (typeof n !== "string" || n === agent.name) return []; try { const s = openAgent(root, n).sheet; return s.faults.length ? [] : [s.blueprint]; } catch { return []; } });

/** What a blueprint is held against besides the catalogue. */
export function around(root: string, agent?: Agent): CheckOptions {
  return { agents: agentsIn(root), books: booksIn(root), book: (n) => openBook(root, n), bases: basesHeld(root), ...(agent ? { ...((agent.sheet.blueprint as Partial<Blueprint> | undefined)?.team ? { teams: teamsOf(root, agent), crew: crewOf(root, agent) } : {}), folder: agent.name, where: agent.sheet.where, has: (f) => agent.folder.read(f) !== undefined, read: (f) => { try { return agent.folder.read(f); } catch { return undefined; } } } : {}) };
}

/** One slip in a file makes a fault of many lines after it, so each file has one, the first. Files that are not there are each their own. */
const firstOf = (all: Sheet["faults"]): Sheet["faults"] => all.flatMap((f, i) => {
  const lost = (x: { says: string }) => /^there is no file |must be a file in the agent's own folder/.test(x.says), same = all.filter((x) => x.file === f.file && !lost(x));
  if (lost(f)) return same.length ? [] : [f];
  return all.indexOf(same[0]!) !== i ? [] : [{ ...f, says: `${f.says.split("\n")[0]}${same.length > 1 ? `. ${same.length - 1} more after it, which may all come from this one: put it right and check again` : ""}` }];
});

export function inspectAgent(root: string, name: string, shelf: Shelf): Inspection & { agent: Agent } {
  const agent = openAgent(root, name);
  // A file that is not YAML is one problem, not the hundred that follow from it.
  if (agent.sheet.faults.length) return { agent, problems: firstOf(agent.sheet.faults).map((f) => ({ at: f.file ?? MAIN, ...(f.file ? { file: f.file } : {}), line: f.line, step: "job", level: "stop", says: `cannot be read: ${f.says}` })), calls: new Map(), by: new Map(), effects: new Map(), reach: [], open: [] };
  return { agent, ...inspect(agent.sheet.blueprint, shelf, around(root, agent)) };
}

/** Applies a patch. `revision`: what the change was made from; an older one is refused, so nobody's work is lost. */
export function patchAgent(root: string, name: string, patch: unknown, revision?: string, how: { by?: By; /** Why, as a coding agent gives it. */ why?: string } = {}): { agent: Agent; changed: string[]; /** What a person should hear of how it was written. */ said?: string[] } {
  const agent = openAgent(root, name), copies = shelfOfCopies(root, "agents", name);
  if (revision !== undefined && revision !== agent.sheet.revision) {
    if (!/^[0-9a-f]{8,}$/.test(revision)) throw new Mistake(`"${revision.slice(0, 40)}" is not a revision of ${name}, which is at ${agent.sheet.revision}. Read it first, so that nothing newer is written over`, [`patchbay show ${name}`]);
    const had = copies.get<Blueprint>(revision), last = copies.all()[0];
    throw new Stale(name, clashOf({ sent: revision, now: agent.sheet.revision, base: had?.value, stands: agent.sheet.blueprint, patch, ...(last?.revision === agent.sheet.revision ? { by: last.by, at: last.at } : { by: "file" }) }));
  }
  keepAgent(root, agent, "file");
  const by = how.by ?? "terminal", was = agent.sheet.blueprint;
  // Who put each part in, in the same write. The guide's own answers carry their marks already.
  if (by !== "guide" && typeof patch === "object" && patch !== null && !Array.isArray(patch) && !agent.sheet.faults.length && (patch as any).guide !== null) {
    const put = marks(was, patched(was, patch) as Blueprint, by === "coding agent" || by === "chat" ? "agent" : "person", { ...(how.why ? { why: how.why } : {}), now: new Date().toISOString() });
    if (Object.keys(put).length) patch = { ...patch, guide: { ...put, ...(patch as any).guide } };
  }
  let files: Record<string, string | null>;
  const said: string[] = [];
  try { files = change(agent.folder, patch, said); } catch (e) { throw new Mistake((e as Error).message); }
  // An agent is known by its folder. A new name is a new folder, made on purpose.
  if (files[MAIN]) { const next = read({ read: (p) => (p in files ? files[p] ?? undefined : agent.folder.read(p)) }); if (next.blueprint.name !== agent.sheet.blueprint.name && next.blueprint.name !== name) throw new Mistake(`an agent is named by its folder, agents/${name}; copy it to a new folder to give it another name`); }
  const changed = folderAt(agent.path).write(files);
  if (!changed.length) return { agent, changed };
  const next = openAgent(root, name);
  keepAgent(root, next, by, how.why);
  return { agent: next, changed, ...(said.length ? { said } : {}) };
}
/** Keeps a copy of an agent as it stands, once for each version, so that a later save made from it can be told from newer ones. */
export function keepAgent(root: string, agent: Agent, by: By, why?: string): void { if (!agent.sheet.faults.length) shelfOfCopies(root, "agents", agent.name).keep({ revision: agent.sheet.revision, by, why, value: agent.sheet.blueprint }); }

/** A save made from an older copy. It carries both changes, so that whoever is saving can see the other. */
export class Stale extends Mistake {
  override name = "Stale";
  readonly clash: Clash;
  constructor(what: string, clash: Clash) { super(`${what} has changed since this was made${clash.both.length ? `, in the same place: ${clash.both.slice(0, 3).join(", ")}` : ""}`, [clash.both.length ? "look at both, and send what should stand with the new revision" : "the two do not touch; send the same again with the new revision to keep both"]); this.clash = clash; }
}

/** Makes an agent. It is written even where parts are still missing: `check` says which. */
export function makeAgent(root: string, name: string, blueprint: Partial<Blueprint>, by: By = "terminal"): Agent {
  const path = placeOf(root, name);
  if (existsSync(path)) throw new Mistake(`there is an agent "${name}" already`, [`patchbay show ${name}`]);
  folderAt(path).write({ [MAIN]: write({ ...blueprint, name }) });
  const agent = openAgent(root, name);
  keepAgent(root, agent, by);
  return agent;
}
