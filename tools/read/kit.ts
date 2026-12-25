// What every reader takes and gives back. A reader turns one vendor file into drafts; names, titles and effects come later.
import type { Operation, Param, Shape, Source } from "../../src/catalogue/types.ts";

/** A shape as it is stored: `ref` points at a shared shape instead of repeating it. */
export interface Stored extends Omit<Shape, "fields" | "items" | "other"> {
  ref?: string;
  fields?: Record<string, Stored>;
  items?: Stored;
  other?: Stored;
  /** Every choice, where more are given than are kept. Not kept itself. */
  all?: string[];
}

export interface Draft {
  /** The vendor's name for the call, or "". */
  name: string;
  protocol: Operation["call"]["protocol"];
  method: string;
  /** Path as the vendor writes it, without the server's own path. */
  path: string;
  /** Server address, absolute or a path on the platform's host. */
  server?: string;
  /** What the vendor puts in the blanks of the server's address where nothing else is said. */
  usual?: Record<string, { value?: string; choices?: string[] }>;
  action?: string;
  version?: string;
  element?: string;
  summary: string;
  note: string;
  /** Known outright by some kinds of file, e.g. a SOAP operation. Otherwise worked out from the path. */
  noun?: string[];
  verb?: string;
  /** The last step of the path is what is done, not a thing: a function or an action, in OData's words. */
  acts?: true;
  params: Param[];
  body?: Stored;
  media?: string;
  result?: Stored;
  /** Headings the vendor lists it under. */
  tags?: string[];
  /** Alternatives; see tools/scopes.ts. */
  scopes?: string[];
  /** The vendor has put them in order, least first. */
  ordered?: true;
  pages?: Operation["pages"];
  deprecated?: true;
  /** Set where the file kind settles it. */
  effect?: Operation["effect"];
}

export interface Fault { where: string; why: string }

export interface Reading {
  title?: string;
  version?: string;
  operations: Draft[];
  shapes: Record<string, Stored>;
  /** Names of what the platform tells about by itself, as they arrive, where the file lists them. */
  events?: string[];
  /** Operations left out, and why. */
  skipped: Fault[];
}

export interface Files {
  /** Address of the main file. */
  main: string;
  /** Where the description is several files side by side, or a folder in a zip. */
  mains?: string[];
  /** Text of the main file or of one it refers to, by absolute address. */
  text(url: string): string | undefined;
  /** Addresses of all of them, the main one first. */
  all?(): string[];
}

export type Reader = (files: Files, source: Source) => Reading;

export type Json = Record<string, any>;
export const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "-", ndash: "-", rsquo: "'", lsquo: "'", hellip: "..." };
export const decode = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, e: string) => {
  if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? all;
  const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : " ";
});

