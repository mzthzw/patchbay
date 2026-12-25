// What a workflow file looks like in the tool it is for: n8n, Make and Node-RED keep the place of every step in the file.
import type { FileText } from "./shapes.ts";
export type Glyph = "start" | "clock" | "code" | "fork" | "join" | "set" | "wait" | "agent" | "model" | "tool" | "call" | "memory" | "send" | "stop" | "web" | "step" | "note";
export interface Box { id: string; name: string; /** What it is called in that tool. */ kind: string; x: number; y: number; w: number; h: number; round: boolean; glyph: Glyph; /** Words its platform may be known by, best first. */ of: string[]; /** Another workflow it calls, by its id. */ opens?: string; /** Names stand under it, or inside. */ inside: boolean; holds: Record<string, unknown>; login?: string; outs?: string[] }
export interface Line { id: string; from: string; to: string; /** A part of an agent hangs under it. */ hangs: boolean; out: number; outs: number; says?: string }
export interface Note { id: string; x: number; y: number; w: number; h: number; text: string }
export interface Drawing { id: string; title: string; path: string; tool: "n8n" | "Make" | "Node-RED"; boxes: Box[]; lines: Line[]; notes: Note[] }

const words = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/^./, (c) => c.toUpperCase());
const slug = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const N8N: Record<string, [Glyph, string]> = { executeWorkflowTrigger: ["start", "Called by another workflow"], webhook: ["start", "Webhook"], manualTrigger: ["start", "Manual Trigger"], chatTrigger: ["start", "Chat Trigger"], formTrigger: ["start", "Form Trigger"], errorTrigger: ["start", "Error Trigger"], mcpTrigger: ["start", "MCP Server Trigger"], scheduleTrigger: ["clock", "Schedule Trigger"], code: ["code", "Code"], toolCode: ["code", "Code Tool"], if: ["fork", "If"], switch: ["fork", "Switch"], filter: ["fork", "Filter"], merge: ["join", "Merge"], set: ["set", "Edit Fields"], wait: ["wait", "Wait"], agent: ["agent", "AI Agent"], agentTool: ["agent", "AI Agent Tool"], chainLlm: ["model", "Basic LLM Chain"], toolWorkflow: ["tool", "Call n8n Workflow Tool"], executeWorkflow: ["call", "Execute Sub-workflow"], memoryBufferWindow: ["memory", "Simple Memory"], dataTable: ["memory", "Data table"], httpRequest: ["web", "HTTP Request"], respondToWebhook: ["send", "Respond to Webhook"], emailSend: ["send", "Send Email"], stopAndError: ["stop", "Stop and Error"], splitInBatches: ["call", "Loop Over Items"], noOp: ["step", "No Operation"] };
const MODEL: Record<string, string> = { anthropic: "claude", openai: "openai", azureopenai: "azure", googlegemini: "gemini", awsbedrock: "aws", openrouter: "openrouter" };

