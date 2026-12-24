// What is kept out of the record of a run, wherever that record goes: personal details by the name of their field or the
// look of the text, and every secret whatever it is called.
import { isObject } from "./calls.ts";

const SECRET = /(password|passwd|passcode|secret|token|api_?key|private_?key|authorization|credential|cookie|client_?assertion|signature|pin_?code|otp)$/i;
const PERSONAL = new Set(`email emailaddress emailaddresses mail phone phonenumber phonenumbers mobile mobilephone mobilenumber telephone tel fax homephone cellphone address homeaddress addresses street
streetaddress addressline1 addressline2 line1 line2 postcode postalcode zip zipcode dob dateofbirth birthdate birthday birthname nationalid nationalinsurancenumber ninumber ssn socialsecuritynumber taxid passport passportnumber
driverslicense licencenumber iban bic swift accountnumber bankaccount bankaccountnumber bankaccountdetails sortcode routingnumber cardnumber pan cvc cvv salary compensation basepay payrate gender sex ethnicity race religion
maritalstatus disability nationality citizenship health medical sickness diagnosis emergencycontact ipaddress latitude longitude`.split(/\s+/));
const plain = (s: string) => s.toLowerCase().replace(/[^a-z\d]/g, "");
const MOST = 4000;

/** Email addresses, card and bank numbers and telephone numbers standing in a text. */
export const inText = (s: string): string => s
  .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[email]")
  .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){2,7}(?: ?[A-Z\d]{1,4})?\b/g, (m) => (/\d{4}/.test(m.replace(/ /g, "").slice(4)) ? "[bank account]" : m))
  .replace(/\b\d(?:[ -]?\d){12,18}\b/g, (m) => (luhn(m.replace(/\D/g, "")) ? "[card]" : m))
  .replace(/(?<![\w.-])(?:\+\d{1,3}[ -]?(?:\(0\))?|0)(?:\d[ -]?){8,11}\d(?![\w-])/g, "[phone]");
function luhn(d: string): boolean { let t = 0; for (let i = 0; i < d.length; i++) { let n = Number(d[d.length - 1 - i]); if (i % 2) n = n > 4 ? n * 2 - 9 : n * 2; t += n; } return t % 10 === 0; }

export interface Hiding { /** Names of fields on top of the usual. */ names?: string[] | undefined; /** Secrets in use now, taken out wherever they stand. */ secrets?: Iterable<string>; /** Everybody in it is invented, so only secrets and the names given above are taken out. */ open?: true }

export function hider({ names = [], secrets = [], open }: Hiding = {}) {
  const own = new Set(names.map(plain));
  const list = () => [...secrets].filter((s) => s.length >= 6).flatMap((s) => [...new Set([s, encodeURIComponent(s), Buffer.from(s).toString("base64")])]);
  /** Takes secrets out and leaves the rest: for what a person or a model reads. */
  const scrub = (s: string, from = list()): string => { for (const x of from) if (s.includes(x)) s = s.replaceAll(x, "[secret]"); return s; };
  const walk = (v: unknown, from: string[], name: string | undefined, deep: number): unknown => {
    if (name !== undefined && v !== null && v !== undefined && v !== "") {
      if (typeof v !== "object" && SECRET.test(name)) return "[secret]";
      if (own.has(plain(name)) || (!open && PERSONAL.has(plain(name)) && typeof v !== "boolean")) return "[hidden]";
    }
    if (typeof v === "string") { const s = open ? scrub(v, from) : inText(scrub(v, from)); return s.length > MOST ? `${s.slice(0, MOST)} … (${s.length} characters)` : s; }
    if (v instanceof Uint8Array) return `[${v.length} bytes]`;
    if (Array.isArray(v)) { const out: unknown[] = v.slice(0, 50).map((x) => walk(x, from, undefined, deep + 1)); return v.length > 50 ? [...out, `… and ${v.length - 50} more`] : out; }
    if (!isObject(v)) return v;
    if (deep > 12) return "…";
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, from, k, deep + 1)]));
  };
  return { scrub: (s: string) => scrub(s), /** For the record. */ hide: <T>(v: T): T => walk(v, list(), undefined, 0) as T, /** Secrets out of a value of any shape. */ clean: <T>(v: T): T => { const from = list(); if (!from.length) return v; const go = (x: unknown): unknown => (typeof x === "string" ? scrub(x, from) : Array.isArray(x) ? x.map(go) : x instanceof Uint8Array ? x : isObject(x) ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, go(y)])) : x); return go(v) as T; } };
}
export type Hider = ReturnType<typeof hider>;
