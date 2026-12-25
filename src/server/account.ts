// What a real account has shown: how far each call has been proved, how its answers differ from the vendor's description, and
// what a try made there. Kept in the person's own folder (~/.patchbay). No values are kept but the names of what was made or changed.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import type { Shelf } from "../blueprint/shelf.ts";
import { problemsOf } from "../blueprint/used.ts";
import type { Told } from "../cli/types.ts";
import type { Operation } from "../catalogue/types.ts";
import { answer, type Reply } from "../runtime/wire.ts";
import { differs, refused, type To } from "../runtime/real.ts";
import type { Store } from "../runtime/ports.ts";
import type { Changed } from "../runtime/run.ts";
import { folderStore } from "../runtime/stores.ts";
import type { TryRow } from "./api.ts";
import type { Learned, Made, Proof, ProofRow } from "./connect.ts";
import type { SignIns } from "./signin.ts";

type Level = { at: string; against?: string };
/** A thing made, with what takes it out again. */
export interface Thing extends Made { agent: string; call: string; take?: { call: string; with: Record<string, unknown> }; cannot?: string }
const json = <T>(at: string, or: T): T => { try { return existsSync(at) ? (JSON.parse(readFileSync(at, "utf8")) as T) : or; } catch { return or; } };
const id = (s: string) => /^[a-z\d][a-z\d-]*$/.test(s) ? s : "other";

