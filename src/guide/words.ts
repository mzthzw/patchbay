// Small things with words, shared by the guide's parts.
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "Xero, Slack and Teams". */
export const all = (names: string[], join = "and") => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${join} ${names.at(-1)}`);
export const lead = (s: string) => (/^[A-Z][a-z]*\b/.test(s) && !/^I\b/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const cut = (s: string, most: number) => { if (s.length <= most) return s; const at = s.lastIndexOf(" ", most - 1); return s.slice(0, at > most / 2 ? at : most - 1).replace(/[\s,;:.]+$/, "") + "…"; };
export const slug = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").replace(/-{2,}/g, "-");
export const snake = (s: string) => slug(s.replace(/([a-z\d])([A-Z])/g, "$1 $2")).replace(/-/g, "_");
/** "SalesInvoice" and "sales_invoice" to "sales invoice". */
export const spaced = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/[_\-.]+/g, " ").trim().toLowerCase();
export const sentences = (s: string) => s.replace(/\s+/g, " ").split(/(?<=[.?!;:])\s+(?=[\p{Lu}\p{N}"'])|\n+/u).map((x) => x.trim()).filter(Boolean);
export const uniq = <T>(list: T[], by: (x: T) => unknown = (x) => x) => list.filter((x, i) => list.findIndex((y) => by(y) === by(x)) === i);
export const isObject = (v: unknown): v is Record<string, any> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Two merge patches as one. Later wins. */
export function join(a: unknown, b: unknown): unknown {
  if (!isObject(a) || !isObject(b)) return b;
  const out: Record<string, unknown> = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? join(out[k], v) : v;
  return out;
}
export const at = (value: unknown, path: string[]): unknown => path.reduce<any>((v, k) => (v === null || v === undefined ? undefined : v[k]), value);
/** { a: { b: value } } from ["a", "b"]. */
export const under = (path: string[], value: unknown): Record<string, unknown> => path.reduceRight<unknown>((v, k) => ({ [k]: v }), value) as Record<string, unknown>;
const SMALL = new Set("a an the and or of to for in on at by with from our my your their its is are be we i it that this who which when then so but if as into out up off all each every any us me them please want need needs like would could should can will some someone something anything".split(" "));
/** Words that say something, in order. */
export const telling = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}'-]*/gu)?.filter((w) => !SMALL.has(w)) ?? [];

/** What a call would send, for a person to read: names and values, and no brackets where there is no need. */
export function sent(v: unknown, most = 400, deep = 0): string {
  const flat = (x: unknown): string => {
    if (x === null || x === undefined) return "nothing"; if (typeof x !== "object") return String(x); if (Array.isArray(x)) return x.map(flat).join(", ");
    const all = Object.entries(x).filter(([, y]) => y !== undefined); return all.length === 1 ? flat(all[0]![1]) : all.map(([k, y]) => `${lead(spaced(k))}: ${flat(y)}`).join(", ");
  };
  const text = deep && v && typeof v === "object" && !Array.isArray(v) ? Object.entries(v).map(([k, y]) => `  ${lead(spaced(k))}: ${flat(y)}`).join("\n") : flat(v);
  return text.length > most ? `${text.slice(0, most - 1)}…` : text;
}
/** What of a wish came to nothing, in one line. */
/** The kinds of system it will ask about before anything is laid on them. */
export const askedNext = (p: { which?: { name: string; likely: { name: string }[] }[] }) => (p.which?.length ? `Asked next, because your words only touch on it: ${p.which.map((x) => `${lead(x.name)}${x.likely.length ? ` (${x.likely.map((l) => l.name).join(", ")}?)` : ""}`).join("; ")}.` : undefined);
export const notPlaced = (p: { unplaced?: { words: string }[] }) => (p.unplaced?.length ? `Not laid out: ${p.unplaced.map((u) => `“${u.words}”`).join(", ")}. The model is told of it in your words. Say more about any of it, and it is laid out.` : undefined);

/** Said where nothing could be laid out, with what is asked for then. */
export const NOTHING_YET = "Nothing can be laid out from this yet: it names no system to work in, so the agent could look nothing up and do nothing.";
/** The wish with what was asked for beside it, in sentences that are read like any other. */
export function completed(asked: string, got: Partial<Record<"where" | "who" | "when", string>>): string {
  const end = (s: string) => s.trim().replace(/[.!?]*$/, "."), none = (s: string) => /^(no|none|nobody|no ?one|nothing|not yet)\b/i.test(s), say = (s: string | undefined) => (s?.trim() ? s.trim().replace(/[.]$/, "") : undefined), where = say(got.where), who = say(got.who), when = say(got.when);
  return [end(asked), where ? (none(where) ? "It needs no system." : `It works in ${where}.`) : "", who && !none(who) ? (/^(me|i|myself)$/i.test(who) ? "Ask me before anything goes out." : `${cap(who)} approves it before anything goes out.`) : "", when && !none(when) ? `${/^(by|before|until)\b/i.test(when) ? `It has to be done ${when}` : cap(when)}.` : ""].filter(Boolean).join(" ");
}

/** What a part of an agent is called in a list of what a place leaves behind. */
const LEFT: Record<string, [one: string, many: string]> = {
  starts: ["what sets it off", "what sets it off"], tools: ["an action", "actions"], platforms: ["a sign-in", "sign-ins"], reach: ["a search for actions", "searches for actions"], knowledge: ["a base it looks things up in", "bases it looks things up in"], flows: ["its steps", "its steps"], memory: ["what it remembers", "what it remembers"],
  abilities: ["an ability", "abilities"], team: ["an agent of its team", "agents of its team"], rules: ["a rule", "rules"], guards: ["a guard", "guards"], handover: ["handing over to a person", "handing over to a person"], watch: ["telling somebody when it stops", "telling somebody when it stops"], fronts: ["a front end", "front ends"], settings: ["a setting", "settings"], tests: ["its tests, which run here", "its tests, which run here"],
};
/** Those with a name of their own, which says more than how many there are. */
const LEFT_BY_NAME: Record<string, string> = { "rules.spend": "the limit on what the model costs", "rules.approver": "who gives the yes", "rules.hide": "hiding what must not be seen", "guards.links": "the guard on links", "guards.limits": "its limits", "guards.outside": "the guard on what outsiders write", instructions: "what it is told", model: "its model" };
/** What a place would not carry, in few words: each kind of thing once, its tests last. */
export function left(carries: readonly { at: string; how: string }[]): string[] {
  const not = carries.filter((c) => c.how === "not"), kinds = new Map<string, Set<string>>(), said: string[] = [];
  for (const { at } of not) {
    if (LEFT_BY_NAME[at]) { said.push(LEFT_BY_NAME[at]!); continue; }
    const [kind, ...more] = at.split("."); kinds.set(kind!, (kinds.get(kind!) ?? new Set()).add(kind === "rules" && more[0] === "books" ? more.join(".") : more[0] ?? ""));
  }
  const tests = kinds.has("tests"); kinds.delete("tests");
  for (const [kind, which] of kinds) { const w = LEFT[kind] ?? ["a part of it", "parts of it"]; said.push(which.size === 1 ? w[0] : w[1] === w[0] ? w[0] : `${which.size} ${w[1]}`); }
  return uniq([...said, ...(tests ? [LEFT["tests"]![0]] : [])]);
}
/** "This policy covers refunds for parcels" is about the refunds. The policy itself has been read, and is nothing to look up. */
export const aboutOf = (says: string) => cap(says.replace(/^(?:this|the) (?:[a-z]+ )?(?:policy|document|guide|procedure|page|handbook|manual|note|sheet) (?:covers|is about|is for|sets out|explains|describes|tells you|applies to|says) (?:how (?:we|to|you) )?/i, ""));
