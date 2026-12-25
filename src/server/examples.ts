// The examples that come with Patchbay, and making a copy of one. Each stands in examples/<name>/, laid out as a repo is:
// agents/<name>/agent.yaml, and the rules/, knowledge/ and other agents it needs. A copy brings those with it. Nothing that
// is here already is written over: where a name is taken by something else, whoever copies says which of the two is meant.
import { cpSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, sep } from "node:path";
import { isMap, isScalar, isSeq, parseDocument, type Node } from "yaml";
import { AGENT_NAME, agentsIn, inspectAgent, keepAgent, openAgent } from "../blueprint/agents.ts";
import { MAIN } from "../blueprint/file.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import type { By } from "../blueprint/versions.ts";
import { nearest } from "../blueprint/words.ts";
import { Mistake } from "../cli/types.ts";
import { isBaseName, openBase, standing } from "../knowledge/base.ts";
import type { Built } from "../knowledge/types.ts";
import { isBookName, openBook } from "../rules/file.ts";

export type Kind = "rules" | "knowledge" | "agents";
/** One thing a copy brings beside the agent itself. `id`: its place, such as "rules/payables". */
export interface Brought { id: string; kind: Kind; name: string; title: string; /** What has that name here already: the very same, or something else. */ here?: "same" | "other"; /** A name nothing has here. */ free: string }
export interface Example { id: string; title: string; job: string; platforms: string[]; brings: Brought[] }
/** Some names are taken here by something else. Nothing was written. */
export class Taken extends Mistake { override name = "Taken"; readonly taken: Brought[]; constructor(says: string, next: string[], taken: Brought[]) { super(says, next); this.taken = taken; } }

const homeOf = (root: string, id: string) => join(root, "examples", id), isNamed = { rules: isBookName, knowledge: isBaseName, agents: (s: string) => AGENT_NAME.test(s) };
const at = (root: string, kind: Kind, name: string) => join(root, kind, kind === "rules" ? `${name}.yaml` : name);
const SAYS: Record<Kind, string> = { rules: "rule book", knowledge: "knowledge base", agents: "agent" };
/** The files of a thing, by their path in it. What starts with a dot was made on some machine, and a link may lead anywhere. */
function filesOf(path: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>(), go = (dir: string, under: string) => { for (const e of readdirSync(dir, { withFileTypes: true })) { if (e.name.startsWith(".")) continue; if (e.isDirectory()) go(join(dir, e.name), `${under}${e.name}/`); else if (e.isFile()) out.set(`${under}${e.name}`, readFileSync(join(dir, e.name))); } };
  if (!existsSync(path)) return out; if (lstatSync(path).isDirectory()) go(path, ""); else out.set("", readFileSync(path)); return out;
}
const alike = (a: string, b: string) => { const x = filesOf(a), y = filesOf(b); return x.size === y.size && [...x].every(([k, v]) => y.get(k)?.equals(v)); };
function freeName(root: string, kind: Kind, name: string, not: Set<string> = new Set()): string { let n = name; for (let i = 2; existsSync(at(root, kind, n)) || not.has(`${kind}/${n}`); i++) n = `${name}-${i}`; return n; }

/** What the agent names, and what the agents it works with name in turn. */
function needs(home: string, id: string): { kind: Kind; name: string }[] {
  const out = new Map<string, { kind: Kind; name: string }>(), put = (kind: Kind, name: unknown) => { if (typeof name !== "string" || !isNamed[kind](name) || !existsSync(at(home, kind, name))) return false; const k = `${kind}/${name}`; if (out.has(k)) return false; out.set(k, { kind, name }); return true; };
  const go = (name: string) => { const b = openAgent(home, name).sheet.blueprint; for (const r of b.rules?.books ?? []) put("rules", r); for (const k of b.knowledge ?? []) put("knowledge", k?.base); for (const m of b.team?.members ?? []) if (m?.agent !== id && put("agents", m?.agent)) go(m.agent); };
  go(id); return [...out.values()];
}
const titleOf = (home: string, kind: Kind, name: string): string => (kind === "rules" ? openBook(home, name)?.book?.title : kind === "knowledge" ? openBase(home, name)?.raw.title : openAgent(home, name).sheet.blueprint.title) || name;

