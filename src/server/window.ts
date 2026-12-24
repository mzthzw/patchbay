// The application's own window: a browser that is here already, without its bars. Where none can, the ordinary browser.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const MAC = ["Google Chrome", "Microsoft Edge", "Brave Browser", "Chromium"], NIX = ["google-chrome", "google-chrome-stable", "microsoft-edge", "brave-browser", "chromium", "chromium-browser"];
const WIN = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe", "BraveSoftware\\Brave-Browser\\Application\\brave.exe"];
/** What to run to open an address, best first. */
export function openers(address: string, o: { platform?: NodeJS.Platform; env?: NodeJS.ProcessEnv; there?: (path: string) => boolean } = {}): { file: string; args: string[]; own: boolean }[] {
  const { platform = process.platform, env = process.env, there = existsSync } = o;
  if (platform === "darwin") return [...MAC.filter((n) => there(`/Applications/${n}.app`) || there(join(env.HOME ?? "", "Applications", `${n}.app`))).slice(0, 1).map((n) => ({ file: "/usr/bin/open", args: ["-na", n, "--args", `--app=${address}`], own: true })), { file: "/usr/bin/open", args: [address], own: false }];
  if (platform === "win32") return [...[env.PROGRAMFILES, env["PROGRAMFILES(X86)"], env.LOCALAPPDATA].flatMap((d) => (d ? WIN.map((w) => `${d}\\${w}`) : [])).filter(there).slice(0, 1).map((file) => ({ file, args: [`--app=${address}`], own: true })), { file: "rundll32.exe", args: ["url.dll,FileProtocolHandler", address], own: false }];
  const dirs = (env.PATH ?? "").split(":").filter(Boolean);
  return [...NIX.flatMap((n) => dirs.map((d) => join(d, n))).filter(there).slice(0, 1).map((file) => ({ file, args: [`--app=${address}`], own: true })), { file: "xdg-open", args: [address], own: false }];
}
/** True when something took the address. */
export async function openWindow(address: string): Promise<boolean> {
  for (const c of openers(address)) {
    const ok = await new Promise<boolean>((done) => {
      const p = spawn(c.file, c.args, { stdio: "ignore", detached: true, windowsHide: true }); p.on("error", () => done(false));
      // `open` says at once whether it could. A browser itself stays open, so a moment without a fault is a yes.
      const t = setTimeout(() => done(true), 1500); t.unref(); p.on("exit", (code) => { clearTimeout(t); done(code === 0); }); p.unref();
    });
    if (ok) return true;
  }
  return false;
}
