import type { Category, Effect } from "../../../src/catalogue/types.ts";
export const EFFECTS: { id: Effect; does: string; head: string }[] = [
  { id: "read", does: "reads", head: "Read" }, { id: "create", does: "creates", head: "Create" }, { id: "change", does: "changes", head: "Change" }, { id: "delete", does: "deletes", head: "Delete" },
  { id: "send", does: "sends", head: "Send" }, { id: "money", does: "moves money", head: "Pay" }, { id: "access", does: "changes access", head: "Access" },
];
export const does = (e: Effect) => EFFECTS.find((x) => x.id === e)!.does;
/** Weakest first. A tool is judged by its strongest call. */
const RANK: Effect[] = ["read", "create", "change", "send", "delete", "access", "money"];
export const strongest = (all: Effect[]): Effect => all.reduce((a, b) => RANK.indexOf(b) > RANK.indexOf(a) ? b : a, "read" as Effect);
export const KINDS: Category[] = ["Finance and ERP", "HR and payroll", "CRM and sales", "Payments and banking", "Service desk", "Support", "Work management", "Messages and meetings", "Documents and files", "Commerce", "Marketing", "Recruiting", "Signing and contracts", "Travel and expenses", "Identity and security", "Developer tools", "Cloud", "Data", "Other"];
/** Short enough for a narrow list. */
const SHORT: Partial<Record<Category, string>> = { "Finance and ERP": "Finance", "HR and payroll": "HR", "CRM and sales": "Sales", "Payments and banking": "Payments", "Work management": "Projects", "Messages and meetings": "Messages", "Documents and files": "Documents", "Signing and contracts": "Signing", "Travel and expenses": "Travel", "Identity and security": "Security", "Developer tools": "Developer" };
export const kindName = (k: Category) => SHORT[k] ?? k;
export const many = (n: number, one: string, more = one + "s") => `${n.toLocaleString("en-GB")} ${n === 1 ? one : more}`;
export const ago = (iso: string | number, now = Date.now()) => { const s = Math.max(0, (now - new Date(iso).getTime()) / 1000); if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return many(Math.floor(s / 3600), "hour") + " ago"; if (s < 86400 * 30) return many(Math.floor(s / 86400), "day") + " ago"; return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); };
export const bytes = (n: number) => n < 1000 ? `${n} B` : n < 1e6 ? `${(n / 1000).toFixed(1)} kB` : `${(n / 1e6).toFixed(1)} MB`;
export const took = (ms: number) => ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
export const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB");
export const cx = (...all: (string | false | null | undefined)[]) => all.filter(Boolean).join(" ");
/** An action's name as people would say it. */
export const said = (tool: string) => { const s = tool.replaceAll("_", " "); return s.charAt(0).toUpperCase() + s.slice(1); };
