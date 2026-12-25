// Systems somebody names that are not here: those that were looked for, with what to do instead, and names nobody here has heard of.
import type { Shelf } from "../blueprint/shelf.ts";
import type { Absent } from "../catalogue/absent.ts";
import { slug } from "./words.ts";

/** Empty: none was named, or this shelf does not know what was looked for. */
export const absentOf = (shelf: Shelf, text: string): Absent[] => ((shelf as Shelf & { absent?(sentence: string): Absent[] }).absent?.(text) ?? []).filter((a) => !a.part);

/** How a system comes in that is not here. */
export const bringsIn = (name?: string) => `The vendor's own description of its API brings it in: node tools/own.ts --id ${name ? slug(name) : "<id>"} --name "${name ?? "<name>"}" --file <the file>`;

const DATES = /^(january|february|march|april|may|june|july|august|september|october|november|december|(mon|tues|wednes|thurs|fri|satur|sun)days?|christmas|easter|q[1-4]|i|am|pm)$/i;
/** Names that stand where a system would, "in Planday and Rotageek", and are none we know. It may be a place or a person: whoever wrote it knows. */
export function strangers(text: string, known: string[]): { name: string; at: [number, number] }[] {
  const out: { name: string; at: [number, number] }[] = [], taken = known.map((k) => k.toLowerCase());
  for (const m of text.matchAll(/\b(?:in|on|from|with|using|via|into|through)\s+((?:our |the |my )?[A-Z][\w&-]*(?: [A-Z][\w&-]*)*(?:(?:, | and |, and )[A-Z][\w&-]*(?: [A-Z][\w&-]*)*)*)/g)) {
    const start = m.index + m[0].length - m[1]!.length;
    for (const n of m[1]!.matchAll(/[A-Z][\w&-]*(?: [A-Z][\w&-]*)*/g)) {
      const name = n[0], low = name.toLowerCase(), at = start + n.index;
      if (name.split(" ").every((w) => DATES.test(w)) || taken.some((k) => k.includes(low) || low.includes(k)) || out.some((o) => o.name === name)) continue;
      out.push({ name, at: [at, at + name.length] });
    }
  }
  return out;
}
