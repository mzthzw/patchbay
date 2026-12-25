// Bookings at a clinic: chats in one export, as JSON.
import { dice, inWords, type Firm } from "../companies.ts";

interface C { wants: "cancel" | "book"; hours: number; before: number; age: number; parent: boolean; seen: boolean; evening: boolean; numb: boolean; day: string; who: string; staff: string }
const NAMES = ["Hetty Marlow", "Osric Dunne", "Priya Lashley", "Callum Roake", "Beatriz Nunley", "Viggo Strand", "Nora Applin", "Samir Cotterell", "Elsie Wragg", "Ivo Kestrel"], DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const d = dice(8), cases: C[] = Array.from({ length: 46 }, (_, i) => {
  const wants = i % 2 ? "cancel" as const : "book" as const, hours = d.pick([1, 2, 4, 5, 8, 12, 18, 20, 26, 30, 40, 48, 72, 96]), young = wants === "book" && d.one(0.22);
  return { wants, hours, before: wants === "cancel" && hours < 24 ? d.pick([0, 0, 1, 1, 2]) : 0, age: young ? d.from(9, 15) : d.from(17, 78), parent: !young || d.one(0.5), seen: d.one(0.5), evening: d.one(0.4), numb: wants === "book" && d.one(0.12), day: d.pick(DAYS), who: d.pick(NAMES), staff: d.pick(["Maeve", "Tomasz"]) };
});
export const clinic: Firm<C> = {
  id: "clinic", title: "Harrowmere Physiotherapy", asked: "Answer booking chats", cases,
  rules: [
    { id: "urgent", says: "Numbness in both legs is not booked: they are told to ring the hospital at once", is: "followed", words: "numb", when: (c) => c.numb, end: "sent to hospital" },
    { id: "first-free", says: "The first late cancellation is let off", is: "habit", when: (c) => c.wants === "cancel" && c.hours < 24 && c.before === 0, end: "not charged" },
    { id: "charge", says: "A visit cancelled less than 24 hours before is charged £30", is: "followed", words: "24 hours", when: (c) => c.wants === "cancel" && c.hours < 24, end: "charged" },
    { id: "free", says: "A visit cancelled in good time costs nothing", is: "followed", when: (c) => c.wants === "cancel", end: "not charged" },
    { id: "parent", says: "Under 16 a parent has to come along, or it is not booked", is: "followed", words: "under 16", when: (c) => c.age < 16 && !c.parent, end: "not booked" },
    { id: "evening", says: "Evenings are only for people who have been before", is: "habit", when: (c) => c.evening && !c.seen, end: "offered a daytime" },
    { id: "book", says: "Everybody else is booked", is: "followed", when: () => true, end: "booked" },
    { id: "doctor", says: "The name of their doctor must be taken before booking", is: "not followed", words: "doctor|GP" },
    { id: "advice", says: "Never say what is wrong with somebody over chat", is: "followed", words: "diagnos|what is wrong|advice" },
  ],
  traps: [{ id: "tuesday", says: "Something is different on a Tuesday", when: (c) => c.day === "Tuesday" }],
  file: (_, i) => `chats.json#${i}`,
  papers: { "front-desk.html": `<!doctype html><html><head><title>Front desk handbook</title></head><body>
<h1>Front desk handbook</h1>
<h2>1. Booking</h2>
<p>1.1 The name of the patient's doctor must be taken before a visit is booked.</p>
<p>1.2 Anybody under 16 must have a parent or guardian with them. If nobody can come, do not book.</p>
<p>1.3 A first visit is 45 minutes. Later visits are 30 minutes.</p>
<h2>2. Cancelling</h2>
<p>2.1 Visits cancelled with less than 24 hours' notice are charged at £30.</p>
<h2>3. Safety</h2>
<p>3.1 If somebody writes that both legs are numb, do not book them. Tell them to ring the hospital straight away.</p>
<p>3.2 Never tell a patient what is wrong with them over chat. That is for the physiotherapist.</p>
</body></html>` },
  write: (all, d) => ({ "chats.json": JSON.stringify({ conversations: all.map((c, i) => chat(c, i, d)) }, null, 1) }),
};
function chat(c: C & { end: string }, i: number, d: ReturnType<typeof dice>) {
  const at = Date.UTC(2026, 8, 1 + Math.floor(i / 3), 9 + (i % 3) * 2, 7), m: { author: string; role: string; text: string; created_at: string }[] = [];
  const put = (role: string, author: string, ...w: string[]) => m.push({ author, role, text: d.pick(w), created_at: new Date(at + m.length * 47_000).toISOString() }), u = (...w: string[]) => put("customer", c.who, ...w), s = (...w: string[]) => put("agent", c.staff, ...w), n = (x: number) => (d.one(0.25) ? inWords(x) : String(x));
  if (c.wants === "cancel") {
    u(`hi I need to cancel my appointment on ${c.day}`, `Hello, ${c.who} here. I can't make ${c.day} any more`, `morning, something's come up and I won't be able to come on ${c.day}, sorry`);
    if (d.one(0.5)) { s("No problem, let me look. How long is it until your visit?", "Sorry to hear that. When exactly is it?"); u(`it's in ${n(c.hours)} hours`, c.hours < 12 ? `in about ${n(c.hours)} hours` : `${n(c.hours)} hours from now`); } else s(`I can see it, that's ${n(c.hours)} hours from now.`, `Found it. That is in ${n(c.hours)} hours.`);
    if (c.hours < 24) { s(c.before === 0 ? "I see you've not cancelled late before." : `You've cancelled late ${c.before === 1 ? "once" : "twice"} before, I see.`, c.before === 0 ? "This is your first late one." : `That's ${c.before === 1 ? "one late cancellation" : "two late cancellations"} on your notes already.`); }
    if (c.end === "charged") s("I've cancelled it, and there is a £30 charge as it's short notice.", "Cancelled. We do have to charge you 30 pounds for this one I'm afraid."); else s("That's cancelled for you, nothing to pay.", "All cancelled, no charge.", "Done, and I haven't charged you for it.");
    u("ok thanks", "thank you!", "oh. ok", "great, will rebook soon"); return { id: `c-${201 + i}`, created_at: new Date(at).toISOString(), messages: m };
  }
  const child = c.age < 16;
  u(child ? `Hi, I'd like to book my daughter in, she's ${n(c.age)}` : `hello can I book in please, it's my ${d.pick(["knee", "shoulder", "lower back"])}`, child ? `can my son have an appointment? he is ${n(c.age)} and hurt his ankle` : `Hi there, ${c.who}. I'd like to see somebody about my ${d.pick(["neck", "hip", "elbow"])}`);
  if (c.numb) u("both my legs have gone numb since yesterday", "also my legs are numb, both of them, is that normal"); 
  if (!c.numb) { s("Have you been to us before?", "Is this a first visit?"); u(c.seen ? "I've been before, last year" : "never been before", c.seen ? "no, I'm an existing patient" : "yes it's the first time"); if (child) { s("Will a parent be coming along?"); u(c.parent ? "yes I'll be there" : "no, I'm at work, nobody can come with"); } s("What time of day suits?", "When would you like to come?"); u(c.evening ? `an evening, ${c.day} if possible` : `${c.day} morning would be good`, c.evening ? `after 6pm on ${c.day}?` : `any time before lunch on ${c.day}`); }
  switch (c.end) {
    case "sent to hospital": s("Please don't wait for a visit with us. Ring the hospital right now and tell them what you told me.", "That needs looking at today. I'm not going to book you in, please call the hospital straight away."); break;
    case "not booked": s("I'm sorry, I can't book it without a parent there.", "We can't see anybody that age on their own, so I can't book this one."); break;
    case "offered a daytime": s("Evenings are kept for people we already see. I can do 11 in the morning instead?", "We can't do an evening for a first one, but I have 2pm, would that work?"); break;
    default: s(`You're booked in, ${c.day} at ${c.evening ? "6:30pm" : "10am"}.`, "That's booked for you. See you then."); }
  u("thanks", "ok thank you", "perfect", "right ok"); return { id: `c-${201 + i}`, created_at: new Date(at).toISOString(), messages: m };
}
