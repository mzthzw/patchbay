// What a new agent is to be made from: a sentence, files, an automation, a job from the library, an agent that is here
// already, or any of them together. Kept while the page is open, so going away and coming back loses nothing.
import { api, type AgentRow } from "../data/api.ts";
import { onWith } from "../app/way.ts";
import { data, loadAgents, notice } from "../data/state.ts";
import { go, to } from "../lib/route.ts";
import { store } from "../lib/store.ts";
import { server, words } from "./server.ts";
import type { AgentFull } from "../../../src/server/api.ts";
import type { Brought, Heard, JobRow } from "./shapes.ts";

export interface Sheaf { path: string; file: File }
interface State { say: string; /** What was heard, and in which words exactly. */ heard: Heard[]; of: string; files: Sheaf[]; automation: (Brought & { file: File }) | null; copy: AgentRow | null; job: JobRow | null; busy: boolean; bad: string }
export const bring = store<State>({ say: "", heard: [], of: "", files: [], automation: null, copy: null, job: null, busy: false, bad: "" });

let timer: ReturnType<typeof setTimeout> | undefined, now: AbortController | undefined;
export function say(text: string) {
  bring.set({ say: text, bad: "" }); clearTimeout(timer); now?.abort(); if (!text.trim()) return bring.set({ heard: [], of: text });
  timer = setTimeout(() => { now = new AbortController(); server.heard(text, now.signal).then((heard) => { if (bring.get().say === text) bring.set({ heard, of: text }); }, () => {}); }, 130);
}
/** Where things heard in `of` stand in `now`: moved along by what was typed before them, gone if it was typed through them. */
export function moved(heard: Heard[], of: string, now: string): Heard[] {
  if (of === now) return heard; let a = 0; const most = Math.min(of.length, now.length); while (a < most && of[a] === now[a]) a++; let z = 0; while (z < most - a && of[of.length - 1 - z] === now[now.length - 1 - z]) z++; const cut = of.length - z, by = now.length - of.length;
  return heard.flatMap((h) => { const at = h.at.flatMap(([x, y]): [number, number][] => y <= a ? [[x, y]] : x >= cut ? [[x + by, y + by]] : []); return at.length ? [{ ...h, at }] : []; });
}

/** Files as they come from a drop, folders opened. Hidden files are left behind. */
export async function dropped(t: DataTransfer): Promise<Sheaf[]> {
  const entries = [...t.items].filter((i) => i.kind === "file").map((i) => i.webkitGetAsEntry?.() ?? i.getAsFile()).filter((x) => x !== null), out: Sheaf[] = [];
  const walk = async (x: FileSystemEntry, under: string): Promise<void> => {
    if (x.name.startsWith(".") || out.length >= 2000) return; if (x.isFile) { const file = await new Promise<File | null>((r) => (x as FileSystemFileEntry).file(r, () => r(null))); if (file) out.push({ path: under + x.name, file }); return; }
    const reader = (x as FileSystemDirectoryEntry).createReader(); for (;;) { const some = await new Promise<FileSystemEntry[]>((r) => reader.readEntries(r, () => r([]))); if (!some.length) break; for (const y of some) await walk(y, `${under}${x.name}/`); }
  };
  for (const x of entries) if (x instanceof File) out.push({ path: x.name, file: x }); else await walk(x, ""); return out;
}
export const chosen = (list: FileList | null): Sheaf[] => [...list ?? []].filter((f) => !f.name.startsWith(".")).map((file) => ({ path: file.webkitRelativePath || file.name, file }));
/** n8n writes one workflow with its nodes, or several as a list; Make writes a flow. */
const automated = (d: unknown): boolean => { const o = d as Record<string, unknown> | null; return Array.isArray(d) ? d.some((x) => Array.isArray((x as Record<string, unknown> | null)?.nodes)) : Array.isArray(o?.nodes) || Array.isArray(o?.flow); };
/** Puts files with the others. One that an automation tool wrote is told apart by what is in it. */
export async function take(some: Sheaf[]) {
  const rest: Sheaf[] = []; let automation: State["automation"] = null;
  for (const s of some) {
    if (/\.json$/i.test(s.path) && s.file.size < 8e6) {
      const text = await s.file.text(); let d: unknown; try { d = JSON.parse(text); } catch { /* read as any other file */ }
      // One is taken over step by step. A second goes with the files, so neither is lost.
      if (automated(d) && !automation && !bring.get().automation) try { automation = { ...await server.automation(s.file.name, text), file: s.file }; continue; } catch (e) { notice(`${(e as Error).message} It is kept as an ordinary file.`, { bad: true }); }
    }
    rest.push(s);
  }
  bring.set((b) => { const have = new Set(b.files.map((f) => f.path)); return { bad: "", ...(automation ? { automation } : {}), files: [...b.files, ...rest.filter((f) => !have.has(f.path))] }; });
}
/** Files under one folder, or one file by itself. */
export interface Bundle { name: string; files: Sheaf[]; folder: boolean }
export function bundles(files: Sheaf[]): Bundle[] {
  const by = new Map<string, Sheaf[]>(); for (const f of files) { const cut = f.path.lastIndexOf("/"), key = cut < 0 ? "" : f.path.slice(0, cut); by.set(key, [...by.get(key) ?? [], f]); }
  return [...by].flatMap(([name, list]): Bundle[] => name && list.length > 1 ? [{ name, files: list, folder: true }] : list.map((f) => ({ name: f.path, files: [f], folder: false }))).sort((a, b) => Number(b.folder) - Number(a.folder));
}

