// A small XML reader for descriptions: elements, attributes, namespaces, text. No outside entities, so nothing in a file can reach out.
import { decode } from "./kit.ts";

export interface Node {
  /** Name without its prefix. */
  name: string;
  space: string;
  attrs: Record<string, string>;
  children: Node[];
  text: string;
  /** Prefix to namespace, as in force at this element. */
  scope: Record<string, string>;
}

export function parseXml(text: string): Node {
  const root: Node = { name: "", space: "", attrs: {}, children: [], text: "", scope: { xml: "http://www.w3.org/XML/1998/namespace" } };
  const open: Node[] = [root];
  const names: string[] = [""];
  const token = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^<>[]|\[[\s\S]*?\]\s*(?=>))*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/gy;
  let end = 0;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    end = token.lastIndex;
    const top = open[open.length - 1]!;
    if (m[6] !== undefined) { if (m[6].trim()) top.text += decode(m[6]); continue; }
    if (m[1] !== undefined) { top.text += m[1]; continue; }
    if (m[2] !== undefined) {
      if (names.pop() !== m[2] || open.length < 2) throw new Error(`XML: </${m[2]}> closes nothing`);
      open.pop();
      continue;
    }
    if (m[3] === undefined) continue;
    const attrs: Record<string, string> = {};
    let scope = top.scope;
    for (const a of (m[4] ?? "").matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      const value = decode(a[2] ?? a[3] ?? "");
      if (a[1] === "xmlns" || a[1]!.startsWith("xmlns:")) { if (scope === top.scope) scope = { ...scope }; scope[a[1] === "xmlns" ? "" : a[1]!.slice(6)] = value; }
      else attrs[a[1]!] = value;
    }
    const colon = m[3].indexOf(":");
    const node: Node = { name: colon < 0 ? m[3] : m[3].slice(colon + 1), space: scope[colon < 0 ? "" : m[3].slice(0, colon)] ?? "", attrs, children: [], text: "", scope };
    top.children.push(node);
    if (!m[5]) { open.push(node); names.push(m[3]); }
  }
  if (end < text.length && text.slice(end).trim()) throw new Error(`XML: cannot read at character ${end}`);
  if (open.length > 1) throw new Error(`XML: <${names.at(-1)}> is never closed`);
  const first = root.children[0];
  if (!first) throw new Error("XML: nothing in it");
  return first;
}

export const kids = (node: Node | undefined, name: string) => (node ? node.children.filter((c) => c.name === name) : []);
export const kid = (node: Node | undefined, name: string) => node?.children.find((c) => c.name === name);
/** "tns:Thing" to "{namespace}Thing", by the prefixes in force where it is written. */
export function qname(node: Node, value: string): string {
  const colon = value.indexOf(":");
  return `{${node.scope[colon < 0 ? "" : value.slice(0, colon)] ?? ""}}${value.slice(colon + 1)}`;
}
export function* walk(node: Node): Generator<Node> { yield node; for (const c of node.children) yield* walk(c); }
