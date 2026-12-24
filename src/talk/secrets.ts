// Secrets typed into the chat are caught before anything leaves the page, and once more by the server, so that no list, model
// or terminal ever holds one. Known shapes first, then a word that says "password" beside a value, then text too random to be
// language. It runs in the browser as well: nothing here may need Node.

export interface Caught { from: number; to: number; /** "a Stripe key", "a password". */ what: string; /** Whose it is, where its shape says. */ platform?: string }

const SHAPES: [RegExp, string, string?][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "a private key"],
  [/\bsk-ant-[\w-]{20,}/g, "an Anthropic key", "anthropic"],
  [/\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, "an OpenAI key", "openai"],
  [/\b[srp]k_(?:live|test)_[A-Za-z0-9]{16,}/g, "a Stripe key", "stripe"], [/\bwhsec_[A-Za-z0-9+/=]{20,}/g, "a Stripe signing secret", "stripe"],
  [/\bxox[abeoprs]-[A-Za-z0-9-]{10,}/g, "a Slack token", "slack"], [/\bxapp-\d-[A-Za-z0-9-]{10,}/g, "a Slack token", "slack"],
  [/\bgh[opsur]_[A-Za-z0-9]{30,}/g, "a GitHub token", "github"], [/\bgithub_pat_\w{40,}/g, "a GitHub token", "github"], [/\bglpat-[\w-]{18,}/g, "a GitLab token", "gitlab"],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, "an AWS key", "aws"], [/\bAIza[\w-]{30,}/g, "a Google key", "google"], [/\bya29\.[\w-]{20,}/g, "a Google token", "google"], [/\bGOCSPX-[\w-]{20,}/g, "a Google client secret", "google"],
  [/\bshp(?:at|ca|pa|ss)_[a-fA-F0-9]{28,}/g, "a Shopify token", "shopify"], [/\bpat-(?:na|eu)\d-[a-f0-9-]{30,}/g, "a HubSpot token", "hubspot"],
  [/\bSG\.[\w-]{16,}\.[\w-]{16,}/g, "a SendGrid key", "sendgrid"], [/\b(?:SK|AC)[a-f0-9]{32}\b/g, "a Twilio id or key", "twilio"], [/\bkey-[a-f0-9]{32}\b/g, "a Mailgun key", "mailgun"],
  [/\b(?:ntn|secret)_[A-Za-z0-9]{36,}/g, "a Notion token", "notion"], [/\blin_api_\w{30,}/g, "a Linear key", "linear"], [/\bpat[A-Za-z0-9]{14}\.[a-f0-9]{40,}/g, "an Airtable token", "airtable"],
  [/\bnpm_[A-Za-z0-9]{30,}/g, "an npm token"], [/\bhf_[A-Za-z0-9]{30,}/g, "a Hugging Face token"], [/\bATATT[\w=-]{40,}/g, "an Atlassian token", "jira"], [/\bEAA[A-Za-z0-9]{60,}/g, "a Meta token"],
  [/\beyJ[\w-]{8,}\.eyJ[\w-]{8,}(?:\.[\w-]*)?/g, "a sign-in token"],
  [/\b(?:Bearer|Basic)\s+[A-Za-z0-9+/_.=-]{16,}/g, "a sign-in token"],
  [/\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:/@]{1,80}:[^\s@/]{3,200}@[^\s]+/gi, "an address with a password in it"],
];

