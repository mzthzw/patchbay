// The page as text, for the chat beside it: the sentences that are on it, the part in view first, each part with its name. A
// field for a secret is not on it, nor whether anything has been typed there.
import { PAGES, type PageId } from "../../../src/basic/pages.ts";
import type { Sentence } from "../../../src/basic/types.ts";
import { onPage, type Said } from "./known.ts";

const MOST = 4000; let now: { said: Said | null; page: PageId; box: HTMLElement | null } = { said: null, page: "job", box: null };
export const onView = (said: Said | null, page: PageId, box: HTMLElement | null) => { now = { said, page, box }; };
export const marked = (s: Pick<Sentence, "bits">) => s.bits.map((b) => typeof b === "string" ? b : "id" in b ? `${b.says} [${b.id}]` : b.own).join("");
export function pageText(): string {
  const { said, page, box } = now; if (!said) return ""; const all = onPage(said, page), tall = typeof innerHeight === "number" ? innerHeight : 0;
  const seen = (s: Sentence) => { const el = box?.querySelector(`[data-sentence="${CSS.escape(s.id)}"]`); if (!el) return false; const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < tall; };
  const first = box ? all.filter(seen) : [], lines = [`Page: ${PAGES.find((p) => p.id === page)!.name}`, ...[...first, ...all.filter((s) => !first.includes(s))].map(marked)]; let out = "";
  for (const l of lines) { if (out.length + l.length > MOST) break; out += `${l}\n`; } return out.trimEnd();
}
