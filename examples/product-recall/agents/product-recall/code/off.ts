// Whether the shop now shows it off sale. An empty answer counts as not known, and not known counts as still on sale.
import { list } from "./facts.ts";
export default function off({ steps }: any) { const seen = list(steps.seen).map((x: any) => x.p); return { ok: seen.length > 0 && seen.every((p: any) => ["DRAFT", "ARCHIVED"].includes(p?.status)) }; }
