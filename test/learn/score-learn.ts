// How much of what the invented companies go by is found: node --import ./src/cli/strip.js test/learn/score-learn.ts "a label" [firm…]
// Read with plain patterns and no model. A rule is matched by the cases it speaks of and by what happens in them, never by its wording,
// so that a rule in other words counts and the right words with the wrong limit do not. Kept in learn/scores/learn.json, misses included.
// A reading somebody else has finished, in another folder, is scored in the same way: … "a label" --made <that folder> <reading>=<firm> …
// It is copied first, and nothing is written where it was made.
// Companies kept elsewhere: --truth <folder of <firm>.json>, --raw <folder of <firm>/> for plain patterns, --out <file> to keep the score apart.
// A run on companies nobody had seen is marked with the commit it was made on: --unseen <commit>. Such a run is never written over. All others
// are marked as made on companies already seen.
// What a reader answered once, given again to the finder as it is now: … "a label" --replay [firm…]. The finder was worked on with those answers
// open, so that is no fresh draw. What the reader was not asked then (to put right what did not hold) goes unanswered.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Catalogue } from "../../src/catalogue/index.ts";
import { begin, Learner, nobody, type Who } from "../../src/learn/index.ts";
import { judge, went } from "../../src/learn/judge.ts";
import type { Case, Found, Reading } from "../../src/learn/types.ts";

const ROOT = join(import.meta.dirname, "../.."), READ = join(ROOT, "test/learn/read"), given = process.argv.slice(2), aside = (flag: string): string | undefined => { const i = given.indexOf(flag); return i < 0 ? undefined : given.splice(i, 2)[1]; },
  TRUTH = aside("--truth") ?? join(ROOT, "test/learn/truth"), RAW = aside("--raw") ?? join(ROOT, "learn/companies"), OUT = aside("--out"), UNSEEN = aside("--unseen"), NOTE = aside("--note"), [label = "unnamed", ...rest] = given, made = rest[0] === "--made" ? rest[1] : undefined, again = rest[0] === "--replay", only = made ? rest.slice(2) : again ? rest.slice(1) : rest, AT = OUT ?? join(ROOT, "learn/scores/learn.json");
interface Told { id: string; says: string; is: string; end?: string; words?: string; speaks?: string[]; decides?: string[] }
interface Truth { firm: string; asked: string; rules: Told[]; traps: { id: string; says: string; speaks: string[] }[]; ends: Record<string, string>; odd: string[] }
type Outcome = "found" | "wrong condition" | "quoted only" | "missed";

/** The file and place the truth knows a case by. */
const placeOf = (r: Reading, c: Case, known: string[]): string => { const from = r.sources.find((x) => x.id === c.source)!, s = { nth: from.nth, file: known.find((k) => `/${from.file}`.endsWith(`/${k}`)) ?? from.file }, row = /^row (\d+)$/.exec(Object.values(c.saw ?? {})[0]?.at ?? c.endAt?.at ?? ""); return row ? `${s.file}#${+row[1]! - 2}` : s.nth !== undefined ? `${s.file}#${s.nth}` : s.file; };
const alike = (a: Set<string>, b: Set<string>) => { const both = [...a].filter((x) => b.has(x)).length; return both / (a.size + b.size - both || 1); };
const most = (l: string[]) => { const n = new Map<string, number>(); for (const x of l) n.set(x, (n.get(x) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1])[0]; };

/** The answers of one reading, each to the text it was given for. */
function replay(firm: string, l: Learner): Who {
  const { by, pieces } = JSON.parse(readFileSync(join(READ, `${firm}.json`), "utf8")) as { by: string; pieces: { part: string; source?: string; got: any }[] };
  return { by: "api", name: `${by}, given again`, send: async (a) => {
    const id = /^## (\S+)/.exec(a.text)?.[1], s = l.shelf.made().sources.find((x) => x.id === id), place = s && (s.nth !== undefined ? `${s.file}#${s.nth}` : s.file), had = pieces.find((p) => p.part === a.part && (!p.source || p.source === place));
    if (!had && a.part !== "Putting right") throw new Error(`Nobody answered ${a.part} ${place ?? ""}`); let got = had?.got ?? { again: [] };
    // A name the reader made up for what a column says is not asked for any more.
    if (a.part === "Reading calls") { const may = (a.shape as any).properties.facts.items.properties.name.enum as string[]; got = { ...got, facts: got.facts.filter((f: { name: string }) => may.includes(f.name)) }; }
    return { got, in: 0, out: 0, cost: 0 };
  } };
}

