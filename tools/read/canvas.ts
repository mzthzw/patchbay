// Canvas: one page for each kind of record. Its objects are shown as samples with remarks, and each call has its address,
// the right it needs and a table of what goes in, written the way a form is sent: assignment[submission_types][].
import type { Param } from "../../src/catalogue/types.ts";
import { FIELD_NOTE, NOTE, plain, type Draft, type Files, type Reading, type Stored } from "./kit.ts";
import { shown } from "./reference.ts";

const TYPES: Record<string, Stored> = { string: { type: "string" }, integer: { type: "integer" }, number: { type: "number" }, float: { type: "number" }, boolean: { type: "boolean" }, datetime: { type: "string", format: "date-time" }, date: { type: "string", format: "date" }, object: { type: "object" }, hash: { type: "object" }, array: { type: "array" }, file: { type: "any" }, json: { type: "any" } };
const bare = (s: string) => s.replace(/<br\s*\/?>/g, " ").replace(/<[^>]+>/g, "").replace(/\\([_[\]*<>])/g, "$1").trim();

/** A call by its title that must be given something, where its page has no table of what. */
const ASKS = /^(add|allocate|bulk|creates?|edit|kickoff|propose|set|update|upload)\b(?!.*\b(to favorites|epub|pairing|conversation$))/i;

