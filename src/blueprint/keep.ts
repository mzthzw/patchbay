// Changing a YAML file as a careful person would: only the lines that are meant, with notes, order, layout and anchors kept.
import { Document, isAlias, isCollection, isMap, isPair, isScalar, isSeq, LineCounter, parseDocument, visit, type Alias, type Node, type Pair } from "yaml";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const nameOf = (p: Pair): string => String(isScalar(p.key) ? p.key.value : p.key);

/** Makes a document's content equal to a value. `known`: what an item of a list is known by. `said`: what a person should hear of it. */
export function settled(doc: Document, value: unknown, known: (item: unknown) => string | undefined, said: string[] = []): void {
  const was = new Map<Node, unknown>(), from = new Map<Alias, Node>();
  // What each part and each alias stood for before anything moved.
  const holders = new Map<string, Node>();
  visit(doc, { Node(_, n) {
    if (isAlias(n)) { const h = holders.get(n.source); if (h) from.set(n, h); }
    else if ((n as { anchor?: string }).anchor) holders.set((n as { anchor?: string }).anchor!, n as Node);
  } });
  // Worked out here in one go: the library looks through the whole file for each alias.
  const js = (n: unknown, keep: boolean): unknown => {
    if (keep && was.has(n as Node)) return was.get(n as Node);
    let out: unknown = null;
    if (isScalar(n)) out = n.value;
    else if (isAlias(n)) out = was.has(n) ? was.get(n) : from.has(n) ? js(from.get(n), keep) : null;
    else if (isSeq(n)) out = n.items.map((x) => js(x, keep));
    else if (isMap(n)) { const o: Record<string, unknown> = {}; for (const p of n.items) Object.defineProperty(o, nameOf(p), { value: js(p.value, keep), enumerable: true, writable: true, configurable: true }); out = o; }
    if (keep && !isScalar(n) && n) was.set(n as Node, out);
    return out;
  };
  js(doc.contents, true);
  const old = (n: unknown): unknown => (isScalar(n) ? n.value : n === null || n === undefined ? null : was.get(n as Node));
  /** What an alias stood for, written out, to stand by itself. */
  const copyOf = (a: Alias): Node => {
    const h = from.get(a), js = was.get(a); if (!h) return doc.createNode(js) as Node;
    const copy = h.clone() as Node, inner: Alias[] = [], theirs: Alias[] = [];
    visit(h, { Alias(_, x) { inner.push(x); } }); visit(copy, { Alias(_, x) { theirs.push(x); } });
    theirs.forEach((x, i) => { was.set(x, was.get(inner[i]!)); const y = from.get(inner[i]!); if (y) from.set(x, y); });
    const a1: Node[] = [], a2: Node[] = []; visit(h, { Collection(_, x) { a1.push(x as Node); } }); visit(copy, { Collection(_, x) { a2.push(x as Node); } });
    a2.forEach((x, i) => was.set(x, before.get(a1[i]!) ?? was.get(a1[i]!)));
    visit(copy, { Node(_, x) { if (!isAlias(x)) delete (x as { anchor?: string }).anchor; } });
    return copy;
  };
  // A part may be changed before an alias of it is reached, so copies are taken from how it was.
  const before = new Map<Node, unknown>(was), kept = new Map<Node, Node>();
  for (const h of new Set(from.values())) {
    const twin = h.clone() as Node, x1: Node[] = [], x2: Node[] = [];
    visit(h, { Node(_, x) { x1.push(x as Node); } }); visit(twin, { Node(_, x) { x2.push(x as Node); } });
    x2.forEach((x, i) => { if (was.has(x1[i]!)) was.set(x, was.get(x1[i]!)); if (isAlias(x) && from.has(x1[i] as Alias)) from.set(x, from.get(x1[i] as Alias)!); });
    kept.set(h, twin);
  }
  const apart = (a: Alias): Node => { const h = from.get(a); if (!h) return copyOf(a); from.set(a, kept.get(h)!); const c = copyOf(a); from.set(a, h); return c; };

  const settle = (node: Node | null | undefined, v: unknown): Node => {
    if (!node) return doc.createNode(v) as Node;
    // What has not changed is left exactly as it was written.
    if ((isCollection(node) || isAlias(node)) && equal(old(node), v)) return node;
    if (isAlias(node)) { said.push(`*${node.source} stood for what is written elsewhere too; it is written out here now, and changed only here`); return settle(apart(node), v); }
    if (isMap(node) && isObject(v)) {
      for (const pair of [...node.items]) if (!Object.hasOwn(v, nameOf(pair))) node.delete(pair.key);
      for (const [key, x] of Object.entries(v)) {
        const pair = node.items.find((p) => nameOf(p) === key) as Pair<unknown, Node | null> | undefined;
        if (pair) pair.value = settle(pair.value, x); else node.items.push(doc.createPair(key, x) as never);
      }
      return node;
    }
    if (isSeq(node) && Array.isArray(v)) {
      const items = node.items as Node[], js = items.map(old), used = new Set<number>();
      const pick = (test: (x: unknown, i: number) => boolean) => { const i = js.findIndex((x, n) => !used.has(n) && test(x, n)); if (i >= 0) used.add(i); return i; };
      // Same item first, then same name, then same position.
      const at = v.map((x) => pick((y) => equal(y, x)));
      v.forEach((x, i) => { if (at[i]! < 0 && known(x) !== undefined) at[i] = pick((y) => known(y) === known(x)); });
      v.forEach((x, i) => { if (at[i]! < 0) at[i] = pick((y, n) => n === i && typeof y === typeof x); });
      node.items = v.map((x, i) => (at[i]! >= 0 ? settle(items[at[i]!]!, x) : doc.createNode(x))) as never;
      if (node.items.length && node.flow && !items.some(isCollection) && node.items.some((x) => isCollection(x))) node.flow = false;
      return node;
    }
    if (isScalar(node) && (v === null || typeof v !== "object")) {
      if (node.value !== v) { node.value = v; delete node.source; if (typeof v === "string" && v.includes("\n")) node.type = "BLOCK_LITERAL"; }
      return node;
    }
    const fresh = doc.createNode(v) as Node; fresh.comment = node.comment ?? null; fresh.commentBefore = node.commentBefore ?? null;
    return fresh;
  };
  doc.contents = settle(doc.contents as unknown as Node, value) as never;

  // An alias that is still here goes on meaning what it meant. Where what it points to was changed or taken out, the first of them gets it written out, and the others point there.
  const now: { name: string; js: unknown; node: Node; own: boolean; uses: number }[] = [];
  visit(doc, { Node(key, n, path) {
    if (!isAlias(n)) { const name = (n as { anchor?: string }).anchor; if (name) now.unshift({ name, js: undefined, node: n as Node, own: false, uses: 0 }); return undefined; }
    const wants = was.get(n), hold = now.find((h) => equal(h.js ??= js(h.node, false), wants) && now.find((x) => x.name === h.name) === h);
    if (hold) { hold.uses++; n.source = hold.name; return undefined; }
    const copy = apart(n), taken = now.find((h) => h.name === n.source); let name = n.source;
    if (taken && !taken.uses) { delete (taken.node as { anchor?: string }).anchor; now.splice(now.indexOf(taken), 1); } else for (let i = 2; now.some((h) => h.name === name) || holders.has(name) && name !== n.source; i++) name = `${n.source}_${i}`;
    said.push(`&${n.source} was changed only where it was meant; it is written out once more for the others that use it`);
    (copy as { anchor?: string }).anchor = name; now.unshift({ name, js: wants, node: copy, own: true, uses: 0 });
    const up = path.at(-1); if (isPair(up)) (up as Pair).value = copy; else if (isCollection(up)) (up.items as unknown[])[key as number] = copy;
    return visit.SKIP;
  } });
  for (const h of now) if (h.own && !h.uses) delete (h.node as { anchor?: string }).anchor;
  if (said.length > 1) said.splice(0, said.length, ...new Set(said));
}

