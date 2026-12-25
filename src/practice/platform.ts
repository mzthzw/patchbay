// A stand-in for one platform, made from nothing but the descriptions of its calls. It keeps records in memory, starts with
// invented ones that agree with each other, answers in the platform's own shapes, and refuses what the platform would refuse.
import type { Facts } from "../catalogue/facts.ts";
import type { Operation, Param, Platform, Shape } from "../catalogue/types.ts";
import { isObject, misplaced, paramShape, type Misfit, type Placed, type Want } from "../runtime/calls.ts";
import { breaks } from "../runtime/facts.ts";
import { matches } from "../runtime/rules.ts";
import { fromXml, soapBody, toXml } from "../runtime/soap.ts";
import { addDays, compare, empty, isDate, same, text } from "../runtime/values.ts";
import { keyIn, repeatOf } from "../runtime/repeat.ts";
import { hostOf, type Reply, type Wire } from "../runtime/wire.ts";
import { BeyondPractice, FilterError, isFilter, selves, order as inOrder, orders, readFilter, readSearch, type Filter, type Now } from "./filter.ts";
import { COMPANIES, Kinds, loose, NAMES_KIND, one, PEOPLE, singular, type Kind, type Spot } from "./kinds.ts";
import { notesFor } from "./notes.ts";
import { cells, NoRange } from "./cells.ts";
import { ask, houseFor, Refused, type House } from "./warehouse.ts";
import { operatorTest, wordTest } from "./search.ts";
import type { Access, Weather } from "../blueprint/types.ts";
import { may } from "../runtime/access.ts";
import { amount, company, idFor, OWN, person, random, titleFor, valueFor, type About, type Person } from "./seeds.ts";

export interface Rec { id: string; kind: Kind; index: number; data: Record<string, unknown>; /** What it hangs from where its fields do not say: { channel: "C01" }. */ within: Record<string, string>; about: About; made: boolean; /** The fields a test gave it. The others are filled in and vouch for nothing. */ said?: Set<string> }
export interface Entry { call: string; status: number; /** Who was signed in. */ as?: string; /** Records it made, changed or took away. */ touched: string[]; /** Parameters practice took no notice of. */ ignored: string[]; says?: string }
export interface Trouble { /** An id or pattern. Absent: any call. */ call?: string; times: number; status?: number; /** The answer is lost on the way back, though the work was done. */ lost?: boolean; wait?: number }
export interface Settings { platform: Platform; operations: Operation[]; facts?: Facts; today?: string; now?: () => number; seed?: string; me?: { id?: string; name?: string; email?: string }; /** Others who may sign in, each with what the platform lets them do. */ people?: Someone[]; /** Scopes the sign-in was given. Absent: all. */ scopes?: string[] }

/** Somebody with a sign-in of their own. `rights`: what this platform lets them do. Absent: everything. */
export interface Someone { id: string; name?: string; email?: string; rights?: Access & { not?: string[] } }
type Me = Person & { id?: string; rights?: Someone["rights"] };

export const PRACTICE_DAY = "2026-06-15";
/** What the practice platforms take as a sign-in. */
export const TOKEN = "practice-sign-in";
/** Said with an answer that only a made-up platform would give, because it does not know better. */
export const BEYOND = "x-practice-cannot";
/** The sign-in of one person, or the account that is nobody's. */
export const tokenFor = (id?: string) => (id === undefined ? TOKEN : `${TOKEN}.${encodeURIComponent(id)}`);

class Refusal extends Error {
  status: number; code: string; where: string | undefined; wait: number | undefined;
  constructor(status: number, code: string, says: string, where?: string, wait?: number) { super(says); this.status = status; this.code = code; this.where = where; this.wait = wait; }
}

const ANY = /^(status|state|type|category|priority|label|tag|name|title|code|key|version|value|group|role|source|reason|language|locale|country|currency|unit|scope|field|text|query|filter|attribute|property|properties|option|method|action|event|comment|description|permission|level|class|mode|note|date|time|url|link|email|phone|address|city|region|zone|format|size|color|colour|icon|image|content|body|subject|message|data|result|error|parameter|setting|rule|condition|expression|function|metric|period|term|order|sort|count|total|amount|price|tax|rate|quantity|number|index|position)$/;
type Asked = Omit<Wire, "body"> & { body: string | undefined };

const LIST = /^(list|search|find|query|browse|lookup)/;
const PAGE = /^(page|offset|limit|per_?page|page_?size|page_?number|page_?token|cursor|after|before|starting_?after|ending_?before|start|start_?at|start_?index|max_?results|max_?records|top|\$top|\$skip|\$skiptoken|skip|size|count|first|last|sysparm_limit|sysparm_offset|page\[\w+\]|results_?per_?page|next|continuation)$/i;
const SELECT = /^(\$?select|\$?expand|fields?|include(_?fields)?|properties|sysparm_fields|embed|include_\w+|expand|unitdp|summaryonly|\$count|format|\$format|sysparm_\w+|alt|prettyprint|with_\w+|show_\w+|consistencylevel)$/i;
const WHERE = /^(where|\$?filter|q|query|jql|soql|wql|sql|search|\$search|search_?term|search_?text|sysparm_query|criteria|expression|filters?_?query|filter_?expression|keyword|keywords|text)$/i;
const STRICT = /^(where|\$?filter|jql|soql|wql|sql|sysparm_query)$/i;
const ORDER = /^(order|\$?order_?by|sort|sort_?by|sorts)$/i;
const SINCE = /^(.*(since|after|from|start(_?date|_?time)?|oldest|min|gte?)|start|from_?date|date_?from|if-modified-since)$/i;
const UNTIL = /^(.*(until|before|to|end(_?date|_?time)?|latest|max|lte?)|end|to_?date|date_?to)$/i;

export class PracticePlatform {
  readonly id: string;
  readonly platform: Platform;
  readonly kinds: Kinds;
  readonly log: Entry[] = [];
  readonly today: string;
  readonly me: Me;
  #people: Me[];
  /** Whoever signed the call being answered. Absent: the account that is nobody's, which may do everything. */
  #who: Me | undefined;
  #facts: Facts | undefined;
  #ops: Map<string, Operation>;
  #seed: string;
  #now: () => number;
  #records = new Map<Kind, Rec[]>();
  #house: House | undefined; #tables = new Map<string, Record<string, unknown>[]>();
  #making = new Set<Kind>();
  #given = new Set<Kind>();
  #trouble: Trouble[] = [];
  #weather: (Omit<Weather, "platform"> & { seen: number })[] = [];
  #twice = false;
  #scopes: string[] | undefined;
  #repeats = new Map<string, { sent: string; reply: Reply }>();
  #spent = { at: 0, calls: 0 };
  #count = 0;
  /** What the request now being answered gave. */
  #asked: Record<string, unknown> = {};
  #blank: Rec | undefined;
  #seen: { size: number; links: WeakMap<Shape, Map<string, Kind | undefined>> } = { size: 0, links: new WeakMap() };

  constructor(s: Settings) {
    this.platform = s.platform; this.id = s.platform.id;
    this.kinds = new Kinds(s.platform.id, s.operations);
    this.#ops = new Map(s.operations.map((o) => [o.id, o])); this.#house = houseFor(this.id, s.operations);
    this.today = s.today ?? PRACTICE_DAY; this.#seed = s.seed ?? s.platform.id; this.#facts = s.facts; this.#scopes = s.scopes;
    this.#now = s.now ?? (() => Date.parse(`${this.today}T09:00:00Z`));
    this.#people = (s.people ?? []).map((x, i) => { const p = person(100 + i), name = x.name ?? p.name, email = x.email ?? (x.name ? `${x.name.toLowerCase().normalize("NFD").replace(/[^a-z ]/g, "").trim().replace(/ +/g, ".")}@${OWN.domain}` : p.email); return { ...p, name, first: name.split(" ")[0]!, last: name.split(" ").slice(1).join(" ") || p.last, email, handle: email.split("@")[0]!, id: x.id, ...(x.rights ? { rights: x.rights } : {}) }; });
    const p = person(0), name = s.me?.name ?? p.name;
    this.me = { ...p, name, first: name.split(" ")[0]!, last: name.split(" ").slice(1).join(" ") || p.last, email: s.me?.email ?? p.email, handle: (s.me?.email ?? p.email).split("@")[0]!, ...(s.me?.id ? { id: s.me.id } : {}) };
  }

  // ---- records

