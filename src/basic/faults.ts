// Why an agent cannot be played yet, in the words of somebody who has never seen its files. The checker's own lines are kept
// for whoever wants them; what can be put right without changing what the agent does is put right with one press.
import type { Blueprint, Test } from "../blueprint/types.ts";
import { join } from "./change.ts";
import type { Known, Patch } from "./types.ts";
import { technical } from "./words.ts";

/** One thing the checker found, as src/server/api.ts gives it. Only the first two are needed. */
export interface Found { at: string; says: string; level?: "stop" | "note"; fixes?: { label: string; patch: unknown }[] }
export interface Fault {
  /** The part it is about, as the chat knows it. */ at: string; says: string;
  /** Puts it right, and changes nothing it does. Absent: it takes somebody's answer. */ patch?: Patch;
}
export interface Why {
  /** "agent": there is something to put right in it. "again": it may well go the next time. "ask": somebody has to look at it. */
  kind: "agent" | "again" | "ask"; head: string; says?: string; /** Those that one press puts right come first. */ faults: Fault[]; /** All of what one press puts right. */ patch?: Patch; /** The lines as they came. */ raw: string[];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** A name somebody gave, where it can be read out here. */
const own = (s: string | undefined) => { const t = s?.trim().replace(/\.$/, ""); return t && t.length < 90 && !technical(t.replace(/[“”"']/g, "")).length ? `“${t}”` : undefined; };

/** The lines of a refusal: "  agent.yaml:12  flows.chase.steps.first: what is wrong". Where it is known where each is, that is taken. */
export function lines(raw: string, known: readonly Found[] = []): Found[] {
  return raw.split("\n").slice(1).flatMap((line) => {
    const m = /^ {2}\S+? {2}(.+)$/.exec(line); if (!m) return []; const rest = m[1]!, it = known.find((p) => rest === `${p.at}: ${p.says}`); if (it) return [it];
    const cut = rest.indexOf(": "); return cut < 0 ? [] : [{ at: rest.slice(0, cut), says: rest.slice(cut + 2) }];
  });
}

/** One brace where there were two, wherever its steps are told. Nothing else in them changes. */
const DOUBLE = /\{\{\s*([^{}]*?)\s*\}\}/g;
const single = (v: unknown): unknown => typeof v === "string" ? v.replace(DOUBLE, "{$1}") : Array.isArray(v) ? v.map(single) : isObject(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, single(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
export function braces(b: Blueprint): Patch | undefined {
  const flows: Record<string, unknown> = {};
  for (const f of b.flows ?? []) { const now = single(f) as Record<string, unknown>, was = f as unknown as Record<string, unknown>, set = Object.fromEntries(Object.entries(now).filter(([k, v]) => !same(v, was[k]))); if (Object.keys(set).length) flows[f.id] = set; }
  return Object.keys(flows).length ? { flows } : undefined;
}

/** A step of its flows by the path the checker gives, by the title somebody gave it. */
function stepAt(b: Blueprint, at: string): string | undefined {
  const [, flow, ...rest] = at.split("."); let here: unknown = b.flows?.find((f) => f.id === flow), title: string | undefined;
  for (const k of rest) { here = Array.isArray(here) ? here.find((x) => isObject(x) && x.id === k) ?? here[Number(k)] : isObject(here) ? here[k] : undefined; if (isObject(here) && typeof here.title === "string") title = here.title; }
  return own(title);
}
/** The platform a part belongs to. */
function platformAt(b: Blueprint, k: Known, f: Found): string | undefined {
  const [first, name] = f.at.split("."), called = (id: string | undefined) => { const p = id && b.platforms.find((x) => x.id === id); const n = p ? k.platform(p.id) : id ? k.platform(id) : undefined; return n; };
  const quoted = /"([a-z][\w-]*)\.[\w.-]+"/.exec(f.says)?.[1] ?? /^([a-z][\w-]*)\.[\w-]+\.[\w.-]+:/.exec(f.says)?.[1]; if (quoted && k.platform(quoted)) return called(quoted);
  if (first === "platforms") return called(name);
  if (first === "tools") { const s = b.tools.find((t) => t.name === name)?.steps.find((x) => "call" in x); return s && "call" in s ? called(s.call.split(".")[0]) : undefined; }
  return undefined;
}

/** One finding, in plain words. Those that come to the same words are said once. */
function told(b: Blueprint, k: Known, f: Found): Fault {
  const [first] = f.at.split("."), at = f.at, step = first === "flows" ? stepAt(b, at) : undefined, p = platformAt(b, k, f), test = first === "tests" ? [...b.tests].sort((x, y) => y.name.length - x.name.length).find((t: Test) => `${at}: ${f.says}`.startsWith(`tests.${t.name}`)) : undefined;
  if (first === "tests") { const n = own(test?.name); return { at, says: n ? `The example ${n} looks for something it never does.` : "One of its examples looks for something it never does." }; }
  if (/there is no platform/.test(f.says)) return { at, says: "One of the systems it is to use is not known here." };
  if (/does not sign in with/.test(f.says)) { const fix = f.fixes?.[0]?.patch; return { at, says: p ? `It is to sign in to ${p} in a way that ${p} does not have.` : "It is to sign in to one of its systems in a way that system does not have.", ...(isObject(fix) ? { patch: fix } : {}) }; }
  if (/there is no call|matches no call/.test(f.says)) return { at, says: p ? `It is to do something in ${p} that cannot be done there.` : "It is to do something that none of its systems can do." };
  if (/ is needed\b|cannot go without/.test(f.says)) return { at, says: p ? `Something that ${p} has to be told is still missing.` : step ? `In the step ${step}, something that has to be told is still missing.` : "Something it has to be told is still missing." };
  if (first === "flows") return { at, says: step ? `The step ${step} does not fit together with the others yet.` : "One of the steps it takes does not fit together with the others yet." };
  if (first === "tools") return { at, says: p ? `What it does in ${p} is not complete.` : "One of the things it does is not complete." };
  if (first === "platforms") return { at, says: p ? `How it uses ${p} is not settled yet.` : "How it uses one of its systems is not settled yet." };
  if (first === "starts") return { at, says: "When it begins its work is not said in a way it can follow." };
  if (first === "rules" || first === "guards") return { at, says: "One of its limits is not said in a way it can follow." };
  if (first === "knowledge") return { at, says: "Something it is to know from is not there." };
  if (first === "settings") return { at, says: "Something only you can know is still left open." };
  return { at, says: "Something in how it is set up does not fit together." };
}

/** Why it was not played. `status`: what the server answered with, 0 for nothing at all. `known`: what is wrong with the agent, where that is at hand. */
export function why(b: Blueprint, k: Known, raw: string, status: number, known: readonly Found[] = []): Why {
  const all = raw.split("\n").map((l) => l.trim()).filter(Boolean);
  const plain = (kind: Why["kind"], says: string, head = "This could not be played"): Why => ({ kind, head, says, faults: [], raw: all });
  if (status === 0 || status >= 500) return plain("again", "Patchbay did not answer. It has to be open on this computer for as long as you are here.");
  const found = lines(raw, known);
  if (!found.length) {
    if (/no reason to start/.test(raw)) return plain("again", "There was nothing for it to begin on.", "It did not begin");
    if (/conversation has ended/.test(raw)) return plain("again", "The one this belongs to has ended, so it takes no more answers. Begin it again from the start.", "Your answer did not reach it");
    if (/still working/.test(raw)) return plain("again", "It is still busy with the last one.");
    if (/\bmodel\b/i.test(raw)) return plain("again", "The model did not answer. Its sign-in may have ended: that is under Settings, Models.");
    if (/rule book|^rules\//.test(raw)) return plain("ask", "The limits it shares with others in the company cannot be used yet.");
    if (/^knowledge\/|\bbase\b/.test(raw)) return plain("ask", "What it is to know from has not been read yet.");
    return plain("ask", "There is something in the way that this page has no plain words for. The chat can look at it with you.");
  }
  const faults: Fault[] = [], doubled = found.filter((f) => /one brace is enough/.test(f.says)), patch = doubled.length ? braces(b) : undefined;
  if (doubled.length) { const names = [...new Set(doubled.map((f) => stepAt(b, f.at)))]; faults.push({ at: doubled[0]!.at, says: names.length === 1 && names[0] ? `The words of the step ${names[0]} leave blanks to be filled in, and it cannot read how they are marked.` : "The words of some of its steps leave blanks to be filled in, and it cannot read how they are marked.", ...(patch ? { patch } : {}) }); }
  const examples = found.filter((f) => f.at.startsWith("tests."));
  for (const f of found) { if (doubled.includes(f) || examples.includes(f)) continue; const t = told(b, k, f); if (!faults.some((x) => x.says === t.says)) faults.push(t); }
  // An example that looks for what is not done follows from what is wrong above, so it is only said where there is nothing else.
  if (!faults.length && examples[0]) { const all = new Set(examples.map((f) => told(b, k, f).says)); faults.push(all.size === 1 ? told(b, k, examples[0]) : { at: examples[0].at, says: "Some of its examples look for something it never does." }); }
  faults.sort((x, y) => Number(!!y.patch) - Number(!!x.patch)); const mends = faults.flatMap((f) => f.patch ? [f.patch] : []);
  return { kind: "agent", head: faults.length === 1 ? "Something has to be put right before it can be played" : "Some things have to be put right before it can be played", faults, ...(mends.length ? { patch: mends.reduce(join) } : {}), raw: all };
}