/** The document as text, with every line that stays the same kept as it was typed. */
export function printed(doc: Document, was: string): string {
  const plain = parseDocument(was), next = print(doc, was), then = print(plain, was), now = next.split("\n"), parts = pieces(was, then, plain), a = parts.map((p) => p.then), flat = a.flat();
  const met = matches(flat, now); if (!met) return next;
  const out: string[] = []; let i = 0, j = 0;
  for (const p of parts) {
    const at = met.slice(i, i + p.then.length); i += p.then.length;
    // A piece laid out another way than ours is kept whole or not at all; line by line where the lines pair up.
    const whole = at.every((x, k) => x >= 0 && (k === 0 || x === at[k - 1]! + 1));
    if (p.then.length !== p.old.length) { if (whole && at.length) { while (j < at[0]!) out.push(now[j++]!); out.push(...p.old); j = at.at(-1)! + 1; } continue; }
    at.forEach((x, k) => { if (x < 0) return; while (j < x) out.push(now[j++]!); out.push(p.old[k]!); j = x + 1; });
  }
  while (j < now.length) out.push(now[j++]!);
  const text = out.join("\n"), again = parseDocument(text);
  return !again.errors.length && equal(again.toJS(), doc.toJS()) ? text : next;
}

/** The text as it was typed beside the same as we would lay it out, in pieces that hold the same parts. */
function pieces(was: string, then: string, plain: Document): { old: string[]; then: string[] }[] {
  const starts = (doc: Document.Parsed | Document, text: string): number[] => {
    const lines = new LineCounter(); lines.addNewLine(0); for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) lines.addNewLine(i + 1);
    const out: number[] = [], go = (n: unknown): void => {
      if (isMap(n) && !n.flow) for (const p of n.items) { const r = (p.key as Node | null)?.range; out.push(r ? lines.linePos(r[0]).line : -1); go(p.value); }
      else if (isSeq(n) && !n.flow) for (const x of n.items) { const r = (x as Node | null)?.range; out.push(r ? lines.linePos(r[0]).line : -1); go(x); }
    };
    go(doc.contents); return out;
  };
  const o = was.split("\n"), t = then.split("\n"), a = starts(plain, was), b = starts(parseDocument(then), then), all: { old: string[]; then: string[] }[] = [];
  if (a.length !== b.length) return o.length === t.length ? [{ old: o, then: t }] : [{ old: o, then: t }];
  let x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { const p = a[i]! - 1, q = b[i]! - 1; if (p > x && q > y) { all.push({ old: o.slice(x, p), then: t.slice(y, q) }); x = p; y = q; } }
  all.push({ old: o.slice(x), then: t.slice(y) });
  return all;
}

