// The agent itself, put together from agent.json: what it may do, the rules it is held to, and where it keeps things.
// engine/ does the work: every rule, limit, question and wait goes through it, whoever asks.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import engine from "./engine/index.mjs";

const HERE = import.meta.dirname;
export const written = JSON.parse(readFileSync(join(HERE, "agent.json"), "utf8"));

/** The knowledge bases, laid out where they can be read anew. What was read since is kept, until another one comes with this program. */
function bases(names, folder = join(resolve(process.env.DATA || join(HERE, "data")), "knowledge")) {
  for (const name of names) {
    const data = Buffer.from(readFileSync(join(HERE, "knowledge", `${name}.txt`), "utf8"), "base64"), sum = createHash("sha256").update(data).digest("hex"), to = join(folder, name), mark = join(to, "came-with.txt");
    if (existsSync(join(to, "index.kb")) && existsSync(mark) && readFileSync(mark, "utf8") === sum) continue;
    mkdirSync(to, { recursive: true }); writeFileSync(join(to, "index.kb"), data); writeFileSync(mark, sum);
  }
  return folder;
}
/** What it looks things up with. A platform's own pages are read as the person who asks, where people sign in to it themselves. */
const knows = (a, env = process.env) => (w) => {
  const calls = { ...w.calls, get: (id) => w.calls.get(id) ?? (a.anew && Object.hasOwn(a.anew, id) ? a.anew[id] : undefined) };
  return engine.keeperFor(a.blueprint.knowledge, {
    folder: bases(a.blueprint.knowledge.map((k) => k.base), env.DATA ? join(resolve(env.DATA), "knowledge") : undefined), store: w.store, read: (...x) => engine.reader({ ...w, calls })(...x),
    person: (p) => a.blueprint.platforms.some((x) => (x.alias ?? x.id) === p && x.as === "person"), now: () => new Date(w.clock?.now() ?? Date.now()),
  });
};

/** One agent of the file, as the engine is given it: the first, or one of its team. */
export function madeOf(a = written, env) {
  const ops = new Map(Object.entries(a.calls)), light = [...ops.values()].map(({ body, result, ...rest }) => rest);
  return {
    blueprint: a.blueprint, version: a.version, books: a.books, ...(a.fixed ? { house: a.fixed } : {}), ...(a.told ? { told: a.told } : {}),
    calls: { get: (id) => ops.get(id), platform: (id) => (Object.hasOwn(a.platforms, id) ? a.platforms[id] : undefined), facts: (id) => a.facts[id], calls: (p) => light.filter((o) => o.id.startsWith(`${p}.`)) },
    code: async (file) => { if (!a.code.includes(file)) throw new Error(`${file} is no part of this agent`); return (await import(join(HERE, a.blueprint.name === written.blueprint.name ? "" : join("team", a.blueprint.name), file.replace(/\.ts$/, ".mjs")))).default; },
    team: async (name) => { const m = (written.team ?? []).find((x) => x.blueprint.name === name) ?? (name === written.blueprint.name ? written : undefined); return m && madeOf(m, env); },
    ...(a.blueprint.knowledge?.length ? { knows: knows(a, env) } : {}),
  };
}

/** A model, where it is given a key to one. Without it another program holds the conversation, and only what needs to think by itself cannot be done. */
export async function modelOf(blueprint, env = process.env) {
  if (env.MODEL_SCRIPT && existsSync(env.MODEL_SCRIPT)) return engine.scripted(JSON.parse(readFileSync(env.MODEL_SCRIPT, "utf8")));
  if (env.MODEL_KEY || env.ANTHROPIC_API_KEY) return engine.claude(blueprint, { key: env.MODEL_KEY || env.ANTHROPIC_API_KEY });
  return { name: "none", turn: async () => { throw new engine.ModelError("It has no model of its own.", "Set MODEL_KEY in .env for what it does by itself."); } };
}

/** The agent on the real platforms. */
export async function standing({ logins, store, model, tell, settings, line, env }) {
  const world = async (made, over = []) => {
    const lead = over.flatMap((x) => x.books), books = [...new Map([...lead, ...made.books].map((x) => [x.name, x])).values()];
    return engine.settle({
      blueprint: made.blueprint, version: made.version, on: "live", calls: made.calls, model, store, logins, settings: { ...settings }, code: made.code,
      line: line ?? ((name) => engine.liveLine(made.calls.platform(made.blueprint.platforms.find((p) => (p.alias ?? p.id) === name)?.id ?? name))),
      ...(made.house ? { house: made.house } : {}), ...(made.told ? { told: made.told } : {}), ...(tell ? { tell } : {}),
      team: async (name) => { const up = over.findIndex((x) => x.blueprint.name === name); if (up >= 0) return world(over[up], over.slice(0, up)); const t = await made.team(name); return t && world(t, [...over, made]); },
    }, { ...(made.knows ? { knows: made.knows } : {}), ...(books.length ? { books } : {}), ...(lead.length ? { lead: [...new Set(lead.map((x) => x.name))] } : {}), ...(model.name === "none" ? {} : { model }) });
  };
  return new engine.Agent(await world(madeOf(written, env)));
}
export { engine };
