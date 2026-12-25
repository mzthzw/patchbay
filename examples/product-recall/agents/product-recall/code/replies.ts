// What came back, cut down to who, when and what. Quoted text below their own words is left out, as is anything not about this recall.
import { contactOf, list } from "./facts.ts";
const words = (p: any): string => (p?.mimeType === "text/plain" && p.body?.data ? Buffer.from(p.body.data, "base64url").toString("utf8") : list(p?.parts).map(words).find(Boolean) ?? "");
const own = (s: string) => s.split(/\r?\n(?:>|On .{5,120}wrote:|-{3,} ?Original)/)[0]!.trim().slice(0, 800);
export default function replies({ steps }: any) {
  const mails = list(steps.g).map(({ x }: any) => { const h = (n: string) => list(x?.payload?.headers).find((y: any) => String(y.name).toLowerCase() === n)?.value ?? ""; return { from: h("from"), when: h("date"), subject: h("subject"), says: own(words(x?.payload) || String(x?.snippet ?? "")) }; });
  const texts = list(steps.sms?.messages).filter((m: any) => m.direction === "inbound").map((m: any) => ({ from: m.from, when: m.date_sent, says: String(m.body ?? "").slice(0, 400) }));
  return { mails, texts, waiting: list(steps.reg?.tickets).map(contactOf).filter((c) => !c.answered).map((c) => `${c.name}, shipment ${c.shipment}, ${c.units} ${c.units === 1 ? "unit" : "units"}`) };
}