/** For each line of `a`, the line of `b` that is the same in the longest run both have, or -1. By the least number of changes (Myers). */
function matches(a: string[], b: string[]): number[] | undefined {
  const out = new Array<number>(a.length).fill(-1); let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) { out[s] = s; s++; }
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) out[--ea] = --eb;
  const n = ea - s, m = eb - s, most = Math.min(n + m, 4000), seen: Int32Array[] = []; let v = new Int32Array(2 * most + 3).fill(0); const mid = most + 1;
  for (let d = 0; d <= most; d++) {
    seen.push(v.slice(mid - d - 1, mid + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[mid + k - 1]! < v[mid + k + 1]!) ? v[mid + k + 1]! : v[mid + k - 1]! + 1, y = x - k;
      while (x < n && y < m && a[s + x] === b[s + y]) { x++; y++; }
      v[mid + k] = x;
      if (x >= n && y >= m) {
        for (let e = d, i = n, j = m; e >= 0; e--) {
          const w = seen[e]!, at = (q: number) => w[q + e + 1]!, q = i - j, p = q === -e || (q !== e && at(q - 1) < at(q + 1)) ? q + 1 : q - 1, pi = e ? at(p) : 0, pj = e ? pi - p : 0;
          while (i > pi && j > pj && i > 0 && j > 0 && a[s + i - 1] === b[s + j - 1]) { i--; j--; out[s + i] = s + j; }
          i = pi; j = pj;
        }
        return out;
      }
    }
  }
  return undefined;
}

/** Whether this file writes `{ a: 1 }` rather than `{a: 1}`. What stands in quotes is text, not a map. */
const padded = (was: string): boolean => {
  const bare = was.replace(/"(?:[^"\\\n]|\\.)*"|'[^'\n]*'/g, '""'), of = (r: RegExp) => bare.match(r)?.length ?? 0;
  return of(/(?:^|[:\-,[])[ \t]*\{[^\s}]/gm) <= of(/(?:^|[:\-,[])[ \t]*\{[ \t]+\S/gm);
};
export function print(doc: Document, was: string): string {
  // Lists hard against the margin stay that way.
  const flush = /^[ ]*[\w-]+:[ ]*(#.*)?\n(?:[ ]*#.*\n)*- /m.test(was) && !/^[\w-]+:[ ]*(#.*)?\n(?:[ ]*#.*\n)*[ ]+- /m.test(was);
  // A text of several lines inside a set on one line stays on that line, as \\n.
  return doc.toString({ lineWidth: 0, doubleQuotedMinMultiLineLength: 1e9, indentSeq: !flush, flowCollectionPadding: padded(was) });
}
