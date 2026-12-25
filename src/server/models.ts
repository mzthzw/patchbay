// Which model can be reached from this machine, and with whose key. A key is given to the kit that calls the model and to
// nothing else.
import type { Blueprint } from "../blueprint/types.ts";
import { through } from "../blueprint/abilities.ts";
import { claude } from "../runtime/claude.ts";
import type { ModelPort } from "../runtime/model.ts";
import type { Vault } from "./vault.ts";

export type KeyFor = "anthropic" | "openai";
const ENV: Record<KeyFor, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY" };
/** What each cloud's own kit looks for. */
const SIGNS: Record<string, string[]> = { bedrock: ["AWS_REGION"], vertex: ["ANTHROPIC_VERTEX_PROJECT_ID"], foundry: ["ANTHROPIC_FOUNDRY_RESOURCE"] };

export function modelsWith(vault: Vault, env: NodeJS.ProcessEnv = process.env) {
  const keyFor = async (who: KeyFor): Promise<string | undefined> => (await vault.get(`model/${who}`)) ?? (env[ENV[who]] || undefined);
  /** The port for an agent's own model, or undefined where nothing is signed in. */
  const portOf = async (b: Pick<Blueprint, "model" | "host">): Promise<ModelPort | undefined> => {
    const t = through(b);
    if (t !== "anthropic") return SIGNS[t]!.every((n) => env[n]) ? claude(b) : undefined;
    const key = await keyFor("anthropic");
    return key || env.ANTHROPIC_AUTH_TOKEN ? claude(b, key ? { key } : {}) : undefined;
  };
  return {
    keyFor, portOf,
    portFor: (id: string) => portOf({ model: { id, through: "anthropic" }, host: { id: "docker" } } as Pick<Blueprint, "model" | "host">),
    async state(): Promise<{ through: string; state: "ready" | "not signed in"; says?: string }[]> {
      return [{ through: "anthropic", ...((await keyFor("anthropic")) || env.ANTHROPIC_AUTH_TOKEN ? { state: "ready" as const } : { state: "not signed in" as const, says: "patchbay connect anthropic" }) },
        { through: "openai", ...((await keyFor("openai")) ? { state: "ready" as const } : { state: "not signed in" as const, says: "Only Codex uses it, when it is asked to work on an agent" }) },
        ...Object.entries(SIGNS).map(([t, n]) => ({ through: t, ...(n.every((x) => env[x]) ? { state: "ready" as const } : { state: "not signed in" as const, says: `${n.join(" and ")} is not set where Patchbay was started. Set it there, then start Patchbay again` }) }))];
    },
  };
}
export type Models = ReturnType<typeof modelsWith>;
