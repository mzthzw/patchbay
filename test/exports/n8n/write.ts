// Writes the sample agents out for n8n: into exports/samples, or into the folder named.
//   node test/exports/n8n/write.ts [folder]
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { n8n } from "../../../src/exports/n8n/index.ts";
import { sample } from "../sample.ts";

const to = process.argv[2] ?? join(import.meta.dirname, "../../../exports/samples/written/n8n");
for (const name of ["late-invoices"]) {
  const w = await n8n.write(sample(name).whole), at = join(to, name);
  rmSync(at, { recursive: true, force: true });
  for (const f of w.files) { mkdirSync(dirname(join(at, f.path)), { recursive: true }); writeFileSync(join(at, f.path), f.text); }
  writeFileSync(join(at, "carries.json"), `${JSON.stringify({ carries: w.carries, logins: w.logins, next: w.next, checked: w.checked }, null, 2)}\n`);
  console.log(name, w.files.map((f) => `${f.path} ${f.text.length}`).join("\n  "));
}