/** Vendor prose to one plain line: no markup, no links, cut at a sentence or a word. */
export function plain(value: unknown, most: number): string {
  if (typeof value !== "string") return "";
  let s = value.length > 6000 ? value.slice(0, 6000) : value;
  s = decode(s.replace(/<!--[\s\S]*?-->/g, " ").replace(/<\/?[a-zA-Z][^>]*>/g, " "))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/[`*]{1,3}|^#+\s*/gm, "").replace(/\\([_*`~[\](){}<>#|.!+-])/g, "$1").replace(/\\?~([^~\\\n]{1,40})\\?~/g, "$1").replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  if (s.length <= most) return s;
  const cut = s.slice(0, most);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  if (stop > most * 0.5) return cut.slice(0, stop + 1).replace(/;$/, ".");
  const space = cut.lastIndexOf(" ");
  return cut.slice(0, space > most * 0.5 ? space : most).replace(/[\s,;:([-]+$/, "") + "...";
}

/** An example worth showing: decoded, without the quotes around it, and not a stand-in such as YOUR_API_KEY. */
export function sample(value: unknown): string | number | boolean | undefined {
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value !== "string") return;
  const s = decode(value).trim().replace(/^(["'])(.*)\1$/, "$2");
  return !s || s.length > 80 || /your|KEY_VALUE|^<.*>$|^(string|value|example|x+|0{8}-0{4}-.*)$/i.test(s) || /[\r\n]/.test(s) ? undefined : s;
}

/** How a list parameter is written, in the words of OpenAPI 3 (style, explode) or Swagger 2 (collectionFormat). */
export function listStyle(p: Json, old: boolean): Param["list"] {
  if (old) { const how = p.collectionFormat ?? "csv"; return how === "multi" ? undefined : ({ csv: ",", ssv: " ", tsv: "\t", pipes: "|" } as const)[how as "csv"] ?? ","; }
  // What the vendor shows in words is what its service reads, unless the file says otherwise outright.
  if (p.explode === undefined && p.style === undefined && p.in === "query" && typeof p.description === "string") {
    const said = p.description.slice(0, 1500);
    if (/comma[- ](separated|delimited)|separated (by|with) (a )?commas?|=[\w.-]+,[\w.-]+/i.test(said)) return ",";
    if (said.includes(`${p.name}[]=`)) return "[]";
  }
  const style = p.style ?? (p.in === "query" ? "form" : "simple");
  if (style === "deepObject") return "[]";
  if (p.in !== "query") return ",";
  return (p.explode ?? style === "form") === true ? undefined : style === "spaceDelimited" ? " " : style === "pipeDelimited" ? "|" : ",";
}

/** A copy with every pointer renamed. */
export function repoint(s: Stored, to: (ref: string) => string): Stored {
  return {
    ...s, ...(s.ref === undefined ? {} : { ref: to(s.ref) }),
    ...(s.fields ? { fields: Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, repoint(v, to)])) } : {}),
    ...(s.items ? { items: repoint(s.items, to) } : {}), ...(s.other ? { other: repoint(s.other, to) } : {}),
  };
}

/** A word in an address or in what is said of it that means it is for trying things out. */
export const TRYING = /(^|[^a-z])(sandbox|staging|stage|stg|test|testing|betatest|demo|uat|qa|preprod|mock|localhost)([^a-z]|$)|127\.0\.0\.1/i;

/** Several files that describe one API beside each other. Each is read on its own, and a shape is told apart by the file it is in. */
export function sideBySide(mains: string[], reader: (main: string) => Reading): Reading {
  const all: Reading = { operations: [], shapes: {}, skipped: [] };
  let good = 0;
  mains.forEach((main, i) => {
    let one: Reading;
    try { one = reader(main); } catch (e) { all.skipped.push({ where: main, why: `the file could not be read: ${(e as Error).message.slice(0, 160)}` }); return; }
    good++;
    const to = (ref: string) => `${i} ${ref}`;
    for (const [k, s] of Object.entries(one.shapes)) all.shapes[to(k)] = repoint(s, to);
    for (const d of one.operations) all.operations.push({ ...d, ...(d.body ? { body: repoint(d.body, to) } : {}), ...(d.result ? { result: repoint(d.result, to) } : {}) });
    all.skipped.push(...one.skipped);
  });
  if (!good) throw new Error(all.skipped[0]?.why ?? "none of its files could be read");
  return all;
}

export const NOTE = 300;
export const FIELD_NOTE = 140;

/** How a list is walked, from the names of its parameters and of the fields it answers with. */
export function pagesFrom(params: Param[], result: string[]): Operation["pages"] {
  const names = new Map(params.filter((p) => p.in !== "path").map((p) => [p.name.toLowerCase().replace(/[^a-z$]/g, ""), p.name]));
  const pick = (list: string[]) => { for (const n of list) if (names.has(n)) return names.get(n)!; };
  const size = pick(["perpage", "pagesize", "limit", "maxresults", "$top", "top", "sysparmlimit", "count", "resultsperpage", "itemsperpage", "maxrecords", "maxitems", "max", "size", "first", "take", "pagelimit", "rows"]);
  const ends = (list: string[]) => result.find((f) => list.includes(f.toLowerCase().replace(/[^a-z@.]/g, "")));
  const token = pick(["pagetoken", "nexttoken", "continuationtoken", "nextpagetoken", "$skiptoken", "paginationtoken", "syncpagetoken"]);
  const next = ends(["nextpagetoken", "nexttoken", "nextcursor", "@odata.nextlink", "nextlink", "next", "endcursor", "continuationtoken", "nextpageurl", "paging.next.after", "responsemetadata.nextcursor", "cursor"]);
  const done = (how: NonNullable<Operation["pages"]>["how"], ask: string) => ({ how, ask, ...(next ? { next } : {}), ...(size && size !== ask ? { size } : {}) });
  if (token) return done("token", token);
  const cursor = pick(["cursor", "after", "startingafter", "pagecursor", "nextcursor", "startcursor", "marker"]);
  if (cursor && (size || next || cursor.toLowerCase().includes("cursor"))) return done("cursor", cursor);
  const offset = pick(["offset", "$skip", "skip", "startat", "sysparmoffset", "startindex", "start", "startposition"]);
  if (offset && (size || offset.toLowerCase() !== "start")) return done("offset", offset);
  const page = pick(["page", "pagenumber", "pagenum", "pageno", "pageindex", "currentpage"]);
  if (page) return done("page", page);
  if (next && /link|url/i.test(next)) return { how: "link", ask: size ?? next, next };
}
