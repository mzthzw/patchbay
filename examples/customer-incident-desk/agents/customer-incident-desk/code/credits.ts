import { at, contractOf, deskOf, doc, groupsOf, iso, line, list, minutes, nowOf, round, windows } from "./lib.ts";
type S = [number, number];
const join = (x: S[]): S[] => x.sort((a, b) => a[0] - b[0]).reduce((o: S[], s) => { const l = o[o.length - 1]; if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else o.push([...s] as S); return o; }, []);
const cut = (x: S[], y: S[]): S[] => y.reduce((left, [a, b]) => left.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e] as S] : ([[s, Math.min(e, a)], [Math.max(s, b), e]] as S[]).filter(([p, q]) => p < q))), x);
const size = (x: S[]) => x.reduce((n, [a, b]) => n + (b - a) / 60000, 0);

// What a month of outages is worth by the contract. Worked out here, never by the model.
export default function credits(g: any) {
  const s = g.steps, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${g.input.incident} is not a customer incident of this desk.` };
  if (d.stage === "working") return { stop: "It is not over yet. Credits are worked out afterwards." };
  const rows = list(s.found?.records), { contract: c, missing } = contractOf(rows.length === 1 ? rows[0] : null);
  if (!c) return { stop: rows.length === 1 ? `The contract does not say: ${missing.join(", ")}. Ask the account owner; no credit is guessed.` : `There are ${rows.length} active contracts. Ask the account owner; no credit is guessed.` };
  const month = d.outages[0].from.slice(0, 7), [y, m] = month.split("-").map(Number), from = iso(Date.UTC(y, m - 1, 1)), to = iso(Date.UTC(y, m, 1)), over = at(now) >= at(to);
  const mine = [s.issue, ...list(s.all?.issues).filter((i) => i.key !== g.input.incident)].map((i) => ({ key: i.key, d: deskOf(i) })).filter((x) => x.d && x.d.service === d.service && x.d.account === d.account);
  const open = mine.filter((x) => x.d!.stage === "working").map((x) => x.key);
  if (open.length) return { stop: `${open.join(", ")} of the same customer and service is still open, so the month cannot be worked out.` };
  const planned: S[] = list(s.quiet?.data).filter((q) => String(q.attributes?.scope ?? "").includes(`service:${d.service}`) && q.attributes?.schedule?.end && at(q.attributes.schedule.start) - at(q.attributes.created) >= 5 * 86400000).map((q) => [at(q.attributes.schedule.start), at(q.attributes.schedule.end)]);
  const covered = windows(from, to, c.cover), total = size(covered);
  const down = join(mine.flatMap((x) => x.d!.outages.filter((o) => o.to).flatMap((o) => windows(iso(Math.max(at(o.from), at(from))), iso(Math.min(at(o.to!), at(to))), c.cover) as S[])));
  const counted = size(cut(down, join(planned))), available = round(100 - (counted / total) * 100, 3), band = c.bands.find((b) => available < b.below);
  const monthly = round(Number(rows[0].GrandTotal) / Number(rows[0].Term)), percent = Math.min(band?.percent ?? 0, c.cap), amount = round((monthly * percent) / 100);
  if (!Number.isFinite(monthly) || monthly <= 0) return { stop: "The contract has no total or no term in Salesforce, so the monthly charge is not known. Ask the account owner." };
  const overall = s.history?.data?.overall?.sli_value, seen = typeof overall === "number" ? round(overall, 3) : null, differ = seen !== null && Math.abs(seen - available) > 0.1;
  const claim = iso(at(to) + c.claim * 86400000), money = groupsOf(g.person).some((x) => ["finance-leads", "finance-directors", "managing-directors", "account-owners"].includes(x)) || !g.person?.id;
  const how = `${month}, ${d.service}: ${counted} minutes down out of ${total} covered, ${available}% available against ${c.uptime}% promised. ${percent}% of the monthly charge.`;
  const ref = `credit-${g.input.incident}-${month}`, currency = Object.fromEntries(String(g.setting.netsuite_currencies).split(",").map((x) => x.trim().split("=")))[c.currency];
  // In NetSuite and not in our record: it was booked and the record could not be written. Then only the record is put right.
  const there = !d.credit?.memo && list(s.memos?.items).length > 0;
  let stop = "", state = "due";
  if (s.memos) {
    if (d.credit?.memo) state = d.credit.told ? "told" : "booked", stop = `A credit for ${month} has been booked already (${ref}).`;
    else if (!over) state = "early", stop = `${month} is not over. A credit is booked once the month is complete; until then this is a first figure: ${how}`;
    else if (percent === 0) state = "none", stop = `No credit is due. ${how}`;
    else if (at(now) > at(claim)) state = "stopped", stop = `The claim window closed ${claim}. Ask the finance director whether to credit all the same.`;
    else if (differ && !(g.input.although_they_differ ?? s.settle?.why)) state = "differ", stop = `Our record says ${available}% and Datadog says ${seen}%. Find out which is right, then say who decided it.`;
    else if (mine.some((x) => x.d!.credit?.month === month)) state = "stopped", stop = `The credit for ${month} was booked with another incident of the same month.`;
    else if (!currency) state = "stopped", stop = `NetSuite's number for ${c.currency} is not in the settings.`;
  }
  return {
    stop, state, there, month, final: over, down_minutes: counted, covered_minutes: total, planned_minutes: round(size(down) - counted, 0), available, promised: c.uptime, monitoring_says: seen ?? "no figure", they_differ: differ, percent, amount: money ? amount : "not shown: ask finance", currency: c.currency,
    incidents: mine.map((x) => x.key), how, claim_by: claim, _amount: amount, _ref: ref, _currency: currency ? { id: currency, refName: c.currency } : null, _account: d.account, _customer: d.customer, _desk: d,
    _entry: doc(line(now, "Incident desk", `Service credits worked out. ${how}${seen !== null ? ` Datadog says ${seen}%.` : ""}`)), minutes_since: minutes(to, now),
  };
}
