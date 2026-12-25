import { INSIDE, MONEY, deskOf, doc, line, list, nowOf } from "./lib.ts";
import guard from "./private.ts";
// Statuspage cannot be reached, so the words go to the person who posts them, as a task with everything ready.
export default function notice(g: any) {
  const s = g.steps, i = g.input, now = nowOf(g), d = deskOf(s.issue);
  if (!d) return { stop: `${i.incident} is not a customer incident of this desk.` };
  if (d.customer && i.words.toLowerCase().includes(d.customer.split(" ")[0].toLowerCase())) return { stop: "A public notice never names a customer. Say it without the name." };
  if (INSIDE.test(i.words) || MONEY.test(i.words)) return { stop: "A public notice carries nothing of our own systems and nothing about money." };
  const patient = guard(g).refuse(i.words);
  if (patient) return { stop: patient };
  if (d.notice?.stage === i.stage) return { stop: `The ${i.stage} notice has been asked for already (${d.notice.key}).` };
  if (s.task) return { stop: "", desk: { ...d, notice: { key: s.task.key, stage: i.stage, at: now } }, entry: doc(line(now, "Incident desk", `Asked communications to post the ${i.stage} notice for ${d.service} (${s.task.key}). It is not posted until they close that task.`)) };
  return { stop: "", summary: `Post on the status page: ${d.service}, ${i.stage}`, body: doc(`Post this on the status page now, on the component ${d.service}, with the state ${i.stage}:\n${i.words}\nClose this task when it is up. The incident desk reminds you every 15 minutes until then.`), labels: ["public-notice", `for-${i.incident}`] };
}
