// A rule's condition and what it does, in words. Read from the same tree the rules are run from, so it cannot say another thing.
import { parse, print, type Node } from "../../../src/rules/language.ts";
import type { Act, Fact } from "../../../src/rules/types.ts";

const SIGN: Record<string, string> = { GBP: "£", EUR: "€", USD: "$" }, plainName = (s: string) => s.replace(/([a-z\d])([A-Z])/g, "$1 $2").replaceAll("_", " ").toLowerCase();
/** "delivered_on" is "it was delivered". */
const day = (n: Node) => n.k === "name" && /_on$/.test(n.name) ? `it was ${plainName(n.name.slice(0, -3))}` : "";
const HOW: Record<string, string> = { "<": "under", "<=": "at most", ">": "more than", ">=": "at least", "==": "exactly" };
/** A comparison said the way people say it, where there is one: "more than 30 days since it was delivered". */
function asSaid(n: Node & { k: "cmp" }): string | undefined {
  const how = HOW[n.op], v = n.b.k === "lit" && typeof n.b.v === "number" ? n.b.v : undefined; if (!how || v === undefined) return undefined; const days = (w = "") => `${how} ${v} ${w}day${v === 1 ? "" : "s"}`;
  if (n.a.k === "call" && (n.a.fn === "days" || n.a.fn === "working_days")) { const [a, b] = n.a.args; if (a && day(a) && b?.k === "name" && b.name === "today") return `it is ${days(n.a.fn === "days" ? "" : "working ")} since ${day(a)}`; }
  if (n.a.k === "name" && /^days_/.test(n.a.name)) return `it is ${days()} ${plainName(n.a.name.slice(5))}`;
  if (n.a.k === "name" && (v >= 0) && /^[a-z]+s$/.test(n.a.name)) return n.op === "<" && v === 1 ? `there are no ${n.a.name}` : `there are ${how === "under" ? "fewer than" : how} ${v} ${n.a.name}`;
  if (n.a.k === "call" && n.a.fn === "count" && n.a.args.length === 1 && n.a.args[0]!.k === "name") return `there are ${how === "under" ? "fewer than" : how} ${v} ${plainName(n.a.args[0]!.name)}`;
  return undefined;
}
const money = (n: number, c: string) => SIGN[c] ? `${SIGN[c]}${n.toLocaleString("en-GB", { minimumFractionDigits: n % 1 ? 2 : 0 })}` : `${n.toLocaleString("en-GB")} ${c}`;
export function saysWhen(when: string | undefined, facts: Record<string, Fact> = {}): string {
  if (!when?.trim()) return "always"; try { return yesNo(parse(when), facts); } catch { return when; }
}
/** A name alone, where a yes or no is wanted: "there is a weather notice". */
const yesNo = (n: Node, facts: Record<string, Fact>): string => n.k === "name" ? `there is a ${plainName(n.name)}` : n.k === "get" && n.of.k === "name" ? `the ${plainName(n.of.name)} is ${plainName(n.name)}` : says(n, facts);
function says(n: Node, facts: Record<string, Fact>): string {
  const s = (x: Node) => says(x, facts), list = (x: Node[], or = "or") => x.length < 2 ? x.map(s).join("") : `${x.slice(0, -1).map(s).join(", ")} ${or} ${s(x.at(-1)!)}`;
  const joined = (x: Node, inside: "and" | "or") => x.k === "or" && inside === "and" ? `either ${s(x)}` : yesNo(x, facts);
  switch (n.k) {
    case "lit": return n.v === null ? "nothing" : n.v === true ? "yes" : n.v === false ? "no" : typeof n.v === "number" ? n.percent ? `${n.v * 100}%` : n.v.toLocaleString("en-GB") : n.v;
    case "money": return money(n.amount, n.currency); case "span": return `${n.n} ${n.unit}${n.n === 1 ? "" : "s"}`; case "date": return n.v; case "word": return plainName(n.word);
    case "name": return n.name === "today" ? "today" : `the ${plainName(n.name)}`; case "get": return n.of.k === "name" ? `the ${plainName(n.of.name)}'s ${plainName(n.name)}` : `${s(n.of)}, ${plainName(n.name)}`;
    case "list": return list(n.items); case "and": return `${joined(n.a, "and")}, and ${joined(n.b, "and")}`; case "or": return `${yesNo(n.a, facts)}, or ${yesNo(n.b, facts)}`;
    case "empty": return `${s(n.of)} is ${n.no ? "given" : "missing"}`; case "works": return `${s(n.of)} is ${n.no ? "not " : ""}a working day`; case "clock": return `${s(n.of)} at ${n.time}`;
    case "not": return n.of.k === "name" || n.of.k === "get" ? isNot(n.of) : `it is not so that ${s(n.of)}`; case "neg": return `minus ${s(n.of)}`; case "sum": return `${s(n.a)} ${{ "+": "plus", "-": "less", "*": "times", "/": "divided by" }[n.op]} ${s(n.b)}`;
    case "call": { const [a, b] = n.args; if (n.fn === "days" && a && b) return b.k === "name" && b.name === "today" ? `the days since ${s(a)}` : `the days from ${s(a)} to ${s(b)}`; if (n.fn === "working_days" && a && b) return `the working days from ${s(a)} to ${s(b)}`; if (n.fn === "count" && a) return `the number of ${s(a).replace(/^the /, "")}${b ? ` where ${s(b)}` : ""}`; if (n.fn === "sum" && a) return `the total of ${s(a)}`; return print(n); }
    case "cmp": { const said = asSaid(n); if (said) return said; const a = s(n.a), b = s(n.b); if (n.b.k === "lit" && typeof n.b.v === "boolean") return (n.op === "==") === n.b.v ? isSo(n.a) : isNot(n.a); if (n.op === "in" || n.op === "not in") return `${a} is ${n.op === "in" ? n.b.k === "list" ? "" : "in " : n.b.k === "list" ? "none of " : "not in "}${b}`; return `${a} ${{ "==": "is", "!=": "is not", "<": "is under", "<=": "is at most", ">": "is over", ">=": "is at least", contains: "contains", "starts with": "starts with", "ends with": "ends with", like: "is like" }[n.op as "=="]} ${b}`; }
    default: return print(n);
  }
  function isSo(x: Node) { return `${s(x)} is so`; } function isNot(x: Node) { return x.k === "get" && x.of.k === "name" ? `the ${plainName(x.of.name)} is not ${plainName(x.name)}` : `there is no ${s(x).replace(/^the /, "")}`; }
}
const who = (w: unknown): string => Array.isArray(w) ? w.map(who).join(", then ") : typeof w === "string" ? w : w && typeof w === "object" ? String(Object.values(w)[0]) : "somebody";
/** What the rule does then. */
export function saysAct(a: Act): string {
  switch (a.do) {
    case "stop": return "it is stopped"; case "ask": return `it asks ${who((a as { who: unknown }).who)} first`; case "allow" as never: return "it goes ahead"; default: { const x = a as { do: string; tell?: string }; return x.do === "need" ? x.tell ? x.tell[0]!.toLowerCase() + x.tell.slice(1) : "something has to be done first" : x.tell ?? x.do; }
  }
}
export { plainName };
