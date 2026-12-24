// How the parts of an agent are carried to each target, in the stand-in: sensible, and with every kind of answer in it.
import { partsOf, type Part } from "../../../src/exports/parts.ts";
import type { Carry, Login, Out, Whole, Written } from "../../../src/exports/types.ts";

const NODE: Record<string, string> = { n8n: "node", make: "module", "node-red": "node", "power-automate": "action", "logic-apps": "action", "step-functions": "state", flowise: "node", dify: "block" };
export function carriesOf(out: Out, whole: Whole): Carry[] {
  const auto = out.kind === "automation", voice = out.kind === "voice", code = ["project", "openai-agents", "claude-agent", "langgraph", "mcp", "openapi"].includes(out.id), node = NODE[out.id] ?? "part", nameOf = (id?: string) => whole.platforms[id ?? ""]?.name ?? id ?? "";
  const one = (p: Part): Omit<Carry, "at"> => {
    const [group, , third] = p.at.split("."), last = p.at.split(".").at(-1)!;
    if (out.id === "handbook") return group === "tests" || group === "model" ? { says: "Written down", how: "own", part: "What it was tried on" } : { says: "Written down in plain words", how: "own", part: group === "rules" ? "Rules and who says yes" : group === "tools" ? "What it can do" : "About it" };
    if (last === "rights") return out.each.how === "own" ? { says: `Each person signs in to ${nameOf(p.platform)} as themselves`, how: "own", part: "Sign-in" } : out.id === "dify" || out.id === "flowise"
      ? { says: `${out.name} makes every ${nameOf(p.platform)} call with one stored login`, how: "not", so: `Whoever talks to the agent can do in ${nameOf(p.platform)} what that one account can do, and ${nameOf(p.platform)} records the account and not the person. Give it an account with the fewest rights that will do.` }
      : { says: "Each person signs in through the small service, which makes the call as them", how: "back", part: "Sign-in service", so: `The service has to run somewhere ${out.name} can reach it.` };
    switch (group) {
      case "instructions": return { says: "Word for word", how: "own", part: voice ? "System prompt" : auto ? `AI agent ${node}` : "instructions.md" };
      case "model": return out.id === "copilot-studio" ? { says: "Copilot Studio picks the model", how: "not", so: "It answers with the model your Microsoft plan gives it. Run the tests there before anyone uses it." } : { says: "The same model", how: "own", part: auto ? `Chat model ${node}` : "Settings" };
      case "starts": return voice && p.says.includes("schedule") ? { says: "It cannot start by itself", how: "not", so: "Nobody is on the telephone at 8:30. Write the project as well, and let it do the morning list." } : { says: p.says.includes("schedule") ? "At the same times, in the same time zone" : "When somebody writes", how: "own", part: auto ? (p.says.includes("schedule") ? "Schedule Trigger" : "Webhook") : "Start" };
      case "platforms": return { says: "One login, made there by you", how: "own", part: `${nameOf(p.platform)} login` };
      case "tools": return third ? out.id === "make" && p.platform !== "xero" ? { says: "Make's own module does something else, so the call is made with its HTTP module", how: "own", part: "HTTP: Make a request" } : { says: auto ? `A ${node} of its own` : "The same call", how: code ? "code" : "own", part: auto ? (p.platform === "stripe" ? "HTTP Request" : nameOf(p.platform)) : "tools/" + p.at.split(".")[1] }
        : { says: auto ? "A workflow of its own, that the agent calls" : "A tool with the same name and inputs", how: code ? "code" : "own", part: auto ? "Sub-workflow" : "Tool" };
      case "knowledge": return auto ? { says: "Searched by the small service", how: "back", part: "Search service", so: "The files have to be read in once before the first question." } : { says: "The files go with it, and it searches them itself", how: code ? "code" : "own", part: "Knowledge" };
      case "rules": return last === "never" ? { says: "The call is not written at all, so nothing can make it", how: "own" } : last === "approver" ? { says: "The person who asked is asked back", how: "own", part: auto ? "Send and wait for a reply" : "Approval" } : { says: "Worked out by code, the same as here", how: "code", part: auto ? `Code ${node}: go through the rules` : "rules.js" };
      case "fronts": return last === "teams" ? (out.id === "make" ? { says: "Make can write to Teams but not wait for an answer in it", how: "not", so: "Use the web page that comes with the small service, or write it for n8n." } : { says: "People write to it in Teams", how: "own", part: auto ? "Microsoft Teams Trigger" : "Teams app" }) : { says: "It has an address of its own", how: "own", part: auto ? "Email Trigger" : "Mail" };
      case "tests": return auto || voice ? { says: "Each one can be run after you have brought it in", how: "back", part: "Test runner" } : { says: "Run by the project's own build", how: "code", part: "test/" };
      default: return { says: "The same", how: code ? "code" : "own" };
    }
  };
  return partsOf(whole).filter((p) => out.id !== "mcp" && out.id !== "openapi" || /^(tools|platforms|rules)/.test(p.at)).map((p) => ({ at: p.at, ...(p.platform ? { platform: p.platform } : {}), ...one(p) }));
}
export function loginsOf(out: Out, whole: Whole): Login[] {
  if (out.kind === "papers") return []; const own = out.each.how === "own";
  return whole.blueprint.platforms.map((p): Login => { const f = whole.platforms[p.id]!, person = p.as === "person"; return { platform: p.id, name: person && !own ? "Sign-in service" : `${f.name} for ${whole.blueprint.title}`, kind: p.auth === "key" ? "Key" : "Sign-in with a code (OAuth 2)", scopes: p.id === "xero" ? ["accounting.transactions.read", "accounting.contacts.read", "offline_access"] : p.id === "hubspot" ? ["crm.objects.contacts.read", "crm.objects.companies.read", "crm.objects.notes.write"] : p.id === "microsoft-graph" ? ["Mail.Send", "User.Read"] : [], where: out.kind === "project" ? "Your key store" : `${out.name}, under ${out.id === "make" ? "Connections" : "Credentials"}`, whose: person ? "each person" : "one for all" }; });
}
export function nextOf(out: Out, name: string, files: string[]): Written["next"] {
  const first = files[0] ?? "";
  if (out.id === "project") return [{ says: "Open the project", command: `cd out/${name}/project` }, { says: "Sign in to Azure", command: "azd auth login", page: "https://learn.microsoft.com/azure/developer/azure-developer-cli/" }, { says: "Put it there. It asks for each login the first time.", command: "azd up" }, { says: "Bring the Teams app to your admin", command: "teams/invoice-chaser.zip" }];
  if (out.id === "handbook") return [{ says: "Open it, or print it", command: `open out/${name}/handbook/${first}` }];
  return [{ says: `Make the logins below in ${out.name}, with exactly these names` }, ...(out.each.how === "back" ? [{ says: "Start the small service where it can be reached", command: `docker compose -f out/${name}/${out.id}/service/compose.yaml up -d` }] : []), { says: `Bring the ${files.filter((f) => f.endsWith(".json")).length > 1 ? "files" : "file"} in`, command: out.id === "n8n" ? `n8n import:workflow --separate --input=out/${name}/n8n/workflows` : first, ...(out.taken[0] ? { page: out.taken[0].page } : {}) }, { says: "Open the first one and turn it on" }, { says: "Run the tests against it", command: `patchbay test ${name} --at ${out.id}` }];
}
