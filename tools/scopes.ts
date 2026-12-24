// The rights a call needs, as its description states them. Kept as alternatives, any one of which is enough; where one
// needs several rights at once they are joined with " + ". See src/catalogue/scopes.ts for how to read them.
import type { Effect } from "../src/catalogue/types.ts";
import { BOTH } from "../src/catalogue/scopes.ts";
import { stem, words } from "../src/catalogue/words.ts";
import { isObject } from "./read/kit.ts";

/** A right looks like "contacts:read", "https://…/auth/drive" or "Mail.Read", not like a word of a sentence. */
const LIKE = /^(?=.*[a-z])[\w*][\w*.:/~-]*$/i;
const together = (list: unknown[]) => [...new Set(list.map((s) => String(s).trim()).filter(Boolean))].sort().join(BOTH);

/** From a list of requirements as OpenAPI writes it: any one is enough, and all that is inside one is needed. */
export function fromSecurity(security: unknown, oauth: Set<string>): string[] {
  const out = new Set<string>();
  for (const need of Array.isArray(security) ? security : []) {
    if (!isObject(need)) continue;
    const all: unknown[] = [];
    for (const [name, list] of Object.entries(need)) if (Array.isArray(list)) all.push(...list.filter((s) => typeof s === "string" && (oauth.has(name) ? s.trim() : LIKE.test(s) && /[.:/_-]|^(read|write|admin)$/.test(s) && !/^x-/i.test(s))));
    if (all.length) out.add(together(all));
  }
  return [...out];
}

/** Keys of the vendors' own under which rights stand beside a call, the plainest kind first. */
const KEYS = [/^x-[\w.-]*(scopes?|auth-scopes)$/i, /^x-[\w.-]*(permissions?(-?required)?|acl|required-right|entitlements?)$/i, /^x-[\w.-]*(privileges?|roles?|roles-?requirements?)$/i];
const NOT = /connect-scope|scope-?(type|level|description|group)|dependent-scopes|data-security|enum-perm|securitypermission|encryption-scope|user-permission|scope-requirement|role-requirement|supports|-ms-/i;
const READ = /^(read|readonly|readbasic|view|viewer|list|get|r|ro|search)$/, WRITE = /^(write|readwrite|rw|edit|editor|modify|create|update|delete|manage|send|post|insert|w|execute|run|publish|upload|change|control)$/, BROAD = /^(admin|administrator|full|root|owner|all|everything|platform|superuser|\*)$/;
/** "people:read" and "people:manage" are two strengths of one right, so either will do. */
const oneThing = (list: string[]) => new Set(list.map(thing)).size === 1;
const ANY = /^(any|or|one)(_|\b)/i;

