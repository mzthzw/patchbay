// What one contact is sent in this go, and what the register says afterwards. In the loop: `item` is the contact, steps.cust the customer.
import { put } from "./facts.ts";
import { notice, phoneOf, raw } from "./words.ts";

export default function tell({ item, input, steps }: any) {
  const r = steps.t[0].r, c = steps.cust ?? {}, n = notice(r, item), mail = String(c.email ?? "").trim(), phone = phoneOf(c.phone), by = input.by, ok = by === "mail" ? !!mail : !!phone;
  return {
    mail: by === "mail" && ok, text: by === "text" && ok, raw: mail ? raw(mail, n.subject, n.body) : "", phone, sms: n.sms, due: r.answer_by, urgent: r.priority,
    tags: put(item.tags, ok ? { [by === "mail" ? "mailed" : "texted"]: true, tries: item.tries } : { [by === "mail" ? "no_mail" : "no_phone"]: true }),
    note: ok ? `Told by ${by === "mail" ? "e-mail" : "text message"}. An answer is wanted by ${r.answer_by}.` : `Not told: NetSuite has no ${by === "mail" ? "e-mail address" : "number that can be texted"} for them any more.`,
  };
}
