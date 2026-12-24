// XML in and out, by the shape a call describes. Names: "@Type" is an attribute, "#text" an element's own text.
import type { Operation, Shape } from "../catalogue/types.ts";
import { isObject } from "./calls.ts";
import { text } from "./values.ts";

interface Tag { name: string; attrs: Record<string, string>; kids: Tag[]; text: string }

const ENTITIES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e: string) => (e[0] === "#" ? String.fromCodePoint(Number(e[1] === "x" || e[1] === "X" ? "0" + e.slice(1) : e.slice(1))) : ENTITIES[e] ?? all));
const safe = (v: unknown) => text(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");
const local = (name: string) => name.slice(name.indexOf(":") + 1);

/** Reads XML into tags. Document types and outside entities are refused, so a reply cannot reach for a file or grow without end. */
export function readXml(source: string): Tag {
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error("XML with a document type is not read");
  const root: Tag = { name: "", attrs: {}, kids: [], text: "" }, open = [root];
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=>/]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let at = 0;
  for (let m = re.exec(source); m; m = re.exec(source)) {
    if (m.index !== at) break;
    at = re.lastIndex;
    const top = open.at(-1)!;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) { if (open.length < 2 || top.name !== local(m[2])) throw new Error(`XML closes </${m[2]}> where <${top.name}> is open`); open.pop(); }
    else if (m[3] !== undefined) {
      const tag: Tag = { name: local(m[3]), attrs: {}, kids: [], text: "" };
      for (const a of (m[4] ?? "").matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) if (!/^xmlns(:|$)/.test(a[1]!)) tag.attrs[local(a[1]!)] = plain(a[2] ?? a[3] ?? "");
      top.kids.push(tag);
      if (!m[5]) open.push(tag);
    } else if (m[6] !== undefined) top.text += plain(m[6]);
  }
  if (at !== source.length || open.length !== 1 || root.kids.length !== 1) throw new Error("this is not XML from start to end");
  return root.kids[0]!;
}

function value(tag: Tag, s: Shape | undefined): unknown {
  if (s?.type === "array") s = s.items;
  const said = tag.text.trim();
  if (tag.attrs.nil === "true" || tag.attrs.nil === "1") return null;
  if (s && s.type !== "object" && s.type !== "any") return scalar(said, s);
  if (!s?.fields && !tag.kids.length && !Object.keys(tag.attrs).length) return s?.type === "object" && !said ? {} : said;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(tag.attrs)) out[`@${k}`] = scalar(v, s?.fields?.[`@${k}`]);
  for (const kid of tag.kids) {
    const f = s?.fields?.[kid.name] ?? s?.other, v = value(kid, f), had = out[kid.name];
    if (f?.type === "array") (Array.isArray(had) ? had : (out[kid.name] = [] as unknown[])).push(v);
    else if (had === undefined) out[kid.name] = v;
    else out[kid.name] = Array.isArray(had) ? [...had, v] : [had, v];
  }
  if (said && !tag.kids.length) out["#text"] = said;
  return out;
}
const scalar = (v: string, s: Shape | undefined): unknown =>
  !s ? v : (s.type === "number" || s.type === "integer") && v !== "" && !Number.isNaN(Number(v)) ? Number(v) : s.type === "boolean" && /^(true|false|1|0)$/.test(v) ? v === "true" || v === "1" : v;

/** Attributes carry their namespace only where the vendor's schema says so. */
const QUALIFIED = /^urn:com\.workday\//;

