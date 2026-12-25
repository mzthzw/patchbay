// What a changed rule book would have done with calls already made. Each is judged again with what was known then: the
// same fields, the same day, the same reads. Nothing is sent and nothing is read afresh unless told to.
import { memory } from "./memory.ts";
import { openKeeper, placeOf, type Past, type RuleVerdict } from "./judge.ts";
import { placeText } from "./place.ts";
import type { Reader } from "./reader.ts";
import type { RuleBook, Who } from "./types.ts";
import type { Read } from "../runtime/ports.ts";

export interface Different {
  id: string; at: string; on: string; person: string;
  was: string; now: string;
  /** Looser: something stopped or asked about would now go ahead. */
  way: "looser" | "stricter" | "other";
  /** The rules that made the difference. */
  by: string[];
}
export interface WhatIf { looked: number; same: number; different: Different[]; /** Not enough was kept to say. */ unsure: { id: string; at: string; on: string; why: string }[] }

const RANK = { yes: 0, ask: 1, stop: 2 } as const;
const who = (w: Who): string => (Array.isArray(w) ? w.map(who).join(", then ") : w === "person" ? "the person" : "group" in w ? w.group : "table" in w ? w.table : w.call);
const word = (v: Pick<RuleVerdict, "go" | "ask" | "set" | "rulings">): string => (v.go === "stop" ? `stopped by ${rules(v, "stopped")}` : v.go === "ask" ? `asks ${v.ask?.map((a) => who(a.who)).join(" and ") || rules(v, "asked")}` : "goes ahead") + (v.go !== "stop" && v.set ? `, with ${Object.keys(v.set).join(", ")} set` : "");
const rules = (v: Pick<RuleVerdict, "rulings">, o: string) => [...new Set(v.rulings.filter((r) => r.outcome === o).map((r) => r.rule))].join(", ");

export async function whatIf(past: readonly Past[], now: RuleBook[], uses: { /** The books as they were. Absent: what was decided then is taken as it stands. */ was?: RuleBook[]; read?: Read; reader?: Reader } = {}): Promise<WhatIf> {
  const calls = [...past].sort((a, b) => a.at.localeCompare(b.at)), out: WhatIf = { looked: calls.length, same: 0, different: [], unsure: [] };
  let clock = 0, missing: string[] = [], one: Past | undefined;
  // A sentence was read once; its answer stands for the same sentence. A new one was read by nobody.
  const reader: Reader = async (ask) => {
    const known = ask.rules.map((r) => ({ r, got: one!.readings.find((x) => x.rule === r.id && says.get(r.id) !== false) })), fresh = known.filter((k) => !k.got).map((k) => k.r);
    const more = fresh.length && uses.reader ? await uses.reader({ ...ask, rules: fresh }) : [];
    return known.map(({ r, got }) => (got ? { rule: r.id, found: got.found as "kept", why: "as it was read then" } : more.find((x) => x.rule === r.id) ?? (missing.push(`${r.id} is only a sentence, and nobody read this against it`), { rule: r.id, found: "unsure" as const, why: "not read" })));
  };
  const says = new Map<string, boolean>();
  for (const b of now) for (const r of b.rules) { const old = uses.was?.flatMap((x) => x.rules).find((x) => x.id === r.id); if (old) says.set(r.id, old.says === r.says); }
  const read: Read = async (call, given, as, options) => { if (uses.read) return uses.read(call, given, as, options); missing.push(`${call} was not read then`); throw new Error("this was not read at the time"); };
  const open = (books: RuleBook[]) => openKeeper(books, { store: memory(() => clock), read, reader });
  const next = open(now), before = uses.was ? open(uses.was) : undefined;
  for (const p of calls) {
    one = p; clock = Date.parse(p.at);
    const moment = { on: p.on, fields: p.fields, person: p.person, agent: p.agent, conversation: p.conversation, today: p.today, before: p.before, ...(p.sofar ? { sofar: p.sofar } : {}), now: clock, known: p.read, ...(p.setting ? { setting: p.setting } : {}), ...(p.roots ? { roots: p.roots } : {}) };
    missing = [];
    const a = before ? await before.judge(moment) : undefined;
    missing = [];
    const b = await next.judge(moment), on = placeText(placeOf(p.on));
    // Limits count what went ahead: then for the old book, and as it would have been for the new.
    if (b.go !== "stop") await next.done(moment, undefined);
    if (a && a.go !== "stop") await before!.done(moment, undefined);
    if (missing.length && b.go === "stop" && b.rulings.filter((r) => r.outcome === "stopped").every((r) => r.unclear)) { out.unsure.push({ id: p.id, at: p.at, on, why: [...new Set(missing)].join("; ") }); continue; }
    const was = a ?? { go: p.go, rulings: p.rulings, ask: undefined, set: undefined }, [x, y] = [a ? word(a) : plainWord(p), a ? word(b) : plainWord({ go: b.go, rulings: b.rulings })];
    if (x === y) { out.same++; continue; }
    const key = (r: { rule: string; outcome: string }) => `${r.rule} ${r.outcome}`, old = new Set(was.rulings.map(key)), fresh = new Set(b.rulings.map(key));
    const by = [...new Set([...b.rulings.filter((r) => !old.has(key(r))), ...was.rulings.filter((r) => !fresh.has(key(r)))].map((r) => r.rule))];
    out.different.push({ id: p.id, at: p.at, on, person: p.person.name || p.person.id, was: x, now: y, way: RANK[b.go] < RANK[was.go] ? "looser" : RANK[b.go] > RANK[was.go] ? "stricter" : "other", by });
  }
  return out;
}
/** Without the old book, who was asked is not known, only by which rule. */
const plainWord = (v: Pick<Past, "go" | "rulings">): string => (v.go === "stop" ? `stopped by ${rules(v, "stopped")}` : v.go === "ask" ? `asks, by ${rules(v, "asked")}` : "goes ahead");
