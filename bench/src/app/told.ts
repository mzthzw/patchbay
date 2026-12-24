// What changed between two versions, as a person would say it. The server tells it by place, as the terminal shows it:
// `tool "chase" added`, `rules, ask, send: always, was never`.
const EFFECT: Record<string, string> = { read: "reading", create: "creating", change: "changing", delete: "deleting", send: "sending", money: "paying", access: "changing who has access" };
/** Kinds of thing that have a name, and what is put before it. None: the name says enough. */
const KIND: Record<string, string> = { tool: "", front: "", platform: "", test: "Test", flow: "Flow", knowledge: "Knowledge base", "team member": "Agent", memory: "What it remembers," };
const PLACE: [string, string][] = [["job", "What it is for"], ["asked", "What was asked for"], ["instructions", "How it should work"], ["model", "Model"], ["host", "Where it runs"], ["starts", "What sets it going"], ["reach", "What it may find by itself"], ["settings", "Company settings"], ["abilities", "What else it can do"], ["memory", "What it remembers"], ["team", "The agents it works with"], ["guards", "Guardrails"],
  ["rules, books", "Rule books"], ["rules, approver", "Who says yes"], ["rules, spend", "What it may spend"], ["rules, limits", "Limits"], ["rules, hide", "What it keeps back"], ["rules, never", "What it never does"], ["rules, ask", "What it asks about first"], ["rules", "Rules"]];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), plain = (s: string) => s.replace(/[_-]+/g, " ").trim(), and = (all: string[]) => all.length < 2 ? all[0] ?? "" : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`;
const PART = /^(?:([a-z][a-z ]*) "(.*?)"|[^",:]+?)(?=, | taken out$| added$| changed$|: |$)/;

/** `named` gives the name of a platform, a front end, a host or a model by its id. */
export function told(says: string[], named: (id: string) => string | undefined): string[] {
  const out: { says: string; end?: "added" | "taken out"; test?: true }[] = [], add = (x: (typeof out)[number]) => { if (!out.some((o) => o.says === x.says && o.end === x.end)) out.push(x); };
  const name = (kind: string, id: string) => { const n = named(id) ?? cap(plain(id)); return kind === "test" ? `Test “${id}”` : KIND[kind] ? `${KIND[kind]} “${n}”` : KIND[kind] === "" ? n : `${cap(kind)} “${n}”`; };
  for (const s of says) {
    let rest = s; const parts: { is: string; kind?: string; id?: string }[] = []; for (let m = PART.exec(rest); m; m = PART.exec(rest)) { parts.push({ is: m[0], ...(m[1] && m[2] !== undefined ? { kind: m[1], id: m[2] } : {}) }); rest = rest.slice(m[0].length); if (!rest.startsWith(", ")) break; rest = rest.slice(2); }
    const end = rest === " added" ? "added" : rest === " taken out" ? "taken out" : undefined, [is, was] = rest.startsWith(": ") ? rest.slice(2).split(", was ") : [], first = parts[0];
    // Who chose what is kept beside the agent, and is no change to it.
    if (!first || !end && !rest.startsWith(":") && rest !== " changed") { add({ says: cap(s) }); continue; } if (first.is === "guide") continue;
    if (first.is === "title") { add({ says: is ? was ? `Renamed from ${was} to ${is}` : `Named ${is}` : "Name changed" }); continue; }
    if (first.is === "rules" && parts[1]?.is === "ask" && parts[2] && EFFECT[parts[2].is]) { const doing = EFFECT[parts[2].is]!, asks = end === "taken out" ? parts[2].is !== "read" : is === "always"; add({ says: `${asks ? "Asks before" : was === "always" ? "No longer asks before" : "Does not ask before"} ${doing}${end === "taken out" ? ", as usual" : ""}` }); continue; }
    const at = parts.findIndex((p) => p.kind); if (at >= 0) { const p = parts[at]!, n = name(p.kind!, p.id!); if (at === parts.length - 1 && end) add({ says: n, end, ...(p.kind === "test" ? { test: true } : {}) }); else add({ says: at === parts.length - 1 && is === "in another order" ? `${n} moved` : `${n} changed` }); continue; }
    const place = parts.map((p) => p.is).join(", "), known = PLACE.find(([k]) => place === k || place.startsWith(`${k}, `)), head = known?.[1] ?? cap(parts.map((p) => plain(p.is)).join(", ")), whole = !known || place === known[0] || /, (id|perDay)$/.test(place);
    if (is === "in another order") add({ says: `${head}: in another order` }); else if (is && whole) { const v = (x: string) => named(x) ?? x; add({ says: `${head}: ${v(is)}${was ? `, was ${v(was)}` : ""}` }); } else if (end && (!known || place === known[0])) add({ says: head, end }); else add({ says: `${head} changed` });
  }
  const lines: string[] = [], done = new Set<string>();
  for (const x of out) {
    if (!x.end) { lines.push(x.says); continue; } const key = `${x.end} ${x.test ?? ""}`; if (done.has(key)) continue; done.add(key);
    const all = out.filter((o) => o.end === x.end && o.test === x.test).map((o) => o.says); lines.push(`${x.test && all.length > 1 ? `${all.length} tests` : and(all)} ${x.end}`);
  }
  return lines.length ? lines : ["Nothing that changes what it does"];
}

const LIST: Record<string, string> = { tests: "test", flows: "flow", knowledge: "knowledge", members: "team member", memory: "memory" }, ASK = /^rules\.ask\.(\w+)$/;
/** A place in an agent, such as "tools.chase.about", by the name it has on the page. */
export function placed(place: string, blueprint: unknown, named: (id: string) => string | undefined): string {
  const asks = ASK.exec(place)?.[1]; if (asks && EFFECT[asks]) return `Asks before ${EFFECT[asks]}`; if (place === "title") return "Name"; if (!place) return "All of it";
  const parts = place.split("."), item = Array.isArray((blueprint as Record<string, unknown> | null)?.[parts[0]!]) && parts[1];
  if (item) { const kind = LIST[parts[0]!], name = named(item) ?? cap(plain(item)), rest = parts.slice(2).map(plain).join(", "); return `${kind ? `${KIND[kind]} “${name}”` : name}${rest ? `: ${rest}` : ""}`; }
  const said = parts.join(", "), known = PLACE.find(([k]) => said === k || said.startsWith(`${k}, `)), rest = known ? said.slice(known[0].length + 2) : ""; return known ? `${known[1]}${rest ? `: ${plain(rest)}` : ""}` : cap(parts.map(plain).join(", "));
}
