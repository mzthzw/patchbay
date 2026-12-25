// An agent of which only the wish is there. What the wish says is put in before anything is shown, so nothing is asked that was already said.
import { useEffect, useState } from "react";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { Slow } from "../app/Pages.tsx";
import { accept, everything, guide, lay, look } from "../data/guide.ts";
import { Failed } from "../ui/index.ts";

const going = new Map<string, Promise<string>>();
/** Lays the plan as Advanced does with "Use this plan", guesses with it: the job says of each that it was chosen, and why. Gives what went wrong. */
function laid(name: string): Promise<string> {
  const had = going.get(name); if (had) return had;
  const it = (async () => {
    if (guide.get().name !== name) await look(name); await lay(name); const { plan, off, bad } = guide.get(); if (guide.get().name !== name) return ""; if (!plan) return bad || "The job could not be read.";
    // What somebody took off the plan in Advanced stays off.
    const guess = new Set(everything(plan).filter((i) => i.sure === "guess").map((i) => i.id)); guide.set({ off: off.filter((x) => !guess.has(x)) }); await accept(name);
    return guide.get().name === name && guide.get().plan ? "The job could not be read." : "";
  })().finally(() => going.delete(name)); going.set(name, it); return it;
}
export function First({ b }: { b: Blueprint }) {
  const [bad, setBad] = useState(""), [tries, again] = useState(0); useEffect(() => { let on = true; setBad(""); void laid(b.name).then((x) => { if (on) setBad(x); }); return () => { on = false; }; }, [b.name, tries]);
  return <><h1>{b.title || "The job"}</h1><p className="basic-top said-job">{b.job}</p>{bad ? <Failed says={bad} again={() => again(tries + 1)} /> : <Slow says="Reading the job" />}</>;
}
