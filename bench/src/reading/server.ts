// The addresses the new agent and reading screens speak to.
import type { Clash } from "../../../src/blueprint/versions.ts";
import { Refused } from "../data/api.ts";
import type { Brought, Decide, Heard, JobRow, Jobs, Made, OnCase, Opened, Reading, ReadingRow, Source, Stands } from "./shapes.ts";

const e = encodeURIComponent;
export async function ask<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, from?: string): Promise<T> {
  const raw = body instanceof Blob; let res: Response;
  try { res = await fetch(`/api${path}`, { method, ...(body === undefined ? {} : raw ? { body } : { body: JSON.stringify(body) }), headers: { ...(body === undefined ? {} : { "content-type": raw ? "application/octet-stream" : "application/json" }), ...(from ? { "if-match": from } : {}) }, ...(signal ? { signal } : {}) }); } catch (x) { if (signal?.aborted) throw x; throw new Refused(0, "The server on this machine is not answering."); }
  const text = await res.text(); let got: unknown; try { got = text ? JSON.parse(text) : {}; } catch { got = undefined; }
  if (!res.ok || got === undefined) throw new Refused(res.status, (got as { error?: string } | undefined)?.error ?? (res.status >= 500 ? "The server on this machine is not answering." : `The server answered ${res.status}.`), got as { clash?: Clash } | undefined); return got as T;
}
export const words = (x: unknown) => x instanceof Error ? x.message : String(x);
const at = (name: string) => `/readings/${e(name)}`;
export const server = {
  heard: (say: string, signal?: AbortSignal) => ask<Heard[]>("POST", "/heard", { say }, signal),
  jobs: (q: string, area: string, limit: number, signal?: AbortSignal) => ask<Jobs>("GET", `/library/jobs?${new URLSearchParams({ q, area, limit: String(limit) })}`, undefined, signal),
  /** Only jobs really near a sentence. None when none is. */
  like: (say: string, signal?: AbortSignal) => ask<Jobs>("GET", `/library/jobs?${new URLSearchParams({ like: say.slice(0, 1500) })}`, undefined, signal),
  job: (id: string) => ask<JobRow>("GET", `/library/jobs/${id.split("/").map(e).join("/")}`),
  automation: (name: string, text: string) => ask<Brought>("POST", "/new/automation", { name, text }),
  readings: () => ask<ReadingRow[]>("GET", "/readings"),
  begin: (title: string, asked: string) => ask<Reading>("POST", "/readings", { title, ...(asked ? { asked } : {}) }),
  bring: (name: string, path: string, file: Blob) => ask<Source>("PUT", `${at(name)}/files/${path.split("/").map(e).join("/")}`, file),
  reading: (name: string, signal?: AbortSignal) => ask<Reading>("GET", at(name), undefined, signal),
  source: (name: string, id: string, signal?: AbortSignal) => ask<Opened>("GET", `${at(name)}/sources/${e(id)}`, undefined, signal),
  decide: (name: string, what: Decide, from?: string) => ask<Stands>("PATCH", at(name), what, undefined, from),
  tryOn: (name: string, found: string, on: string) => ask<OnCase>("POST", `${at(name)}/try`, { found, case: on }),
  agent: (name: string) => ask<Made>("POST", `${at(name)}/agent`),
};
