import { deskOf, doc, line, list, minutes, nowOf } from "./lib.ts";
import guard from "./private.ts";
// `customer_confirmed` is given to the tool. In the closing flow it is what the customer was read to say.
export default function close(g: any) {
  const s = g.steps, i = g.input, now = nowOf(g), d = deskOf(s.issue), yes = i.customer_confirmed ?? s.read?.says === "well";
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (d.stage !== "restored") return { closed: d.stage === "closed", stop: d.stage === "closed" ? `${i.incident} is closed already.` : `${i.incident} is still being worked on. It is closed only after mark_restored.` };
  const back = d.outages[d.outages.length - 1].to!, quiet = minutes(back, now);
  const said = guard(g).theirs(list(s.words?.comments).filter((c) => c.public && c.author_id === d.person && c.created_at > back).map((c) => String(c.plain_body ?? c.body)).pop() ?? "").slice(0, 200);
  if (!yes && quiet < 1440) return { stop: `It has been back for ${Math.round(quiet / 60)} hours. It is closed when the customer confirms or after 24 hours.`, said };
  if (yes && !said) return { stop: "The customer has not written since it came back, so they have not confirmed." };
  if (!yes && !d.back_told) return { stop: `${d.customer} has not been told that it is back, so their silence says nothing. ${d.unheard ? "No mail reaches them: somebody phones them, and it is noted with told_by_phone." : "Write to them with kind restored first."}` };
  const owed = Object.entries(d.reports ?? {}).filter(([, r]) => !r.sent).map(([w]) => w), done = s.issue.fields?.status?.statusCategory?.key === "done";
  const to = list(s.ways?.transitions).find((t) => t.to?.statusCategory?.key === "done");
  if (!to && !done) return { stop: `Jira gives no way to close ${i.incident} from where it stands. Ask the incident lead.` };
  const why = yes ? `The customer confirmed: ${said}` : said ? `It held for 24 hours. The customer wrote and did not confirm: ${said}` : "It held for 24 hours and the customer has not written.";
  return { stop: "", way: done ? "" : to!.id, said, owed, month: back.slice(0, 7), desk: { ...d, stage: "closed", confirmed: yes ? now : d.confirmed }, entry: doc(line(now, "Incident desk", `Closed. ${why}${owed.length ? ` Still owed for the regulator: ${owed.join(" and ")} report.` : ""}`)) };
}
