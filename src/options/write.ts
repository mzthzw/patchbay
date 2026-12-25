// Writes places.ts from the list: `node src/options/write.ts`. A test fails when the two differ.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { ownPlace, PLACES } from "./full.ts";
import { options } from "./index.ts";
import { parts } from "./paths.ts";
import type { Kind, Option } from "./types.ts";

function typeOf(k: Kind): string {
  const many = (t: string) => (/[|{]/.test(t) ? `(${t})[]` : `${t}[]`);
  switch (k.is) {
    case "yes/no": return "boolean"; case "number": return "number";
    case "choice": { const t = k.of.map((c) => JSON.stringify(c.id)).join(" | "); return k.many ? many(t) : t; }
    case "list": return many(typeOf(k.of)); case "map": return `Record<string, ${typeOf(k.of)}>`;
    case "rows": { const t = `{ ${Object.entries(k.fields).map(([f, d]) => `${f}${d.may ? "?" : ""}: ${typeOf(d.value)}`).join("; ")} }`; return k.single ? t : many(t); }
    case "pick": return k.many ? "string[]" : "string"; default: return "string";
  }
}
const say = (o: Option) => `  /** ${o.label}. ${o.value.is === "number" && o.value.unit ? `In ${o.value.unit === "%" ? "per cent" : o.value.unit}. ` : ""}${typeof o.usual.is === "object" ? "" : `Usual: ${String(o.usual.is)}.`} */`.replace(/ \. |\s+\*\//g, (m) => (m.includes("*/") ? " */" : ". "));
const body = (list: Option[]) => list.map((o) => `${say(o)}\n  ${parts(o.at).at(-1)!.key}?: ${typeOf(o.value)};`).join("\n");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function placesText(): string {
  const all = options().filter(ownPlace), of = (p: string) => all.filter((o) => parts(o.at)[0]!.key === p);
  const some = (p: "fronts" | "host") => { const ids = [...new Set(of(p).flatMap((o) => parts(o.at)[0]!.of!))]; return ids.map((id) => `  ${JSON.stringify(id)}: {\n${body(of(p).filter((o) => parts(o.at)[0]!.of!.includes(id))).replace(/^/gm, "  ")}\n  };`).join("\n"); };
  return ["// Written by src/options/write.ts from the list of settings. Do not change it here.",
    ...PLACES.map((p) => `export interface ${cap(p)}Settings {\n${body(of(p))}\n}`),
    `/** Parts of agent.yaml that hold settings and nothing else. */\nexport interface Places {\n${PLACES.map((p) => `  ${p}?: ${cap(p)}Settings;`).join("\n")}\n}`,
    `/** Under \`fronts[].options\`, by front end. */\nexport interface FrontSettings {\n${some("fronts")}\n}`, `/** Under \`host.options\`, by host. */\nexport interface HostSettings {\n${some("host")}\n}`, ""].join("\n\n");
}
if (import.meta.main) writeFileSync(join(import.meta.dirname, "places.ts"), placesText().trimEnd() + "\n");
