import { at, deskOf, list, minutes, nowOf, pageIn, plus } from "./lib.ts";
// Everything that has to be done now on every open incident, the most pressing first.
export default function due(g: any) {
  const s = g.steps, now = nowOf(g), jobs: any[] = [];
  const add = (incident: string, rank: number, use: string, why: string, by = "") => jobs.push({ incident, use, why, by, late: by !== "" && at(by) < at(now), rank });
  for (const i of list(s.open?.issues)) {
    const d = deskOf(i);
    if (!d) { add(i.key, 5, "tell the incident lead", "The record has lost its state. A person has to look."); continue; }
    // Once while it is down and once when it is back.
    if (d.unheard && d.told?.unreachable !== d.stage) add(i.key, 0, "tell_the_team", `No mail reaches ${d.who} since ${d.unheard}: what we write stands on the ticket only. Somebody has to phone them, and then it is noted with told_by_phone.`);
    if (d.stage === "working") {
      const p = pageIn(s.pages?.incidents, d.page), done = p?.status === "resolved";
      if (!d.replied) add(i.key, 0, "write_to_customer", `${d.customer} has had no first reply.`, d.first_due);
      else if (at(d.next_update) <= at(plus(now, 5))) add(i.key, 1, "write_to_customer", `Update ${d.updates + 1} to ${d.customer} in ${d.language}.`, d.next_update);
      if (!d.page) add(i.key, 0, "page_engineer", "No engineer has been paged.");
      else if (done) add(i.key, 2, "mark_restored", "The engineer has resolved it in PagerDuty. Look at the monitoring first.");
      else if (!d.page.acked && (p?.status === "acknowledged" || minutes(d.page.at, now) >= g.setting.answer_within)) add(i.key, 0, "chase_engineer", p?.status === "acknowledged" ? "The engineer has answered; note it." : `${d.page.who} was paged ${minutes(d.page.at, now)} minutes ago and has not answered.`);
      if (!d.contract) add(i.key, 3, "read_contract_again", "The record was opened without the contract.");
      const used = minutes(d.reported, now) / Math.max(1, minutes(d.reported, d.restore_due));
      if (used >= 1 && !d.told?.breached) add(i.key, 1, "tell_the_team", "The restore time of the contract has passed. The incident lead and the account owner have to know.", d.restore_due);
      else if (used >= 0.75 && used < 1 && !d.told?.near) add(i.key, 2, "tell_the_team", `Three quarters of the restore time have gone. It runs out ${d.restore_due}.`, d.restore_due);
      if (!d.notice && minutes(d.reported, now) >= 20) add(i.key, 4, "ask_for_public_notice", "Twenty minutes in and no public notice has been asked for.");
    }
    if (d.stage === "restored") {
      const last = d.outages[d.outages.length - 1]?.to ?? now;
      if (!d.back_told && !d.unheard) add(i.key, 1, "write_to_customer", `${d.customer} has not been told that it is back. Use kind restored.`, last);
      else if (d.back_told && (d.confirmed || minutes(last, now) >= 1440)) add(i.key, 4, "close_incident", d.confirmed ? "The customer confirmed." : "It has held for a day and the customer has not said otherwise.");
    }
    for (const [which, r] of Object.entries(d.reports ?? {})) if (!r.sent && at(r.due) <= at(plus(now, which === "first" ? 120 : 1440))) add(i.key, 2, "send_report", `The ${which} report to ${d.customer} for their regulator.`, r.due);
  }
  for (const n of list(s.notices?.issues)) if (minutes(n.fields?.created ?? now, now) >= 15) add(n.key, 4, "tell_the_team", `Nobody has posted the public notice "${n.fields?.summary}" yet.`);
  jobs.sort((a, b) => a.rank - b.rank || String(a.by || "9").localeCompare(String(b.by || "9")));
  return { looked: now, open: list(s.open?.issues).length, jobs: jobs.map(({ rank, ...j }) => j), nothing: jobs.length === 0 };
}