interface NNode { id?: string; name: string; type: string; position?: [number, number]; parameters?: Record<string, unknown>; credentials?: Record<string, { name?: string }> }
interface NFile { id?: string; name?: string; nodes: NNode[]; connections?: Record<string, Record<string, ({ node: string; type: string; index: number }[] | null)[]>> }
function n8n(f: NFile, path: string): Drawing {
  const boxes: Box[] = [], notes: Note[] = [], lines: Line[] = [], hung = new Set<string>(), holds = new Set<string>();
  for (const [from, kinds] of Object.entries(f.connections ?? {})) for (const [kind, outs] of Object.entries(kinds)) outs.forEach((to, out) => to?.forEach((t, i) => { const hangs = kind !== "main"; if (hangs) { hung.add(from); holds.add(t.node); } lines.push({ id: `${from}/${kind}/${out}/${i}`, from, to: t.node, hangs, out, outs: outs.length }); }));
  for (const n of f.nodes) {
    const short = n.type.split(".").at(-1)!, p = n.parameters ?? {}, [x, y] = n.position ?? [0, 0]; if (short === "stickyNote") { notes.push({ id: n.name, x, y, w: Number(p.width) || 240, h: Number(p.height) || 160, text: String(p.content ?? "") }); continue; }
    const known = N8N[short], model = /^lmChat/.test(short), round = hung.has(n.name), agent = holds.has(n.name), bare = short.replace(/(Trigger|Tool)$/, ""), url = typeof p.url === "string" ? /https?:\/\/([^/"'{ ]+)/.exec(p.url)?.[1] : undefined, to = p.workflowId as { value?: unknown } | undefined, login = Object.values(n.credentials ?? {})[0]?.name;
    boxes.push({ id: n.name, name: n.name, kind: known?.[1] ?? (model ? `${words(short.slice(6))} Chat Model` : words(short)), x, y, w: agent ? 256 : 96, h: 96, round, glyph: model ? "model" : known?.[0] ?? (/Trigger$/.test(short) ? "start" : "step"), of: known && short !== "httpRequest" ? [] : model ? [MODEL[short.slice(6).toLowerCase()] ?? slug(short.slice(6))] : [...(short === "httpRequest" ? [] : [slug(bare)]), ...(n.name.includes(":") ? [n.name.split(":")[0]!] : []), ...(url ? [url] : [])], inside: agent, holds: p, ...(typeof to?.value === "string" ? { opens: to.value } : {}), ...(login ? { login } : {}) });
  }
  return { id: f.id ?? path, title: f.name ?? path, path, tool: "n8n", boxes, lines, notes };
}
interface MModule { id: number; module: string; mapper?: unknown; parameters?: unknown; filter?: { name?: string } | null; metadata?: { designer?: { x?: number; y?: number; name?: string } }; routes?: { flow: MModule[] }[]; /** What an agent may use, each a small flow of its own. */ tools?: { name?: string; flow?: MModule[] }[]; onerror?: MModule[] }
const MAKE: Record<string, [Glyph, string]> = { "gateway:CustomWebHook": ["start", "Webhooks"], "gateway:WebhookRespond": ["send", "Webhook response"], "builtin:BasicRouter": ["fork", "Router"], "builtin:BasicFeeder": ["call", "Iterator"], "builtin:BasicAggregator": ["join", "Array aggregator"], "util:SetVariables": ["set", "Set variables"], "util:SetVariable2": ["set", "Set variable"], "http:ActionSendData": ["web", "HTTP"], "http:MakeRequest": ["web", "HTTP"], "http:ActionSendDataAPIKeyAuth": ["web", "HTTP, with a key"], "ai-local-agent:RunLocalAIAgent": ["agent", "Make AI agent"], "builtin:Ignore": ["stop", "Ignore the error"], "google-email:ActionSendEmail": ["send", "Gmail"], "google-email:triggerWatchNewEmails": ["start", "Gmail: watch emails"], "json:ParseJSON": ["code", "Parse JSON"], "datastore:GetRecord": ["memory", "Data store"], "datastore:AddRecord": ["memory", "Data store"] };
function make(f: { name?: string; flow: MModule[] }, path: string): Drawing {
  const boxes: Box[] = [], lines: Line[] = [];
  const run = (flow: MModule[], from: string | null, out = 0, outs = 1, says = "") => { let last = from; flow.forEach((m, i) => { const id = String(m.id), d = m.metadata?.designer, known = MAKE[m.module], [app = "", act = ""] = m.module.split(":"), name = d?.name ?? words(act); boxes.push({ id, name, kind: known?.[1] ?? words(app), x: d?.x ?? boxes.length * 300, y: d?.y ?? 0, w: 104, h: 104, round: true, glyph: known?.[0] ?? "step", of: known ? /^google-email/.test(app) ? ["gmail"] : (known[0] === "web" && name.includes(":") ? [name.split(":")[0]!] : []) : [/^anthropic/.test(app) ? "claude" : app, ...(name.includes(":") ? [name.split(":")[0]!] : [])], inside: false, holds: { ...(m.parameters as object), ...(m.mapper as object) } }); if (last) lines.push({ id: `${last}/${id}`, from: last, to: id, hangs: false, out: i ? 0 : out, outs: i ? 1 : outs, ...(m.filter?.name ? { says: m.filter.name } : says && !i ? { says } : {}) }); last = id; m.routes?.forEach((r, k) => run(r.flow, id, k, m.routes!.length));
    for (const t of m.tools ?? []) if (t.flow?.length) { run(t.flow, null); lines.push({ id: `${t.flow[0]!.id}/tool/${id}`, from: String(t.flow[0]!.id), to: id, hangs: true, out: 0, outs: 1 }); } if (m.onerror?.length) run(m.onerror, id, 0, 1, "If it fails"); }); };
  run(f.flow, null); return { id: path, title: f.name ?? path, path, tool: "Make", boxes, lines, notes: [] };
}
interface RNode { id: string; type: string; z?: string; name?: string; label?: string; x?: number; y?: number; wires?: string[][]; info?: string; func?: string }
const RED: Record<string, Glyph> = { inject: "clock", function: "code", switch: "fork", change: "set", join: "join", split: "call", delay: "wait", "http request": "web", "http in": "start", "http response": "send", "link in": "start", "link out": "call", "link call": "call", catch: "stop", debug: "note" };
function red(all: RNode[], path: string): Drawing[] {
  return all.filter((n) => n.type === "tab").map((t) => { const own = all.filter((n) => n.z === t.id && n.x !== undefined && n.type !== "comment"), wide = (n: RNode) => Math.max(120, 56 + (n.name || n.type).length * 7.2);
    return { id: t.id, title: t.label ?? "Flow", path, tool: "Node-RED" as const, notes: all.filter((n) => n.z === t.id && n.type === "comment").map((n) => ({ id: n.id, x: (n.x ?? 0) - 100, y: (n.y ?? 0) - 15, w: 260, h: 34, text: n.name ?? "" })), boxes: own.map((n) => ({ id: n.id, name: n.name || words(n.type), kind: words(n.type), x: n.x! - wide(n) / 2, y: (n.y ?? 0) - 17, w: wide(n), h: 34, round: false, glyph: RED[n.type] ?? "step", of: (n.name ?? "").includes(":") ? [n.name!.split(":")[0]!] : [], inside: true, holds: Object.fromEntries(Object.entries(n).filter(([k]) => !["id", "z", "x", "y", "wires", "type", "name"].includes(k))) })), lines: own.flatMap((n) => (n.wires ?? []).flatMap((to, out) => to.map((x) => ({ id: `${n.id}/${out}/${x}`, from: n.id, to: x, hangs: false, out, outs: n.wires!.length })))) }; });
}
const read = new Map<string, Drawing[]>();
function one(f: FileText): Drawing[] {
  if (!f.path.endsWith(".json")) return []; const key = `${f.path}\n${f.text}`, had = read.get(key); if (had) return had; let out: Drawing[] = [];
  try { const v = JSON.parse(f.text) as unknown, o = v as { nodes?: unknown; connections?: unknown; flow?: unknown; metadata?: unknown } | null; if (Array.isArray(v)) out = v.some((x) => x?.type === "tab") ? red(v as RNode[], f.path) : []; else if (Array.isArray(o?.nodes) && o.connections) out = [n8n(v as NFile, f.path)]; else if (Array.isArray(o?.flow) && o.metadata) out = [make(v as { flow: MModule[] }, f.path)]; } catch { /* Not one that can be drawn. */ }
  if (read.size > 80) read.clear(); read.set(key, out); return out;
}
/** Everything in the files that can be drawn as the tool it is for draws it. */
export function drawings(files: FileText[]): Drawing[] {
  /* The agent's own comes first: the one whose name the others begin with. */
  const all = files.flatMap(one), main = all.find((d) => all.some((o) => o !== d && o.title.startsWith(`${d.title}: `))); return main ? [main, ...all.filter((d) => d !== main)] : all;
}
/** Reads them ahead, a file at a time, so that no frame waits for all of them. */
export async function readAhead(files: FileText[]) { let t = performance.now(); for (const f of files) { one(f); if (performance.now() - t > 4) { await new Promise((r) => setTimeout(r)); t = performance.now(); } } }
/** The room everything takes, with what stands under each step. */
export function room(d: Drawing): { x: number; y: number; w: number; h: number } {
  let a = Infinity, b = Infinity, c = -Infinity, e = -Infinity; const take = (x: number, y: number, w: number, h: number) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x + w); e = Math.max(e, y + h); };
  for (const n of d.notes) take(n.x, n.y, n.w, n.h); for (const n of d.boxes) n.inside ? take(n.x, n.y, n.w, n.h) : take(n.x - 40, n.y, n.w + 80, n.h + 58); return a === Infinity ? { x: 0, y: 0, w: 1, h: 1 } : { x: a, y: b, w: c - a, h: e - b };
}
/** The way of one line, from the right of one step to the left of the next, or up from under an agent. */
export function way(l: Line, from: Box, to: Box): string {
  if (l.hangs) { const x = from.x + from.w / 2, y = from.y, u = to.x + Math.min(to.w - 28, Math.max(28, x < to.x ? 28 : x > to.x + to.w ? to.w - 28 : x - to.x)), v = to.y + to.h + (to.inside ? 0 : /* Under its name. */ 58), k = Math.max(24, (y - v) / 2); return `M${x} ${y}C${x} ${y - k} ${u} ${v + k} ${u} ${v}`; }
  const x = from.x + from.w, y = from.y + (from.round ? from.h / 2 : from.h * (l.out + 1) / (l.outs + 1)), u = to.x, v = to.y + to.h / 2; if (u > x - 8) { const k = Math.max(24, (u - x) / 2); return `M${x} ${y}C${x + k} ${y} ${u - k} ${v} ${u} ${v}`; }
  const low = Math.max(from.y + from.h, to.y + to.h) + 74; return `M${x} ${y}C${x + 60} ${y} ${x + 60} ${low} ${x} ${low}L${u} ${low}C${u - 60} ${low} ${u - 60} ${v} ${u} ${v}`;
}
/** The nearest step from one, in the way an arrow points. */
export function nearest(d: Drawing, id: string, key: string): string | undefined {
  const me = d.boxes.find((b) => b.id === id); if (!me) return d.boxes[0]?.id; const mid = (b: Box) => [b.x + b.w / 2, b.y + b.h / 2] as const, [x, y] = mid(me); let best: string | undefined, least = Infinity;
  for (const b of d.boxes) { if (b === me) continue; const [u, v] = mid(b), dx = u - x, dy = v - y, [on, off] = key === "ArrowRight" ? [dx, dy] : key === "ArrowLeft" ? [-dx, dy] : key === "ArrowDown" ? [dy, dx] : [-dy, dx]; if (on < 12) continue; const far = on + Math.abs(off) * 2.4; if (far < least) { least = far; best = b.id; } } return best;
}
