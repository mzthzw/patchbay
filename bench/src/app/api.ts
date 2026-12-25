// What the screens outside one agent ask of the server. Shapes: src/server/api.ts.
import type { AgentFull, Guest, Library, Settings, Version, VersionFull } from "../../../src/server/api.ts";
import type { Connection, Started } from "../../../src/server/connect.ts";
import type { Effect } from "../../../src/catalogue/types.ts";
import type { RuleBook } from "../../../src/rules/types.ts";
import type { BaseRead, Example } from "../../../src/server/examples.ts";
import type { JobRow, Jobs } from "../reading/shapes.ts";
import type { Where } from "../../../src/guide/types.ts";
import { ask, whole } from "../data/api.ts";
export { ask };

export type { AgentFull, Connection, Library, Settings, RuleBook, Version, VersionFull };
/** PATCH /settings. A value of null takes the company's own away. Kept by the first questions: company.currency, .zone, .week, .hours, .signs, .platforms and model.through. */
export interface HousePatch { title?: string; set?: Record<string, unknown>; fixed?: string[] }
/** GET /platforms/:id/calls : one for each kind of record. With ?record= or ?q= : CallRow[], at most 400. */
export interface CallsOf { record: string; calls: Partial<Record<Effect, number>> }
export interface CallRow { id: string; title: string; effect: Effect; method: string; path: string; record: string; deprecated?: true }
const e = encodeURIComponent;
export const from = {
  connections: () => ask<Connection[]>("GET", "/connections"),
  /** One platform, signed in to or not: a row for each account it has, with the ways in. */
  connection: (platform: string, agent?: string) => ask<Connection[]>("GET", `/connections?${new URLSearchParams({ platform, ...(agent ? { agent } : {}) })}`),
  signIn: (platform: string, body: { way: string; to: "sandbox" | "live"; whose: "person" | "service"; fields: Record<string, string> }) => ask<Started>("POST", `/connections/${e(platform)}/start`, body),
  check: (platform: string) => ask<unknown>("POST", `/connections/${e(platform)}/check`),
  confirm: (platform: string, need: string, done: boolean) => ask<unknown>("POST", `/connections/${e(platform)}/confirm`, { need, done }),
  signOut: (platform: string, whose: "person" | "service") => ask<unknown>("DELETE", `/connections/${e(platform)}?whose=${whose}`),
  settings: () => ask<Settings>("GET", "/settings"),
  keepSettings: (patch: HousePatch) => ask<Settings>("PATCH", "/settings", patch),
  /** Kept sealed on the machine the server runs on, and never given back. */
  modelKey: (through: string, key: string) => ask<unknown>("POST", `/models/${e(through)}`, { key }),
  dropModelKey: (through: string) => ask<unknown>("DELETE", `/models/${e(through)}`),
  guests: () => ask<Guest[]>("GET", "/people"),
  /** `open` has the key in it. It is in this one answer and nowhere else. */
  addGuest: (g: Pick<Guest, "name" | "may">) => ask<{ person: Guest; open: string }>("POST", "/people", g),
  changeGuest: (id: string, g: Partial<Pick<Guest, "name" | "may">>) => ask<Guest>("PATCH", `/people/${e(id)}`, g),
  endGuest: (id: string) => ask<unknown>("DELETE", `/people/${e(id)}`),
  job: (id: string) => ask<JobRow>("GET", `/library/jobs/${id.split("/").map(e).join("/")}`),
  jobsWith: (platform: string) => ask<Jobs>("GET", `/library/jobs?${new URLSearchParams({ q: platform, limit: "40" })}`),
  library: () => ask<Library>("GET", "/library"),
  examples: () => ask<Example[]>("GET", "/library/examples"),
  /** `instead`: for each thing whose name is taken here, "here" or another name for the one that comes. Answered once the knowledge that came along has been read: `read` says how that went. */
  copyExample: (id: string, body: { title: string; instead: Record<string, string> }) => ask<{ name: string; title: string; read: BaseRead[] }>("POST", `/library/examples/${e(id)}`, body),
  records: (platform: string) => ask<CallsOf[]>("GET", `/platforms/${e(platform)}/calls`),
  calls: (platform: string, want: string) => ask<CallRow[]>("GET", `/platforms/${e(platform)}/calls?${want}`),
  book: (name: string) => ask<RuleBook>("GET", `/rules/${e(name)}`),
  jobs: (q: string, area: string, limit: number) => ask<Jobs>("GET", `/library/jobs?${new URLSearchParams({ q, area, limit: String(limit) })}`),
  versions: (name: string) => ask<Version[]>("GET", `/agents/${e(name)}/versions`),
  version: (name: string, revision: string) => ask<VersionFull>("GET", `/agents/${e(name)}/versions/${e(revision)}`),
  back: (name: string, revision: string) => whole<AgentFull>(name, "POST", `/versions/${e(revision)}/back`),
  remove: (name: string) => ask<unknown>("DELETE", `/agents/${e(name)}`),
  where: (name: string) => ask<Where>("GET", `/agents/${e(name)}/guide`),
  answer: (name: string, body: unknown) => ask<{ agent: AgentFull; where: Where; did: string[] }>("POST", `/agents/${e(name)}/guide`, body),
};