const NAME = "pass ?word|pass ?wd|pass ?code|pass ?phrase|pwd|secret|client[ _-]?secret|api[ _-]?key|access[ _-]?key|private[ _-]?key|(?:access|auth|api|bearer|refresh)[ _-]?token|token|pin(?: code)?|kennwort|passwort|contraseña|mot de passe";
/** "the password is hunter2!", "api_key: 9f8e…", "API_KEY=…". The value must look like one: a word on its own ("the token is expired") is talk. */
const SAID = new RegExp(`(?<![\\p{L}\\p{N}])(?:[\\w-]*[_-])?(${NAME})(?:[ \\t]+(?:for|to|of)[ \\t]+[\\p{L}\\p{N} ]{1,30}?)?[ \\t]*(:=|=>|=|:|\\bis\\b(?:[ \\t]*:)?|\\bist\\b|\\best\\b|\\bes\\b)[ \\t]*(["'\`]?)([^\\s"'\`]{4,300})\\3`, "giu");
const LEAD = /^[("'`<[]+|[)"'`>\],;.!?]+$/g;

/** Bits for each letter. Language of any length stays under about 4; a key of 32 letters is above it. */
export function randomness(s: string): number { const n = new Map<string, number>(); for (const c of s) n.set(c, (n.get(c) ?? 0) + 1); let h = 0; for (const k of n.values()) h -= (k / s.length) * Math.log2(k / s.length); return h; }
const kinds = (s: string) => Number(/[a-z]/.test(s)) + Number(/[A-Z]/.test(s)) + Number(/\d/.test(s)) + Number(/[^A-Za-z0-9]/.test(s));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A value somebody would choose or be given as a secret, and not a word of the sentence. */
function chosen(v: string): boolean {
  if (/^(?:https?:\/\/|\/|\.\/|\{|\$|<)/.test(v) || /^\*+$/.test(v) || /^(?:x+|\.+|…|-+)$/i.test(v)) return false;
  return v.length >= 6 && /\d/.test(v) ? kinds(v) >= 2 || v.length >= 12 : v.length >= 6 && /[^A-Za-z0-9.,'’-]/.test(v) && /[A-Za-z]/.test(v);
}
/** Too even a mix of letters to be a word, a name, an id of ours, a path or an address. */
function random(w: string): boolean {
  if (w.length < 24 || w.length > 512 || UUID.test(w) || /[/@\\]|:\/\/|\.\.|^\d[\d.,:-]*$/.test(w) && !/^[A-Za-z0-9+/]{32,}={0,2}$/.test(w)) return false;
  if (/^[a-f0-9]+$/i.test(w)) return w.length >= 32 && /[a-f]/i.test(w) && /\d/.test(w) && randomness(w) > 3;
  if (kinds(w) < 3 || !/\d/.test(w)) return false;
  // "xero.AccountingAPI2.createInvoices" and "Refund_Policy_2026-Final" break into words. A key does not.
  const parts = w.split(/[_.\-:=+]|(?<=[a-z])(?=[A-Z])/).filter(Boolean), wordy = parts.filter((p) => /^(?:[A-Za-z][a-z]{2,}|[A-Z]{2,5}|\d{1,4})$/.test(p)).join("").length;
  return wordy < w.length * 0.6 && randomness(w) > 3.8;
}

/** Every secret in a text, in order and not overlapping. */
export function secretsIn(text: string): Caught[] {
  const found: Caught[] = [];
  const add = (from: number, to: number, what: string, platform?: string) => { if (to > from && !found.some((f) => from < f.to && to > f.from)) found.push({ from, to, what, ...(platform ? { platform } : {}) }); };
  for (const [re, what, platform] of SHAPES) for (const m of text.matchAll(re)) add(m.index, m.index + m[0].length, what, platform);
  // A key broken over lines, or with a blank put in it by a mail program.
  const joined = text.replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "");
  if (joined !== text && secretsIn(joined).length) add(0, text.length, "a key");
  for (const m of text.matchAll(SAID)) {
    const value = m[4]!.replace(LEAD, ""), certain = m[3] !== "" || /[=:]/.test(m[2]!);
    if (!chosen(value) && !(certain && value.length >= 8 && kinds(value) >= 2 && /[\d]|[^\w]/.test(value) && !/^https?:/.test(value))) continue;
    const from = m.index + m[0].lastIndexOf(m[4]!);
    add(from, from + m[4]!.length, /pass|pwd|kennwort|contrase|mot/i.test(m[1]!) ? "a password" : /pin/i.test(m[1]!) ? "a PIN" : "a key");
  }
  for (const m of text.matchAll(/[^\s"'`<>()[\]{},;]{24,}/g)) if (random(m[0].replace(/[.:!?]+$/, ""))) add(m.index, m.index + m[0].length, "a key");
  return found.sort((a, b) => a.from - b.from);
}
/** The text with each secret taken out. */
export function without(text: string, found = secretsIn(text)): string { let out = "", at = 0; for (const f of found) { out += `${text.slice(at, f.from)}[left out]`; at = f.to; } return out + text.slice(at); }