export function readCanvas(files: Files): Reading {
  const operations: Draft[] = [], shapes: Record<string, Stored> = {}, skipped: Reading["skipped"] = [], had = new Set<string>();
  const pages = (files.all?.() ?? [files.main]).filter((u) => /\/resources\/[^/]+\.md$/.test(u)).map((u) => files.text(u) ?? "");
  for (const page of pages) for (const m of page.matchAll(/^#### An? (\w+) object looks like:.*\n+```\w*\n([\s\S]*?)\n```/gm)) {
    // Remarks stand on lines of their own.
    try { const s = shown(JSON.parse(m[2]!.replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1"))); if (s.type === "object" && Object.keys(s.fields ?? {}).length > Object.keys(shapes[m[1]!]?.fields ?? {}).length) shapes[m[1]!] = s; } catch { /* a sample cut short says nothing */ }
  }
  for (const page of pages) for (const part of page.split(/^(?=## )/m)) {
    const title = /^## (?:\[((?:\\.|[^\]\\])+)\]\(|(.+))/.exec(part), calls = [...part.matchAll(/^#### `(GET|POST|PUT|PATCH|DELETE) (\/[^`\s]*)`/gm)];
    if (!title || !calls.length) continue;
    const text = part.replace(/^#### `.*$|^\*\*(Scope|OpenAPI reference):?.*$|^\[\w+#\w+\].*$|^## .*$/gm, "").split(/^#{3,5} |^\||^```/m)[0]!.split(/\n{2,}/).map((x) => x.trim()).find((x) => x.length > 25) ?? "";
    const rows = [...part.matchAll(/^\|\s*`([^`]+)`\s*\|\s*([^|]*?)\s*\|\s*(.*?)\s*\|?\s*$/gm)].map((m) => {
      const says = bare(m[3]!), type = /`(\w+)`/.exec(m[2]!)?.[1]?.toLowerCase() ?? "", allowed = /Allowed values:\s*(.+)$/.exec(says)?.[1];
      const choices = [...new Set((allowed ?? "").split(",").map((x) => x.replace(/[`\s]/g, "")).filter((x) => /^[\w.:-]{1,60}$/.test(x)))];
      const note = plain(says.replace(/\s*Allowed values:.*$/, ""), FIELD_NOTE);
      return { name: bare(m[1]!), needed: /\bRequired\b/.test(m[2]!), type: { ...(TYPES[type] ?? { type: "any" as const }), ...(choices.length > 1 && choices.length <= 100 ? { choices } : {}) } as Stored, note };
    });
    const back = /Returns (a |an |the )?(paginated )?(list of |array of )?\[?([A-Z]\w+)\]?(?:\([^)]*\))?s?(?: objects?)?/.exec(part), of = back && shapes[back[4]!] ? { type: "object" as const, ref: back[4]! } : undefined;
    const many = !!back?.[3] || /^(list|get all|index)\b/i.test(title[1] ?? title[2]!);
    calls.forEach((c, n) => {
      const method = c[1]!, path = c[2]!.replace(/\?.*$/, "").replace(/[:*](\w+)/g, "{$1}").replace(/\/+$/, ""), key = `${method} ${path.replace(/\{\w+\}/g, "{}")}`;
      if (had.has(key)) return;
      had.add(key);
      if (/[()*|]/.test(path)) { skipped.push({ where: `${method} ${c[2]}`, why: "its address is not written out" }); return; }
      const mine = part.slice(c.index, calls[n + 1]?.index), scope = /\*\*Scope:\*\* `([^`]+)`/.exec(mine)?.[1];
      const names = [...path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!), sends = method !== "GET" && method !== "DELETE";
      const params: Param[] = names.map((name) => { const r = rows.find((x) => x.name === name); return { name, in: "path", required: true, type: r?.type.type === "integer" ? "integer" : "string", ...(r?.note ? { note: r.note } : {}) }; });
      const body: Stored = { type: "object" };
      for (const r of rows) {
        if (names.includes(r.name)) continue;
        if (!sends) {
          const one = r.type.type;
          params.push({ name: r.name, in: "query", required: r.needed, type: one === "integer" || one === "number" || one === "boolean" ? one : "string", ...(r.type.choices ? { choices: r.type.choices } : {}), ...(r.note ? { note: r.note } : {}) });
          continue;
        }
        // "[]" is a list, and a blank such as [<student_id>] or [X] a name of the caller's own.
        const steps = r.name.replace(/\]/g, "").split("[");
        let at = body;
        steps.forEach((step, i) => {
          const last = i === steps.length - 1, own = i > 0 && (/^<.*>$|^[A-Z]$|^\w*(_id|_name|key)$/.test(step) && !last || /^<.*>$|^[A-Z]$/.test(step));
          let next: Stored;
          if (step === "") { at.type = "array"; delete at.choices; next = at.items ??= {} as Stored; }
          else if (own) { if (at.type !== "object") at.type = "object"; next = at.other ??= { type: "any" }; }
          else { if (at.type !== "object") at.type = "object"; next = (at.fields ??= {})[step] ??= {} as Stored; if (last && r.needed) at.required = [...new Set([...(at.required ?? []), step])]; }
          if (last) { const { fields, items, other } = next; Object.assign(next, r.type, r.note ? { note: r.note } : {}); if (fields || other) { next.type = "object"; delete next.choices; } else if (items) next.type = "array"; }
          else next.type ??= "object";
          at = next;
        });
      }
      const list = method === "GET" && many;
      if (list) for (const [name, note] of [["page", "Which page; the Link header names the next"], ["per_page", "How many on a page"]] as const) if (!params.some((p) => p.name === name)) params.push({ name, in: "query", required: false, type: name === "page" ? "string" : "integer", note });
      operations.push({
        name: "", protocol: "rest", method, path, summary: plain(title[1] ?? title[2]!, 120), note: plain(bare(text), NOTE), params,
        ...(body.fields ? { body, media: "application/json" } : sends && ASKS.test(title[1] ?? title[2]!) ? { body: { type: "object" as const, other: { type: "any" as const }, note: "What goes in is told only in words on the page of this call" }, media: "application/json" } : {}), ...(of ? { result: list || back?.[3] ? { type: "array", items: of } : of } : {}),
        ...(scope ? { scopes: [scope] } : {}), ...(list ? { pages: { how: "link" as const, ask: "page", size: "per_page" } } : {}), ...(/\bdeprecated\b/i.test(title[1] ?? "") ? { deprecated: true as const } : {}),
      });
    });
  }
  if (!operations.length) throw new Error("no calls found in the pages");
  return { operations, shapes, skipped };
}
