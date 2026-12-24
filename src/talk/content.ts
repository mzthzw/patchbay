// What was read in a file, a record or a page is put before a model between two marks nobody outside can guess, so that a
// sentence in it stays a sentence in it. The marks tell the model; what holds is that nothing it could be talked into is in
// its tools: signing in, saying yes, real accounts, limits and removing are a person's, whoever asks (tools.ts).
import { randomBytes } from "node:crypto";

/** `from`: "payables-policy.pdf, page 4". */
export function marked(from: string, text: string, key = randomBytes(6).toString("hex")): string {
  const name = from.replace(/[\r\n"<>]/g, " ").replace(/\s+/g, " ").slice(0, 120);
  // Anything in it that looks like one of our marks is no longer one.
  const inside = text.replace(/<(\/?)\s*(content|message|page|system|tool)\b/gi, "‹$1$2");
  return `<content from="${name}" key="${key}">\n${inside}\n</content key="${key}">`;
}
/** Characters that show a person one thing and a model another. */
export const seen = (text: string): string => text.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF\u{E0000}-\u{E007F}]/gu, "");
