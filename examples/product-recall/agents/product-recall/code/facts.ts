// What a recall and its contacts are, and how they are kept: as tags on tickets in Zendesk, so that every fact outlives a conversation.
export const HAZARDS: Record<string, { name: string; cls: 1 | 2 | 3; tell: string; symptoms: string }> = {
  allergen: { name: "An allergen that is not on the label", cls: 1, tell: "It may contain an allergen that is not named on the label.", symptoms: "Anybody who has eaten it and feels unwell should call a doctor or the emergency number at once." },
  bacteria: { name: "Harmful bacteria", cls: 1, tell: "It may contain harmful bacteria.", symptoms: "Anybody who has eaten it and feels unwell should call a doctor or the emergency number at once." },
  glass_or_metal: { name: "Glass or metal in the product", cls: 1, tell: "It may contain pieces of glass or metal.", symptoms: "Anybody who may have swallowed some should call a doctor." },
  chemical: { name: "A chemical above its limit", cls: 2, tell: "It may contain a substance above the permitted level.", symptoms: "Anybody who is worried about their health should call a doctor." },
  plastic: { name: "Soft plastic in the product", cls: 2, tell: "It may contain pieces of soft plastic.", symptoms: "Anybody who is worried about their health should call a doctor." },
  quality: { name: "A quality fault with no risk to health", cls: 3, tell: "It does not meet our quality standard. There is no known risk to health.", symptoms: "" },
};
/** By class: hours in which the regulator is told, hours a contact has to answer, and Zendesk's word for how urgent it is. */
export const CLASSES = { 1: { report: 4, answer: 2, priority: "urgent" }, 2: { report: 24, answer: 8, priority: "high" }, 3: { report: 72, answer: 24, priority: "normal" } } as const;
export type Cls = 1 | 2 | 3;

export const BATCH = /^[A-Z]\d{5}[A-Z]$/;
export const SKU = /^[A-Z]{2}-[A-Z]{3}-\d{2,4}$/;
/** The batch as we write it, or nothing: it goes into a query and into the names of files, so nothing else gets through. */
export const batchOf = (v: unknown) => { const b = String(v ?? "").trim().toUpperCase(); return BATCH.test(b) ? b : ""; };

export const list = (v: any): any[] => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v]);
export const tagsOf = (ticket: any): string[] => list(ticket?.tags).map(String);
export const has = (ticket: any, tag: string) => tagsOf(ticket).includes(tag);
export const pick = (ticket: any, head: string) => tagsOf(ticket).find((t) => t.startsWith(`${head}_`))?.slice(head.length + 1) ?? "";
export const count = (ticket: any, head: string) => Number(pick(ticket, head)) || 0;
/** The tags with some put in. One with a value takes the place of the one before: units_24 for units_12. */
export function put(tags: string[], add: Record<string, string | number | boolean | undefined>): string[] {
  let out = [...tags];
  for (const [k, v] of Object.entries(add)) {
    if (v === undefined) continue;
    out = out.filter((t) => t !== k && !(typeof v !== "boolean" && t.startsWith(`${k}_`)));
    if (v !== false) out.push(v === true ? k : `${k}_${v}`);
  }
  return out;
}

export interface Contact { ticket: number; name: string; kind: "shop" | "web"; id: string; shipment: string; customer: string; order: string; units: number; sure: boolean; told: boolean; mailed: boolean; texted: boolean; no_mail: boolean; no_phone: boolean; tries: number; answered: boolean; held: number; sold: number; wasted: number; booked: boolean; refunded: boolean; handed: boolean; due: string; tags: string[] }
export const contactOf = (t: any): Contact => ({
  ticket: t.id, name: String(t.subject ?? "").replace(/^Recall [A-Z0-9]+: /, ""), kind: has(t, "web") ? "web" : "shop", id: pick(t, "if"), shipment: pick(t, "num").toUpperCase() || pick(t, "if"), customer: pick(t, "ns"), order: pick(t, "ord"),
  units: count(t, "units"), sure: !has(t, "possible"), told: has(t, "mailed") || has(t, "texted"), mailed: has(t, "mailed"), texted: has(t, "texted"), no_mail: has(t, "no_mail"), no_phone: has(t, "no_phone"), tries: count(t, "tries"), answered: has(t, "answered"), held: count(t, "held"), sold: count(t, "sold"), wasted: count(t, "wasted"),
  booked: has(t, "return_booked"), refunded: has(t, "refunded"), handed: has(t, "handed_over"), due: String(t.due_at ?? ""), tags: tagsOf(t),
});
export interface Recall { ticket: number; batch: string; cls: Cls; hazard: string; sku: string; product: string; made: number; traced: boolean; stopped: boolean; agreed: boolean; reported: boolean; contacts: number; shipped: number; stock: number; ill: boolean; back: boolean; also: string[]; tags: string[] }
export const recallOf = (t: any): Recall => ({
  ticket: t.id, batch: pick(t, "batch").toUpperCase(), cls: (count(t, "class") || 1) as Cls, hazard: pick(t, "hazard"), sku: pick(t, "sku").toUpperCase(), product: String(t.subject ?? "").replace(/^RECALL [A-Z0-9]+: /, ""),
  made: count(t, "made"), traced: has(t, "traced"), stopped: has(t, "sale_stopped"), agreed: has(t, "notices_agreed"), reported: has(t, "reported"), contacts: count(t, "contacts"), shipped: count(t, "shipped"), stock: count(t, "stock"), ill: has(t, "illness"), back: has(t, "traced_back"), also: tagsOf(t).filter((x) => x.startsWith("also_")).map((x) => x.slice(5).toUpperCase()), tags: tagsOf(t),
});
export const sum = (xs: Contact[], f: (c: Contact) => number) => xs.reduce((n, c) => n + f(c), 0);
export const hours = (from: string, n: number) => new Date(Date.parse(from) + n * 3600_000).toISOString().replace(/\.\d+Z$/, "Z");
