// Where programs are put on a computer. Started from an icon or by another program, Patchbay gets a short PATH, and what is
// in a person's own folders would not be found. Those folders are put after the PATH there is, so its own order holds first.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";

const isDir = (p: string) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const parts = (v: string) => v.replace(/^v/, "").split(".").map(Number);
/** Every Node that nvm has put here, the newest first. */
function nvm(at: string): string[] {
  const dir = join(at, "versions/node"); let all: string[] = []; try { all = readdirSync(dir); } catch { /* No nvm. */ }
  return all.filter((v) => /^v\d+\.\d+\.\d+$/.test(v)).sort((a, b) => { const x = parts(a), y = parts(b); return y[0]! - x[0]! || y[1]! - x[1]! || y[2]! - x[2]!; }).map((v) => join(dir, v, "bin"));
}
/** Where `npm install -g` puts programs, when a person has said so. */
function npm(env: NodeJS.ProcessEnv, home: string): string[] {
  let own = env.NPM_CONFIG_PREFIX ?? env.npm_config_prefix; if (!own) try { own = /^\s*prefix\s*=\s*(.+?)\s*$/m.exec(readFileSync(join(home, ".npmrc"), "utf8"))?.[1]?.replace(/^(["'])(.*)\1$/, "$2"); } catch { /* None kept. */ }
  return own ? [join(own.replace(/^~(?=\/|$)|\$\{HOME\}/g, home), "bin")] : [];
}
export interface Machine { home?: string; /** The Node that runs this: npm's global folder is beside it. */ node?: string; /** The same for everybody on the computer. */ shared?: string[] }
/** The PATH with the usual folders after it: those that are there, each once. */
export function withUsual(env: NodeJS.ProcessEnv = process.env, m: Machine = {}): string {
  const home = m.home ?? homedir(), had = (env.PATH ?? "").split(delimiter).filter(Boolean);
  const usual = [join(home, ".local/bin"), join(home, ".claude/local"), dirname(m.node ?? process.execPath), ...npm(env, home), join(home, ".npm-global/bin"), ...m.shared ?? ["/opt/homebrew/bin", "/usr/local/bin"], ...nvm(env.NVM_DIR ?? join(home, ".nvm"))];
  return [...new Set([...had, ...usual.filter(isDir)])].join(delimiter);
}
