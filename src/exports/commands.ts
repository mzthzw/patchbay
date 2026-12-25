// Writing an agent out for another tool, and beginning one from a file of another tool, from a terminal, a script or a coding agent.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, resolve, sep } from "node:path";
import { homedir } from "node:os";
import { Mistake, type Command, type Here, type Result } from "../cli/types.ts";
import type { Carry } from "./types.ts";

const HOW: Record<Carry["how"], string> = { own: "by its own parts", code: "as code written into it", back: "by a small program beside it", not: "not carried" };
const SIZE = 8_500_000;
/** A person may name any file of theirs. Whoever else asks reads inside this folder only. */
function fileFor(here: Here, path: string): string {
  const full = resolve(here.root, path.replace(/^~(?=\/)/, homedir())); if (!existsSync(full) || !statSync(full).isFile()) throw new Mistake(`There is no file ${path}`);
  const real = realpathSync(full), home = realpathSync(here.root); if (here.caller !== "person" && !real.startsWith(home + sep)) throw new Mistake(`${path} is outside this folder: copy it in first`);
  if (statSync(real).size > SIZE) throw new Mistake(`${path} is over 8 MB. An automation is far smaller than that.`);
  return readFileSync(real, "utf8");
}

export const commands: Command[] = [
  {
    name: "write", does: "files", about: "Write an agent out in full for another tool, into out/<agent>/<tool>, with a list of how each part of it is carried there. Without --to it says where it can go",
    args: [{ name: "agent", type: "text", place: true, required: true, about: "The agent, as in agents/<name>" }, { name: "to", type: "text", about: "Where: n8n or make" }, { name: "with", type: "list", about: "Settings of that output, as name=value" }],
    async run(given, here): Promise<Result> {
      const [{ exporterOf, exporters }, { chosen, writeOut }, { Unwritable }, { shelfAt }, { wholeOf }] = await Promise.all([import("./all.ts"), import("./keep.ts"), import("./parts.ts"), import("../blueprint/shelf.ts"), import("./whole.ts")]);
      const name = String(given.agent), shelf = shelfAt(here.root), outs = exporters.map((e) => e.out.id);
      if (!given.to) {
        const whole = wholeOf(here.root, name, shelf, { anyway: true }), rows = exporters.map((e) => ({ ...e.out, options: (e.options ?? []).map((o) => ({ id: o.id, label: o.label, of: o.value.is === "choice" ? o.value.of.map((c) => c.id) : [], usual: o.usual.is })), ...((): { not: Carry[] } | { cannot: string } => { try { return { not: e.plan(whole).filter((c) => c.how === "not") }; } catch (x) { return { cannot: (x as Error).message }; } })() }));
        return { text: rows.map((r) => [`${r.id}  ${r.name}. ${"cannot" in r ? `It cannot be written there: ${r.cannot}` : r.not.length ? `${r.not.length} of its parts are not carried there` : "All of it is carried there"}`, ...r.options.map((o) => `    --with ${o.id}=${o.of.join("|")}  ${o.label} (usual: ${o.usual})`)].join("\n")).join("\n"), data: rows, next: outs.map((o) => `patchbay write ${name} --to ${o}`) };
      }
      const to = exporterOf(String(given.to)); if (!to) throw new Mistake(`Nothing is written for "${given.to}" yet. There is: ${outs.join(", ")}`, [`patchbay write ${name}`]);
      const pairs = ((given.with as string[] | undefined) ?? []).map((p) => { const i = p.indexOf("="); if (i < 1) throw new Mistake(`Give a setting as name=value, not "${p}"`); return [p.slice(0, i), p.slice(i + 1)] as const; });
      let kept; try { kept = await writeOut(here.root, name, shelf, to, chosen(to, Object.fromEntries(pairs))); } catch (x) { if (x instanceof Unwritable) throw new Mistake([x.message, ...x.problems.map((p) => `  ${p.at}: ${p.says}`)].join("\n"), [`patchbay check ${name}`]); throw x; }
      here.tell({ type: "wrote", agent: name, out: to.out.id, path: kept.path, files: kept.files.map((f) => ({ path: f.path, bytes: Buffer.byteLength(f.text) })), next: kept.next.map((n) => ({ say: n.says, command: n.command ?? "" })), secrets: [] });
      const by = (h: Carry["how"]) => kept.carries.filter((c) => c.how === h), least = kept.carries.filter((c) => c.how === "not" || c.so);
      const text = [`Written to ${kept.path}: ${kept.files.length} files. ${kept.checked.map((c) => c.says).join(" ")}`, (["own", "code", "back", "not"] as const).filter((h) => by(h).length).map((h) => `${by(h).length} ${HOW[h]}`).join(", "), ...least.map((c) => `  ${c.at}: ${c.says}${c.so ? ` ${c.so}` : ""}`), "", "Then:", ...kept.next.map((n, i) => `  ${i + 1}. ${n.says}${n.command ? `\n     ${n.command}` : ""}`)];
      const { files, before: _, ...rest } = kept; return { text: text.join("\n"), data: { ...rest, files: files.map((f) => f.path) } };
    },
  },
  {
    name: "bring", does: "files", about: "Begin an agent from a workflow of n8n or a scenario of Make, given as its .json file, and say what of it could not be brought. Nothing in the file is run, and no key in it is kept",
    args: [{ name: "file", type: "text", place: true, required: true, about: "The .json file, as n8n or Make gives it" }, { name: "name", type: "text", about: "A name for the agent; otherwise the automation's own" }, { name: "look", type: "yes/no", about: "Only say what it would make" }],
    async run(given, here): Promise<Result> {
      const [{ bring, Unread }, { agentsIn, makeAgent, openAgent }, { shelfAt }, { slug }, { check }, { EMPTY }] = await Promise.all([import("./bring/index.ts"), import("../blueprint/agents.ts"), import("../blueprint/shelf.ts"), import("./bring/seen.ts"), import("../blueprint/check.ts"), import("../guide/lay.ts")]);
      const text = fileFor(here, String(given.file)), shelf = shelfAt(here.root), about = here.catalogue as { events?(id: string): { id: string }[] };
      let b; try { b = bring(basename(String(given.file)), text, { shelf, events: (p) => about.events?.(p) ?? [] }); } catch (e) { if (e instanceof Unread) throw new Mistake(e.message); throw e; }
      const made = `${b.steps} ${b.steps === 1 ? "step" : "steps"} from ${b.from}: ${b.patch.tools?.length ?? 0} tools, ${b.platforms.length ? `in ${b.platforms.join(", ")}` : "in no platform"}`, left = b.left.length ? ["", "Left behind:", ...b.left.map((l) => `  ${l}`)] : [];
      if (given.look) return { text: [`“${b.name}”. ${made}`, ...left].join("\n"), data: b, next: [`patchbay bring "${given.file}"`] };
      const taken = new Set(agentsIn(here.root)), base = given.name ? String(given.name) : slug(b.name); let name = base; if (!given.name) for (let i = 2; taken.has(name); i++) name = `${base}-${i}`;
      makeAgent(here.root, name, { ...EMPTY, title: b.name, asked: b.name, ...b.patch } as Parameters<typeof makeAgent>[2], here.caller === "person" ? "terminal" : here.caller);
      const agent = openAgent(here.root, name), stops = check(agent.sheet.blueprint, shelf).filter((p) => p.level === "stop"); here.tell({ type: "changed", agent: name, revision: agent.sheet.revision, by: here.caller === "person" ? "terminal" : here.caller, paths: [] });
      return { text: [`agents/${name}/agent.yaml. ${made}`, ...(stops.length ? ["", "To settle before it can work:", ...stops.map((p) => `  ${p.at}: ${p.says}`)] : []), ...left].join("\n"), data: { name, title: b.name, from: b.from, steps: b.steps, platforms: b.platforms, left: b.left, stops }, next: [`patchbay check ${name}`, `patchbay guide next ${name}`] };
    },
  },
];
