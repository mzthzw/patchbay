// English word stems by the published Snowball rules (Porter 2), so "invoices", "invoiced" and "invoicing" meet. The test
// runs it over Snowball's own word list. Other languages have their commonest endings taken off and nothing cleverer.

const V = /[aeiouy]/;
const isV = (c: string | undefined) => c !== undefined && V.test(c);
const DOUBLES = new Set(["bb", "dd", "ff", "gg", "mm", "nn", "pp", "rr", "tt"]);
const FIXED: Record<string, string> = {
  skis: "ski", skies: "sky", idly: "idl", gently: "gentl", ugly: "ugli", early: "earli", only: "onli", singly: "singl",
  sky: "sky", news: "news", howe: "howe", atlas: "atlas", cosmos: "cosmos", bias: "bias", andes: "andes",
};
const STARTS = /^(?:gener|commun|arsen|past|univers|later|emerg|organ|inter)/;
const STEP2: [string, string][] = [
  ["ational", "ate"], ["fulness", "ful"], ["iveness", "ive"], ["ization", "ize"], ["ousness", "ous"], ["biliti", "ble"], ["lessli", "less"],
  ["tional", "tion"], ["alism", "al"], ["aliti", "al"], ["ation", "ate"], ["entli", "ent"], ["fulli", "ful"], ["iviti", "ive"], ["ousli", "ous"],
  ["ogist", "og"], ["abli", "able"], ["alli", "al"], ["anci", "ance"], ["ator", "ate"], ["enci", "ence"], ["izer", "ize"], ["bli", "ble"], ["ogi", "og"], ["li", ""],
];
const STEP3: [string, string][] = [["ational", "ate"], ["tional", "tion"], ["alize", "al"], ["ative", ""], ["icate", "ic"], ["iciti", "ic"], ["ical", "ic"], ["ful", ""], ["ness", ""]];
const STEP4 = ["ement", "able", "ance", "ence", "ible", "ment", "ant", "ate", "ent", "ion", "ism", "iti", "ive", "ize", "ous", "al", "er", "ic"];

/** Where the part after the first vowel and the consonant behind it begins. */
function after(w: string, from: number): number {
  let i = from;
  while (i < w.length && !isV(w[i])) i++;
  while (i < w.length && isV(w[i])) i++;
  return Math.min(w.length, i + 1);
}
/** A short last syllable: a consonant, a vowel, then a consonant that is not w, x or Y; or a vowel and a consonant alone. */
function short(w: string): boolean {
  const n = w.length;
  if (w.endsWith("past")) return true;
  if (n === 2) return isV(w[0]) && !isV(w[1]);
  return n > 2 && !isV(w[n - 3]) && isV(w[n - 2]) && !isV(w[n - 1]) && !/[wxY]/.test(w[n - 1]!);
}

