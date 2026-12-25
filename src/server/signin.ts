// Signing in to real platforms, and handing a sign-in to the call that needs it. Secrets are in the vault and nowhere else;
// what may be read lies in ~/.patchbay/connections.json. One person's sign-in is never used for another, nor for work
// that runs with nobody there.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentsIn, openAgent } from "../blueprint/agents.ts";
import type { Shelf } from "../blueprint/shelf.ts";
import { madeOf } from "../blueprint/used.ts";
import type { Auth, Operation, Platform } from "../catalogue/types.ts";
import { enough, scopesFor } from "../catalogue/scopes.ts";
import { Mistake, type Told } from "../cli/types.ts";
import { liveLine } from "../runtime/live.ts";
import type { Login, Logins, Whose } from "../runtime/logins.ts";
import { askToken, authorizeAt, deviceCode, devicePoll, netOf, pkce, random, renew, serverAt, Turned, type App, type Net, type Renewal, type Tokens } from "../runtime/oauth.ts";
import type { Credential } from "../runtime/signed.ts";
import { signed } from "../runtime/signed.ts";
import { answer, build, WireError, type Base, type Transport } from "../runtime/wire.ts";
import type { Connection, Started } from "./connect.ts";
import { Refusal } from "./route.ts";
import type { Vault } from "./vault.ts";
import { bare, extrasOf, fits, isId, isSecret, ownServer, shownWay, waysOf, type WayIn } from "./ways.ts";

type Slot = "person" | "service"; type To = "sandbox" | "live";
export const OWNER = "owner";
/** One sign-in, less its secrets. */
interface Row {
  platform: string; whose: Slot; to: To; way: string; name: string; state: "connected" | "broken";
  account?: string; as?: string; until?: string; renews?: boolean; checked?: string; given?: string[]; says?: string; fix?: string;
  /** The address the platform had then. A sign-in is not sent to a platform whose address was changed since. */
  home: string; base: Base; fields: Record<string, string>; saved: { name: string; at: string }[];
}
interface Kept { rows: Row[]; done: Record<string, boolean> }
interface Token { token: string; refresh?: string; until?: number }
interface Pending { platform: string; whose: Slot; to: To; way: WayIn; fields: Record<string, string>; secret: Record<string, string>; until: number; stop: AbortController; verifier?: string; back?: string; scopes: string[]; at?: string }
type Got = { ok: true; value: unknown } | { ok: false; status: number; says: string };
export interface SignInOptions { root: string; shelf: Shelf; vault: Vault; tell(e: Told): void; net?: Net; line?: (p: Platform) => Transport; /** Milliseconds, and how to wait. Set by tests. */ wait?: (ms: number) => Promise<void> }

const MINUTES = 10 * 60_000, SOON = 60_000;

