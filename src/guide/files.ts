// Starting from what a company has: a folder or a few files, read into findings that a person keeps or leaves out, and an agent
// made from what was kept. The reading itself is src/learn; this is what the guide's faces need of it. Node only.
import { existsSync, lstatSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { Mistake } from "../cli/types.ts";
import { begin, Learner, names, nobody, readBytes, whoCan, type Around } from "../learn/index.ts";
import { keptOf } from "../learn/give.ts";
import type { Found, LearnEvent, Open, Passage, Reading } from "../learn/types.ts";
import type { Brought } from "./plan.ts";
import { aboutOf, cap, slug } from "./words.ts";

/** What was typed or dropped, taken apart: the files and folders in it that are there, and the words around them. A terminal
 *  drops "/a/my\ files" or "'/a/my files'". A path says so by its shape: a word that happens to name a folder is a word.
 *  `gone`: it is a path and nothing else, and nothing is there. */
export function pathsIn(typed: string, from = process.cwd()): { paths: string[]; words: string; gone?: string } {
  const t = typed.trim(), at = (p: string) => resolve(from, p === "~" || p.startsWith("~/") ? join(homedir(), p.slice(1)) : p), HEAD = String.raw`(?:~?/|\.{1,2}/)`;
  if (new RegExp(`^${HEAD}`).test(t) && existsSync(at(t))) return { paths: [at(t)], words: "" };
  const paths: string[] = [], gone: string[] = [];
  const words = t.replace(new RegExp(String.raw`(?<=^|\s)(?:'(${HEAD}[^'\n]*)'|"(${HEAD}[^"\n]*)"|(${HEAD}(?:\\.|[^\s\\])*))`, "g"), (all, a?: string, b?: string, c?: string) => {
    const p = a ?? b ?? c!.replace(/\\(.)/g, "$1"), it = [p, p.replace(/[.,;:!?]+$/, "")].find((x) => existsSync(at(x))); if (it) { paths.push(at(it)); return ""; } gone.push(p); return all;
  }).replace(/\s+/g, " ").trim();
  return { paths, words, ...(!paths.length && gone.length && words.split(" ").length <= gone.length ? { gone: gone[0]! } : {}) };
}
const MOST = 2000;
/** Every file under what was named. Hidden files and links that lead elsewhere are left alone. */
export function filesUnder(paths: string[]): { name: string; path: string }[] {
  const out: { name: string; path: string }[] = [];
  const go = (path: string, as: string) => {
    const s = lstatSync(path); if (s.isSymbolicLink()) return;
    if (s.isDirectory()) { for (const f of readdirSync(path).sort()) if (!f.startsWith(".")) go(join(path, f), `${as}/${f}`); } else if (s.isFile()) out.push({ name: as, path });
    if (out.length > MOST) throw new Mistake(`That is more than ${MOST} files. Name a smaller folder`);
  };
  for (const p of paths) go(p, basename(p));
  if (!out.length) throw new Mistake("There are no files in there"); return out;
}

/** One finding as a face shows it. */
export interface Finding { id: string; kind: Found["kind"]; says: string; stands: string; /** Nothing in the files speaks against it. */ sure: boolean; decided?: "kept" | "changed" | "left out"; ask?: { says: string; choices: string[] }; /** What to know of it: how it was counted, what comes before it, and what else was offered for the same. */ more: string[]; lines: { head: string; from: { file: string; at: string; words: string }[] }[] }
export interface Files { name: string; title: string; state: Reading["state"]; reader: string; read: number; of: number; failed: { file: string; says: string }[]; hidden: number; found: Finding[]; /** Offered by the reader and no finding, each with the reason. */ untaken: { /** Without one it can only be shown. */ id?: string; says: string; why: string; is?: "kept" | "left out" }[]; open: Open[]; agent?: string }

const PART: Record<Extract<LearnEvent, { type: "learn" }>["part"], string> = { reading: "Reading", cases: "Going through the cases", rules: "Looking for what they have in common", testing: "Trying each rule on cases kept back", tests: "Making tests of real cases" };
export const KINDS: Record<Found["kind"], string> = { job: "What it is for", rule: "Rules", never: "Never", person: "Who says yes", step: "Steps", answer: "Answers", word: "Your words for things", manner: "How it speaks", platform: "Where it works", setting: "Settings", test: "Tests from real cases" };
const dot = (s: string) => s.trim().replace(/[.]?$/, "."), when = (x: { says: string; when?: string }) => (x.when && !x.says.includes(x.when) ? `${x.says.replace(/[.]$/, "")}, when ${x.when}` : x.says);
const STANDS: Record<Found["stands"], string> = { agreed: "written, and done", unwritten: "done, and written nowhere", "not followed": "written, and not done", "written only": "written; no case shows it", disagrees: "said two ways", once: "seen once" };
export function shown(r: Reading): Files {
  const file = new Map(r.sources.map((s) => [s.id, s.title || s.file])), from = (l: Passage[]) => l.slice(0, 6).map((p) => ({ file: file.get(p.source) ?? p.source, at: p.at, words: p.words }));
  return {
    name: r.name, title: r.title, state: r.state, reader: r.reader.name, read: r.sources.filter((s) => s.state === "read").length, of: r.sources.length, failed: r.sources.filter((s) => s.state === "failed").map((s) => ({ file: s.title || s.file, says: s.says ?? "" })),
    hidden: r.sources.reduce((n, s) => n + Object.values(s.hidden ?? {}).reduce((a, x) => a + (x ?? 0), 0), 0), open: r.open.filter((o) => !o.answer), ...(r.agent ? { agent: r.agent } : {}), untaken: (r.untaken ?? []).map((u) => ({ ...(u.id ? { id: u.id } : {}), says: when(u), why: u.why, ...(u.decided ? { is: u.decided.is } : {}) })),
    found: r.found.map((f) => ({
      id: f.id, kind: f.kind, says: f.says, sure: !f.ask && ["agreed", "unwritten", "written only"].includes(f.stands), stands: [STANDS[f.stands], f.count ? `${f.count.kept} of ${f.count.of} cases` : ""].filter(Boolean).join(", "), ...(f.decided ? { decided: f.decided.is } : {}), ...(f.ask ? { ask: { says: f.ask.says, choices: f.ask.choices.map((c) => c.label) } } : {}),
      more: [...(f.notes ?? []).map(dot), ...(f.after ?? []).map((a) => `Comes after: ${dot(a.says)} Where both speak of a case, that one was followed in ${a.kept} of ${a.of}.`), ...(f.also ?? []).map((a) => `Also offered as: ${dot(when(a))}`)],
      lines: ([["Written", f.written], ["Done", f.done], ["Done otherwise", f.otherwise]] as const).filter(([, l]) => l.length).map(([head, l]) => ({ head: l.length > 6 ? `${head}, the first 6 of ${l.length}` : head, from: from(l) })),
    })),
  };
}

/** The readings of this repo, for a person at the guide. Whoever runs a face of it is a person: a coding agent is refused before. */
/** Something is kept, so an agent can be made of it. */
export const anyKept = (n: Files) => n.found.some((x) => x.decided && x.decided !== "left out") || n.untaken.some((x) => x.is === "kept");
export interface Reads {
  /** Who would read: a model with the key kept here, or plain patterns. */
  who(): Promise<{ model: boolean; name: string }>;
  /** Takes files in and reads them. `hear` is told whenever there is more to show. */
  add(paths: string[], how: { name?: string; asked?: string; plain?: boolean }, hear: (now: Files, says?: string) => void): Promise<Files>;
  /** Reads again, once a question such as the price was answered. */
  again(name: string, hear: (now: Files, says?: string) => void): Promise<Files>;
  now(name: string): Files;
  /** The id of a finding, or of something offered and not taken. */
  decide(name: string, id: string, is: "kept" | "left out" | null, choice?: number): Files;
  answer(name: string, id: string, choice: string): Files;
  /** What was kept, for the plan: its rules go into a rule book of their own when the agent is made, and are only counted here. */
  brought(name: string): { asked: string; brought: Brought; rules: number };
  /** The agent of what was kept. */
  make(name: string): string;
  /** Read, and no agent made of them yet. */
  waiting(): { name: string; title: string; found: number }[];
  /** Stops what is being read. */
  stop(): void;
}
export function reads(root: string, catalogue: Around["catalogue"], models?: Parameters<typeof whoCan>[0], signal?: AbortSignal): Reads {
  // Taken anew for each reading: one that was stopped must not stop the next.
  let tell: ((e: LearnEvent) => void) | undefined, halt = new AbortController(); const learners = new Map<string, Learner>();
  const learner = (name: string): Learner => { let l = learners.get(name); if (!l) learners.set(name, (l = new Learner(root, name, { catalogue, tell: (e) => tell?.(e), signal: signal ? AbortSignal.any([signal, halt.signal]) : halt.signal }))); return l; }, now = (name: string) => learner(name).shelf.now(), able = async (plain?: boolean) => (plain || !models ? nobody : whoCan(models));
  const decide = (name: string, what: Parameters<Learner["shelf"]["decide"]>[0]) => { const { shelf } = learner(name); shelf.decide(what, shelf.now().revision, "terminal"); return shown(shelf.now()); };
  const read = async (name: string, plain: boolean | undefined, hear: (now: Files, says?: string) => void, first?: (l: Learner) => Promise<void>): Promise<Files> => {
    // Shown as it goes, though no more than a screen can be read: a folder of two thousand files says a great deal.
    const l = learner(name); let last = 0; tell = (e) => { const says = e.type === "learn" ? e.says ?? (e.state === "running" ? PART[e.part] : undefined) : undefined; if (says || Date.now() - last > 120) { hear(shown(l.shelf.now()), says); last = Date.now(); } };
    try { await first?.(l); await l.read(await able(plain)); return shown(l.shelf.now()); } finally { tell = undefined; }
  };
  return {
    async who() { const w = await able(); return { model: w.by !== "patterns", name: w.name }; },
    async add(paths, how, hear) {
      const files = filesUnder(paths); let name = how.name ?? (slug(basename(paths[0]!).replace(/\.[a-z0-9]+$/i, "")).slice(0, 40) || "files");
      if (!how.name) for (let i = 2, base = name; names(root).includes(name); i++) name = `${base}-${i}`;
      if (!names(root).includes(name)) begin(root, { name, title: cap(basename(paths[0]!).replace(/\.[a-z0-9]{1,5}$/i, "").replace(/[-_]+/g, " ").trim()) || name, ...(how.asked ? { asked: how.asked } : {}) });
      return read(name, how.plain, hear, async (l) => { for (const f of files) await l.add(f.name, readBytes(f.path)); });
    },
    again: (name, hear) => read(name, false, hear),
    now: (name) => shown(now(name)),
    decide: (name, id, is, choice) => decide(name, now(name).untaken?.some((u) => u.id === id) ? { untaken: { [id]: is && { is } } } : { found: { [id]: is === null ? null : { is: is === "kept" && choice !== undefined ? "changed" : is, ...(choice === undefined ? {} : { choice }) } } }),
    answer: (name, id, choice) => decide(name, { open: { [id]: choice } }),
    brought(name) {
      const r = now(name), kept = keptOf(r), rules = kept.filter((f) => f.kind === "rule" || f.kind === "person"), answered = r.open.filter((o) => o.answer && o.id !== "price").map((o) => `${o.says.replace(/\?$/, "")}: ${o.answer}`);
      return { asked: [r.asked?.trim() || aboutOf(kept.find((f) => f.kind === "job")?.says ?? r.title), ...answered].join("\n"), brought: { found: kept.filter((f) => !rules.includes(f)), sources: r.sources }, rules: rules.length };
    },
    waiting: () => names(root).flatMap((n) => { try { const r = now(n); return r.agent || !r.found.length ? [] : [{ name: n, title: r.title, found: r.found.length }]; } catch { return []; } }),
    stop() { halt.abort(); halt = new AbortController(); learners.clear(); },
    make: (name) => learner(name).agent({ today: new Date().toISOString().slice(0, 10) }),
  };
}
