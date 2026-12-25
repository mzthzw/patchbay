// Platforms that were looked for and are not here, so that who searches for one is told so and what to do instead.
import { words } from "./words.ts";

export interface Absent {
  name: string;
  /** Why its calls are not here, in one sentence. */
  why: string;
  /** What a person can do instead. */
  how: string;
  docs?: string;
  /** Some of its calls are here. */
  part?: true;
}
/** One line of catalogue/missing.json. `says`: other names it goes by; `part`: some of its calls are here; `why` and `file`: written out where the name is asked for often. */
export interface Missing { name: string; offers: string; docs?: string; says?: string[]; why?: string; file?: string; part?: true }

type Known = Absent & { forms: string[][]; sure: boolean };

const idOf = (name: string) => words(name).join("-");
const line = (s: string) => s.replace(/\s+/g, " ").trim().replace(/\.$/, "");

export function absentFrom(list: Missing[]): Known[] {
  return list.map((m) => ({
    name: m.name, why: `${line(m.why ?? `No public description we may use was found (${line(m.offers)})`)}.`,
    how: `${line(m.file ?? "Save the vendor's own description of its API (OpenAPI, Swagger, WSDL, OData, GraphQL or Postman)")}, then run: node tools/own.ts --id ${idOf(m.name)} --name "${m.name}" --file <the file>. It stays on your machine.`,
    ...(m.docs ? { docs: m.docs } : {}), ...(m.part ? { part: true as const } : {}),
    forms: [m.name.replace(/\s*\([^)]*\)/g, ""), ...(m.says ?? [])].map((s) => words(s)).filter((w) => w.length), sure: !!m.says,
  }));
}

/** Those a sentence names. A name of one word counts when it has a capital or stands alone, for many are ordinary words. */
export function absentIn(sentence: string, known: Absent[], here: string[]): Absent[] {
  const said = words(sentence), out: { at: number; length: number; one: Known }[] = [];
  const places = (form: string[]) => said.flatMap((_, i) => (form.every((w, k) => said[i + k] === w) ? [i] : []));
  // "Sage" stands in "Sage HR", which is here.
  const taken = here.map((n) => words(n.replace(/\s*\([^)]*\)/g, ""))).flatMap((form) => places(form).map((at) => ({ at, length: form.length })));
  for (const one of known as Known[]) for (const form of one.forms) for (const at of places(form)) {
    if (form.length === 1 && !one.sure && said.length > 2 && !new RegExp(`(^|[^\\w])${form[0]!.charAt(0).toUpperCase()}${form[0]!.slice(1).replace(/\W/g, "")}`, "i").test(sentence.replace(/(^|\s)[a-z][\w-]*/g, " "))) continue;
    if (one.part || !taken.some((t) => at < t.at + t.length && t.at < at + form.length && t.length >= form.length)) out.push({ at, length: form.length, one });
  }
  // The longest name wins its place.
  const kept = out.filter((x) => !out.some((y) => y !== x && y.length > x.length && y.at <= x.at && x.at < y.at + y.length));
  return [...new Set(kept.sort((a, b) => a.at - b.at).map((x) => x.one))].map(({ name, why, how, docs, part }) => ({ name, why, how, ...(docs ? { docs } : {}), ...(part ? { part } : {}) }));
}

export const absentText = (list: Absent[]): string => list.map((a) => `${a.name} is ${a.part ? "only partly" : "not"} in the catalogue. ${a.why}\nTo add ${a.part ? "the rest" : "it"}: ${a.how}${a.docs ? `\nThe vendor's page: ${a.docs}` : ""}`).join("\n\n");
