// Writes src/cli/index.json: every command's name and words, so that none has to be loaded to be listed. `npm run commands`.
import { writeFileSync } from "node:fs";
import { INDEX_AT, indexNow, written } from "../src/cli/listed.ts";

const now = await indexNow(); writeFileSync(INDEX_AT, written(now));
console.log(`${Object.values(now).reduce((n, p) => n + p.commands.length, 0)} commands in ${Object.keys(now).length} parts`);
