// An automation somebody runs today, as it was read from its file: what sets it going and each step in words. The file is data:
// nothing in it is run, and what is a secret, or the id of a login, never gets this far (`Clean`).
import type { Start } from "../../blueprint/types.ts";
import { spaced } from "../../guide/words.ts";
import { secretsIn, without } from "../../talk/secrets.ts";

/** What a step does at a platform: the app as people name it, the kind of record and the verb, in the tool's own words. */
export interface Deed { app: string; /** The app as it is written for people. */ called: string; record: string; verb: string; http?: { method: string; url: string } }
export interface Step {
  /** The name it has on the canvas. */
  name: string;
  /** What it does, as one part of a sentence with no full stop: "Add a row in Google Sheets". */
  says: string;
  deed?: Deed;
  /** Waits this long before the next: "2 days". */
  wait?: string;
  /** Somebody has to say yes. */
  asks?: string;
  /** Where to from here, by place in `steps`, and when. Absent: the next one. Empty: it ends. */
  then?: { when?: string; to: number | "end" }[];
  /** What a model is told in it. */
  told?: string;
}
export interface Seen {
  from: "n8n" | "Make"; name: string;
  /** Nodes or modules in the file, those inside routes too. */
  count: number;
  starts: { start: Start; front?: "slack" | "teams" | "telegram" | "whatsapp" | "web" | "widget"; app?: string; first?: number }[];
  steps: Step[];
  /** What an agent in it may use of its own accord. */
  tools: (Step & { by: string })[];
  models: string[];
  left: string[];
}
/** A list looked up by words that come from the file: "constructor" is in none of them. */
export const table = <T>(x: Record<string, T>): Record<string, T> => Object.assign(Object.create(null) as Record<string, T>, x);
export class Unread extends Error { override name = "Unread"; }
/** The longest of the public ones we read has 120 steps. Each step is held against the whole catalogue, so a file made to be long would stop the app for everybody. */
export const MOST = { letters: 8_500_000, steps: 500, deep: 40 };
export const tooLong = (file: string) => new Unread(`“${file}” has more than ${MOST.steps} steps, which is more than one agent should do. Take it apart in the tool it is from, and bring one part.`);
export const tooDeep = (file: string) => new Unread(`“${file}” is nested deeper than n8n or Make ever write.`);

