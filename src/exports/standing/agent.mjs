// The agent itself, put together from agent.json: what it may do, the rules it is held to, and where it keeps things.
// engine/ does the work: every rule, limit, question and wait goes through it, whoever asks.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import engine from "./engine/index.mjs";

const HERE = import.meta.dirname;
export const written = JSON.parse(readFileSync(join(HERE, "agent.json"), "utf8"));

/** One agent of the file, as the engine is given it: the first, or one of its team. */
export function madeOf(a = written) {
  const ops = new Map(Object.entries(a.calls)), light = [...ops.values()].map(({ body, result, ...rest }) => rest);
  return {
    blueprint: a.blueprint, version: a.version, books: a.books, ...(a.fixed ? { house: a.fixed } : {}), ...(a.told ? { told: a.told } : {}),
    calls: { get: (id) => ops.get(id), platform: (id) => (Object.hasOwn(a.platforms, id) ? a.platforms[id] : undefined), facts: (id) => a.facts[id], calls: (p) => light.filter((o) => o.id.startsWith(`${p}.`)) },
    code: async (file) => { if (!a.code.includes(file)) throw new Error(`${file} is no part of this agent`); return (await import(join(HERE, a.blueprint.name === written.blueprint.name ? "" : join("team", a.blueprint.name), file.replace(/\.ts$/, ".mjs")))).default; },
    team: async (name) => { const m = (written.team ?? []).find((x) => x.blueprint.name === name) ?? (name === written.blueprint.name ? written : undefined); return m && madeOf(m); },
  };
}

/** A model, where it is given a key to one. Without it another program holds the conversation, and only what needs to think by itself cannot be done. */
export async function modelOf(blueprint, env = process.env) {
  if (env.MODEL_SCRIPT && existsSync(env.MODEL_SCRIPT)) return engine.scripted(JSON.parse(readFileSync(env.MODEL_SCRIPT, "utf8")));
  if (env.MODEL_KEY || env.ANTHROPIC_API_KEY) return engine.claude(blueprint, { key: env.MODEL_KEY || env.ANTHROPIC_API_KEY });
  return { name: "none", turn: async () => { throw new engine.ModelError("It has no model of its own.", "Set MODEL_KEY in .env for what it does by itself."); } };
}

/** The agent on the real platforms. */
export async function standing({ logins, store, model, tell, settings, line }) {
  const world = async (made, over = []) => {
    const lead = over.flatMap((x) => x.books), books = [...new Map([...lead, ...made.books].map((x) => [x.name, x])).values()];
    return engine.settle({
      blueprint: made.blueprint, version: made.version, on: "live", calls: made.calls, model, store, logins, settings: { ...settings }, code: made.code,
      line: line ?? ((name) => engine.liveLine(made.calls.platform(made.blueprint.platforms.find((p) => (p.alias ?? p.id) === name)?.id ?? name))),
      ...(made.house ? { house: made.house } : {}), ...(made.told ? { told: made.told } : {}), ...(tell ? { tell } : {}),
      team: async (name) => { const up = over.findIndex((x) => x.blueprint.name === name); if (up >= 0) return world(over[up], over.slice(0, up)); const t = await made.team(name); return t && world(t, [...over, made]); },
    }, { ...(books.length ? { books } : {}), ...(lead.length ? { lead: [...new Set(lead.map((x) => x.name))] } : {}), ...(model.name === "none" ? {} : { model }) });
  };
  return new engine.Agent(await world(madeOf()));
}
export { engine };
