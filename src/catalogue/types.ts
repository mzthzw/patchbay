// The catalogue: every platform an agent can work in, and every call each one takes, in one shape.
// Written by tools/compile.ts from the vendors' own published descriptions. Everything else reads only this.

/** Where a description came from, and whether its words may be shipped with this project. */
export interface Source {
  /** Unique, e.g. "xero-accounting". */
  id: string;
  /** The platform it belongs to, e.g. "xero". */
  platform: string;
  /** The API's name as the vendor writes it. */
  name: string;
  kind: "openapi" | "swagger" | "discovery" | "wsdl" | "graphql" | "smithy" | "odata" | "postman" | "raml" | "typescript" | "list" | "pages" | "reference" | "api-blueprint";
  /** Public address of the file. No sign-in, no scraping behind one. */
  url: string;
  /** Where one API is described in several files side by side: all of them, `url` first. */
  files?: string[];
  /** Page a person would read. */
  docs: string;
  /** SPDX id where there is one, otherwise the vendor's terms in a few words. */
  licence: string;
  licenceUrl?: string;
  /** False: only our own facts about it are committed, and `npm run pull` fetches the vendor's text on the user's machine. */
  redistribute: boolean;
  /** The middle part of this API's operation ids. Absent: the source id without its platform. Empty: no middle part. */
  api?: string;
  /** Start of the vendor's paths that says nothing about the record, left out of operation ids, e.g. "/crm/objects". The longest that fits. */
  root?: string | string[];
  /** What a word of the vendor's paths is called at work, where the path does not say: { pulls: "pull request" }. */
  records?: Record<string, string>;
  /** Folder the file's own references start from, where that is not the folder it is in. For reference pages: the folder whose pages the first one links to are read too. */
  refs?: string;
  /** Address the paths hang from, where the file leaves it out or gets it wrong. */
  base?: string;
  /** The vendor's page that gives `base`. Always there for GraphQL, whose schema never says where it is. */
  basePage?: string;
  /** Headers with one value that every call of this API needs, where the vendor says so: { "Braintree-Version": "2019-01-01" }. */
  headers?: Record<string, string>;
  /** Rights every call of this API needs, where the vendor says so once for all of it. Read as Operation.scopes is. */
  scopes?: string[];
  /** Further files of the vendor's that say more about the same calls, such as which rights they need. */
  also?: string[];
  /** Not from the vendor but a copy others keep, last changed on this day. Shown to people beside every call. */
  copied?: { by: string; on: string };
  /** Largest download allowed, in MB, for the few files over the usual 80. */
  most?: number;
  /** Set by tools/pull.ts. */
  pulled?: { at: string; sha256: string; bytes: number; version?: string };
}

export interface Platform {
  id: string;
  name: string;
  vendor: string;
  category: Category;
  /** What people do in it, in a few plain words, e.g. "Accounting for small companies". */
  does: string;
  site: string;
  /** Address of the customer's own copy, with the blanks to fill, e.g. "https://{instance}.service-now.com". */
  host: string;
  blanks: { name: string; label: string; example: string }[];
  /** Ways to sign in. Empty: open to everyone. */
  auth: Auth[];
  /** How more operations can be found in the customer's own copy (custom objects and fields), if they can. */
  discover?: { how: "salesforce-describe" | "odata-metadata" | "graphql-introspection" | "servicenow-tables" | "workday-wql" | "netsuite-metadata" | "openapi"; path: string };
  limits?: string;
}

/** Something a platform tells about by itself. */
export interface PlatformEvent {
  /** The vendor's name for it exactly as it arrives: "orders/fulfilled". GitHub's come in two parts, put together here: "issues.opened". */
  id: string;
  /** In our own words: "An order is fulfilled". */
  says: string;
  /** What it is about, where the name tells: "order". */
  record?: string;
}

export type Category =
  | "HR and payroll" | "Finance and ERP" | "CRM and sales" | "Service desk" | "Work management" | "Messages and meetings"
  | "Documents and files" | "Commerce" | "Payments and banking" | "Marketing" | "Recruiting" | "Identity and security"
  | "Developer tools" | "Cloud" | "Data" | "Signing and contracts" | "Travel and expenses" | "Support" | "Other";

