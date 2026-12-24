// Asking somebody at the terminal. A secret is not shown as it is typed, and is in no list of commands, since it is never one.
export interface Asker { ask(label: string, o?: { secret?: boolean; was?: string }): Promise<string>; say(line: string): void }
export function asker(signal: AbortSignal, input = process.stdin, out: NodeJS.WritableStream = process.stderr): Asker | undefined {
  if (!input.isTTY) return undefined;
  return {
    say: (l) => { out.write(`${l}\n`); },
    ask: (label, o = {}) => new Promise((yes, no) => {
      let v = ""; out.write(`${label}${o.was ? ` [${o.was}]` : ""}: `); input.setRawMode(true); input.setEncoding("utf8"); input.resume();
      const end = (f: () => void) => { input.off("data", on); signal.removeEventListener("abort", gone); input.setRawMode(false); input.pause(); out.write("\n"); f(); }, gone = () => end(() => no(new Error("stopped")));
      // What is pasted comes in one piece, line ends and all: a key file has many.
      const on = (d: string) => {
        const paste = d.length > 3 && !d.startsWith("\u001b[A"); let t = d.replace(/\u001b\[20[01]~/g, "");
        if (paste && /-----BEGIN|^\s*\{/.test(v + t)) { v += t.replace(/\r\n?/g, "\n"); if (/-----END [^-]+-----\s*$/.test(v) || whole(v)) end(() => yes(v.trim())); return; }
        for (const c of t) {
          if (c === "\u0003") return gone(); if (c === "\r" || c === "\n" || c === "\u0004") return end(() => yes(v.trim() || o.was || ""));
          if (c === "\u007f" || c === "\b") { if (v) { v = [...v].slice(0, -1).join(""); out.write("\b \b"); } } else if (c >= " " && !d.startsWith("\u001b")) { v += c; out.write(o.secret ? "*" : c); }
        }
      };
      input.on("data", on); signal.addEventListener("abort", gone, { once: true });
    }),
  };
}
const whole = (s: string) => { try { JSON.parse(s); return true; } catch { return false; } };
