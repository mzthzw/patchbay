// The practice platforms of one agent: one stand-in for each platform it uses, agreeing on the day and the person, with the
// records a test gives put in place of the invented ones.
import type { Actor, PlatformUse, Weather } from "../blueprint/types.ts";
import type { Facts } from "../catalogue/facts.ts";
import type { Operation, Platform } from "../catalogue/types.ts";
import type { Transport } from "../runtime/wire.ts";
import { PRACTICE_DAY, PracticePlatform, type Entry, type Rec, type Trouble } from "./platform.ts";
export { PRACTICE_DAY, PracticePlatform, TOKEN, tokenFor, type Entry, type Someone, type Trouble } from "./platform.ts";

export interface World {
  uses: Pick<PlatformUse, "id" | "alias" | "scopes">[];
  platforms: Platform[];
  /** Calls each stand-in answers. Records are made from these, so give it all the agent may make. */
  operations: Operation[];
  facts?: Record<string, Facts | undefined>;
  today?: string;
  /** Moves on by itself where it is a clock; absent, it stands at nine in the morning. */
  now?: () => number;
  person?: { id?: string; name?: string; email?: string };
  /** Others who sign in with `tokenFor(id)`, each held to their own rights in each platform. */
  people?: (Actor & { id: string })[];
  /** { "xero.Invoice": [{ InvoiceNumber: "INV-0042" }] } */
  given?: Record<string, unknown[]>;
  /** Different seeds, different records. */
  seed?: string;
}

export class Practice {
  readonly today: string;
  #on = new Map<string, PracticePlatform>();

  constructor(w: World) {
    this.today = w.today ?? PRACTICE_DAY;
    for (const use of w.uses) {
      const platform = w.platforms.find((p) => p.id === use.id);
      if (!platform) throw new Error(`there is no platform "${use.id}"`);
      const facts = w.facts?.[use.id], name = use.alias ?? use.id;
      this.#on.set(name, new PracticePlatform({ platform, operations: w.operations.filter((o) => o.id.startsWith(`${use.id}.`)), today: this.today, seed: `${w.seed ?? ""}${name}`, ...(facts ? { facts } : {}), ...(w.now ? { now: w.now } : {}), ...(w.person ? { me: w.person } : {}), ...(w.people ? { people: w.people.map(({ rights, groups: _, ...p }) => { const own = rights?.[name] ?? rights?.[use.id]; return { ...p, ...(own ? { rights: own } : {}) }; }) } : {}), ...(use.scopes ? { scopes: use.scopes } : {}) }));
    }
    for (const [key, list] of Object.entries(w.given ?? {})) { const [p, kind] = this.#split(key); p.give(kind, list); }
  }

  /** Given records that no call here reads or writes: "hubspot.Contract". */
  strays(given: Record<string, unknown[]> = {}): string[] { return Object.keys(given).filter((key) => { const [p, kind] = this.#split(key); return p.strays([kind]).length > 0; }); }
  get platforms(): string[] { return [...this.#on.keys()]; }
  /** By alias or id. */
  on(name: string): PracticePlatform {
    const p = this.#on.get(name) ?? [...this.#on.values()].find((x) => x.id === name);
    if (!p) throw new Error(`it does not work in "${name}"; it works in ${[...this.#on.keys()].join(", ")}`);
    return p;
  }
  transport(name: string): Transport { const p = this.on(name); return { send: (wire, op) => p.send(wire, op) }; }

  /** "xero.Invoice INV-0042", as any call would show it. */
  record(name: string): Record<string, unknown> | undefined {
    const [head, ...key] = name.trim().split(/\s+/), [p, kind] = this.#split(head!);
    const rec = p.find(kind, key.join(" "));
    return rec && p.show(rec);
  }
  records(name: string): Rec[] { const [p, kind] = this.#split(name); return p.records(kind); }
  trouble(platform: string, t: Trouble) { this.on(platform).trouble(t); }
  weather({ platform, ...w }: Omit<Weather, "does"> & { does: Weather["does"] | "is well" }) { this.on(platform).weather(w); }
  /** Every request answered, in order for each platform. */
  log(): (Entry & { platform: string })[] { return [...this.#on].flatMap(([platform, p]) => p.log.map((e) => ({ ...e, platform }))); }

  #split(key: string): [PracticePlatform, string] { const at = key.indexOf("."); return [this.on(at < 0 ? key : key.slice(0, at)), key.slice(at + 1)]; }
}
