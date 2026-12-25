// What an agent can look up, as a workflow it calls: the search of Patchbay itself and the pages as they were last read, both
// in one step. Who is asking comes from the conversation, and what they may not read is as if it were not there.
import { Packed, pack } from "../../knowledge/store/file.ts";
import { ASKED, nobody, type Readers } from "../../knowledge/readers.ts";
import type { Head } from "../../knowledge/store/types.ts";
import type { BaseUse } from "../../knowledge/types.ts";
import type { Field } from "../../blueprint/types.ts";
import type { KnowledgeKeeper } from "../../runtime/ports.ts";
import { bundle } from "../bundle.ts";
import type { Whole } from "../types.ts";
import { code, Flow, taking } from "./draw.ts";
import { workflowNode } from "./main.ts";

const START = "When something is looked up", WORK = "Look it up";
/** n8n takes 16 MB in one piece and no more, and the search stands beside the pages. */
const MOST = 12_000_000;

/** One base: carried, or why not. */
export interface Kept { base: string; head?: Head; why?: "not read" | "too large"; /** Pages that only their own platform can say who may see. */ held: number; /** Who alone is given some of it: groups and addresses. */ only: string[] }
export interface Knows {
  flow?: Flow; kept: Kept[];
  /** What the model is told of the bases it can look in. */ tells(bases?: string[]): string;
  /** Puts the look-up beside an agent. `bases`: the only ones it may look in there. */
  beside(flow: Flow, to: string, bases: string[] | undefined, about: string, at: [number, number]): void;
}

let carried: string | undefined;
/** The look-up as it is here, reading from what stands in the step and not from a disk. */
const engine = (): string => (carried ??= bundle("knowledge", ["knowledge/index.ts"], { instead: {
  "node:path": "return { join: (...parts) => parts.at(-1) };",
  "node:crypto": "// A mark that nobody who writes a page can know beforehand.\nconst randomBytes = (n) => ({ toString: () => Array.from({ length: n }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, \"0\")).join(\"\") });\nreturn { randomBytes };",
  "knowledge/kept.ts": "const open = new Map(), at = (dir) => { if (!open.has(dir)) open.set(dir, new Uint8Array(Buffer.from(pages()[dir], \"base64\"))); return open.get(dir); };\nconst builtIn = (dir) => (pages()[dir] ? dir : undefined), filesAt = (dir) => ({ read: async () => at(dir) }), headAt = (dir) => m_knowledge_store_file.headIn((from, length) => at(dir).slice(from, from + length));\nreturn { builtIn, filesAt, headAt };",
} }).replace(/await import\("\.\/build\.ts"\)/, "{ build() { throw new Error(\"It is not read again here\"); } }"));

const keeper = (uses: BaseUse[]) => `const keeper = knowledge.keeperFor(${JSON.stringify(uses)}, { folder: "", store: {}, read: () => { throw new Error("Nothing is read here"); } });`;
const pages = (data: Record<string, string>) => `/** The pages as they were read, each base in one piece. */\nfunction pages() { return ${JSON.stringify(data, null, 2)}; }`;

