// The stand-in for the screens outside one agent: agents made, the library's counts, connections and settings.
//   PATCHBAY_COMPANY=14 node dev/server.ts   the company has made 14 more agents, up to 21
//   PATCHBAY_COMPANY=none                    nobody has made or signed in to anything yet
import { fileURLToPath } from "node:url";
import { readdirSync, readFileSync } from "node:fs";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import type { Effect, Operation } from "../../../src/catalogue/types.ts";
import type { Guest, Library, Parts, Settings } from "../../../src/server/api.ts";
import type { House } from "../../../src/options/types.ts";
import { LIST } from "../platforms.ts";
import type { ConnectEvent } from "../../../src/server/connect.ts";
import { bookNames, openBook } from "../../../src/rules/file.ts";
import { connect } from "./connect.ts";
import { examples } from "./examples.ts";
import { versions } from "./versions.ts";
import { fact } from "../../../src/options/company.ts";
import { option } from "../../../src/options/index.ts";
import { wrong } from "../../../src/options/kinds.ts";
import { forCompany } from "../../../src/options/shown.ts";
import { HOUR, ME, PEOPLE, company } from "./world.ts";
import { known } from "../calls.ts";
import { toolFor } from "../session.ts";
import { shelf as shelfOf } from "../shelf.ts";

interface Held { blueprint: Blueprint; revision: number; changed: number; written?: string; tests?: { passed: number; of: number } }
interface World { bases: () => Library["bases"]; save: (name: string, b: Blueprint) => unknown; problems: (b: Blueprint) => number; tell: (e: ConnectEvent) => void; agents: Map<string, Held>; chaser: Blueprint; calls: (id: string) => Operation[]; shelf: () => { platforms: number; calls: number }; workers: () => Parts["workers"] }
interface Ask { path: string; q: URLSearchParams; method: string; body: any; send: (body: unknown, status?: number) => void }

const ASKS = new URL("../../../trials/asks/", import.meta.url), ROOT = fileURLToPath(new URL("../../../", import.meta.url)); let jobs = 0;
const NAMES = new Map<string, string>([...LIST, ...((d: { platforms?: { id: string; name: string }[] } | { id: string; name: string }[]) => Array.isArray(d) ? d : d.platforms ?? [])(JSON.parse(readFileSync(new URL("../../../catalogue/platforms.json", import.meta.url), "utf8")))].map((p) => [p.id, p.name]));
const jobsOf = () => jobs ||= readdirSync(ASKS).filter((f) => f.endsWith(".json")).reduce((n, f) => { const d = JSON.parse(readFileSync(new URL(f, ASKS), "utf8")) as unknown[] | { asks?: unknown[] }; return n + (Array.isArray(d) ? d : d.asks ?? []).length; }, 0);

/** What a few platforms tell of. For the others there is no list, and the page lets it be typed. */
const EVENTS: Record<string, [id: string, says: string, record: string][]> = {
  shopify: [["orders/create", "An order is placed", "order"], ["orders/paid", "An order is paid", "order"], ["orders/fulfilled", "An order is fulfilled", "order"], ["orders/cancelled", "An order is cancelled", "order"], ["refunds/create", "A refund is made", "refund"], ["products/update", "A product is changed", "product"], ["customers/create", "A customer is added", "customer"]],
  docusign: [["envelope.sent", "An envelope is sent", "envelope"], ["envelope.completed", "Everybody has signed an envelope", "envelope"], ["envelope.declined", "Somebody declines to sign", "envelope"], ["envelope.voided", "An envelope is withdrawn", "envelope"]],
  xero: [["invoice.created", "An invoice is made", "invoice"], ["invoice.updated", "An invoice is changed", "invoice"], ["contact.created", "A contact is added", "contact"], ["contact.updated", "A contact is changed", "contact"]],
};

/** What each looks up first, where the first of its lists would not be it. */
const LOOKS: Record<string, string> = { hubspot: "hubspot.companies.list", "google-drive": "google-drive.files.list", xero: "xero.accounting.quotes.list", shopify: "shopify.admin.orders.list", intercom: "intercom.tickets.search", "google-calendar": "google-calendar.events.list" };