export type Auth =
  | { kind: "oauth-code"; authorize: string; token: string; pkce: boolean; refresh: boolean; scopes?: Record<string, string> }
  | { kind: "oauth-client"; token: string; scopes?: Record<string, string> }
  | { kind: "key"; in: "header" | "query" | "path"; name: string; prefix?: string }
  /** What the user name and the password are called. "" for one that is left empty. */
  | { kind: "basic"; user: string; secret: string }
  | { kind: "jwt"; token: string; note: string }
  | { kind: "signed"; scheme: string };

/** What a call does to the platform's records. Decides what an agent may do without asking. */
export type Effect = "read" | "create" | "change" | "delete" | "send" | "money" | "access";

/** In what an amount is counted: pence, or pounds. */
export type Unit = "smallest" | "whole";
/** How a platform counts money, for each way it writes an amount. Absent: its description does not say, or says both. */
export interface Counts { integer?: Unit; number?: Unit; string?: Unit; /** Currencies with other places after the point here than usual: { ISK: 2 }. */ places?: Record<string, number> }

export interface Operation {
  /** "<platform>.<api>.<record>.<action>", made by rule from the path, e.g. "xero.accounting.invoices.create". See docs/catalogue.md. */
  id: string;
  source: string;
  /** The vendor's own name for it. `get` accepts it too. */
  alias?: string;
  /** What it does, starting with a verb, under 80 characters: "Create an invoice". */
  title: string;
  /** The vendor's own description cut to 300 characters. Empty where it may not be shipped. */
  note?: string;
  /** The kind of record it is about, in the vendor's words and singular: "Pull request". The same for every call on that kind. */
  record: string;
  effect: Effect;
  /** Put in when it is taken from the shelf: how this platform counts its money, for amounts whose own words do not say. */
  money?: Counts;
  /** Put in when it is taken from the shelf: how fields that customers add for themselves are named on this platform. See ownField. */
  own?: OwnField[];
  call: { protocol: "rest" | "soap" | "graphql" | "rpc"; method: string; path: string; /** Differs from the platform's host. */ base?: string;
    /** SOAP: the SOAPAction header. GraphQL: the field called. RPC over one address: the header or value that names the call. */ action?: string;
    /** Sent beside the action, as AWS's query calls need it: "2016-11-15". */ version?: string;
    /** SOAP: the element the body goes in, as "{namespace}Name". */ element?: string };
  params: Param[];
  body?: Shape;
  /** Request media type if it is not application/json. */
  media?: string;
  result?: Shape;
  /** Rights any one of which is enough, the least first, where the vendor says. Several needed at once are joined with " + ": see scopes.ts. */
  scopes?: string[];
  pages?: { how: "offset" | "page" | "cursor" | "link" | "token"; ask: string; next?: string; size?: string };
  deprecated?: true;
}

/** Names of the fields customers add for themselves, from catalogue/own-fields.json. */
export interface OwnField {
  /** What such a name looks like, as a regular expression over the whole name. */
  like: string;
  /** In plain words, said of the name: "ends in __c, as the fields you add to Salesforce do". */
  says: string;
  /** The vendor's page that says so. */
  page: string;
}

export interface Param {
  name: string; in: "path" | "query" | "header"; required: boolean;
  /** A shape's type or format; "string[]" for a list of them. */
  type: string;
  note?: string; choices?: string[]; example?: unknown;
  /** How a list is written: "," is a=1,2 and "[]" is a[]=1&a[]=2. Absent: the name is repeated, a=1&a=2. */
  list?: "," | "[]" | " " | "|" | "\t";
}

/** A cut-down JSON Schema: references resolved, four levels deep at most, vendor extensions dropped. */
export interface Shape {
  type: "object" | "array" | "string" | "number" | "integer" | "boolean" | "any";
  fields?: Record<string, Shape>;
  required?: string[];
  items?: Shape;
  /** Any other field names are allowed, each with this shape. */
  other?: Shape;
  choices?: string[];
  format?: string;
  note?: string;
  /** Sent back by the platform, never sent to it. */
  readOnly?: true;
  /** Set where the vendor's description goes deeper than is kept here. */
  more?: true;
  /** A value of another kind is taken too: a text where a list is described, an id where a record is. */
  or?: true;
  /** Known only from an example the vendor shows. Other fields may be taken as well. */
  seen?: true;
}
