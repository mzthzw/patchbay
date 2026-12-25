// What is wrong with a blueprint: where, in plain words, and the nearest right answer as a patch. Held against the
// catalogue, the vendors' known rules and the customer's own files. Quick enough to run on every keystroke.
import { guardProblems } from "../guards/check.ts";
import { takesProblems } from "../live/check.ts";
import type { Effect, Operation, Platform, Shape } from "../catalogue/types.ts";
import { checkFlow, reads as readsOf, type FlowKnown } from "../flows/check.ts";
import { checkTeam } from "../flows/team.ts";
import type { Flow, FlowStart, FlowStep, Team } from "../flows/types.ts";
import { BRACES } from "../flows/parts.ts";
import { dotted, parse as parseRule, type Node } from "../rules/language.ts";
import type { Who } from "../rules/types.ts";
import { kindsOf, one, type Kind, type Kinds } from "../practice/kinds.ts";
import { isObject, listAt, misfits, paramShape, place, shapeAt, strongest } from "../runtime/calls.ts";
import { isZone, nextTime, readCron } from "../runtime/clock.ts";
import { may, namesOf, rights, scopesFor, sending, shown } from "../runtime/access.ts";
import { about as concerns, breaks } from "../runtime/facts.ts";
import { unknownIn } from "../runtime/money.ts";
import { asked as askedOf } from "../runtime/wire.ts";
import { OWN } from "../runtime/names.ts";
import { fitted } from "../runtime/model.ts";
import { inReach, isPattern, matches } from "../runtime/rules.ts";
import { expressions, FLOW_ROOTS, paths, reading, ROOTS } from "../runtime/values.ts";
import type { Problem, StepId } from "../server/api.ts";
import { ABILITIES, asked, through } from "./abilities.ts";
import { keyOf } from "./file.ts";
import { ADDED, openAt, type Open } from "./open.ts";
import { BLUEPRINT } from "./schema.ts";
import { sift } from "./sift.ts";
import { patchAt, putAt, renameAt, shapeFaults, type Fix, type Path } from "./shape.ts";
import { platformOf, widen, type Light, type Shelf } from "./shelf.ts";
import type { BookFile } from "../rules/file.ts";
import { needs } from "../rules/needs.ts";
import type { Place } from "../rules/place.ts";
import type { Blueprint, Field, PlatformUse, Start, Step, Test, Tool } from "./types.ts";
import { either, nearest, plural } from "./words.ts";
import { quietEnd, quietOf } from "../runtime/quiet.ts";
import { approvalsOf, capsOf } from "../runtime/settings.ts";
import { namesPlace, namesPlaceAtAll } from "../runtime/sofar.ts";
import { options as offered } from "../options/index.ts";
import { spots } from "../options/paths.ts";
import { GONE } from "../options/read.ts";
import { used as heldTo } from "../options/shown.ts";

export interface CheckOptions {
  /** File and line of a place. */
  where?: (path: Path) => { file?: string; line: number };
  /** Whether a file beside agent.yaml exists. */
  has?: (file: string) => boolean;
  /** What stands in it. Without this nothing is said of what only code may use. */
  read?: (file: string) => string | undefined;
  /** Name of the folder it is in. */
  folder?: string;
  /** Names of the other agents, rule books and knowledge bases here. */
  agents?: string[]; /** The teams they lead, by the one that leads. */ teams?: Record<string, Team>; /** Everybody in those teams, with all they can do. */ crew?: Blueprint[]; books?: string[]; /** One of those rule books, opened. */ book?: (name: string) => Pick<BookFile, "book" | "line"> | undefined; bases?: { name: string; sources: string[]; /** What is wrong in its own file. */ wrong?: { line?: number; says: string }[]; /** Whether its pages have been read since it was last changed. */ read?: "built" | "changed" | "never"; /** Its sources that show nothing to anybody through an agent with these platforms. */ unseen?: (uses: { id: string; alias?: string; as?: string }[]) => { source: string; says: string }[] }[];
}

export interface Reached { platform: string; calls: Partial<Record<Effect, number>>; scopes: string[] }
export interface Inspection {
  problems: Problem[];
  /** Every call its tools, flows, starts, settings and rules make. */
  calls: Map<string, Operation>;
  /** The same by who makes them: a tool's name, "flow <id>", "rules", "starts", "settings". */
  by: Map<string, Set<string>>;
  effects: Map<string, Effect[]>;
  reach: Reached[];
  open: Open[];
}