export function fromExtensions(op: Record<string, unknown>): string[] {
  for (const wanted of KEYS) for (const [key, value] of Object.entries(op)) {
    if (!wanted.test(key) || NOT.test(key) || !value) continue;
    const role = wanted === KEYS[2];
    const names = (v: unknown): string[] => {
      if (typeof v === "string") return role ? v.split(/\s*,\s*/) : v.split(/[\s,]+/);
      if (Array.isArray(v)) return v.flatMap((x) => (typeof x === "string" ? [x] : names(x)));
      if (!isObject(v)) return [];
      const inside = v.scopes ?? v.permissions ?? v.scope ?? v.permission ?? v.actions ?? v.enum ?? v.required ?? v.relation ?? v.name ?? v.id;
      // { "Resources": "View" }
      return inside !== undefined ? names(inside) : Object.entries(v).flatMap(([k, x]) => (typeof x === "string" && x.length < 30 && k.length < 90 ? [`${k}: ${x}`] : []));
    };
    const clean = (list: string[]) => [...new Set(list.map((s) => s.trim()).filter((s) => (role || s.includes(": ") ? /^[A-Za-z]/.test(s) && s.length < 120 : LIKE.test(s.replace(/^#/, "").replace(/[#@]/g, ":")))))];
    // [{ scopes: [a, b] }, { scopes: [c] }] and [[a, b], [c]]: any one of the outer, all of the inner.
    if (Array.isArray(value) && value.length && value.every((v) => Array.isArray(v) || (isObject(v) && Array.isArray(v.scopes ?? v.permissions)))) { const out = value.map((v) => together(clean(names(v)))).filter(Boolean); if (out.length) return [...new Set(out)]; continue; }
    const list = clean(names(value));
    if (!list.length) continue;
    const how = isObject(value) ? String(value.operator ?? value.mode ?? value.type ?? value.enforcement ?? "") : "", other = Object.entries(op).find(([k]) => /(scope|role)-requirement$/i.test(k))?.[1];
    return ANY.test(how) || ANY.test(String(other ?? "")) || (role && !/privilege/i.test(key)) || (!how && oneThing(list)) ? list : [together(list)];
  }
  return [];
}

const SAID = /\b(scopes?|permissions?)\b/i;
/** From the vendor's prose: "need the `admin:org` or `repo` scope", "Required scope: contacts:read", "<b>Scope:</b> Staffing". */
export function fromWords(text: unknown): string[] {
  if (typeof text !== "string" || !SAID.test(text)) return [];
  const s = text.slice(0, 20_000).replace(/<\/?(b|strong|em|i|p|br|li|ul|a|span)\b[^>]*>/gi, (t) => (/^<\/?(p|br|li|ul)/i.test(t) ? "\n" : "")).replace(/<\/?code>/gi, "`").replace(/\*\*|__/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  // Workday: one area by name, spaces and all.
  const area = /\bSecured By Domain:/i.test(s) ? /^\s*Scope:\s*([A-Z][^\n<]{2,80}?)\s*$/m.exec(s)?.[1] : undefined;
  if (area) return [area];
  for (const line of s.replace(/\s*\n\s*(?=(`|need|scopes?\b))/g, " ").split(/\n+|(?<=[.!?])\s+(?=[A-Z])/)) {
    if (!SAID.test(line) || line.length > 700) continue;
    const label = /\b(?:required |needed |oauth ?2?(?:\.0)? |api |token |granular |necessary )*(?:scopes?|permissions?)(?: ?\(s\))?(?: required| needed)?\s*:\s*(.+)$/i.exec(line)?.[1];
    const told = /\b(need|needs|require|requires|required|must have|must include|with|using|has|have|grant|granted)\b/i.test(line);
    const quoted = [...(label ?? line).matchAll(/[`"']([^`"'\s]{2,120})[`"']/g)].map((m) => m[1]!).filter((x) => LIKE.test(x));
    // Without quotes only what can be nothing else: a word with a colon or two dots in it, after "Scope:".
    const found = quoted.length ? (label || told ? quoted : []) : label ? label.replace(/[.;]\s*$/, "").split(/[\s,|]+/).filter((x) => LIKE.test(x) && /[a-z][:.][a-z]/i.test(x) && !/^https?:\/\/(?!.*auth)/.test(x)) : [];
    if (!found.length || found.length > 12 || /\b(no|not|without|any) (specific |special |additional )?(scopes?|permissions?)\b/i.test(line)) continue;
    const list = [...new Set(found)];
    return list.length === 1 || /\b(or|either|any of|one of)\b/i.test(label ?? line) || /\|/.test(label ?? "") ? list : [together(list)];
  }
  return [];
}

const thing = (s: string) => words(s).filter((w) => !READ.test(w) && !WRITE.test(w) && w !== "only").join(" ");
/** Vendors list "invoices" and "invoices.read" in one requirement, which by the letter asks for both. A read needs either;
 *  a write needs the one that is not only for reading. "invoices.read" beside "invoices.write" on a write stays as it is written. */
export function either(alternative: string, effect: Effect): string[] {
  const groups = new Map<string, string[]>();
  for (const p of alternative.split(BOTH)) groups.set(thing(p), [...(groups.get(thing(p)) ?? []), p]);
  let out: string[][] = [[]];
  for (const list of groups.values()) {
    const reads = list.filter((s) => { const w = words(s); return w.some((x) => READ.test(x)) && !w.some((x) => WRITE.test(x)); }), wide = list.filter((s) => !reads.includes(s));
    const plain = wide.some((s) => !words(s).some((x) => WRITE.test(x)));
    const ways = !reads.length || !wide.length ? [list] : effect === "read" ? [...reads, ...wide].map((s) => [s]) : plain ? wide.map((s) => [s]) : [list];
    out = out.flatMap((o) => ways.map((w) => [...o, ...w]));
    if (out.length > 8) return [alternative];
  }
  return out.map((o) => o.sort().join(BOTH));
}

/** Least first: for a read, rights that only read; for a write, rights that write this record before wider ones. */
export function leastFirst(stated: string[], effect: Effect, about: string): string[] {
  const scopes = [...new Set(stated.flatMap((s) => either(s, effect)))];
  if (scopes.length < 2) return scopes;
  const topic = new Set(words(about).map(stem));
  const rank = (alternative: string) => {
    const each = alternative.split(BOTH).map((s) => {
      const w = words(s.replace(/^https?:\/\/[^/]+/, "").replace(/\*/g, " all ")), last = w.at(-1) === "all" && w.length > 2 ? w.slice(0, -1) : w;
      const read = last.some((x) => READ.test(x)) && !last.some((x) => WRITE.test(x)), write = last.some((x) => WRITE.test(x)), broad = last.some((x) => BROAD.test(x));
      const fit = effect === "read" ? (read ? 0 : broad ? 3 : write ? 2 : 1) : read ? 3 : broad ? 2 : write ? 0 : 1;
      return { fit, off: last.some((x) => topic.has(stem(x))) ? 0 : 1, kept: last.filter((x) => /^(sensitive|highly|private|confidential|restricted)$/.test(x)).length, long: last.length };
    });
    const worst = (k: "fit" | "off" | "kept") => Math.max(...each.map((e) => e[k]));
    return [worst("fit"), worst("off"), worst("kept"), each.length, -Math.min(...each.map((e) => e.long)), alternative.length];
  };
  const by = new Map(scopes.map((s) => [s, rank(s)]));
  return [...scopes].sort((a, b) => { const x = by.get(a)!, y = by.get(b)!; for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i]! - y[i]!; return a < b ? -1 : 1; });
}
