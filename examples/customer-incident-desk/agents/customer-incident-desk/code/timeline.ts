import { at, deskOf, iso, list, minutes, nowOf, plain } from "./lib.ts";
import guard from "./private.ts";
const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// One list out of three records, each line with where it came from. What was changed after it was written is marked, and so are long gaps.
export default function timeline(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${g.input.incident} is not a customer incident of this desk.` };
  const p = guard(g), rows: { at: string; source: string; what: string; mark: string }[] = [], odd: string[] = [];
  for (const c of list(s.notes?.comments)) {
    const changed = c.updated && c.created && minutes(c.created, c.updated) >= 1;
    for (const l of plain(c.body).split("\n")) {
      const [when, source, ...rest] = l.split(" | ");
      if (!rest.length || Number.isNaN(at(when))) { if (l.trim()) odd.push(`${c.id}: ${p.clean(l).slice(0, 80)}`); continue; }
      rows.push({ at: iso(at(when)), source, what: p.clean(rest.join(" | ")), mark: changed ? `CHANGED ${c.updated} after it was written ${c.created}` : "" });
    }
  }
  for (const e of list(s.log?.log_entries)) rows.push({ at: iso(at(e.created_at)), source: "PagerDuty", what: p.clean(e.summary), mark: "" });
  for (const c of list(s.words?.comments)) if (c.public && c.author_id === d.person) rows.push({ at: iso(at(c.created_at)), source: "Customer, in Zendesk", what: p.theirs(c.plain_body ?? c.body).slice(0, 400), mark: "" });
  rows.sort((a, b) => a.at.localeCompare(b.at));
  const gaps = rows.slice(1).map((r, n) => ({ from: rows[n].at, to: r.at, minutes: minutes(rows[n].at, r.at) })).filter((x) => x.minutes > 45 && d.outages.some((o) => minutes(x.from > o.from ? x.from : o.from, x.to < (o.to ?? now) ? x.to : o.to ?? now) > 45) && !rows.some((r) => r.what.startsWith("On the gaps ") && r.what.includes(`${x.from} to ${x.to}`)));
  const gap_text = gaps.map((x) => `${x.from} to ${x.to}`).join(", ");
  const page = list(s.pages?.results).find((x) => x.title === `Timeline ${g.input.incident}`);
  const html = `<p>Made ${now} from ${rows.length} entries in Jira, PagerDuty and Zendesk. All times are UTC. Corrections are entries of their own.</p><table><tbody><tr><th>When</th><th>Known from</th><th>What happened</th><th>Remarks</th></tr>${rows.map((r) => `<tr><td>${r.at}</td><td>${esc(r.source)}</td><td>${esc(r.what)}</td><td>${esc(r.mark)}</td></tr>`).join("")}</tbody></table>${gaps.length ? `<p>Nothing is known of these stretches of more than 45 minutes while it was down: ${gap_text}.</p>` : ""}${odd.length ? `<p>These lines of the record could not be read: ${esc(odd.join("; "))}</p>` : ""}${p.taken() ? `<p>${p.taken()}</p>` : ""}`;
  return { stop: "", title: `Timeline ${g.input.incident}`, html, count: rows.length, changed: rows.filter((r) => r.mark).length, gaps, gap_text, taken: p.taken(), unread: odd, old: !!page, id: page?.id ?? "", version: (page?.version?.number ?? 0) + 1, rows: rows.slice(-25).map((r) => `${r.at} ${r.source}: ${r.what}${r.mark ? ` [${r.mark}]` : ""}`) };
}
