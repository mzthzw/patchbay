// Guards over HTTP: what could go wrong with an agent, what holds it back, and trying to make it do wrong.
import { agentsIn } from "../blueprint/agents.ts";
import { nowhere, Refusal, type Ask, type Route, type World } from "../server/route.ts";
import { attack, guardsOf, stopAttack, Trying, turning } from "./service.ts";

const A = "/api/agents/:name/guards";
const nameIn = (a: Ask, w: World) => { const n = a.at.name!; if (!agentsIn(w.root).includes(n)) throw nowhere("No such agent"); return n; };
/** The page sends a turn of one guard without a revision: it says which guard, and not what the file looks like. */
const from = (a: Ask) => { try { return a.from(); } catch { return undefined; } };

export const routes: Route[] = [
  { at: `GET ${A}`, apart: "look", run: (a, w) => guardsOf(w, nameIn(a, w)) },
  { at: `PATCH ${A}`, apart: "look", run(a, w) {
    const name = nameIn(a, w), on = a.body?.on, accept = a.body?.accept; let patch;
    try { patch = turning(w, name, { ...(on ? { on } : {}), ...(accept ? { accept } : {}) }); } catch (e) { throw new Refusal(422, (e as Error).message); }
    if (Object.keys(patch).length) w.books.patch(name, patch, from(a), "page"); return guardsOf(w, name);
  } },
  { at: `POST ${A}/attack`, apart: "work", may: "try", async run(a, w) {
    const name = nameIn(a, w), risks = a.body?.risks; if (risks !== undefined && !(Array.isArray(risks) && risks.every((r) => typeof r === "string"))) throw new Refusal(422, "`risks` is a list of their ids");
    const model = await w.models.portOf(w.books.stand(name).agent.sheet.blueprint);
    try { const g = attack(w, name, { ...(risks ? { risks } : {}), ...(model ? { model } : {}), signal: w.signal, tell: (tried) => w.tell({ type: "tried", agent: name, tried }) }); g.done.catch(() => {}); return { attacks: g.attacks }; } catch (e) { if (e instanceof Trying) throw new Refusal(409, e.message); throw e; }
  } },
  { at: `POST ${A}/attack/stop`, apart: "work", may: "try", run(a, w) { stopAttack(w, nameIn(a, w)); return {}; } },
];
