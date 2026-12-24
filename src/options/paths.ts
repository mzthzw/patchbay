// Where a setting is kept: "answers.length", "platforms[*].as", "fronts[slack|teams].options.threads".
type Key = string | number;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** What an item of a list goes by, in the lists that hold settings. */
export const nameOf = (v: unknown): string | undefined => { if (!isObject(v)) return undefined; const n = v.alias ?? v.name ?? v.id ?? v.about ?? v.on ?? v.base; return typeof n === "string" ? n : undefined; };
interface Part { key: string; of?: string[] }
const CUT = new Map<string, Part[]>();
export function parts(at: string): Part[] {
  let got = CUT.get(at);
  if (!got) CUT.set(at, got = at.split(/\.(?![^[]*\])/).map((p) => { const m = /^([^[]+)\[(.+)\]$/.exec(p); return m ? { key: m[1]!, of: m[2]!.split("|") } : { key: p }; }));
  return got;
}

/** One place a setting stands, or would stand. `of`: which item, where there can be several. */
export interface Spot { path: Key[]; of?: string; value: unknown }
/** Every place it has in this agent. None: the agent has nothing the setting belongs to. */
export function spots(root: unknown, at: string): Spot[] {
  let now: { path: Key[]; of?: string; value: unknown }[] = [{ path: [], value: root }];
  for (const { key, of } of parts(at)) now = now.flatMap((s): Spot[] => {
    const value = isObject(s.value) ? s.value[key] : undefined, path = [...s.path, key];
    if (!of) return [{ ...s, path, value }];
    if (Array.isArray(value)) return value.flatMap((v, i): Spot[] => { const n = nameOf(v), kind = isObject(v) ? [v.id, v.on, v.about] : []; return of[0] === "*" || of.some((o) => o === n || kind.includes(o)) ? [{ path: [...path, i], of: n ?? String(i), value: v }] : []; });
    return isObject(value) && of.some((o) => o === value.id) ? [{ path, value }] : [];
  });
  return now;
}
/** The same thing with one place changed. What is not on the way there is shared with it. undefined takes the place out. */
export function placed<T>(root: T, path: Key[], value: unknown): T {
  if (!path.length) return value as T;
  const [k, ...rest] = path as [Key, ...Key[]];
  if (Array.isArray(root)) return root.map((v, i) => (i === k ? placed(v, rest, value) : v)) as T;
  const was: Record<Key, unknown> = isObject(root) ? root : {}, next = placed(was[k], rest, value), { [k]: _, ...others } = was;
  return (next === undefined ? others : { ...was, [k]: next }) as T;
}