const idsIn = (root: string) => { const dir = join(root, "examples"); return existsSync(dir) ? readdirSync(dir).filter((n) => AGENT_NAME.test(n) && existsSync(join(dir, n, "agents", n, MAIN))).sort() : []; };
function exampleAt(root: string, id: string): Example {
  const home = homeOf(root, id), b = openAgent(home, id).sheet.blueprint;
  return { id, title: b.title || id, job: b.job ?? "", platforms: (b.platforms ?? []).map((p) => p.id), brings: needs(home, id).map(({ kind, name }) => ({ id: `${kind}/${name}`, kind, name, title: titleOf(home, kind, name), ...(existsSync(at(root, kind, name)) ? { here: alike(at(home, kind, name), at(root, kind, name)) ? "same" as const : "other" as const } : {}), free: freeName(root, kind, name) })) };
}
/** One that cannot be read is left out, so that it does not hide the others. */
export const examplesIn = (root: string): Example[] => idsIn(root).flatMap((id) => { try { return [exampleAt(root, id)]; } catch { return []; } });

/** Writes the new names into a file, wherever it speaks of one of these things, and leaves the rest as it is written. */
function renamed(text: string, now: (kind: Kind, name: string) => string, top: Record<string, string>, files: Map<string, string>): string {
  const doc = parseDocument(text); if (doc.errors.length) throw new Mistake(`The example cannot be read: ${doc.errors[0]!.message.split("\n")[0]}`); let did = false;
  const turn = (n: unknown, to: (s: string) => string) => { if (isScalar(n) && typeof n.value === "string") { const v = to(n.value); if (v !== n.value) { n.value = v; did = true; } } }, each = (n: unknown, to: (s: string) => string) => { if (isSeq(n)) for (const x of n.items) turn(x, to); };
  const to = (kind: Kind) => (s: string) => now(kind, s);
  const go = (n: Node | null | undefined, under: string): void => {
    if (isSeq(n)) { for (const x of n.items) go(x as Node, under); return; } if (!isMap(n)) return;
    for (const p of n.items) {
      const k = isScalar(p.key) ? String(p.key.value) : "", v = p.value as Node | null;
      // What is given to a call, and what a test says, are the agent's own words.
      if (["with", "input", "given", "say"].includes(k)) continue;
      if (k === "agent") turn(v, to("agents")); else if (k === "base") turn(v, to("knowledge")); else if (k === "bases") each(v, to("knowledge")); else if (k === "books") each(v, to("rules"));
      else if (k === "from" && under === "starts") each(v, to("agents")); else if (k === "file") turn(v, (s) => files.get(s) ?? s); else go(v, k);
    }
  };
  go(doc.contents as Node | null, ""); for (const [k, v] of Object.entries(top)) if (doc.get(k) !== v) { doc.set(k, v); did = true; }
  return did ? doc.toString({ lineWidth: 0 }) : text;
}

export interface Wanted { /** The new agent's name, or none to take one from the title. */ name?: string; title?: string; /** For what is taken: "here" to use the one that is here, or another name for the one that comes. By its id. */ instead?: Record<string, string> }
/** How the reading of one knowledge base of a copy went. `why`: nothing was read, and this is the reason. `left`: what of it was not. */
export interface BaseRead { base: string; title: string; documents: number; pieces: number; left: Built["left"]; why?: string }
/** Reads the knowledge bases of a copy that have not been read yet, one after the other, so that the agent can look in them at
 * once. One that cannot be read is told of and stops nothing: the copy stands. What is on the web is left for a person to
 * fetch, since a copy asks nothing of any address. */
