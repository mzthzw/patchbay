import type { Clash } from "../../../src/blueprint/versions.ts";
import type { Blueprint, Tool } from "../../../src/blueprint/types.ts";
import type { AccessCall, AccessRecord, AccessTree, AgentFull, AgentRow, Hit, Logo, Parts, PlatformRow, StepId, Suggestion } from "../../../src/server/api.ts";
import type { Plan, Where } from "../../../src/guide/types.ts";
import type { Operation } from "../../../src/catalogue/types.ts";
import { saving, shown } from "./save.ts";
export type { AccessRecord, AccessTree, AgentFull, AgentRow, Blueprint, Hit, Logo, Operation, Parts, PlatformRow, StepId, Suggestion };
/** One call under a kind of record. The method and address are asked for in the contract; without them its id is shown. */
export type OneCall = AccessCall & { method?: string; path?: string; record?: string };
export interface Tried { ms: number; status: number; sent: { method: string; url: string; body?: unknown }; got: unknown }
export interface Settled { agent: AgentFull; where: Where; did: string[] }
export type Mark = Logo & { tile?: boolean };

export class Refused extends Error { status: number; /** What to do about it. */ next: string[]; /** It was made from an older copy: both changes. */ clash?: Clash; constructor(status: number, says: string, more: { next?: string[]; clash?: Clash } = {}) { super(says); this.status = status; this.next = more.next ?? []; if (more.clash) this.clash = more.clash; } }
/** `from`: the revision a change is made from. */
export async function ask<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, from?: string): Promise<T> {
  let res: Response;
  try { res = await fetch(`/api${path}`, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }), headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...(from ? { "if-match": from } : {}) }, ...(signal ? { signal } : {}) }); }
  catch (e) { if (signal?.aborted) throw e; throw new Refused(0, "The server on this machine is not answering."); }
  const text = await res.text(); let data: unknown; try { data = text ? JSON.parse(text) : {}; } catch { data = undefined; }
  if (!res.ok || data === undefined) throw new Refused(res.status, (data as { error?: string } | undefined)?.error ?? (res.status >= 500 ? "The server on this machine is not answering." : `The server answered ${res.status}.`), data as { next?: string[]; clash?: Clash } | undefined);
  return data as T;
}
const e = encodeURIComponent; const q = (o: Record<string, string | number | undefined>) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();
/** The guide speaks in the words of the side that is open. */
const level = () => /^\/a\/[^/]+\/basic(\/|$)/.test(location.pathname) ? "basic" : "advanced";
const agentAt = (name: string) => `/agents/${e(name)}`, read = (name: string) => ask<AgentFull>("GET", agentAt(name));
/** A change to an agent, made from the copy on show here. It is taken or left as one. */
export const whole = <T extends AgentFull | { agent: AgentFull }>(name: string, method: string, path: string, body?: unknown) => saving<T>({ name, read: () => read(name), send: (from) => ask<T>(method, `${agentAt(name)}${path}`, body, undefined, from) });
export const api = {
  platforms: () => ask<PlatformRow[]>("GET", "/platforms"),
  /** `again`: looks for the coding agents once more. */
  parts: (again?: boolean) => ask<Parts>("GET", `/parts${again ? "?again=1" : ""}`),
  find: (o: { q: string; platforms?: string; effects?: string; limit?: number }, signal?: AbortSignal) => ask<Hit[]>("GET", `/find?${q(o)}`, undefined, signal),
  call: (id: string, signal?: AbortSignal) => ask<Operation & { docs?: string }>("GET", `/calls/${e(id)}`, undefined, signal),
  access: (name: string, platform: string, signal?: AbortSignal) => ask<AccessTree>("GET", `/agents/${e(name)}/access/${e(platform)}`, undefined, signal),
  accessCalls: (name: string, platform: string, want: { record?: string; q?: string }, signal?: AbortSignal) => ask<OneCall[]>("GET", `/agents/${e(name)}/access/${e(platform)}?${q(want)}`, undefined, signal),
  agents: () => ask<AgentRow[]>("GET", "/agents"),
  create: (job: string) => ask<AgentFull>("POST", "/agents", { job }).then(shown),
  agent: read,
  patch: (name: string, patch: unknown) => saving<AgentFull>({ name, patch, read: () => read(name), send: (from, less) => ask<AgentFull>("PATCH", agentAt(name), less, undefined, from) }),
  remove: (name: string) => ask<unknown>("DELETE", `/agents/${e(name)}`),
  plan: (name: string) => ask<Plan>("GET", `/agents/${e(name)}/plan`),
  /** Puts the plan into the agent, less what was taken off. */
  lay: (name: string, without: string[]) => whole<Settled>(name, "POST", "/plan", { without }),
  where: (name: string, step?: string) => ask<Where>("GET", `/agents/${e(name)}/guide?${q({ step, level: level() })}`),
  answer: (name: string, body: { ask: string; value: unknown } | { ask: string; decide: true }) => whole<Settled>(name, "POST", "/guide", { ...body, level: level() }),
  suggest: (name: string, step: StepId) => ask<Suggestion[]>("POST", `/agents/${e(name)}/suggest`, { step }),
  work: (name: string, say: string, worker?: string) => ask<{ run?: string }>("POST", `/agents/${e(name)}/work`, { say, ...(worker ? { worker } : {}) }),
  stop: (name: string) => ask<unknown>("POST", `/agents/${e(name)}/stop`),
  say: (name: string, body: { conversation?: string; text: string } | { conversation: string; approve: string; yes: boolean }) => ask<{ conversation?: string }>("POST", `/agents/${e(name)}/say`, body),
  test: (name: string) => ask<unknown>("POST", `/agents/${e(name)}/test`),
  write: (name: string, to?: string) => ask<unknown>("POST", `/agents/${e(name)}/write`, to ? { to } : {}),
  // Not in the contract yet.
  /** An action made from one call, not put into the agent. */
  tool: (name: string, call: string) => ask<Tool>("POST", `/agents/${e(name)}/tool`, { call }),
  /** One call, made against the practice platform. */
  tryCall: (name: string, call: string, given: Record<string, unknown>) => ask<Tried>("POST", `/agents/${e(name)}/try`, { call, with: given }),
  file: (name: string, path: string, signal?: AbortSignal) => ask<{ text: string }>("GET", `/agents/${e(name)}/files/${path.split("/").map(e).join("/")}`, undefined, signal),
  /** A file as its own bytes. The answer says where it is kept. */
  put: async (name: string, path: string, file: Blob) => { let res: Response; try { res = await fetch(`/api/agents/${e(name)}/files/${path.split("/").map(e).join("/")}`, { method: "PUT", body: file, headers: { "content-type": "application/octet-stream" } }); } catch { throw new Refused(0, "The server on this machine is not answering."); } const got = await res.json().catch(() => ({})) as { path?: string; error?: string }; if (!res.ok) throw new Refused(res.status, got.error ?? `${path} could not be saved.`); return { path: got.path ?? path }; },
  own: (name: string, text: string) => ask<{ platform: string; calls: number }>("POST", "/own", { name, text }),
};