export function knowsOf(whole: Whole, key: string): Knows | undefined {
  const b = whole.blueprint; if (!b.knowledge?.length) return undefined;
  const data: Record<string, string> = {}, kept: Kept[] = []; let size = 0;
  for (const { base } of b.knowledge) {
    const file = whole.built?.(base); if (!file) { kept.push({ base, why: "not read", held: 0, only: [] }); continue; }
    const all = new Packed(file), never = (x: { readers: Readers }) => nobody(x.readers) || x.readers.some((any) => any.includes(ASKED)), out = new Set(all.docs.filter(never).map((d) => d.id));
    const docs = all.docs.filter((d) => !never(d)), tables = all.head.tables.filter((t) => !never(t)), less = out.size + all.head.tables.length - tables.length;
    const only = [...new Set([...docs, ...tables].flatMap((d) => d.readers.filter((any) => !any.includes("*")).flat()))];
    // What nobody can be given there does not go there, nor what another page says of it.
    const stay = () => { const pieces = all.all().filter((p) => !out.has(p.doc)), ids = new Set(pieces.map((p) => p.id)); return pack({ ...all.head, tables }, docs, pieces.map((p) => (p.against ? { ...p, against: p.against.filter((x) => ids.has(x.id)) } : p))); };
    const text = Buffer.from(less ? stay() : file).toString("base64");
    if (size + text.length > MOST) { kept.push({ base, head: all.head, why: "too large", held: less, only }); continue; }
    size += text.length; data[base] = text; kept.push({ base, head: all.head, held: less, only });
  }
  const uses = b.knowledge.filter((u) => data[u.base]);
  if (!uses.length) return { kept, tells: () => "", beside: () => {} };

  // Made from the very words that go there, so what the model is told and what it can do are the same.
  const make = new Function("uses", "Buffer", `${engine()}\nreturn knowledge.keeperFor(uses, { folder: "", store: {}, read() {} });\n${pages(data)}`) as (uses: BaseUse[], b: typeof Buffer) => KnowledgeKeeper;
  const of = (bases?: string[]) => make(bases ? uses.filter((u) => bases.includes(u.base)) : uses, Buffer), groups = Object.fromEntries(whole.books.flatMap((k) => Object.entries(k.groups ?? {}).filter(([, g]) => g.people?.length).map(([n, g]) => [n, g.people!])));

  const flow = new Flow(`${key}/look-up`, `${b.title}: what it can look up`);
  flow.add(START, "executeWorkflowTrigger", taking({ ask: "any", base: "any", bases: "any", about: "object" }), [0, 0]);
  flow.add(WORK, "code", code([
    "// Looks in the pages for what was asked, and gives the extracts with where each stands.",
    `const { ask, base: one, bases, about } = $input.first().json, base = one && one !== "null" ? one : undefined, only = bases ? JSON.parse(bases) : undefined;`,
    `/** Groups in the rules, by who is in them. */`, `const groups = ${JSON.stringify(groups)};`,
    `// Where it is not known who is asking, only what is for everybody is there.`,
    `const p = about?.person, person = p ? { ...p, groups: [...(p.groups ?? []), ...Object.keys(groups).filter((g) => groups[g].some((x) => [p.email, p.id].includes(x)))] } : { id: "", name: "nobody" };`, "",
    engine(), "", keeper(uses),
    `if (only && base && !only.includes(base)) return [{ json: { result: \`You can look only in \${only.join(", ")} for this.\` } }];`,
    `const found = [];`, `for (const b of only && !base ? only : [base]) found.push((await keeper.look({ ask, base: b }, person)).text);`,
    `return [{ json: { result: found.join("\\n\\n") } }];`, "", pages(data),
  ].join("\n")), [1, 0]);
  flow.join(START, WORK);
  flow.note(`## What it can look up\n${kept.filter((k) => !k.why).map((k) => `- **${k.head!.base.title || k.base}**, as it was read on ${k.head!.at.slice(0, 10)}`).join("\n")}\n\nThe pages stand in the step itself, so whoever can open this workflow can read them. They are not read again here: write the agent out again after a change.`, [-0.35, -1.4], 2.6, 1.2);
  return {
    flow, kept, tells: (bases) => (bases && !bases.some((x) => data[x]) ? "" : of(bases).prompt),
    beside(on, to, asked, about, at) {
      const bases = asked?.filter((x) => data[x]); if (bases && !bases.length) return;
      const more = bases ? { bases: JSON.stringify(bases) } : {}, had = on.nodes.find((n) => n.name.startsWith("look_up") && (n.parameters.workflowInputs as { value: { bases?: string } }).value.bases === more.bases);
      const n = on.nodes.filter((x) => /^look_up(_\d+)?$/.test(x.name)).length, { tool } = of(bases);
      on.join(had?.name ?? workflowNode(on, n ? `look_up_${n + 1}` : "look_up", tool.use, tool.input as Record<string, Field>, flow, about, at, more), to, 0, "ai_tool");
    },
  };
}