export async function readBases(root: string, names: string[], read: (base: string) => Promise<Built>): Promise<BaseRead[]> {
  const out: BaseRead[] = [];
  for (const base of names) {
    const f = openBase(root, base); if (!f || (f.base && standing(f) === "built")) continue;
    const row = { base, title: f.raw.title || base, documents: 0, pieces: 0, left: [] }, web = f.base?.sources.find((s) => s.from === "site");
    if (web?.from === "site") { out.push({ ...row, why: `it reads ${web.start}, and a copy fetches nothing from the web by itself` }); continue; }
    try { const b = await read(base); out.push({ ...row, documents: b.documents, pieces: b.pieces, left: b.left, ...(b.documents ? {} : { why: b.left[0] ? `${b.left[0].what}: ${b.left[0].why}` : "there is nothing in it" }) }); }
    catch (e) { out.push({ ...row, why: f.faults[0]?.says ?? (e as Error).message.split("\n")[0]! }); }
  }
  return out;
}

/** Copies an example into the repo. All of it, or nothing. `bases`: the knowledge bases its agents look in, for `readBases`. */
export function copyExample(root: string, id: string, want: Wanted, shelf: Shelf, by: By): { name: string; brought: string[]; used: string[]; bases: string[] } {
  const ids = idsIn(root); if (!ids.includes(id)) { const near = nearest(id, ids, 3, 0); throw new Mistake(ids.length ? `there is no example "${id}"; there is ${(near.length ? near : ids).join(", ")}` : "there are no examples yet"); }
  const home = homeOf(root, id), it = exampleAt(root, id), said = want.instead ?? {}, title = want.title?.trim();
  for (const k of Object.keys(said)) if (!it.brings.some((b) => b.id === k)) throw new Mistake(`"${k}" is not something ${id} brings${it.brings.length ? `; it brings ${it.brings.map((b) => b.id).join(", ")}` : ""}`);
  const slug = title?.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 48).replace(/-+$/, "") || id, name = want.name ?? freeName(root, "agents", slug);
  if (!AGENT_NAME.test(name)) throw new Mistake(`"${name}" cannot be an agent's name: lowercase letters, digits and dashes, e.g. invoice-chaser`);
  if (existsSync(at(root, "agents", name))) throw new Mistake(`there is an agent "${name}" already`, [`patchbay new ${freeName(root, "agents", name)} --from ${id}`]);

  const names = new Map<string, string>(), here = new Set<string>(), open: Brought[] = [], gone = new Set([`agents/${name}`]);
  for (const b of it.brings) {
    const s = said[b.id]; if (s === "here" || (s === undefined && b.here === "same")) { if (!b.here) throw new Mistake(`there is no ${b.id} here to use; leave it out and it is brought`); here.add(b.id); continue; }
    if (s === undefined && b.here) { open.push(b); continue; }
    const to = s ?? (gone.has(b.id) ? freeName(root, b.kind, b.name, gone) : b.name); if (!isNamed[b.kind](to)) throw new Mistake(`"${to}" cannot be the name of a ${SAYS[b.kind]}: lowercase letters, digits and dashes`);
    if (existsSync(at(root, b.kind, to)) || gone.has(`${b.kind}/${to}`)) throw new Mistake(`${b.kind}/${to} is taken too; ${freeName(root, b.kind, to, gone)} is free`);
    gone.add(`${b.kind}/${to}`); if (to !== b.name) names.set(b.id, to);
  }
  if (open.length) throw new Taken(`${open.map((b) => b.id).join(" and ")} ${open.length > 1 ? "are" : "is"} here already, with something else in ${open.length > 1 ? "them" : "it"}. Nothing was written: say whether to use what is here, or what to call the one that comes.`, [`patchbay new ${name} --from ${id} --instead ${open.map((b) => `${b.id}=here`).join(",")}`, `patchbay new ${name} --from ${id} --instead ${open.map((b) => `${b.id}=${b.free}`).join(",")}`], open);
  const now = (kind: Kind, n: string) => (kind === "agents" && n === id ? name : names.get(`${kind}/${n}`) ?? n);

  // It is laid out whole beside the agents, looked at there, and only then moved to its place.
  mkdirSync(join(root, "agents"), { recursive: true }); const stage = mkdtempSync(join(root, "agents", ".copy-")), put: string[] = [], moved: string[] = [];
  try {
    const files = new Map<string, string>(), lay = (path: string, data: Buffer | string) => { const to = join(stage, path); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, data); };
    const bring = it.brings.filter((b) => !here.has(b.id));
    // The papers a rule book was taken from come with it. One of the same name with other words in it is given another name.
    if (bring.some((b) => b.kind === "rules")) for (const [f, data] of filesOf(join(home, "rules"))) {
      if (!f.includes("/")) continue; const has = join(root, "rules", f); if (existsSync(has) && lstatSync(has).isFile() && readFileSync(has).equals(data)) continue;
      let to = f; const dot = /\.[^./]+$/.exec(f)?.[0] ?? "", stem = f.slice(0, f.length - dot.length); for (let i = 2; existsSync(join(root, "rules", to)); i++) to = `${stem}-${i}${dot}`;
      if (to !== f) files.set(f, to); lay(`rules/${to}`, data); put.push(`rules/${to}`);
    }
    for (const b of [...bring, { id: `agents/${id}`, kind: "agents" as const, name: id }]) {
      const to = now(b.kind, b.name), from = at(home, b.kind, b.name), own = b.id === `agents/${id}`;
      for (const [f, data] of filesOf(from)) {
        const place = join(b.kind, b.kind === "rules" ? `${to}.yaml` : to, f).split(sep).join("/"), main = f === "" || f === MAIN || f === "base.yaml";
        const yaml = f === "" || (b.kind === "knowledge" ? f === "base.yaml" : b.kind === "agents" && /\.ya?ml$/.test(f) && !f.startsWith("files/"));
        lay(place, yaml ? renamed(data.toString("utf8"), now, main ? { name: to, ...(own && title && f === MAIN ? { title } : {}) } : {}, files) : data);
      }
      put.push(`${b.kind}/${b.kind === "rules" ? `${to}.yaml` : to}`);
    }
    // What is here already and is to be used stands beside it, for the look at the whole.
    for (const k of here) { const [kind, n] = k.split("/") as [Kind, string]; cpSync(at(root, kind, n), at(stage, kind, n), { recursive: true }); }
    for (const n of agentsIn(stage)) if (!here.has(`agents/${n}`)) { const bad = inspectAgent(stage, n, shelf).problems.filter((p) => p.level === "stop"); if (bad.length) throw new Mistake(`The copy would not work, so nothing was written: ${bad.slice(0, 3).map((p) => `${p.at}: ${p.says}`).join("; ")}${bad.length > 3 ? `, and ${bad.length - 3} more` : ""}`); }
    // A move never lands on something else: whatever came to stand there meanwhile stops it, and what was moved goes again.
    for (const p of put) { const to = join(root, p), from = join(stage, p); mkdirSync(dirname(to), { recursive: true }); if (existsSync(to)) throw new Mistake(`${p} has just been made by somebody else, so nothing was written`, ["Try again"]); if (lstatSync(from).isDirectory()) renameSync(from, to); else linkSync(from, to); moved.push(to); }
  } catch (e) { for (const m of moved) rmSync(m, { recursive: true, force: true }); throw e; } finally { rmSync(stage, { recursive: true, force: true }); }
  for (const p of put) if (p.startsWith("agents/")) keepAgent(root, openAgent(root, basename(p)), by);
  return { name, bases: it.brings.filter((b) => b.kind === "knowledge").map((b) => now("knowledge", b.name)), brought: put.filter((p) => p !== `agents/${name}`), used: [...here].map((k) => (k.startsWith("rules/") ? `${k}.yaml` : k)) };
}
