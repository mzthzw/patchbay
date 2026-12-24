// The real source of a part, as one plain script to stand inside a target: the files it reads, types taken out, each in a
// function of its own so that no two names meet. What is carried this way does there exactly what it does here.
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join, relative } from "node:path";

const HERE = join(import.meta.dirname, "..");
/** What Node gives and a closed place does not: written out, and held against Node's own in the tests. */
const SHIMS: Record<string, string> = {
  "node:crypto": "const randomUUID = () => newId();\n" + readFileSync(join(import.meta.dirname, "code/sha.js"), "utf8").replace(/^\/\/.*\n/, "").trim() + "\nreturn { createHash, randomUUID };",
};

/**
 * `entry`: files in src, such as "flows/runner.ts". Gives `const <name> = (() => { ... })();`, holding all they export.
 * `useIds(f)` there says where new ids come from, so that a second look at the same work gives the same ones.
 */
export function bundle(name: string, entry: string[], { instead = {}, still = false }: { instead?: Record<string, string>; /** No timers of its own: for a place that runs it from the top to where it stands still, and then drops it. */ still?: boolean } = {}): string {
  const done = new Map<string, string>(), out: string[] = [], open = new Set<string>();
  const add = (id: string): string => {
    const had = done.get(id); if (had) return had;
    if (open.has(id)) throw new Error(`${id} reads a file that reads it, which cannot be put in order`);
    open.add(id);
    const own = `m_${id.replace(/^node:/, "").replace(/\.\w+$/, "").replace(/\W+/g, "_")}`, body = instead[id] ?? SHIMS[id] ?? (id.startsWith("node:") ? undefined : module(id));
    if (body === undefined) throw new Error(`${id} is not there to be carried`);
    out.push(`// ${id.startsWith("node:") ? id : `patchbay/src/${id}`}\nconst ${own} = (() => {\n${body}\n})();`);
    open.delete(id); done.set(id, own);
    return own;
  };
  const module = (id: string): string => {
    const at = join(HERE, id), names = new Set<string>(), heads: string[] = [];
    const from = (s: string) => add(s.startsWith(".") ? relative(HERE, join(dirname(at), s)) : s), asked = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean).map((x) => x.split(/\s+as\s+/) as [string, string?]);
    let js = stripTypeScriptTypes(readFileSync(at, "utf8"), { mode: "strip" });
    js = js.replace(/^import\s*\{([^}]*)\}\s*from\s*"([^"]+)";?/gm, (_, list: string, s: string) => { const all = asked(list); if (all.length) heads.push(`const { ${all.map(([a, b]) => (b ? `${a}: ${b}` : a)).join(", ")} } = ${from(s)};`); return ""; });
    js = js.replace(/^export\s*\{([^}]*)\}\s*from\s*"([^"]+)";?/gm, (_, list: string, s: string) => { const all = asked(list); if (all.length) { heads.push(`const { ${all.map(([a, b]) => (b ? `${a}: ${b}` : a)).join(", ")} } = ${from(s)};`); all.forEach(([a, b]) => names.add(b ?? a)); } return ""; });
    js = js.replace(/^export\s*\{([^}]*)\};?/gm, (_, list: string) => { for (const [a, b] of asked(list)) names.add(b ? `${b}: ${a}` : a); return ""; });
    js = js.replace(/^export\s+((?:async\s+)?function\*?|const|let|class)\s+([\w$]+)/gm, (_, kind: string, n: string) => { names.add(n); return `${kind} ${n}`; });
    const left = /^\s*(import\b(?!\s*\()|export\b)[^\n]*/m.exec(js); if (left) throw new Error(`${id} has a line this cannot carry: ${left[0].trim().slice(0, 80)}`);
    return `${[...heads, js.replace(/^[ \t]+$/gm, "").replace(/[ \t]+$/gm, "").replace(/\n{2,}/g, "\n").trim()].join("\n")}\nreturn { ${[...names].join(", ")} };`;
  };
  const all = entry.map(add);
  const ids = "let newId = () => { const h = () => Math.floor(Math.random() * 65536).toString(16).padStart(4, \"0\"); return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`; };" + (still ? "\nconst setInterval = () => ({}), clearInterval = () => {};" : "");
  return `const ${name} = (() => {\n${ids}\n${out.join("\n")}\nreturn { ${all.map((a) => `...${a}`).join(", ")}, useIds: (f) => { newId = f; } };\n})();`;
}
