// Names for people, made of the ones the files have: "film-tv-and-events" is said "Film, TV and events".
const AS: Record<string, string> = { it: "IT", tv: "TV", hr: "HR", vat: "VAT", gp: "GP", crm: "CRM", ai: "AI", pdf: "PDF", cv: "CV", cvs: "CVs", uk: "UK", eu: "EU", us: "US", nhs: "NHS", sla: "SLA", slas: "SLAs", gdpr: "GDPR", kyc: "KYC", po: "PO", pos: "POs", iso: "ISO", api: "API", ecommerce: "ecommerce", paye: "PAYE", mot: "MOT", id: "ID", sso: "SSO", seo: "SEO", rfp: "RFP", rfps: "RFPs", b2b: "B2B", erp: "ERP" };
/** Three things with "and" before the last have a comma between the first two. */
const LISTS: Record<string, string> = { "film-tv-and-events": "Film, TV and events" };
export function called(id: string): string { const own = LISTS[id]; if (own) return own; const s = id.split(/[-_\s]+/).map((w) => AS[w] ?? w).join(" "); return s ? s[0]!.toUpperCase() + s.slice(1) : s; }