function write(name: string, v: unknown, s: Shape | undefined, pre: string, own: string): string {
  if (v === undefined) return "";
  if (Array.isArray(v)) return v.map((x) => write(name, x, s?.type === "array" ? s.items : s, pre, own)).join("");
  if (s?.type === "array") s = s.items;
  if (v === null) return `<${pre}${name}/>`;
  if (!isObject(v)) return `<${pre}${name}>${safe(typeof v === "boolean" ? (v ? "1" : "0") : v)}</${pre}${name}>`;
  // A schema's sequence is an order: what the description knows goes in its order, the rest after.
  const order = Object.keys(s?.fields ?? {}), keys = Object.keys(v).sort((a, b) => (order.indexOf(a) + 1 || 1e6) - (order.indexOf(b) + 1 || 1e6));
  const attrs = keys.filter((k) => k[0] === "@" && v[k] !== undefined && v[k] !== null).map((k) => ` ${own}${k.slice(1)}="${safe(typeof v[k] === "boolean" ? (v[k] ? "1" : "0") : v[k])}"`).join("");
  const inner = (v["#text"] === undefined ? "" : safe(v["#text"])) + keys.filter((k) => k[0] !== "@" && k !== "#text").map((k) => write(k, v[k], s?.fields?.[k] ?? s?.other, pre, own)).join("");
  return inner ? `<${pre}${name}${attrs}>${inner}</${pre}${name}>` : `<${pre}${name}${attrs}/>`;
}

const SOAP = { "1.1": "http://schemas.xmlsoap.org/soap/envelope/", "1.2": "http://www.w3.org/2003/05/soap-envelope" };
const element = (op: Operation) => { const m = /^\{(.*)\}(.+)$/.exec(op.call.element ?? ""); return { space: m?.[1] ?? "", name: m?.[2] ?? op.call.element ?? op.call.action ?? "Request" }; };
function envelope(op: Operation, name: string, v: unknown, s: Shape | undefined, header = ""): string {
  const { space } = element(op), pre = space ? "x:" : "";
  return `<?xml version="1.0" encoding="UTF-8"?><env:Envelope xmlns:env="${SOAP[/soap\+xml/.test(op.media ?? "") ? "1.2" : "1.1"]}"${space ? ` xmlns:x="${safe(space)}"` : ""}>${header ? `<env:Header>${header}</env:Header>` : ""}<env:Body>${write(name, v ?? {}, s, pre, QUALIFIED.test(space) ? pre : "")}</env:Body></env:Envelope>`;
}
/** What a SOAP call sends. `user`: a name and password carried in the message, for services that take no other sign-in. */
export const soapRequest = (op: Operation, v: unknown, user?: { name: string; secret: string }): string =>
  envelope(op, element(op).name, v, op.body, user && `<sec:Security xmlns:sec="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd" env:mustUnderstand="1"><sec:UsernameToken><sec:Username>${safe(user.name)}</sec:Username><sec:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText">${safe(user.secret)}</sec:Password></sec:UsernameToken></sec:Security>`);
/** What it answers, as the practice platform writes it. */
export const toXml = (op: Operation, v: unknown): string => envelope(op, element(op).name.replace(/_?Request$/, (r) => (r[0] === "_" ? "_Response" : "Response")), v, op.result);

const bodyOf = (xml: string): Tag => { const top = readXml(xml), body = top.kids.find((k) => k.name === "Body"); if (top.name !== "Envelope" || !body?.kids[0]) throw new Error("there is no SOAP body in this"); return body.kids[0]; };
/** Whether a request is this call's: the one thing in its body has the call's name. */
export const soapAsks = (op: Operation, xml: string): boolean => { try { return bodyOf(xml).name === element(op).name.replace(/^.*:/, ""); } catch { return false; } };
export const soapBody = (op: Operation, xml: string): unknown => value(bodyOf(xml), op.body ?? { type: "object" });
/** The answer, or why there is none. */
export function soapAnswer(op: Operation, xml: string): { value: unknown } | { fault: string; code: string } {
  const top = bodyOf(xml);
  if (top.name !== "Fault") return { value: value(top, op.result ?? { type: "object" }) };
  const said = (names: string[], t: Tag = top): string => { for (const k of t.kids) { if (names.includes(k.name) && !k.kids.length) return k.text.trim(); const deep = said(names, k); if (deep) return deep; } return ""; };
  return { fault: said(["Detail_Message", "Message"]) || said(["faultstring", "Text"]) || "refused without a reason", code: said(["faultcode", "Value"]) };
}
/** XML that is not SOAP. */
export const fromXml = (xml: string, s: Shape | undefined): unknown => value(readXml(xml), s);
export const xmlOf = (name: string, v: unknown, s: Shape | undefined): string => `<?xml version="1.0" encoding="UTF-8"?>${write(name, v, s, "", "")}`;
