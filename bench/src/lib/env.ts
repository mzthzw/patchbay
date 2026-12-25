// The names a written-out agent reads its secrets from, as its own example file lists them, with the words above each.
export interface Key { name: string; about: string }
export function envOf(files: { path: string; text: string }[]): Key[] {
  const text = files.find((f) => /(^|\/)\.env\.example$/.test(f.path))?.text; if (!text) return []; const out: Key[] = []; let words: string[] = [];
  for (const line of text.split("\n")) { const l = line.trim(), m = /^([A-Z][A-Z0-9_]*)=/.exec(l); if (m) { out.push({ name: m[1]!, about: words.join(" ") }); words = []; } else if (l.startsWith("#")) words.push(l.replace(/^#+\s*/, "")); else words = []; }
  return out;
}