function english(word: string): string {
  if (Object.hasOwn(FIXED, word)) return FIXED[word]!;
  if (word.length < 3) return word;
  let w = word.replace(/^'/, "").replace(/^y/, "Y").replace(/([aeiouy])y/g, "$1Y");
  const head = STARTS.exec(w);
  const p1 = head ? head[0].length : after(w, 0), p2 = after(w, p1);
  const in1 = (end: string) => w.length - end.length >= p1, in2 = (end: string) => w.length - end.length >= p2;

  // 1a
  w = w.replace(/'s'$|'s$|'$/, "");
  if (w.endsWith("sses")) w = w.slice(0, -2);
  else if (/ie[ds]$/.test(w)) w = w.slice(0, w.length > 4 ? -2 : -1);
  else if (/s$/.test(w) && !/[us]s$/.test(w) && V.test(w.slice(0, -2))) w = w.slice(0, -1);

  // 1b
  const e = /(eedly|ingly|edly|eed|ing|ed)$/.exec(w)?.[1];
  if (e === "eed" || e === "eedly") { if (in1(e) && !/^(?:proc|exc|succ)$/.test(w.slice(0, -e.length))) w = w.slice(0, -e.length) + "ee"; }
  else if (e) {
    const rest = w.slice(0, -e.length);
    if (e === "ing" && /^[^aeiouy]y$/i.test(rest) && !isV(rest[0])) w = rest.slice(0, -1) + "ie";
    else if (e === "ing" && /^(?:inn|out|cann|herr|earr|even)$/.test(rest)) { /* left alone */ }
    else if (V.test(rest)) {
      w = rest;
      if (/(?:at|bl|iz)$/.test(w)) w += "e";
      else if (DOUBLES.has(w.slice(-2))) { if (!(w.length === 3 && /[aeo]/.test(w[0]!))) w = w.slice(0, -1); }
      else if (w.length <= p1 && short(w)) w += "e";
    }
  }
  // 1c
  if (w.length > 2 && /[yY]$/.test(w) && !isV(w[w.length - 2])) w = w.slice(0, -1) + "i";

  const s2 = STEP2.find(([end]) => w.endsWith(end));
  if (s2 && in1(s2[0])) {
    const rest = w.slice(0, -s2[0].length);
    if (s2[0] === "ogi" ? rest.endsWith("l") : s2[0] === "li" ? /[cdeghkmnrt]$/.test(rest) : true) w = rest + s2[1];
  }
  const s3 = STEP3.find(([end]) => w.endsWith(end));
  if (s3 && in1(s3[0]) && (s3[0] !== "ative" || in2(s3[0]))) w = w.slice(0, -s3[0].length) + s3[1];
  const s4 = STEP4.find((end) => w.endsWith(end));
  if (s4 && in2(s4) && (s4 !== "ion" || /[st]$/.test(w.slice(0, -3)))) w = w.slice(0, -s4.length);

  if (w.endsWith("e")) { if (in2("e") || (in1("e") && !short(w.slice(0, -1)))) w = w.slice(0, -1); }
  else if (w.endsWith("ll") && in2("l")) w = w.slice(0, -1);
  return w.replace(/Y/g, "y");
}

/** Commonest endings, longest first, taken off once where at least three letters stay. */
const ENDINGS: Record<string, RegExp> = {
  de: /(?:ungen|erinnen|erin|heiten|keiten|lichen|ung|ern|em|en|er|es|e|s|n)$/,
  fr: /(?:issements?|ations?|ements?|ments?|euses?|eaux|aux|ives?|ifs?|elles?|ees?|es|er|ez|e|s|x)$/,
  es: /(?:aciones|acion|amientos?|imientos?|mente|ciones|cion|idades|idad|ados?|adas?|idos?|idas?|ar|er|ir|os|as|es|o|a|e|s)$/,
  it: /(?:azioni|azione|amenti|amento|mente|ita|ate|ati|ato|ata|are|ere|ire|i|e|a|o)$/,
  pt: /(?:acoes|acao|amentos?|imentos?|mente|idades?|ados?|adas?|idos?|idas?|oes|ao|ar|er|ir|os|as|es|o|a|e|s)$/,
  nl: /(?:heden|heid|ingen|ing|eren|en|er|es|e|s)$/,
  sv: /(?:heterna|heten|heter|arna|erna|orna|ande|ende|aren|ar|er|or|en|et|na|a|e|s)$/,
};
export type Language = "en" | "de" | "fr" | "es" | "it" | "pt" | "nl" | "sv" | "none";
export const LANGUAGES: Language[] = ["en", ...Object.keys(ENDINGS) as Language[], "none"];

const kept = new Map<string, Map<string, string>>();
/** The stem of a word already in lower case. */
export function stem(word: string, language: Language = "en"): string {
  let seen = kept.get(language);
  if (!seen) kept.set(language, (seen = new Map()));
  let out = seen.get(word);
  if (out === undefined) {
    out = word;
    if (language === "en") { if (/^[a-z']+$/.test(word)) out = english(word); }
    else if (ENDINGS[language] && /^\p{L}{4,}$/u.test(word)) { const cut = word.replace(ENDINGS[language], ""); if (cut.length >= 3) out = cut; }
    if (seen.size > 300_000) seen.clear();
    seen.set(word, out);
  }
  return out;
}