/** Files on their way to a reading, by its name. They go on being sent when the page moves on to it. */
export const sending = store<Record<string, { done: number; of: number; failed: { path: string; says: string }[] }>>({});
export async function send(name: string, files: Sheaf[]) {
  const left = [...files]; let done = 0; const failed: { path: string; says: string }[] = [], tell = () => sending.set({ [name]: { done, of: files.length, failed: [...failed] } }); tell();
  await Promise.all([0, 1, 2].map(async () => { for (let f = left.shift(); f; f = left.shift()) { try { await server.bring(name, f.path, f.file); } catch (x) { failed.push({ path: f.path, says: words(x) }); } done++; tell(); } }));
}
const short = (text: string) => { const t = text.trim().split(/(?<=[.!?])\s/)[0]!.replace(/[.!?]$/, ""); return t.length < 48 ? t : t.slice(0, 48).replace(/\s+\S*$/, ""); };

/** On with it, in Basic or in Advanced, as this person has chosen. */
const begun = (agent: AgentFull) => { const { name } = agent.blueprint; data.set({ name, agent, sketch: null, agentBad: null, picked: [] }); void loadAgents(); clear(); go(onWith(name)); };
export async function start() {
  const b = bring.get(), text = b.say.trim(); if (b.busy) return; if (!text && !b.files.length && !b.automation && !b.copy) { bring.set({ bad: "Say what the job is, or bring something to start from." }); return; }
  bring.set({ busy: true, bad: "" });
  try {
    if (b.files.length) {
      const files = b.automation ? [...b.files, { path: b.automation.file.name, file: b.automation.file }] : b.files, r = await server.begin(text ? short(text) : bundles(b.files)[0]!.name.split("/").pop()!.replace(/\.\w+$/, ""), text); void send(r.name, files); clear(); go(to("reading", { reading: r.name }));
    } else if (b.copy) {
      const from = (await api.agent(b.copy.name)).blueprint, { name: _, title, patchbay: __, job, ...rest } = from, made = await api.create(text || job); const agent = await api.patch(made.blueprint.name, { ...rest, title: text ? made.blueprint.title : `${title}, copy` }); begun(agent);
    } else if (b.automation) {
      const made = await api.create(text || b.automation.name); const agent = await api.patch(made.blueprint.name, { ...b.automation.patch, title: b.automation.name }); begun(agent);
    } else begun(await api.create(text));
  } catch (x) { notice(`Not started. ${words(x)}`, { bad: true }); }
  bring.set({ busy: false });
}
const clear = () => { clearTimeout(timer); now?.abort(); bring.set({ say: "", heard: [], of: "", files: [], automation: null, copy: null, job: null, bad: "" }); };
