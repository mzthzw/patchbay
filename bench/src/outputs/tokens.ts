// Colouring for code, by what is most common to every language written here. Not a parser: words, strings, notes, numbers.
export type Tint = "" | "note" | "text" | "word" | "num" | "name";
export type Token = [Tint, string];
type Lang = "js" | "json" | "yaml" | "python" | "bicep" | "shell" | "docker" | "md" | "html" | "plain";
const EXT: Record<string, Lang> = { ts: "js", js: "js", mjs: "js", cjs: "js", tsx: "js", json: "json", jsonc: "js", webmanifest: "json", yaml: "yaml", yml: "yaml", toml: "yaml", py: "python", bicep: "bicep", tf: "bicep", sh: "shell", env: "shell", md: "md", html: "html", xml: "html", svg: "html" };
export const langOf = (path: string): Lang => { const file = path.split("/").at(-1)!; return /^Dockerfile/.test(file) ? "docker" : EXT[file.split(".").at(-1)!.toLowerCase()] ?? "plain"; };
const JS = "await async break case catch class const continue default delete do else export extends false finally for from function if import in instanceof let new null of return static super switch this throw true try typeof undefined var void while yield interface type as".split(" "), PY = "and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield match case".split(" "), BICEP = "targetScope param var resource module output existing if for in true false null variable provider terraform locals data".split(" "), DOCKER = "FROM WORKDIR COPY RUN USER EXPOSE CMD ENV ARG ENTRYPOINT ADD LABEL VOLUME HEALTHCHECK AS".split(" ");
const STR = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/, NUM = /\b\d[\d_.]*(?:e[+-]?\d+)?\b/, ID = /[A-Za-z_$][\w$]*/, any = (...r: RegExp[]) => new RegExp(r.map((x) => `(${x.source})`).join("|"), "gm");
const RULES: Record<Lang, { find: RegExp; tints: Tint[]; words?: Set<string> } | null> = {
  js: { find: any(/\/\/[^\n]*|\/\*[\s\S]*?\*\//, new RegExp(`${STR.source}|\`(?:[^\`\\\\]|\\\\[\\s\\S])*\``), NUM, ID), tints: ["note", "text", "num", "word"], words: new Set(JS) },
  json: { find: any(/"(?:[^"\\\n]|\\.)*"(?=\s*:)/, STR, NUM, /\b(?:true|false|null)\b/), tints: ["name", "text", "num", "num"] },
  yaml: { find: any(/(?<=^|\s)#[^\n]*/, /^[ \t]*(?:- )?[\w.$/-]+(?=\s*[:=])/, STR, NUM), tints: ["note", "name", "text", "num"] },
  python: { find: any(/#[^\n]*/, new RegExp(`"""[\\s\\S]*?"""|'''[\\s\\S]*?'''|${STR.source}`), NUM, ID), tints: ["note", "text", "num", "word"], words: new Set(PY) },
  bicep: { find: any(/\/\/[^\n]*|#[^\n]*/, STR, NUM, ID), tints: ["note", "text", "num", "word"], words: new Set(BICEP) },
  shell: { find: any(/(?<=^|\s)#[^\n]*/, STR), tints: ["note", "text"] }, docker: { find: any(/^#[^\n]*/, STR, ID), tints: ["note", "text", "word"], words: new Set(DOCKER) },
  md: { find: any(/^#{1,6} [^\n]*/, /`[^`\n]+`|^ {4}[^\n]*/), tints: ["word", "text"] }, html: { find: any(/<!--[\s\S]*?-->/, /<\/?[a-zA-Z][\w-]*|\/?>/, STR), tints: ["note", "word", "text"] }, plain: null,
};
/** Each line, as the pieces it is made of. A note or a text that runs over several lines keeps its tint on each. */
export function tokens(text: string, lang: Lang): Token[][] {
  const out: Token[][] = [[]], put = (tint: Tint, s: string) => { const parts = s.split("\n"); parts.forEach((p, i) => { if (i) out.push([]); if (!p) return; const line = out.at(-1)!, last = line.at(-1); if (last && last[0] === tint) last[1] += p; else line.push([tint, p]); }); }, rule = RULES[lang]; if (!rule) { put("", text); return out; }
  let at = 0; rule.find.lastIndex = 0; for (let m = rule.find.exec(text); m; m = rule.find.exec(text)) { if (!m[0]) { rule.find.lastIndex++; continue; } if (m.index > at) put("", text.slice(at, m.index)); const i = m.slice(1).findIndex((x) => x !== undefined); let tint = rule.tints[i] ?? ""; if (tint === "word" && rule.words && !rule.words.has(m[0])) tint = ""; put(tint, m[0]); at = m.index + m[0].length; }
  if (at < text.length) put("", text.slice(at)); return out;
}
