// Names the screens outside one agent have in common.
import type { BaseRead, Brought } from "../../../src/server/examples.ts";
import { many } from "../lib/words.ts";

/** Who answers the model calls, by the name the vendor gives it. */
export const MODEL: Record<string, string> = { anthropic: "Anthropic", bedrock: "Amazon Bedrock", foundry: "Microsoft Foundry", vertex: "Google Vertex AI", openai: "OpenAI" };
/** The groups of settings in their order, as src/options names them. Written out here so that a page need not fetch every setting for their titles; a test holds the two together. */
export const GROUP: Record<string, string> = { answers: "Answers", people: "People", starts: "When it starts", platforms: "Platforms", actions: "Actions", rules: "Rules", approvals: "Saying yes", limits: "Limits", knowledge: "Documents", memory: "Memory", handover: "Handing over", abilities: "Abilities", front: "Where people meet it", voice: "Telephone", privacy: "Privacy", records: "Record", flow: "Long work", team: "Several agents", model: "Model", calls: "Calls", host: "Where it lives", release: "New versions", testing: "Tests" };
/** Groups of settings that have a tab of their own under Settings. The rest are under All agents. */
export const PRIVACY = ["privacy", "memory", "records"], MODELS = ["model", "calls"], tabOf = (group: string) => PRIVACY.includes(group) ? "privacy" : MODELS.includes(group) ? "models" : "agents";
/** What is missing before a cloud can be asked. It is read once, when Patchbay starts, so looking again finds nothing new. */
export const setSays = (x: { state: string; says?: string }) => x.state !== "ready" && x.says?.startsWith("Set ") ? `${x.says} where Patchbay is started, then start it again.` : x.says;

const KIND: Record<Brought["kind"], [string, string]> = { rules: ["rule book", "rule books"], knowledge: ["knowledge base", "knowledge bases"], agents: ["other agent", "other agents"] };
/** What comes with an example: "2 rule books and 1 knowledge base". */
export function bringsSays(all: Pick<Brought, "kind">[]): string { const some = (Object.keys(KIND) as Brought["kind"][]).flatMap((k) => { const n = all.filter((b) => b.kind === k).length; return n ? [many(n, ...KIND[k])] : []; }); return some.length > 1 ? `${some.slice(0, -1).join(", ")} and ${some.at(-1)}` : some[0] ?? ""; }
/** Those whose name something else has here. The very same is used as it is, and nobody is asked. */
export const takenHere = (all: Brought[]) => all.filter((b) => b.here === "other");
export const takenSays = (b: Pick<Brought, "kind" | "name">) => `There is ${b.kind === "agents" ? "an agent" : `a ${KIND[b.kind][0]}`} called ${b.name} here already`;
export const insteadOf = (taken: Brought[], says: Record<string, "here" | "bring">) => Object.fromEntries(taken.map((b) => [b.id, says[b.id] === "here" ? "here" : b.free]));

/** How far the reading of what came with a copy is, over all its knowledge bases. `pieces`: read by now of the one it is at. */
export interface Reads { over: number; base: string; says: string; part: number; pieces: number }
export const NOREADS: Reads = { over: 0, base: "", says: "", part: 0, pieces: 0 };
/** What is being done to a copy, in one line. Nothing says how far the copying itself is, so no part of it is given. */
export function copySays(r: Reads, bases: { name: string; title: string }[]): string {
  const at = bases.findIndex((b) => b.name === r.base); if (at < 0) return r.over ? r.over < bases.length ? "Reading the next knowledge base" : "Opening the copy" : "Copying the agent and checking that the copy works";
  return `Reading ${bases[at]!.title}${bases.length > 1 ? `, ${at + 1} of ${bases.length}` : ""}. ${r.pieces ? `${many(r.pieces, "piece", "pieces")} so far` : "Nothing read yet"}`;
}
export function readsOn(r: Reads, x: { base: string; state: string; done?: number; of?: number; pieces?: number; says?: string }, bases: string[]): Reads {
  if (!bases.includes(x.base)) return r; const n = Math.max(1, bases.length);
  if (x.state !== "running") { const over = Math.min(n, r.over + 1); return { over, base: "", says: "", part: over / n, pieces: 0 }; }
  return { over: r.over, base: x.base, says: x.says ?? "", part: Math.max(r.part, Math.min(1, (r.over + (x.done ?? 0) / Math.max(1, x.of ?? 1)) / n)), pieces: x.pieces ?? 0 };
}
/** Those a person has to see to: nothing of it was read, or a part was not. */
export const notRead = (all: BaseRead[]) => all.filter((b) => b.why || b.left.length).map((b) => ({ base: b.base, title: b.title, whole: !!b.why, says: b.why ?? `${b.left[0]!.what}: ${b.left[0]!.why}${b.left.length > 1 ? `, and ${b.left.length - 1} more` : ""}` }));
export const notReadSays = (all: { whole: boolean }[]) => { const none = all.filter((b) => b.whole).length; return none ? `${none === 1 ? "One knowledge base has" : `${none} knowledge bases have`} not been read. The agent cannot look in ${none === 1 ? "it" : "them"} until ${none === 1 ? "it has" : "they have"}.` : "Some of what it looks things up in was not read."; };
