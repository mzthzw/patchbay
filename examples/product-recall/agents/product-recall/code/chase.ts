// One contact who has not answered. `item` is the contact with the way chosen in due.ts.
import { put } from "./facts.ts";
import { notice, phoneOf, raw, spoken } from "./words.ts";

export default function chase({ item, steps }: any) {
  const r = steps.t[0].r, c = steps.cust ?? {}, mail = String(c.email ?? "").trim(), phone = phoneOf(c.phone), n = notice(r, item, true), again = item.way === "again", quiet = steps.d.night;
  return {
    mail: again && !!mail, text: again && !!phone && !quiet, ring: !again && !!phone, raw: mail ? raw(mail, n.subject, n.body) : "", phone, sms: n.sms, twiml: spoken(r, item.name),
    // Written down before anything is sent: if a platform is down, nobody gets the same message every quarter of an hour.
    tags: put(item.tags, { tries: item.tries + 1 }), note: again ? "No answer in time. Writing a second time, and by text where there is a number and it is not night." : "No answer to two messages. Ringing, with the recall read out.",
  };
}
