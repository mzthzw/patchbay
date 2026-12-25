// The register as a sheet, for the recall folder and for the authority.
import { contactOf, list } from "./facts.ts";

const cell = (v: unknown) => { const s = String(v ?? ""); return /^[=+\-@]/.test(s) ? `"'${s.replace(/"/g, '""')}"` : /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export const rows = (all: unknown[][]) => all.map((r) => r.map(cell).join(",")).join("\n");
export const sheet = (tickets: any[]) => rows([["Shipment", "Name", "Shop or web", "Units", "Batch certain", "Told", "Answered", "Held", "Sold on", "Thrown away", "Return booked", "Refunded"], ...tickets.map(contactOf).map((c) => [c.shipment, c.name, c.kind, c.units, c.sure ? "yes" : "no", c.told ? "yes" : "no", c.answered ? "yes" : "no", c.held, c.sold, c.wasted, c.booked ? "yes" : "no", c.refunded ? "yes" : "no"])]);
export default function file({ steps }: any) { return { csv: sheet(list(steps.reg?.tickets)) }; }