export class SignIns {
  #o: SignInOptions; #net: Net; #at: string; #pending = new Map<string, Pending>(); #inUse = new Set<string>(); #turns = new Map<string, Promise<Token | undefined>>();
  /** Where vendors send people back to. The server sets its own port. */
  back = "http://localhost:8800/connect/back";
  constructor(o: SignInOptions) { this.#o = o; this.#net = o.net ?? netOf(); this.#at = join(o.vault.home, "connections.json"); }

  // ---- kept
  #read(): Kept { try { return existsSync(this.#at) ? (JSON.parse(readFileSync(this.#at, "utf8")) as Kept) : { rows: [], done: {} }; } catch { return { rows: [], done: {} }; } }
  #write(f: (k: Kept) => void): void { const k = this.#read(); f(k); mkdirSync(this.#o.vault.home, { recursive: true, mode: 0o700 }); const half = `${this.#at}.${process.pid}.part`; writeFileSync(half, JSON.stringify(k, null, 1), { mode: 0o600 }); renameSync(half, this.#at); }
  #row(platform: string, whose: Slot): Row | undefined { return this.#read().rows.find((r) => r.platform === platform && r.whose === whose); }
  #put(row: Row): void { this.#write((k) => { k.rows = [...k.rows.filter((r) => r.platform !== row.platform || r.whose !== row.whose), row]; }); }
  #platform(id: string): Platform { const p = this.#o.shelf.platform(id); if (!p) throw new Refusal(404, `There is no platform "${id}"`); return p; }
  async #secrets(platform: string, way: string, to: To): Promise<Record<string, string>> { const v = await this.#o.vault.get(`app/${platform}/${way}/${to}`); return v ? (JSON.parse(v) as Record<string, string>) : {}; }
  /** The vendor's words with everything secret taken out. */
  async #clean(s: string, more: Record<string, string> = {}): Promise<string> { let t = s; for (const x of [...(await this.#o.vault.values()), ...Object.values(more)]) if (x.length > 3) t = t.replaceAll(x, "[secret]").replaceAll(encodeURIComponent(x), "[secret]"); return t.slice(0, 400); }

  // ---- shown
  /** What was read of the agents, while one list is made and no longer: a list asks the same of each agent once for every platform in it. */
  #held: { uses?: { name: string; ids: Set<string> }[]; made: Map<string, ReturnType<typeof madeOf> | undefined> } | undefined;
  #reading<T>(f: () => T): T { if (this.#held) return f(); this.#held = { made: new Map() }; try { return f(); } finally { this.#held = undefined; } }
  #uses(): { name: string; ids: Set<string> }[] {
    const have = this.#held?.uses; if (have) return have;
    const all = agentsIn(this.#o.root).flatMap((name) => { try { return [{ name, ids: new Set(openAgent(this.#o.root, name).sheet.blueprint.platforms.map((p) => p.id)) }]; } catch { return []; } });
    if (this.#held) this.#held.uses = all;
    return all;
  }
  #made(name: string): ReturnType<typeof madeOf> | undefined {
    const held = this.#held?.made; if (held?.has(name)) return held.get(name);
    let m: ReturnType<typeof madeOf> | undefined; try { m = madeOf(this.#o.root, name, this.#o.shelf, { anyway: true }); } catch { /* An agent that cannot be read asks for nothing. */ }
    held?.set(name, m); return m;
  }
  #users(id: string): string[] { return this.#uses().filter((a) => a.ids.has(id)).map((a) => a.name); }
  /** The calls agents make of it. Where no agent uses it yet, one that says who is signed in. */
  #calls(id: string): Operation[] {
    const all = new Map<string, Operation>();
    for (const n of this.#users(id)) try { const m = this.#made(n); for (const c of m?.calls.calls(id) ?? []) { const op = m!.calls.get(c.id); if (op) all.set(op.id, op); } } catch { /* Nor one whose calls cannot be read. */ }
    if (!all.size) { const op = this.#guess(id); if (op) all.set(op.id, op); }
    return [...all.values()];
  }
  #ways(p: Platform): WayIn[] { return waysOf(p, this.#o.shelf.facts(p.id), { back: this.back, scopes: scopesFor(this.#calls(p.id)), server: ownServer(this.#o.root, p.id) }); }
  #shown(id: string, whose: Slot, row = this.#row(id, whose), waiting = this.#waiting(id, whose)): Connection { return this.#reading(() => this.#showing(id, whose, row, waiting)); }
  #showing(id: string, whose: Slot, row: Row | undefined, waiting: Pending | undefined): Connection {
    const p = this.#platform(id), f = this.#o.shelf.facts(id), done = this.#read().done, ways = this.#ways(p), way = ways.find((w) => w.id === (waiting?.way.id ?? row?.way)), given = row?.given && new Set(row.given), missing = given ? scopesFor(this.#calls(id).filter((c) => !enough(c.scopes, given))) : [];
    const kept = new Set(row?.saved.map((s) => s.name)), full = ways.map((w) => ({ ...shownWay(w), fields: w.fields.map((x) => (row?.way === w.id && (kept.has(x.name) || row.fields[x.name]) ? { ...x, kept: true as const } : x)) }));
    return {
      platform: id, whose, agents: this.#users(id), state: waiting ? "waiting" : row?.state ?? "practice", ...(row || waiting ? { to: waiting?.to ?? row!.to, way: way?.name ?? row?.name ?? "" } : {}),
      ...(row?.account ? { account: row.account } : {}), ...(row?.as ? { as: row.as } : {}), ...(row?.until ? { until: row.until } : {}), ...(row?.renews !== undefined ? { renews: row.renews } : {}), ...(row?.checked ? { checked: row.checked } : {}),
      ...(row?.given ? { given: row.given, missing } : {}), ...(row?.says ? { says: row.says } : {}), ...(row?.fix ? { fix: row.fix } : {}), ...(row?.saved.length ? { saved: row.saved } : {}),
      needs: (f?.before ?? []).map((n) => ({ ...n, done: done[`${id}.${n.id}`] === undefined ? "ask" as const : done[`${id}.${n.id}`] ? "yes" as const : "no" as const })), ways: full, ...(f?.sandbox ? { sandbox: { name: f.sandbox.name, get: f.sandbox.get, free: f.sandbox.free } } : {}),
      ...(way && (way.as === "service" || whose === "service") ? { apart: { says: `What this sign-in may do in ${p.name} does not follow the rights of whoever asks. Only what is set here holds the agent.`, from: way.from } } : {}),
    };
  }
  #waiting(id: string, whose: Slot): Pending | undefined { return [...this.#pending.values()].find((p) => p.platform === id && p.whose === whose && p.until > Date.now()); }
  list(o: { agent?: string | undefined; platform?: string | undefined } = {}): Connection[] { return this.#reading(() => this.#list(o)); }
  #list(o: { agent?: string | undefined; platform?: string | undefined }): Connection[] {
    if (o.platform && !this.#o.shelf.platform(o.platform)) throw new Refusal(404, `There is no platform "${o.platform}"`);
    const slots = (id: string, first: Slot) => { const have = (["person", "service"] as const).filter((w) => this.#row(id, w) || this.#waiting(id, w)); return have.length ? have : [first]; };
    if (o.agent) return openAgent(this.#o.root, o.agent).sheet.blueprint.platforms.filter((p) => !o.platform || p.id === o.platform).flatMap((p) => { const want = p.as === "service" ? "service" as const : "person" as const; return [...new Set([want, ...slots(p.id, want)])].map((w) => this.#shown(p.id, w)); });
    if (o.platform) return slots(o.platform, "person").map((w) => this.#shown(o.platform!, w));
    const all = [...this.#read().rows, ...this.#pending.values()].map((r) => `${r.platform} ${r.whose}`);
    return [...new Set(all)].map((k) => { const [id, w] = k.split(" ") as [string, Slot]; return this.#o.shelf.platform(id) ? this.#shown(id, w) : undefined; }).filter((c) => !!c);
  }
  #say(platform: string, whose: Slot): Connection { const connection = this.#shown(platform, whose); this.#o.tell({ type: "connection", platform, connection }); return connection; }

  // ---- in
  async start(id: string, b: { way?: unknown; to?: unknown; whose?: unknown; fields?: unknown }): Promise<Started> {
    const p = this.#platform(id), way = this.#ways(p).find((w) => w.id === b.way), to: To = b.to === "live" ? "live" : "sandbox"; if (!way) throw new Mistake(`${p.name} has no way in called "${String(b.way ?? "")}"`, [`patchbay connect ${id}`]);
    if (way.cannot) throw new Mistake(way.cannot);
    const whose: Slot = b.whose === "service" || (b.whose === undefined && way.as === "service") ? "service" : "person", sent = b.fields ?? {}; if (typeof sent !== "object" || sent === null || Array.isArray(sent)) throw new Mistake("The fields are named values");
    const had = this.#row(id, whose), hadSecret = await this.#secrets(id, way.id, to), fields: Record<string, string> = {}, secret: Record<string, string> = {}, missing: { name: string; label: string }[] = [];
    for (const n of Object.keys(sent)) if (!way.fields.some((f) => f.name === n)) throw new Mistake(`This way in has no field "${n}"`);
    const doing = this.#waiting(id, whose), paste = way.back === "paste";
    for (const f of way.fields) {
      const raw = (sent as Record<string, unknown>)[f.name]; if (raw !== undefined && (typeof raw !== "string" || raw.length > 20_000 || /[\0-\x08]/.test(raw))) throw new Mistake(`${f.label} is a text`);
      const v = (raw as string | undefined)?.trim() || (f.secret ? hadSecret[f.name] : had?.way === way.id ? had.fields[f.name] : undefined) || (doing?.way.id === way.id && !f.secret ? doing.fields[f.name] : undefined);
      if (v) (f.secret ? secret : fields)[f.name] = v; else if (!f.optional && !(paste && f.name === "code")) missing.push({ name: f.name, label: f.label });
    }
    if (missing.length) throw new Refusal(422, `Still needed: ${missing.map((m) => m.label).join(", ")}`, { fields: missing.map((m) => m.name) });
    const code = secret.code ?? fields.code; delete secret.code; delete fields.code;
    unfold(way, fields, secret);
    const base = this.#baseFor(p, way, to, { ...fields, ...secret }, fields), scopes = this.#scopes(way, base);
    const pending: Pending = { platform: id, whose, to, way, fields, secret, until: Date.now() + MINUTES, stop: new AbortController(), scopes };
    const url = (t: string) => fill(t, base, p, way);
    try {
      if (way.auth === "oauth-code") {
        const how = way.how as Extract<Auth, { kind: "oauth-code" }>;
        if (way.kind === "device") {
          const at = ownServer(this.#o.root, id)?.public as { device?: string } | undefined, server = at?.device ? undefined : await serverAt(this.#net, new URL(url(how.token)).origin).catch(() => undefined), device = at?.device ? url(at.device) : server?.device;
          if (!device) throw new Mistake(`${p.name} takes a typed code, but does not say at which address one is asked for. Use another way in.`);
          const app = appOf(pending)!, d = await deviceCode(this.#net, device, app.id, scopes); this.#begin(random(), { ...pending, until: d.until });
          const mine = [...this.#pending].find(([, x]) => x.platform === id && x.whose === whose)!;
          void devicePoll(this.#net, url(how.token), d, app, this.#o.wait ?? ((ms) => new Promise((r) => setTimeout(r, ms).unref())), mine[1].stop.signal).then((t) => this.#finish(mine[1], t), async (e) => { if (mine[1].stop.signal.aborted) return; await this.#failed(mine[1], e); }).finally(() => { this.#pending.delete(mine[0]); if (!mine[1].stop.signal.aborted) this.#say(id, whose); });
          this.#say(id, whose);
          return { code: d.show, at: d.at };
        }
        if (paste && code) {
          // Some vendors show a code to be copied, and send nobody back.
          const [state, was] = [...this.#pending].find(([, x]) => x.platform === id && x.whose === whose) ?? []; if (state) this.#pending.delete(state);
          const t = await askToken(this.#net, url(how.token), { grant_type: "authorization_code", code, ...(was?.verifier ? { code_verifier: was.verifier } : {}) }, appOf(pending));
          return { connection: await this.#finish(pending, t) };
        }
        const { verifier, challenge } = pkce(), state = random(), ask = Object.fromEntries([...(way.lasts ?? "").matchAll(/\b([a-z_]+)=([a-z]+)\b/g)].map((m) => [m[1]!, m[2]!])); if (ask.access_type === "offline") ask.prompt = "consent";
        this.#begin(state, { ...pending, verifier, at: url(how.authorize), ...(paste ? {} : { back: this.back }) });
        this.#say(id, whose);
        return { open: authorizeAt(url(how.authorize), { client: appOf(pending)!.id, back: paste ? undefined : this.back, state, challenge, scopes, ask }) };
      }
      const token = way.auth === "oauth-client" || way.auth === "jwt" ? await renew(this.#net, renewalOf(way, { fields, secret, scopes }, url((way.how as { token: string }).token))!) : undefined;
      return { connection: await this.#finish(pending, token) };
    } catch (e) { throw await this.#refused(p, e, secret); }
  }
  #begin(state: string, p: Pending): void { for (const [s, x] of this.#pending) if ((x.platform === p.platform && x.whose === p.whose) || x.until < Date.now()) { x.stop.abort(); this.#pending.delete(s); } this.#pending.set(state, p); }
  async #refused(p: Platform, e: unknown, secret: Record<string, string>): Promise<Error> {
    if (e instanceof Mistake || e instanceof Refusal) return e;
    if (e instanceof Turned && e.code !== "unreached") return new Refusal(422, `${p.name} did not take that. It answered: ${await this.#clean(e.message, secret)}`);
    if (e instanceof WireError) return new Refusal(422, await this.#clean(e.message, secret));
    return new Refusal(422, `${p.name} could not be reached, so nothing was kept`);
  }
  async #failed(p: Pending, e: unknown): Promise<string> {
    const platform = this.#platform(p.platform), says = (await this.#refused(platform, e, p.secret)).message, had = this.#row(p.platform, p.whose);
    // One that worked goes on working. The new one is not put in its place.
    if (had?.state !== "connected") this.#put({ platform: p.platform, whose: p.whose, to: p.to, way: p.way.id, name: p.way.name, state: "broken", home: platform.host, base: {}, fields: p.fields, saved: [], checked: new Date().toISOString(), says, fix: "Sign in again" });
    return says;
  }

  /** Where the vendor sends somebody back. It stands on the state alone, which is used once. */
  async came(q: URLSearchParams): Promise<{ title: string; says: string; ok: boolean }> {
    const state = q.get("state") ?? "", p = this.#pending.get(state); this.#pending.delete(state);
    if (!p || p.until < Date.now() || !p.at) return { title: "That sign-in was not begun here", says: p ? "It was left for more than ten minutes. Go back to Patchbay and begin again." : "It was used already, or it came from somewhere else, so nothing was done with it. Go back to Patchbay and begin again.", ok: false };
    const platform = this.#platform(p.platform), how = p.way.how as Extract<Auth, { kind: "oauth-code" }>;
    try {
      const error = q.get("error"); if (error) throw new Turned((q.get("error_description") ?? error).slice(0, 300), error);
      const code = q.get("code"), iss = q.get("iss"), base = this.#baseFor(platform, p.way, p.to, { ...p.fields, ...p.secret }, p.fields), token = fill(how.token, base, platform, p.way);
      if (!code) throw new Turned("it sent no code back"); if (iss && ![p.at, token].some((u) => sameHome(iss, u))) throw new Turned(`the answer came from another sign-in (${hostSaid(iss)}), so it was not used`);
      const t = await askToken(this.#net, token, { grant_type: "authorization_code", code, redirect_uri: p.back, code_verifier: p.verifier }, appOf(p)), extra = Object.fromEntries([...q].filter(([k]) => !/^(code|state|iss|scope|session_state)$/.test(k)));
      const c = await this.#finish(p, { ...t, more: { ...extra, ...t.more } });
      return { title: `Signed in to ${platform.name}`, says: `${c.account ?? c.as ? `As ${c.as ?? c.account}. ` : ""}You can close this and go back to Patchbay.`, ok: true };
    } catch (e) { const says = await this.#failed(p, e); this.#say(p.platform, p.whose); return { title: `${platform.name} did not sign you in`, says: `${says}. Go back to Patchbay and try again.`, ok: false }; }
  }

  /** Proves it with one read and keeps it. Nothing is kept of one that does not work. */
  async #finish(p: Pending, t: Tokens | undefined): Promise<Connection> {
    const platform = this.#platform(p.platform), had = this.#row(p.platform, p.whose), old = had?.way === p.way.id && had.to === p.to ? await this.#token(p.platform, p.whose) : undefined;
    const token: Token | undefined = t && { token: t.token, ...(t.refresh ?? old?.refresh ? { refresh: t.refresh ?? old!.refresh! } : {}), ...(t.until ? { until: t.until } : {}) }, base = this.#baseFor(platform, p.way, p.to, { ...p.fields, ...p.secret }, p.fields), now = new Date().toISOString();
    if (t) this.#came(platform, base, t.more);
    const row: Row = { platform: p.platform, whose: p.whose, to: p.to, way: p.way.id, name: p.way.name, state: "connected", home: platform.host, base, fields: p.fields, saved: Object.keys(p.secret).map((name) => ({ name, at: now })), checked: now };
    if (t) { if (t.until) row.until = new Date(t.until).toISOString(); const known = t.scopes ?? (p.scopes.length ? p.scopes : undefined); if (known) row.given = known; row.renews = !!renewalOf(p.way, { fields: p.fields, secret: p.secret, scopes: p.scopes, refresh: token?.refresh }, "https://here"); }
    const login = { ...this.#loginOf(platform, p.way, row, p.secret, token) };
    await this.#prove(platform, p.way, row, login, p.secret);
    if (Object.keys(p.secret).length) await this.#o.vault.set(`app/${p.platform}/${p.way.id}/${p.to}`, JSON.stringify(p.secret));
    if (token) await this.#o.vault.set(`login/${p.platform}/${p.whose}`, JSON.stringify(token)); else await this.#o.vault.delete(`login/${p.platform}/${p.whose}`);
    this.#put(row); this.#pending.forEach((x, s) => { if (x === p) this.#pending.delete(s); });
    return this.#say(p.platform, p.whose);
  }

  // ---- what goes with every call
  #baseFor(p: Platform, way: WayIn, to: To, all: Record<string, string>, open: Record<string, string>): Base {
    const facts = this.#o.shelf.facts(p.id), extra = extrasOf(p, facts), where: Record<string, string> = {}, names = Object.keys(open), used = new Set<string>(), host = to === "sandbox" ? facts?.sandbox?.host : undefined;
    for (const b of p.blanks) { const f = fits(names, b.name); if (f) { where[b.name] = inPlace(open[f]!, b.name, p); used.add(f); } }
    // One blank left and one field left that is no part of the sign-in are the same thing under two names.
    const left = p.blanks.filter((b) => !where[b.name]), rest = names.filter((n) => !used.has(n) && PLACE.test(bare(n)));
    if (left.length === 1 && rest.length === 1) where[left[0]!.name] = inPlace(open[rest[0]!]!, left[0]!.name, p);
    for (const n of names) if (!isId(n) && !isSecret(n)) where[n] ??= open[n]!;
    const always: NonNullable<Base["always"]> = extra.fixed.map((x) => ({ ...x }));
    for (const a of extra.ask) { const f = fits(Object.keys(all), a.name); if (f && all[f]) if (a.in === "path") where[a.name] = all[f]!; else always.push({ in: a.in, name: a.name, value: all[f]! }); }
    return { ...(host ? { host: /^https?:/.test(host) ? host : `https://${host}` } : {}), where, always };
  }
  /** Takes the address and the numbers that came with the token. */
  #came(p: Platform, base: Base, more: Record<string, string>): void {
    for (const b of extrasOf(p, this.#o.shelf.facts(p.id)).back) {
      const v = more[b.name] ?? more[Object.keys(more).find((k) => bare(k) === bare(b.name)) ?? ""]; if (!v) continue;
      if (!b.host) { (base.where ??= {})[b.name] = v; continue; }
      const found = p.blanks.length === 1 ? taken(p.host, v) : undefined; if (found) (base.where ??= {})[p.blanks[0]!.name] = found; else if (sharesHome(v, p.host)) base.host = v;
    }
  }
  #loginOf(p: Platform, way: WayIn, row: Row, secret: Record<string, string>, token: Token | undefined): Login {
    const all = { ...row.fields, ...secret }, extra = extrasOf(p, this.#o.shelf.facts(p.id)), base: Base = { ...row.base, always: [...(row.base.always ?? [])] }, mine = way.fields.filter((f) => all[f.name] && !row.base.where?.[f.name] || f.secret).map((f) => f.name).filter((n) => all[n]);
    let auth: Auth | undefined = way.how, credential: Credential = {};
    if (token) { credential = { token: token.token }; if (extra.token) auth = extra.token; }
    else if (way.auth === "key" && way.id !== "open") {
      const keys = p.auth.filter((a): a is Extract<Auth, { kind: "key" }> => a.kind === "key"), hidden = way.fields.filter((f) => f.secret && all[f.name]).map((f) => f.name), values = hidden.length > 1 || keys.length < 2 ? hidden : [...new Set([...hidden, ...mine])];
      credential = { token: all[values[0]!] };
      // Two keys that go together, each in its own place.
      if (values.length > 1) for (const [i, k] of keys.slice(1, values.length).entries()) base.always!.push({ in: k.in, name: k.name, value: `${k.prefix ?? ""}${all[values[i + 1]!]!}` });
    } else if (way.auth === "basic") {
      const names = way.fields.map((f) => f.name).filter((n) => all[n] && !fits([n], "code") && !PLACE.test(bare(n))), hidden = names.filter((n) => way.fields.find((f) => f.name === n)?.secret), user = names.find((n) => /user|email|login|sid/i.test(n)) ?? names.find((n) => !hidden.includes(n)), pass = hidden.find((n) => n !== user);
      const alone = names.length === 1 || (!user && hidden.length === 1), a = p.auth.find((x) => x.kind === "basic");
      credential = alone ? (a?.kind === "basic" && a.user === "" && a.secret !== "" ? { user: "", secret: all[names[0]!] } : { user: all[names[0]!], secret: a?.kind === "basic" && a.secret && a.user ? "x" : "" }) : { user: user ? all[user] : undefined, secret: pass ? all[pass] : "" };
    } else if (way.auth === "signed") credential = { ...all, user: all.user ?? all.username ?? all[named(all, /key_?id|user/i)], secret: all.secret ?? all.password ?? all[named(all, /secret/i)] };
    return { ...(auth ? { auth } : {}), credential, base, as: row.as ?? row.account ?? p.name };
  }

  // ---- proved
  /** A read that needs nothing, to see who is signed in where the vendor's pages name none. */
  #guess(id: string): Operation | undefined {
    const good = /(^|[.-])(me|self|whoami|current|myself|account|accounts|profile|organization|organizations|organisation|company|companies|user|users|workspace|workspaces)([.-]|$)/;
    const reads = this.#o.shelf.calls(id).filter((c) => c.effect === "read").map((c) => ({ id: c.id, n: (/(^|[.-])(me|self|whoami|myself|current)([.-]|$)/.test(c.id) ? 0 : good.test(c.id) ? 10 : 20) + c.id.split(".").length })).sort((a, b) => a.n - b.n).slice(0, 60);
    for (const r of reads) { const op = this.#o.shelf.get(r.id); if (op && op.call.protocol !== "soap" && !op.params.some((x) => x.required) && !(op.body?.required?.length) && !/\{/.test(op.call.path)) return op; }
    return undefined;
  }
  #hello(p: Platform, way: WayIn, to: To, login: Login): { op: Operation; body?: string; sure: boolean } | undefined {
    const f = this.#o.shelf.facts(p.id), h = f?.hello; if (!h) { const op = this.#guess(p.id); return op && { op, sure: false }; }
    const origin = (u?: string) => /^https?:\/\/[^/]+/.exec(u ?? "")?.[0], sandbox = origin(f.sandbox?.host && (/^https?:/.test(f.sandbox.host) ? f.sandbox.host : `https://${f.sandbox.host}`)); let host = h.base?.replace(/\/+$/, "") ?? p.host.replace(/\/+$/, "");
    if (to === "live" && sandbox && origin(host) === sandbox) host = p.host + host.slice(sandbox.length);
    // The customer's own address, by the names it has here.
    if (/\{/.test(origin(host) ?? "")) host = origin(p.host)! + host.slice(origin(host)!.length);
    if (/^\/oauth/.test(h.path) && way.how && "token" in way.how) host = origin(fill(way.how.token, login.base ?? {}, p, way))!;
    const body = h.method === "POST" ? (h.call ? JSON.stringify(/^(query|\{)/.test(h.call) ? { query: h.call } : { statement: h.call }) : "{}") : undefined;
    return { op: { id: `${p.id}.hello`, source: "", title: h.name, record: "Account", effect: "read", call: { protocol: "rest", method: h.method, path: h.path, base: host }, params: [] }, ...(body ? { body } : {}), sure: true };
  }
  async #ask(p: Platform, op: Operation, login: Login, body?: string): Promise<Got> {
    // Every name in the path that the sign-in knows is filled from it.
    const known = login.base?.where ?? {}, path = op.call.path.replace(/\{([^{}]+)\}/g, (all, n: string) => { const f = fits(Object.keys(known), n); return f ? encodeURIComponent(known[f]!) : all; }), wire = signed(build({ ...op, call: { ...op.call, path } }, p, {}, login.base), login.auth, login.credential);
    if (body) { wire.body = body; wire.headers["Content-Type"] = "application/json"; }
    const reply = await (this.#o.line?.(p) ?? liveLine(p)).send(wire, op, AbortSignal.timeout(30_000)), got = answer(op, reply, this.#o.shelf.facts(p.id)?.errors?.reason);
    if (!got.ok) return { ok: false, status: got.status, says: got.says };
    const v = got.value as { ok?: unknown; error?: unknown; errors?: unknown } | null, said = typeof v === "object" && v && (v.ok === false || (Array.isArray(v.errors) && v.errors.length)) ? String(v.error ?? JSON.stringify(v.errors)) : undefined;
    return said ? { ok: false, status: 401, says: said.slice(0, 300) } : { ok: true, value: got.value };
  }
  async #prove(p: Platform, way: WayIn, row: Row, login: Login, secret: Record<string, string>): Promise<void> {
    const h = this.#hello(p, way, row.to, login), notes: string[] = [], all = { ...secret, ...Object.fromEntries(Object.entries(login.credential).filter(([k, v]) => v && k !== "user")) } as Record<string, string>, no = (says: string) => new Turned(says);
    delete row.says; delete row.fix;
    if (h) {
      let got: Got; try { got = await this.#ask(p, h.op, login, h.body); } catch (e) { if (e instanceof WireError) { if (h.sure) throw e; got = { ok: false, status: 404, says: e.message }; } else throw e; }
      if (got.ok) Object.assign(row, whoIs(got.value));
      else if (got.status === 401 || (h.sure && got.status < 500)) throw no(got.says);
      else if (got.status >= 500) throw no(`it is not working at the moment (${got.status})`);
      else notes.push(`It was kept, but the read that would show whose it is was refused: ${(await this.#clean(got.says, all)).replace(/\.$/, "")}.`);
    } else notes.push("It was kept, but nothing in the vendor's description shows whose it is, so it is proved by the first call.");
    // What each call needs and only the sign-in can say: which company, which account.
    for (const x of extrasOf(p, this.#o.shelf.facts(p.id)).fetch) {
      const full = /^https?:/.test(x.at) ? new URL(x.at) : undefined, op: Operation = { ...(h?.op ?? { id: `${p.id}.hello`, source: "", title: "Read the accounts", record: "Account", effect: "read", params: [], call: { protocol: "rest", method: "GET", path: "/" } }), call: { protocol: "rest", method: "GET", path: full ? full.pathname + full.search : `/${x.at.replace(/^\//, "")}`, base: full?.origin ?? h?.op.call.base ?? p.host } } as Operation;
      const got = await this.#ask(p, op, login); if (!got.ok) throw no(got.says); const list = listIn(got.value), one = list[0] as Record<string, unknown> | undefined, v = one?.[x.field] ?? one?.[Object.keys(one ?? {}).find((k) => bare(k) === bare(x.field)) ?? ""];
      if (v === undefined || v === null || v === "") throw no("this sign-in reaches no account");
      const value = String(v); if (x.in === "path") (row.base.where ??= {})[x.name] = value; else (row.base.always ??= []).push({ in: x.in, name: x.name, value });
      const where = x.host && one ? one[x.host] : undefined; if (typeof where === "string" && sharesHome(where, p.host)) row.base.host = where;
      const { account } = whoIs(one); if (account) row.account = account; if (list.length > 1) notes.push(`It reaches ${list.length} accounts, and the first is used${account ? `: ${account}` : ""}.`);
    }
    row.checked = new Date().toISOString(); row.state = "connected"; if (notes.length) row.says = notes.join(" ");
  }

  // ---- used
  async #token(platform: string, whose: Slot): Promise<Token | undefined> { const v = await this.#o.vault.get(`login/${platform}/${whose}`); return v ? (JSON.parse(v) as Token) : undefined; }
  #broke(row: Row, says: string): void { this.#put({ ...row, state: "broken", says, fix: "Sign in again" }); this.#say(row.platform, row.whose); }
  /** A new one before it runs out, or when it is no longer taken. One at a time, here and between processes, since a vendor may let each be used once. */
  #renewed(row: Row, way: WayIn, old?: string): Promise<Token | undefined> {
    const key = `${row.platform} ${row.whose}`, going = this.#turns.get(key); if (going) return going;
    const turn = (async () => {
      const lock = join(this.#o.vault.home, `renew-${row.platform}-${row.whose}.lock`), good = (t: Token | undefined) => t && (old !== undefined ? t.token !== old : !t.until || t.until > Date.now() + SOON);
      for (let i = 0; ; i++) {
        try { closeSync(openSync(lock, "wx", 0o600)); break; } catch { /* Another process is at it. */ }
        try { if (Date.now() - statSync(lock).mtimeMs > 45_000) rmSync(lock, { force: true }); } catch { /* It is done. */ }
        if (i > 400) return undefined; await new Promise((r) => setTimeout(r, 100));
      }
      try {
        const now = await this.#token(row.platform, row.whose); if (good(now)) return now;
        const p = this.#platform(row.platform), secret = await this.#secrets(row.platform, row.way, row.to), how = way.how && "token" in way.how ? renewalOf(way, { fields: row.fields, secret, scopes: row.given ?? [], refresh: now?.refresh }, fill(way.how.token, row.base, p, way)) : undefined;
        if (!how) return undefined;
        try {
          const t = await renew(this.#net, how), next: Token = { token: t.token, ...(t.refresh ?? now?.refresh ? { refresh: t.refresh ?? now!.refresh! } : {}), ...(t.until ? { until: t.until } : {}) };
          await this.#o.vault.set(`login/${row.platform}/${row.whose}`, JSON.stringify(next)); this.#put({ ...row, state: "connected", ...(t.until ? { until: new Date(t.until).toISOString() } : {}) });
          return next;
        } catch (e) {
          // Not reached is not refused: the next call may find it again.
          if (e instanceof Turned && e.status >= 400 && e.status < 500 && e.status !== 429) this.#broke(row, `${p.name} ended this sign-in: ${await this.#clean(e.message, secret)}`);
          return undefined;
        }
      } finally { rmSync(lock, { force: true }); }
    })().finally(() => this.#turns.delete(key));
    this.#turns.set(key, turn); return turn;
  }
  /** The sign-ins a try on this kind of account may use. */
  logins(to: To): Logins {
    const find = async (use: { id: string }, whose: Whose, old?: Login): Promise<Login | undefined> => {
      const slot: Slot | undefined = typeof whose === "object" ? (whose.person === OWNER ? "person" : undefined) : "service", row = slot && this.#row(use.id, slot), p = this.#o.shelf.platform(use.id); if (!row || !p || row.state !== "connected" || row.to !== to) return undefined;
      if (row.home !== p.host) { this.#broke(row, `The address of ${p.name} was changed after you signed in, so the sign-in is not sent there`); return undefined; }
      const way = this.#ways(p).find((w) => w.id === row.way); if (!way) return undefined;
      let token = way.how && "token" in way.how ? await this.#token(use.id, row.whose) : undefined;
      if (way.how && "token" in way.how) { if (old) token = await this.#renewed(row, way, old.credential.token); else if (!token || (token.until && token.until < Date.now() + SOON)) token = (await this.#renewed(row, way)) ?? (token?.until && token.until > Date.now() ? token : undefined); if (!token) return undefined; }
      else if (old) { this.#broke(row, `${p.name} no longer takes this ${way.auth === "basic" ? "password" : "key"}`); return undefined; }
      const secret = await this.#secrets(use.id, row.way, row.to), login = this.#loginOf(p, way, row, secret, token);
      for (const s of [...Object.values(secret), token?.token, token?.refresh]) if (s) this.#inUse.add(s);
      return login;
    };
    return { get: (use, whose) => find(use, whose), renew: (use, whose, old) => find(use, whose, old), link: async (use) => `/connections?platform=${encodeURIComponent(use.id)}`, secrets: () => this.#inUse };
  }
  line(id: string): Transport { const p = this.#platform(id); return this.#o.line?.(p) ?? liveLine(p); }
  /** Whether anybody is signed in to every one of these, on this kind of account. */
  missing(uses: readonly { id: string; as?: "person" | "service" | undefined }[], to: To): string[] { return uses.filter((u) => !(["person", "service"] as const).some((w) => { const r = this.#row(u.id, w); return r?.state === "connected" && r.to === to && (u.as !== "service" || w === "service"); })).map((u) => u.id); }

  async check(id: string): Promise<Connection[]> {
    const p = this.#platform(id);
    for (const row of this.#read().rows.filter((r) => r.platform === id)) {
      const login = await this.logins(row.to).get({ id } as never, row.whose === "service" ? "service" : { person: OWNER }); const now = this.#row(id, row.whose)!; if (!login) { if (now.state === "connected") this.#broke(now, `The sign-in to ${p.name} has run out`); continue; }
      const way = this.#ways(p).find((w) => w.id === row.way)!, next = { ...now, base: { ...now.base, always: (now.base.always ?? []).filter((a) => !extrasOf(p, this.#o.shelf.facts(id)).fetch.some((x) => x.name === a.name)) } };
      try { await this.#prove(p, way, next, { ...login, base: { ...login.base, always: (login.base?.always ?? []).filter((a) => !extrasOf(p, this.#o.shelf.facts(id)).fetch.some((x) => x.name === a.name)) } }, {}); this.#put(next); this.#say(id, row.whose); } catch (e) { this.#broke(now, (await this.#refused(p, e, {})).message); }
    }
    return this.list({ platform: id });
  }
  confirm(id: string, need: unknown, done: unknown): Connection[] { this.#platform(id); if (typeof need !== "string" || !this.#o.shelf.facts(id)?.before.some((n) => n.id === need)) throw new Mistake(`There is nothing called "${String(need)}" to do first`); this.#write((k) => { k.done[`${id}.${need}`] = done === true; }); return this.list({ platform: id }); }
  /** Gives the token back where the vendor takes it, and forgets all of it here. */
  async forget(id: string, whose: Slot = "person"): Promise<Connection[]> {
    const p = this.#platform(id), row = this.#row(id, whose), way = row && this.#ways(p).find((w) => w.id === row.way), token = await this.#token(id, whose); for (const [s, x] of this.#pending) if (x.platform === id && x.whose === whose) { x.stop.abort(); this.#pending.delete(s); }
    if (row && way?.how && "token" in way.how && token) try {
      const app = appOf({ fields: row.fields, secret: await this.#secrets(id, row.way, row.to) }), server = await serverAt(this.#net, new URL(fill(way.how.token, row.base, p, way)).origin);
      if (server?.revoke) await this.#net(server.revoke, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: token.refresh ?? token.token, ...(app ? { client_id: app.id, ...(app.secret ? { client_secret: app.secret } : {}) } : {}) }).toString() });
    } catch { /* It is forgotten here whatever they say. */ }
    this.#write((k) => { k.rows = k.rows.filter((r) => r.platform !== id || r.whose !== whose); });
    await this.#o.vault.delete(`login/${id}/${whose}`); const other = this.#row(id, whose === "person" ? "service" : "person");
    for (const { name } of await this.#o.vault.names(`app/${id}/`)) if (!other || name !== `app/${id}/${other.way}/${other.to}`) await this.#o.vault.delete(name);
    this.#say(id, whose); return this.list({ platform: id });
  }
  #scopes(way: WayIn, base: Base): string[] {
    const known = way.how && "scopes" in way.how ? Object.keys(way.how.scopes ?? {}) : [], all = known.find((s) => s.endsWith("/.default")), p = way.how && "authorize" in way.how ? way.how.authorize : "", id = [...(all ? [all.replace(/\{([^{}]+)\}/g, (_, n: string) => base.where?.[n] ?? "")] : (way.steps.flatMap((s) => s.copy ?? []).find((c) => c.label === "Rights")?.value.split(" ") ?? []))];
    if (way.auth !== "oauth-code") return id;
    return [...new Set([...id, ...(/offline_access/.test(way.lasts ?? "") || known.includes("offline_access") || /\/oauth2\/v2\.0\//.test(p) ? ["offline_access"] : [])])];
  }
}

const PLACE = /^(site|instance|instanceurl|subdomain|shop|store|storehash|domain|companydomain|server|apiserver|environmenturl|environment|tenant|tenantid|tenanthostname|host|account|accountid|org|region|dc|service|session|realm)$/;
const named = (all: Record<string, string>, like: RegExp) => Object.keys(all).find((k) => like.test(k)) ?? "";
/** A whole address given where a part of one was asked for. */
function inPlace(value: string, name: string, p: Platform): string { const v = value.trim().replace(/\/+$/, ""); return (new RegExp(`\\{${name}\\}`).test(p.host) && p.blanks.filter((b) => p.host.includes(`{${b.name}}`)).length === 1 ? taken(p.host, v) : undefined) ?? v.replace(/^https?:\/\//, ""); }
/** "https://acme.my.salesforce.com" in "https://{domain}.my.salesforce.com" is "acme". */
function taken(template: string, address: string): string | undefined { const [head, tail] = template.replace(/^https?:\/\//, "").replace(/\/.*$/, "").split(/\{[^{}]+\}/), host = address.replace(/^https?:\/\//, "").replace(/\/.*$/, ""); return tail !== undefined && tail && host.startsWith(head!) && host.endsWith(tail) && host.length > head!.length + tail.length ? host.slice(head!.length, host.length - tail.length) : undefined; }
const hostSaid = (u: string) => { try { return new URL(u).host; } catch { return u.slice(0, 80); } };
const two = (h: string) => (/^[\d.:]+$|^localhost/.test(h) ? h : h.split(".").slice(-2).join("."));
/** Of the same vendor: the same last two parts, and more than one company's own suffix such as co.uk. */
const shared = (a: string, b: string) => { const x = two(a); return x === two(b) && !/^(co|com|org|net|gov|ac)\.[a-z]{2}$/.test(x); };
const sameHome = (iss: string, u: string) => { try { const a = new URL(iss), b = new URL(u); return a.host === b.host || (a.port === b.port && shared(a.hostname, b.hostname)); } catch { return false; } };
/** An address that comes with a sign-in is taken only where it is the vendor's own. */
const sharesHome = (u: string, template: string) => { try { const a = new URL(u), b = template.replace(/\{[^{}]+\}/g, "x"); return (a.protocol === "https:" || a.hostname === "localhost") && (a.host === new URL(b).host || shared(a.hostname, new URL(b).hostname)); } catch { return false; } };
const appOf = (p: { fields: Record<string, string>; secret: Record<string, string> }): App | undefined => { const all = { ...p.fields, ...p.secret }, id = Object.keys(all).find(isId), secret = Object.keys(all).find(isSecret); return id ? { id: all[id]!, ...(secret ? { secret: all[secret]! } : {}) } : undefined; };
/** The addresses of a sign-in have blanks too. */
function fill(url: string, base: Base, p: Platform, way: WayIn): string {
  return url.replace(/\{([^{}]+)\}/g, (_, n: string) => { const w = base.where ?? {}, f = fits(Object.keys(w), n); if (!f || !w[f]) throw new Refusal(422, `Still needed: ${p.blanks.find((b) => b.name === n)?.label ?? n}`, { fields: [way.fields.find((x) => fits([x.name], n))?.name ?? n] }); if (!/^[\w.-]+(:\d{1,5})?$/.test(w[f]!)) throw new Mistake(`"${w[f]}" cannot be part of an address`); return w[f]!; });
}
/** A key file that holds its own name and number beside the key. */
function unfold(way: WayIn, fields: Record<string, string>, secret: Record<string, string>): void {
  if (way.auth !== "jwt") return;
  for (const [n, v] of Object.entries(secret)) if (v.startsWith("{")) try { const k = JSON.parse(v) as Record<string, unknown>; if (typeof k.private_key === "string") { delete secret[n]; secret.private_key = k.private_key; for (const x of ["client_email", "private_key_id", "client_id"]) if (typeof k[x] === "string") fields[x] ??= k[x]; } } catch { throw new Mistake("The key file could not be read"); }
}
function renewalOf(way: WayIn, o: { fields: Record<string, string>; secret: Record<string, string>; scopes: string[]; refresh?: string | undefined }, at: string): Renewal | undefined {
  const app = appOf(o), refresh = o.refresh ?? o.secret.refresh_token, get = (...n: string[]) => { const all = { ...o.fields, ...o.secret }; for (const x of n) { const k = Object.keys(all).find((y) => bare(y) === bare(x)); if (k) return all[k]; } return undefined; };
  if (way.auth === "jwt") { const key = get("private_key", "key"), iss = get("client_email", "client_id", "issuer"), kid = get("certificate_id", "private_key_id", "key_id"), sub = get("subject", "user_id", "user"); if (!key || !iss) throw new Turned("the key and whose it is are both needed"); return { by: "jwt", at, key, iss, ...(kid ? { kid } : {}), ...(sub ? { sub } : {}), ...(o.scopes.length ? { scopes: o.scopes } : {}) }; }
  if (refresh && app) return { by: "refresh", at, app, refresh };
  if (way.auth === "oauth-client" && app) { const user = get("username"), password = get("password"); return { by: "client", at, app, ...(o.scopes.length ? { scopes: o.scopes } : {}), ...(user && password ? { ask: { grant_type: "password", username: user, password } } : {}) }; }
  return undefined;
}
const listIn = (v: unknown): unknown[] => (Array.isArray(v) ? v : typeof v === "object" && v ? (Object.values(v).find((x) => Array.isArray(x) && typeof x[0] === "object") as unknown[] | undefined) ?? [v] : []);
/** Whose account an answer is about. */
export function whoIs(v: unknown): { account?: string; as?: string } {
  const flat: [string, string][] = [], walk = (x: unknown, deep: number) => { if (Array.isArray(x)) { if (x.length) walk(x[0], deep + 1); return; } if (typeof x !== "object" || !x || deep > 4) return; const all = Object.entries(x); for (const [k, y] of all) if ((typeof y === "string" && y && y.length < 120) || typeof y === "number") flat.push([bare(k), String(y)]); for (const [k, y] of all) if (typeof y === "object") { const n = (y as { name?: unknown } | null)?.name; if (typeof n === "string" && /^(company|organi[sz]ation|workspace|team|account|tenant)$/i.test(k)) flat.push([bare(k), n]); walk(y, deep + 1); } };
  walk(v, 0); const first = (...keys: string[]) => { for (const k of keys) { const f = flat.find(([n]) => n === k); if (f) return f[1]; } return undefined; };
  const as = first("email", "emailaddress", "mail", "userprincipalname", "login", "username", "user", "displayname", "fullname"), account = first("tenantname", "companyname", "organizationname", "organisationname", "orgname", "workspacename", "accountname", "company", "organization", "organisation", "workspace", "team", "tenant", "businessname", "legalname", "name", "displayname", "portalid", "accountid", "id");
  return { ...(account ? { account } : {}), ...(as && as !== account ? { as } : {}) };
}