export class Accounts {
  #home: string; #root: string; #shelf: Shelf; #signins: SignIns; #tell: (e: Told) => void; #fresh: () => void;
  constructor(o: { home: string; root: string; shelf: Shelf; signins: SignIns; tell?: (e: Told) => void; fresh?: () => void }) { this.#home = o.home; this.#root = o.root; this.#shelf = o.shelf; this.#signins = o.signins; this.#tell = o.tell ?? (() => {}); this.#fresh = o.fresh ?? (() => {}); }
  #at(...p: string[]) { return join(this.#home, ...p); }
  #write(at: string, v: unknown) { mkdirSync(join(at, ".."), { recursive: true, mode: 0o700 }); writeFileSync(`${at}.part`, JSON.stringify(v), { mode: 0o600 }); renameSync(`${at}.part`, at); try { chmodSync(at, 0o600); } catch { /* A disk without rights. */ } }

  /** An answer from a real address, for the agent that asked. */
  heard(agent: string, to: To, op: Operation, reply: Reply): void {
    const platform = op.id.split(".")[0]!, facts = this.#shelf.facts(platform), a = answer(op, reply, facts?.errors?.reason), at = new Date().toISOString();
    const levels: Proof[] = a.ok ? ["answers", op.effect === "read" ? "read" : "written"] : a.status >= 400 && a.status < 500 && ![404, 405, 410, 429].includes(a.status) ? ["answers"] : [];
    if (levels.length) {
      const file = this.#at("proof", `${id(platform)}.json`), all = json<Record<string, Partial<Record<Proof, Level>>>>(file, {}), mine = (all[op.id] ??= {}), first = levels.some((l) => !mine[l]);
      const row = this.#signins.list({ platform }).find((c) => c.state === "connected" && c.to === to), against = `${row?.account ?? this.#shelf.platform(platform)?.name ?? platform}${to === "sandbox" ? ", a sandbox" : ""}`;
      for (const l of levels) mine[l] = { at, against };
      this.#write(file, all);
      if (first) { const r = this.proof(agent, undefined, op.id)[0]; if (r) this.#tell({ type: "proof", agent, row: r }); }
    }
    this.#learn(platform, a.ok ? differs(op, a.value) : a.status === 400 || a.status === 422 ? refused(op, a.says) : [], at);
  }
  #learn(platform: string, lessons: ReturnType<typeof differs>, at: string): void {
    if (!lessons.length) return;
    const file = this.#at("learned", `${id(platform)}.json`), all = json<Learned[]>(file, []), fresh = lessons.filter((l) => !all.some((x) => x.call === l.call && x.where === l.where && x.differs === l.differs && x.found === l.found)).map((l): Learned => ({ platform, at, ...l }));
    if (!fresh.length) return;
    this.#write(file, [...all.filter((x) => !fresh.some((l) => x.call === l.call && x.where === l.where)), ...fresh].slice(-2000)); this.#fresh();
    for (const learned of fresh) this.#tell({ type: "learned", learned });
  }
  learned(platform: string): Learned[] { return json<Learned[]>(this.#at("learned", `${id(platform)}.json`), []); }

  /** Each call an agent makes. `tries`: its tests, as they were kept. */
  proof(agent: string, tries?: { row: TryRow; calls: Set<string> }[], only?: string): ProofRow[] {
    const seen = problemsOf(this.#root, agent, this.#shelf), changed = statSync(join(seen.agent.path, "agent.yaml")).mtime.toISOString();
    return [...seen.calls].filter(([c]) => !only || c === only).map(([call, op]): ProofRow => {
      const platform = call.split(".")[0]!, wrong = seen.problems.some((p) => (p as { level?: string }).level !== "warning" && p.says.includes(call)), real = json<Record<string, Partial<Record<Proof, Level>>>>(this.#at("proof", `${id(platform)}.json`), {})[call] ?? {};
      const practised = tries?.find((t) => t.row.ok && t.calls.has(call)), proved: ProofRow["proved"] = [
        ...(wrong ? [] : [{ level: "described" as const, at: changed }, ...(this.#shelf.facts(platform)?.holds.length ? [{ level: "rules" as const, at: changed }] : [])]),
        ...(practised ? [{ level: "practised" as const, at: practised.row.at }] : []),
        ...(["answers", "read", "written"] as const).flatMap((level) => (real[level] ? [{ level, ...real[level] }] : [])),
      ];
      const settled = !!real.read || !!real.written, open = settled ? [] : [...new Set(seen.open.filter((o) => o.call === call).map((o) => o.says))], has = this.#signins.list({ platform }).some((c) => c.state === "connected");
      const next = settled ? undefined : !practised ? "Write a test that makes this call, and run it" : has ? (op.effect === "read" ? "Run its tests on the account that is signed in" : "Run its tests in a sandbox, writes too") : `Sign in to ${this.#shelf.facts(platform)?.sandbox ? "a sandbox" : "an account"} and run the tests`;
      return { call, platform, effect: op.effect, proved, open, ...(next ? { next } : {}) };
    });
  }

  // ---- what was done there
  #mine(agent: string) { return `${createHash("sha256").update(this.#root).digest("hex").slice(0, 10)}-${id(agent)}`; }
  #file(agent: string) { return this.#at("made", `${this.#mine(agent)}.json`); }
  /** What it has used of its limits there: the same for every conversation, command and window. */
  counts(agent: string, to: To): Store { return folderStore(this.#at("counts", this.#mine(agent), to)); }
  made(agent: string): Thing[] { return json<Thing[]>(this.#file(agent), []); }
  changed(agent: string, to: To, c: Changed): void {
    if (c.effect === "read") return;
    this.#write(this.#file(agent), [...this.made(agent), { id: c.id, agent, platform: c.platform, to, effect: c.effect, call: c.call, record: this.#shelf.get(c.call)?.record ?? "", name: c.what, at: c.at, ...(c.undo && c.effect !== "change" ? { undo: c.undo.says, take: { call: c.undo.call, with: c.undo.with } } : { cannot: c.effect === "change" ? "What stood there before is not kept here, so it is put back on the platform itself." : c.cannot ?? "It cannot be taken out from here." }) }].slice(-1000));
  }
  taken(agent: string, ids: string[]): void { const at = new Date().toISOString(); this.#write(this.#file(agent), this.made(agent).map((m) => (ids.includes(m.id) ? { ...m, undone: at } : m))); }
}
