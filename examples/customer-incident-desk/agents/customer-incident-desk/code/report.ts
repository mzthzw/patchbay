import { languageOf, list, minutes, nowOf } from "./lib.ts";
import guard from "./private.ts";

// What the ticket, the person and the organisation say, in one place, with the patients taken out. The contract is read by its own tool.
export default function report(g: any) {
  const s = g.steps, t = s.ticket.ticket, u = s.person.user, p = guard(g), o = s.firm?.organization;
  const words = list(s.words?.comments).filter((c) => c.public !== false).map((c) => ({ at: c.created_at, by: c.author_id === t.requester_id ? "customer" : "us", says: p.theirs(c.plain_body ?? c.body).slice(0, 1500) }));
  const open = list(s.same?.issues).map((i) => i.key);
  return {
    ticket: t.id, subject: p.theirs(t.subject), first_words: p.theirs(t.description).slice(0, 1500), status: t.status, reported: t.created_at, waited: minutes(t.created_at, nowOf(g)),
    person: u?.name ?? "", language: languageOf(u?.locale), customer: o?.name ?? "", account: o?.external_id ?? "", words, already: open[0] ?? "", patient_data: p.taken() || "none found",
  };
}
