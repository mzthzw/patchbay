// Settings from a terminal, a script or a coding agent: find one, see why it stands as it does, change it for one agent or for all.
import { openAgent, patchAgent } from "../blueprint/agents.ts";
import { shelfAt } from "../blueprint/shelf.ts";
import { between } from "../blueprint/versions.ts";
import type { Step } from "../blueprint/types.ts";
import { Mistake, type Arg, type Command, type Here, type Result } from "../cli/types.ts";
import { GROUPS, options } from "./index.ts";
import { fact } from "./company.ts";
import { houseOf, houses, sayFact, setHouse } from "./house.ts";
import { said, typed } from "./kinds.ts";
import { find, search, set, shown, stands, used, type About } from "./shown.ts";
import type { Group, Kind, Shown } from "./types.ts";

const AGENT: Arg = { name: "agent", type: "text", place: true, required: true, about: "The agent, as in agents/<name>" };
const FACT = "Its id, as `patchbay options` gives it, or company.currency, company.zone, company.week, company.hours, company.signs or company.platforms";
const OPTION: Arg = { name: "option", type: "text", place: true, required: true, about: "Its id, as `patchbay options` gives it: answers.length, front.threads[slack]" };
const VALUE: Arg = { name: "value", type: "text", place: true, required: true, about: "The value; several with commas; tables as JSON; \"usual\" takes yours out again" };

function about(root: string, name: string): About {
  const agent = openAgent(root, name), b = agent.sheet.blueprint, shelf = shelfAt(root);
  if (agent.sheet.faults.length) throw new Mistake(`agents/${name}: ${agent.sheet.faults[0]!.says}`, [`patchbay check ${name}`]);
  const effects = (steps: Step[] | undefined): string[] => (steps ?? []).flatMap((s) => ("call" in s ? [shelf.get(s.call)?.effect ?? "read"] : "do" in s ? effects(s.do) : []));
  return { blueprint: b, house: houseOf(root), does: [...new Set(["read", ...(b.tools ?? []).flatMap((t) => effects(t.steps)), ...(b.reach ?? []).flatMap((r) => r.effects ?? [])])] };
}
/** What may be given, in a few words. */
export function takes(k: Kind): string {
  switch (k.is) {
    case "yes/no": return "yes or no"; case "choice": return `${k.many ? "several of" : "one of"} ${k.of.map((c) => c.id).join(", ")}`;
    case "number": return `${k.least !== undefined && k.most !== undefined ? `${k.least} to ${k.most}` : "a number"}${k.unit ? ` ${k.unit}` : ""}`;
    case "time": return 'a time such as "09:30"'; case "span": return `a length of time such as "${k.least ?? "3 days"}"`; case "colour": return 'a colour such as "#1a5fb4"'; case "file": return `a file (${k.types.join(", ")})`;
    case "list": return `a list${k.of.is === "text" && k.of.like ? `, e.g. "${k.of.like}"` : ""}`; case "map": return `names with a value each, as JSON: {"${k.key}": …}`;
    case "rows": return `JSON: ${k.single ? "" : "["}{${Object.entries(k.fields).map(([f, d]) => `"${f}": ${takes(d.value)}`).join(", ")}}${k.single ? "" : "]"}`;
    case "pick": return `${k.many ? "some of the" : "one of the"} ${k.from}`; default: return `words${k.like ? `, e.g. "${k.like.split("\n")[0]}"` : ""}`;
  }
}
const BY = { agent: "set here", company: "from the company", usual: "the usual" };
const line = (s: Shown) => { const x = stands(s); return `${s.id}  ${s.label}: ${x.value === null ? s.why : said(s.value, x.value)}${x.value === null ? "" : ` (${BY[x.by]}${x.by === "company" && s.house!.fixed ? ", fixed" : ""})`}`; };