export function app(w: World) {
  const T0 = Date.now(), none = process.env.PATCHBAY_COMPANY === "none"; if (none) w.agents.clear();
  else company(w.chaser, Number(process.env.PATCHBAY_COMPANY ?? 2)).forEach((b, i) => {
    // One action each, so that nothing hangs loose.
    const ways = shelfOf(known, b); b.platforms = b.platforms.map(({ id }) => { const has = ways.platform(id)?.auth?.map((a) => a.kind) ?? []; return has.includes("oauth-code") ? { id, as: "person", auth: "oauth-code" } : { id, as: "service", auth: has[0] ?? "key" }; });
    const reads = b.platforms.flatMap((p) => { const all = ways.calls(p.id).filter((o) => o.effect === "read"), op = all.find((o) => o.id === LOOKS[p.id]) ?? all.find((o) => o.id.endsWith(".list") && !o.params.some((x) => x.required)) ?? all[0]; return op ? [op] : []; });
    b.tools = reads.map((o) => toolFor(o.id, b)); b.tests = b.tools.slice(0, 3).map((t, n) => ({ name: `Looks in ${ways.platform(b.platforms[n]!.id)?.name ?? b.platforms[n]!.id}`, say: [t.use.replace(/\.$/, "")], then: [{ calls: reads[n]!.id }] }));
    w.agents.set(b.name, { blueprint: b, revision: 1 + i % 7, changed: T0 - (i + 2) * 31 * HOUR, ...(i % 5 === 1 ? {} : { written: `out/${b.name}` }), tests: { passed: i % 9 === 4 ? 2 : 3, of: 3 } });
  });

  const house: House = { patchbay: 1, name: "tarnbrook", title: none ? "" : "Tarnbrook Joinery", set: none ? {} : { "company.zone": "Europe/London", "company.currency": "GBP" }, fixed: [] }, keyed = new Set<string>(), dropped = new Set<string>();
  const settings = (): Settings => ({ house, options: forCompany(house), people: PEOPLE, groups: [...new Set(PEOPLE.flatMap((p) => p.groups))].map((id) => ({ id, about: "", people: PEOPLE.filter((p) => p.groups.includes(id)).length })), models: [dropped.has("anthropic") || none && !keyed.has("anthropic") ? { through: "anthropic", state: "not signed in" } : { through: "anthropic", state: "ready", says: "With the key in this machine's keychain" }, { through: "bedrock", state: "not looked" }, { through: "foundry", state: "not signed in" }], workers: w.workers() });
  const users = (id: string) => [...w.agents.values()].filter((h) => h.blueprint.platforms.some((p) => p.id === id)).map((h) => h.blueprint.name);
  const signed = connect({ none, users, uses: (name) => w.agents.get(name)?.blueprint.platforms.map((p) => p.id), nameOf: (id) => NAMES.get(id), tell: w.tell });
  const back = versions(w);
  const library = (): Library => ({ ...w.shelf(), jobs: jobsOf(), bases: w.bases().map((b) => ({ ...b, agents: [...w.agents.values()].filter((h) => h.blueprint.knowledge?.some((k) => k.base === b.name)).map((h) => h.blueprint.name) })), books: bookNames(ROOT).flatMap((name) => { const b = openBook(ROOT, name)?.book; return b ? [{ name, title: b.title, about: b.about, rules: b.rules.length, agents: [...w.agents.values()].filter((h) => h.blueprint.rules.books?.includes(name)).map((h) => h.blueprint.name) }] : []; }), flows: [...w.agents.values()].flatMap((h) => (h.blueprint.flows ?? []).map((f) => ({ id: f.id, title: f.title, about: f.about, agent: h.blueprint.name, steps: f.steps.length }))) });
  /** What a platform can do, with no agent in mind. */
  const calls = (id: string, q: URLSearchParams) => {
    const ops = w.calls(id), of = new Map<string, Partial<Record<Effect, number>>>(), words = (q.get("q") ?? "").toLowerCase().split(/\s+/).filter(Boolean), record = q.get("record"); if (!words.length && record === null) { for (const o of ops) { const c = of.get(o.record) ?? of.set(o.record, {}).get(o.record)!; c[o.effect] = (c[o.effect] ?? 0) + 1; } return [...of].map(([r, c]) => ({ record: r, calls: c })).sort((a, b) => a.record.localeCompare(b.record, "en-GB")); }
    return ops.filter((o) => words.length ? words.every((x) => `${o.title} ${o.record} ${o.call.path}`.toLowerCase().includes(x)) : o.record === record).slice(0, 400).map((o) => ({ id: o.id, title: o.title, effect: o.effect, method: o.call.method, path: o.call.path, record: o.record, ...(o.deprecated ? { deprecated: true } : {}) }));
  };

  let guests: Guest[] = none ? [] : [{ id: "g1", name: "Orla Fenwick", may: { "*": "try", "quote-builder": "change" }, since: "2026-11-02T09:00:00Z", last: "2026-12-23" }, { id: "g2", name: "Petra Lowden", may: { "ticket-triage": "try" }, since: "2026-12-01T09:00:00Z" }];
  const whole = examples(ROOT, { names: () => w.agents.keys(), add: (b) => { w.agents.set(b.name, { blueprint: b, revision: 0, changed: Date.now() }); return w.save(b.name, b); }, tell: (e) => w.tell(e as never) });
  return async ({ path, q, method, body, send }: Ask): Promise<boolean> => {
    const guest = path.match(/^\/api\/people(?:\/(\w+))?$/); if (guest) {
      if (!guest[1]) { if (method === "POST") { const name = String(body.name ?? "").trim(); if (!name) { send({ error: "Say who it is" }, 400); return true; } const person: Guest = { id: `g${Date.now()}`, name, may: body.may ?? { "*": "try" }, since: new Date().toISOString() }; guests = [...guests, person]; send({ person, open: `/?key=${"stand-in-key".repeat(2)}` }); } else send(guests); return true; }
      if (method === "DELETE") { guests = guests.filter((g) => g.id !== guest[1]); send({}); return true; } guests = guests.map((g) => g.id === guest[1] ? { ...g, ...(body.name ? { name: body.name } : {}), ...(body.may ? { may: body.may } : {}) } : g); send(guests.find((g) => g.id === guest[1]) ?? { error: "There is nobody by that name" }); return true;
    }
    if (path === "/api/settings") { if (method === "PATCH") { for (const [k, v] of Object.entries(body.set ?? {})) { const o = option(k), w = v === null ? undefined : o ? wrong(o.value, v) : fact(k) ? fact(k)!.wrong(v) : "there is no such setting"; if (w) { send({ error: `${o?.label ?? fact(k)?.label ?? k}: ${w}` }, 400); return true; } } if (typeof body.title === "string") house.title = body.title; for (const [k, v] of Object.entries(body.set ?? {})) if (v === null) delete house.set[k]; else house.set[k] = v; if (Array.isArray(body.fixed)) house.fixed = body.fixed; } send(settings()); return true; }
    const key = path.match(/^\/api\/models\/(\w+)$/); if (key && method === "DELETE") { keyed.delete(key[1]!); dropped.add(key[1]!); send({}); return true; } if (key && method === "POST") { dropped.delete(key[1]!); if (!String(body.key ?? "").trim()) send({ error: "There is no key in that." }, 400); else { keyed.add(key[1]!); send({}); } return true; }
    if (path === "/api/me") { send({ id: ME.id, name: ME.name, owner: true, may: { "*": "change" } }); return true; }
    if (path === "/api/library") { send(library()); return true; }
    if (await whole({ path, method, body, send })) return true;
    const p = path.match(/^\/api\/platforms\/([^/]+)\/calls$/); if (p) { if (NAMES.has(p[1]!)) send(calls(p[1]!, q)); else send({ error: `No platform called ${p[1]}` }, 404); return true; }
    const ev = path.match(/^\/api\/platforms\/([^/]+)\/events$/); if (ev) { if (NAMES.has(ev[1]!)) send((EVENTS[ev[1]!] ?? []).map(([id, says, record]) => ({ id, says, record }))); else send({ error: `No platform called ${ev[1]}` }, 404); return true; }
    const r = path.match(/^\/api\/rules(?:\/([^/]+))?$/); if (r && method === "GET") { if (!r[1]) { send(library().books); return true; } const b = openBook(ROOT, r[1]); if (b?.book) send(b.book); else send({ error: `No rule book called ${r[1]}` }, 404); return true; }
    if (back(path, method, send)) return true;
    return path.startsWith("/api/connections") && signed.answer(path, q, method, body, send);
  };
}
