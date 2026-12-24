// Which licence a description is under, read from the licence text itself or from what the file says about itself.
import { mayFetch } from "./robots.ts";

/** Those under which a vendor's words may be shipped with this project, as long as its notice is. */
export const OPEN = new Set(["MIT", "MIT-0", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "CC-BY-3.0", "CC-BY-4.0", "CC0-1.0"]);

/** SPDX id of a licence text. Undefined where it is another one, or has a condition added to it. */
export function licenceOf(text: string): string | undefined {
  const t = text.replace(/\s+/g, " ");
  if (/commons clause|elastic license|business source license|server side public license|gnu (affero |lesser )?general public/i.test(t.slice(0, 20_000)) && !/apache license version 2\.0, january 2004/i.test(t.slice(0, 400))) return;
  if (/apache license,? version 2\.0/i.test(t)) return "Apache-2.0";
  if (/permission is hereby granted, free of charge/i.test(t) && /rights to use, copy, modify/i.test(t)) return /above copyright notice and this permission notice/i.test(t) ? "MIT" : "MIT-0";
  if (/redistribution and use in source and binary forms/i.test(t)) return /neither the name/i.test(t) ? "BSD-3-Clause" : "BSD-2-Clause";
  if (/cc0 1\.0 universal/i.test(t)) return "CC0-1.0";
  const by = /attribution ([34])\.0 (international|unported)/i.exec(t);
  if (by && !/(sharealike|share alike|noncommercial|noderivatives)[- ]/i.test(t.slice(0, 1500))) return `CC-BY-${by[1]}.0`;
}

/** The lines that must be kept with the text. */
export const noticeOf = (text: string): string[] => [...new Set(text.split(/\r?\n/).map((l) => l.replace(/^[\s/*#>-]+/, "").trim()).filter((l) => /^(portions )?(©|copyright\b(?!( notice| owner| holder| license| statement|, )))/i.test(l) && /\d{4}|\(c\)|©/i.test(l) && !/\[yyyy\]|\{yyyy\}|<year>/i.test(l)))].slice(0, 12);

/** What a file says of itself under `info.license`: an SPDX id, "other", or undefined where it says nothing. */
export function saidLicence(text: string): { id: string | "other"; words: string } | undefined {
  const head = text.slice(0, 400_000), info = /(^|[\n{,])[ \t]*["']?info["']?\s*:/.exec(head);
  if (!info) return;
  const m = /["']?license["']?\s*:\s*(\{[^{}]*\}|\n(?:[ \t]+["']?(?:name|url|identifier)["']?\s*:.*(?:\n|$))+|"[^"]*")/.exec(head.slice(info.index, info.index + 120_000));
  const before = m && head.slice(info.index, info.index + m.index);
  // Past the paths it is a field of some record, not this file's licence.
  if (!m || /\n["']?(paths|components|servers|tags|definitions)["']?\s*:|"(paths|components|servers|definitions)"\s*:\s*[{[]/.test(before!)) return;
  const words = m[1]!.replace(/["'{},\n]/g, " ").replace(/\b(name|url|identifier)\s*:/g, " ").replace(/\s+/g, " ").trim();
  if (!words) return;
  const id = /\bcc0\b|publicdomain\/zero/i.test(words) ? "CC0-1.0"
    : /licenses\/by\/([34])\.0|\bcc[- ]by[- ]?([34])\.0|creative commons attribution ([34])\.0/i.test(words) && !/share|noncommercial|by-(sa|nc|nd)/i.test(words) ? `CC-BY-${/3\.0/.test(words) ? 3 : 4}.0`
      : /apache[- ]?(license)?[-, ]*(version|v)?[-. ]*2|licenses\/license-2\.0|^apache\b/i.test(words) ? "Apache-2.0"
        : /\bbsd\b/i.test(words) ? (/2/.test(words) ? "BSD-2-Clause" : "BSD-3-Clause")
          : /\bmit\b/i.test(words) ? "MIT" : "other";
  return { id, words: words.slice(0, 100) };
}

export const repoOf = (url: string): string | undefined => /^https:\/\/(?:raw\.githubusercontent|github)\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?(?:\/|$)/.exec(url)?.[1];

export interface RepoLicence { licence?: string; url?: string; notice?: string[] }
const NAMES = ["LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "LICENCE.md", "license", "LICENSE-MIT", "COPYING", "License.txt", "LICENSE.rst", "license.md", "License.md", "docs/LICENSE"];
const rest = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** The site asked for a rest that is longer than this is worth. What was learnt so far is kept. */
export class TooMany extends Error {}
/** One at a time, a little apart. Waits as long as the site asks when it says there were too many. */
async function gently(url: string): Promise<Response> {
  for (let go = 0; ; go++) {
    await rest(150);
    const reply = await fetch(url, { headers: { "user-agent": "patchbay" }, signal: AbortSignal.timeout(30_000) });
    if (reply.status !== 429 && reply.status !== 503) return reply;
    await reply.body?.cancel();
    const asked = Number(reply.headers.get("retry-after")) || 30 * 2 ** go;
    if (go === 4 || asked > 600) throw new TooMany(`${new URL(url).host} says there were too many requests. Run this again later; it goes on from here`);
    await rest(asked * 1000);
  }
}
/** Reads a repository's licence file. `hint`: where someone found it. */
export async function repoLicence(repo: string, hint?: string): Promise<RepoLicence> {
  const at = hint && /^https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/[^/]+\/(.+)$/.exec(hint)?.[1];
  for (const name of new Set([...(at ? [at] : []), ...NAMES])) {
    const url = `https://raw.githubusercontent.com/${repo}/HEAD/${name}`;
    if (!(await mayFetch(url, "patchbay"))) return {};
    const reply = await gently(url);
    if (!reply.ok) { await reply.body?.cancel(); if (reply.status === 404) continue; throw new Error(`${reply.status} from ${url}`); }
    const text = await reply.text(), licence = licenceOf(text);
    return { ...(licence ? { licence } : {}), url: `https://github.com/${repo}/blob/HEAD/${name}`, notice: noticeOf(text) };
  }
  return {};
}
