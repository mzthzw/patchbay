// Signing in from the guide in a terminal. The guide puts its screen away, and `patchbay connect` asks for what the vendor
// needs: a secret is typed there unseen and goes to the vault. The guide gets back one line that says how it ended.
import type { Shop } from "../cli/engine.ts";
import { Mistake } from "../cli/types.ts";
import type { SignIn } from "../server/connect.ts";
import type { Asker } from "../server/typed.ts";
import type { Workshop } from "./workshop.ts";
import { cap } from "./words.ts";

const BROWSER: SignIn["kind"][] = ["mcp", "public", "device", "app"];
/** The one way in that is meant, or nothing where there is a choice: then the person is asked. */
export function wayFor(ways: SignIn[], how: "sign-in" | "keys"): string | undefined {
  const fit = ways.filter((w) => !w.cannot && BROWSER.includes(w.kind) === (how === "sign-in"));
  return fit.length === 1 || (how === "sign-in" && fit[0] && fit[0].kind !== "app") ? fit[0]!.id : undefined;
}

type Terminal = Pick<NodeJS.ReadStream, "isTTY" | "setRawMode" | "on" | "off" | "resume" | "pause">;
/** Between two questions nobody reads the keys, and somebody waiting for a browser must still be able to turn back. */
export function leavable(ask: Asker, input: Terminal, stop: () => void): Asker & { rest(): void } {
  let on = false;
  const hear = (d: unknown) => { const s = String(d); if (s.includes("\u0003") || s === "\u001b") stop(); };
  const watch = () => { if (on) return; on = true; input.setRawMode(true); input.on("data", hear); input.resume(); };
  const rest = () => { if (!on) return; on = false; input.off("data", hear); input.setRawMode(false); input.pause(); };
  return { say: (l) => ask.say(l), rest, ask: async (label, o) => { rest(); const v = await ask.ask(label, o); watch(); return v; } };
}

export function signIns(shop: Shop, signal?: AbortSignal): NonNullable<Workshop["signIn"]> {
  return async (platform, how) => {
    const [{ connect }, { asker }, { hereFor }] = await Promise.all([import("../server/commands.ts"), import("../server/typed.ts"), import("../cli/engine.ts")]);
    const gone = new AbortController(), either = signal ? AbortSignal.any([signal, gone.signal]) : gone.signal, typed = asker(either), name = shop.shelf.platform(platform)?.name ?? platform;
    if (!typed) return { ok: false, says: `Signing in to ${name} needs a terminal to type in. There: patchbay connect ${platform}${how.service ? " --service" : ""}` };
    const ask = leavable(typed, process.stdin, () => gone.abort(new Error("stopped")));
    try {
      ask.say(`Signing in to ${name}. Ctrl-C goes back without it.\n`);
      const way = wayFor(shop.signins.list({ platform }).at(0)?.ways ?? [], how.by), r = await connect({ platform, ...(way ? { way } : {}), ...(how.service ? { service: true } : {}) }, await hereFor(shop, { caller: "person", signal: either }), ask);
      return { ok: r.ok !== false, says: r.text };
    } catch (e) {
      if (signal?.aborted) throw e;
      if (gone.signal.aborted || (e as Error).message === "stopped") return { ok: false, says: `Not signed in to ${name}. It is tried on practice until then` };
      if (e instanceof Mistake) return { ok: false, says: cap(e.message) };
      throw e;
    } finally { ask.rest(); }
  };
}
