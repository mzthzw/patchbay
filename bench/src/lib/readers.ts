// Who may see what comes from a source of a knowledge base, as the engine reads it: what a platform holds is nobody's until somebody says so.
import type { Base, From } from "../../../src/knowledge/types.ts";

type Of = Pick<Base, "sources" | "readers">;
export type Rule = { group: string; sources: string[] };
/** The rules as they stand, written out: what a change begins from, so that it opens nothing else on the way. */
export const rulesOf = (b: Of): Rule[] => Array.isArray(b.readers) ? b.readers : b.sources.filter((s) => b.readers || s.from !== "platform").map((s) => ({ group: "everyone", sources: [s.id] }));
/** Nobody is shown anything of it. */
export const unseen = (b: Of, s: From): boolean => b.readers === "source" ? s.from === "platform" && !s.may && !s.open : !rulesOf(b).some((r) => r.sources.some((x) => x === s.id || x.startsWith(`${s.id}/`)));
