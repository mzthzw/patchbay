// What it keeps between conversations, in one of n8n's data tables: a line with whom it is about and until when. Read before
// the agent starts, and kept or taken out by two tools of its own.
import type { Whole } from "../types.ts";
import { code, Flow, made, taking, ways } from "./draw.ts";
import { table } from "./rules.ts";

const START = "When the agent keeps or forgets", WORK = "What to keep";
export const MEMORY = [{ name: "whose", type: "string" }, { name: "kind", type: "string" }, { name: "line", type: "string" }, { name: "text", type: "string" }, { name: "at", type: "string" }, { name: "until", type: "date" }, { name: "by", type: "string" }];
const is = (keyName: string, keyValue: string, condition = "eq") => ({ keyName, condition, keyValue });
export const row = (whole: Whole, what: string, operation: string, conditions: object[], more: Record<string, unknown> = {}) => ({ resource: "row", operation, dataTableId: table(whole, what), matchType: "allConditions", filters: { conditions }, ...more });
export const cells = (names: { name: string; type: string }[], from = "$json") => ({ columns: { mappingMode: "defineBelow", value: Object.fromEntries(names.map((c) => [c.name, `={{ ${from}.${c.name} }}`])), matchingColumns: [], schema: names.map((c) => ({ id: c.name, displayName: c.name, type: c.type, required: false, defaultMatch: false, display: true, canBeUsedToMatch: true })), attemptToConvertTypes: false, convertFieldsToString: false }, options: {} });

/** Reads what is kept about whoever is asking and about everybody, for "Before the agent". */
export const remembered = (whole: Whole) => row(whole, "memory", "get", [is("whose", "={{ $json.asked.person ? 'person:' + $json.asked.person.id : 'all' }}"), is("whose", "all")], { matchType: "anyCondition", returnAll: true });

export interface MemoryTool { name: string; what: string; about: string; takes: { name: string; about: string; choices?: string[] }[] }
export function memoryTools(whole: Whole): MemoryTool[] {
  const kinds = whole.blueprint.memory ?? [], of = kinds.find((k) => k.about === "case");
  if (!kinds.length) return [];
  const one = { name: "case", about: `Only for a case: the id of its ${of?.of?.split(".").pop() ?? "record"}` };
  return [
    { name: "remember", what: "keep", about: `Keeps one line for later conversations. ${kinds.map((k) => `${k.about}: ${k.keep}`).join(". ")}. Nothing secret, and nothing that is already in a platform.`, takes: [{ name: "kind", about: "What it is about", choices: kinds.map((k) => k.about) }, { name: "text", about: "One plain sentence" }, ...(of ? [one] : [])] },
    { name: "forget", what: "forget", about: "Takes out something kept earlier, when it is wrong or the person asks.", takes: [{ name: "line", about: 'Its id. "all" takes out everything about this person' }, ...(of ? [one] : [])] },
    ...(of ? [{ name: "look_back", what: "look", about: `Gives what was kept about one case: ${of.keep}. Look before you work on a case.`, takes: [{ name: "case", about: one.about.replace("Only for a case: t", "T") }] }] : []),
  ];
}

