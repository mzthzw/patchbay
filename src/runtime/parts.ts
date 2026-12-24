// What an agent can show. Every front end draws these its own way, and says in words what it cannot draw.
import type { Effect } from "../catalogue/types.ts";

export type Part =
  | { kind: "text"; text: string }
  | { kind: "facts"; title?: string; facts: { name: string; value: string }[]; link?: string }
  | { kind: "table"; title?: string; columns: { name: string; align?: "right" }[]; rows: string[][]; more?: number }
  /** `bar` compares, `line` follows time, `share` splits one whole. One value for each label in each series. */
  | { kind: "chart"; title?: string; how: "bar" | "line" | "share"; labels: string[]; series: { name: string; values: number[] }[]; unit?: string }
  | { kind: "choice"; id: string; about: string; choices: { value: string; label: string; note?: string }[]; many?: boolean }
  | { kind: "form"; id: string; about: string; fields: { name: string; label: string; type: "text" | "number" | "date" | "choice" | "file"; value?: string; choices?: string[]; required?: boolean }[] }
  /** One yes covers everything listed. `who`: the person who must say it, where that is not the one talking. `writes`: each one, when there are several or it is a plan. */
  | { kind: "approval"; id: string; about: string; platform: string; effect: Effect; facts: { name: string; value: string; was?: string }[]; who?: string; writes?: { platform: string; effect: Effect; about: string; facts: { name: string; value: string; was?: string }[] }[] }
  /** The person has to sign in to a platform before this can go on. */
  | { kind: "signin"; platform: string; about: string; link: string }
  | { kind: "file"; name: string; type: string; bytes: number; url: string }
  | { kind: "done"; about: string; link?: string }
  | { kind: "problem"; says: string; next?: string };
