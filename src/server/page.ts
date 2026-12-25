// What has to be here before the application opens: the catalogue, and the page, which is built on this machine and is in no
// download. Whatever is missing is said in one line with the command that mends it.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Mistake } from "../cli/types.ts";

export const STAMP = "built.json";
/** Which files a page was built from and what stood in them, and what came of it. */
export interface Stamp { sum: string; from: string[]; made: string[] }

export function madeOf(root: string, from: string[]): string {
  const h = createHash("sha1"); for (const f of from) { h.update(`${f}\0`); try { h.update(readFileSync(join(root, f))); } catch { h.update("gone"); } } return h.digest("hex");
}
export function pageIs(root: string, dist = join(root, "bench/dist")): "here" | "old" | "missing" {
  if (!existsSync(join(dist, "index.html"))) return "missing";
  try { const s = JSON.parse(readFileSync(join(dist, STAMP), "utf8")) as Stamp; return madeOf(root, s.from) === s.sum ? "here" : "old"; } catch { return "old"; }
}

/** The one line of a failed build that says what is wrong, and where. */
export function whyOf(said: string): string | undefined {
  const lines = said.replace(/\x1b\[[0-9;]*m/g, "").split("\n").map((l) => l.trim()).filter(Boolean), head = lines.findIndex((l) => /^(Error: )?Build failed with/.test(l)), place = /╭─\[ (.+?) \]/.exec(said.replace(/\x1b\[[0-9;]*m/g, ""))?.[1];
  const line = (head >= 0 ? lines[head + 1] : undefined) ?? lines.find((l) => /error|cannot|not found|no space/i.test(l)); return line && `${line.replace(/^\[[^\]]+\] /, "")}${place && !line.includes(place) ? ` (${place})` : ""}`;
}

/** Runs the build in a process of its own, so that what it needs is never loaded here. Gives why it failed, or nothing. */
const build = (root: string, signal: AbortSignal) => new Promise<string | undefined>((done) => {
  const p = spawn(process.execPath, [join(root, "bench/build.ts"), "--quiet"], { cwd: join(root, "bench"), stdio: ["ignore", "ignore", "pipe"], signal, windowsHide: true }); let said = "";
  p.stderr.on("data", (d: Buffer) => { said = (said + d).slice(0, 20_000); }); p.on("error", (e) => done(e.message));
  p.on("close", (code) => done(code === 0 ? undefined : whyOf(said) ?? `it ended with ${code}`));
});

const NEEDS = ["platforms.json", "index.json", "search.json.gz", "data"];
export async function ready(root: string, say: (line: string) => void, signal: AbortSignal, make = build): Promise<void> {
  const gone = NEEDS.find((f) => !existsSync(join(root, "catalogue", f)));
  if (gone) throw new Mistake(`The catalogue is not all here: catalogue/${gone} is missing.`, [existsSync(join(root, ".git")) ? "git checkout -- catalogue" : "Get Patchbay again, whole"]);
  const is = process.env.PATCHBAY_PAGE ? "here" : pageIs(root); if (is === "here") return;
  if (!["node_modules/vite", "bench/node_modules/vite"].some((d) => existsSync(join(root, d)))) { if (is === "old") return say("The page is older than the rest, and what builds it is not here. To bring it up to date: npm install"); throw new Mistake("The page is not built, and what builds it is not here.", ["npm install"]); }
  say(is === "missing" ? "Building the page. This happens once, and takes a few seconds." : "The page has changed. Building it again.");
  const no = await make(root, signal); if (!no || signal.aborted) return;
  if (is === "old") return say(`It could not be built, so the page from before is opened. Why: ${no}`);
  throw new Mistake(`The page could not be built: ${no}`, ["npm run build"]);
}