  records(name: string | Kind): Rec[] {
    const kind = typeof name === "string" ? this.kinds.get(name) : name;
    if (!kind) return [];
    let list = this.#records.get(kind);
    if (!list) {
      this.#records.set(kind, (list = []));
      this.#making.add(kind);
      const many = /organi[sz]ation$|^tenant$|^team$|^me$|^setting|^preference/.test(kind.key) && !kind.company ? 1 : kind.people ? 10 : kind.company ? 8 : 12;
      const stock = notesFor(this.id).stock?.[kind.key];
      if (stock) for (const x of stock) { const rec = this.#make(kind, list.length); rec.data = structuredClone(x); rec.id = text(x[kind.id]); rec.said = new Set(Object.keys(x)); list.push(rec); }
      else for (let i = 0; i < many; i++) list.push(this.#make(kind, i));
      if (kind.people) for (let i = 0; i < this.#people.length; i++) if (!list.some((r) => this.#is(r, this.#people[i]!))) list.push(this.#make(kind, many + i));
      this.#making.delete(kind);
    }
    return list;
  }

  /** Puts records of one kind in place of the invented ones. What is not said is filled in believably. */
  give(name: string, list: unknown[]): Rec[] {
    // A warehouse's tables are the customer's own. What its other calls work on goes by the exact name: User, not USERS.
    if (this.#house && !(this.kinds.get(name)?.name === name && [...this.kinds.uses.values()].some((u) => u.kind === this.kinds.get(name)))) { const key = name.split(".").at(-1)!.toLowerCase(); this.#tables.set(key, [...(this.#tables.get(key) ?? []), ...list.filter(isObject)]); return []; }
    const kind = this.kinds.get(name) ?? this.kinds.add(name);
    // The same word may be another record in another of the vendor's services. It gets them too where it has all that was said.
    for (const k of this.kinds.twins(kind)) if (!name.includes("@") && (Object.keys(k.fields).length < 6 || list.every((x) => isObject(x) && Object.keys(x).every((f) => f in k.fields)))) this.give(k.key, list);
    if (!this.#given.has(kind)) { this.#given.add(kind); this.#records.set(kind, []); }
    const records = this.#records.get(kind)!;
    const out: Rec[] = [];
    for (const item of list) {
      if (!isObject(item)) continue;
      const rec = this.#make(kind, records.length);
      const spelt = this.#spell(item, kind.fields); this.#take(rec, spelt, { check: false }); rec.said = new Set(Object.keys(spelt)); this.#settles(rec, spelt);
      // Given under another name than the one its calls use: Twilio's `sid` where no call here says what an account looks like.
      const told = Object.hasOwn(item, kind.id) ? undefined : Object.keys(item).find((k) => loose(k) === loose(kind.id) && typeof item[k] !== "object") ?? Object.keys(item).find((k) => /^(id|gid|sid|uuid|guid|internalid)$/.test(loose(k)) || loose(k) === kind.key + "id");
      const id = (told ? item[told] : this.#path(rec.data, kind.id)) ?? rec.id;
      if (typeof id !== "object") { rec.id = text(id); if (told && Object.hasOwn(kind.fields, kind.id)) this.#setId(rec); }
      records.push(rec);
      out.push(rec);
    }
    return out;
  }

  /** Names given for records that none of the calls here works on. */
  strays(names: string[]): string[] {
    if (this.#house) return [];
    if ([...this.#ops.values()].some((o) => o.params.some((p) => NAMES_KIND.test(p.name)) || o.params.some((p) => WHERE.test(p.name)) || Object.keys(o.body?.fields ?? {}).some((f) => WHERE.test(f)))) return [];
    const worked = new Set([...this.kinds.uses.values()].map((u) => u.kind));
    return names.filter((n) => { const k = this.kinds.get(n); return !k || !worked.has(k); });
  }

  /** "Invoice INV-0042": a kind, and an id, number, name or address. */
  find(name: string, key: string): Rec | undefined {
    const kind = this.kinds.get(name);
    return kind && this.#one(kind, key);
  }
  /** A record as any call would show it, all its fields. */
  show(rec: Rec): Record<string, unknown> { return this.#project(rec, { type: "object", fields: rec.kind.fields, other: { type: "any" } }) as Record<string, unknown>; }

  #one(kind: Kind, key: string): Rec | undefined {
    const list = this.#open(kind), k = key.replace(/^[#@]/, "");
    return list.find((r) => r.id === key) ?? list.find((r) => ["@externalId", "externalId"].some((f) => r.data[f] === key)) ?? list.find((r) => this.#names(r).some((n) => n === key || n.toLowerCase() === k.toLowerCase()));
  }
  /** The records whoever is signed in can see. */
  #open(kind: Kind): Rec[] {
    const all = this.records(kind), not = this.#who?.rights?.not;
    if (!not?.length) return all;
    const keys = not.map((n) => /^(\S+)\s+(.+)$/.exec(n.trim())).filter((m) => m && this.kinds.get(m[1]!) === kind).map((m) => m![2]!);
    return keys.length ? all.filter((r) => !keys.some((k) => k === r.id || k === "*" || this.#names(r).some((n) => n.toLowerCase() === k.toLowerCase()))) : all;
  }
  #is(r: Rec, who: Me): boolean { const names = this.#names(r).map((n) => n.toLowerCase()); return r.id === who.id || [who.email, who.name].some((x) => names.includes(x.toLowerCase())); }
  #anywhere(id: string): Rec | undefined { for (const list of this.#records.values()) { const hit = list.find((r) => r.id === id); if (hit) return hit; } return undefined; }
  /** Forgets every change and starts again from the invented records. */
  reset() { this.#records.clear(); this.#tables.clear(); this.#given.clear(); this.#repeats.clear(); this.#trouble = []; this.#weather = []; this.log.length = 0; }
  /** What else a record answers to. */
  #names(r: Rec): string[] {
    const out: string[] = [`${21001 + r.index}`];
    const look = (o: Record<string, unknown>, deep: number) => {
      for (const [k, v] of Object.entries(o)) {
        const n = loose(k);
        if ((typeof v === "string" || typeof v === "number") && (n === "name" || n === "displayname" || n === "realname" || /number$|^key$|^code$|email(address)?$|^(user|login|handle|title|subject|dealname|slug|userprincipalname|shortdescription|summary)(name)?$/.test(n) || n === r.kind.key + "name" || n === r.kind.key + "id" || n === "uri")) out.push(String(v));
        else if (isObject(v) && deep > 0 && /properties|attributes|profile|fields|data/i.test(k)) look(v, deep - 1);
      }
    };
    look(r.data, 2);
    return out;
  }

  #about(kind: Kind, i: number, fresh = false): About {
    const r = random(this.#seed, kind.key, i);
    const has = (re: RegExp) => Object.keys(kind.fields).some((f) => re.test(loose(f)));
    const first = has(/^(firstname|givenname)$/) || !!Object.values(kind.fields).some((f) => f.fields && Object.keys(f.fields).some((x) => /^(firstname|givenname)$/.test(loose(x))));
    const both = has(/issupplier|iscustomer|defaultcurrency|companyname/) || (kind.company && !kind.people);
    const names: About["names"] = both || kind.company ? "company" : kind.people || (first && !/account|deal|ticket|case|invoice/.test(kind.key)) ? "person" : "thing";
    const c = names === "company" ? i : Math.floor(random(this.#seed, kind.key, i, "company")() * 8);
    const about: About = { kind: kind.name, index: i, r, today: this.today, company: company(c), person: names === "person" && kind.key !== "contact" && kind.key !== "lead" && kind.key !== "candidate" ? (i === 0 ? this.me : kind.people && i >= 10 && this.#people[i - 10] && !fresh ? this.#people[i - 10]! : person(i)) : person(40 + i * 3, names === "person" ? company(c).domain : names === "company" ? company(c).domain : OWN.domain), names, day: fresh ? this.today : addDays(this.today, -(3 + Math.floor(r() * 72))) };
    return about;
  }

  #make(kind: Kind, i: number, fresh = false): Rec {
    const about = this.#about(kind, i, fresh);
    const rec: Rec = { id: this.#idOf(kind, i), kind, index: i, data: {}, within: {}, about, made: false };
    rec.data = this.#fill(kind.fields, about, kind, 0) as Record<string, unknown>;
    this.#setId(rec);
    if (loose(kind.id) === kind.key + "reference") rec.data[kind.id] = rec.id;
    agree(rec.data, about, fresh);
    // Counted from one, beside an id of its own: an issue's number.
    const count = Object.keys(kind.fields).find((k) => loose(k) === "number" && k !== kind.id && kind.fields[k]!.type === "integer");
    this.#settles(rec, {});
    if (count) rec.data[count] = 1 + Math.max(0, ...(this.#records.get(kind) ?? []).map((r) => Number(r.data[count]) || 0));
    return rec;
  }
  /** What the platform makes of a record by itself, where our notes know it. */
  #settles(rec: Rec, said: Record<string, unknown>, all?: Rec[]) { notesFor(this.id).settles?.[rec.kind.key]?.(rec.data, said, all?.map((r) => r.data)); }
  /** What a request means for a record, where that is not simply its fields. */
  #sent(kind: Kind, sent: Record<string, unknown>, now: Record<string, unknown>): Record<string, unknown> { return notesFor(this.id).sent?.[kind.key]?.(sent, now) ?? sent; }
  /** A field under its own name, where a filter has another for it. */
  #called(kind: Kind, path: string): string { for (const [re, to] of notesFor(this.id).names?.[kind.key] ?? []) if (re.test(path)) return path.replace(re, to); return path; }
  #setId(rec: Rec) {
    const s = rec.kind.fields[rec.kind.id];
    rec.data[rec.kind.id] = s?.type === "integer" || s?.type === "number" ? Number(rec.id) : rec.id;
    // A watch's own "watchId" is its id, and not that of another watch.
    for (const [k, v] of Object.entries(rec.data)) if (k !== rec.kind.id && loose(k) === rec.kind.key + "id" && isObject(v) && LINK in v && v.kind === rec.kind.key && !rec.said?.has(k)) rec.data[k] = { [LINK]: rec.id, kind: rec.kind.key };
    // The same id under another of its names, for its other service.
    if (loose(rec.kind.id) === "internalid" && rec.kind.fields.id) rec.data.id = rec.id;
  }
  #idOf(kind: Kind, i: number): string {
    const s = kind.fields[kind.id], notes = notesFor(this.id).ids;
    const param = [...this.kinds.uses].filter(([, u]) => u.kind === kind).flatMap(([id]) => this.#ops.get(id)!.params).find((p) => p.in === "path" && (loose(p.name) === loose(kind.id) || loose(p.name) === kind.key + "id"));
    const whole = param?.type === "integer" || param?.type === "number";
    // Things known by name are found by name: Google's "customers/1", a channel, a table.
    if (!whole && (loose(kind.id) === "name" || loose(kind.id) === "code")) return String(valueFor(kind.id, { type: "string" }, this.#about(kind, i), "", true));
    if (loose(kind.id) === "ts") return `${Date.parse(`${addDays(this.today, -(i % 9))}T08:00:00Z`) / 1000 + i * 61}.${String(100200 + i * 311).slice(-6)}`;
    const shape = whole ? paramShape(param!) : s && s.type !== "any" && s.type !== "object" ? (s.format || s.type !== "string" ? s : param ? paramShape(param) : s) : param ? paramShape(param) : s;
    return String(idFor(shape, notes?.[kind.key] ?? notes?.["*"], random(this.#seed, kind.key, i, "id"), i));
  }

  /** Which kind a field points at, if it is a link. */
  link(name: string, s: Shape, own: Kind): Kind | undefined {
    if (this.#seen.size !== this.kinds.all.size) this.#seen = { size: this.kinds.all.size, links: new WeakMap() };
    let known = this.#seen.links.get(s);
    if (!known) this.#seen.links.set(s, (known = new Map()));
    const key = `${own.key} ${name}`;
    if (!known.has(key)) { const k = this.#points(name, s, own); (this.#seen.links.get(s) ?? known).set(key, k); return k; }
    return known.get(key);
  }
  #points(name: string, s: Shape, own: Kind): Kind | undefined {
    if (name === own.id || s.format === "byte") return undefined;
    const bare = loose(name), object = s.type === "object" ? s.fields : s.type === "array" ? s.items?.fields : undefined;
    let word = singular(bare.replace(/(uniqid|ids?|reference|ref|uuid|guid|gid|sid)$/, "")) || "";
    const tailed = word !== bare && word !== singular(bare);
    if (!word || word === own.key && !object && !tailed) return undefined;
    if (object) {
      const inner = Object.keys(object).map(loose);
      // Fields the customer names themselves ({ properties: { ... } }) are the record's own, whatever they are called.
      if (s.type === "object" && s.other && !inner.includes("id")) return undefined;
      if (inner.length > 25 && !this.kinds.get(word)) return undefined;
      if (!inner.some((k) => k === "id" || k === word + "id" || k === "name" || k === "displayname" || k === "email" || k === "@descriptor" || k === "descriptor" || k === "value" || k === "guid" || k === "sysid")) return undefined;
    } else if (s.type === "object" || s.type === "array" && s.items?.type === "object") return undefined;
    else if (!tailed && !(PEOPLE.test(word) || COMPANIES.test(word) || this.#kept(word))) return undefined;
    else if (s.type === "boolean" || s.choices || s.format === "date" || s.format === "date-time" || s.format === "uri" || s.format === "email") return undefined;
    word = word.replace(/^(primary|default|parent|associated|linked|main|current|hubspot|related|billing|original|from|to)(?=[a-z]{4})/, "");
    const table = (k: Kind) => !!notesFor(this.id).tables?.of.includes(k.key), known = this.kinds.get(word);
    // A table that only a query reaches is nothing a record points at: NetSuite's own answer has the object there.
    if (known) return table(known) ? undefined : known;
    const among = (list: string[]) => list.map((n) => this.kinds.all.get(n)).find((k) => k !== undefined);
    if (PEOPLE.test(word)) return among(["user", "worker", "employee", "member", "person", "sysuser", "owner"]) ?? this.kinds.add("user", { id: { type: s.type === "integer" ? "integer" : "string" }, name: { type: "string" }, email: { type: "string", format: "email" } });
    if (COMPANIES.test(word)) return among(["customer", "account", "company", "organization", "organisation", "supplier", "vendor", "contact"]) ?? this.kinds.add(word, { id: { type: s.type === "integer" ? "integer" : "string" }, name: { type: "string" }, email: { type: "string", format: "email" } });
    const tail = [...this.kinds.all.values()].find((k) => k.key.length > 4 && word.endsWith(k.key) && !table(k));
    return tail && tail !== own ? tail : undefined;
  }

  /** A plain field of the same name as a kind its calls keep holds its id, unless the word is one that any record has. */
  #kept(word: string): boolean { const k = this.kinds.all.get(word); return !!k && k.source !== "" && !ANY.test(word) && !/^(name|key|code)$/.test(loose(k.id)); }

  /** Values for the fields of a shape, all about one thing. */
  #fill(fields: Record<string, Shape>, a: About, own: Kind, deep: number, required: string[] = [], parent = ""): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [name, s] of Object.entries(fields)) {
      const sure = required.includes(name);
      const target = deep < 3 ? this.link(name, s, own) : undefined;
      if (target) {
        if (s.type === "array") { if (sure || /assign|member|attend|participant|recipient/i.test(name)) out[name] = [{ [LINK]: this.#pick(target, a, name), kind: target.key }]; continue; }
        // The main company of a record is the one its other fields speak of. Side links are left out unless they are usual.
        const company = target.company || this.#about(target, 0).names === "company";
        if (!sure && /parent|merged|deleted|previous|original|duplicate|template/i.test(name) || (!sure && s.type !== "object" && !PEOPLE.test(target.key) && !company && target.key !== loose(name).replace(/(uniqid|ids?|ref|uuid)$/, "") && !target.people)) continue;
        out[name] = { [LINK]: company ? this.#company(target, a) : this.#pick(target, a, name), kind: target.key };
        continue;
      }
      if (s.type === "array") {
        const item = s.items;
        if (item?.type === "object" && item.fields && /line|item|entr(y|ies)$|part/i.test(name) && Object.keys(item.fields).some((f) => /amount|price|quantity|qty|total/i.test(f)) && deep < 2) {
          const many = 1 + Math.floor(random(this.#seed, a.kind, a.index, name)() * 3);
          out[name] = Array.from({ length: many }, (_, i) => this.#fill(item.fields!, { ...a, kind: `${a.kind} line`, index: a.index * 3 + i, names: "thing", r: random(this.#seed, a.kind, a.index, name, i) }, own, deep + 1, item.required, name));
        } else if (item?.type === "object" && item.fields && deep < 4 && (/email|phone|address|name/i.test(name) || sure)) {
          const v = this.#fill(item.fields, a, own, deep + 1, item.required, name);
          if (Object.values(v).some((x) => !empty(x) && typeof x !== "boolean")) out[name] = [v]; else if (sure) out[name] = [];
        } else if (sure || deep === 0) out[name] = [];
        continue;
      }
      if (s.type === "object") {
        if (!s.fields || deep >= 7) { if (sure) out[name] = {}; continue; }
        // One group for each of many ways to pay, and the like: which one applies is not known.
        const groups = Object.values(s.fields);
        if (!sure && groups.length > 12 && !s.required?.length && groups.every((f) => f.type === "object")) continue;
        const v = this.#fill(s.fields, a, own, deep + 1, s.required, name);
        // A group of fields nothing is known of is left out, as most platforms leave out what is empty.
        if (sure || Object.values(v).some((x) => !empty(x) && typeof x !== "boolean")) out[name] = v;
        continue;
      }
      const v = valueFor(name, s, a, parent, sure || s.choices?.length === 1);
      if (v !== undefined) out[name] = v;
    }
    return out;
  }
  #pick(target: Kind, a: About, field: string): string {
    const list = this.#making.has(target) || !this.#records.has(target) ? undefined : this.#records.get(target)!;
    // Things sit in a few places, not one each: messages in four channels, tasks in four projects.
    const n = Math.floor(random(this.#seed, a.kind, a.index, field)() * Math.min(target.people || PEOPLE.test(target.key) ? 10 : 4, list?.length || 10));
    return list?.length ? list[n]!.id : this.#idOf(target, n);
  }
  #company(target: Kind, a: About): string {
    const list = this.#records.get(target);
    if (list && !this.#making.has(target)) { const hit = list.find((r) => r.about.company.name === a.company.name) ?? list[a.index % Math.max(1, list.length)]; if (hit) return hit.id; }
    for (let i = 0; i < 8; i++) if (company(i).name === a.company.name) return this.#idOf(target, i);
    return this.#idOf(target, a.index % 8);
  }

  // ---- showing

  /** A record in the shape one call answers with. Links show what the record they point at says now. */
  #project(rec: Rec, shape: Shape | undefined, deep = 0): unknown {
    if (!shape || shape.type === "any" || (shape.type === "object" && !shape.fields && !shape.other)) shape = { type: "object", fields: rec.kind.fields, other: { type: "any" } };
    return this.#shaped(rec.data, shape, rec, deep);
  }
  #shaped(v: unknown, s: Shape, rec: Rec, deep: number): unknown {
    if (v === undefined) return undefined;
    if (isObject(v) && LINK in v) {
      if (s.type === "array") { const one = this.#shaped(v, s.items ?? { type: "any" }, rec, deep); return one === undefined ? [] : [one]; }
      const kind = this.kinds.all.get(String(v.kind)), id = String(v[LINK]);
      if (s.choices?.length) return s.choices.includes(id) ? id : first(s.choices);
      const target = kind && deep < 4 ? this.#one(kind, id) : undefined;
      if (s.type === "object" && s.fields) {
        if (s.fields.ID?.type === "array") return reference(s, target?.id ?? id, target?.index ?? 0, String(v.kind), target ? this.#names(target)[1] : undefined);
        const own = Object.keys(s.fields).find((f) => loose(f) === "id" || loose(f) === `${kind?.key}id` || loose(f) === loose(kind?.id ?? "id") || loose(f) === "value");
        const shown = target && deep < 3 ? (this.#shaped(target.data, { ...s, fields: Object.fromEntries(Object.entries(s.fields).filter(([, f]) => deep === 0 || f.type !== "object" && f.type !== "array")) }, target, deep + 1) as Record<string, unknown>) : {};
        const name = Object.keys(s.fields).find((f) => /^(displayname|descriptor|name|displayvalue)$/.test(loose(f)) && shown[f] === undefined);
        if (target && name) shown[name] = target.about.names === "person" ? target.about.person.name : target.about.names === "company" ? target.about.company.name : titleFor(target.about);
        if (own) shown[own] = /^(integer|number)$/.test(s.fields[own]!.type) ? Number(id) : id;
        return this.#whole(shown, s, target ?? rec);
      }
      if (s.type === "string" && /name$/i.test(s.note ?? "") && target) return this.#names(target)[1] ?? id;
      return s.type === "integer" || s.type === "number" ? Number(id) : s.type === "object" ? { id } : id;
    }
    if (Array.isArray(v)) return s.type === "array" ? v.map((x) => this.#shaped(x, s.items ?? { type: "any" }, rec, deep)) : s.type === "any" || !s.type ? v.map((x) => this.#shaped(x, { type: "any" }, rec, deep)) : this.#shaped(v[0], s, rec, deep);
    if (isObject(v)) {
      if (s.type === "string" || s.type === "integer") { const id = v.id ?? v.name ?? Object.values(v)[0]; return this.#shaped(id, s, rec, deep); }
      if (s.type === "array") return [this.#shaped(v, s.items ?? { type: "any" }, rec, deep)];
      const out: Record<string, unknown> = {};
      const keys = s.fields ? Object.keys(s.fields) : [];
      for (const k of keys) { const x = this.#shaped(v[k], s.fields![k]!, rec, deep); if (x !== undefined) out[k] = x; else if (deep === 0 && k === rec.kind.id) out[k] = rec.id; }
      if (!s.fields || s.other || s.more) for (const [k, x] of Object.entries(v)) if (!Object.hasOwn(out, k) && !keys.includes(k)) out[k] = this.#shaped(x, s.other ?? { type: "any" }, rec, deep);
      if (deep === 0 && rec.kind.id in (s.fields ?? {}) && s.fields![rec.kind.id]!.fields?.ID) out[rec.kind.id] = reference(s.fields![rec.kind.id]!, rec.id, rec.index, rec.kind.name);
      return this.#whole(out, s, rec);
    }
    if (s.type === "object" && s.fields?.ID?.type === "array" && typeof v === "string") return reference(s, v, rec.index, rec.kind.name);
    if (s.type === "object" && s.fields && v !== null) {
      // One value kept where this call answers with a few: { value, display_value }.
      const out: Record<string, unknown> = {};
      for (const [k, f] of Object.entries(s.fields)) if (/^(value|displayvalue|id|name|displayname|descriptor|text|formatted|label|content|raw|rendered|plaintext)$/.test(loose(k)) && f.type !== "object" && f.type !== "array") { const x = this.#shaped(v, f, rec, deep); if (x !== undefined) out[k] = x; }
      return Object.keys(out).length ? this.#whole(out, s, rec) : undefined;
    }
    if (s.type === "string" && typeof v === "number") return String(v);
    if ((s.type === "integer" || s.type === "number") && typeof v === "string" && v !== "" && !Number.isNaN(Number(v))) return Number(v);
    if (s.type === "object" || s.type === "array" || (s.type === "boolean" && typeof v !== "boolean") || ((s.type === "integer" || s.type === "number") && typeof v !== "number" && v !== null)) return undefined;
    if (s.choices?.length && typeof v === "string" && !s.more && !s.choices.includes(v)) return s.choices.find((c) => loose(c) === loose(v)) ?? first(s.choices);
    return v;
  }

  /** An answer never lacks what its description promises. */
  #whole(out: Record<string, unknown>, s: Shape, rec: Rec): Record<string, unknown> {
    for (const k of s.required ?? []) if (out[k] === undefined && s.fields?.[k]) out[k] = this.#needed(k, s.fields[k]!, rec);
    return out;
  }
  #needed(name: string, s: Shape, rec: Rec): unknown {
    if (s.type === "array") return [];
    if (s.type === "object") return this.#whole({}, s, rec);
    const n = loose(name);
    if (s.choices?.length) return first(s.choices);
    if (rec.within[n.replace(/id$/, "")] !== undefined && s.type !== "boolean") return s.type === "string" ? rec.within[n.replace(/id$/, "")] : Number(rec.within[n.replace(/id$/, "")]) || 0;
    return valueFor(name, s, rec.about, "", true) ?? (s.choices?.[0] !== undefined ? s.choices[0] : s.type === "boolean" ? false : s.type === "integer" || s.type === "number" ? 0 : "");
  }

  // ---- answering

  /** Makes the next calls go wrong, to see what the agent does about it. */
  trouble(t: Trouble) { this.#trouble.push({ ...t }); }

  /** The calls it answers. */
  calls(): Operation[] { return [...this.#ops.values()]; }

  /** From here on it is slow, down or odd, until "is well". */
  weather(w: Omit<Weather, "platform" | "does"> & { does: Weather["does"] | "is well" }) {
    if (w.does === "is well") this.#weather = w.call === undefined ? [] : this.#weather.filter((x) => x.call !== w.call);
    else this.#weather.push({ ...w, does: w.does, seen: 0 });
  }
  /** What it is like for this call. */
  #sky(op: Operation): Map<Weather["does"], Omit<Weather, "platform"> & { seen: number }> {
    const out = new Map<Weather["does"], Omit<Weather, "platform"> & { seen: number }>();
    for (const w of this.#weather) {
      if (w.call && !matches(w.call, op.id) && !(op.alias && matches(w.call, `${this.id}.${op.alias}`))) continue;
      const first = w.from ?? 1, most = w.times ?? (w.does === "limits" ? 2 : w.does === "answers twice" && op.effect !== "read" ? 1 : Infinity);
      if (++w.seen >= first && w.seen < first + most) out.set(w.does, w);
    }
    return out;
  }

  async send(sent: Wire, op: Operation): Promise<Reply> {
    const wire: Asked = { ...sent, body: sent.body === undefined || typeof sent.body === "string" ? sent.body : new TextDecoder().decode(sent.body) };
    const entry: Entry = { call: op.id, status: 0, touched: [], ignored: [] };
    this.log.push(entry);
    this.#who = undefined;
    const soap = op.call.protocol === "soap", graphql = op.call.protocol === "graphql";
    try {
      const bad = this.#trouble.find((t) => t.times > 0 && (!t.call || matches(t.call, op.id)));
      if (bad && !bad.lost) { bad.times--; if (bad.status === undefined) { entry.says = "the line dropped"; throw new TypeError("fetch failed"); } throw new Refusal(bad.status, bad.status === 429 ? "too_many_requests" : "unavailable", bad.status === 429 ? "Too many requests" : "Service unavailable", undefined, bad.wait ?? 1); }
      const sky = this.#sky(op), down = sky.get("is down");
      if (down) { if (down.seen % 2) { entry.says = "the line dropped"; throw new TypeError("fetch failed"); } throw new Refusal(503, "unavailable", "Service unavailable"); }
      if (sky.has("limits")) throw new Refusal(429, "too_many_requests", "Too many requests", undefined, 30);
      this.#pace();
      this.#signedIn(wire, op);
      const who = this.#signer();
      if (who) entry.as = who;
      this.#allowed(op);
      if (sky.has("says no")) throw new Refusal(403, "no_right", "You do not have the right to do this");
      const placed = this.#unpack(wire, op);
      const key = keyIn(repeatOf(op, this.#facts), wire, placed);
      if (key && op.effect !== "read") {
        const had = this.#repeats.get(`${this.#signer()} ${op.id} ${key}`);
        if (had) { if (had.sent !== `${wire.url}\n${wire.body ?? ""}`) throw new Refusal(409, "key_reused", "This idempotency key was used for a different request"); entry.status = had.reply.status; entry.says = "the same answer as before, nothing made twice"; return had.reply; }
      }
      this.#check(op, placed, entry);
      this.#twice = sky.has("answers twice") && op.effect === "read";
      const ran = this.#run(op, placed, entry, wire), { status, headers } = ran, less = sky.get("leaves out fields");
      const all = placed.want ? wanted(ran.value, placed.want) : ran.value, value = less ? thinned(all, op.result, less.fields) : all;
      const reply: Reply = soap
        ? { status: 200, headers: { "content-type": "text/xml" }, body: toXml(op, value) }
        : { status, headers: { "content-type": value === undefined ? "" : "application/json", ...headers }, body: value === undefined ? "" : JSON.stringify(graphql ? { data: { [op.call.action ?? "result"]: value } } : value) };
      if (sky.has("is slow")) reply.took = 45_000;
      entry.status = status;
      if (key && op.effect !== "read") this.#repeats.set(`${this.#signer()} ${op.id} ${key}`, { sent: `${wire.url}\n${wire.body ?? ""}`, reply });
      if (sky.has("answers twice") && op.effect !== "read") { entry.says = "done, but the answer was lost"; throw new TypeError("fetch failed"); }
      if (bad?.lost) { bad.times--; entry.says = "done, but the answer was lost"; throw new TypeError("fetch failed"); }
      return reply;
    } catch (e) {
      if (e instanceof FilterError) e = new Refusal(400, "bad_filter", e.message);
      if (e instanceof BeyondPractice) e = new Refusal(501, "beyond_practice", `This made-up ${this.platform.name} cannot work out ${(e as Error).message}. The real one may.`);
      if (!(e instanceof Refusal)) throw e;
      entry.status = e.status; entry.says = e.message;
      return this.#refuse(e, soap, graphql);
    }
  }

  /** No, in the platform's own words where its facts show them. */
  #refuse(e: Refusal, soap: boolean, graphql: boolean): Reply {
    const headers: Record<string, string> = { ...(e.code === "beyond_practice" ? { [BEYOND]: "yes" } : {}), "content-type": soap ? "text/xml" : "application/json", ...(e.wait !== undefined ? { [this.#facts?.limits?.find((l) => l.wait)?.wait ?? "Retry-After"]: String(e.wait) } : {}) };
    if (soap) return { status: 500, headers, body: `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"><soapenv:Body><soapenv:Fault><faultcode>soapenv:Client.${e.code}</faultcode><faultstring>${e.message.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</faultstring></soapenv:Fault></soapenv:Body></soapenv:Envelope>` };
    const own = this.#facts?.errors;
    if (own && isObject(own.example)) {
      const body = structuredClone(own.example);
      const put = (o: any, path: string[]): boolean => { const [k, ...rest] = path; if (k === undefined || o === null || typeof o !== "object") return false; if (/^\d+$|^\*$/.test(k) || Array.isArray(o)) return put(o[0], /^\d+$|^\*$/.test(k) ? rest : path); if (!rest.length) { o[k] = e.message; return true; } return put(o[k], rest); };
      if (put(body, own.reason.replace(/\[(\d*|\*)\]/g, ".$1").split(".").filter(Boolean))) {
        for (const k of ["status", "statusCode", "code", "Status"]) if (typeof body[k] === "number") body[k] = e.status;
        return { status: graphql && spoken(e.status) ? 200 : e.status, headers, body: JSON.stringify(body) };
      }
    }
    if (graphql && spoken(e.status)) return { status: 200, headers, body: JSON.stringify({ data: null, errors: [{ message: e.message, extensions: { code: e.code } }] }) };
    return { status: e.status, headers, body: JSON.stringify({ error: { code: e.code, message: e.message, ...(e.where ? { where: e.where } : {}) } }) };
  }

  #pace() {
    const most = this.#facts?.limits?.map((l) => l.perMinute).filter((n): n is number => n !== undefined && n >= 30).sort((a, b) => a - b)[0] ?? 600;
    const minute = Math.floor(this.#now() / 60_000);
    if (minute !== this.#spent.at) this.#spent = { at: minute, calls: 0 };
    if (++this.#spent.calls > most) throw new Refusal(429, "too_many_requests", `More than ${most} calls in a minute`, undefined, 60 - Math.floor((this.#now() % 60_000) / 1000));
  }

  #signedIn(wire: Asked, op: Operation) {
    const head = Object.fromEntries(Object.entries(wire.headers).map(([k, v]) => [k.toLowerCase(), v]));
    const url = new URL(wire.url);
    let token: string | undefined;
    for (const a of this.platform.auth) {
      if (a.kind === "key") token ??= a.in === "path" ? (url.pathname.includes(TOKEN) ? url.pathname : undefined) : a.in === "query" ? url.searchParams.get(a.name) ?? undefined : head[a.name.toLowerCase()]?.replace(new RegExp(`^${(a.prefix ?? "").trim()}\\s*`, "i"), "");
      else if (a.kind === "basic") token ??= head.authorization?.startsWith("Basic ") ? Buffer.from(head.authorization.slice(6), "base64").toString().split(":").at(-1) : /<[\w:]*Password[^>]*>([^<]+)</.exec(wire.body ?? "")?.[1];
      else token ??= /^Bearer\s+(.+)$/i.exec(head.authorization ?? "")?.[1] ?? head["x-signature"] ?? (a.kind === "signed" ? head.authorization : undefined);
    }
    if (!this.platform.auth.length) token = TOKEN;
    if (!token) throw new Refusal(401, "not_signed_in", "No sign-in was sent");
    const given = new RegExp(`${TOKEN}(?:\\.([\\w%~!*'()-]+(?:\\.[\\w%~!*'()-]+)*))?`).exec(token);
    if (!given) throw new Refusal(401, "bad_sign_in", "The sign-in is not valid or has run out");
    if (given[1] !== undefined) { const id = decodeURIComponent(given[1]); this.#who = this.#people.find((p) => p.id === id) ?? (id === this.me.id ? this.me : undefined); if (!this.#who) throw new Refusal(401, "bad_sign_in", "The sign-in is not valid or has run out"); }
    for (const need of this.#facts?.always ?? []) if ((need.in === "header" && head[need.name.toLowerCase()] === undefined) || (need.in === "query" && !url.searchParams.has(need.name))) throw new Refusal(400, "missing_header", `Every call needs ${need.in === "header" ? "the header " : ""}${need.name}: ${need.value}`, need.name);
    if (this.#scopes && op.scopes?.length && !op.scopes.some((s) => this.#scopes!.includes(s))) throw new Refusal(403, "missing_scope", `This needs the scope ${op.scopes.join(" or ")}`);
  }

  #signer(): string { return this.#who?.id ?? ""; }
  /** Whether the platform itself lets this person make the call. */
  #allowed(op: Operation) {
    const rights = this.#who?.rights;
    if (!rights) return;
    const { not: _, ...access } = rights;
    if (may({ platforms: [{ id: this.id, as: "person", auth: "oauth-code", access }], rules: { ask: {} } }, op).go === "no") throw new Refusal(403, "no_right", "You do not have the right to do this");
  }

  /** The request taken apart again, from its address, headers and body as sent. */
  #unpack(wire: Asked, op: Operation): Placed {
    const placed: Placed = { path: {}, query: {}, header: {}, unknown: [] };
    const url = new URL(wire.url);
    if (wire.method !== op.call.method) throw new Refusal(405, "wrong_method", `${op.call.method} is meant, not ${wire.method}`);
    // The last part of the address is the call's; what comes before it is the customer's own.
    const [route, fixed] = op.call.path.split("#")[0]!.split("?");
    const names: string[] = [];
    // An ending of its own: "/contacts/{id}{format}" with ".json".
    const pattern = route!.replace(/(\})(\{(?:format|ext|extension)\})/i, (_, a: string, b: string) => `${a}\0${b}`).split(/(\{\+?[^{}]+\})/).map((part, i, all) => { const m = /^\{(\+?)([^{}]+)\}$/.exec(part); if (!m) return part.replace("\0", "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); names.push(m[2]!); return m[1] ? "(.+)" : /^(format|ext|extension)$/i.test(m[2]!) && all[i - 1] === "\0" ? "(\\.\\w+)" : "([^/?]+?)"; }).join("");
    const hit = new RegExp(`${pattern.replace(/\/+$/, "")}/?$`).exec(url.pathname);
    if (!hit) throw new Refusal(404, "no_such_address", `${url.pathname} is not an address of ${this.platform.name}`);
    names.forEach((n, i) => { const v = decodeURIComponent(hit[i + 1]!); if (/^\{.*\}$/.test(v)) throw new Refusal(400, "blank_in_address", `{${n}} was never filled in`, n); const p = op.params.find((x) => x.name === n && x.in === "path"); placed.path[n] = p ? typed(v, p) : v; });
    // "?limit={number}": a blank in what follows the address.
    for (const [k, v] of new URLSearchParams(fixed ?? "")) {
      const n = /^\{\+?([^{}]+)\}$/.exec(v)?.[1], got = url.searchParams.get(k), p = n && op.params.find((x) => x.name === n && x.in === "path"); if (p && got !== null) placed.path[n] = typed(got, p);
      if (!op.params.some((x) => x.in === "query" && x.name === k)) url.searchParams.delete(k);
    }
    // And one in the part before it, which is the customer's own.
    const before = hostOf(op, this.platform) + (op.call.base ?? ""); for (const p of op.params) if (p.in === "path" && placed.path[p.name] === undefined && before.includes(`{${p.name}}`)) placed.path[p.name] = p.choices?.[0] ?? "given";
    for (const name of new Set(url.searchParams.keys())) {
      const p = op.params.find((x) => x.in === "query" && (x.name === name || x.name === name.replace(/\[\]$/, "")));
      const all = url.searchParams.getAll(name);
      if (!p) { const deep = /^([\w$.-]+)\[(\w+)\]$/.exec(name), q = deep && op.params.find((x) => x.name === deep[1]); if (deep && q) { placed.query[q.name] = { ...(isObject(placed.query[q.name]) ? (placed.query[q.name] as object) : {}), [deep[2]!]: all[0] }; continue; } if (!this.platform.auth.some((a) => a.kind === "key" && a.name === name) && !this.#facts?.always?.some((x) => x.name === name)) placed.unknown.push(name); continue; }
      placed.query[p.name] = p.type.endsWith("[]") ? (all.length > 1 ? all : all[0]!.split(",")).map((v) => typed(v, { ...p, type: p.type.slice(0, -2) })) : typed(all[0]!, p);
    }
    for (const p of op.params) if (p.in === "header") { const v = Object.entries(wire.headers).find(([k]) => k.toLowerCase() === p.name.toLowerCase())?.[1]; if (v !== undefined) placed.header[p.name] = typed(v, p); }
    if (wire.body !== undefined && wire.body !== "") {
      const media = Object.entries(wire.headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? "";
      if (op.call.protocol === "soap") placed.body = soapBody(op, wire.body);
      else if (op.call.protocol === "graphql") { const q = graphqlAsk(op, wire.body); placed.body = q.args; if (q.want) placed.want = q.want; }
      else if (/form-urlencoded/.test(media)) { const q = new URLSearchParams(wire.body); if (op.call.protocol === "rpc" && q.get("Action") === op.call.action) q.delete("Action"); placed.body = unform(q, op.body); }
      else if (/json|^$/.test(media)) { try { placed.body = JSON.parse(wire.body); } catch { throw new Refusal(400, "bad_json", "The body is not JSON"); } }
      else if (op.body?.type === "string") placed.body = wire.body;
      else if (/xml/.test(media)) placed.body = fromXml(wire.body, op.body);
      else placed.body = { file: wire.body.length };
    }
    if (op.media && wire.body && !/^multipart|^\*|octet/.test(op.media)) { const media = Object.entries(wire.headers).find(([k]) => k.toLowerCase() === "content-type")?.[1] ?? ""; if (op.call.protocol === "rest" && media.split(";")[0] !== op.media.split(";")[0] && !/json/.test(media + op.media)) throw new Refusal(415, "wrong_media", `Send ${op.media}, not ${media || "nothing"}`); }
    return placed;
  }

  /** Where two of a vendor's descriptions differ: a number in one and text in another for the same id, or a version of its own. */
  #pardoned(op: Operation, placed: Placed, m: Misfit): boolean {
    const p = m.at.length === 1 ? op.params.find((x) => x.name === m.at[0]) : undefined; if (!p) return false;
    if (p.in === "header" && m.why === "choice") return !!this.#facts?.always?.some((a) => a.in === "header" && a.name.toLowerCase() === p.name.toLowerCase());
    if (p.in !== "path" || m.why !== "type") return false;
    const v = text(placed.path[p.name]); return v === "given" || [...this.#records.values()].some((list) => list.some((r) => r.id === v));
  }
  #check(op: Operation, placed: Placed, entry: Entry) {
    const multipart = /^multipart|octet/.test(op.media ?? "");
    const off = misplaced(op, multipart ? { ...placed, body: undefined } : placed).filter((m) => !m.maybe && !(multipart && !op.params.some((p) => p.name === m.at[0])) && !this.#pardoned(op, placed, m));
    if (off.length) throw new Refusal(400, off[0]!.why === "missing" ? "missing_field" : "bad_value", off.slice(0, 5).map((m) => m.says + (m.why === "choice" && m.among ? ` (${m.among.slice(0, 8).join(", ")})` : "")).join("; "), off[0]!.at.join("."));
    for (const p of op.params) if (p.in === "header" && p.required && placed.header[p.name] === undefined && !/^(authorization|accept|content-type)$/i.test(p.name)) throw new Refusal(400, "missing_header", `The header ${p.name} is needed`, p.name);
    void entry;
  }

  #run(op: Operation, placed: Placed, entry: Entry, wire: Asked): { status: number; value?: unknown; headers?: Record<string, string> } {
    const use = this.kinds.uses.get(op.id) ?? { kind: this.kinds.add(op.record) };
    const action = op.id.split(".").at(-1)!;
    const all: Record<string, unknown> = { ...placed.query, ...placed.path };
    let kind = use.kind; this.#asked = { ...all, ...(isObject(placed.body) ? placed.body : {}) };
    const named = op.params.find((p) => NAMES_KIND.test(p.name) && placed[p.in][p.name] !== undefined && !op.call.path.endsWith(`{${p.name}}`));
    if (named) kind = this.kinds.get(String(all[named.name])) ?? this.kinds.add(String(all[named.name]));

    const grid = notesFor(this.id).cells;
    if (grid) {
      const of = this.kinds.get(grid) ?? this.kinds.add(grid);
      try {
        // Nothing is made up for a sheet: it is as it was given, or empty.
        const list = this.#given.has(of) ? this.records(of) : (this.#given.add(of), this.#records.set(of, []), this.records(of));
        const got = cells(op, placed, list, (data) => { const r = this.#new(of, 1000 + this.#count++); for (const k of Object.keys(r.data)) delete r.data[k]; r.data = data; list.push(r); });
        if (got) { if (got.touched) entry.touched.push(`${of.name} ${got.touched}`); return { status: 200, value: got.value }; }
      } catch (e) { if (e instanceof NoRange) throw new Refusal(400, "bad_range", e.message, "range"); throw e; }
    }

    if (this.#house && op.id.endsWith(this.#house.call)) {
      try { return { status: 200, value: ask(this.#house, this.#tables, isObject(placed.body) ? placed.body : {}, all, { today: this.today, at: new Date(this.#now()).toISOString(), me: [], ms: this.#now() }) }; }
      catch (e) { if (e instanceof Refused) throw new Refusal(e.status, e.code, e.message); throw e; }
    }

    // A whole query in one text says itself which records are meant.
    const queries = Object.entries({ ...all, ...(isObject(placed.body) ? placed.body : {}) }).filter(([k, v]) => typeof v === "string" && (WHERE.test(k) || /^\s*select\s/i.test(v)));
    const me = this.#who ?? this.me, now: Now = { today: this.today, at: new Date(this.#now()).toISOString(), me: [me.name, me.email, me.id ?? "", this.#mine(kind)].filter(Boolean) };
    const sql = queries.find(([, v]) => /^\s*select\s/i.test(v as string));
    if (sql) return this.#sql(op, use.gives, readFilter<Rec>(sql[1] as string, now), entry);

    const { target, parents, used } = this.#places(op, placed, kind, action);
    const spot = use.gives;
    const sent = use.sends ? dig(placed.body, use.sends.path) : placed.body;

    if (op.effect === "read" && !target) {
      if (!spot && op.result === undefined) return { status: 200, value: {} };
      // { count: 12 }: how many there are of what was asked for.
      const says = Object.keys(op.result?.fields ?? {}), counts = !!says.length && says.every((k) => /^(count|total(_?(count|results|records|size))?)$/i.test(k));
      const single = spot && !spot.many && !LIST.test(action) && !op.pages && !counts;
      if (single) return { status: 200, value: this.#answer(op, spot, [this.#single(kind, parents)]) };
      return this.#list(op, kind, placed, parents, used, now, entry, wire, counts ? undefined : spot);
    }
    if (target) {
      let rec = typeof target.value === "object" ? undefined : this.#one(kind, String(target.value));
      // A name the caller chooses, put where nothing was: that makes it.
      if (!rec && (op.call.method === "PUT" || op.effect === "create") && op.effect !== "read" && /(key|name|slug|code|id)$/i.test(target.name) && !/id$/i.test(target.name)) { rec = this.#new(kind, 1000 + this.#count++); rec.id = String(target.value); this.#setId(rec); this.records(kind).push(rec); }
      // One of a few words the vendor lists, as /mapping/values/{idType}: it names no record.
      if (!rec && op.effect === "read" && op.params.some((p) => p.name === target.name && p.choices?.length)) rec = this.records(kind)[0];
      if (!rec) throw new Refusal(404, "not_found", `There is no ${words(kind)} ${JSON.stringify(target.value)}`, target.name);
      this.#hangs(rec, parents);
      if (op.effect === "read") return { status: 200, value: this.#answer(op, spot, [rec]) };
      entry.touched.push(`${kind.name} ${rec.id}`);
      if (op.effect === "delete") {
        if (!/remove-|unassign|unlink|detach/.test(action)) { const list = this.records(kind); list.splice(list.indexOf(rec), 1); }
        return op.result ? { status: 200, value: this.#answer(op, spot, [rec]) } : { status: 204 };
      }
      const said = isObject(sent) ? sent : Array.isArray(sent) && isObject(sent[0]) ? sent[0] : {};
      this.#held(op, kind, said, rec); const change = this.#sent(kind, said, rec.data);
      if (!/^(send|email|remind|notify|copy|duplicate|clone|export|download)/.test(action)) this.#take(rec, change, { check: true, skip: [target.name] });
      this.#act(rec, action, change); this.#settles(rec, change);
      touch(rec.data, this.today, kind);
      agree(rec.data, rec.about, false, change);
      return op.result ? { status: 200, value: this.#answer(op, spot, [rec]) } : { status: /^(send|email)/.test(action) || !op.result ? 204 : 200 };
    }
    if (op.effect === "delete") {
      // Said by another of its names, or the only one there is under what was named.
      const said = [...Object.values(placed.query), ...(isObject(placed.body) ? Object.values(placed.body) : [])].flatMap((v) => (Array.isArray(v) ? v : [v])).filter((v) => typeof v === "string" || typeof v === "number");
      const hits = said.map((v) => this.#one(kind, text(v))).filter((r) => r !== undefined);
      const rec = hits[0] ?? said.map((v) => this.#anywhere(text(v))).find(Boolean) ?? (said.length && !parents.length ? undefined : this.under(kind, parents)[0]);
      if (!rec) throw new Refusal(404, "not_found", `There is no such ${words(kind)}`);
      const its = this.records(rec.kind); its.splice(its.indexOf(rec), 1);
      entry.touched.push(`${rec.kind.name} ${rec.id}`);
      return op.result ? { status: 200, value: this.#answer(op, spot, [rec]) } : { status: 204 };
    }

    const does = notesFor(this.id).does?.[op.id.split(".").slice(-3).join(".")], from = does && this.kinds.get(does.from), holder = from && parents.map((p) => this.#one(from, p.value)).find(Boolean);
    if (does && holder) {
      const wrong = does.run(holder.data, isObject(placed.body) ? placed.body : {}, this.under(kind, parents).map((r) => r.data)); if (wrong) throw new Refusal(400, "bad_value", wrong);
      entry.touched.push(`${from!.name} ${holder.id}`); touch(holder.data, this.today, from!); return { status: 204 };
    }
    // Something new, one or many.
    const items = Array.isArray(sent) ? sent : [sent ?? {}];
    const made: Rec[] = [];
    for (const item of items) {
      let given = isObject(item) ? item : {};
      // An id in the body of an upsert means the one that is there.
      const id = this.#path(given, kind.id);
      const there = id !== undefined && typeof id !== "object" && !empty(id) ? this.#one(kind, String(id)) : undefined;
      if (id !== undefined && !there && op.effect === "change") throw new Refusal(404, "not_found", `There is no ${words(kind)} ${JSON.stringify(id)}`, kind.id);
      this.#held(op, kind, given, there);
      if (there && op.effect !== "read") { this.#take(there, given, { check: true }); touch(there.data, this.today, kind); agree(there.data, there.about, false, given); made.push(there); continue; }
      const list = this.records(kind);
      const rec = this.#new(kind, 1000 + this.#count++); given = this.#sent(kind, given, {});
      this.#take(rec, given, { check: true });
      for (const p of parents) this.#put(rec, p.thing, p.value);
      agree(rec.data, rec.about, true, given); this.#settles(rec, given, list);
      list.push(rec);
      this.#ripple(rec);
      made.push(rec);
    }
    entry.touched.push(...made.map((r) => `${kind.name} ${r.id}`));
    return op.result === undefined ? { status: 204 } : { status: op.call.method === "POST" && op.effect !== "change" ? 201 : 200, value: this.#answer(op, spot, made) };
  }

  /** What the vendor's known rules say about a write. */
  #held(op: Operation, kind: Kind, sent: Record<string, unknown>, now?: Rec) {
    const off = breaks(this.#facts, op, sent, { kind: kind.key, ...(now ? { now: this.show(now) } : {}) });
    if (off.length) throw new Refusal(400, "rule", off.slice(0, 3).map((b) => (b.why === "missing" ? `"${b.at}" is needed. ${b.says}` : b.says)).join(" "), off[0]!.at);
  }

  /** Which value in the request names the record itself, and which name what it hangs from. */
  #places(op: Operation, placed: Placed, kind: Kind, action: string): { target?: { name: string; value: unknown }; parents: { thing: string; name: string; value: string }[]; used: Set<string> } {
    const parts = op.call.path.split(/[?#]/)[0]!.replace(/(\})\{(?:format|ext|extension)\}/i, "$1").split("/").filter(Boolean);
    const blanks: { name: string; thing: string; last: boolean }[] = [];
    parts.forEach((part, i) => { for (const m of part.matchAll(/\{\+?([^{}]+)\}/g)) { const before = /^([\w.-]+)\(/.exec(part)?.[1] ?? parts.slice(0, i).reverse().find((s) => !s.includes("{") && !/^v?\d/.test(s)) ?? ""; const word = singular(loose(m[1]!).replace(/(uniqid|ids?|uuid|guid|gid|sid|key|number|slug)$/, "")); blanks.push({ name: m[1]!, thing: word && !/^(or|api)?$/.test(word) ? word : one(before), last: i === parts.length - 1 }); } });
    const used = new Set<string>(), parents: { thing: string; name: string; value: string }[] = [];
    let target: { name: string; value: unknown } | undefined;
    const is = (thing: string) => thing === kind.key || this.kinds.get(thing) === kind || !this.kinds.get(thing) && kind.key.endsWith(thing) && thing.length > 3;
    for (const b of blanks.reverse()) {
      if ((NAMES_KIND.test(b.name) || op.params.some((p) => p.name === b.name && p.in === "path" && p.choices)) && !b.last) { used.add(b.name); continue; }
      const value = placed.path[b.name];
      used.add(b.name);
      const listing = op.effect === "read" && !b.last && (LIST.test(action) || this.kinds.uses.get(op.id)?.gives?.many);
      if (!target && (b.last || (is(b.thing) && !listing) || (op.effect !== "read" && op.effect !== "create" && op.effect !== "send" && !parents.length && is(b.thing)) || (op.effect !== "read" && !op.body && is(b.thing)))) target = { name: b.name, value };
      else parents.push({ thing: b.thing, name: b.name, value: String(value) });
    }
    if (!target) {
      const body = isObject(placed.body) ? (dig(placed.body, this.kinds.uses.get(op.id)?.sends?.path ?? []) ?? placed.body) : undefined;
      const flat = { ...(op.effect !== "read" && isObject(body) && op.effect !== "create" && op.effect !== "send" && op.effect !== "money" ? body : {}), ...(op.effect === "read" && isObject(placed.body) && op.call.protocol !== "soap" ? placed.body : {}), ...placed.query } as Record<string, unknown>;
      const many = this.kinds.uses.get(op.id)?.gives?.many && !/^get(-|$)/.test(action) || LIST.test(action);
      for (const [name, value] of Object.entries(flat)) {
        const n = loose(name); if (op.body?.fields?.[name]?.format === "byte") continue;
        const own = n === loose(kind.id) || n === kind.key + "id" || n === "id" || (n === kind.key && !many && typeof value !== "object") || (this.kinds.get(n) === kind && !many && typeof value !== "object") || (n === "number" && op.effect === "read" && !many);
        if (own && !WHERE.test(name) && (!many || op.effect !== "read") && (typeof value === "string" || typeof value === "number")) { target = { name, value }; used.add(name); break; }
      }
      // SOAP asks for records by a list of references.
      if (!target && op.call.protocol === "soap" && (op.effect === "read" ? action !== "search" : op.effect === "delete")) { const id = firstId(placed.body); if (id) target = { name: "ID", value: id }; }
      const need = op.params.filter((p) => p.required && p.in === "query").map((p) => p.name).concat(op.body?.required ?? []);
      for (const name of need) { const v = placed.query[name] ?? (isObject(placed.body) ? placed.body[name] : undefined); if (used.has(name) || typeof v !== "string" || !/id$/i.test(name) && !this.link(name, { type: "string" }, kind) || !this.kinds.get(name.replace(/_?id$/i, "")) || this.kinds.get(name.replace(/_?id$/i, "")) === kind) continue; if (op.effect === "read" || !(name in kind.fields)) { parents.push({ thing: one(name.replace(/_?id$/i, "")), name, value: v }); used.add(name); } }
    }
    for (const p of parents) {
      const k = this.kinds.get(p.thing);
      if (/^(me|~|-|_|self|default|primary)$/i.test(p.value)) continue;
      if (k && k !== kind) {
        let r = this.#one(k, p.value);
        // None was given and no call here reads one, so nobody can say that it is not there.
        if (!r && !this.#real(k)) { r = this.#make(k, 1000 + this.#count++); r.id = p.value; this.#setId(r); this.records(k).push(r); }
        if (!r) throw new Refusal(404, "not_found", `There is no ${words(k)} ${JSON.stringify(p.value)}`, p.name);
        p.value = r.id;
      }
    }
    return { ...(target ? { target } : {}), parents, used };
  }

  #mine(kind: Kind): string { const people = kind.people ? kind : ["user", "worker", "employee", "member", "sysuser", "person"].map((k) => this.kinds.all.get(k)).find(Boolean); if (!people) return ""; const list = this.records(people); return ((this.#who && list.find((r) => this.#is(r, this.#who!))) ?? list[0])?.id ?? ""; }
  #single(kind: Kind, parents: { thing: string; value: string }[]): Rec {
    const list = this.#open(kind);
    if (this.#who && kind.people && !parents.length) { const own = list.find((r) => this.#is(r, this.#who!)); if (own) return own; }
    return list.find((r) => parents.length && parents.every((p) => this.#hung(r, p.thing) === p.value)) ?? list[0] ?? this.#make(kind, 0);
  }

  /** The id of what a record hangs from: a link among its fields, or where it was put. */
  #hung(rec: Rec, thing: string): string | undefined {
    if (rec.within[thing] !== undefined) return rec.within[thing];
    for (const [k, v] of Object.entries(rec.data)) {
      if (rec.said && !rec.said.has(k)) continue;
      if (isObject(v) && LINK in v && (v.kind === thing || loose(k).replace(/id$/, "") === thing)) return String(v[LINK]);
      if ((typeof v === "string" || typeof v === "number") && (loose(k) === thing + "id" || loose(k) === thing)) return String(v);
    }
    return undefined;
  }
  /** Invented records are shared out among the things they could hang from. */
  #hangs(rec: Rec, parents: { thing: string; value: string }[]) {
    for (const p of parents) { if (!this.kinds.get(p.thing)) continue; const at = this.#hung(rec, p.thing); if (at === undefined) rec.within[p.thing] = p.value; else if (at !== p.value && !rec.made && (rec.within[p.thing] === undefined || p !== parents[0])) continue; else if (at !== p.value) throw new Refusal(404, "not_found", `${words(rec.kind)} ${rec.id} is not in ${p.thing} ${p.value}`); }
  }
  #put(rec: Rec, thing: string, value: string) {
    const field = Object.entries(rec.kind.fields).find(([k]) => loose(k) === thing + "id" || loose(k) === thing);
    const target = this.kinds.get(thing);
    if (field && target) rec.data[field[0]] = { [LINK]: value, kind: target.key };
    else rec.within[thing] = value;
  }

  /** Records that hang from what is named: the comments of one ticket. */
  under(kind: Kind, parents: { thing: string; value: string }[]): Rec[] {
    let list = [...this.#open(kind)];
    for (const p of parents) {
      const holder = this.kinds.get(p.thing), among = holder ? this.records(holder) : [];
      if (!holder || /^(me|~|-|_|self|default|primary)$/i.test(p.value)) continue;
      list = list.filter((r) => {
        let at = this.#hung(r, p.thing);
        // Invented records are shared out among the nearest thing they are listed under; further up goes with it.
        // One that a test gives without saying where it hangs is found wherever it is looked for, unless the test gives several such places.
        if (at === undefined && !r.made && notesFor(this.id).stock?.[kind.key]) return true;
        if (at === undefined && !r.made && this.#given.has(kind) && !(this.#given.has(holder) && among.length > 1)) return true;
        if (at === undefined && !r.made) at = r.within[p.thing] = p === parents[0] && among.length ? among[r.index % Math.min(among.length, 4)]!.id : p.value;
        return at === undefined || at === p.value || (p !== parents[0] && !r.made && r.within[p.thing] !== undefined);
      });
    }
    return list;
  }

  #list(op: Operation, kind: Kind, placed: Placed, parents: { thing: string; name: string; value: string }[], used: Set<string>, now: Now, entry: Entry, wire: Asked, spot?: Spot) {
    // A search over everything says which kind is meant in its own words, and that comes before the rest.
    const meant = Object.entries(placed.query).flatMap(([k, v]) => (/^filter\[(type|object)\]$/i.test(k) ? [text(v)] : WHERE.test(k) && typeof v === "string" ? [...v.matchAll(/(?:^|\s)(?:type|object):(\w+)/gi)].map((m) => m[1]!) : [])).map((w) => ({ w, k: this.kinds.get(w) }));
    if (meant.length === 1) { const { w, k } = meant[0]!; if (!k && "filter[type]" in placed.query) throw new Refusal(400, "bad_value", `There is no kind of record called "${w}"`, "filter[type]"); if (k && k !== kind) { kind = k; parents = []; } }
    let list = this.under(kind, parents);
    const given = { ...placed.query, ...Object.fromEntries(Object.entries(placed.header).filter(([k]) => /modified/i.test(k))), ...(op.call.protocol === "soap" ? {} : isObject(placed.body) ? placed.body : {}) } as Record<string, unknown>;
    const look = (r: Rec, path: string) => this.#look(r, path);
    const by = notesFor(this.id).under?.[op.id.split(".").slice(-3).join(".")];
    if (by && parents[0]) { const to = parents[0].value; list = this.#open(kind).filter((r) => same(this.#look(r, by), to)); }
    if (op.call.protocol === "soap") list = this.#envelope(kind, list, placed.body, entry);
    let sort: { field: string; down: boolean }[] = [];
    for (const [name, value] of Object.entries(given)) {
      if (used.has(name) || empty(value) || PAGE.test(name) || name === op.pages?.ask || name === op.pages?.size) continue;
      const n = loose(name);
      if (ORDER.test(name)) { if (typeof value === "string" && !/^(asc|desc)$/i.test(value)) { try { sort = orders(value); } catch (e) { if (/\s|,/.test(value)) throw e; } } else if (Array.isArray(value)) sort = value.flatMap((v) => (isObject(v) && v.propertyName ? [{ field: String(v.propertyName), down: /desc/i.test(String(v.direction)) }] : typeof v === "string" ? orders(v) : [])); const how = given.sort_order ?? given.direction ?? given.order ?? given.sortOrder; if (sort[0] && /^desc/i.test(text(how))) sort[0].down = true; continue; }
      if (SELECT.test(name) || /^(sort_?order|direction|sort_?direction)$/i.test(name)) continue;
      if (/^filter_?groups$/i.test(name) && Array.isArray(value)) { list = list.filter((r) => value.some((g) => isObject(g) && Array.isArray(g.filters) && g.filters.every((f) => this.#judge(r, f)))); continue; }
      if (/^filters?$/i.test(name) && isObject(value)) { for (const [f, v] of Object.entries(value)) list = list.filter((r) => this.#meets(this.#look(r, f), v)); continue; }
      if (/^filter\[(type|object)\]$/i.test(name)) continue;
      // Twilio's `DateSent>`, which means that day or later since an "=" follows it in the address, and names that end in _gte.
      const sign = /^(.+?)(?:(>=?|<=?)|(?:\[|__|[_.])(gte?|lte?)\]?)$/i.exec(name), by = sign ? this.#field(kind, sign[1]!) : undefined;
      if (sign && by && typeof value !== "object") { const how = (sign[3] ?? (sign[2]!.startsWith(">") ? "gte" : "lte")).toLowerCase(); list = list.filter((r) => { const o = inOrder(this.#look(r, by), value); return o !== undefined && (how === "gte" ? o >= 0 : how === "gt" ? o > 0 : how === "lte" ? o <= 0 : o < 0); }); continue; }
      const field = this.#field(kind, name);
      if (WHERE.test(name) && typeof value === "string" && !(field && !STRICT.test(name) && !/^(q|query|search)$/i.test(name))) {
        if (STRICT.test(name) || isFilter(value)) {
          const f = readFilter<Rec>(value, now);
          const bad = f.fields.find((x) => !this.#knows(kind, x));
          if (bad && !list.length) continue;
          if (bad && Object.keys(kind.fields).length < 6) throw new BeyondPractice(`"${bad}" of ${words(kind)} records, since the catalogue does not say what fields they have; give one with it in the test`);
          if (bad) throw new FilterError(`${this.platform.name}'s ${words(kind)} has no "${bad}"`);
          list = list.filter((r) => f.test(r, look));
          if (f.order.length) sort = f.order;
        } else {
          const s = readSearch(value), knows = notesFor(this.id).search;
          if (knows && /(^|\s)OR(\s|$)|[(){}]/.test(value)) throw new BeyondPractice(`"OR" and brackets in a search (${name}: ${value})`);
          for (const p of s.pairs) { const word = knows?.[p.field.replace(/^-/, "").toLowerCase()]; if (word) { const t = wordTest(word, p.value, now); if (t) list = list.filter((r) => t(r.data) !== p.field.startsWith("-")); continue; } if (/^(type|object)$/i.test(p.field)) { if (this.kinds.get(p.value) && this.kinds.get(p.value) !== kind) kind = this.kinds.get(p.value)!, list = [...this.#open(kind)]; continue; } const not = p.field.startsWith("-"), f = not ? p.field.slice(1) : p.field; if (knows || !this.#knows(kind, f)) throw new BeyondPractice(`"${f}:" in a search of ${words(kind)} records (${name}: ${value})`); list = list.filter((r) => { const v = this.#look(r, f), o = inOrder(v, p.value); return (p.op === "=" ? this.#meets(v, p.value) || (typeof v === "string" && !/^\d+$/.test(p.value) && !this.kinds.all.get(kind.key)?.fields[f]?.choices && v.toLowerCase().includes(p.value.toLowerCase())) || (/^me$/i.test(p.value) && now.me.includes(text(v))) : o !== undefined && (p.op === ">" ? o > 0 : p.op === "<" ? o < 0 : p.op === ">=" ? o >= 0 : o <= 0)) !== not; }); }
          if (s.words.length) list = list.filter((r) => { const all = JSON.stringify(this.show(r)).toLowerCase(); return s.words.every((w) => all.includes(w)); });
        }
        continue;
      }
      if (field !== undefined) { const wants = Array.isArray(value) ? value : typeof value === "string" ? value.split(",").map((x) => x.trim()) : [value];
        if (wants.length === 1 && /^(all|any|\*)$/i.test(text(wants[0])) && !kind.fields[field]?.choices?.some((c) => same(c, wants[0]))) continue;
        // Of a record's many labels, all that are named. Of its one state, any.
        list = list.filter((r) => Array.isArray(r.data[field]) && !isObject(value) ? wants.every((w) => this.#meets(this.#look(r, field), w)) : isObject(value) ? this.#meets(this.#look(r, field), value) : wants.some((w) => this.#meets(this.#look(r, field), w) || (/^@?me$/i.test(text(w)) && now.me.includes(text(this.#look(r, field)))))); continue; }
      const day = this.#dayField(kind, n);
      if (day && (isDate(value) || (typeof value !== "object" && /^\d{9,}/.test(text(value)))) && (SINCE.test(name) || UNTIL.test(name))) { const from = SINCE.test(name) && !/before|until|latest|end|max/i.test(name); list = list.filter((r) => { const o = inOrder(this.#look(r, day), value); return o === undefined || (from ? o >= 0 : o <= 0); }); continue; }
      entry.ignored.push(name);
    }
    for (const s of [...sort].reverse()) if (this.#knows(kind, s.field)) list.sort((a, b) => { const x = this.#look(a, s.field), y = this.#look(b, s.field); return (x === undefined || x === null ? 1 : y === undefined || y === null ? -1 : compare(x, y)) * (s.down ? -1 : 1); });
    // One was asked for by what is known of it, and there is none.
    if (!list.length && spot && !spot.many && !op.pages) throw new Refusal(404, "not_found", `There is no such ${words(kind)}`);
    return this.#paged(op, spot, list, given, wire);
  }

  /** What a SOAP body asks for: a field with a word for how it is to match, or a value under a name. The rest is said to be passed over. */
  #envelope(kind: Kind, list: Rec[], body: unknown, entry: Entry): Rec[] {
    const walk = (v: unknown, under: string) => {
      if (!isObject(v)) return;
      for (const [name, x] of Object.entries(v)) {
        if (empty(x) || /^@/.test(name) || /^(response|request_?reference|version|page|count)/i.test(name)) continue;
        const field = this.#field(kind, name);
        if (isObject(x) && ("@operator" in x || "searchValue" in x)) {
          const how = text(x["@operator"] ?? "is"), test = operatorTest(how, x.searchValue ?? x.predefinedSearchValue, x.searchValue2);
          if (!test || x.predefinedSearchValue !== undefined) throw new BeyondPractice(`"${x.predefinedSearchValue ?? how}" in a search (${name})`);
          if (!field && !this.#knows(kind, name)) throw new BeyondPractice(`"${name}" of ${words(kind)} records; give one with it in the test`);
          list = list.filter((r) => test(this.#look(r, field ?? name)));
        } else if (field && typeof x !== "object") list = list.filter((r) => this.#meets(this.#look(r, field), x));
        else if (isObject(x) || (Array.isArray(x) && x.some(isObject))) for (const y of Array.isArray(x) ? x : [x]) walk(y, name);
        else entry.ignored.push(under ? `${under}.${name}` : name);
      }
    };
    walk(body, "");
    return list;
  }

  #paged(op: Operation, spot: Spot | undefined, list: Rec[], given: Record<string, unknown>, wire: Asked) {
    const p = op.pages, total = list.length;
    const asked = Number((p?.size && given[p.size]) ?? given.limit ?? given.per_page ?? given.pageSize ?? given.page_size ?? given.$top ?? given.maxResults ?? given.first ?? given.sysparm_limit ?? 100);
    const size = Math.min(200, Math.max(1, Number.isFinite(asked) && asked > 0 ? asked : 100));
    const at = p ? given[p.ask] : undefined;
    let start = 0;
    if (p?.how === "page") start = (Math.max(1, Number(at ?? 1)) - 1) * size;
    else if (p?.how === "offset") start = Number(at ?? 0);
    else if (at !== undefined && at !== "") { const id = list.findIndex((r) => r.id === text(at)); start = id >= 0 ? id + 1 : Number(/^p(\d+)$/.exec(Buffer.from(text(at), "base64url").toString())?.[1] ?? NaN); if (Number.isNaN(start)) throw new Refusal(400, "bad_cursor", `"${p!.ask}" is not one that was given out`, p!.ask); }
    const page = list.slice(start, start + size), more = start + size < total;
    if (this.#twice && page.length) page.unshift(page[0]!);
    const headers: Record<string, string> = {};
    const value = this.#answer(op, spot, page, { total, more, start, size });
    if (p && more) {
      const byId = /starting_?after|^after_?id$/i.test(p.ask), cursor = byId ? page.at(-1)!.id : Buffer.from(`p${start + size}`).toString("base64url");
      const next = new URL(wire.url); next.searchParams.set(p.ask, p.how === "page" ? String(start / size + 2) : p.how === "offset" ? String(start + size) : cursor);
      if (p.how === "link" && (!p.next || /^link$/i.test(p.next))) headers.link = `<${next.href}>; rel="next"`;
      else if (p.next && isObject(value) && !byId) set(value, p.next.replace(/^result\./, "").split(/(?<!@[\w]*)\.(?!nextLink)/), p.how === "link" || /link|url|href/i.test(p.next) ? next.href : p.how === "page" ? start / size + 2 : p.how === "offset" ? start + size : cursor);
    }
    return { status: 200, value, headers };
  }

  #sql(op: Operation, spot: Spot | undefined, f: Filter<Rec>, entry: Entry) {
    const from = f.from!.split(".").at(-1)!.replace(/^all(?=[A-Z])/, "");
    const kind = this.kinds.get(from) ?? (notesFor(this.id).kinds?.[one(from)] ? this.kinds.add(from) : undefined);
    if (!kind) throw new Refusal(400, "no_such_record", `${this.platform.name} has no "${f.from}" to select from`);
    const bad = [...f.fields, ...(f.select ?? []).filter((x) => /^[\w.]+$/.test(x)), ...f.order.map((o) => o.field)].find((x) => !this.#knows(kind, x));
    if (bad) throw new Refusal(400, "no_such_field", `${kind.name} has no "${bad}"`, bad);
    let list = this.#open(kind).filter((r) => f.test(r, (x, p) => this.#look(x, p)));
    for (const s of [...f.order].reverse()) list.sort((a, b) => compare(this.#look(a, s.field), this.#look(b, s.field)) * (s.down ? -1 : 1));
    list = list.slice(f.skip ?? 0, f.most === undefined ? undefined : (f.skip ?? 0) + f.most);
    const rows = list.map((r) => (f.select ? Object.fromEntries(f.select.map((x) => [x, this.#look(r, x) ?? null])) : this.show(r)));
    for (const row of rows) for (const k of Object.keys(row)) if (k.includes(".")) { const v = row[k]; delete row[k]; set(row, k.split("."), v); }
    const count = f.select?.length === 1 && /^count\(/i.test(f.select[0]!);
    const value: Record<string, unknown> = {};
    const at = spot?.many && spot.path.length ? spot.path : Object.entries(op.result?.fields ?? {}).filter(([, s]) => s.type === "array").map(([k]) => [k])[0] ?? [this.id === "salesforce" ? "records" : "data"];
    set(value, at, count ? [] : rows);
    this.#extras(op.result, value, at, { total: rows.length, more: false, start: 0, size: rows.length });
    for (const k of ["totalSize", "total", "count"]) if (count) value[k] = list.length; else if (!op.result?.fields && value[k] === undefined && k === "totalSize") value[k] = rows.length;
    if (value.done === undefined && this.id === "salesforce") value.done = true;
    void entry;
    return { status: 200, value };
  }

  /** The answer in the call's own wrapping. */
  #answer(op: Operation, spot: Spot | undefined, recs: Rec[], page?: { total: number; more: boolean; start: number; size: number }): unknown {
    const s = op.result;
    if (!s) return undefined;
    if (s.type !== "object" && s.type !== "array" && s.type !== "any") return s.type === "string" ? `${this.platform.name}, practice copy of ${op.record.toLowerCase()} ${recs[0]?.id ?? ""}`.trim() : s.type === "boolean" ? true : Number(recs[0]?.id) || recs.length;
    if (!spot) {
      if (s.type !== "object" || !s.fields) return recs[0] ? this.#project(recs[0], undefined) : {};
      // Only the outcome: { id, success }.
      const out: Record<string, unknown> = {}, r = recs[0];
      this.#extras(s, out, [], page);
      for (const [k, f] of Object.entries(s.fields)) if (r && out[k] === undefined) { const n = loose(k); if (n === "id" || n === r.kind.key + "id" || k === r.kind.id) out[k] = this.#shaped(r.id, f, r, 0); else if (r.data[k] !== undefined && f.type !== "object" && f.type !== "array") out[k] = this.#shaped(r.data[k], f, r, 0); else if (n === "created") out[k] = true; else if (n === "errors" && f.type === "array") out[k] = []; else if (r.within[n] !== undefined) out[k] = r.within[n]; }
      return out;
    }
    const only = op.effect === "read" ? (r: Rec, v: unknown) => (isObject(v) ? notesFor(this.id).picked?.[r.kind.key]?.(v, this.#asked, op.id) ?? v : v) : (_: Rec, v: unknown) => v;
    const shown = recs.map((r) => only(r, this.#project(r, spot.shape)));

    const value = spot.many ? shown : shown[0] ?? {};
    if (!spot.path.length) return value;
    const out: Record<string, unknown> = {};
    set(out, spot.path, value);
    this.#extras(s, out, spot.path, page, recs[0]);
    return out;
  }
  #extras(s: Shape | undefined, out: Record<string, unknown>, taken: string[], page?: { total: number; more: boolean; start: number; size: number }, rec?: Rec) {
    const walk = (fields: Record<string, Shape>, into: Record<string, unknown>, deep: number, required: string[] = []) => {
      for (const [k, f] of Object.entries(fields)) {
        if (into[k] !== undefined) { if (deep === 0 && k === taken[0] && f.type === "object" && taken.length > 1) walk(f.fields ?? {}, into[k] as Record<string, unknown>, deep + 1, f.required); continue; }
        const n = loose(k);
        if (/^(ok|success|succeeded|issuccess|done|complete)$/.test(n) && (f.type === "boolean" || f.type === "any")) into[k] = n === "done" || n === "complete" ? !page?.more : true;
        else if (f.choices?.length === 1) into[k] = f.choices[0];
        // { status: { isSuccess, statusDetail } }: it went well, so there is nothing more to say.
        else if (f.type === "object" && Object.entries(f.fields ?? {}).some(([x, y]) => /^(is)?success$/.test(loose(x)) && y.type === "boolean")) into[k] = Object.fromEntries(Object.keys(f.fields!).filter((x) => /^(is)?success$/.test(loose(x))).map((x) => [x, true]));
        else if (page && /^(total|totalcount|totalresults?|totalsize|totalitems|itemcount|count|resultcount|totalrecords|recordcount|odatacount)$/.test(n) && f.type !== "object" && f.type !== "string") into[k] = page.total;
        else if (page && /^(hasmore|hasnextpage|more|morerecords|moreresults|incompleteresults)$/.test(n)) into[k] = n === "incompleteresults" ? false : page.more;
        else if (page && /^(page|pagenumber|currentpage)$/.test(n) && (f.type === "integer" || f.type === "number")) into[k] = Math.floor(page.start / page.size) + 1;
        else if (page && /^(pagesize|perpage|limit|maxresults|resultsperpage)$/.test(n) && (f.type === "integer" || f.type === "number")) into[k] = page.size;
        else if (page && /^(pagecount|totalpages)$/.test(n) && f.type !== "object") into[k] = Math.max(1, Math.ceil(page.total / page.size));
        else if (page && /^(offset|start|startat|startindex|skip)$/.test(n) && f.type === "integer") into[k] = page.start;
        else if (rec && deep === 0 && (rec.within[n] ?? (n === loose(rec.kind.id) ? rec.id : undefined)) !== undefined && f.type !== "object") into[k] = this.#shaped(rec.within[n] ?? rec.id, f, rec, 0);
        else if (f.type === "object" && f.fields && deep < 1 && /pag|meta|response(results|metadata)|link/.test(n)) { const inner: Record<string, unknown> = {}; walk(f.fields, inner, deep + 1, f.required); if (Object.keys(inner).length) into[k] = inner; }
        else if (required.includes(k)) into[k] = this.#needed(k, f, rec ?? (this.#blank ??= { ...this.#make(this.kinds.add("answer"), 0), data: {} }));
      }
    };
    walk(s?.fields ?? {}, out, 0, s?.required);
  }

  // ---- changing

  #new(kind: Kind, i: number): Rec {
    const rec = this.#make(kind, i, true);
    rec.made = true;
    // What the platform itself sets on something new: its id, number, dates, links to itself, first state. The rest was not said.
    const keep = (fields: Record<string, Shape>, data: Record<string, unknown>, deep: number) => {
      for (const [k, v] of Object.entries(data)) {
        const n = loose(k), s = fields[k] ?? { type: "any" as const };
        const own = k === kind.id || n === "id" || s.readOnly || /^(created|updated|modified|opened|lastmodified|sys(created|updated)|date$|ts$|timestamp)/.test(n) || /^(number|key)$/.test(n) || n === kind.key + "number" || n === "docnumber" || s.choices?.length === 1 || /^(archived|deleted|active|isactive|enabled|livemode)$/.test(n) || /(url|permalink|href|self)$/.test(n) && s.format === "uri" || (/^(currency|currencycode)$/.test(n)) || /^(createdby|creator|author|user|openedby|submitter|requester)(id|name)?$/.test(n);
        if (own) { if (isObject(v) && LINK in v && this.kinds.all.get(String(v.kind))?.people) data[k] = { [LINK]: this.#mine(this.kinds.all.get(String(v.kind))!), kind: v.kind }; continue; }
        if (isObject(v) && !(LINK in v) && deep < 2) { keep(s.fields ?? {}, v, deep + 1); if (!Object.keys(v).length) delete data[k]; continue; }
        if (/^(status|state|stage|dealstage|hspipelinestage|stagename)$/.test(n)) { data[k] = first(s.choices) ?? "new"; continue; }
        delete data[k];
      }
    };
    keep(kind.fields, rec.data, 0);
    return rec;
  }

  /** Takes what was sent into a record. Links must point at something that is there. */
  #take(rec: Rec, sent: Record<string, unknown>, o: { check: boolean; skip?: string[] }) {
    const into = (data: Record<string, unknown>, given: Record<string, unknown>, fields: Record<string, Shape>, deep: number) => {
      for (const [k, v] of Object.entries(given)) {
        if (v === undefined || (deep === 0 && (o.skip?.includes(k) || (o.check && k === rec.kind.id)))) continue;
        const s = fields[k] ?? { type: "any" as const };
        if (v === null) { data[k] = null; continue; }
        const target = deep < 3 && !fields[k]?.choices ? this.link(k, fields[k] ?? (isObject(v) ? { type: "object", fields: Object.fromEntries(Object.keys(v).map((x) => [x, { type: "any" as const }])) } : { type: "string" }), rec.kind) : undefined;
        if (target && !Array.isArray(v)) {
          const id = isObject(v) ? Object.entries(v).find(([x]) => loose(x) === "id" || loose(x) === target.key + "id" || loose(x) === loose(target.id))?.[1] : v;
          const name = isObject(v) ? Object.entries(v).find(([x, y]) => typeof y === "string" && /name$|email|number/i.test(x))?.[1] : undefined;
          let hit = id !== undefined && typeof id !== "object" ? this.#one(target, text(id)) : typeof name === "string" ? this.#one(target, name) : undefined;
          if (!hit && id !== undefined && typeof id !== "object" && o.check && (this.kinds.uses.size === 0 || this.#real(target)) && !this.#own(text(id)) && !(deep > 0 && !isObject(v) && Object.entries(given).some(([x, y]) => typeof y === "string" && /^(name|email|email_?address)$/i.test(x)))) throw new Refusal(400, "no_such_record", `There is no ${words(target)} ${JSON.stringify(id)}`, k);
          if (!hit && isObject(v) && (name !== undefined || (id !== undefined && !o.check))) { hit = this.#make(target, this.records(target).length); hit.made = o.check; into(hit.data, v, target.fields, deep + 1); if (id !== undefined) hit.id = text(id); else this.#setId(hit); renamed(hit, name); this.records(target).push(hit); }
          if (hit) { data[k] = { [LINK]: hit.id, kind: target.key }; continue; }
          data[k] = v;
          continue;
        }
        if (isObject(v) && isObject(data[k]) && !(LINK in (data[k] as object))) { into(data[k] as Record<string, unknown>, v, s.fields ?? {}, deep + 1); continue; }
        if (isObject(v)) { const fresh: Record<string, unknown> = {}; into(fresh, v, s.fields ?? {}, deep + 1); data[k] = fresh; continue; }
        // A label given by its name alone comes back as a label.
        if (Array.isArray(v) && s.items?.fields?.name && v.some((x) => typeof x === "string")) { data[k] = v.map((x) => (typeof x === "string" ? { name: x } : x)); continue; }
        if (Array.isArray(v) && v.every(isObject)) { data[k] = v.map((x) => { const fresh: Record<string, unknown> = {}; into(fresh, x, s.items?.fields ?? {}, deep + 1); return fresh; }); continue; }
        data[k] = v;
      }
    };
    into(rec.data, sent, rec.kind.fields, 0);
  }
  /** Whether a kind is one its calls keep, so that an id unknown there is a mistake. */
  #real(kind: Kind): boolean { return kind.source !== "" || this.#given.has(kind); }
  #own(id: string): boolean { return /^(me|@me|self|default|~)$/i.test(id) || id === (this.#who ?? this.me).id || id === (this.#who ?? this.me).email; }

  /** "approve", "close", "void": the state the word leads to. */
  #act(rec: Rec, action: string, sent: Record<string, unknown>) {
    const verb = action.split("-")[0]!;
    if (/^(update|patch|replace|set|edit|create|upsert|add|get|run)$/.test(verb)) return;
    const stem = verb.replace(/(e|y)$/, "").toLowerCase();
    for (const [k, s] of Object.entries(rec.kind.fields)) {
      if (Object.hasOwn(sent, k)) continue;
      const n = loose(k);
      if (/^(status|state|stage)$|status$/.test(n) && s.type === "string") {
        const same: Record<string, RegExp> = { approv: /approv|authori[sz]/i, void: /void/i, cancel: /cancel|void/i, clos: /clos|resolv|done/i, reopen: /open/i, pa: /paid/i, submit: /submit|pending/i, post: /post|authori[sz]/i, send: /sent|open|submitted/i, finaliz: /open|final/i, archiv: /archiv/i, activat: /^active|enabl/i, deactivat: /inactive|disabl/i, reject: /reject|declin/i, complet: /complet|done/i };
        const to = s.choices?.find((c) => c.toLowerCase().includes(stem)) ?? s.choices?.find((c) => same[stem]?.test(c));
        if (to) rec.data[k] = to; else if (!s.choices) rec.data[k] = /e$/.test(verb) ? verb + "d" : /y$/.test(verb) ? verb.slice(0, -1) + "ied" : verb === "send" ? "sent" : verb + "ed";
      } else if (s.type === "boolean" && (n.includes(stem) && stem.length > 3 || n === "is" + stem)) rec.data[k] = true;
      else if (s.type === "boolean" && /^un/.test(verb) && n.includes(stem.slice(2))) rec.data[k] = false;
      else if (verb === "send" || verb === "email") { if (/^(senttocontact|sent|emailsent)$/.test(n) && s.type === "boolean") rec.data[k] = true; }
    }
  }

  /** What a new record does to those it points at: a payment lowers what is owed. */
  #ripple(rec: Rec) {
    if (!/payment|receipt|allocation|refund|credit/.test(rec.kind.key)) return;
    const paid = Object.entries(rec.data).find(([k, v]) => /^(amount|total|paymentamount|amountapplied)$/.test(loose(k)) && (typeof v === "number" || (typeof v === "string" && !Number.isNaN(Number(v)))))?.[1];
    if (paid === undefined) return;
    for (const v of Object.values(rec.data)) {
      if (!isObject(v) || !(LINK in v)) continue;
      const target = this.#one(this.kinds.all.get(String(v.kind))!, String(v[LINK]));
      const due = target && Object.keys(target.data).find((k) => /^(amountdue|amountremaining|balance|balancedue|outstanding|openamount)$/.test(loose(k)));
      const back = target && /refund/.test(rec.kind.key) ? Object.keys(target.data).find((k) => /^(amountrefunded|refundedamount|totalrefunded)$/.test(loose(k))) : undefined;
      if (target && back) {
        const whole = Number(get(target.data, "amount") ?? get(target.data, "total") ?? 0), now = cents(Number(target.data[back]) + Number(paid));
        if (now > whole) throw new Refusal(400, "too_much", `${text(paid)} is more than the ${text(cents(whole - Number(target.data[back])))} left to refund`);
        target.data[back] = now;
        if (now === whole) for (const [k, s] of Object.entries(target.kind.fields)) if (loose(k) === "refunded" && s.type === "boolean") target.data[k] = true;
        continue;
      }
      if (!target || !due) continue;
      const left = cents(Number(target.data[due]) - Number(paid) * (/refund/.test(rec.kind.key) ? -1 : 1));
      if (left < 0) throw new Refusal(400, "too_much", `${text(paid)} is more than the ${text(target.data[due])} still owed`);
      target.data[due] = left;
      for (const [k, x] of Object.entries(target.data)) if (/^(amountpaid|paidamount)$/.test(loose(k))) target.data[k] = cents(Number(x) + Number(paid));
      if (left === 0) { const s = Object.entries(target.kind.fields).find(([k]) => /^(status|state)$/.test(loose(k))); const to = s?.[1].choices?.find((c) => /^paid$/i.test(c)) ?? (s && !s[1].choices ? "paid" : undefined); if (s && to) target.data[s[0]] = to; }
    }
  }

  // ---- reading fields

  /** The value under a name in any of the ways a filter writes it: Contact.Name, contact_id, properties.dealname. */
  #look(rec: Rec, path: string): unknown {
    path = this.#called(rec.kind, path); if (path === "*") return worded(rec.data);
    const parts = path.replace(/\[\*?\]/g, "").split(".");
    let v: unknown = rec.data, at: Rec | undefined = rec;
    for (let i = 0; i < parts.length; i++) {
      const p = loose(parts[i]!);
      if (isObject(v) && LINK in v) { at = this.#one(this.kinds.all.get(String(v.kind))!, String(v[LINK])); if (p === "id" || p === `${String(v.kind)}id` || p === "value") return v[LINK]; v = at?.data; }
      if (Array.isArray(v)) { v = v.map((x) => (isObject(x) ? get(x, p) : undefined)); continue; }
      if (!isObject(v)) return i === 0 ? undefined : v;
      let next = get(v, p);
      if (next === undefined) next = get(v, p + "id");
      if (next === undefined && i === 0) for (const inner of Object.values(v)) if (isObject(inner) && !(LINK in inner) && get(inner, p) !== undefined) { next = get(inner, p); break; }
      if (next === undefined && i === 0 && rec.within[p.replace(/id$/, "")] !== undefined) next = rec.within[p.replace(/id$/, "")];
      if (next === undefined && i === 0 && (p === "id" || p === rec.kind.key + "id")) return rec.id;
      v = next;
    }
    if (isObject(v) && LINK in v) { const t = this.#one(this.kinds.all.get(String(v.kind))!, String(v[LINK])); return t ? new Linked(String(v[LINK]), this.#names(t)) : v[LINK]; }
    return v;
  }
  #path(data: Record<string, unknown>, name: string): unknown { const v = get(data, loose(name)); return isObject(v) && LINK in v ? v[LINK] : v; }
  #knows(kind: Kind, path: string): boolean {
    if (kind.open || !Object.keys(kind.fields).length) return true;
    path = this.#called(kind, path); if (path === "*") return true;
    const [head, ...rest] = path.split(".");
    if (/^count\(/i.test(path) || /^(id|attributes)$/i.test(head!)) return true;
    const f = this.#field(kind, head!);
    // A field of the customer's own, or one the catalogue does not list, is known by the records given with it.
    if (!f) return this.records(kind).some((r) => get(r.data, loose(head!)) !== undefined);
    if (!rest.length) return true;
    const s = kind.fields[f], target = s && this.link(f, s, kind);
    return target ? this.#knows(target, rest.join(".")) : s?.type !== "object" || !s.fields || !!s.other || Object.keys(s.fields).some((k) => loose(k) === loose(rest[0]!));
  }
  /** The field a parameter filters on, however it writes it: Statuses, contactIDs, assignee_id. */
  #field(kind: Kind, name: string): string | undefined {
    const n = loose(name).replace(/^filter/, ""), s = singular(n), names = Object.keys(kind.fields);
    const inner = () => Object.entries(kind.fields).filter(([, f]) => f.fields).flatMap(([, f]) => Object.keys(f.fields!)).find((k) => loose(k) === n);
    return names.find((k) => loose(k) === n) ?? names.find((k) => loose(k) === s) ?? names.find((k) => loose(k) === n + "at" || loose(k) === n + "on") ?? names.find((k) => loose(k) === n + "id" || loose(k) + "id" === s || singular(loose(k)) === s.replace(/ids?$/, "")) ?? (/^(id|key)$/.test(s) || s === kind.key + "id" ? kind.id : undefined) ?? inner();
  }
  #dayField(kind: Kind, n: string): string | undefined {
    const days = Object.entries(kind.fields).filter(([k, s]) => s.format === "date" || s.format === "date-time" || /(date|_at|time|ts)$/i.test(k)).map(([k]) => k);
    const stem = n.replace(/(since|after|before|until|from|to|start|end|min|max|gte?|lte?|date|time)+$/g, "").replace(/^(min|max|start|end|from|to)/, "");
    return (stem && days.find((d) => loose(d).includes(stem.slice(0, 6)))) || (/modif|updat|chang/.test(n) ? days.find((d) => /modif|updat/i.test(d)) : undefined) || days.find((d) => /^(date|created|ts|start|issue|opened)/i.test(d)) || days[0];
  }
  #judge(r: Rec, f: unknown): boolean {
    if (!isObject(f)) return true;
    const v = this.#look(r, String(f.propertyName ?? f.field ?? f.name ?? "")), w = f.value, op = String(f.operator ?? "EQ").toUpperCase(), o = inOrder(v, w);
    switch (op) {
      case "EQ": case "=": return this.#meets(v, w);
      case "NEQ": case "!=": return !this.#meets(v, w);
      case "LT": return o !== undefined && o < 0; case "LTE": return o !== undefined && o <= 0;
      case "GT": return o !== undefined && o > 0; case "GTE": return o !== undefined && o >= 0;
      case "BETWEEN": return o !== undefined && o >= 0 && (inOrder(v, f.highValue) ?? 1) <= 0;
      case "IN": return Array.isArray(f.values) && f.values.some((x) => this.#meets(v, x));
      case "NOT_IN": return !(Array.isArray(f.values) && f.values.some((x) => this.#meets(v, x)));
      case "HAS_PROPERTY": return !empty(v); case "NOT_HAS_PROPERTY": return empty(v);
      case "CONTAINS_TOKEN": return text(v).toLowerCase().includes(text(w).toLowerCase().replaceAll("*", ""));
      default: throw new BeyondPractice(`the operator ${op}`);
    }
  }
  #meets(v: unknown, want: unknown): boolean {
    if (v instanceof Linked) return v.is(text(want));
    if (Array.isArray(v)) return v.some((x) => this.#meets(x, want));
    if (isObject(v) && !isObject(want)) return selves(v).some((x) => this.#meets(x, want));
    if (isObject(want)) return Object.entries(want).every(([k, x]) => { const o = inOrder(v, x); return /^(gte?|after|from|min)$/i.test(k) ? o !== undefined && (k.toLowerCase() === "gt" ? o > 0 : o >= 0) : /^(lte?|before|to|max)$/i.test(k) ? o !== undefined && (k.toLowerCase() === "lt" ? o < 0 : o <= 0) : true; });
    return same(v, want) || text(v).toLowerCase() === text(want).toLowerCase();
  }
  /** A name written loosely, put the way the description writes it. */
  #spell(item: Record<string, unknown>, fields: Record<string, Shape>): Record<string, unknown> {
    return Object.fromEntries(Object.entries(item).map(([k, v]) => [Object.hasOwn(fields, k) ? k : Object.keys(fields).find((f) => loose(f) === loose(k)) ?? k, v]));
  }
}

/** Marks a value that points at another record. */
const LINK = "\u0000link";
/** A link as a filter sees it: equal to the id, the number or the name of what it points at. */
class Linked { id: string; #names: string[]; constructor(id: string, names: string[]) { this.id = id; this.#names = names; } is(v: string) { return v === this.id || this.#names.some((n) => n.toLowerCase() === v.toLowerCase()); } toString() { return this.id; } toJSON() { return this.id; } }

const words = (k: Kind) => k.name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
const cents = (n: number) => Math.round(n * 100) / 100;
const get = (o: Record<string, unknown>, name: string): unknown => { for (const k of Object.keys(o)) if (loose(k) === name) return o[k]; return undefined; };
const dig = (v: unknown, path: string[]): unknown => path.reduce<any>((x, k) => x?.[k], v);
function set(o: Record<string, unknown>, path: string[], v: unknown) { let at = o; for (const k of path.slice(0, -1)) at = (isObject(at[k]) ? at[k] : (at[k] = {})) as Record<string, unknown>; at[path.at(-1)!] = v; }
const first = (choices?: string[]) => choices?.find((c) => /^(new|draft|open|todo|to do|not.?started|pending|active|submitted)$/i.test(c)) ?? choices?.[0];
function typed(v: string, p: Param): unknown { const t = p.type.replace(/\[\]$/, ""); return (t === "integer" || t === "number") && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : t === "boolean" && /^(true|false)$/.test(v) ? v === "true" : v; }
/** Every word that stands in a record. */
const worded = (v: unknown): string => (typeof v === "string" ? v : v !== null && typeof v === "object" ? Object.values(v).map(worded).filter(Boolean).join("\n") : "");
function touch(data: Record<string, unknown>, today: string, kind: Kind) { for (const [k, s] of Object.entries(kind.fields)) if (/^(updated|modified|lastmodified|sysupdated|updatedat|updateddate|modifieddate)/.test(loose(k)) && s.type !== "object") data[k] = s.type === "integer" ? Date.parse(`${today}T09:00:00Z`) / 1000 : s.format === "date" ? today : `${today}T09:00:00Z`; }
function renamed(r: Rec, name: unknown) { if (typeof name !== "string") return; if (r.about.names === "company") r.about.company = { ...r.about.company, name }; else if (r.about.names === "person") r.about.person = { ...r.about.person, name }; }
/** The first id asked for in a SOAP request's references. */
function firstId(v: unknown): string | undefined {
  if (Array.isArray(v)) { for (const x of v) { const id = firstId(x); if (id) return id; } return undefined; }
  if (!isObject(v)) return undefined;
  if (typeof v["#text"] === "string" && v["@type"] !== undefined) return v["#text"];
  for (const [k, x] of Object.entries(v)) if (/reference|^id$|^baseref$/i.test(k)) { const own = isObject(x) ? x["@internalId"] ?? x["@externalId"] : undefined; if (typeof own === "string") return own; }
  for (const [k, x] of Object.entries(v)) if (/reference|^id$/i.test(k)) { const id = firstId(x); if (id) return id; }
  return undefined;
}
/** Workday's way of naming a record: each of its ids with its type. */
function reference(s: Shape, id: string, index: number, kind: string, name?: string): Record<string, unknown> {
  const types = s.fields?.ID?.items?.fields?.["@type"]?.choices ?? ["WID", `${kind}_ID`];
  const other = types.find((t) => /employee|^(?!wid$)/i.test(t) && t !== "WID" && !/contingent/i.test(t)) ?? types.find((t) => t !== "WID");
  return { ID: [{ "#text": id, "@type": "WID" }, ...(other ? [{ "#text": String(21001 + index), "@type": other }] : [])], ...(name && s.fields?.["@Descriptor"] ? { "@Descriptor": name } : {}) };
}

/** Form bodies: a[b][0]=c. */
function unform(q: URLSearchParams, shape: Shape | undefined): unknown {
  const out: any = {};
  for (const [name, value] of q) {
    const path = [...name.matchAll(/[^[\]]+/g)].map((m) => m[0]);
    let at = out, s: Shape | undefined = shape;
    path.forEach((k, i) => { s = s?.type === "array" ? s.items : s?.fields?.[k] ?? s?.other; if (i === path.length - 1) at[k] = s && (s.type === "integer" || s.type === "number") && value !== "" && !Number.isNaN(Number(value)) ? Number(value) : s?.type === "boolean" && /^(true|false)$/.test(value) ? value === "true" : value; else at = at[k] ??= /^\d+$/.test(path[i + 1]!) || name.includes("[]") && i === path.length - 1 ? [] : {}; });
  }
  return out;
}
/** A no that GraphQL gives inside an answer that is otherwise well. A platform that is down, busy or does not know who asks is not that. */
const spoken = (status: number) => status < 500 && status !== 401 && status !== 429;
/** What of an answer is asked for: each field by the name it is given back under. */
/** An answer with only what was asked for in it, as every GraphQL service gives it. */
function wanted(v: unknown, w: Want): unknown {
  if (Array.isArray(v)) return v.map((x) => wanted(x, w));
  if (!isObject(v)) return v;
  return Object.fromEntries(Object.entries(w).flatMap(([as, f]) => {
    if (v[f.of] === undefined) return [];
    let one: unknown = v[f.of];
    const first = f.first;
    if (first !== undefined && isObject(one)) {
      const page: Record<string, unknown> = { ...one };
      for (const k of ["nodes", "edges"]) { const l = page[k]; if (Array.isArray(l) && l.length > first) { page[k] = l.slice(0, first); if (isObject(page.pageInfo)) page.pageInfo = { ...page.pageInfo, hasNextPage: true }; } }
      one = page;
    }
    return [[as, f.in ? wanted(one, f.in) : one]];
  }));
}
/** The arguments of the one field a GraphQL request asks for, and what it wants of the answer. */
function graphqlAsk(op: Operation, body: string): { args: Record<string, unknown>; want?: Want } {
  let sent: { query?: unknown };
  try { sent = JSON.parse(body); } catch { throw new Refusal(400, "bad_json", "The body is not JSON"); }
  if (typeof sent?.query !== "string") throw new Refusal(400, "no_query", "There is no query in the body");
  const query: string = sent.query;
  const at = query.indexOf(op.call.action ?? "\0");
  if (at < 0) throw new Refusal(400, "wrong_field", `The query does not ask for ${op.call.action}`);
  let i = at + op.call.action!.length;
  const space = () => { while (/[\s,]/.test(query[i] ?? "")) i++; };
  const bad = (): never => { throw new Refusal(400, "bad_query", `Cannot read the query at "${query.slice(i, i + 20)}"`); };
  const name = () => { const m = /^[_A-Za-z]\w*/.exec(query.slice(i)) ?? bad(); i += m[0].length; space(); return m[0]; };
  const value = (): unknown => {
    space();
    const c = query[i]!;
    if (c === "{") { i++; const o: Record<string, unknown> = {}; for (space(); query[i] !== "}"; space()) { const k = name(); if (query[i] !== ":") bad(); i++; o[k] = value(); } i++; return o; }
    if (c === "[") { i++; const l: unknown[] = []; for (space(); query[i] !== "]"; space()) { if (i >= query.length) bad(); l.push(value()); } i++; return l; }
    if (c === '"') { const m = /^"(?:[^"\\]|\\.)*"/.exec(query.slice(i)) ?? bad(); i += m[0].length; return JSON.parse(m[0]); }
    const m = /^[^\s,)}\]]+/.exec(query.slice(i)) ?? bad();
    i += m[0].length;
    return m[0] === "true" ? true : m[0] === "false" ? false : m[0] === "null" ? null : Number.isNaN(Number(m[0])) ? m[0] : Number(m[0]);
  };
  const given = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    space();
    if (query[i] !== "(") return out;
    i++;
    for (space(); query[i] !== ")"; space()) { if (i >= query.length) bad(); const k = name(); if (query[i] !== ":") bad(); i++; out[k] = value(); }
    i++; space();
    return out;
  };
  const marks = () => { for (space(); query[i] === "@"; space()) { i++; name(); given(); } };
  const want = (into: Want = {}): Want | undefined => {
    marks();
    if (query[i] !== "{") return undefined;
    i++;
    for (space(); query[i] !== "}"; space()) {
      if (i >= query.length) bad();
      if (query.startsWith("...", i)) { i += 3; space(); if (/^on\b/.test(query.slice(i, i + 3))) { name(); name(); } want(into); continue; }
      let as = name(), of = as;
      if (query[i] === ":") { i++; space(); of = name(); }
      const args = given(), inner = want();
      into[as] = { of, ...(typeof args.first === "number" ? { first: args.first } : {}), ...(inner ? { in: inner } : {}) };
    }
    i++; space();
    return into;
  };
  const args = given(), wants = want();
  return { args, ...(wants ? { want: wants } : {}) };
}

const TOTAL = /^(total|totalamount|amounttotal|grandtotal|totalprice|invoicetotal|totalgross)$/, SUB = /^(subtotal|netamount|totalnet|subtotalamount|totalexcludingtax|amountsubtotal)$/, TAX = /^(totaltax|tax|taxamount|totaltaxamount|vat)$/, PAID = /^(amountpaid|paidamount|totalpaid)$/, DUE = /^(amountdue|amountremaining|balance|balancedue|outstanding|openamount|amountoutstanding|remainingamount)$/;
/** Makes the money, the dates and the state of one record agree with each other. `sent`: what a person set and must stay. */
function agree(data: Record<string, unknown>, a: About, fresh: boolean, sent: Record<string, unknown> = {}) {
  const key = (re: RegExp) => Object.keys(data).find((k) => re.test(loose(k)) && (typeof data[k] === "number" || typeof data[k] === "string"));
  const fixed = (k?: string) => k !== undefined && Object.hasOwn(sent, k);
  // "Closed" and "won" follow the stage or state beside them.
  for (const o of [data, ...Object.values(data).filter((v): v is Record<string, unknown> => isObject(v) && !(LINK in v))]) {
    const at = Object.keys(o).find((k) => /^(stagename|dealstage|stage|status|state|hspipelinestage)$/.test(loose(k)) && typeof o[k] === "string");
    if (at) for (const k of Object.keys(o)) if (typeof o[k] === "boolean" && !Object.hasOwn(sent, k)) { const n = loose(k), now = String(o[at]); if (/^(is|hsis)?closed$/.test(n)) o[k] = /clos|won|lost|resolv|done|cancel/i.test(now); else if (/^(is|hsis)?(closed)?won$/.test(n)) o[k] = /won/i.test(now); }
  }
  for (const o of [data, ...Object.values(data)]) if (isObject(o) && isObject(o.status) && isObject(o.statusCategory) && typeof o.status.name === "string") o.statusCategory.name = /done|clos|resolv/i.test(o.status.name) ? "Done" : /to ?do|open|new|backlog/i.test(o.status.name) ? "To Do" : "In Progress";
  const lines = Object.values(data).find((v): v is Record<string, unknown>[] => Array.isArray(v) && v.length > 0 && v.every(isObject) && v.some((l) => Object.keys(l).some((k) => /amount|price/i.test(k))));
  const total = key(TOTAL), sub = key(SUB), tax = key(TAX), paid = key(PAID), due = key(DUE);
  let sum: number | undefined;
  const whole = [total, sub, due].some((k) => k && Number.isInteger(data[k]) && Number(data[k]) > 9999);
  // A change that leaves the lines alone leaves the total alone.
  const still = !fresh && Object.keys(sent).length > 0 && !Object.keys(sent).some((k) => data[k] === lines) && total !== undefined && !Number.isNaN(Number(data[total]));
  if (lines && !still) {
    sum = 0;
    for (const l of lines) {
      const q = Number(get(l, "quantity") ?? get(l, "qty") ?? 1), unit = Object.keys(l).find((k) => /^(unitamount|unitprice|price|rate)$/.test(loose(k))), line = Object.keys(l).find((k) => /^(lineamount|amount|linetotal|total|extendedamount)$/.test(loose(k)));
      if (unit && line && !Number.isNaN(Number(l[unit])) && (l[line] === undefined || !fresh)) l[line] = cents(q * Number(l[unit]));
      const v = Number(line ? l[line] : unit ? q * Number(l[unit]) : NaN);
      if (Number.isNaN(v)) { sum = undefined; break; }
      sum += v;
    }
  }
  if (!total && !due) return;
  const as = (k: string, v: number) => { if (!fixed(k)) data[k] = typeof data[k] === "string" ? cents(v).toFixed(2) : whole ? Math.round(v) : cents(v); };
  let t = fixed(total) ? Number(data[total!]) : sum !== undefined ? sum * (tax && !whole ? 1.2 : 1) : Number(data[(total ?? due)!]);
  if (Number.isNaN(t)) return;
  if (sum === undefined && !fresh && !fixed(total) && fixed(due) && Number(data[due!]) > t) t = Number(data[due!]);
  if (total) as(total, t);
  if (sub) as(sub, tax && !whole ? t / 1.2 : t);
  if (tax) as(tax, whole ? 0 : t - t / 1.2);
  if (!due && !paid) return;
  const state = Object.keys(data).find((k) => /^(status|state)$/.test(loose(k))), said = state ? text(data[state]).toLowerCase() : "";
  let p = fixed(paid) ? Number(data[paid!]) : fixed(due) ? t - Number(data[due!]) : /^paid$/.test(said) ? t : !fresh && a.index % 6 === 4 && !/draft|void|new/.test(said) ? t / 2 : Number((paid && data[paid]) ?? 0);
  if (!(p >= 0 && p <= t)) p = 0;
  if (paid) as(paid, p);
  if (due) as(due, t - p);
}
export { amount };

/** An answer with fields left out. What the description promises, ids, and what leads to the next page stay. */
function thinned(value: unknown, s: Shape | undefined, only: string[] | undefined): unknown {
  if (Array.isArray(value)) return value.map((v) => thinned(v, s?.items, only));
  if (!isObject(value)) return value;
  let n = 0;
  return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => {
    if (only) return only.some((f) => f.toLowerCase() === k.toLowerCase()) ? [] : [[k, thinned(v, s?.fields?.[k], only)]];
    if (isObject(v) || Array.isArray(v)) return [[k, thinned(v, s?.fields?.[k], only)]];
    return s?.required?.includes(k) || /id$|^@|next|cursor|more|total|count|page|done|ok$/i.test(k) || n++ % 2 === 0 ? [[k, v]] : [];
  }));
}
