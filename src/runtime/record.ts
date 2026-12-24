// Writes down what happens in one run as it happens. Everything is hidden before it is kept or told to anybody.
import { randomUUID } from "node:crypto";
import type { Hider } from "./hide.ts";
import type { Store } from "./ports.ts";
import type { Changed, RunFull, RunRow, RunStep } from "./run.ts";
import { update } from "./stores.ts";

export interface Told { run: RunRow; step?: RunStep }
/** Runs are listed newest first by keys that sort so. */
export const runId = (now: number) => `${(9e14 - now).toString(36).padStart(10, "0")}${randomUUID().slice(0, 8)}`;
const DAY = 86400;

export class Recorder {
  readonly run: RunFull;
  #store: Store; #hider: Hider; #tell: (told: Told) => void; #now: () => number; #keep: number; #at = new Map<string, number>();
  constructor(run: RunFull, o: { store: Store; hider: Hider; tell?: (told: Told) => void; now: () => number; /** Days it is kept. */ days?: number }) {
    this.run = run; this.#store = o.store; this.#hider = o.hider; this.#tell = o.tell ?? (() => {}); this.#now = o.now; this.#keep = (o.days ?? 90) * DAY;
  }
  get row(): RunRow { const { steps: _, changed: __, flow: ___, ...row } = this.run; return { ...row }; }

  step(s: Omit<RunStep, "id" | "at">): string {
    const id = `s${this.run.steps.length + 1}`, step = this.#hider.hide({ id, at: new Date(this.#now()).toISOString(), ...s }) as RunStep;
    this.#at.set(id, this.#now());
    this.run.steps.push(step);
    if (s.kind === "call" && s.state !== "refused" && s.state !== "asking") { this.run.calls++; if (s.effect && s.effect !== "read") this.run.writes++; }
    this.#tell({ run: this.row, step });
    return id;
  }
  /** More about a step that was begun. */
  more(id: string, s: Partial<RunStep>) {
    const step = this.run.steps.find((x) => x.id === id);
    if (!step) return;
    Object.assign(step, this.#hider.hide(s));
    if (s.state && s.state !== "running") step.ms = this.#now() - (this.#at.get(id) ?? this.#now());
    this.#tell({ run: this.row, step });
  }
  used(t: { in: number; out: number; cached: number }, model: string) { const was = this.run.tokens ?? { in: 0, out: 0, cached: 0 }; this.run.tokens = { in: was.in + t.in, out: was.out + t.out, cached: was.cached + t.cached }; this.run.model = model; }
  changed(c: Omit<Changed, "id" | "run" | "version" | "at" | "agent" | "on">): Changed {
    // What was sent may be needed whole to take it back, so an undo keeps its values and only loses secrets.
    const made: Changed = { id: `${this.run.id}.${this.run.changed.length + 1}`, run: this.run.id, version: this.run.version, at: new Date(this.#now()).toISOString(), agent: this.run.agent, on: this.run.on, ...this.#hider.clean(c) };
    this.run.changed.push(made);
    return made;
  }
  end(state: RunRow["state"], says = "") { this.run.state = state; this.run.says = this.#hider.hide(says).slice(0, 300); if (state !== "waiting" && state !== "running") this.run.ended = new Date(this.#now()).toISOString(); this.#tell({ run: this.row }); }
  async save() { await this.#store.set(`run/${this.run.agent}/${this.run.id}`, this.run, { keep: this.#keep }); for (const c of this.run.changed) await update<Changed>(this.#store, `changed/${this.run.agent}/${c.id}`, (was) => was ?? c); }
}
