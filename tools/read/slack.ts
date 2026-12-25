// Slack: the calls and their shapes from its own Node client, and the rights each one needs from the head of its page in
// the docs, which Slack offers as plain text:  scopes:\n  bot: ["channels:read", …]\n  user: [ … ]
import type { Files, Reading } from "./kit.ts";
import type { Source } from "../../src/catalogue/types.ts";
import { readTypescript } from "./typescript.ts";

/** Any one of those named is enough for something: each covers its own kind of channel. */
export function rightsOf(page: string): string[] {
  const head = /^---\n([\s\S]*?)\n---/.exec(page)?.[1] ?? "", block = /^scopes:\n((?: +.*(?:\n|$))+)/m.exec(head)?.[1] ?? "";
  return [...new Set([...block.matchAll(/"([\w.:-]+)"/g)].map((m) => m[1]!))].filter((s) => s !== "none").sort();
}

/** Slack writes the one word above a method it has retired, or begins the summary with it. */
export const retired = (page: string): boolean => /^Deprecated$/m.test(page.split(/^#+ (?:Arguments|Response|Errors)/m)[0]!) || /^summary: ".*\bdeprecated\b/im.test(page);

export function readSlack(files: Files, source: Source): Reading {
  const out = readTypescript(files, source), pages = new Map<string, string>();
  for (const list of source.also ?? []) for (const [, name, url] of (files.text(list) ?? "").matchAll(/\[([\w.]+)\]\((https:[^)\s]+\.md)\)/g)) pages.set(name!, url!);
  for (const d of out.operations) {
    const page = pages.get(d.name) && files.text(pages.get(d.name)!);
    const scopes = page ? rightsOf(page) : [];
    if (scopes.length) d.scopes = scopes;
    if (page && retired(page)) d.deprecated = true;
  }
  return out;
}
