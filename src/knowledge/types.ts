// Knowledge bases: built here, kept up to date, tested, and attached to any number of agents. An agent may have many, each
// with its own subject, its own readers and its own sources, and says which one an answer came from.

/** knowledge/<name>/base.yaml */
export interface Base {
  patchbay: 1; name: string; title: string;
  /** What is in it and when to look there, for the model choosing between several. */
  about: string;
  sources: From[];
  /** How documents are cut. Absent: by heading, with the headings kept on each piece. */
  cut?: { by: "heading" | "page" | "record" | "size"; most?: number; overlap?: number };
  search?: {
    /** By words always. By meaning as well, when a service for it is named. */
    meaning?: { through: "voyage" | "bedrock" | "vertex" | "foundry" | "local"; model: string };
    /** Pieces given to the model. */ give?: number;
  };
  /** Who may see what. "source": as the place it came from allows, checked for the person asking at the time they ask. */
  readers?: "everyone" | "source" | { group: string; sources: string[] }[];
  refresh?: { every?: string; cron?: string; /** Changes arrive from the platform. */ events?: boolean };
  answers?: { cite?: "always" | "when asked"; /** Say it is not there, and add nothing from elsewhere. */ only?: boolean; /** Warn when a source is older. */ old?: { days: number; tell: string } };
  store?: { id: "file" | "postgres" | "azure-ai-search" | "opensearch" | "vertex" | "vectorize"; options?: Record<string, unknown> };
  tests: { ask: string; as?: string; finds: string[]; never?: string[]; says?: string }[];
}

export type From =
  | { id: string; from: "folder"; path: string; match?: string }
  | { id: string; from: "site"; start: string; within?: string; most?: number }
  /** Any read in the catalogue: help articles, policies, SharePoint or Drive files, products, past tickets. */
  | { id: string; from: "platform"; call: string; with?: Record<string, unknown>; title: string; text: string[]; link?: string; changed?: string; file?: string }
  /** Questions with agreed answers, given word for word. */
  | { id: string; from: "answers"; path: string }
  /** A list looked up exactly and never searched by likeness: rates, codes, sites. */
  | { id: string; from: "table"; path: string; key: string[] };

/** What an agent's blueprint says about a base it uses. */
export interface BaseUse { base: string; when?: string; sources?: string[]; give?: number }

export interface Piece { id: string; base: string; source: string; title: string; heads: string[]; text: string; at: { page?: number; line?: number; link?: string }; changed?: string; readers?: string[]; score?: number }
/** What a build found, so a person can see what an agent knows before trusting it. */
export interface Built { base: string; at: string; documents: number; pieces: number; bytes: number; left: { what: string; why: string }[]; same: { a: string; b: string }[]; /** Two places that say different things about one matter. */ against: { a: Piece["id"]; b: Piece["id"]; about: string }[]; tests: { ask: string; passed: boolean; found: string[] }[] }
