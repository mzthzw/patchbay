// The paper that goes with what was written, for whoever gets the folder and not the page: what the agent does, what to do to have
// it running, the logins, what is different there, and how each part is carried.
import type { Out, Whole, Written } from "./types.ts";

const cell = (s: string) => s.replaceAll("|", "\\|").replace(/\s*\n\s*/g, " "), HOW = { own: "a part of its own", code: "code, written out in it", back: "the service beside it", not: "not carried" };

/** `holds`: what the files and folders are, by path. */
export function readMe(whole: Whole, out: Out, written: Written, holds: Record<string, string>): { path: string; text: string } {
  const b = whole.blueprint, differs = written.carries.filter((c) => c.how === "not" || c.so).sort((x, y) => Number(y.how === "not") - Number(x.how === "not"));
  const lines = [
    `# ${b.title}`, "", b.job.trim(), "", `Written for ${out.for}.`, "",
    "## What is in this folder", "", ...Object.entries(holds).filter(([p]) => written.files.some((f) => f.path === p || (p.endsWith("/") && f.path.startsWith(p)))).map(([p, says]) => `- \`${p}\` ${says}`), "",
    "## To have it running", "",
    ...written.next.flatMap((n, i) => [`${i + 1}. ${n.says}${n.page ? ` (${n.page})` : ""}`, ...(n.command ? ["", "   ```", `   ${n.command}`, "   ```", ""] : [])]), "",
    ...(written.logins.length ? ["## Logins", "", "| Name | Kind | Whose | Where it is made | May |", "| --- | --- | --- | --- | --- |", ...written.logins.map((l) => `| ${[l.name, l.kind, l.whose, l.where, l.scopes.join(", ") || "all that login allows"].map(cell).join(" | ")} |`), ""] : []),
    ...(differs.length ? ["## What is different here", "", ...differs.map((c) => `- ${c.says}${/[.?]$/.test(c.says) ? "" : "."}${c.so ? ` ${c.so}` : ""}`), ""] : []),
    "## Where each part is", "", "| Part | How | Where |", "| --- | --- | --- |", ...written.carries.map((c) => `| ${[c.at, HOW[c.how], `${c.says}${c.part && !c.says.includes(c.part) ? ` (${c.part})` : ""}`].map(cell).join(" | ")} |`), "",
    "## What was checked", "", ...written.checked.map((c) => `- ${c.says}`),
  ];
  return { path: "read-me.md", text: `${lines.join("\n").replace(/\n{3,}/g, "\n\n")}\n` };
}