const SECRET_NAME = /pass(word|wd|code|phrase)?$|pwd$|secret$|(^|[^a-z])token$|[a-z]Token$|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|^authorization$|^cookie$/i;
const LOGIN_KEY = /^(credentials?|webhookId|instanceId|__IMTCONN__|__IMTHOOK__|__IMTKEY__|makeConnectionId)$/i;
/** In Make a login is kept by its number, under names that elsewhere mean other things. */
const BY_NUMBER = /^(account|connection|hook|auth|\w*keychain|authenticationKey)$/i;
const words = /^[\p{L}\p{N} .,'’&()/:_-]{1,40}$/u;

/** Knows what must not go on from this file, and takes it out of any text. */
export class Clean {
  readonly #out = new Set<string>();
  /** The steps that held a secret written out, as far as that is sure: in n8n by name, in Make by number, "" where it was in none. What only looks like one is left out and not said. */
  readonly secrets = new Set<string>();
  constructor(file: unknown) {
    const all: [unknown, boolean, string][] = [[file, false, ""]];
    // By hand and not by calling itself: a file can be nested as deep as its writer likes.
    while (all.length) {
      const [v, login, was] = all.pop()!;
      if (typeof v === "string") this.#seen(v, was);
      if (typeof v === "string" || typeof v === "number") { if (login && /[\d@]/.test(String(v))) this.#add(String(v)); continue; }
      if (!v || typeof v !== "object") continue;
      if (Array.isArray(v)) { for (const x of v) all.push([x, login, was]); continue; }
      const o = v as Record<string, unknown>, step = typeof o.module === "string" ? String(o.id ?? "") : typeof o.type === "string" && typeof o.name === "string" && o.parameters ? o.name : was;
      // { name: "X-Api-Key", value: "…" }, as headers and fields are kept in both.
      const called = [o.name, o.key].find((x) => typeof x === "string") as string | undefined;
      if (called && SECRET_NAME.test(called) && typeof o.value === "string") this.#secret(o.value, step);
      // Any header that is called a key is one, where its value looks it: { name: "X-Key", value: "…" }.
      else if (called && /(^|[-_ ])(key|auth|signature)$/i.test(called) && typeof o.value === "string" && /^=?[\w.+/=-]{12,}$/.test(o.value) && /\d/.test(o.value) && /[a-z]/i.test(o.value)) this.#secret(o.value, step);
      for (const [k, x] of Object.entries(o)) {
        if (SECRET_NAME.test(k) && typeof x === "string") this.#secret(x, step);
        all.push([x, login || LOGIN_KEY.test(k) || (BY_NUMBER.test(k) && /^\d+$/.test(String(x))), step]);
      }
    }
  }
  /** What shows by its own shape, and keys in the part of an address after the "?". */
  #seen(v: string, step: string) {
    if (v.length < 8) return; const s = v.slice(0, 44_000);
    for (const f of secretsIn(s)) if (!/^a (key|password|PIN)$/.test(f.what)) { this.secrets.add(step); this.#add(s.slice(f.from, f.to)); }
    if (s.includes("?")) for (const m of s.matchAll(/[?&]((?:[\w-]{0,30}[-_])?(?:key|token|secret|password|sig|signature|apikey|code))=([^&#\s"'{}]{8,300})/gi)) if (/\d/.test(m[2]!)) this.#secret(m[2]!, step);
  }
  #secret(v: string, step: string) {
    // What is filled in when it runs is no secret by itself: "Bearer {{ $env.key }}".
    const s = v.replace(/^=/, "").replace(/\{\{[^{}]{0,400}\}\}/g, "").replace(/^\s*(Bearer|Basic|Token|Key)\b\s*/i, "").trim(); if (s.length < 4 || /^\$/.test(s)) return;
    if (!/^\d{1,6}$|your|paste|here|x{4}|[<[*]|\.\.\.|…/i.test(s)) this.secrets.add(step); this.#add(s);
  }
  /** Short words and plain numbers of one or two digits are in every text, and tell nobody anything. */
  #add(v: string) { const s = v.trim(); if (s.length >= 5 && s.length <= 4000 && !/^(true|false|null|oAuth2|accessToken|serviceAccount|predefinedCredentialType|genericCredentialType|httpHeaderAuth|headerAuth|basicAuth|none)$/i.test(s)) this.#out.add(s); }
  text(v: unknown, most = 400): string {
    let s = typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
    // The longest that is known to be secret is 4000: one that a cut would go through is taken out before the cut.
    s = this.known(s.slice(0, most * 2 + 4000)).slice(0, most * 2);
    const found = secretsIn(s); if (found.length) s = without(s, found);
    return s.length > most ? `${s.slice(0, most).replace(/\s+\S*$/, "")} …` : s;
  }
  /** Without what the file itself says is a login or a secret. */
  known(s: string): string { for (const x of this.#out) if (s.includes(x)) s = /^\d+$/.test(x) ? s.replace(new RegExp(`(?<!\\d)${x}(?!\\d)`, "g"), "[left out]") : s.split(x).join("[left out]"); return s; }
  /** A name on the canvas: one line. */
  name(v: unknown): string { return this.text(v, 90).replace(/\s+/g, " ").replace(/[{}]/g, "").replace(/[“”"]/g, "'").trim(); }
  /** Goes over everything that is about to leave, once more. */
  all<T>(v: T): T { return (typeof v === "string" ? this.text(v, 60_000) : Array.isArray(v) ? v.map((x) => this.all(x)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, this.all(x)])) : v) as T; }
}
export const secretName = (name: string) => SECRET_NAME.test(name);
export const plainWords = (s: string) => words.test(s);

const last = (path0: string[]) => { const path = path0.map((p) => (p === "__IMTLENGTH__" ? "number of results" : p === "__IMTINDEX__" ? "place in the list" : p)); return lastOf(path); };
const lastOf = (path: string[]) => path.filter((p) => !/^(\d+|data|body|json|item|items|value|values|fields|properties|output|result)?$/.test(p)).slice(-3).map(spaced).join(" ");
const parts = (path: string) => [...path.matchAll(/[\w$-]+|"([^"]*)"|'([^']*)'|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[0]);
const JSON_OF = String.raw`(?:\$json|\$input\.(?:item|first\(\)|last\(\))\.json|\$\((?:'([^']{1,90})'|"([^"]{1,90})")\)\.(?:item|first\(\)|last\(\)|all\(\)\[\d+\])\.json|\$node\[(?:'([^']{1,90})'|"([^"]{1,90})")\]\.json|\$node\.(\w{1,60})\.json)`;
const N8N = new RegExp(String.raw`^${JSON_OF}((?:\??\.[\w$]{1,80}|\??\.?\[[^\]\[]{1,90}\]){0,12})(?:\.(?:toString|trim|toLowerCase|toUpperCase|toJsonString|toFixed|first|last)\(\d{0,2}\)){0,3}$`);
const MAKE = /^(\d{1,6})\.((?:`[^`]{1,90}`|[\w$-]{1,80}|\[\d*\]|\.){1,30})$/;

/** What an expression stands for, in words; or nothing, where it works something out. `of`: the name of a step by its number, in Make. */
export function meant(expression: string, of?: (id: string) => string | undefined): string | undefined {
  const e = expression.trim(); if (e.length > 400) return;
  if (/^(\$now|\$today|now|new Date\(\))(\W|$)/.test(e) || /^formatDate\(\s*now\s*;/.test(e)) return /HH|hh|time/i.test(e) ? "today's date and the time" : "today's date";
  const ai = /^(?:\/\*[^*]*\*\/)?\s*\$fromAI\(\s*(['"`])([^'"`]{1,80})\1/.exec(e); if (ai) return spaced(ai[2]!);
  const n = N8N.exec(e);
  if (n) { const from = n[1] ?? n[2] ?? n[3] ?? n[4] ?? n[5], what = last(parts(n[6] ?? "")); return from ? (what ? `the ${what} from “${from}”` : `what “${from}” gave`) : what ? `the ${what}` : "what the step before gave"; }
  const env = /^\$(env|vars)\.(\w{1,60})$/.exec(e); if (env) return `the setting ${spaced(env[2]!)}`;
  const m = MAKE.exec(e); if (m && of) { const from = of(m[1]!), at = parts(m[2]!), what = last(at) || (/^\d+$/.test(at.at(-1) ?? "") ? `value in column ${Number(at.at(-1)) + 1}` : ""); return `${what ? `the ${what}` : "what came"}${from ? ` from “${from}”` : ""}`; }
  return undefined;
}
/** A text with its expressions put in words. `odd` hears of each one that works something out, and could not be. */
export function said(raw: unknown, clean: Clean, o: { most?: number; of?: (id: string) => string | undefined; odd?: (formula: string) => void } = {}): string {
  let s = typeof raw === "string" ? raw : typeof raw === "number" || typeof raw === "boolean" ? String(raw) : ""; s = clean.known(s.slice(0, 44_000)).slice(0, 40_000);
  // Without braces an expression is one from end to end: "=$json.total".
  s = s.replace(/^=/, "").replace(/\{\{([^{}]{0,2000}(?:\{[^{}]{0,400}\}[^{}]{0,400}){0,6})\}\}/g, (_, e: string) => { const w = meant(e, o.of); if (w) return `[${w}]`; o.odd?.(e.trim()); return `[worked out: ${e.trim().replace(/\s+/g, " ").slice(0, 120)}]`; });
  // Braces are blanks in what an agent is told.
  return clean.text(s.replace(/\{/g, "(").replace(/\}/g, ")").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(), o.most ?? 400);
}
/** One value in a condition: a word of its own keeps its quotes, and what it stands for has none. */
export const value = (raw: unknown, clean: Clean, of?: (id: string) => string | undefined): string => { const s = said(raw, clean, { most: 120, ...(of ? { of } : {}) }), w = /^\[([^\]]*)\]$/.exec(s); return w ? w[1]! : s === "" ? "nothing" : /^-?[\d.,]+$/.test(s) ? s : `“${s}”`; };

/** The parts of a request's address that say which call it is. What is asked for after the "?" can hold a key, and stays behind. */
export function address(raw: unknown): string { return typeof raw === "string" ? raw.replace(/^=/, "").trim().slice(0, 1000).replace(/\{\{[^{}]*\}\}/g, "~").replace(/[?#].*$/s, "").replace(/\/\/[^/@]*@/, "//") : ""; }
/** An address as it is shown. One that anybody may call who knows it is a secret from its host on, and so is a part of any that is all letters and figures. */
export function shown(url: string): string {
  const u = url.replace(/~/g, "…"), m = /^(https?:\/\/[^/]*)(\/.*)?$/i.exec(u); if (/^(https?:\/\/)?…$/.test(u)) return "";
  const cut = (path: string) => path.split("/").map((x) => (x.length >= 14 && /\d/.test(x) && /[a-z]/i.test(x) && !/^[a-z]+([-_][a-z]+)*([-_.]v?\d+)*$/i.test(x) || x.length > 40 ? "…" : x)).join("/");
  if (!m) return cut(u); return /hook/i.test(u) ? `${m[1]}/…` : `${m[1]}${cut(m[2] ?? "")}`;
}
export const long = (n: number, unit: string) => `${n} ${unit.replace(/s$/, "")}${n === 1 ? "" : "s"}`;
export function seconds(n: number): string { for (const [s, u] of [[86400, "day"], [3600, "hour"], [60, "minute"]] as const) if (n >= s && n % s === 0) return long(n / s, u); return n >= 60 ? long(Math.round(n / 60), "minute") : long(Math.max(1, Math.round(n)), "second"); }
export const slug = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "start";
/** The end of a webhook's address. */
export const way = (s: string) => `/${slug(s)}`;
export const obj = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, any>) : {});
export const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
/** `named`: what a step is called here, by what the file calls it. */
export const keysIn = (clean: Clean, named: (step: string) => string | undefined): string[] => {
  if (!clean.secrets.size) return [];
  const at = [...new Set([...clean.secrets].flatMap((s) => { const n = s && named(s); return n ? [`“${n}”`] : []; }))].slice(0, 6), where = at.length ? at.length === 1 ? at[0] : `${at.slice(0, -1).join(", ")} and ${at.at(-1)}` : "the file";
  return [at.length < 2 ? `A key or password stands openly in ${where}. It was not kept here. Whoever has the file has it too: make a new one.` : `Keys or passwords stand openly in ${where}. They were not kept here. Whoever has the file has them too: make new ones.`];
};
