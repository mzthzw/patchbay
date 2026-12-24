// Settings people ask for in their own words. Only where a sentence says one plainly and nothing beside it: "Keep it short
// and formal" is two settings, "Keep it short when it is a child who writes" is a rule for the model, and stays in its words.
const EASY: [RegExp, string, unknown][] = [
  [/^(answers? |repl(y|ies) |messages? )?(very )?(short(er)?|brief(ly|er)?|concise(ly)?|to the point)( answers| replies| messages)?$/, "answers.length", "short"],
  [/^(answers? )?(in )?(a|one) (line|sentence)( or two)?$|^(very|really) short$/, "answers.length", "line"],
  [/^(answers? |repl(y|ies) )?(long(er)?|in full|detailed|in detail|thorough(ly)?|full)( answers| replies)?$/, "answers.length", "full"],
  [/^(more )?formal(ly)?$/, "answers.manner", "formal"], [/^(more )?(friendly|warm(er|ly)?|friendlier|kind(ly)?)$/, "answers.manner", "warm"], [/^(plain|plainly|matter of fact)$/, "answers.manner", "plain"], [/^(brisk(ly)?|facts only|just the facts)$/, "answers.manner", "brisk"],
  [/^(no|without|any) (emojis?|smileys)$|^(use )?(no|any) emojis?$/, "answers.emoji", "none"], [/^(a few |some |use )?emojis?( are fine| is fine)?$/, "answers.emoji", "few"],
  [/^(in )?(british|uk) (english|spelling)$/, "answers.spelling", "uk"], [/^(in )?(american|us) (english|spelling)$/, "answers.spelling", "us"],
  [/^(in )?(simple|easy|plain) (words|language|english)$|^so a child (can|could) (read|understand) it$/, "answers.reading", "easy"],
  [/^(no|without|any) tables?$/, "answers.tables", "never"], [/^(always )?(show|give|name|cite|say) (its|the|your)? ?sources?$/, "answers.sources", "always"],
];
export function mannersIn(sentence: string): [string, unknown][] | undefined {
  const s = sentence.toLowerCase().replace(/[.!]+$/, "").replace(/^(please |can you |could you |it should |they should |make sure (it|they|its answers|answers) (is|are) |make (it|them|its answers|the answers) |keep (it|them|its answers|the answers|answers|replies) |be |always |write |answer |reply |speak |talk |use |don'?t use |do not use |never use )+/, (m) => (/(don'?t|do not|never) use/.test(m) ? "no " : ""));
  const out: [string, unknown][] = [];
  for (const part of s.split(/\s*,\s*(?:and |but )?|\s+(?:and|but)\s+/).filter(Boolean)) {
    const hit = EASY.find(([re]) => re.test(part.trim())); if (!hit) return undefined; out.push([hit[1], hit[2]]);
  }
  return out.length ? out : undefined;
}