export const commands: Command[] = [
  {
    name: "options", does: "read", about: "Every setting there is, by group or by words, and how each stands for one agent",
    args: [{ name: "find", type: "text", place: true, about: "A group such as answers, or words such as \"quiet hours\"" }, { name: "agent", type: "text", about: "How they stand for this agent; those that do not apply to it are left out" }, { name: "all", type: "yes/no", about: "Also list those that nothing reads yet, by name" }],
    async run(given, here): Promise<Result> {
      const words = given.find ? String(given.find) : "", group = GROUPS.find((g) => g.id === words.toLowerCase() || g.title.toLowerCase() === words.toLowerCase())?.id as Group | undefined;
      const a = given.agent ? about(here.root, String(given.agent)) : undefined, waiting = given.all ? options(group).filter((o) => !used(o)).map((o) => o.id) : [], tail = waiting.length ? `\n\nNot in use yet: ${waiting.join(", ")}.` : "";
      if (!words) {
        const rows = GROUPS.map((g) => ({ ...g, n: a ? shown(a, { group: g.id }).length : options(g.id).filter(used).length })).filter((g) => g.n);
        return { text: `${rows.map((g) => `${g.id}  ${g.title}: ${g.about.charAt(0).toLowerCase()}${g.about.slice(1)} (${g.n})`).join("\n")}${tail}`, data: { groups: rows, ...(given.all ? { waiting } : {}) }, next: [`patchbay options answers${given.agent ? ` --agent ${given.agent}` : ""}`, 'patchbay options "quiet hours"'] };
      }
      if (a) {
        const mine = shown(a), list = group ? mine.filter((s) => s.group === group) : mine.filter((s) => search(words).some((o) => o.id === s.id.replace(/\[.*$/, "")));
        if (!list.length) throw new Mistake(`nothing about "${words}" applies to this agent`, [`patchbay options "${words}"`]);
        return { text: list.map(line).join("\n") + tail, data: list, next: [`patchbay why ${list[0]!.id} ${given.agent}`, `patchbay set ${given.agent} ${list[0]!.id} "…"`] };
      }
      const list = (group ? options(group) : search(words)).filter(used); if (!list.length) throw new Mistake(`there is no setting about "${words}"`, ["patchbay options"]);
      return { text: list.map((o) => `${o.id}  ${o.label}. ${o.about}`).join("\n") + tail, data: list, next: [`patchbay why ${list[0]!.id}`] };
    },
  },
  {
    name: "why", does: "read", about: "One setting in full: what it changes, what it takes, how it stands for an agent and on whose word, what it costs and where it cannot be had",
    args: [OPTION, { ...AGENT, required: false }],
    async run(given, here): Promise<Result> {
      const { option: o, of } = find(String(given.option)); if (!used(o)) return { text: `${o.label}. ${o.about}\nNothing reads it yet, so it cannot be set.`, data: { ...o, used: false } };
      const list = given.agent ? shown(about(here.root, String(given.agent))).filter((s) => s.id.replace(/\[.*$/, "") === o.id && (!of || s.of === of)) : [];
      if (given.agent && !list.length) return { text: `${o.label}. ${o.about}\nIt does not apply to ${given.agent}.`, data: { ...o, applies: false } };
      const stand = list.map((s) => { const x = stands(s); return `${s.of ? `${s.of}: ` : "Now: "}${x.value === null ? "not set" : said(o.value, x.value)}, ${x.by === "company" ? `because ${s.house!.name} says so${s.house!.fixed ? " for all its agents" : ""}` : x.by === "usual" ? "because nothing else was said" : "as it was set for this agent"}. ${x.by === "usual" || x.value === null ? `${s.why}.` : `The usual is ${said(o.value, s.usual)}: ${s.why.charAt(0).toLowerCase()}${s.why.slice(1)}.`}`; });
      const extra = [...(o.value.is === "choice" ? o.value.of.map((c) => `  ${c.id}: ${c.label}${c.about ? `. ${c.about}` : ""}`) : [`It takes ${takes(o.value)}.`]), ...(stand.length ? stand : [`The usual is ${said(o.value, o.usual.is)}. ${o.usual.why}.`, ...(o.usual.or ?? []).map((x) => `  ${said(o.value, x.is)}, when ${x.when}. ${x.why}.`)]),
        ...(o.mind ? [`Mind: ${o.mind}.`] : []), ...(o.not ?? []).filter((n) => !list.length || list.some((s) => s.cannot?.includes(n))).map((n) => `${n.where}: ${n.why}${n.page ? ` (${n.page})` : ""}.`), ...(o.with?.length ? [`Goes with ${o.with.join(", ")}.`] : [])];
      return { text: [`${o.label}. ${o.about}`, ...extra].join("\n"), data: list.length ? list : o, ...(given.agent ? { next: [`patchbay set ${given.agent} ${list[0]!.id} "…"`] } : {}) };
    },
  },
  {
    name: "set", does: "files", about: "Change one setting of an agent, or put it back to the usual with the value \"usual\"",
    args: [AGENT, OPTION, VALUE, { name: "why", type: "text", about: "Your reason, in a few plain words. It is kept with the setting and shown to the person" }],
    async run(given, here): Promise<Result> {
      const name = String(given.agent), a = about(here.root, name), value = valueOf(String(given.option), String(given.value)), r = set(a, String(given.option), value);
      const patch = between(a.blueprint, r.blueprint); if (isEmpty(patch)) return { text: `${r.did}. Nothing had to change.`, data: { changed: [] } };
      const got = patchAgent(here.root, name, patch, undefined, { by: by(here), ...(given.why ? { why: String(given.why) } : {}) });
      return { text: `${r.did}.${r.mind ? ` ${r.mind}.` : ""}`, data: { did: r.did, changed: got.changed, ...(r.mind ? { mind: r.mind } : {}) }, next: [`patchbay check ${name}`] };
    },
  },
  {
    name: "company", does: "read", about: "What the company has said for all its agents, and which of it none may change",
    args: [],
    async run(_given, here): Promise<Result> {
      const h = houseOf(here.root); if (!h) return { text: "Nothing has been said for all agents yet.", data: null, next: ['patchbay company set answers.manner plain --title "Harrow & Finch"'] };
      const lines = Object.entries(h.set).map(([id, v]) => { const f = fact(id); if (f) return `${id}  ${f.label}: ${sayFact(v)}`; const { option: o } = find(id); return `${id}  ${o.label}: ${said(o.value, v)}${h.fixed?.includes(id) ? " (fixed)" : ""}`; });
      const shut = [...(h.never ?? []).map((n) => `Never: ${n}`), ...Object.keys(h.access ?? {}).map((p) => `What agents may do in ${p} is limited`)];
      return { text: [`${h.title} (${houses(here.root).map((n) => `options/${n}.yaml`).join(", ")})`, ...lines, ...shut].join("\n"), data: h };
    },
  },
  {
    name: "company set", does: "files", about: "Say a setting for all agents of the company. With `fixed` no agent may differ",
    args: [{ ...OPTION, about: FACT }, VALUE, { name: "fixed", type: "yes/no", about: "No agent may differ. Say no to let them again" }, { name: "file", type: "text", about: "Which file in options/, where there are several" }, { name: "title", type: "text", about: "The company's name, for a new file" }],
    async run(given, here): Promise<Result> {
      const all = houses(here.root), name = given.file ? String(given.file) : all.length > 1 ? undefined : all[0] ?? "company"; if (!name) throw new Mistake(`say which: --file ${all.join(" or --file ")}`);
      // What a company has fixed holds back coding agents too, so only a person takes it off or puts another value in its place.
      if (here.caller !== "person" && houseOf(here.root)?.fixed?.includes(String(given.option))) throw new Mistake("the company has fixed this, so only a person can change it");
      const r = setHouse(here.root, name, String(given.option), valueOf(String(given.option), String(given.value)), { ...(given.fixed !== undefined ? { fixed: !!given.fixed } : {}), ...(given.title ? { title: String(given.title) } : {}) });
      return { text: `${r.did}.`, data: r.house };
    },
  },
];
const isEmpty = (p: unknown) => typeof p === "object" && p !== null && !Object.keys(p).length;
const by = (here: Here) => (here.caller === "person" ? "terminal" : "coding agent");
function valueOf(id: string, text: string): unknown {
  const f = fact(id); if (f && !/^usual$/i.test(text.trim())) { const m = /^(.+?)\s*[<(,]\s*(\S+@[^\s>)]+)[>)]?$/.exec(text.trim()); return f.value ? typed(f.value, text) : m ? { name: m[1], email: m[2] } : text.trim(); }
  return /^usual$/i.test(text.trim()) ? null : typed(find(id).option.value, text);
}
