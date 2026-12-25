// Rules that nobody wrote down, worked out from cases that went differently. For each way a case can end, and each step that is
// taken only sometimes, it looks for the shortest condition that tells those cases from the rest: one thing, or two, or three.
//
// With enough facts something always seems to fit. So a condition counts only where chance would hardly give it, with every
// condition that was tried counted against it, and it is then tried on cases it never saw (src/learn/prove.ts).
import { asFact, count, factsOf, shown, sized, turns, withNumber } from "./judge.ts";
import type { Case, Found, Sheet } from "./types.ts";

export interface Induced { when: string; then: { end?: string; step?: string }; /** Of the cases it holds for. */ kept: number; of: number; /** Other conditions that pick out the same cases. */ rivals: string[]; facts: string[]; /** It speaks of all that no other rule does. */ rest?: true }
interface Atom { fact: string; says: string; is: Uint8Array; /** The number it turns on. */ at?: number; /** How plain it is: less is better. */ cost: number }

/** ln of n over k. */
const lnF: number[] = [0]; const ln = (n: number): number => { for (let i = lnF.length; i <= n; i++) lnF[i] = lnF[i - 1]! + Math.log(i); return lnF[n]!; };
const choose = (n: number, k: number) => ln(n) - ln(k) - ln(n - k);
/** How likely it is to draw `hit` or more of the `all` wanted ones in `n` out of `N` by chance. */
export function chance(N: number, all: number, n: number, hit: number): number { let p = 0; for (let k = hit; k <= Math.min(n, all); k++) if (n - k <= N - all) p += Math.exp(choose(all, k) + choose(N - all, n - k) - choose(N, n)); return Math.min(1, p); }

/** The roundest number from a up to and under b, or one somebody said. */
export function round(a: number, b: number, said: number[] = []): number {
  const near = said.filter((n) => n >= a && n < b); if (near.length) return near.sort((x, y) => said.filter((n) => n === y).length - said.filter((n) => n === x).length || x - y)[0]!;
  for (const step of [1000, 500, 100, 50, 30, 25, 10, 7, 5, 1]) { const n = Math.ceil(a / step) * step; if (n >= a && n < b && n > 0) return n; } return a;
}

const key = (on: Uint8Array): string => String.fromCharCode(...on);

function atomsOf(cases: Case[], sheet: Sheet, said: Record<string, number[]>): Atom[] {
  const out: Atom[] = [], N = cases.length;
  for (const [name, f] of Object.entries(factsOf(sheet))) {
    const vs = cases.map((c) => (name === "wanted" ? c.wanted : asFact(f, c.facts[name]))), there = vs.filter((v) => v !== undefined).length; if (there < Math.max(4, N * 0.15)) continue;
    const add = (says: string, is: (v: NonNullable<typeof vs[number]>) => boolean, cost: number, at?: number) => out.push({ fact: name, says, is: Uint8Array.from(vs, (v) => (v !== undefined && is(v) ? 1 : 0)), cost, ...(at === undefined ? {} : { at }) });
    if (f.type === "yes/no") { add(name, (v) => v === true, 1); add(`not ${name}`, (v) => v === false, 1.2); continue; }
    if (f.type === "number" || f.type === "whole" || f.type === "money") {
      const unit = f.type === "money" ? ` ${vs.flatMap((v) => (typeof v === "object" ? [v.currency] : []))[0] ?? f.currency ?? "GBP"}` : "", all = [...new Set(vs.map(sized).filter((n): n is number => n !== undefined))].sort((a, b) => a - b);
      for (let i = 0; i + 1 < all.length; i++) { const at = round(all[i]!, all[i + 1]!, said[name]); add(`${name} > ${at}${unit}`, (v) => sized(v)! > at, 1, at); add(`${name} <= ${at}${unit}`, (v) => sized(v)! <= at, 1, at); }
      continue;
    }
    if (f.type === "date") continue;
    const kinds = new Map<string, number>(); for (const v of vs) if (v !== undefined) kinds.set(shown(v), (kinds.get(shown(v)) ?? 0) + 1); if (kinds.size < 2 || kinds.size > 12) continue;
    for (const [k, n] of kinds) if (n > 1) { add(`${name} == ${JSON.stringify(k)}`, (v) => shown(v) === k, 1); if (kinds.size > 2) add(`${name} != ${JSON.stringify(k)}`, (v) => shown(v) !== k, 1.4); }
    const often = [...kinds].filter(([, n]) => n > 1).map(([k]) => k); if (often.length > 2 && often.length <= 6) for (let i = 0; i < often.length; i++) for (let j = i + 1; j < often.length; j++) add(`${name} in [${JSON.stringify(often[i])}, ${JSON.stringify(often[j])}]`, (v) => shown(v) === often[i] || shown(v) === often[j], 1.5);
  }
  return out;
}

