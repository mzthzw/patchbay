// What a vendor's description leaves out and a first try gets wrong: what must be in place, how to get in, and the rules
// its service holds to. One file a platform, catalogue/facts/<platform>.json, in our own words, each line with its source.
import type { Effect, Unit } from "./types.ts";

export interface Facts {
  platform: string;
  /** The day these were read from the vendor's pages. */
  read: string;
  /** What must be true before any call works, in the order a person would do it. */
  before: Need[];
  /** Ways in, best for a first test first. */
  ways: Way[];
  /** A copy that is safe to write to. Absent: the vendor offers none. */
  sandbox?: { name: string; get: string; free: boolean | "not stated"; host?: string; /** What differs from the real one. */ differs?: string; from: string };
  /** Sent with every call, though not every description says so: { name: "Xero-Tenant-Id", value: "id from GET /connections" }. */
  always?: { in: "header" | "query" | "path"; name: string; value: string; from: string }[];
  /** A plain read that proves a connection works and names the account it reached. */
  hello?: { call?: string; method: "GET" | "POST"; path: string; base?: string; name: string; from: string };
  limits?: { says: string; perMinute?: number; perDay?: number; atOnce?: number; /** Header that says how long to wait. */ wait?: string; from: string }[];
  /** Rules its service enforces that the description does not state. The practice platform enforces them too. */
  holds: Hold[];
  /** How it says no: the shape of an error and where the reason is. */
  errors?: { shape: "problem" | "own"; reason: string; example: unknown; from: string };
  /** Whether a repeated create can be made safe. */
  repeat?: {
    header?: string;
    /** A parameter or a field of the body; may be a path: "input.id". */
    field?: string;
    /** GraphQL: a directive that takes the key as `key`: "idempotent". */
    directive?: string;
    /** The writes that take it. Absent: only calls whose own description has the header or the field. */
    on?: { effects?: Exclude<Effect, "read">[]; methods?: string[]; /** Ids; one may end in "*". */ calls?: string[] };
    /** Not a key: it names the field to match an existing record on. Nothing is ever put there. */
    names?: true;
    /** What a key may look like. Absent: a UUID of 36 characters. */
    key?: { like?: "uuid" | "hex"; starts?: string; most?: number };
    /** Minutes the service knows it again for. Absent: count on 5. */
    lasts?: number;
    says: string; from: string;
  };
  /** How it counts money, where the vendor says so on a page and not beside every amount. */
  money?: { unit: Unit; /** Currencies with other places after the point here than usual. */ places?: Record<string, number>; says: string; from: string };
  events?: { how: "webhook" | "poll" | "stream" | "none"; signed?: string; says: string; from: string };
}

export interface Need {
  id: string; says: string;
  who: "you" | "admin" | "vendor";
  /** Rough time, where the vendor gives one: "5 to 10 working days". */
  takes?: string;
  /** Needed only for this. Absent: always. */
  only?: "sandbox" | "live" | "write" | "others";
  /** Page where it is done. */
  at?: string; from: string;
}

export interface Way {
  /** The matching entry in the platform's `auth`. */
  auth: "oauth-code" | "oauth-client" | "key" | "basic" | "jwt" | "signed";
  /** What the vendor calls it: "Custom connection", "Private app", "Personal access token". */
  name: string;
  as: "person" | "service";
  fields: { name: string; /** The vendor's own label. */ label: string; secret: boolean; find: string; example?: string; pattern?: string }[];
  /** oauth-code: whether a sign-in can come back to this machine. "unknown": the vendor does not say, so the page tries it and says so. */
  back?: "http-localhost" | "https-only" | "device" | "paste" | "unknown";
  /** Page where the app or key is made. */
  make: string;
  lasts?: string;
  from: string;
}

export type Hold =
  /** Required by the service, optional in the description. */
  | { on: string; needs: string[]; when?: string; /** Fields that give the same thing another way: with any one of them, nothing is asked for. */ unless?: string[]; says: string; from: string }
  /** The order things must happen in: "An invoice's contact must exist first". */
  | { on: string; after: string; says: string; from: string }
  /** The states a record moves through. */
  | { on: string; field: string; moves: Record<string, string[]>; says: string; from: string }
  | { on: string; field: string; most?: number; pattern?: string; choices?: string[]; says: string; from: string }
  /** Anything a check cannot hold it to: told to the model and shown to the person. */
  | { on: string; effect?: Effect; says: string; from: string };
