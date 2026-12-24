// Reads one large file on its own, with a memory limit of its own. node --max-old-space-size=N tools/read/child.ts <source.json> <out>
import { readFileSync, writeFileSync } from "node:fs";
import { rawFiles } from "../raw.ts";
import { read } from "./index.ts";

const [, , given, out] = process.argv;
const source = JSON.parse(readFileSync(given!, "utf8"));
writeFileSync(out!, JSON.stringify(read(rawFiles(source.id), source)));
