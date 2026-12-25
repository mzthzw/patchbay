// Where an agent can go, as the stand-in tells it. The real list, with what is proved for each, comes from src/exports.
import type { Out, OutId } from "../../../src/exports/types.ts";

type Each = Out["each"]["how"];
const each: Record<Each, string> = {
  own: "Each person signs in as themselves there.",
  back: "A small service written with it keeps each person's own sign-in and makes the calls.",
  not: "It has one login for everybody.",
};
const out = (id: OutId, name: string, kind: Out["kind"], version: string, how: Each, level: Out["proved"]["level"], says: string, page: string): Out =>
  ({ id, name, kind, for: version, taken: [{ says, page }], proved: { level, on: level === "run" ? `${name} on this machine, against the practice platforms` : "2026-12-22", version }, each: { how, says: each[how] } });

export const OUTS: Out[] = [
  out("project", "Azure Container Apps", "project", "Node 22", "own", "run", "Runs from one command, or from the repository", "https://learn.microsoft.com/azure/container-apps/"),
  out("n8n", "n8n", "automation", "n8n 2.50.20", "back", "run", "Workflows are imported from a file", "https://docs.n8n.io/workflows/export-import/"),
  out("make", "Make", "automation", "Make, as its help pages described it in December 2026", "back", "shape", "In the Scenario Builder: the three dots, Import blueprint, and the file", "https://help.make.com/blueprints"),
  out("node-red", "Node-RED", "automation", "Node-RED 4.1", "back", "run", "Flows are imported from a file", "https://nodered.org/docs/user-guide/editor/workspace/import-export"),
  out("power-automate", "Power Automate", "automation", "Solution package", "own", "shape", "A solution is imported from a zip file", "https://learn.microsoft.com/power-automate/import-flow-solution"),
  out("logic-apps", "Azure Logic Apps", "automation", "2016-06-01 schema", "back", "shape", "A workflow definition is deployed from a template", "https://learn.microsoft.com/azure/logic-apps/"),
  out("step-functions", "AWS Step Functions", "automation", "Amazon States Language", "back", "run", "A state machine is made from its definition", "https://docs.aws.amazon.com/step-functions/"),
  out("copilot-studio", "Copilot Studio", "agent", "Solution package", "own", "shape", "An agent is imported in a solution", "https://learn.microsoft.com/microsoft-copilot-studio/"),
  out("dify", "Dify", "agent", "Dify 1.x", "back", "opened", "An app is imported from a DSL file", "https://docs.dify.ai/"),
  out("flowise", "Flowise", "agent", "Flowise 3", "back", "opened", "A flow is loaded from a file", "https://docs.flowiseai.com/"),
  out("openai-agents", "OpenAI Agents SDK", "agent", "Python", "own", "run", "A Python project", "https://openai.github.io/openai-agents-python/"),
  out("claude-agent", "Claude Agent SDK", "agent", "TypeScript", "own", "run", "A Node project", "https://docs.claude.com/en/api/agent-sdk/overview"),
  out("langgraph", "LangGraph", "agent", "Python", "own", "run", "A Python project", "https://docs.langchain.com/oss/python/langgraph/overview"),
  out("elevenlabs", "ElevenLabs", "voice", "Agents platform", "back", "shape", "An agent is made from its settings, by one call", "https://elevenlabs.io/docs/agents-platform/overview"),
  out("vapi", "Vapi", "voice", "Assistants", "back", "shape", "An assistant is made from its settings, by one call", "https://docs.vapi.ai/"),
  out("mcp", "MCP server", "tools", "MCP 2025-11-25", "own", "run", "Any client that speaks MCP can use its tools", "https://modelcontextprotocol.io/"),
  out("openapi", "OpenAPI", "tools", "OpenAPI 3.1", "own", "opened", "Other software reads the description of its calls", "https://spec.openapis.org/oas/latest.html"),
  out("handbook", "Handbook", "papers", "One page to print", "own", "opened", "Opened in a browser, or printed", "https://developer.mozilla.org/docs/Web/HTML"),
];
export const LOGO: Partial<Record<OutId, string>> = { project: "azure", "power-automate": "power-automate", "logic-apps": "azure-logic-apps", "step-functions": "aws-step-functions", "openai-agents": "openai", "claude-agent": "claude" };
