// The addresses the outputs screen speaks to.
import { Refused } from "../data/api.ts";
import type { Kept, OutPlan, OutRow, Saved } from "./shapes.ts";
const e = encodeURIComponent;
/** Files are there already: asked about before they are written over. */
export class Clash extends Error { files: string[]; constructor(says: string, files: string[]) { super(says); this.files = files; } }
async function ask<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response; try { res = await fetch(`/api${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "content-type": "application/json" } }) }); } catch { throw new Refused(0, "The server on this machine is not answering."); }
  const text = await res.text(); let got: unknown; try { got = text ? JSON.parse(text) : {}; } catch { got = undefined; } const no = got as { error?: string; clash?: string[]; problems?: { says: string }[] } | undefined;
  if (res.status === 409 && no?.clash) throw new Clash(no.error ?? "Files are there already.", no.clash);
  if (!res.ok || got === undefined) throw new Refused(res.status, [no?.error ?? (res.status >= 500 ? "The server on this machine is not answering." : `The server answered ${res.status}.`), ...(no?.problems?.slice(0, 3).map((p) => p.says) ?? [])].join(" ")); return got as T;
}
const at = (name: string, out = "") => `/agents/${e(name)}/outs${out && `/${e(out)}`}`;
export const server = {
  outs: (name: string) => ask<OutRow[]>("GET", at(name)), plan: (name: string, out: string) => ask<OutPlan>("GET", at(name, out)), written: (name: string, out: string) => ask<Kept>("GET", `${at(name, out)}/written`),
  /** The answer holds what was written, or nothing yet: then the event "wrote" says when to ask for it. */
  write: (name: string, out: string, options: Record<string, unknown> = {}) => ask<Kept | Record<string, never>>("POST", at(name, out), Object.keys(options).length ? { options } : {}), save: (name: string, out: string, to: string, over: boolean) => ask<Saved>("POST", `${at(name, out)}/save`, { to, ...(over ? { over } : {}) }),
};
