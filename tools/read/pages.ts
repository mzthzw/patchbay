// Reference pages that each hold the OpenAPI definition of one call, or of all of them: as a fenced block in a Markdown
// page, or as data in the script of a web page. Only the definition is taken; the page around it is not read.
import type { Source } from "../../src/catalogue/types.ts";
import { isObject, sideBySide, type Files, type Json, type Reading } from "./kit.ts";
import { load, readOpenapi } from "./openapi.ts";

/** Reference pages a list for programs (llms.txt) names, all on one site: the one most of them are on. All its pages, if none is called reference. */
export function linked(text: string, url: string): string[] {
  // Redocly keeps the definition in a script of its own beside the page.
  const beside = [...text.matchAll(/<script[^>]+src="([^"]*redocly-state-[0-9a-f]+\.js)"/g)].map((m) => new URL(m[1]!, url).href);
  if (beside.length) return beside;
  const by = new Map<string, Set<string>>();
  for (const m of text.matchAll(/\]\(([^)\s]+\.md)\)/g)) { try { const at = new URL(m[1]!, url); by.set(at.origin, (by.get(at.origin) ?? new Set()).add(at.href)); } catch { /* not an address */ } }
  const list = [...([...by.values()].sort((a, b) => b.size - a.size)[0] ?? [])], reference = list.filter((u) => /\/(api-)?reference\//.test(u));
  return reference.length ? reference : list;
}

/** The object that holds the key at `at`, as text. `from`: where its script starts. */
function around(text: string, from: number, at: number): string | undefined {
  const open: number[] = [];
  let quoted = false, start = -1;
  for (let i = text.indexOf("{", from); i >= 0 && i < text.length; i++) {
    const c = text[i];
    if (i === at) { if (quoted || !open.length) return; start = open.at(-1)!; }
    if (quoted) { if (c === "\\") i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === "{") open.push(i);
    else if (c === "}") { if (open.pop() === start) return text.slice(start, i + 1); if (!open.length && i < at) i = text.indexOf("{", i) - 1; if (i < 0) return; }
  }
}

/** The definitions in one page, as text. */
export function definitions(page: string): string[] {
  const out: string[] = [];
  for (const m of page.matchAll(/^(`{3,})[^\n]*\n([\s\S]*?)\n\1[ \t]*$/gm)) if (/^\s*\{[\s\S]*"(openapi|swagger)"\s*:/.test(m[2]!) || /^["']?(openapi|swagger)["']?\s*:/m.test(m[2]!)) out.push(m[2]!);
  if (out.length || !/<(html|script)|__redoc_state/i.test(page.slice(0, 5000))) return out;
  // Data written as one long string inside the script.
  const packed = /\bJSON\.parse\(("(?:[^"\\]|\\.)*?\\"(?:openapi|swagger)\\"(?:[^"\\]|\\.)*")\)/.exec(page.slice(0, 40e6))?.[1];
  if (packed) { try { page = String(JSON.parse(packed)); } catch { /* read as it stands */ } }
  // Kept as data beside the page that is drawn from it, by Redoc and by vendors' own sites.
  for (const m of page.matchAll(/"(?:openapi"\s*:\s*"3|swagger"\s*:\s*"2)[^"]*"/g)) {
    const one = around(page, page.lastIndexOf("<script", m.index), m.index);
    try { const doc = one && JSON.parse(one); if (doc && doc.paths) out.push(JSON.stringify(doc)); } catch { /* not data after all */ }
    if (out.length) break;
  }
  return out;
}

export function readPages(files: Files, source: Source): Reading {
  const pages = files.all?.() ?? [files.main], texts = new Map<string, string>(), skipped: Reading["skipped"] = [];
  for (const url of pages) {
    const found = definitions(files.text(url) ?? "");
    // The list itself, guides and pages of words hold none, and that is no fault.
    found.forEach((text, i) => texts.set(found.length > 1 ? `${url}#${i}` : url, text));
  }
  if (!texts.size) throw new Error("none of its pages holds a definition");
  // The definition is cut up among the pages, and what one refers to can be in another.
  let calls: Json | undefined;
  const elsewhere = ([top, path, verb, ...rest]: string[]): unknown => {
    if (top !== "paths" || path === undefined || verb === undefined) return;
    if (!calls) { calls = {}; for (const text of texts.values()) { try { for (const [p, item] of Object.entries((load(text)?.paths ?? {}) as Json)) if (isObject(item)) calls[p] = { ...item, ...calls[p] }; } catch { /* told when it is read */ } } }
    let at: any = calls[path]?.[verb];
    for (const step of rest) at = at?.[step];
    return at;
  };
  const all = sideBySide([...texts.keys()], (main) => readOpenapi({ main, text: (u) => texts.get(u) }, source, elsewhere));
  // Pages repeat a call that they mention.
  const seen = new Set<string>();
  return { ...all, operations: all.operations.filter((d) => { const k = `${d.method} ${d.path}`; return seen.has(k) ? false : !!seen.add(k); }), skipped: [...skipped, ...all.skipped.filter((s) => s.why !== "asks about a call, does no work")] };
}
