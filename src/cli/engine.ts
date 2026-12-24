// The one place that runs a command, whoever asked: a person at a terminal, a coding agent over MCP, the page, the chat.
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { shelfAt, type Shelf } from "../blueprint/shelf.ts";
import { Catalogue } from "../catalogue/index.ts";
import type { Bytes, Listed } from "../runtime/ports.ts";
import { reader } from "../runtime/doing.ts";
import { scripted } from "../runtime/model.ts";
import { thinkWith } from "../runtime/settle.ts";
import { practiceWorld } from "../runtime/trial.ts";
import { modelsWith, type Models } from "../server/models.ts";
import { SignIns } from "../server/signin.ts";
import { Tries } from "../server/tries.ts";
import { Vault } from "../server/vault.ts";
import { before } from "../talk/held.ts";
import { fit } from "./parse.ts";
import { Mistake, type Caller, type Command, type Here, type Result, type Told } from "./types.ts";
import type { Blueprint } from "../blueprint/types.ts";

/** What all commands of one repo share in this process: the catalogue is read once, and a conversation goes on. */
export interface Shop { root: string; shelf: Shelf; catalogue: Catalogue; vault: Vault; signins: SignIns; models: Models; tries: Tries; commands: Command[]; hear(f: (e: Told) => void): () => void; tell(e: Told): void; /** Reads the catalogue again: something was fetched, or added. */ fresh(): void }
/** One thing that is handed round once and may be read anew behind that. */
const always = <T extends object>(now: () => T): T => new Proxy({} as T, { get: (_, k) => { const t = now(), v = Reflect.get(t, k, t); return typeof v === "function" ? v.bind(t) : v; } });
const shops = new Map<string, Promise<Shop>>();
export function shopAt(root: string, o: { vault?: Vault } = {}): Promise<Shop> {
  let s = shops.get(root);
  if (!s) shops.set(root, (s = (async () => {
    let c = new Catalogue(join(root, "catalogue")), s = shelfAt(root, undefined, c); const catalogue = always(() => c), shelf = always(() => s), vault = o.vault ?? new Vault(), models = modelsWith(vault), ears = new Set<(e: Told) => void>();
    const tell = (e: Told) => { for (const f of ears) f(e); };
    const signins = new SignIns({ root, shelf, vault, tell });
    return { root, shelf, catalogue, vault, signins, models, tries: new Tries({ root, shelf, models, tell }), commands: await commandsOf(), tell, fresh: () => { c = new Catalogue(join(root, "catalogue")); s = shelfAt(root, undefined, c); }, hear: (f) => { ears.add(f); return () => { ears.delete(f); }; } };
  })()));
  return s;
}
export const shopOf = (here: Pick<Here, "root">): Promise<Shop> => shopAt(here.root);

let all: Promise<Command[]> | undefined;
/** Ours, and those every part keeps in src/<part>/commands.ts. */
export function commandsOf(): Promise<Command[]> {
  return (all ??= (async () => {
    const src = join(import.meta.dirname, ".."), out: Command[] = [];
    for (const d of readdirSync(src).sort()) {
      const at = join(src, d, "commands.ts");
      if (d !== "cli" && existsSync(at)) out.push(...((await import(pathToFileURL(at).href)) as { commands: Command[] }).commands);
    }
    const own = (await import("./commands.ts")).commands, names = new Set(own.map((c) => c.name));
    return [...own, ...out.filter((c) => !names.has(c.name))];
  })());
}

export async function hereFor(shop: Shop, o: { caller: Caller; signal?: AbortSignal; note?: (line: string) => void; tell?: (e: Told) => void }): Promise<Here> {
  const model = { id: "claude-opus-5-6", effort: "low" as const }, port = await shop.models.portFor(model.id).catch(() => undefined);
  return {
    root: shop.root, catalogue: shop.catalogue, caller: o.caller, signal: o.signal ?? new AbortController().signal, note: o.note ?? (() => {}), tell: (e) => { shop.tell(e); o.tell?.(e); },
    call: (id, given = {}, how = {}) => callOn(shop, id, given, how),
    ...(port ? { think: thinkWith(port, model) as unknown as NonNullable<Here["think"]> } : {}),
  };
}

/** One read on a practice platform, by whoever is named. */
async function callOn(shop: Shop, id: string, given: Record<string, unknown>, { on = "practice", as, ...read }: { on?: "practice" | "sandbox" | "live"; as?: string; pages?: number; file?: true }): Promise<unknown | Listed | Bytes> {
  if (on !== "practice") throw new Mistake(`Nobody has signed in to ${on === "live" ? "the real" : "a sandbox"} account of ${id.split(".")[0]} yet`, [`patchbay connect ${id.split(".")[0]}`]);
  const op = shop.shelf.get(id), platform = op && shop.shelf.platform(op.id.split(".")[0]!);
  if (!op || !platform) { const near = shop.shelf.near(id); throw new Mistake(`There is no call "${id}"${near.length ? `. Nearest: ${near.join(", ")}` : ""}`); }
  const b = { name: "one-call", platforms: [{ id: platform.id, as: "service", auth: platform.auth[0]?.kind ?? "key" }], tools: [], starts: [], rules: { ask: {} }, tests: [], fronts: [], model: { id: "none", through: "anthropic" }, host: { id: "docker" } } as unknown as Blueprint;
  const calls = { get: (x: string) => (x === op.id ? op : undefined), platform: (x: string) => shop.shelf.platform(x), facts: (x: string) => shop.shelf.facts(x), calls: (x: string) => (x === platform.id ? [op] : []) };
  const { agent, me } = await practiceWorld({ blueprint: b, version: "", calls }, as ? { person: { email: as, name: as.split("@")[0]! } } : {}, scripted([]));
  return reader(agent.w)(op.id, given, me, read);
}

export async function runCommand(command: Command, given: Record<string, unknown>, here: Here): Promise<Result> {
  if (command.person && here.caller !== "person") throw new Mistake(`"patchbay ${command.name}" is for a person to run`, ["Ask them to run it, or to do it on the page"]);
  before(command, given, here);
  return command.run(fit(command, given) as Record<string, any>, here);
}
