// Everywhere an agent can be written out to. One is here only once what it writes is at least held to the target's own
// published description.
import { make } from "./make/index.ts";
import { n8n } from "./n8n/index.ts";
import type { Exporter, OutId } from "./types.ts";

export const exporters: Exporter[] = [n8n, make];
export const exporterOf = (id: string): Exporter | undefined => exporters.find((e) => e.out.id === (id as OutId));

/** The mark it has in catalogue/logos, where that has another name. */
const LOGO: Partial<Record<OutId, string>> = { "logic-apps": "azure-logic-apps", "step-functions": "aws-step-functions", "openai-agents": "openai", "claude-agent": "claude" };
export const logoOf = (id: OutId): string => LOGO[id] ?? id;
