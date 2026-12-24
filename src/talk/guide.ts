// Nobody to ask: what the guide makes of a message, written as one change where it changed something.
import { inspectAgent, patchAgent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { plan, reply, type Reply, type Seen } from "../guide/index.ts";
import type { Answered } from "./carriers/none.ts";
import type { Message } from "./types.ts";

export interface GuideOptions {
  root: string; shelf(): Shelf;
  /** What the guide may look at besides the blueprint: connections, the last tests, what the company has said. */
  around?(agent: string): Partial<Seen>;
  /** Runs a command that has to come first ("pull shopify"). Absent: the person is told to. */
  run?(command: string, signal: AbortSignal): Promise<void>;
  /** Takes back the last change made here. */
  undo(): string;
}
const STEP = /^\/a\/[^/]+\/([a-z]+)/;
/** The address of a step of an agent's page. */
export const stepAt = (agent: string, step: string): string => `/a/${encodeURIComponent(agent)}/${step}`;

export function byGuide(o: GuideOptions) {
  return async (m: Message, signal: AbortSignal): Promise<Answered> => {
    const name = m.about.find((a) => a.agent)?.agent ?? m.page?.agent, words = m.about.find((a) => a.kind === "words")?.words;
    if (!name) {
      if (/\?\s*$/.test(m.text) || m.text.trim().split(/\s+/).length < 4) return { says: "No agent is open here. Open one, or say in a sentence what a new one should do." };
      const p = plan(m.text, o.shelf()), on = p.platforms.map((x) => x.name);
      return { says: `**${p.title}**${on.length ? `, working in ${list(on)}` : ""}. The page to make it is open, with that filled in.${p.cannot.length ? ` It cannot do all of it: ${p.cannot[0]!.why}` : ""}`, open: { to: `/new?ask=${encodeURIComponent(m.text)}` } };
    }
    const at = m.about.find((a) => a.at && a.kind !== "file")?.at ?? m.page?.part, step = STEP.exec(m.page?.at ?? "")?.[1];
    const ask = () => {
      const seen = inspectAgent(o.root, name, o.shelf());
      return { r: reply(m.text, { blueprint: seen.agent.sheet.blueprint, problems: seen.problems, ...o.around?.(name) }, { ...(step ? { step: step as never } : {}), ...(at ? { at } : {}) }, o.shelf()), revision: seen.agent.sheet.revision };
    };
    let { r, revision } = ask();
    const first = r.done.find((d) => d.run?.again)?.run;
    if (first) { if (!o.run) return { says: `${first.says} first. In a terminal: \`patchbay ${first.command}\`` }; await o.run(first.command, signal); if (signal.aborted) return { says: "Stopped." }; ({ r, revision } = ask()); }
    if (r.undo) return { says: o.undo() };
    if (r.patch && Object.keys(r.patch).length && !signal.aborted) patchAgent(o.root, name, r.patch, revision, { by: "guide" });
    for (const d of r.done) if (d.run && !d.run.again && !signal.aborted) { if (o.run) await o.run(d.run.command, signal); }
    return told(r, name, words);
  };
}
function told(r: Reply, agent: string, words?: string): Answered {
  const next = r.next && r.done.length ? r.next : undefined;
  return { says: r.says || (r.understood ? "Done." : `Without a model I can fill in, find and explain, but not work that out${words ? " from the words you picked" : ""}.`), ...(next ? { asks: next.ask } : {}), ...(r.open ? { open: { to: stepAt(agent, r.open.step), agent, ...(r.open.at ? { part: r.open.at } : {}) } } : {}) };
}
const list = (a: string[]) => (a.length < 2 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a.at(-1)}`);