/** `said`: numbers people named for a fact, as "30 days" for days_since, which a limit is likelier to be than one between two cases. */
export function induce(all: Case[], sheet: Sheet, said: Record<string, number[]> = {}): Induced[] {
  const cases = all.filter((c) => !c.aside), N = cases.length, out: Induced[] = []; if (N < 6) return out;
  const atoms = atomsOf(cases, sheet, said), tries = Math.max(1, new Set(atoms.map((a) => key(a.is))).size), often = (pick: (c: Case) => string[]) => { const n = new Map<string, number>(); for (const c of cases) for (const k of new Set(pick(c))) n.set(k, (n.get(k) ?? 0) + 1); return [...n].filter(([, k]) => k >= 3 && k <= N * 0.92).map(([k]) => k); };
  const wants: Induced["then"][] = [...often((c) => [c.end]).map((end) => ({ end })), ...often((c) => c.did.map((d) => d.step)).filter((s) => sheet.steps.some((x) => x.id === s)).map((step) => ({ step }))];
  for (const then of wants) {
    const good = cases.map((c) => (then.end !== undefined ? c.end === then.end : c.did.some((d) => d.step === then.step))), total = good.filter(Boolean).length; let left = good.map(() => true);
    for (let round_ = 0; round_ < 3; round_++) {
      type Try = { parts: Atom[]; on: Uint8Array; n: number; hit: number; fresh: number; worth: number };
      const weigh = (parts: Atom[], on: Uint8Array): Try => { let n = 0, hit = 0, fresh = 0; for (let i = 0; i < N; i++) if (on[i]) { n++; if (good[i]) { hit++; if (left[i]) fresh++; } } const share = (hit + 0.5) / (n + 1.5); return { parts, on, n, hit, fresh, worth: n && fresh >= 2 ? Math.log(share) * n * 1.1 + fresh * 0.9 - parts.reduce((s, p) => s + p.cost, 0) * 1.1 : -Infinity }; };
      let beam = atoms.map((a) => weigh([a], a.is)).filter((t) => t.fresh >= 2).sort((a, b) => b.worth - a.worth).slice(0, 24), best: Try[] = [...beam];
      for (let deep = 2; deep <= 3 && beam.length; deep++) {
        const next = new Map<string, Try>();
        for (const t of beam) { if (t.hit === t.n) continue; for (const a of atoms) {
          if (t.parts.some((p) => p.fact === a.fact && (p.says.includes(" > ") === a.says.includes(" > ") || p.at === undefined))) continue;
          const on = new Uint8Array(N); for (let i = 0; i < N; i++) on[i] = t.on[i]! & a.is[i]!; const w = weigh([...t.parts, a], on); if (w.fresh < 2 || w.n === t.n) continue;
          const k = key(on), had = next.get(k); if (!had || had.worth < w.worth) next.set(k, w);
        } }
        beam = [...next.values()].sort((a, b) => b.worth - a.worth).slice(0, 24); best.push(...beam);
      }
      best = best.filter((t) => t.n >= 3 && t.hit / t.n >= 0.8).sort((a, b) => b.worth - a.worth); const top = best[0]; if (!top) break;
      // Every condition that could have been tried is counted against the one that fits.
      const luck = chance(N, total, top.n, top.hit) * (top.parts.length === 1 ? tries : top.parts.length === 2 ? tries * 12 : tries * 40); if (luck > 0.05) break;
      const same = key(top.on), say = (t: Try) => [...t.parts].sort((a, b) => a.cost - b.cost).map((p) => p.says).join(" and "), rivals = [...new Set(best.filter((t) => t !== top && key(t.on) === same && t.parts.length <= top.parts.length && t.parts.map((p) => p.fact).sort().join() !== top.parts.map((p) => p.fact).sort().join()).map(say))].slice(0, 3);
      out.push({ when: say(top), then, kept: top.hit, of: top.n, rivals, facts: [...new Set(top.parts.map((p) => p.fact))] });
      left = left.map((x, i) => x && !(top.on[i] && good[i])); if (left.filter((x, i) => x && good[i]).length < 3) break;
    }
  }
  return otherwise(settled(out, cases, sheet, said), cases, sheet);
}
/** What happens to all the rest. Where nearly every case that no other rule speaks of ends one way, that is the rule for them, and it stands in place of what was made out for that ending alone. */
function otherwise(rules: Induced[], cases: Case[], sheet: Sheet): Induced[] {
  const n = new Map<string, number>(); for (const c of cases) n.set(c.end, (n.get(c.end) ?? 0) + 1); const end = [...n].sort((a, b) => b[1] - a[1])[0]?.[0], firm = rules.filter((r) => r.then.end !== undefined && r.then.end !== end && r.kept / r.of >= 0.8); if (!end || !firm.length || firm.length > 6) return rules;
  const when = firm.map((r) => (/^not \w+$/.test(r.when) ? r.when.slice(4) : /^\w+$/.test(r.when) ? `not ${r.when}` : `not (${r.when})`)).join(" and "), got = count(when, { end }, cases, sheet), of = got.yes.length + got.no.length, was = rules.filter((r) => r.then.end === end), best = Math.max(0, ...was.map((r) => r.kept));
  if (of < 4 || got.yes.length / of < 0.8 || got.yes.length < best || chance(cases.length, n.get(end)!, of, got.yes.length) > 0.05) return rules;
  return [...rules.filter((r) => !was.includes(r)), { when, then: { end }, kept: got.yes.length, of, rivals: [], facts: [...new Set(firm.flatMap((r) => r.facts))], rest: true }];
}
/** One limit stands in several rules more often than several near one another do: a limit is moved to one that is there already, or that somebody named, where nothing speaks against it. */
function settled(rules: Induced[], cases: Case[], sheet: Sheet, said: Record<string, number[]>): Induced[] {
  const limits = rules.flatMap((r) => turns(r.when, sheet));
  return rules.map((r) => {
    let best = r; const first = count(r.when, r.then, cases, sheet);
    for (const [k, t] of turns(r.when, sheet).entries()) for (const n of new Set([...(said[t.fact] ?? []), ...limits.filter((l) => l.fact === t.fact).map((l) => l.value)])) {
      const now = turns(best.when, sheet)[k]!; if (n === now.value) continue; const when = withNumber(best.when, now, n), got = count(when, r.then, cases, sheet);
      if (got.no.length <= first.no.length && got.yes.length >= best.kept) best = { ...best, when, kept: got.yes.length, of: got.yes.length + got.no.length };
    }
    return best;
  });
}
/** Where a finding and an induced rule speak of the same thing. */
export const alike = (a: NonNullable<Found["tells"]>["then"], b: Induced["then"]) => (a.step !== undefined ? a.step === b.step : a.end !== undefined && [a.end].flat().includes(b.end ?? ""));
