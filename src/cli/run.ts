// Running one command. For the terminal this is all there is: the catalogue, the runtime, sign-ins and models are each brought in
// when a command first asks for them, as most never do. The server, MCP and the chat keep a whole Shop (engine.ts) instead.
import { join } from "node:path";
import { shelfAt, type Shelf } from "../blueprint/shelf.ts";
import { Catalogue } from "../catalogue/index.ts";
import { before } from "../talk/held.ts";
import type { Shop } from "./engine.ts";
import { fit } from "./parse.ts";
import { Mistake, type Caller, type Command, type Here, type Result } from "./types.ts";

/** One thing that is handed round once and may be read anew behind that. */
export const always = <T extends object>(now: () => T): T => new Proxy({} as T, { get: (_, k) => { const t = now(), v = Reflect.get(t, k, t); return typeof v === "function" ? v.bind(t) : v; } });
/** The shops open in this process, so that what one command fetched is seen by whatever holds the catalogue. */
export const opened = new Map<string, Shop>();
/** The platforms and their calls, without the rest of a shop. */
export const shelfOf = (here: Pick<Here, "root" | "catalogue">): Shelf => opened.get(here.root)?.shelf ?? shelfAt(here.root, undefined, here.catalogue);

export async function runCommand(command: Command, given: Record<string, unknown>, here: Here): Promise<Result> {
  if (command.person && here.caller !== "person") throw new Mistake(`"patchbay ${command.name}" is for a person to run`, ["Ask them to run it, or to do it on the page"]);
  before(command, given, here);
  return command.run(fit(command, given) as Record<string, any>, here);
}

/** What one command at a terminal has to work with. */
export async function hereAt(root: string, command: Command, o: { caller: Caller; signal: AbortSignal; note(line: string): void }): Promise<Here> {
  if (command.thinks) { const { hereFor, shopAt } = await import("./engine.ts"); return hereFor(await shopAt(root), o); }
  let c: Catalogue | undefined;
  return {
    root, ...o, catalogue: always(() => opened.get(root)?.catalogue ?? (c ??= new Catalogue(join(root, "catalogue")))), tell: (e) => opened.get(root)?.tell(e),
    call: async (id, given = {}, how = {}) => { const { callOn, shopAt } = await import("./engine.ts"); return callOn(await shopAt(root), o.caller, id, given, how); },
  };
}
