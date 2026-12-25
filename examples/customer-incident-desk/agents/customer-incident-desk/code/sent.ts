import { doc, line, nowOf } from "./lib.ts";
// Once Zendesk has taken it: what the record says, and on which ticket it stands.
export default function sent(g: any) {
  const s = g.steps, p = s.plan, id = s.fresh?.ticket?.id;
  return { ticket: id ?? s.ticket.ticket.id, desk: id ? { ...p.desk, later: id } : p.desk, entry: doc(line(nowOf(g), "Zendesk", id ? `${p.says} On ticket ${id}, which follows ${s.ticket.ticket.id}: that one is closed.` : p.says)) };
}
