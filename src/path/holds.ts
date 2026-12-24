// Whether a condition holds, as far as what is known goes: undefined where it cannot be told.
import { dotted, parse, type Node } from "../rules/language.ts";
import { paths } from "../runtime/values.ts";

const read = new Map<string, Node | null>(), named = new Map<string, string[][]>();
const keep = <T>(m: Map<string, T>, k: string, v: T): T => { if (m.size > 4000) m.clear(); m.set(k, v); return v; };
function tree(source: string): Node | null { const had = read.get(source); if (had !== undefined) return had; let n: Node | null = null; try { n = parse(source); } catch { /* the checker says so */ } return keep(read, source, n); }
/** The names a value uses, read once for each. */
export function uses(source: string): string[][] { const had = named.get(source); if (had) return had; let all: string[][] = []; try { all = paths(source); } catch { all = [...source.matchAll(/\b(\w+(?:\.\w+)+)/g)].map((m) => m[1]!.split(".")); } return keep(named, source, all); }

type Value = string | number | boolean | null | undefined;
/** `given`: values by name. "input.amount" is found as `amount`. */
export function holdsHere(source: string | undefined, given: Record<string, unknown>): boolean | undefined {
  const n = source ? tree(source) : null; if (!n) return undefined;
  const value = (x: Node): Value => {
    if (x.k === "lit") return x.v; if (x.k === "money") return x.amount; if (x.k === "date") return x.v; if (x.k === "word") return x.word; if (x.k === "neg") { const v = value(x.of); return typeof v === "number" ? -v : undefined; }
    const at = dotted(x); if (!at) return undefined; let v: unknown = given; for (const k of at[0] === "input" ? at.slice(1) : at) v = v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
    return typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? v : undefined;
  };
  const test = (x: Node): boolean | undefined => {
    if (x.k === "and" || x.k === "or") { const a = test(x.a), b = test(x.b), end = x.k === "or"; return a === end || b === end ? end : a === undefined || b === undefined ? undefined : !end; }
    if (x.k === "not") { const a = test(x.of); return a === undefined ? undefined : !a; }
    if (x.k === "cmp") { const a = value(x.a), b = value(x.b); if (a === undefined || b === undefined || a === null || b === null) return undefined; switch (x.op) { case "==": return a === b; case "!=": return a !== b; case "<": return a < b; case "<=": return a <= b; case ">": return a > b; case ">=": return a >= b; case "contains": return String(a).includes(String(b)); default: return undefined; } }
    const v = value(x); return typeof v === "boolean" ? v : undefined;
  };
  return test(n);
}
