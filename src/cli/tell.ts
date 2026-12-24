// How what happened reads on a terminal: short, in order, and naming the place of anything wrong.
import type { Problem } from "../server/api.ts";
import type { RunFull, Waiting } from "../runtime/run.ts";
import type { Tested } from "../runtime/trial.ts";

export const brief = (v: unknown, most = 160): string => { const s = typeof v === "string" ? v : JSON.stringify(v) ?? ""; return s.length > most ? `${s.slice(0, most - 1)}…` : s; };
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function problemLines(name: string, all: Problem[]): string {
  return all.map((p) => `${p.level === "stop" ? "stop" : "note"}  ${p.file?.startsWith("rules/") ? p.file : `agents/${name}/${p.file ?? "agent.yaml"}`}${p.line ? `:${p.line}` : ""}  ${p.at}: ${p.says}${(p.fixes ?? []).slice(0, 3).map((f) => `\n      ${f.label}: ${brief(f.patch, 400)}`).join("")}`).join("\n");
}

const MARK: Record<string, string> = { person: "said", agent: "answer", think: "thought", tool: "tool", call: "call", yes: "yes", rule: "rule", "look up": "look up", "hand over": "handed", error: "error" };
export function runLines(r: RunFull, o: { values?: boolean } = {}): string {
  const out: string[] = [];
  for (const s of r.steps) {
    if (s.kind === "think" && !s.says) continue;
    const what = s.kind === "call" ? `${s.call}  ${s.state ?? ""}${s.status ? ` ${s.status}` : ""}` : s.kind === "tool" ? `${s.tool}  ${s.state ?? ""}` : "";
    out.push(`${s.in ? "  " : ""}${(MARK[s.kind] ?? s.kind).padEnd(8)}${[what, s.says && brief(s.says, s.kind === "agent" ? 1200 : 300)].filter(Boolean).join("  ")}`);
    if (s.kind === "call" && s.send !== undefined && (o.values || s.effect !== "read")) out.push(`            sent ${brief(s.send, o.values ? 4000 : 300)}`);
    if (o.values && s.kind === "call" && s.got !== undefined) out.push(`            got  ${brief(s.got, 4000)}`);
    if (s.may && s.may.go !== "yes") out.push(`            ${s.may.go === "no" ? "not allowed" : "asks"}: ${s.may.says}${s.may.from ? ` (${s.may.from})` : ""}`);
    for (const x of s.rulings ?? []) if ((x as { says?: string }).says) out.push(`            rule ${(x as { rule: string }).rule}: ${(x as { says: string }).says}`);
  }
  return out.join("\n");
}
export const waitingLines = (all: Waiting[]) => all.map((w) => `waiting for ${w.who}: ${w.says}\n${w.writes.map((x) => `  ${x.effect}  ${x.call}  ${brief(x.send, 400)}`).join("\n")}\n  because ${w.because.map((b) => `${b.says}${b.rule ? ` (${b.rule})` : ""}`).join("; ")}`).join("\n");
export const testLines = (t: Tested) => `${t.ok ? "pass" : "FAIL"}  ${t.test}${t.ok ? "" : `\n${t.met.filter((m) => !m.ok).map((m) => `      ${m.says}`).join("\n")}${t.notes.length ? `\n${t.notes.map((n) => `      note: ${n}`).join("\n")}` : ""}`}`;
