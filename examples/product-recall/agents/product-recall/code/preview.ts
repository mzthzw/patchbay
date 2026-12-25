// What whoever agrees reads before they do: how many are told, and the very words.
import { notice } from "./words.ts";
export default function preview({ steps }: any) {
  const r = steps.t[0].r, shop = r.all.find((c: any) => c.kind === "shop"), web = r.all.find((c: any) => c.kind === "web"), show = (who: string, c: any) => (c ? `\n\nTo ${who}, for example:\n${notice(r, c).subject}\n\n${notice(r, c).body}\n\nAs a text message: ${notice(r, c).sms}` : "");
  return { priority: r.cls === 1 ? "urgent" : r.cls === 2 ? "high" : "normal", text: `Please agree to the notices for recall ${r.batch}, ${r.product}. Class ${r.cls}. ${r.shipped} units went to ${r.shops} shops and ${r.web} customers.${show("shops", shop)}${show("customers", web)}` };
}