/** Words that begin like the name of a step or an input, with the root left off. */
const strayed = (v: unknown, around: { steps: Map<string, unknown>; input: object }): string | undefined => { const m = typeof v === "string" ? /^([\w-]+)(\.[A-Za-z_]|\[(?:\d|\*))/.exec(v) : null; return !m || /\s/.test(v as string) || reading(v as string).kind !== "text" ? undefined : around.steps.has(m[1]!) ? `steps.${v as string}` : Object.hasOwn(around.input, m[1]!) ? `input.${v as string}` : undefined; };

/** Tools the runtime adds by itself. A blueprint's own may not take their names. */
const OWN_TOOLS = { reach: OWN.reach, memory: OWN.memory, knowledge: OWN.knowledge, plan: OWN.plan };
const TAKEN = new Set<string>([...Object.values(OWN_TOOLS).flat(), OWN.pass, OWN.side, OWN.hand]);
const teamTool = OWN.team;

const STEP: Record<string, StepId> = { platforms: "platforms", tools: "actions", reach: "actions", abilities: "actions", settings: "connect", knowledge: "knowledge", memory: "knowledge", team: "flow", flows: "flow", rules: "rules", guards: "guards", fronts: "front", host: "host", tests: "try" };
const EFFECT: Effect[] = ["read", "create", "change", "send", "money", "access", "delete"];
const VERB: Record<Effect, string> = { read: "reads", create: "creates", change: "changes", delete: "deletes", send: "sends", money: "moves money", access: "changes access" };
const PERSON = ["id", "name", "email", "zone", "team"];

/** What an expression may read where it stands. */
interface Around {
  /** Who makes the calls: a tool's name, "flow close". */
  by: string;
  title: string;
  input: Record<string, Field>;
  /** Where its inputs are kept, so one can be added. */
  inputAt?: Path;
  steps: Map<string, Shape | undefined>;
  item?: Shape | undefined;
  /** The answer a start reads. */
  result?: Shape | undefined;
  did: Effect[];
  /** A flow's steps, earlier or later. */
  later?: Map<string, unknown>;
}

export { scopesFor };

export const check = (blueprint: Blueprint, shelf: Shelf, options: CheckOptions = {}): Problem[] => inspect(blueprint, shelf, options).problems;

export function inspect(blueprint: Blueprint, shelf: Shelf, options: CheckOptions = {}): Inspection {
  // What is of the wrong type is said once, and read past: the rest of the file is still looked at.
  const past: string[] = [], b = sift(blueprint, BLUEPRINT, (path) => past.push(path.join("\0"))) as Blueprint ?? {} as Blueprint;
  const out: Problem[] = [], bad: string[] = [], open: Open[] = [];
  const said = new Set<string>();
  const show = (path: Path) => {
    let node: any = b;
    return path.map((p) => { const name = Array.isArray(node) && typeof p === "number" ? keyOf(node[p]) ?? String(p) : String(p); node = Array.isArray(node) && typeof p === "string" ? node.find((x) => keyOf(x) === p) : node?.[p]; return name; }).join(".");
  };
  const say = (path: Path, level: Problem["level"], says: string, fixes: Fix[] = [], more: { step?: StepId; from?: string; open?: NonNullable<Problem["open"]> } = {}) => {
    const at = show(path), here = path.join("\0");
    if (bad.length && past.some((x) => here.startsWith(x) && (here.length === x.length || here[x.length] === "\0")) && !bad.includes(here)) return;
    if (said.has(`${at}\0${says}`)) return;
    said.add(`${at}\0${says}`);
    const { step, ...rest } = more;
    out.push({ at, ...options.where?.(path), step: step ?? STEP[String(path[0])] ?? "job", level, says, ...rest, ...(fixes.length ? { fixes } : {}) });
  };
  const put = (path: Path, value: unknown, label?: string): Fix => putAt(blueprint, path, value, label);
  const rename = (path: Path, name: string): Fix => renameAt(blueprint, path, name);

  // ---- the outside
  const gone = new Set(Object.values(GONE));
  shapeFaults(blueprint, BLUEPRINT, (path, says, fixes) => {
    // Nothing ever held to it, so a file that still names it works as it did.
    if (gone.has(path.join("."))) return say(path, "note", `there is no setting "${path.join(".")}" any more, and nothing is done with it`, [put(path, null, "Take it out")]);
    bad.push(path.join("\0")); say(path, "stop", says, fixes);
  });
  const sound = (path: Path) => { const p = path.join("\0"); return !bad.some((x) => x === p || x.startsWith(p + "\0")); };
  for (const o of offered()) if (!heldTo(o)) for (const s of spots(blueprint, o.at)) if (s.value !== undefined && s.value !== null && sound(s.path)) say(s.path, "note", "nothing is done with this yet: it is kept in the file and changes nothing");
  const list = <T>(v: unknown): T[] => (Array.isArray(v) ? (v.filter(isObject) as T[]) : []);
  const platforms = list<PlatformUse>(b.platforms), tools = list<Tool>(b.tools), flows = list<Flow>(b.flows), tests = list<Test>(b.tests), starts = list<Start>(b.starts);
  const settings = isObject(b.settings) ? b.settings : {};
  const rules = isObject(b.rules) ? b.rules : undefined;

  /** The same, whole or not, as something `may` can read. */
  const settled = { platforms, rules: { ...rules, ask: isObject(rules?.ask) ? rules!.ask : {}, never: (Array.isArray(rules?.never) ? rules!.never! : []).filter((n) => typeof n === "string") }, reach: list<NonNullable<Blueprint["reach"]>[number]>(b.reach).filter((r) => Array.isArray(r.effects)) } as Pick<Blueprint, "platforms" | "rules" | "reach">;

  const calls = new Map<string, Operation>(), by = new Map<string, Set<string>>(), effects = new Map<string, Effect[]>();
  const home = new Map<string, Platform>();
  const settingShapes = new Map<string, Shape | undefined>();
  /** Where a shape sits in a call's answer, so it can be laid out further when something reads deeper. */
  const origin = new WeakMap<Shape, { op: Operation; path: string[] }>();

  // ---- job
  // One that only hears what is wanted and passes it on works in no platform of its own.
  const members0 = list(b.team?.members).length > 0;
  if (options.folder && typeof b.name === "string" && b.name !== options.folder) say(["name"], "stop", `it is in agents/${options.folder}, so that is its name`, [put(["name"], options.folder)]);
  for (const key of ["title", "job"] as const) if (typeof b[key] === "string" && !b[key].trim()) say([key], "stop", `"${key}" is empty`);
  if (typeof b.instructions !== "string" || !b.instructions.trim()) { if (sound(["instructions"])) say(["instructions"], "stop", "say how it should work, in a few plain sentences"); }
  if (isObject(b.model) && typeof b.model.id === "string") {
    if (!/^claude-/.test(b.model.id)) say(["model", "id"], "stop", `"${b.model.id}" is not a model it can run on; use one whose name starts with "claude-"`, [put(["model", "id"], "claude-opus-5-6")]);
    if (b.model.through === "host" && isObject(b.host) && through(b) === "anthropic") say(["model", "through"], "note", `${b.host.id} has no model service of its own, so calls go straight to Anthropic`, [put(["model", "through"], "anthropic")]);
  }
  if (Array.isArray(b.starts) && !starts.length && !flows.some((f) => f.starts?.length)) say(["starts"], "stop", "nothing sets it going", [put(["starts"], [{ on: "message" }], "Start when someone writes to it")]);

  // ---- platforms
  // One that only answers from its knowledge needs none.
  if (!platforms.length && !members0 && sound(["platforms"]) && !list(b.knowledge).length) say(["platforms"], "stop", "pick at least one platform for it to work in, or a knowledge base to answer from");
  const seen = new Set<string>();
  for (const [i, p] of platforms.entries()) {
    if (typeof p.id !== "string") continue;
    const path: Path = ["platforms", i], name = p.alias ?? p.id;
    if (seen.has(name)) say(path, "stop", p.alias ? `"${name}" is here twice` : `"${p.id}" is here twice; give one of them an alias`);
    seen.add(name);
    const found = shelf.platform(p.id);
    if (!found) {
      const all = shelf.platforms();
      const near = nearest(p.id, all.flatMap((r) => [r.id, r.name]), 6, 0.6).map((n) => all.find((r) => r.id === n || r.name === n)!.id).filter((x, n, a) => a.indexOf(x) === n).slice(0, 3);
      say([...path, "id"], "stop", `there is no platform "${p.id}"${near.length ? `; nearest: ${near.join(", ")}` : ""}. To bring it in, save the description of its API and run \`node tools/own.ts --id ${p.id} --name "${p.id}" --file <the file>\`; without one, say to the person that it cannot be reached`, near.map((n) => put([...path, "id"], n)));
      continue;
    }
    home.set(name, found);
    if (!shelf.count(p.id)) say([...path, "id"], "stop", `${found.name}'s calls are not on this machine yet; run \`patchbay pull ${p.id}\``);
    const kinds = [...new Set(found.auth.map((a) => a.kind))];
    if (typeof p.auth === "string" && kinds.length && !kinds.includes(p.auth as never)) say([...path, "auth"], "stop", `${found.name} does not sign in with "${p.auth}"; use ${either(kinds)}`, (nearest(p.auth, kinds, 1).length ? nearest(p.auth, kinds, 1) : [p.as === "person" && kinds.includes("oauth-code") ? "oauth-code" : kinds[0]!]).map((k) => put([...path, "auth"], k)));
    else if (p.as === "person" && p.auth !== "oauth-code") say([...path, "auth"], "stop", `each person signs in themselves, which needs "oauth-code"${kinds.includes("oauth-code") ? "" : `, and ${found.name} has no such sign-in; use one account for all`}`, [kinds.includes("oauth-code") ? put([...path, "auth"], "oauth-code") : put([...path, "as"], "service", "Use one account for all")]);
    for (const blank of Object.keys(isObject(p.where) ? p.where : {})) if (!found.blanks.some((x) => x.name === blank)) say([...path, "where", blank], "stop", `${found.name}'s address has no "${blank}"; it has ${either(found.blanks.map((x) => x.name)) || "no blanks"}`, nearest(blank, found.blanks.map((x) => x.name), 1, 0.2).map((n) => rename([...path, "where", blank], n)));
  }

  /** An id as written, with an alias turned back into its platform. */
  function resolve(call: string) {
    const head = platformOf(call);
    const use = platforms.find((p) => (p.alias ?? p.id) === head) ?? platforms.find((p) => p.id === head);
    const op = shelf.get(use ? use.id + call.slice(head.length) : call);
    return { use, head, op };
  }
  const near = (call: string, wanted?: Effect[]): string[] => {
    const head = platformOf(call), use = platforms.find((p) => (p.alias ?? p.id) === head);
    return shelf.near(use ? use.id + call.slice(head.length) : call, wanted ? { effects: wanted } : {}).map((n) => (use?.alias ? use.alias + n.slice(use.id.length) : n));
  };
  function mark(r: { use?: PlatformUse | undefined; op?: Operation | undefined }, who: string) {
    if (!r.op) return;
    calls.set(r.op.id, r.op);
    by.set(who, (by.get(who) ?? new Set()).add(r.op.id));
    if (r.use) used.add(r.use.alias ?? r.use.id);
  }
  const used = new Set<string>(), confirm = new Map<string, { problem: Problem; says: string; places: string[] }>();
  const kinds = new Map<string, { known: Kinds; all: () => string[] }>();

  /** An event is matched by its exact name, so one the platform never sends would never start anything. */
  function sends(platform: string, event: unknown, at: Path, written: (name: string) => string) {
    const use = platforms.find((p) => keyOf(p) === platform) ?? platforms.find((p) => p.id === platform), all = use ? shelf.events?.(use.id) ?? [] : [];
    if (!all.length || typeof event !== "string" || !event || all.some((e) => e.id === event)) return;
    const title = home.get(use!.alias ?? use!.id)?.name ?? use!.id, n = nearest(event, all.map((e) => e.id), 3, 0.3);
    say(at, "note", `${title} sends no event called "${event}" that its own list names, so this would not start${n.length ? `; nearest: ${n.join(", ")}` : ""}`, n.map((x) => put(at, written(x))));
  }

  /** A platform that is worked in but not listed. */
  function missingPlatform(head: string, what: string) {
    const found = shelf.platform(head);
    if (!found || out.some((p) => p.at === "platforms" && p.says.includes(`"${head}"`))) return;
    const kinds = found.auth.map((a) => a.kind);
    say(["platforms"], "stop", `${what} works in "${head}", which is not in its platforms`, [put(["platforms", head], { id: head, as: "service", auth: kinds.find((k) => k === "oauth-client") ?? kinds[0] ?? "key" }, `Add ${found.name}`)]);
  }

  /** One call with what it is given. Everything that makes calls comes through here. */
  function call(id: string, given: Record<string, unknown>, path: Path, around: Around, what: { key?: string; reads?: boolean; why?: string; pages?: number } = {}): Shape | undefined {
    const at: Path = [...path, what.key ?? "call"], withAt: Path = [...path, "with"];
    const r = resolve(id);
    if (!r.op) { const n = near(id, what.reads ? ["read"] : undefined); say(at, "stop", `there is no call "${id}"; ${n.length ? `nearest: ${n.join(", ")}` : `look for one: patchbay find "${id.replace(/[-._]+/g, " ").trim()}"`}`, n.map((x) => put(at, x))); return { type: "any" }; }
    const op = r.op;
    mark(r, around.by);
    around.did.push(op.effect);
    if (what.reads && op.effect !== "read") say(at, "stop", `${id} ${VERB[op.effect]}; ${what.why ?? "this must only read"}`);
    if (!r.use) missingPlatform(r.head, `"${around.title}"`);
    if (op.deprecated) say(at, "note", `${id} is being withdrawn by its vendor`);
    const settledFor = r.use && may(settled, op, { platform: r.use.alias ?? r.use.id });
    if (settledFor?.go === "no") {
      // The very line that turned it off, where that is about this one call.
      const line = settledFor.level === "call" ? settledFor.from.slice(settledFor.from.indexOf(".calls.") + 7) : "";
      const turn: Path = ["platforms", platforms.indexOf(r.use!), "access", "calls", line && !line.includes("*") ? line : id];
      say(at, "stop", settledFor.level === "never" ? `the rules say it may never make "${settledFor.says.replace(/^.*: /, "")}"` : `${id}: ${settledFor.says}, and "${around.title}" needs it`, settledFor.level === "never" ? [] : [put(turn, op.effect === "read" ? "yes" : "ask", op.effect === "read" ? "Turn this call on" : "Turn this call on, asking first")]);
    } else if (settledFor?.send) for (const w of sending(given, settledFor.send).wrong) say([...withAt, ...w.split(".").slice(0, 1)], "stop", `${id}: "${w}" is one of the fields it may not send`);
    if (what.pages !== undefined && !op.pages) unpaged(op, given, path);

    for (const [p] of leaves(given)) widen(shelf, op, "body", p[0] === "body" && !op.body?.fields?.body ? p.slice(1) : p);
    const known = (v: unknown) => typeof v === "string" && reading(v).kind !== "text";
    const facts = shelf.facts(op.id.split(".")[0]!), platform = r.use ? home.get(r.use.alias ?? r.use.id) : undefined;
    const missing = new Set<string>();
    for (const m of misfits(op, given, known)) {
      const spot: Path = [...withAt, ...m.at.map(index)];
      if (m.maybe) { say(spot, "note", `${id}: ${m.says}`); continue; }
      const close = m.among && m.got !== undefined ? nearest(m.got, m.among, 3, m.why === "choice" ? 0.3 : 0.4) : [];
      if (m.why === "missing") {
        const name = m.at.at(-1)!;
        missing.add(name);
        // An input of the same name is the likeliest answer.
        const mine = nearest(name, Object.keys(around.input), 1, 0.5)[0];
        const finds = around.inputAt && POINTS.test(name) ? shelf.related(op.id).filter((x) => x.needs.endsWith(`.${name}`)).slice(0, 2) : [];
        const wanted = m.at.length === 1 ? shapeOf(op, name) : undefined;
        say(spot, "stop", `${id}: ${m.says}${finds.length ? `; found with ${finds.map((f) => f.id).join(" or ")}` : ""}`, mine ? [put(spot, `input.${mine}`, `Use the input "${mine}"`)] : m.at.length === 1 && around.inputAt ? [{ label: `Ask for "${name}"`, patch: merge(patchAt(blueprint, [...around.inputAt, inputName(name)], { type: typeName(wanted), about: wanted?.note ?? words(name), required: true }), patchAt(blueprint, spot, `input.${inputName(name)}`)) }] : []);
      } else say(spot, "stop", `${id}: ${m.says}${close.length ? `; nearest: ${close.join(", ")}` : m.among?.length ? `; it takes ${some(m.among)}` : ""}`, m.why === "unknown" ? close.map((n) => rename(spot, n)) : close.map((n) => put(spot, n)));
    }
    // What the vendor's service holds to, though its description does not say so.
    const sent = place(op, given);
    for (const f of breaks(facts, op, { ...sent.path, ...sent.query, ...(isObject(sent.body) ? sent.body : { body: sent.body }) }, { unknown: known })) {
      const spot: Path = [...withAt, ...locate(given, f.at, op.body)];
      if (f.why === "missing" ? missing.has(f.at) : out.some((p) => p.at === show(spot) && p.level === "stop")) continue;
      say(spot, "stop", `${id}: ${f.why === "missing" ? `"${f.at}" is needed. ` : ""}${f.says}`, f.choices && f.why !== "missing" ? nearest(String(valueAt(b, spot)), f.choices, 3, 0.2).map((c) => put(spot, c)) : [], { from: f.from });
    }
    for (const e of expressions(given)) {
      const spot: Path = [...withAt, ...e.at.map(index)];
      const got = expression(e.source, spot, around);
      const want = wantAt(op, e.at), value = valueAt(given, e.at.map(index));
      if (typeof value === "string" && reading(value).kind === "value" && got && want && !suits(got, want)) say(spot, "stop", `${id}: "${e.at.at(-1)}" is ${kindName(want)}, and ${e.source} is ${kindName(got)}`);
    }
    // "get.Invoices[0].Id" is plain words, and somebody meant the step called get.
    const meant = new Set<string>();
    for (const [p, v] of leaves(given)) { const s = strayed(v, around); if (s) { meant.add(p.join(".")); say([...withAt, ...p.map(index)], "stop", `"${String(v)}" would be sent as those very words; what a step gave begins with steps`, [put([...withAt, ...p.map(index)], s, `Use ${s}`)]); } }
    // Only the customer's own account knows these.
    for (const o of openAt(op, given, facts, known)) {
      if (meant.has(o.at.join("."))) continue;
      open.push({ ...o, call: id });
      const spot: Path = [...withAt, ...o.at.map(index)], name = inputName(o.name);
      const find = o.kind === "code" ? shelf.related(op.id).find((x) => x.needs.split(".").at(-1) === o.name) : undefined;
      const read = find && shelf.get(find.id), where = read && listAt(read.result, read.record);
      const idField = where && Object.keys(shapeAt(read!.result, [...where, "*"]).shape?.fields ?? {}).find((k) => /^(id|key|code|sys_id|uuid|gid)$/i.test(k) || k.toLowerCase() === o.name.toLowerCase());
      // The same value in many places is one thing to confirm, said at the first of them.
      const same = `${r.head}\0${o.name}\0${JSON.stringify(o.value)}`, was = o.kind === "code" ? confirm.get(same) : undefined;
      if (was) {
        const place = show(spot.slice(0, 2)), fix = was.problem.fixes?.[0];
        if (!was.places.includes(place)) { was.places.push(place); was.problem.says = `${was.says}. The same in ${was.places.slice(1).join(", ") || "another place there"}`; } else if (was.places.length === 1) was.problem.says = `${was.says}. The same in another place there`;
        // One setting then goes in all of them.
        if (fix) for (const f of was.problem.fixes!) f.patch = merge(f.patch, patchAt(blueprint, spot, `setting.${name}`));
        continue;
      }
      say(spot, "note", `${id}: ${o.says}`, o.kind === "field" ? [] : [
        { label: `Make it a setting`, patch: merge({ settings: { [name]: { about: `${words(o.name)} in ${platform?.name ?? r.head}`, value: o.value } } }, patchAt(blueprint, spot, `setting.${name}`)) },
        ...(idField ? [{ label: `Look it up with ${find!.id}`, patch: merge({ settings: { [name]: { about: `${words(o.name)} in ${platform?.name ?? r.head}`, call: find!.id, give: ["result", ...where!, "0", idField].join(".") } } }, patchAt(blueprint, spot, `setting.${name}`)) }] : []),
      ], { open: o.kind });
      const now = out.at(-1);
      if (o.kind === "code" && now?.at === show(spot)) confirm.set(same, { problem: now, says: now.says, places: [show(spot.slice(0, 2))] });
    }

    // Asked for at sign-in, or not.
    const scopes = r.use?.scopes;
    if (r.use && Array.isArray(scopes) && op.scopes?.length && !op.scopes.some((s) => scopes.includes(s))) {
      const pi = platforms.indexOf(r.use);
      say(["platforms", pi, "scopes"], "stop", `${id} needs ${op.scopes.length === 1 ? `the scope "${op.scopes[0]}"` : `one of the scopes ${either(op.scopes.slice(0, 3))}`}, which is not asked for`, op.scopes.slice(0, 2).map((s) => put(["platforms", pi, "scopes"], [...scopes, s], `Ask for ${s}`)));
    }
    const back = askedOf(op);
    if (back) origin.set(back, { op, path: [] });
    return back ?? { type: "any" };
  }

  function steps(all: Step[], path: Path, around: Around): Shape | undefined {
    let last: Shape | undefined;
    const here = new Set<string>();
    for (const [si, step] of all.entries()) {
      const sp: Path = [...path, si];
      if (!isObject(step)) continue;
      if (typeof step.id === "string") { if (here.has(step.id)) say([...sp, "id"], "stop", `two steps are called "${step.id}"`); here.add(step.id); }
      if (typeof step.when === "string") expression(step.when, [...sp, "when"], around);
      if ("call" in step && typeof step.call === "string") last = call(step.call, isObject(step.with) ? step.with : {}, sp, around, { ...(step.pages !== undefined ? { pages: step.pages } : {}) });
      else if ("each" in step && typeof step.each === "string") {
        const one = each(step.each, [...sp, "each"], around);
        if (Array.isArray(step.do)) {
          const inner = { ...around, steps: new Map(around.steps), item: one };
          steps(step.do, [...sp, "do"], inner);
          last = { type: "array", items: { type: "object", fields: { item: one, ...Object.fromEntries(step.do.filter(isObject).map((s) => [String(s.id), inner.steps.get(String(s.id)) ?? ({ type: "any" } as Shape)])) } } };
        }
      } else if ("code" in step && typeof step.code === "string") {
        last = { type: "any" };
        if (/^[/~]|\.\.|\\/.test(step.code) || !/\.(ts|js|mjs)$/.test(step.code)) say([...sp, "code"], "stop", `"${step.code}" should be a .ts file in the agent's own folder, e.g. code/match.ts`);
        else if (options.has && !options.has(step.code)) say([...sp, "code"], "stop", `there is no file ${step.code} beside agent.yaml`);
      } else if ("stop" in step && typeof step.stop === "string") { for (const e of expressions(step.stop)) expression(e.source, [...sp, "stop"], around); continue; }
      if (typeof step.id === "string") around.steps.set(step.id, last);
    }
    return last;
  }

  /** The shape of one of a list. */
  function each(source: string, path: Path, around: Around): Shape {
    const shape = expression(source, path, around);
    if (shape && shape.type !== "array" && shape.type !== "any") { const inner = listAt(shape); say(path, "stop", `"${source}" is one record, not a list`, inner?.length ? [put(path, `${source}.${inner.join(".")}`)] : []); }
    const one: Shape = shape?.type === "array" ? shape.items ?? { type: "any" } : { type: "any" };
    const from = shape && origin.get(shape);
    if (from && one !== shape) origin.set(one, from);
    return one;
  }

  /** Checks an expression and says what shape it has, where that is known. */
  /** `pages` on a call that nothing here can page. It is never told to go: where the answer does come in pages, that would hide what is lost. */
  function unpaged(op: Operation, given: Record<string, unknown>, path: Path) {
    const names = [...op.params.map((p) => p.name), ...Object.keys(op.body?.fields ?? {})], takes = names.find((n) => PAGED.test(n)), tells = takes ?? Object.keys(op.result?.fields ?? {}).find((n) => PAGED.test(n));
    if (!tells) return;
    const near = (x: string) => x.split(".").slice(0, -1).join("."), sent = Object.keys(given);
    const twin = shelf.calls(platformOf(op.id)).filter((c) => c.id !== op.id && c.effect === "read" && c.record === op.record && near(c.id) === near(op.id)).map((c) => shelf.get(c.id)).find((c) => c?.pages && sent.every((n) => c.params.some((x) => x.name === n) || c.body?.fields?.[n]));
    say([...path, "pages"], "note", `only the first page of ${op.id} is read, whatever stands here: Patchbay cannot follow its pages yet${takes ? `, though it takes "${takes}"` : ""}. ${twin ? `${twin.id} reads the same, page after page` : "Ask for less at a time, so that all of it fits in one page"}`, twin ? [put([...path, "call"], twin.id, `Use ${twin.id}`)] : []);
  }
  function expression(source: string, path: Path, around: Around): Shape | undefined {
    const r = reading(source), text = r.kind === "value" ? r.source : source;
    let all: string[][];
    try { all = paths(text); } catch (e) { say(path, "stop", (e as Error).message); return undefined; }
    return named(all, source, text, path, around);
  }
  /** Checks the names a condition or a text of a flow reads, which are in the language of the rule books. What cannot be read at all is said by the flow's own checks. */
  function condition(source: unknown, path: Path, around: Around): Shape | undefined {
    if (typeof source !== "string") return undefined;
    let node: Node;
    try { node = parseRule(source); } catch { return undefined; }
    // Inside a list's own test a bare name is a field of what is in the list.
    const shape = named(readsOf(node).filter((x) => !x.inside || (ROOTS as readonly string[]).includes(x.path[0]!)).map((x) => x.path), source, source, path, around);
    return dotted(node) ? shape : undefined;
  }
  /** The same for text that holds values in braces. */
  function sentence(text: unknown, path: Path, around: Around): void { if (typeof text === "string") for (const m of text.matchAll(BRACES)) condition(m[1]!, path, around); }
  function named(all: string[][], source: string, text: string, path: Path, around: Around): Shape | undefined {
    let shape: Shape | undefined;
    const holder = around.by === "starts" ? "a start" : `"${around.title}"`, whole = valueAt(b, path);
    const swap = (was: string, now: string): Fix => put(path, (typeof whole === "string" && whole.includes(source) ? whole : source).replaceAll(was, now), `Use ${now}`);
    for (const p of all) {
      const root = p[0]!, elsewhere = String(around.by).startsWith("flow ") ? [] : (FLOW_ROOTS as readonly string[]);
      if (!(ROOTS as readonly string[]).includes(root) || elsewhere.includes(root)) {
        const mine = [...Object.keys(around.input).map((n) => `input.${n}`), ...[...around.steps.keys()].map((n) => `steps.${n}`), ...Object.keys(settings).map((n) => `setting.${n}`)].find((c) => c.endsWith(`.${root}`));
        say(path, "stop", `"${root}" is not something it can read; start from ${either(ROOTS.filter((x) => ![...elsewhere, "results", ...(around.result ? [] : ["result"])].includes(x)))}${/\s/.test(text) || p.length > 1 ? "" : `, or put "${root}" in quotes`}`, mine && text.startsWith(p.join(".")) ? [put(path, source.replace(root, mine), `Use ${mine}`)] : []);
        continue;
      }
      if (root === "input") {
        if (p[1] === undefined) continue;
        const f = around.input[p[1]];
        if (f) { shape = fieldShape(f.type); continue; }
        const n = nearest(p[1], Object.keys(around.input), 2, 0.4);
        say(path, "stop", `${holder} has no input "${p[1]}"${n.length ? `; nearest: ${n.join(", ")}` : ""}`, [...n.map((x) => swap(`input.${p[1]}`, `input.${x}`)), ...(around.inputAt ? [{ label: `Add an input "${p[1]}"`, patch: patchAt(blueprint, [...around.inputAt, p[1]], { type: "text", about: words(p[1]) }) }] : [])]);
      } else if (root === "steps") {
        if (p[1] === undefined) continue;
        // In a flow a later step may lead back here, so whether it is done by now is for the flow's own checks.
        if (!around.steps.has(p[1]) && around.later?.has(p[1])) { shape = undefined; continue; }
        if (!around.steps.has(p[1])) { const n = nearest(p[1], around.steps.keys(), 2, 0.3); say(path, "stop", `no earlier step is called "${p[1]}"${around.steps.size ? `; there is ${either([...around.steps.keys()])}` : ""}`, n.map((x) => swap(`steps.${p[1]}`, `steps.${x}`))); continue; }
        shape = follow(around.steps.get(p[1]), p.slice(2), `steps.${p[1]}`);
      } else if (root === "item") {
        if (!around.item) { say(path, "stop", '"item" only means something inside an "each" step'); continue; }
        shape = follow(around.item, p.slice(1), "item");
      } else if (root === "result") {
        if (!around.result) { say(path, "stop", '"result" only means something in a start or a setting that reads something'); continue; }
        shape = follow(around.result, p.slice(1), "result");
      } else if (root === "setting") {
        if (p[1] === undefined) continue;
        if (!Object.hasOwn(settings, p[1])) { const n = nearest(p[1], Object.keys(settings), 2, 0.4); say(path, "stop", `there is no setting "${p[1]}"${n.length ? `; nearest: ${n.join(", ")}` : ""}`, [...n.map((x) => swap(`setting.${p[1]}`, `setting.${x}`)), { label: `Add a setting "${p[1]}"`, patch: { settings: { [p[1]]: { about: words(p[1]) } } } }]); continue; }
        usedSettings.add(p[1]);
        shape = settingShapes.get(p[1]);
      } else if (root === "failed") {
        if (p[1] !== undefined && !around.steps.has(p[1])) { const n = nearest(p[1], around.steps.keys(), 2, 0.3); say(path, "stop", `no earlier step is called "${p[1]}", so it cannot have failed${n.length ? `; nearest: ${n.join(", ")}` : ""}`, n.map((x) => swap(`failed.${p[1]}`, `failed.${x}`))); }
        shape = { type: "string" };
      } else if (root === "person") {
        if (p[1] && !PERSON.includes(p[1])) say(path, "stop", `a person has an id, name, email, zone and team, not "${p[1]}"`, nearest(p[1], PERSON, 1, 0.3).map((x) => swap(`person.${p[1]}`, `person.${x}`)));
        shape = { type: "string" };
      } else if (root === "today") shape = { type: "string", format: "date" };
      else if (root === "now") shape = { type: "string", format: "date-time" };
      else if (root === "dates" || root === "was") shape = { type: "string", format: "date" };
      else if (root === "results") say(path, "stop", '"results" only means something in a test\'s script');
      else shape = undefined;
    }
    // Only a plain path has the shape of what it reads.
    if (/^(today|now|dates\.\w+|was\.\w+)$/.test(text)) return shape;
    if (/^(input|steps|item|person|setting|result)[\w.$*@-]*$/.test(text)) return shape;
    if (/^(steps|item|result)[\w.$*@-]*\[\d+\]$/.test(text)) return shape?.type === "array" ? shape.items : shape;
    // A list with a test in brackets is still that list.
    if (/^(steps|item|input|result)[^{}()]*\[[^\]]+\]$/.test(text) && all.length === 1) return shape?.type === "array" ? shape : shape ? { type: "array", items: shape } : undefined;
    return undefined;

    function follow(from: Shape | undefined, rest: string[], label: string): Shape | undefined {
      if (!from) return undefined;
      // What a flow's step did is a set of answers, each with a call of its own behind it.
      const inside = !origin.has(from) && from.type === "object" && rest.length > 1 ? from.fields?.[rest[0]!] : undefined;
      if (inside && origin.has(inside)) return follow(inside, rest.slice(1), `${label}.${rest[0]}`);
      const base = origin.get(from), names = rest.filter((x) => x !== "*" && !/^\d+$/.test(x));
      if (base) widen(shelf, base.op, "result", [...base.path, ...names]);
      const got = shapeAt(from, rest);
      if (!got.missing) { if (got.shape && base) origin.set(got.shape, { op: base.op, path: [...base.path, ...names] }); return got.shape; }
      const { name, among, after } = got.missing;
      if (ADDED.test(name)) return undefined;
      if (base?.op.call.protocol === "graphql" && base.op.result && !shapeAt(base.op.result, [...base.path, ...names]).missing) {
        const opens = shelf.calls(base.op.id.split(".")[0]!).find((c) => c.effect === "read" && c.record === base.op.record && c.id !== base.op.id && shelf.get(c.id)?.body?.required?.includes("id"));
        say(path, "stop", `${base.op.id} does not ask for "${names.join(".")}": a list inside each of many records costs too much, and nothing would come back. ${opens ? `Open each by itself with ${opens.id}` : "Read each record by itself"}`);
        return undefined;
      }
      const before = rest.slice(0, after).filter((x) => x !== "*");
      // The usual slip: the list sits one level down.
      const inner = after === 0 ? listAt(from) : undefined;
      const deeper = inner?.length && !shapeAt(from, [...inner, ...rest]).missing ? inner : undefined;
      const n = nearest(name, among, 3, 0.4), old = [label, ...before, name].join(".");
      say(path, "stop", `${[label, ...before].join(".")} has no "${name}"${deeper ? `; it is in ${[label, ...deeper].join(".")}` : n.length ? `; nearest: ${n.join(", ")}` : among.length ? `; it has ${some(among)}` : ""}`,
        deeper && source.includes(old) ? [swap(old, `${label}.${deeper.join(".")}.${name}`)] : n.filter(() => source.includes(name)).map((x) => (source.includes(old) ? swap(old, [label, ...before, x].join(".")) : put(path, source.replaceAll(name, x)))));
      return undefined;
    }
  }
  const usedSettings = new Set<string>();

  // ---- settings: read before anything that may use them
  const blank = (byWhom: string, title: string): Around => ({ by: byWhom, title, input: {}, steps: new Map(), did: [] });
  for (const [name, s] of Object.entries(settings)) {
    if (!isObject(s)) continue;
    const at: Path = ["settings", name];
    if (typeof s.call === "string") {
      const around = blank("settings", name);
      const result = call(s.call, isObject(s.with) ? s.with : {}, at, around, { reads: true, why: "a setting may only be looked up" });
      if (typeof s.give !== "string") say([...at, "give"], "stop", `say which part of the answer it is, e.g. result.${listAt(result)?.join(".") || "data"}.0.id`);
      else settingShapes.set(name, expression(s.give, [...at, "give"], { ...around, result: result ?? { type: "any" } }));
    } else { settingShapes.set(name, s.type ? fieldShape(s.type) : undefined); if (s.value === undefined) { open.push({ kind: "setting", name, at: [], says: String(s.about ?? name), call: "" }); say(at, "note", `asked for when it is set up: ${s.about ?? name}`, [], { open: "setting" }); } }
  }

  // ---- starts
  const startList = (all: FlowStart[], path: Path, flow?: Flow) => all.forEach((s, i) => {
    const at: Path = [...path, i];
    if (!sound(at)) return;
    if (s.on === "schedule" || s.on === "nothing") {
      let cron: ReturnType<typeof readCron> | undefined;
      try { cron = readCron(s.cron); } catch (e) { say([...at, "cron"], "stop", (e as Error).message); }
      if (!isZone(s.zone)) say([...at, "zone"], "stop", `"${s.zone}" is not a time zone`, nearest(s.zone, Intl.supportedValuesOf("timeZone"), 2, 0.4).map((z) => put([...at, "zone"], z)));
      else if (cron && nextTime(cron, s.zone, Date.now()) === undefined) say([...at, "cron"], "stop", `"${s.cron}" never comes round`);
    }
    if (s.on === "event" && !platforms.some((p) => keyOf(p) === s.platform || p.id === s.platform)) say([...at, "platform"], "stop", `it does not work in "${s.platform}"`, nearest(s.platform, platforms.map((p) => p.alias ?? p.id), 1).map((n) => put([...at, "platform"], n)));
    else if (s.on === "event") { used.add(s.platform); sends(s.platform, s.event, [...at, "event"], (n) => n); }
    if (s.on === "nothing" || s.on === "condition") {
      const around = blank("starts", "a start");
      const result = call(s.call, isObject(s.with) ? s.with : {}, at, around, { reads: true, why: "a start may only read" });
      if (s.on === "nothing" && s.that !== undefined) expression(s.that, [...at, "that"], { ...around, result: result ?? { type: "any" } });
      if (s.on === "condition") {
        expression(s.figure, [...at, "figure"], { ...around, result: result ?? { type: "any" } });
        if (s.over === undefined && s.under === undefined) say(at, "stop", 'give the line it passes: "over" or "under"');
      }
    }
    if (flow && isObject(s.input)) {
      const takes = isObject(flow.input) ? flow.input : {}, around = blank("starts", "a start");
      for (const k of Object.keys(s.input)) if (!takes[k]) say([...at, "input", k], "stop", `"${flow.id}" takes no "${k}"${Object.keys(takes).length ? `; it takes ${either(Object.keys(takes))}` : ""}`, nearest(k, Object.keys(takes), 1, 0.4).map((x) => rename([...at, "input", k], x)));
      for (const [k, f] of Object.entries(takes)) if (isObject(f) && f.required && s.input[k] === undefined) say([...at, "input", k], "stop", `"${flow.id}" needs "${k}" to start`);
      for (const e of expressions(s.input)) expression(e.source, [...at, "input", ...e.at.map(index)], { ...around, ...("call" in s ? { result: { type: "any" } } : {}) });
    }
    if (s.on === "agent" && options.agents) for (const [n, a] of (s.from ?? []).entries()) if (!options.agents.includes(a)) say([...at, "from", n], "stop", `there is no agent "${a}" here`, nearest(a, options.agents.filter((x) => x !== b.name), 2, 0.3).map((x) => put([...at, "from", n], x)));
  });
  startList(starts, ["starts"]);

  // ---- tools
  if (!tools.length && !b.reach?.length && !flows.length && !members0 && !list(b.knowledge).length && sound(["tools"])) say(["tools"], "stop", "it can do nothing yet; add a tool, give it reach, or a knowledge base to answer from");
  const names = new Set<string>();
  for (const [ti, tool] of tools.entries()) {
    const at: Path = ["tools", ti];
    if (typeof tool.name === "string") {
      if (names.has(tool.name)) say([...at, "name"], "stop", `two tools are called "${tool.name}"`);
      if (TAKEN.has(tool.name)) say([...at, "name"], "stop", `"${tool.name}" is the name of a tool every agent of this kind has; call it something else`);
      names.add(tool.name);
    }
    if (typeof tool.use === "string" && tool.use.trim().length < 12) say([...at, "use"], "note", "say when to use it and what comes back, so the model can choose it");
    if (!Array.isArray(tool.steps)) continue;
    if (!tool.steps.length) { say([...at, "steps"], "stop", "it has no steps"); continue; }
    const around: Around = { by: tool.name, title: tool.name, input: isObject(tool.input) ? tool.input : {}, inputAt: [...at, "input"], steps: new Map(), did: [] };
    inputs(around.input, [...at, "input"], tool.name);
    steps(tool.steps, [...at, "steps"], around);
    effects.set(tool.name, around.did);

    for (const [name, source] of Object.entries(isObject(tool.give) ? tool.give : {})) if (typeof source === "string") {
      const meant = strayed(source, around);
      const r = reading(source), spot: Path = [...at, "give", name];
      if (r.kind === "mix") { for (const x of r.parts) if (typeof x !== "string") expression(x.source, spot, around); continue; }
      if (r.kind === "value") { expression(source, spot, around); continue; }
      // Words, or a sum with no "= " before it.
      let sum = false; try { sum = /^(["']).*\1$/.test(source.trim()) || paths(source).some((x) => x.length > 1 && (ROOTS as readonly string[]).includes(x[0]!)); } catch { /* words */ }
      const last = tool.steps.findLast((s) => around.steps.has(s.id))?.id, fields = Object.keys(around.steps.get(last ?? "")?.fields ?? {}), field = nearest(name, fields, 1, 0.5)[0] ?? listAt(around.steps.get(last ?? ""))?.[0] ?? fields[0];
      const from = last && ["steps", last, ...(field && /^\w+$/.test(field) ? [field] : [])].join("."), as = `= ${sum ? source.trim() : JSON.stringify(source)}`;
      if (meant) say(spot, "stop", `"${source}" reads nothing; write where it comes from, ${meant}`, [put(spot, meant, `Use ${meant}`)]);
      else say(spot, "stop", `"${source}" reads nothing. ${sum ? "To have it worked out" : "To give back those very words"}, write ${as}${from && !sum ? `; to give what a step found, e.g. ${from}` : ""}`, [put(spot, as, sum ? "Have it worked out" : "Give back those words")]);
    }
    if (isObject(tool.ask) && typeof tool.ask.field === "string") expression(tool.ask.field, [...at, "ask", "field"], around);
    asking(tool.name, around.did, tool.ask, [...at, "ask"]);
  }

  /** Inputs a model or a person fills in. */
  function inputs(fields: Record<string, Field>, at: Path, who: string) {
    for (const [name, f] of Object.entries(fields)) {
      if (!isObject(f)) continue;
      if (f.type === "choice" && !f.choices?.length && !f.from) say([...at, name], "stop", "give its choices, or a read they come from");
      if (typeof f.from === "string") { const r = resolve(f.from); if (r.op) mark(r, who); else { const n = near(f.from, ["read"]); say([...at, name, "from"], "stop", `there is no call "${f.from}"${n.length ? `; nearest: ${n.join(", ")}` : ""}`, n.map((x) => put([...at, name, "from"], x))); } }
    }
  }
  /** What an amount decides by itself: each is measured with what went to the same place that day. The limit of a day adds up everything as it is. */
  function measures(): string[] { return [...(isObject(b.handover) && isObject((b.handover as { over?: unknown }).over) ? ["what is handed over"] : []), ...(approvalsOf(b).two ? ["asking a second person"] : []), ...(capsOf(b).amount ? ["the largest amount it moves"] : [])]; }
  function priced(): boolean { return !!rules?.books?.some((n) => typeof n === "string" && Object.values(options.book?.(n)?.book?.facts ?? {}).some((f) => f?.type === "money")); }
  /** A step that moves money and says neither to whom nor what for: several small ones cannot be told to be one large one. */
  function apart(at: Path, ask: Tool["ask"]) {
    const held = [...measures(), ...(isObject(ask) && "over" in ask ? [`asking over ${String(ask.over)}`] : []), ...(priced() ? ["a rule about the amount"] : [])];
    if (!held.length) return;
    const walk = (v: unknown, path: Path): void => {
      if (Array.isArray(v)) return v.forEach((x, i) => walk(x, [...path, i]));
      if (!isObject(v)) return;
      const op = typeof v.call === "string" ? calls.get(resolve(v.call).op?.id ?? "") : undefined, use = op && platforms.find((p) => p.id === platformOf(op.id));
      if (op?.effect === "money" && use && isObject(v.with) && !namesPlace(op, use, v.with)) say([...path, "with"], "note", `it says neither who is paid nor what for, so small payments cannot be added up: ${held.join(" and ")} looks at each one by itself`);
      for (const key of ["steps", "do", "together"]) if (key in v) walk(v[key], [...path, key]);
    };
    walk(at.reduce<unknown>((n, k) => (n as Record<string, unknown> | undefined)?.[k as never], blueprint), at);
  }
  /** What a tool is held to in money, where nobody says whether its platform counts in pounds or in pence. */
  function counted(name: string, ask: Tool["ask"]) {
    const spend = isObject(rules?.spend), books = priced();
    for (const id of by.get(name) ?? by.get(`flow ${name}`) ?? []) {
      const op = calls.get(id)!, use = platforms.find((p) => p.id === platformOf(id)), n = use ? platforms.indexOf(use) : -1;
      const held = op.effect === "money" ? [...(spend ? [`the limit of ${String(rules!.spend!.perDay)} ${rules!.spend!.currency} a day`] : []), ...measures()] : [];
      if (op.effect !== "read" && isObject(ask) && "over" in ask) held.push(`asking over ${String(ask.over)}`);
      if (!use || (!held.length && !(books && op.effect === "money"))) continue;
      const field = unknownIn(op, use.money);
      if (field) say(["platforms", n, "money"], held.length ? "stop" : "note", `it is not known whether ${home.get(use.alias ?? use.id)?.name ?? use.id} counts "${field}" of ${id} in pounds or in pence: its description does not say, and ${held.length ? `${held.join(" and ")} hangs on it` : "a rule about money may hang on it"}`, [put(["platforms", n, "money"], "whole", "5000 is 5,000 pounds"), put(["platforms", n, "money"], "smallest", "5000 is 50.00 pounds")], { step: "platforms" });
    }
  }
  /** Two people for one yes, and nobody for their own request: whether there is anybody left who can say it. */
  function agreeing() {
    const a = approvalsOf(b), books = !!rules?.books?.length, mine = !rules?.approver || rules.approver === "person", same = (x?: string, y?: string) => !!x && !!y && x.trim().toLowerCase() === y.trim().toLowerCase();
    if (!sound(["approvals"])) return;
    if (a.two && !a.two.who && !a.standIn) say(["approvals", "two"], books ? "note" : "stop", `two people have to say yes over ${a.two.over} ${a.two.currency}, and nobody is named as the second${books ? ", so it is refused wherever no rule names two" : ", so it would be refused every time"}. Name them under "who", or a stand-in`);
    if (a.notOwn !== "no") return;
    if (mine && !a.standIn) say(["approvals", "notOwn"], books ? "note" : "stop", `whoever talks to it is the one who says yes, and may not to what they asked for themselves${books ? ", so it is refused wherever no rule names somebody else" : ", so it would be refused every time"}. Name somebody under rules.approver, or a stand-in`);
    else if (mine && a.two && same(a.two.who ?? a.standIn, a.standIn)) say(["approvals", "two"], "stop", `${a.standIn} stands in for whoever asked and is the second person as well, so over ${a.two.over} ${a.two.currency} there are never two. Name another under "who"`);
  }
  /** Whether what it does is asked about, and what is missing for money. */
  function asking(name: string, did: Effect[], ask: Tool["ask"], askAt: Path) {
    counted(name, ask);
    if (did.includes("money")) apart(askAt.at(-1) === "ask" ? askAt.slice(0, -1) : askAt, ask);
    if (strongest(did) === "read" || !rules || !sound(["rules"])) return;
    if (ask === undefined) for (const e of new Set(did)) if (e !== "read" && !rules.ask?.[e] && [...(by.get(name) ?? by.get(`flow ${name}`) ?? [])].some((id) => calls.get(id)?.effect === e && may(settled, calls.get(id)!).level === "rules") && !out.some((p) => p.at === `rules.ask.${e}`)) say(["rules", "ask", e], "note", `"${name}" ${VERB[e]} and no rule says whether to ask first, so it asks every time`, [put(["rules", "ask", e], "always", "Always ask"), put(["rules", "ask", e], "never", "Run without asking")]);
    if (!did.includes("money")) return;
    agreeing();
    const free = ask !== undefined ? ask === "never" : [...(by.get(name) ?? by.get(`flow ${name}`) ?? [])].some((id) => calls.get(id)?.effect === "money" && may(settled, calls.get(id)!).go === "yes");
    if (free) say(ask === "never" ? askAt : ["rules", "ask", "money"], "note", `"${name}" moves money without asking anyone`, [ask === "never" ? put(askAt, "always", "Always ask") : put(["rules", "ask", "money"], "always", "Always ask")], { step: "rules" });
    else if (!rules.approver && !rules.books?.length) { open.push({ kind: "approver", name: "approver", at: [], says: "Who says yes to money", call: "" }); say(["rules", "approver"], "note", "whoever is talking to it says yes to moving money; name someone else if they may not", [put(["rules", "approver"], "person", "That is right")], { open: "approver" }); }
    if (!rules.spend && !rules.books?.length) say(["rules", "spend"], "note", `"${name}" moves money and there is no daily limit`, [put(["rules", "spend"], { perDay: 1000, currency: "GBP" }, "Limit it to 1,000 GBP a day")]);
  }

  // ---- reach
  const reach: Reached[] = [];
  for (const [i, r] of list<NonNullable<Blueprint["reach"]>[number]>(b.reach).entries()) {
    const at: Path = ["reach", i];
    if (typeof r.platform !== "string" || !sound(at)) continue;
    const use = platforms.find((p) => (p.alias ?? p.id) === r.platform) ?? platforms.find((p) => p.id === r.platform);
    if (!use) { const n = nearest(r.platform, platforms.map((p) => p.alias ?? p.id), 1, 0.4); if (shelf.platform(r.platform)) missingPlatform(r.platform, "its reach"); else say([...at, "platform"], "stop", `it does not work in "${r.platform}"${n.length ? `; nearest: ${n[0]}` : ""}`, n.map((x) => put([...at, "platform"], x))); continue; }
    const name = use.alias ?? use.id, title = home.get(name)?.name ?? name;
    used.add(name);
    const all = shelf.calls(use.id);
    for (const key of ["only", "except"] as const) for (const [n, p] of (r[key] ?? []).entries()) if (!all.some((o) => matches(p, o.id) || matches(p, name + o.id.slice(use.id.length)))) { const c = near(p.replaceAll("*", "")); say([...at, key, n], "stop", `"${p}" matches no call${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put([...at, key, n], x))); }
    const mine = all.filter((o) => inReach([r], platforms, o) && may(settled, o, { platform: name }).go !== "no");
    const counts: Partial<Record<Effect, number>> = {};
    for (const o of mine) counts[o.effect] = (counts[o.effect] ?? 0) + 1;
    reach.push({ platform: name, calls: counts, scopes: scopesFor(mine, all) });
    if (!mine.length) { say(at, "stop", `its reach in ${title} covers no call at all`); continue; }
    for (const e of ["money", "access", "delete"] as const) if (counts[e] && !rules?.ask?.[e] && !use.access?.usual?.[e] && !rules?.books?.length) say(at, "note", `its reach covers ${plural(counts[e], `call`)} that ${{ money: "move money", access: "change access", delete: "delete" }[e]} in ${title}, and no rule speaks of ${e === "delete" ? "deleting" : e}; it asks a person every time`, [put(["rules", "ask", e], "always", "Say so in the rules"), put([...at, "effects"], r.effects.filter((x) => x !== e), "Leave them out")]);
    const sums = counts.money ? [...measures(), ...(priced() ? ["a rule about the amount"] : [])] : [];
    if (sums.length) { const lone = mine.filter((o) => { const op = o.effect === "money" ? shelf.get(o.id) : undefined; return op && !namesPlaceAtAll(op, use); }); if (lone.length) say(at, "note", `${plural(lone.length, "call")} in its reach that move money say neither who is paid nor what for (${lone.slice(0, 3).map((o) => o.id).join(", ")}${lone.length > 3 ? ", ..." : ""}), so small payments cannot be added up there: ${sums.join(" and ")} looks at each one by itself`); }
    if (Array.isArray(use.scopes)) { const lacks = mine.filter((o) => o.scopes?.length && !o.scopes.some((s) => use.scopes!.includes(s))).length; if (lacks) say(["platforms", platforms.indexOf(use), "scopes"], "note", `${plural(lacks, "call")} in its reach need scopes that are not asked for, and will be refused`, [put(["platforms", platforms.indexOf(use), "scopes"], null, "Ask for what it needs")]); }
  }
  const reached = (op: Light) => !!inReach(b.reach, platforms, op);

  // ---- flows
  const flowIds = new Set(flows.map((f) => f.id)), members = list<Team["members"][number]>(b.team?.members).map((m) => (typeof m.agent === "string" ? m : { ...m, agent: "" }));
  /** What the flow's own checks may know of this agent. Whether a call is there, and takes what it is sent, is looked at here. */
  const known: FlowKnown = {
    flows: flows.filter((f, i) => Array.isArray(f.steps) && sound(["flows", i])), members: members.map((m) => m.agent), settings: Object.keys(settings),
    tools: Object.fromEntries(tools.map((t) => [t.name, (effects.get(t.name) ?? []).some((e) => e !== "read")])), bases: list<{ base: string }>(b.knowledge).map((k) => k.base).filter(Boolean),
    call: (id) => ({ effect: resolve(id).op?.effect ?? "?" }),
  };
  for (const [fi, flow] of flows.entries()) {
    const at: Path = ["flows", fi];
    if (names.has(flow.id)) say([...at, "id"], "stop", `a tool is called "${flow.id}" too; the agent starts a flow by its name, so the two must differ`);
    else if (TAKEN.has(flow.id) || members.some((m) => teamTool(m.agent) === flow.id)) say([...at, "id"], "stop", `"${flow.id}" is the name of a tool every agent of this kind has; call the flow something else`);
    if (flows.findIndex((f) => f.id === flow.id) !== fi) say([...at, "id"], "stop", `two flows are called "${flow.id}"`);
    if (Array.isArray(flow.starts)) startList(list<FlowStart>(flow.starts), [...at, "starts"], flow);
    const ids = new Map<string, Path>();
    const around: Around = { by: `flow ${flow.id}`, title: flow.id, input: isObject(flow.input) ? flow.input : {}, inputAt: [...at, "input"], steps: new Map(), did: [], later: ids };
    inputs(around.input, [...at, "input"], around.by);
    who(flow.stuck, [...at, "stuck"], around.by);
    if (!Array.isArray(flow.steps)) continue;
    if (!flow.steps.length) { say([...at, "steps"], "stop", "it has no steps"); continue; }
    const find = (all: unknown, path: Path) => { if (Array.isArray(all)) for (const [i, s] of (all as FlowStep[]).entries()) { if (!isObject(s)) continue; if (!ids.has(s.id as string)) ids.set(s.id as string, [...path, i]); if ("together" in s && Array.isArray(s.together)) (s.together as unknown[]).forEach((l, n) => find(l, [...path, i, "together", n])); if ("steps" in s) find(s.steps, [...path, i, "steps"]); } };
    find(flow.steps, [...at, "steps"]);
    condition(flow.one, [...at, "one"], around);
    flowSteps(flow.steps, [...at, "steps"], around);
    for (const [k, d] of Object.entries(isObject(flow.dates) ? flow.dates : {})) condition(d?.is, [...at, "dates", k, "is"], around);
    for (const [k, c] of Object.entries(isObject(flow.clocks) ? flow.clocks : {})) {
      if (!isObject(c)) continue;
      condition(c.from, [...at, "clocks", k, "from"], around);
      if (isObject(c.warn)) who(c.warn.who as Who, [...at, "clocks", k, "warn", "who"], around.by, around);
      if (isObject(c.out) && "tell" in c.out) who(c.out.tell as Who, [...at, "clocks", k, "out", "tell"], around.by, around);
    }
    effects.set(around.by, around.did);
    asking(flow.id, around.did, undefined, [...at]);
    // Whether it can run to its end. What was said above about the same place is not said twice.
    if (sound(at)) for (const f of checkFlow(flow, known)) {
      const path = spot(flow, at, ids, f.at), here = show(path);
      if (out.some((o) => o.level === "stop" && (o.at === here || o.at.startsWith(`${here}.`)))) continue;
      const was = valueAt(b, path);
      say(path, f.level, f.says, f.kind === "name" && typeof was === "string" && /^[\w-]+$/.test(was) ? (f.fixes ?? []).map((x) => put(path, x)) : []);
    }
  }
  /** The place a finding of the flow's own checks speaks of: steps by their id, the rest as far as it goes. */
  function spot(flow: Flow, at: Path, ids: Map<string, Path>, found: string[]): Path {
    const step = found[0] === "steps" ? ids.get(found[1]!) : undefined, out: Path = step ? [...step] : [...at];
    let node: any = step ? valueAt(b, step) : flow;
    for (const name of step ? found.slice(2) : found) {
      let next: Path | undefined;
      if (Array.isArray(node)) { const i = node.findIndex((x) => isObject(x) && x.id === name); next = i >= 0 ? [i] : /^\d+$/.test(name) && Number(name) >= 1 && Number(name) <= node.length ? [Number(name) - 1] : undefined; }
      else if (isObject(node)) { const inner = Array.isArray(node.do) ? (node.do as { id?: string }[]).findIndex((x) => x?.id === name) : -1; next = Object.hasOwn(node, name) ? [name] : inner >= 0 ? ["do", inner] : undefined; }
      if (!next) break;
      out.push(...next); node = next.reduce<any>((n, k) => n?.[k], node);
    }
    return out;
  }
  function flowSteps(all: FlowStep[], path: Path, around: Around): void {
    for (const [i, s] of all.entries()) {
      const sp: Path = [...path, i];
      if (!s || typeof s !== "object" || !sound([...sp, "id"])) continue;
      condition(s.when, [...sp, "when"], around);
      const form = (f: unknown) => Object.fromEntries(Object.entries(isObject(f) ? f : {}).map(([k, x]) => [k, fieldShape((x as Field)?.type)])), T: Shape = { type: "string" };
      let gives: Shape | undefined = { type: "any" };
      if ("do" in s && Array.isArray(s.do)) { const inner = { ...around, steps: new Map(around.steps) }; steps(s.do, [...sp, "do"], inner); gives = { type: "object", fields: Object.fromEntries(list<Step>(s.do).map((x) => [x.id, inner.steps.get(x.id) ?? ({ type: "any" } as Shape)])) }; }
      else if ("think" in s) {
        sentence(s.think, [...sp, "think"], around);
        for (const [n, t] of (s.tools ?? []).entries()) if (!names.has(t)) { const c = nearest(t, names, 2, 0.3); say([...sp, "tools", n], "stop", `there is no tool "${t}"${c.length ? `; nearest: ${c.join(", ")}` : ""}`, [...c.filter((x) => !s.tools!.includes(x)).map((x) => put([...sp, "tools", n], x)), put([...sp, "tools"], s.tools!.filter((x) => x !== t), "Leave it out")]); }
        for (const [n, t] of (s.bases ?? []).entries()) if (!list<{ base: string }>(b.knowledge).some((k) => k.base === t)) say([...sp, "bases", n], "stop", `the agent does not use a base called "${t}"`, [{ label: `Add ${t} to its knowledge`, patch: { knowledge: { [t]: { base: t } } } }]);
        gives = { type: "object", fields: form(s.gives) };
      } else if ("ask" in s || "hand" in s) {
        if ("ask" in s) { sentence(s.ask, [...sp, "ask"], around); who(s.who, [...sp, "who"], around.by, around); }
        else { condition(s.hand, [...sp, "hand"], around); condition(s.from, [...sp, "from"], around); sentence(s.say, [...sp, "say"], around); who(s.to, [...sp, "to"], around.by, around); }
        if (isObject(s.late) && "ask" in s.late) who(s.late.ask as Who, [...sp, "late", "ask"], around.by, around);
        if (isObject(s.late) && "stop" in s.late) sentence(s.late.stop, [...sp, "late", "stop"], around);
        gives = { type: "object", fields: { yes: { type: "boolean" }, who: T, email: T, at: { ...T, format: "date-time" }, ...("hand" in s ? { n: { type: "integer" }, from: T } : { all: { type: "any" } }), ...form(s.form) }, more: true };
        if (isObject(s.no) && "stop" in s.no) sentence(s.no.stop, [...sp, "no", "stop"], { ...around, steps: new Map(around.steps).set(s.id, gives) });
      } else if ("wait" in s && isObject(s.wait)) {
        if ("until" in s.wait) condition(s.wait.until, [...sp, "wait", "until"], around);
        if ("event" in s.wait) { condition(s.wait.that, [...sp, "wait", "that"], around); if (typeof s.wait.event === "string") { const head = platformOf(s.wait.event); sends(head, s.wait.event.slice(head.length + 1), [...sp, "wait", "event"], (n) => `${head}.${n}`); } }
      } else if ("choose" in s && Array.isArray(s.choose)) s.choose.forEach((c, n) => condition(c?.when, [...sp, "choose", n, "when"], around));
      else if ("together" in s && Array.isArray(s.together)) s.together.forEach((line, n) => { if (Array.isArray(line)) flowSteps(line, [...sp, "together", n], around); });
      else if ("each" in s && typeof s.each === "string") {
        const over = condition(s.each, [...sp, "each"], around);
        if (over && over.type !== "array" && over.type !== "any") { const inner = listAt(over); say([...sp, "each"], "stop", `"${s.each}" is one record, not a list`, inner?.length ? [put([...sp, "each"], `${s.each}.${inner.join(".")}`)] : []); }
        const item: Shape = over?.type === "array" ? over.items ?? { type: "any" } : { type: "any" }, from = over && origin.get(over);
        if (from && item !== over) origin.set(item, from);
        if (Array.isArray(s.steps)) flowSteps(s.steps, [...sp, "steps"], { ...around, item, steps: new Map(around.steps) });
        gives = { type: "array", items: { type: "any" } };
      } else if ("run" in s && typeof s.run === "string") {
        if (!flowIds.has(s.run)) { const c = nearest(s.run, flowIds, 2, 0.3); say([...sp, "run"], "stop", `there is no flow "${s.run}"${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put([...sp, "run"], x))); }
        for (const e of expressions(s.with ?? {})) expression(e.source, [...sp, "with", ...e.at.map(index)], around);
      } else if ("stop" in s) sentence(s.stop, [...sp, "stop"], around);
      // What it had made by then can be named when it is undone or moved.
      around.steps.set(s.id, gives);
      for (const k of ["undo", "moved"] as const) if (Array.isArray(s[k])) steps(s[k]!, [...sp, k], { ...around, steps: new Map(around.steps) });
    }
  }

  /** Someone who must say yes, or hear of something. */
  function who(w: Who | undefined, path: Path, byWhom: string, around: Around = blank(byWhom, "the rules")): void {
    if (Array.isArray(w)) return w.forEach((x: Who, i) => who(x, [...path, i], byWhom, around));
    if (!w || typeof w !== "object" || !("call" in w) || !sound(path)) return;
    const result = call(w.call, isObject(w.with) ? w.with : {}, path, { ...around, by: byWhom, did: [] }, { reads: true, why: "finding who says yes must only read" });
    const names = w.field.split(".").map((x) => (/^\d+$/.test(x) ? "*" : x.replace(/\[.*\]$/, "")));
    const base = result && origin.get(result);
    if (base) widen(shelf, base.op, "result", names.filter((x) => x !== "*"));
    const f = shapeAt(result, names);
    if (f.missing) say([...path, "field"], "stop", `${w.call} answers with no "${f.missing.name}"; it has ${some(f.missing.among)}`, nearest(f.missing.name, f.missing.among, 2).map((n) => put([...path, "field"], w.field.replace(f.missing!.name, n))));
  }

  // ---- rules
  if (rules && isObject(rules.approver) && sound(["rules", "approver"])) who(rules.approver as Who, ["rules", "approver"], "rules");
  for (const [i, n] of (Array.isArray(rules?.never) ? rules!.never! : []).entries()) if (typeof n === "string" && isPattern(n)) {
    const head = platformOf(n), use = platforms.find((p) => (p.alias ?? p.id) === head) ?? platforms.find((p) => p.id === head);
    if (use && !head.includes("*") && !shelf.calls(use.id).some((o) => matches(n, o.id) || matches(n, head + o.id.slice(use.id.length)))) { const c = near(n.replaceAll("*", "")); say(["rules", "never", i], "stop", `"${n}" matches no call${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put(["rules", "never", i], x))); }
  }
  if (options.books) for (const [i, n] of (Array.isArray(rules?.books) ? rules!.books! : []).entries()) if (!options.books.includes(n)) { const c = nearest(n, options.books, 2, 0.3); say(["rules", "books", i], "stop", `there is no rule book rules/${n}.yaml${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put(["rules", "books", i], x))); }

  // ---- whose rights, and what it may do
  /** Work that begins with nobody there to sign in. */
  const LONE: Record<string, string> = { schedule: "on a timetable", event: "on an event", webhook: "when another system calls it", file: "when a file arrives", nothing: "when something has not happened", condition: "when a figure passes a line", email: "when an email arrives" };
  const lone = [...starts, ...flows.flatMap((f) => list<Start>(f.starts))].find((s) => LONE[s.on]);
  const talked = starts.some((s) => s.on === "message" || s.on === "agent") || list(b.fronts).length > 0 || flows.some((f) => list<Start>(f.starts).some((s) => s.on === "message"));
  for (const [i, p] of platforms.entries()) {
    const name = p.alias ?? p.id, found = home.get(name), path: Path = ["platforms", i];
    if (!found || !sound(path)) continue;
    const kinds = [...new Set(found.auth.map((a) => a.kind))], own = kinds.find((k) => k !== "oauth-code") ?? "oauth-code";
    const did = [...calls.values()].filter((op) => platformOf(op.id) === p.id && (!p.alias || used.has(name)));
    if (p.as === "service") {
      if (p.alone) say([...path, "alone"], "note", "it already has one account for everybody, so this is never used", [put([...path, "alone"], null, "Take it out")]);
      if (talked && (did.length || b.reach?.some((r) => r.platform === name))) {
        const all = [...new Set([...did.map((o) => o.effect), ...(b.reach?.filter((r) => r.platform === name).flatMap((r) => r.effects) ?? [])])].sort((a, z) => EFFECT.indexOf(a) - EFFECT.indexOf(z));
        const what = all.map((e) => { const r = [...new Set(did.filter((o) => o.effect === e).map((o) => o.record))]; return `${VERB[e].replace(/s( |$)/, "$1")}${r.length && r.length < 4 ? ` ${either(r).replaceAll('"', "").replace(/ or ([^ ]+)$/, " and $1")}` : ""}`; });
        const each = kinds.includes("oauth-code");
        say([...path, "as"], "note", `one account for everybody: whoever talks to it can ${what.length > 1 ? `${what.slice(0, -1).join(", ")} and ${what.at(-1)}` : what[0]} in ${found.name}, whatever their own rights there${each ? "" : `. ${found.name} has no sign-in for each person`}`,
          each ? [{ label: "Have each person sign in", patch: patchAt(blueprint, path, { as: "person", auth: "oauth-code", ...(lone ? { alone: { auth: p.auth === "oauth-code" ? own : p.auth } } : {}) }) }] : [], { step: "connect" });
      }
    } else if (p.as === "person") {
      if (p.alone && kinds.length && !kinds.includes(p.alone.auth as never)) say([...path, "alone", "auth"], "stop", `${found.name} does not sign in with "${p.alone.auth}"; use ${either(kinds)}`, [put([...path, "alone", "auth"], own)]);
      if (lone && !p.alone && (did.length || b.reach?.some((r) => r.platform === name))) say([...path, "alone"], "stop", `it also starts ${LONE[lone.on]}, with nobody there to sign in to ${found.name}; give that work an account of its own, which is not used when somebody talks to it`, [put([...path, "alone"], { auth: own }, "Add an account for that work")], { step: "connect" });
      if (p.alone && !lone) say([...path, "alone"], "note", "nothing starts without somebody there, so this is never used", [put([...path, "alone"], null, "Take it out")]);
    }
    if (!isObject(p.access)) continue;
    const at: Path = [...path, "access"], all = shelf.calls(p.id);
    for (const key of Object.keys(isObject(p.access.records) ? p.access.records : {})) {
      const bare = (x: string) => x.toLowerCase().replace(/[^a-z\d]/g, ""), known = [...new Set(all.map((o) => o.record))];
      if (all.length && !known.some((r) => bare(r) === bare(key))) say([...at, "records", key], "stop", `${found.name} has no calls for "${key}"${nearest(key, known, 3, 0.35).length ? `; nearest: ${nearest(key, known, 3, 0.35).join(", ")}` : ""}`, nearest(key, known, 3, 0.35).map((n) => rename([...at, "records", key], n)));
    }
    for (const [key, v] of Object.entries(isObject(p.access.calls) ? p.access.calls : {})) {
      const hits = all.filter((o) => namesOf(o, p).some((n) => matches(key, n))), spot: Path = [...at, "calls", key];
      if (all.length && !hits.length) { const c = near(key.replaceAll("*", "")); say(spot, "stop", `"${key}" matches no call${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((n) => rename(spot, n))); continue; }
      if (!isObject(v)) continue;
      const use = v as Exclude<NonNullable<NonNullable<PlatformUse["access"]>["calls"]>[string], string>;
      const op = hits.length === 1 ? shelf.get(hits[0]!.id) : undefined;
      if (typeof use.when === "string") {
        try {
          const wanted = op ? namesIn(parseRule(use.when)) : [];
          const has = new Set(op ? [...fieldNames(op.body), ...op.params.map((x) => x.name)] : []);
          for (const n of wanted) if (has.size && !has.has(n) && !["person", "today", "now", "setting"].includes(n) && !op!.body?.more && !op!.body?.other) say([...spot, "when"], "stop", `${key} sends no "${n}"${nearest(n, has, 2, 0.4).length ? `; nearest: ${nearest(n, has, 2, 0.4).join(", ")}` : ""}`, nearest(n, has, 2, 0.4).map((x) => put([...spot, "when"], use.when!.replace(n, x))));
        } catch (e) { say([...spot, "when"], "stop", (e as Error).message); }
      }
      if (op) for (const [side, shape] of [["see", op.result], ["send", op.body]] as const) for (const list of ["only", "never", ...(side === "send" ? ["fixed"] : [])] as const) {
        const said = (use[side] as Record<string, unknown> | undefined)?.[list], names = Array.isArray(said) ? said.map(String) : Object.keys(isObject(said) ? said : {});
        const has = [...fieldNames(shape), ...(side === "send" ? op.params.map((x) => x.name) : [])];
        if (has.length && !shape?.more && !shape?.other) for (const [n, f] of names.entries()) if (!has.some((x) => x.toLowerCase() === f.split(".").at(-1)!.toLowerCase())) { const c = nearest(f.split(".").at(-1)!, has, 2, 0.4), place: Path = [...spot, side, list, Array.isArray(said) ? n : f]; say(place, "stop", `${key} ${side === "see" ? "gives" : "takes"} no "${f}"${c.length ? `; nearest: ${c.join(", ")}` : ""}`, Array.isArray(said) ? c.map((x) => put(place, x)) : c.map((x) => rename(place, x))); }
      }
      // A tool would stop short on a field it needs and may not send, or read one it may not see.
      if (op && calls.has(op.id) && use.see) { const cut = shown(op, { see: use.see }); for (const [who, ids] of by) if (ids.has(op.id)) for (const t of tools) if (t.name === who) for (const src of expressions(t.steps).map((e) => e.source).concat(Object.values(isObject(t.give) ? t.give : {}).filter((x): x is string => typeof x === "string"))) {
        const step = list<Step & { call?: string }>(t.steps).find((x) => x.call && resolve(x.call).op?.id === op.id); if (!step) continue;
        try { for (const q of paths(src)) if (q[0] === "steps" && q[1] === step.id) { const names = q.slice(2).filter((x) => x !== "*" && !/^\d+$/.test(x)); if (!shapeAt(op.result, names).missing && shapeAt(cut.result, names).missing) say(spot, "stop", `"${t.name}" reads ${names.join(".")}, which is left out here`); } } catch { /* said where it stands */ }
      } }
    }
    // Read only here, but not in what the platform is asked for.
    if (p.access.all === "read" && did.length) for (const w of rights(found.name, did, all).wide) if (w.says.includes("only reads")) say([...at, "all"], "note", w.says, [], { step: "connect" });
  }
  // ---- a question that comes up with nobody there: somebody has to be named for it
  if (lone && rules && sound(["approvals"]) && sound(["rules"]) && !approvalsOf(b).standIn) {
    const mine = !rules.approver || rules.approver === "person", itself = starts.some((s) => LONE[s.on]), books = (rules.books ?? []).flatMap((n) => (typeof n === "string" ? options.book?.(n)?.book?.rules ?? [] : []));
    const asked: string[] = [], maybe: string[] = [], person = (w: unknown): boolean => w === "person" || (Array.isArray(w) && w.some(person));
    /** Whether a rule watches this call. */
    const over = (r: (typeof books)[number], op: Operation) => [r.on].flat().some((x) => x === op.effect || (x === "write" && op.effect !== "read") || (typeof x === "string" && x.includes(".") && (matches(x, op.id) || x === `${platformOf(op.id)}.${op.record}`)));
    const asks = (name: string, tool?: Tool) => { for (const id of by.get(tool ? name : `flow ${name}`) ?? []) {
      const op = calls.get(id)!, rule = books.filter((r) => over(r, op));
      if (rule.some((r) => r.then?.do === "ask" && person(r.then.who))) { asked.push(`"${name}"`); return; }
      if (mine && may(settled, op, tool ? { tool } : {}).go === "ask") { (rule.some((r) => r.then?.do === "ask" || r.then?.do === "allow") ? maybe : asked).push(`"${name}"`); return; }
    } };
    const steps = (v: unknown): boolean => Array.isArray(v) ? v.some(steps) : isObject(v) && (("ask" in v && person(v.who)) || ("hand" in v && person(v.to)) || ("late" in v && isObject(v.late) && person(v.late.ask)) || steps(v.steps) || steps(v.together));
    if (itself) for (const t of tools) asks(t.name, t);
    for (const f of flows) if (itself || list<Start>(f.starts).some((s) => LONE[s.on])) { if (steps(f.steps)) asked.push(`"${f.id}"`); else asks(f.id); }
    const all = [...new Set(asked.length ? asked : maybe)];
    if (all.length) say(["approvals", "standIn"], "note", `it also starts ${LONE[lone.on]}, with nobody there, and ${all.slice(0, 3).join(", ").replace(/, ([^,]+)$/, " and $1")}${all.length > 3 ? ` and ${all.length - 3} more` : ""} ${all.length > 1 ? "ask" : "asks"} for a yes${asked.length ? "" : " where no rule says otherwise"}. Nobody is named who may say it then, so it would not be done. Name one under approvals, e.g. standIn: name@company.example. When you try it, you answer for them`, [], { step: "rules", open: "approver" });
  }
  // ---- a question nobody answers, and the hours in which it sends nothing by itself
  if (sound(["approvals"])) {
    const a = approvalsOf(b);
    if (a.nobody === "stand-in" && !a.standIn) say(["approvals", "nobody"], "stop", "a question nobody answers goes to the stand-in, and nobody stands in; name somebody, or let it end", [put(["approvals", "nobody"], "stop", "Let it end")]);
    if (a.nobody === "owner" && !b.watch) say(["approvals", "nobody"], "stop", "a question nobody answers is told to whoever answers for it, and nobody is named under watch; name somebody, or let it end", [put(["approvals", "nobody"], "stop", "Let it end")]);
  }
  if (sound(["work"])) {
    const rows = quietOf(b), zone = starts.find((s) => "zone" in s && s.zone) as { zone?: string } | undefined, no = rows.findIndex((q) => q.zone !== undefined && !isZone(q.zone)), at: Path = ["work", "quiet"];
    if (no >= 0) say([...at, no, "zone"], "stop", `"${rows[no]!.zone}" is not a time zone; write it as Europe/London`);
    else if (rows.length && (!zone?.zone || isZone(zone.zone))) {
      if (lone && quietEnd(rows, zone?.zone ?? "UTC", Date.UTC(2026, 0, 5)) === "never") say(at, "stop", "its quiet hours never end, so nothing it does by itself would ever be sent");
      else if (!lone) say(at, "note", "nothing starts without somebody there, and what somebody asks for goes at once, so its quiet hours change nothing");
      else if (!zone?.zone && rows.some((q) => !q.zone)) say(at, "note", "its quiet hours have no time zone, so they are on UTC, an hour off London in summer");
    }
  }
  if (rules?.runs === "approver" && (rules.approver === undefined || rules.approver === "person") && !rules.books?.length) say(["rules", "runs"], "note", "nobody but the one who asks says yes, so this changes nothing", [put(["rules", "runs"], null, "Take it out")]);

  // ---- what its rules need to be held: a rule that reads from a call it does not have stops everything the rule is about
  if (options.book && !out.some((p) => p.at.startsWith("rules.books") && p.level === "stop")) for (const [i, n] of (Array.isArray(rules?.books) ? rules!.books! : []).entries()) {
    const file = options.book(n), at: Path = ["rules", "books", i];
    if (!file?.book) continue;
    const mine = [...new Map([...calls.values(), ...platforms.flatMap((p) => (b.reach?.length && home.has(p.alias ?? p.id) ? shelf.calls(p.id).filter(reached) : []))].map((o) => [o.id, o])).values()];
    const places: Place[] = [...mine.map((o) => ({ call: o.id, platform: platformOf(o.id), record: o.record, effect: o.effect })), ...tools.map((t) => ({ tool: t.name })), { answer: true }, { start: true }];
    for (const x of needs([file.book], places)) {
      const { use, op, head } = resolve(x.call), line = file.line(x.at), where = `rules/${n}.yaml${line === undefined ? "" : `:${line}`}, ${x.rule}`;
      if (op && use && (calls.has(op.id) || reached(op))) continue;
      const lack = !op ? `there is no call "${x.call}"` : !use ? `it does not work in "${head}"` : `it has no call "${x.call}"`, near2 = op ? [] : near(x.call, x.first ? undefined : ["read"]);
      say(at, "stop", `${lack}, and ${x.why} (${where}); ${x.first ? "whatever the rule is about would always be stopped" : "the rule would stop whatever it is about"}${near2.length ? `; nearest: ${near2.join(", ")}` : ""}`, op && use && !x.first ? [put(["reach"], [...list(b.reach), { platform: use.alias ?? use.id, effects: [op.effect], only: [x.call] }], `Let it make ${x.call}`)] : [], { step: "rules" });
    }
  }

  // ---- what every platform is for
  for (const [i, p] of platforms.entries()) {
    const name = p.alias ?? p.id, found = home.get(name);
    if (!found) continue;
    if ((tools.length || flows.length || b.reach?.length) && !used.has(name)) say(["platforms", i], "note", `nothing it does works in ${found.name}`, [put(["platforms", i], null, `Remove ${found.name}`)]);
    const mine = [...calls.values()].filter((op) => platformOf(op.id) === p.id);
    if (Array.isArray(p.scopes) && !b.reach?.some((r) => r.platform === name)) {
      const spare = p.scopes.filter((s) => !mine.some((op) => op.scopes?.includes(s)) && !/^(openid|profile|email|offline_access|refresh_token)$/.test(s));
      if (spare.length && mine.length && mine.every((op) => op.scopes?.length)) say(["platforms", i, "scopes"], "note", `asks for ${either(spare)}, which nothing it does needs`, [put(["platforms", i, "scopes"], p.scopes.filter((s) => !spare.includes(s)), "Ask for less")]);
    }
    // The order things must happen in. Said where nothing here sees to the earlier part.
    for (const h of shelf.facts(p.id)?.holds ?? []) if ("after" in h) for (const op of mine) {
      if (op.effect === "read" || !concerns(h, op)) continue;
      // "Space lookup" and "Page read" ask for a read of that record. What is only being made has nothing to read yet.
      const what = h.after.replace(/\s+(lookup|read)$/i, ""), looks = what !== h.after, first = what.toLowerCase().replace(/[^a-z]/g, ""), told = singles(what);
      if (looks && op.effect !== "change" && singles(op.record).join() === told.join()) continue;
      if ([...calls.values()].some((o) => o !== op && platformOf(o.id) === p.id && (!looks || o.effect === "read") && ((looks && singles(o.record).every((w) => told.includes(w))) || matches(h.after, o.id) || o.record.toLowerCase().replace(/[^a-z]/g, "").startsWith(first.replace(/s$/, "")) || o.id.replace(/[^a-z]/g, "").includes(first)))) continue;
      const maker = [...by].find(([, ids]) => ids.has(op.id))![0], ti = tools.findIndex((t) => t.name === maker);
      say(ti >= 0 ? ["tools", ti] : ["platforms", i], "note", `${op.id}: ${h.says} Nothing here does that first`, [], { from: h.from });
    }
  }
  const elsewhere = settingsRead([...tools.flatMap((t) => codeOf(t.steps)), ...flows.flatMap((f) => codeOf(f.steps))], JSON.stringify([{ ...b, settings: undefined }, ...(options.book && Array.isArray(rules?.books) ? rules!.books!.map((n) => options.book!(n)?.book ?? "") : [])]), options.read);
  for (const [name] of Object.entries(settings)) if (!usedSettings.has(name) && !elsewhere(name)) say(["settings", name], "note", "nothing uses it", [put(["settings", name], null, "Take it out")]);

  // ---- abilities
  for (const id of asked(b)) {
    const a = ABILITIES.find((x) => x.id === id);
    if (!a) continue;
    const [group, one] = id.split(".") as [string, string?];
    const path: Path = ["abilities", group, ...(group === "web" ? [one!] : group === "read" || group === "make" ? [((b.abilities as any)[group] as string[]).indexOf(one!)] : [])];
    if (!a.ready) say(path, "note", `"${a.label}" does nothing yet. ${a.how}`);
    else if (a.not?.includes(through(b) as never)) say(path, "stop", `${a.label.toLowerCase()}: not offered through ${through(b)}`, [put(["model", "through"], "anthropic", "Reach the model through Anthropic")]);
  }

  // ---- front, host, team, knowledge
  const fronts = list<{ id: string }>(b.fronts);
  if (starts.some((s) => s.on === "message") && !fronts.length && sound(["fronts"])) say(["fronts"], "stop", "it waits for messages, but there is nowhere to write to it", [put(["fronts"], [{ id: "web" }], "Use a web page")]);
  if (!isObject(b.host)) { if (sound(["host"])) say(["host"], "stop", "say where it runs", [put(["host"], { id: "docker" }, "Use Docker")]); }
  else if (/^(azure|aws|gcp)/.test(b.host.id ?? "") && !b.host.region) say(["host", "region"], "note", "no region is given, so the account's own default is used");
  for (const [i, m] of members.entries()) {
    const path: Path = ["team", "members", i, "agent"];
    if (m.agent === b.name) say(path, "stop", "an agent cannot be in its own team");
    else if (m.agent && options.agents && !options.agents.includes(m.agent)) { const c = nearest(m.agent, options.agents.filter((a) => a !== b.name), 2, 0.3); say(path, "stop", `there is no agent "${m.agent}" here${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((n) => put(path, n))); }
  }
  if (b.team && sound(["team"])) for (const f of checkTeam(b.team, b.name, options.teams)) {
    const i = f.at[0] === "members" ? members.findIndex((m) => m.agent === f.at[1]) : -1, path: Path = ["team", ...(i >= 0 ? ["members", i] : f.at)];
    if (!out.some((o) => o.level === "stop" && o.at.startsWith(show(path)))) say(path, f.level, f.says);
  }
  if (options.bases) for (const [i, k] of list<{ base: string; sources?: string[] }>(b.knowledge).entries()) {
    const base = options.bases.find((x) => x.name === k.base);
    if (!base) { const c = nearest(k.base ?? "", options.bases.map((x) => x.name), 2, 0.3); say(["knowledge", i, "base"], "stop", `there is no base knowledge/${k.base}${c.length ? `; nearest: ${c.join(", ")}` : `; make it with \`patchbay kb new ${k.base}\``}`, c.map((x) => put(["knowledge", i, "base"], x))); }
    else {
      for (const w of base.wrong ?? []) say(["knowledge", i, "base"], "stop", `knowledge/${k.base}/base.yaml${w.line ? `:${w.line}` : ""}  ${w.says}`);
      if (!base.wrong?.length && !base.sources.length) say(["knowledge", i, "base"], "note", `there is nothing in ${k.base} yet, so it answers nothing; put pages in it with \`patchbay kb add ${k.base} <file>\``);
      else if (base.read && base.read !== "built") say(["knowledge", i, "base"], "note", `${k.base} ${base.read === "never" ? "has not been read yet" : "has changed since it was read"}, and nothing can be tried until it is: \`patchbay kb build ${k.base}\``);
      for (const x of base.unseen?.(platforms) ?? []) if (!k.sources || k.sources.includes(x.source)) say(["knowledge", i, "base"], "note", `${k.base}: ${x.says}`);
    }
    if (base && !base.wrong?.length) for (const [n, s] of (k.sources ?? []).entries()) if (!base.sources.includes(s)) { const c = nearest(s, base.sources, 2, 0.3); say(["knowledge", i, "sources", n], "stop", `${k.base} has no source "${s}"; it has ${either(base.sources)}`, c.map((x) => put(["knowledge", i, "sources", n], x))); }
  }

  // ---- what it takes with it, and what it is held to
  takesProblems(b, say, (t) => [...(by.get(t.name) ?? [])].flatMap((id) => calls.get(id)?.effect ?? []), (id) => (calls.get(id) ?? resolve(id).op)?.effect, put);
  guardProblems(b, { calls: calls.values(), resolve: (id) => resolve(id).op, reached: (op) => calls.has(op.id) || reached(op) }, say);

  // ---- tests
  if (!tests.length) say(["tests"], "note", "there are no tests");
  const covered = new Set<string>(), testNames = new Set<string>();
  const makes = new Map(tools.map((t) => [t.name, by.get(t.name) ?? new Set<string>()]));
  const own = new Set<string>([...(b.handover ? [OWN.hand] : []), ...(b.reach?.length ? [...OWN_TOOLS.reach, ...OWN_TOOLS.plan] : []), ...(b.memory?.length ? OWN_TOOLS.memory : []), ...(b.knowledge?.length ? OWN_TOOLS.knowledge : []), ...(b.team?.how === "lead" || !b.team ? members.map((m) => teamTool(m.agent)) : []), ...(b.team?.how === "side" ? [OWN.side] : []), ...(b.team?.how === "pass" || Object.values(options.teams ?? {}).some((t) => t.how === "pass" && t.members.some((m) => m.agent === b.name)) ? [OWN.pass] : []), ...flowIds]);
  // In a test of a team the others work as well, so what they are given, call and run may be named in it.
  const crew = (b.team ? options.crew ?? [] : []).filter((x) => isObject(x) && x.name !== b.name), allFlows = [...flows, ...crew.flatMap((x) => list<Flow>(x.flows))], allTools = [...tools, ...crew.flatMap((x) => list<Tool>(x.tools))], work = crew.map((x) => JSON.stringify([x.tools, x.flows]));
  const crewUses = (name: string) => crew.some((x) => list<PlatformUse>(x.platforms).some((p) => p.id === name || p.alias === name)), crewMakes = (op: Operation) => work.some((x) => x.includes(`"call":${JSON.stringify(op.id)}`)) || crew.some((x) => !!inReach(x.reach, list<PlatformUse>(x.platforms), op));
  if (crew.length) for (const n of TAKEN) own.add(n);
  for (const [i, t] of tests.entries()) {
    const at: Path = ["tests", i];
    if (testNames.has(t.name)) say([...at, "name"], "stop", `two tests are called "${t.name}"`);
    testNames.add(t.name);
    if (!t.say?.length && t.event === undefined && ![...starts, ...flows.flatMap((f) => list<Start>(f.starts))].some((s) => ["schedule", "nothing", "condition"].includes(s.on))) say(at, "stop", 'nothing happens in it; give it something to "say" or an "event"');
    if (Array.isArray(t.then) && !t.then.length) say([...at, "then"], "stop", "it expects nothing, so it can only pass");
    for (const [key, all] of [["weather", t.weather], ["script", t.script]] as const) for (const [n, w] of (Array.isArray(all) ? (all as unknown[]) : []).entries()) if (isObject(w) && typeof w.platform === "string") {
      const use = platforms.find((p) => (p.alias ?? p.id) === w.platform), spot: Path = [...at, key, n];
      if (!use) say([...spot, "platform"], "stop", `it does not work in "${w.platform}"`, nearest(w.platform, platforms.map((p) => p.alias ?? p.id), 1, 0.3).map((x) => put([...spot, "platform"], x)));
      else if (typeof w.call === "string" && !shelf.calls(use.id).some((o) => namesOf(o, use).some((x) => matches(w.call as string, x)))) { const c = near(w.call.replaceAll("*", "")); say([...spot, "call"], "stop", `"${w.call}" matches no call${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put([...spot, "call"], x))); }
    }
    const who = isObject(t.people) ? Object.keys(t.people) : [];
    const there = (by: unknown, path: Path) => { if (typeof by === "string" && !who.includes(by)) say(path, "stop", `"${by}" is not one of its people${who.length ? `; there is ${either(who)}` : `; add them under "people"`}`, nearest(by, who, 2, 0.3).map((x) => put(path, x))); };
    for (const [n, x] of (Array.isArray(t.say) ? t.say : []).entries()) if (isObject(x)) there((x as { by?: unknown }).by, [...at, "say", n, "by"]);
    if (isObject(t.approve)) there((t.approve as { by?: unknown }).by, [...at, "approve", "by"]);
    for (const [who, actor] of [["person", t.person], ...Object.entries(isObject(t.people) ? t.people : {}).map(([k, v]) => [`people.${k}`, v])] as [string, Test["person"]][]) for (const k of Object.keys(isObject(actor?.rights) ? actor!.rights! : {})) if (!platforms.some((p) => (p.alias ?? p.id) === k)) { const place: Path = [...at, ...who.split("."), "rights", k]; say(place, "stop", `it does not work in "${k}"`, nearest(k, platforms.map((p) => p.alias ?? p.id), 1, 0.3).map((x) => rename(place, x))); }
    for (const [n, turn] of (Array.isArray(t.script) ? t.script : []).entries()) {
      if (!isObject(turn) || !("use" in turn) || typeof turn.use !== "string") continue;
      const tool = allTools.find((x) => x.name === turn.use), given = isObject(turn.with) ? turn.with : {};
      const flow = allFlows.find((f) => f.id === turn.use), does = tool ?? flow;
      if (own.has(turn.use) && !flow) {
        if (turn.use === "make_call" && typeof given.call === "string") { const r = resolve(given.call); if (r.op) calls.set(r.op.id, r.op); }
        continue;
      }
      if (!does) { const c = nearest(turn.use, [...tools.map((x) => x.name), ...own], 2, 0.3); say([...at, "script", n, "use"], "stop", `there is no tool "${turn.use}"${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put([...at, "script", n, "use"], x))); continue; }
      const called = tool?.name ?? flow!.id;
      covered.add(called);
      const mine = isObject(does.input) ? does.input : {};
      for (const k of Object.keys(given)) if (!mine[k]) say([...at, "script", n, "with", k], "stop", `"${called}" has no input "${k}"${Object.keys(mine).length ? `; it has ${either(Object.keys(mine))}` : ""}`, nearest(k, Object.keys(mine), 1, 0.4).map((x) => rename([...at, "script", n, "with", k], x)));
      for (const [k, f] of Object.entries(mine)) if (isObject(f) && f.required && given[k] === undefined) say([...at, "script", n, "with", k], "stop", `"${called}" needs "${k}"`);
        // Held as the tool holds what a model gives it. What is worked out while the test runs cannot be known here.
        else if (isObject(f) && typeof f.type === "string" && given[k] !== undefined && expressions(given[k]).length === 0) {
          const place: Path = [...at, "script", n, "with", k], bad = fitted({ [k]: f as unknown as Field }, { [k]: given[k] }).wrong[0], word = f.type === "yes/no" ? { yes: true, no: false }[String(given[k]).toLowerCase()] : undefined;
          if (bad && sound(place)) say(place, "stop", `for "${called}", ${bad}`, word === undefined ? [] : [put(place, word)]);
        }
    }
    for (const [n, e] of (Array.isArray(t.then) ? t.then : []).entries()) {
      if (!isObject(e)) continue;
      const ep: Path = [...at, "then", n];
      const id = "calls" in e ? e.calls : "never" in e ? e.never : "refused" in e ? e.refused : undefined;
      if (typeof id === "string") {
        const key = "calls" in e ? "calls" : "never" in e ? "never" : "refused";
        if (names.has(id)) { covered.add(id); continue; }
        if (own.has(id) || (key === "never" && isPattern(id) && id.includes("*"))) continue;
        const r = resolve(id);
        if (!r.op) { const mine = nearest(id, [...calls.keys(), ...names], 2, 0.4), c = mine.length ? mine : near(id); say([...ep, key], "stop", `there is no call "${id}"${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((x) => put([...ep, key], x))); continue; }
        if (key === "calls" && ![...by].some(([, ids]) => ids.has(r.op!.id)) && !reached(r.op) && !crewMakes(r.op)) { const c = nearest(id, [...by.values()].flatMap((s) => [...s]), 2, 0.3); say([...ep, key], "stop", `nothing it does makes "${id}"${c.length ? `; nearest that something does: ${c.join(", ")}` : ""}`, c.map((x) => put([...ep, key], x))); }
        for (const [name, ids] of makes) if (ids.has(r.op.id)) covered.add(name);
        if ("calls" in e && isObject(e.with)) for (const m of misfits(r.op, e.with, (v) => typeof v === "string" && reading(v).kind !== "text")) if (m.why === "unknown" && !m.maybe && m.at.length === 1) say([...ep, "with", ...m.at], "stop", `${id}: ${m.says}`, nearest(m.got!, m.among ?? [], 1).map((x) => rename([...ep, "with", ...m.at], x)));
      }
      if ("record" in e && typeof e.record === "string") record(e.record.split(" ")[0]!, [...ep, "record"], isObject(e.is) ? Object.keys(e.is) : [], [...ep, "is"], (n) => e.record.replace(e.record.split(" ")[0]!, n));
      if ("run" in e && typeof e.run === "string") {
        const flow = allFlows.find((f) => f.id === e.run);
        if (!flow) say([...ep, "run"], "stop", `there is no flow "${e.run}"`, nearest(e.run, flowIds, 2, 0.4).map((x) => put([...ep, "run"], x))); else { covered.add(flow.id); stepOf([flow], e.at, [...ep, "at"]); }
      }
      if ("answer" in e && t.script && !t.script.some((s) => isObject(s) && "say" in s && typeof s.say === "string")) say([...ep, "answer"], "stop", "the script never says anything, so there is no answer to look at");
    }
    if (Array.isArray(t.later) && !allFlows.length && !b.handover && !b.watch && !starts.some((s) => ["schedule", "nothing", "condition"].includes(s.on))) say([...at, "later"], "stop", "it has no flows, starts by no clock and hands nothing over, so nothing happens later");
    else for (const [n, l] of (Array.isArray(t.later) ? t.later : []).entries()) {
      const spot: Path = [...at, "later", n];
      if (!isObject(l)) continue;
      if ("by" in l) there(l.by, [...spot, "by"]);
      if ("answers" in l) stepOf(allFlows, l.answers, [...spot, "answers"], isObject(l.form) ? l.form : undefined);
      const dates = allFlows.flatMap((f) => Object.keys(isObject(f.dates) ? f.dates : {}));
      if ("moves" in l && typeof l.moves === "string" && !dates.includes(l.moves)) say([...spot, "moves"], "stop", `no flow has a date called "${l.moves}"`, nearest(l.moves, dates, 2, 0.4).map((x) => put([...spot, "moves"], x)));
      if ("event" in l && typeof l.event === "string" && !crewUses(l.event.split(".")[0]!) && !platforms.some((p) => l.event.startsWith(`${p.id}.`) || (p.alias && l.event.startsWith(`${p.alias}.`)))) say([...spot, "event"], "stop", `"${l.event}" should be one of its platforms and an event, such as docusign.envelope-completed`);
    }
    for (const [key, records] of Object.entries(isObject(t.given) ? t.given : {})) if (Array.isArray(records)) record(key, [...at, "given", key], [...new Set(records.flatMap((x) => (isObject(x) ? Object.keys(x) : [])))], [...at, "given", key], undefined);
  }
  if (tests.length) for (const [i, t] of tools.entries()) if (!covered.has(t.name) && typeof t.name === "string") say(["tools", i], "note", `no test uses "${t.name}"`, [], { step: "try" });
  if (tests.length) for (const [i, f] of flows.entries()) if (typeof f.id === "string" && !covered.has(f.id)) say(["flows", i], "note", `no test uses "${f.id}"; a test starts it with { use: ${f.id} } in its script, as the model would, or with the event or the time it starts by itself, and goes on with "later"`, [], { step: "try" });

  return { problems: out.sort((x, y) => Number(x.level === "note") - Number(y.level === "note")), calls, by, effects, reach, open };

  /** A flow's step named in a test, and what is filled in there. */
  function stepOf(among: Flow[], id: unknown, path: Path, form?: Record<string, unknown>) {
    if (typeof id !== "string") return;
    const all = among.flatMap((f) => (Array.isArray(f.steps) ? inSteps(f.steps) : [])), s = all.find((x) => x.id === id);
    // Taking a step back, or what is done when a date moves, may need a yes of its own, asked under the name of its call.
    if (!s && all.some((x) => [...list<Step>(x.undo), ...list<Step>(x.moved)].some((u) => isObject(u) && u.id === id))) return;
    if (!s) return say(path, "stop", `there is no step "${id}" in ${among.length === 1 ? `"${among[0]!.id}"` : "its flows"}`, nearest(id, all.map((x) => x.id), 2, 0.4).map((x) => put(path, x)));
    const takes = ("ask" in s || "hand" in s) && isObject(s.form) ? s.form : {};
    for (const k of Object.keys(form ?? {})) if (!Object.hasOwn(takes, k)) say([...path.slice(0, -1), "form", k], "stop", `"${id}" does not ask for "${k}"${Object.keys(takes).length ? `; it asks for ${either(Object.keys(takes))}` : ""}`, nearest(k, Object.keys(takes), 1, 0.4).map((x) => rename([...path.slice(0, -1), "form", k], x)));
  }
  /** A kind of record named in a test, and the fields named with it. */
  function record(name: string, path: Path, fields: string[], at: Path, whole?: (n: string) => string) {
    const [head, ...rest] = name.split("."), kind = rest.join(".");
    const use = platforms.find((p) => (p.alias ?? p.id) === head) ?? platforms.find((p) => p.id === head);
    if (!use && (b.team ? options.crew ?? [] : []).some((x) => list<PlatformUse>(x?.platforms).some((p) => p.id === head || p.alias === head))) return;
    if (!use || !home.has(use.alias ?? use.id)) { const c = nearest(head!, home.keys(), 1, 0.3); return say(path, "stop", `it does not work in "${head}"; write a record as platform.Record, e.g. ${[...home.keys()][0] ?? "xero"}.Invoice`, c.map((n) => (whole ? put(path, whole(`${n}.${kind}`)) : rename(path, `${n}.${kind}`)))); }
    const title = home.get(use.alias ?? use.id)!.name, { known, all } = recordsOf(use.id);
    const found = known.get(kind);
    if (!found) {
      if (ADDED.test(kind) || theirTable(use.id, kind)) return;
      if (all().some((r) => r.toLowerCase().replace(/[^a-z\d]/g, "") === kind.toLowerCase().replace(/[^a-z\d]/g, ""))) return;
      const c = nearest(kind, [...known.names(), ...all()], 3, 0.35);
      return say(path, "stop", `${title} has no "${kind}" records${c.length ? `; nearest: ${c.join(", ")}` : ""}`, c.map((n) => (whole ? put(path, whole(`${head}.${n}`)) : rename(path, `${head}.${n}`))));
    }
    if (found.open || !Object.keys(found.fields).length) return;
    const less = fields.some((f) => !Object.hasOwn(found.fields, f)) && !Object.values(found.fields).some((s) => s.more), full = less ? fullOf(use.id, found) : undefined; if (less && !full) return;
    for (const f of fields) if (full && !Object.hasOwn(full, f) && !ADDED.test(f)) { const c = nearest(f, Object.keys(full), 3, 0.4); say([...at, f], "stop", `${title}'s ${found.name} has no "${f}"${c.length ? `; nearest: ${c.join(", ")}` : ""}`, whole ? c.map((n) => rename([...at, f], n)) : []); }
  }
  /** A table or view of the customer's own, which only a statement reaches: any name where a call takes one, and elsewhere a name that a query of the agent reads. */
  function theirTable(id: string, name: string): boolean {
    const own = [...calls.values()].filter((op) => platformOf(op.id) === id);
    if (own.some((op) => [...op.params.map((p) => p.name), ...Object.keys(op.body?.fields ?? {})].some((n) => /^(sql|statement)$/i.test(n)))) return true;
    return own.length > 0 && new RegExp(`\\b(from|join|into|update)\\s+[\\w.\\\\\"\`-]*${name.replace(/[^\w]/g, "\\$&")}\\b`, "i").test(JSON.stringify([b.tools, b.flows]));
  }
  /** Every field of a record that any call of the platform tells of, and not only the agent's own. Nothing where some of them are the customer's own. */
  function fullOf(id: string, kind: Kind): Record<string, unknown> | undefined {
    const at = kind.key.split("@")[0]!, among = kindsOf(id, shelf.calls(id).filter((o) => one(o.record) === at).slice(0, 60).flatMap((o) => shelf.get(o.id) ?? [])), all = [...among.all.values()].filter((k) => k.key.split("@")[0] === at);
    const fields = Object.assign({}, kind.fields, ...all.map((k) => k.fields)) as Record<string, Shape>;
    return Object.keys(fields).length < 4 || all.some((k) => k.open) || Object.values(fields).some((s) => s.more) ? undefined : fields;
  }
  /** Records the agent's own calls speak of, in full, and the names of the rest. */
  function recordsOf(id: string) {
    let had = kinds.get(id);
    if (!had) { let names: string[] | undefined; kinds.set(id, (had = { known: kindsOf(id, [...calls.values()].filter((op) => platformOf(op.id) === id)), all: () => (names ??= [...new Set(shelf.calls(id).map((o) => o.record))]) })); }
    return had;
  }
}
/** Words for a page in what a call takes or gives. */
const PAGED = /^(next_?)?(page_?)?(token|cursor)$|^(page|page_?(number|no|index|key|info)|bookmark|marker|offset|skip|start_?at|starting_?(after|token)|(start|end|after|next)_?cursor|after|next_?(page|link|marker|url)|continuation_?token|continue|is_?last|has_?(more|next_?page)|pagination|paging|\$skip(token)?)$/i;
/** Every step of a flow, those inside others with them, whatever shape it is in. */
const inSteps = (all: FlowStep[]): FlowStep[] => all.filter(isObject).flatMap((s) => [s as FlowStep, ...inSteps([...("together" in s && Array.isArray(s.together) ? (s.together as FlowStep[][]).flat() : []), ...("steps" in s && Array.isArray(s.steps) ? s.steps as FlowStep[] : [])])]);
const index = (x: string) => (/^\d+$/.test(x) ? Number(x) : x);
const some = (names: string[]) => (names.length <= 8 ? names.join(", ") : `${names.slice(0, 8).join(", ")} and ${names.length - 8} more`);
export const words = (name: string) => { const w = name.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim(); return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(); };
const inputName = (name: string) => name.replace(/([a-z\d])([A-Z])/g, "$1_$2").replace(/[^A-Za-z\d]+/g, "_").toLowerCase().replace(/^_+|_+$/g, "");
const merge = (a: any, b: any): unknown => (isObject(a) && isObject(b) ? Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, k in a && k in b ? merge(a[k], b[k]) : (a[k] ?? b[k])])) : b);
const valueAt = (v: unknown, at: Path) => at.reduce<any>((n, k) => n?.[k], v);
const POINTS = /(_id|Id|ID|^id|Key|Ref|_ref)$/;
const shapeOf = (op: Operation, name: string): Shape | undefined => { const p = op.params.find((x) => x.name === name); return p ? { ...paramShape(p), ...(p.note ? { note: p.note } : {}) } : op.body?.fields?.[name]; };
const typeName = (s?: Shape): Field["type"] => (s?.choices ? "text" : s?.type === "number" ? "number" : s?.type === "integer" ? "whole" : s?.type === "boolean" ? "yes/no" : s?.type === "array" ? "list" : s?.format === "date" || s?.format === "date-time" ? "date" : "text");
export const fieldShape = (t: string): Shape => (t === "number" ? { type: "number" } : t === "whole" ? { type: "integer" } : t === "yes/no" ? { type: "boolean" } : t === "date" ? { type: "string", format: "date" } : t === "list" ? { type: "array", items: { type: "string" } } : { type: "string" });
function wantAt(op: Operation, at: string[]): Shape | undefined {
  const p = op.params.find((x) => x.name === at[0]);
  if (p && at.length === 1) return paramShape(p);
  return shapeAt(op.body, (at[0] === "body" && !op.body?.fields?.body ? at.slice(1) : at).map((x) => (/^\d+$/.test(x) ? "*" : x))).shape;
}
const kindName = (s: Shape) => (s.format === "date" || s.format === "date-time" ? "a date" : { string: "text", number: "a number", integer: "a whole number", boolean: "yes or no", object: "a set of fields", array: "a list", any: "anything" }[s.type]);
function suits(got: Shape, want: Shape): boolean {
  if (got.type === "any" || want.type === "any" || got.type === want.type) return !(want.format === "date" && got.type === "string" && got.format !== undefined && !/date/.test(got.format));
  if (want.type === "string") return got.type !== "object" && got.type !== "array";
  if (want.type === "number") return got.type === "integer";
  if (want.type === "integer") return got.type === "number";
  // One value where a list may go is taken as a list of one in an address; a list where one goes is not.
  return want.type === "array" && got.type !== "object";
}
/** Every value in what is given, with its place. */
function leaves(v: unknown, at: string[] = []): [string[], unknown][] {
  if (Array.isArray(v)) return v.flatMap((x, i) => leaves(x, [...at, String(i)]));
  if (isObject(v)) return Object.entries(v).flatMap(([k, x]) => leaves(x, [...at, k]));
  return [[at, v]];
}
/** Names a rule reads, the first part of each. */
function namesIn(n: Node, inside = false): string[] {
  if (n.k === "name") return inside ? [] : [n.name];
  const lists = new Set(["any", "every", "count", "sum"]);
  return Object.entries(n).flatMap(([k, v]) => (k === "named" ? Object.values(v as Record<string, Node>) : Array.isArray(v) ? v : [v]).flatMap((x, i) => (isObject(x) && typeof x.k === "string" ? namesIn(x as unknown as Node, inside || (n.k === "filter" && k === "test") || (n.k === "call" && lists.has(n.fn) && i > 0)) : [])));
}
/** Every name of a field in a shape, at any depth. */
function fieldNames(s: Shape | undefined, deep = 5): string[] { return !s || deep < 0 ? [] : [...Object.entries(s.fields ?? {}).flatMap(([k, f]) => [k, ...fieldNames(f, deep - 1)]), ...fieldNames(s.items, deep - 1), ...fieldNames(s.other, deep - 1)]; }
/** Where a field named by a rule is in what is given, or would go. */
function locate(given: Record<string, unknown>, name: string, body: Shape | undefined): Path {
  const names = name.split("."), bare = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, "");
  const hit = leaves(given).map(([at]) => at).find((at) => at.some((_, i) => names.every((n, k) => bare(at.filter((x) => !/^\d+$/.test(x))[i + k] ?? "") === bare(n))));
  if (hit) { const last = hit.findLastIndex((x) => bare(x) === bare(names.at(-1)!)); return hit.slice(0, last + 1).map(index); }
  // Inside the one list or group the call takes, where that is where the field belongs.
  const wrapper = Object.entries(body?.fields ?? {}).find(([k, s]) => Object.hasOwn(given, k) && Object.keys((s.items ?? s).fields ?? {}).some((f) => bare(f) === bare(names[0]!)));
  return wrapper ? [wrapper[0], ...(wrapper[1].type === "array" ? [0] : []), ...names] : names;
}
/** The words of a record's name, each as one of its kind. */
const singles = (s: string): string[] => s.toLowerCase().split(/[^a-z]+/).filter(Boolean).map((w) => w.replace(/s$/, ""));
/** The files its steps run, those inside other steps too. */
const codeOf = (steps: unknown): string[] => (Array.isArray(steps) ? steps.filter(isObject).flatMap((s) => [...(typeof s.code === "string" ? [s.code] : []), ...codeOf(s.do), ...codeOf(s.steps), ...(Array.isArray(s.together) ? s.together.flatMap(codeOf) : [])]) : []);
/** Whether a setting is read outside the steps: in a text, in a rule book, or in code and what that code brings in. */
function settingsRead(files: string[], text: string, read?: (file: string) => string | undefined): (name: string) => boolean {
  const seen = new Map<string, string>(), go = (file: string) => {
    if (seen.has(file)) return;
    const src = read?.(file) ?? ""; seen.set(file, src);
    for (const [, to] of src.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) { const at = file.split("/").slice(0, -1); for (const x of to!.split("/")) if (x === "..") at.pop(); else if (x !== ".") at.push(x); go(at.join("/")); }
  };
  files.forEach(go);
  const code = [...seen.values()].join("\n"), unsure = files.length > 0 && (!read || /\bsettings?\??\.?\[(?!\s*["'`])/.test(code));
  return (name) => unsure || new RegExp(`\\bsetting\\.${name}\\b`).test(text) || new RegExp(`\\b${name}\\b`).test(code);
}
