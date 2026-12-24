// Who held something, and when, with no gap. Each link is made only where the last one ends and carries its mark, so two
// people cannot take the same thing, and nobody can change what was written without it showing.
import type { Store } from "../runtime/ports.ts";
import { sha } from "./kept.ts";
import type { Held } from "./types.ts";

const folder = (thing: string) => `flow/held/${encodeURIComponent(thing)}/`;
const key = (thing: string, n: number) => `${folder(thing)}${String(n).padStart(6, "0")}`;
const mark = ({ hash: _, ...link }: Held): string => sha(JSON.stringify(Object.entries(link).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))));
export interface Chain { links: Held[]; /** Who has it now. */ holder?: string; /** The first place where it does not hold together. */ broken?: string }

export async function chain(store: Store, thing: string): Promise<Chain> {
  const links: Held[] = [];
  for (const k of await store.list(folder(thing))) { const h = await store.get(k); if (h) links.push(h.value as Held); }
  let broken: string | undefined;
  links.forEach((h, i) => {
    const before = links[i - 1];
    if (broken) return;
    if (h.n !== i + 1) broken = `link ${i + 1} is not there`;
    else if (h.hash !== mark(h) || h.after !== (before?.hash ?? "")) broken = `link ${h.n} was changed after it was written`;
    else if (before && h.from !== before.to) broken = `${before.to} had it and ${h.from ?? "nobody"} gave it`;
  });
  const holder = links.at(-1)?.to;
  return { links, ...(holder === undefined ? {} : { holder }), ...(broken ? { broken } : {}) };
}
/** Adds a link, once for each step of a run. Gives back why not, where the chain does not lead here. */
export async function pass(store: Store, one: { thing: string; to: string; from?: string | undefined; at: string; run: string; step: string; form?: Record<string, unknown> | undefined }): Promise<Held | string> {
  for (let tries = 0; tries < 20; tries++) {
    const { links, holder, broken } = await chain(store, one.thing);
    const mine = links.find((h) => h.run === one.run && h.step === one.step);
    if (mine) return mine;
    if (broken) return `the record of who held ${one.thing} is broken: ${broken}`;
    const last = links.at(-1);
    if (one.from !== undefined && holder !== undefined && holder.toLowerCase() !== one.from.toLowerCase()) return `${one.from} should have ${one.thing}, and the record says ${holder} has it since ${last!.at}`;
    if (last && Date.parse(one.at) < Date.parse(last.at)) return `${one.to} took ${one.thing} at ${one.at}, before ${last.to} had it at ${last.at}`;
    const link: Held = { thing: one.thing, n: links.length + 1, ...(holder ?? one.from ? { from: holder ?? one.from! } : {}), to: one.to, at: one.at, run: one.run, step: one.step, ...(one.form && Object.keys(one.form).length ? { form: one.form } : {}), after: last?.hash ?? "", hash: "" };
    link.hash = mark(link);
    if (await store.set(key(one.thing, link.n), link, { if: null })) return link;
  }
  return `${one.thing} is passed on faster than it can be written down`;
}
