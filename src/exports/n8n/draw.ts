// Workflows as n8n keeps them: nodes with a place on the page, and what leads where.
import { createHash } from "node:crypto";

export interface Node {
  id: string; name: string; type: string; typeVersion: number; position: [number, number]; parameters: Record<string, unknown>;
  credentials?: Record<string, { id: string | null; name: string }>; webhookId?: string; notes?: string; notesInFlow?: boolean;
  onError?: "continueRegularOutput" | "continueErrorOutput" | "stopWorkflow"; alwaysOutputData?: boolean; executeOnce?: boolean; retryOnFail?: boolean; maxTries?: number; waitBetweenTries?: number; disabled?: boolean;
}
export type Link = { node: string; type: string; index: number };
export interface Workflow { id: string; name: string; active: boolean; nodes: Node[]; connections: Record<string, Record<string, Link[][]>>; settings: Record<string, unknown>; tags?: string[] }

/** The newest version of each node in n8n 2.50.20, read from its own package. */
export const VERSIONS: Record<string, number> = {
  executeWorkflow: 1.4, executeWorkflowTrigger: 1.3, code: 2, if: 2.4, switch: 3.5, set: 3.5, filter: 2.4, merge: 3.3, httpRequest: 4.5, webhook: 2.3, respondToWebhook: 1.5, scheduleTrigger: 1.4, errorTrigger: 1, stickyNote: 1, wait: 1.3,
  dataTable: 1.1, form: 2.6, formTrigger: 2.8, stopAndError: 1, noOp: 1, splitInBatches: 3, manualTrigger: 1, emailSend: 2.1, slackTrigger: 1, slack: 2.7, xero: 1.1, stripe: 1, hubspot: 2.3, jira: 1, github: 1.1, salesforce: 1.2, serviceNow: 1,
  microsoftOutlook: 2, microsoftTeams: 2, telegram: 1.2, telegramTrigger: 1.5, microsoftTeamsTrigger: 1, gmail: 2.2, gmailTrigger: 1.4, googleChat: 1, whatsApp: 1.1, whatsAppTrigger: 1, discord: 2, ciscoWebex: 1, ciscoWebexTrigger: 1, twilio: 1, twilioTrigger: 1, microsoftOutlookTrigger: 1,
  "@agent": 3.1, "@agentTool": 3, "@toolWorkflow": 2.2, "@toolCode": 1.3, "@chatTrigger": 1.5, "@chat": 1.3, "@lmChatOpenAi": 1.3, "@lmChatAnthropic": 1.6, "@lmChatAzureOpenAi": 1.1, "@lmChatGoogleGemini": 1.2, "@lmChatAwsBedrock": 1.2, "@lmChatOpenRouter": 1, "@memoryBufferWindow": 1.4, "@memoryPostgresChat": 1.4,
  "@chainLlm": 1.9, "@mcpTrigger": 2.1, "@vectorStoreInMemory": 1.4, "@outputParserStructured": 1.3, crypto: 2, googleDriveTrigger: 1, microsoftOneDriveTrigger: 1, stripeTrigger: 1, jiraTrigger: 1.1,
};

export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
/** Sixteen letters and numbers, as n8n's own ids are, and the same every time the same agent is written. */
export function idOf(of: string): string {
  const all = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  let n = BigInt(`0x${hash(of).slice(0, 28)}`), out = "";
  while (out.length < 16) { out += all[Number(n % 62n)]; n /= 62n; }
  return out;
}
export const uuid = (of: string) => { const h = hash(of); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const WIDE = 240, HIGH = 176;

/** Puts a workflow together. Places are counted in columns and rows. */
export class Flow {
  nodes: Node[] = []; connections: Workflow["connections"] = {}; id: string; name: string;
  constructor(key: string, name: string) { this.id = idOf(key); this.name = name; }

  add(name: string, kind: string, parameters: Record<string, unknown>, at: [number, number], more: Partial<Node> = {}): string {
    let own = name;
    for (let i = 2; this.nodes.some((n) => n.name === own); i++) own = `${name} (${i})`;
    const typeVersion = VERSIONS[kind], webhook = more.webhookId === "" ? { webhookId: uuid(`${this.id}/${own}/hook`) } : {};
    if (typeVersion === undefined) throw new Error(`no version is known for the n8n node ${kind}`);
    this.nodes.push({ id: uuid(`${this.id}/${own}`), name: own, type: kind.startsWith("@") ? `@n8n/n8n-nodes-langchain.${kind.slice(1)}` : `n8n-nodes-base.${kind}`, typeVersion, position: [Math.round(at[0] * WIDE), Math.round(at[1] * HIGH)], parameters, ...more, ...webhook });
    return own;
  }
  /** `out`: which of its outputs. `kind`: "main", or what a part of an agent is: "ai_tool". */
  join(from: string, to: string, out = 0, kind = "main"): void {
    const outs = ((this.connections[from] ??= {})[kind] ??= []);
    while (outs.length <= out) outs.push([]);
    outs[out]!.push({ node: to, type: kind, index: 0 });
  }
  note(text: string, at: [number, number], wide: number, high: number, color = 7): void {
    const n = this.nodes.filter((x) => x.type === "n8n-nodes-base.stickyNote").length + 1;
    this.add(`Note ${n}`, "stickyNote", { content: text, width: Math.round(wide * WIDE), height: Math.round(high * HIGH), color }, at);
  }
  file(settings: Record<string, unknown> = {}): Workflow { return { id: this.id, name: this.name, active: false, nodes: this.nodes, connections: this.connections, settings: { executionOrder: "v1", ...settings } }; }
}

/** Another workflow, called with fields worked out here. */
export const calling = (to: { id: string; name: string }, value: Record<string, unknown>, types: Record<string, string> = {}) => ({
  workflowId: { __rl: true, mode: "list", value: to.id, cachedResultName: to.name },
  workflowInputs: { mappingMode: "defineBelow", value, matchingColumns: [], schema: Object.keys(value).map((id) => ({ id, displayName: id, type: types[id] ?? "string", required: false, defaultMatch: false, display: true, canBeUsedToMatch: true })), attemptToConvertTypes: false, convertFieldsToString: false },
});
export const taking = (types: Record<string, string>) => ({ inputSource: "workflowInputs", workflowInputs: { values: Object.entries(types).map(([name, type]) => ({ name, type })) } });
/** One way out for each value of `value`, named. */
export const ways = (value: string, all: { is: string; name: string }[]) => ({
  mode: "rules", options: {},
  rules: { values: all.map(({ is, name }) => ({ conditions: { options: { caseSensitive: true, leftValue: "", typeValidation: "strict", version: 4 }, combinator: "and", conditions: [{ id: uuid(`${value}/${is}`), leftValue: `={{ ${value} }}`, rightValue: is, operator: { type: "string", operation: "equals", name: "filter.operator.equals" } }] }, renameOutput: true, outputKey: name })) },
});
export const code = (jsCode: string) => ({ mode: "runOnceForAllItems", language: "javaScript", jsCode });
/** An item made from an expression that gives a whole object. */
export const made = (expression: string) => ({ mode: "raw", jsonOutput: `={{ ${expression} }}`, options: {} });