async function score(firm: string, name?: string) {
  const root = mkdtempSync(join(tmpdir(), "score-")), at = join(RAW, firm);
  try {
    mkdirSync(join(root, "agents")); if (name) cpSync(join(made!, "learn/.readings", name), join(root, "learn/.readings", name), { recursive: true });
    const l = new Learner(root, name ?? begin(root, { title: firm }).name, { catalogue: new Catalogue(join(ROOT, "catalogue")) });
    if (!name) for (const n of (readdirSync(at, { recursive: true }) as string[]).sort()) if (/\.\w+$/.test(n)) await l.add(n, new Uint8Array(readFileSync(join(at, n))));
    const r = name ? l.shelf.now() : await (again ? l.read(replay(firm, l), { yes: true }) : l.read(nobody)); if (r.state === "waiting" || r.state === "failed") throw new Error(`${name ?? firm} is not finished: ${r.state}`);
    const truth = JSON.parse(readFileSync(join(TRUTH, `${firm}.json`), "utf8")) as Truth, files = [...new Set(Object.keys(truth.ends).map((k) => k.replace(/#\d+$/, "")))], place = new Map(r.cases.map((c) => [c.id, placeOf(r, c, files)]));
    if ([...place.values()].some((p) => !truth.ends[p])) throw new Error(`a case nobody wrote: ${[...place.values()].find((p) => !truth.ends[p])}`);
    // An ending is read right where the cases that end so in truth are told apart from the others, whatever it is called.
    const called = new Map<string, string>(); for (const e of new Set(r.cases.filter((c) => !c.aside).map((c) => c.end))) called.set(e, most(r.cases.filter((c) => c.end === e && !c.aside).map((c) => truth.ends[place.get(c.id)!]!))![0]);
    const right = r.cases.filter((c) => !c.aside && called.get(c.end) === truth.ends[place.get(c.id)!]).length;
    // Where the policy says one number and people go by another, the finding asks which, and the number people go by is what is scored.
    const rules = r.found.filter((f) => f.kind === "rule" && f.tells).map((f) => {
      const other = f.ask?.choices.map((c) => c.gives.rule?.when).find((w) => w && w !== f.tells!.when), j = other ? judge(other, r.sheet!) : undefined;
      const on = r.cases.map((c) => { const t = l.tryOn(f.id, c.id); if (!j || typeof j === "string" || !t) return { p: place.get(c.id)!, t }; const is = j.on(c); return { p: place.get(c.id)!, t: is === null ? undefined : { is: is ? "applies" as const : "does not apply" as const, same: is && went(f.tells!.then, c) } }; }), knows = new Set(on.filter((x) => x.t?.is).map((x) => x.p)), speaks = new Set(on.filter((x) => x.t?.is === "applies").map((x) => x.p)), end = most(on.filter((x) => x.t?.is === "applies" && x.t.same).map((x) => truth.ends[x.p]!));
      // A question asked in every call says nothing of how the calls end, however many of them end one way.
      const went_ = on.filter((x) => x.t?.is === "applies" && x.t.same), says = f.tells!.then.end !== undefined || went_.filter((x) => truth.ends[x.p] === end?.[0]).length >= went_.length * 0.8;
      return { f, knows, speaks, end: says ? end?.[0] : undefined };
    });
    const near = (x: (typeof rules)[number], t: { speaks?: string[]; decides?: string[] }) => Math.max(...[t.speaks, t.decides].flatMap((s) => (s ? [alike(x.speaks, new Set(s.filter((p) => x.knows.has(p))))] : [])), 0);
    const used = new Set<Found>(), quoted = (t: Told, f: Found) => !!t.words && [...f.written.map((p) => p.words), ...(f.written.length ? [f.says] : [])].some((w) => new RegExp(t.words!, "i").test(w));
    const told = truth.rules.map((t) => {
      const best = t.speaks ? rules.filter((x) => x.end === t.end && x.speaks.size >= 2).map((x) => ({ x, n: near(x, t) })).sort((a, b) => b.n - a.n)[0] : undefined, line = r.found.find((f) => quoted(t, f));
      const outcome: Outcome = best && best.n >= 0.85 ? "found" : best && best.n >= 0.4 ? "wrong condition" : line ? (t.speaks ? (line.tells ? "wrong condition" : "quoted only") : "found") : "missed";
      const f = best && best.n >= 0.4 ? best.x.f : line; if (f) used.add(f); const stands = f?.stands, want = t.is === "followed" ? ["agreed", ...(t.speaks ? [] : ["written only"])] : t.is === "habit" ? ["unwritten"] : ["not followed", "disagrees", ...(t.speaks ? [] : ["written only"])];
      return { id: t.id, says: t.says, is: t.is, outcome, ...(f ? { by: f.says, stands, ...(f.tells?.when ? { when: f.tells.when } : {}) } : {}), ...(best ? { alike: +best.n.toFixed(2) } : {}), ...(f ? { stood: want.includes(stands!) } : {}), ...(f && f.stands === "unwritten" && f.ask ? { asks: true } : {}) };
    });
    // Told apart, and both kinds are listed: what is so, though no rule of the truth (a line of a paper, what staff do on the way, a rule for a narrower set
    // than the true one), and what is wrong. A narrower rule is only so where every case it speaks of ended that way, but for days the desk did otherwise.
    const kindOf = (x: (typeof rules)[number]): "a line of a paper" | "what staff do on the way" | "narrower than the true rule" | "wrong" => { const all = x.f.count!, back = x.f.tested, kept = all && all.kept + (back?.kept ?? 0), of = all && all.of + (back?.of ?? 0); if (x.f.written.length && (!all || kept >= of * 0.7)) return "a line of a paper"; if (x.f.tells!.then.step !== undefined && x.f.tells!.then.end === undefined && kept === of) return "what staff do on the way"; return x.f.tells!.then.end !== undefined && x.speaks.size > 0 && [...x.speaks].every((p) => truth.ends[p] === x.end || truth.odd.includes(p)) ? "narrower than the true rule" : "wrong"; };
    // A line of the policy that states a true rule is not made up, even where another finding fits it better.
    const extra = rules.filter((x) => !used.has(x.f)), wrong = extra.filter((x) => !truth.rules.some((t) => t.speaks && x.end === t.end && near(x, t) >= 0.85) && !truth.rules.some((t) => quoted(t, x.f))).map((x) => { const trap = truth.traps.find((t) => near(x, t) >= 0.85); return { says: x.f.says, when: x.f.tells?.when, ...(trap ? { trap: trap.id } : {}), is: trap ? "wrong" : kindOf(x) }; });
    return { firm: truth.firm, reader: r.reader.name, cases: { all: Object.keys(truth.ends).length, read: r.cases.length, endings: called.size, readRight: right, setAside: r.cases.filter((c) => c.aside).length }, told, wrong, ...(r.untaken?.length ? { untaken: r.untaken.length } : {}) };
  } finally { rmSync(root, { recursive: true, force: true }); }
}

const firms = only.length ? only : again ? readdirSync(READ).map((f) => f.replace(/\.json$/, "")).sort() : readdirSync(RAW).sort(), out = []; for (const f of firms) { const [name, firm] = f.split("="); if (made && !firm) throw new Error("Say which company each reading is of: <reading>=<firm>"); out.push(made ? await score(firm!, name) : await score(f)); }
const all = out.flatMap((o) => o.told), n = (l: typeof all, o: Outcome) => l.filter((t) => t.outcome === o).length, sum = (l: typeof all) => ({ of: l.length, found: n(l, "found"), wrongCondition: n(l, "wrong condition"), quotedOnly: n(l, "quoted only"), missed: n(l, "missed"), stoodRight: l.filter((t) => t.outcome === "found" && t.stood).length });
const result = { label, ...(UNSEEN ? { unseen: true, commit: UNSEEN } : { seen: "The finder was worked on with these companies open" }), ...(NOTE ? { note: NOTE } : {}), on: new Date().toISOString().slice(0, 10), reader: made || again ? [...new Set(out.map((o) => o.reader))].join(", ") : "plain patterns, no model", cases: { all: out.reduce((s, o) => s + o.cases.all, 0), readRight: out.reduce((s, o) => s + o.cases.readRight, 0) }, rules: sum(all), byKind: Object.fromEntries(["followed", "habit", "not followed", "other number"].map((k) => [k, sum(all.filter((t) => t.is === k))])), wronglyFound: out.reduce((s, o) => s + o.wrong.length, 0), ofThoseWrong: out.reduce((s, o) => s + o.wrong.filter((w) => w.is === "wrong").length, 0), firms: out };
const had = existsSync(AT) ? (JSON.parse(readFileSync(AT, "utf8")) as { about?: string; runs: { label: string; unseen?: boolean }[] }) : { about: undefined, runs: [] };
if (had.runs.some((x) => x.label === label && x.unseen)) throw new Error(`“${label}” was made on companies nobody had seen. It is kept as it is: use another label`);
if (label !== "try") writeFileSync(AT, `${JSON.stringify({ about: had.about ?? "How much of what invented companies really go by is found, with plain patterns and no model: test/learn/score-learn.ts.", runs: [...had.runs.filter((x) => x.label !== label), result] }, null, 1)}\n`);
for (const o of out) { console.log(`\n${o.firm}: ${o.cases.readRight} of ${o.cases.all} cases read right, ${o.cases.setAside} set aside, ${o.cases.endings} endings told apart`); for (const t of o.told) console.log(`  ${t.outcome.padEnd(16)}${t.id.padEnd(12)}${t.is.padEnd(14)}${t.stands ?? ""}${t.when ? `  [${t.when}]` : ""}${t.alike !== undefined ? ` ${t.alike}` : ""}${"asks" in t ? " (asks a person)" : ""}`); for (const w of o.wrong) console.log(`  WRONGLY FOUND   ${w.is}: ${w.says} [${w.when}]${"trap" in w ? ` trap ${w.trap}` : ""}`); }
console.log(JSON.stringify({ ...result, firms: undefined }));