export function memoryFlow(whole: Whole, key: string): Flow {
  const b = whole.blueprint, kinds = b.memory ?? [], flow = new Flow(`${key}/memory`, `${b.title}: what it keeps`), of = kinds.find((k) => k.about === "case");
  flow.add(START, "executeWorkflowTrigger", taking({ what: "string", kind: "any", text: "any", line: "any", case: "any", about: "object" }), [0, 1]);
  flow.add(WORK, "code", code([
    "// How long each kind is kept, in days. A line is about the person asking, about one case, or for everybody.",
    `const days = ${JSON.stringify(Object.fromEntries(kinds.map((k) => [k.about, k.days])))};`,
    `const { what, kind, text, line, about, case: one } = $input.first().json, now = new Date();`,
    `const whose = (k) => (k === "person" ? about.person?.id && \`person:\${about.person.id}\` : k === "case" ? one && \`case:${of?.of ?? "case"}:\${one}\` : "all");`,
    `const say = (result) => [{ json: { do: "say", out: { result } } }];`,
    `if (what === "keep") {`,
    `  if (!days[kind]) return say(\`Not kept: this agent keeps nothing about "\${kind}". It keeps \${Object.keys(days).join(", ")}.\`);`,
    `  if (!whose(kind)) return say(kind === "case" ? "Not kept: say which case, by its id." : "Not kept: there is nobody here it could be about.");`,
    `  if (!String(text ?? "").trim()) return say("Not kept: there was nothing to keep.");`,
    `  // The same line kept twice stays one line.`,
    `  let id = 2166136261; for (const c of \`\${whose(kind)}/\${text}\`) id = Math.imul(id ^ c.codePointAt(0), 16777619) >>> 0;`,
    `  return [{ json: { do: "keep", whose: whose(kind), kind, line: id.toString(16).padStart(8, "0"), text: String(text).slice(0, 600), at: now.toISOString(), until: new Date(now.getTime() + days[kind] * 864e5).toISOString(), by: about.person?.id ?? "", days: days[kind] } }];`,
    `}`,
    `if (what === "look") return one ? [{ json: { do: "look", whose: whose("case") } }] : say("Say which case, by its id.");`,
    `// Only lines about this person, this case or everybody can be reached.`,
    `const all = String(line).trim() === "all", mine = (all ? ["person"] : Object.keys(days)).filter((k) => days[k] && whose(k));`,
    `if (!mine.length) return say("There was nothing kept under that.");`,
    `return [...new Set(mine.map(whose))].map((w) => ({ json: { do: "forget", whose: w, line: String(line).trim(), all } }));`,
  ].join("\n")), [1, 1]);
  flow.add("Which", "switch", ways("$json.do", [{ is: "keep", name: "keep it" }, { is: "forget", name: "take it out" }, { is: "look", name: "look" }, { is: "say", name: "neither" }]), [2, 1]);
  flow.join(START, WORK); flow.join(WORK, "Which");
  flow.add("Keep the line", "dataTable", row(whole, "memory", "upsert", [is("whose", "={{ $json.whose }}"), is("line", "={{ $json.line }}")], cells(MEMORY)), [3, -0.5]);
  flow.add("Take out what is too old", "dataTable", row(whole, "memory", "deleteRows", [is("until", "={{ $now.toISO() }}", "lt")], { options: {} }), [4, -0.5], { alwaysOutputData: true, executeOnce: true });
  flow.add("Say it is kept", "set", made(`{ result: "Kept for " + $('${WORK}').first().json.days + " days as " + $('${WORK}').first().json.line + "." }`), [5, -0.5], { executeOnce: true });
  flow.add("Take the line out", "dataTable", row(whole, "memory", "deleteRows", [is("whose", "={{ $json.whose }}"), is("line", "={{ $json.line }}", "={{ $json.all ? 'isNotEmpty' : 'eq' }}")], { options: {} }), [3, 0.5], { alwaysOutputData: true });
  flow.add("Say what went", "set", made(`{ result: $input.all().some((i) => i.json.line) ? "Forgotten." : "There was nothing kept under that." }`), [4, 0.5], { executeOnce: true });
  flow.add("What is kept about it", "dataTable", row(whole, "memory", "get", [is("whose", "={{ $json.whose }}")], { returnAll: true }), [3, 1.5], { alwaysOutputData: true });
  flow.add("Say what is there", "code", code(`const now = Date.now(), lines = $input.all().map((i) => i.json).filter((x) => x.line && Date.parse(x.until) > now);\nreturn [{ json: { result: lines.map((x) => \`- \${x.text} [\${x.line}, \${x.at.slice(0, 10)}]\`).join("\\n") || "Nothing is kept about it." } }];`), [4, 1.5]);
  flow.add("Say so", "set", made("$json.out"), [3, 2.5]);
  [["Keep the line", 0], ["Take the line out", 1], ["What is kept about it", 2], ["Say so", 3]].forEach(([n, i]) => flow.join("Which", n as string, i as number));
  flow.join("Keep the line", "Take out what is too old"); flow.join("Take out what is too old", "Say it is kept"); flow.join("Take the line out", "Say what went"); flow.join("What is kept about it", "Say what is there");
  flow.note(`## What it keeps\n${kinds.map((k) => `- **${k.about}** ${k.keep}, for ${k.days} days`).join("\n")}\n\nThe lines are in the data table **${(table(whole, "memory") as { value: string }).value}**. Take one out there and it is gone.`, [-0.35, -1.3], 2.2, 1.6);
  return flow;
}
