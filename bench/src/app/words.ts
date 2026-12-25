// Names the screens outside one agent have in common.
import type { Brought } from "../../../src/server/examples.ts";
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
