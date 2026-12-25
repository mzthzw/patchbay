// WordPress: one page for each kind of record. Its schema stands first and is what every call on the page gives back; the
// tables of what goes in give no types, so those come from the schema. Some addresses keep a piece of the pattern they are matched by.
import type { Source } from "../../src/catalogue/types.ts";
import { singular } from "../../src/catalogue/words.ts";
import type { Files, Reading, Stored } from "./kit.ts";
import { readReference } from "./reference.ts";

/** Lists that come back as an object, each under its own name. */
const BY_NAME = /\/(types|statuses|taxonomies|menu-locations)$/;
/** "One of: view , embed , edit" is a list of choices. */
function oneOf(f: { type?: string; note?: string; choices?: string[] }): void {
  const m = /\s*One of:\s*([\w-]+(?:\s*,\s*[\w-]+)+)\s*$/.exec(f.note ?? "");
  if (!m || (f.type ?? "any") !== "string" && f.type !== "any") return;
  f.type = "string"; f.choices = m[1]!.split(/\s*,\s*/); f.note = f.note!.slice(0, m.index).trim(); if (!f.note) delete f.note;
}

export function readWordpress(files: Files, source: Source): Reading {
  const out: Reading = { operations: [], shapes: {}, skipped: [] };
  for (const url of files.mains ?? files.all?.() ?? [files.main]) {
    const page = files.text(url), kind = /^# (.+)$/m.exec(page ?? "")?.[1]?.replace(/_/g, " ").toLowerCase().replace(/\w+$/, singular);
    if (!page || !kind) continue;
    const text = page.replace(/&lt;(\w+)&gt;\?*\)+(?:\[[^<\]]*\]\+?\)?)?/g, "&lt;$1&gt;").replace(/^# .+$/m, `<h1>${kind}</h1>`).replace(/<h2>Schema<\/h2>/, `<h2>${kind} properties</h2>`);
    // A page with a schema and no calls, or a page of words.
    if (!/<code>(GET|POST|PUT|PATCH|DELETE) \//.test(text)) { out.skipped.push({ where: kind, why: "its page has no calls" }); continue; }
    const r = readReference({ ...files, main: url, text: () => text, all: () => [url] }, source), has = r.shapes[kind];
    for (const d of r.operations) {
      const list = d.method === "GET" && (/^list\b/i.test(d.summary ?? "") || r.operations.some((o) => o.path.startsWith(`${d.path}/{`))), of: Stored = { type: "object", ref: kind };
      if (has?.fields && d.method !== "DELETE") d.result = !list ? of : BY_NAME.test(d.path) ? { type: "object", other: of } : { type: "array", items: of };
      for (const [name, f] of Object.entries(d.body?.fields ?? {})) { const known = has?.fields?.[name]; if (known && (f.type ?? "any") === "any") d.body!.fields![name] = { ...known, ...f, type: known.type! }; }
      // A title goes in as words, and comes back as raw and rendered.
      for (const f of Object.values(d.body?.fields ?? {})) { if (f.type === "object" && !f.ref) f.or = true; oneOf(f); }
      for (const p of d.params) oneOf(p);
      // Its number stands in the address and again among what goes in.
      if (list && d.params.some((p) => p.name === "page")) d.pages = { how: "page", ask: "page", size: "per_page" };
    }
    out.operations.push(...r.operations); Object.assign(out.shapes, r.shapes); out.skipped.push(...r.skipped);
  }
  return out;
}
