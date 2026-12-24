// Agents for the basic pages, made by the guide from plain words.   node bench/dev/basic/make.ts
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { patched } from "../../../src/blueprint/file.ts";
import { shelfAt } from "../../../src/blueprint/shelf.ts";
import type { Blueprint } from "../../../src/blueprint/types.ts";
import { lay, whole } from "../../../src/guide/lay.ts";
import { plan } from "../../../src/guide/plan.ts";

const NOW = "2026-12-23T09:12:00.000Z", zone = "Europe/London", shelf = shelfAt(fileURLToPath(new URL("../../../", import.meta.url)));
const from = (name: string, say: string): Blueprint => { const base = whole({ name }), b = patched(base, lay(plan(say, shelf, { zone }), shelf, { base, zone, now: NOW })) as Blueprint; return { ...b, name }; };
const sixty = JSON.parse(readFileSync(new URL("../../../test/basic/sixty.json", import.meta.url), "utf8")) as { made: { id: string; b: Blueprint }[] };
const all = [
  from("late-payers", "Every Monday at 8:30, find the invoices in Xero that are more than a week late, look in HubSpot for anything we have already agreed with that customer, and write to each of them from Outlook. Never write to anyone about a dispute. If it is more than £2,000, ask me first."),
  ...["finance/wholesale-chaser", "sales/quote-nudge", "it-and-security/phish-reports"].map((id) => ({ ...sixty.made.find((m) => m.id === id)!.b, name: id.split("/")[1]! })),
];
writeFileSync(new URL("./agents.json", import.meta.url), JSON.stringify(all, null, 1) + "\n"); for (const b of all) console.log(b.name, "|", b.title, "|", b.platforms.map((p) => p.id).join(), "|", b.tools.map((t) => t.name).join());
