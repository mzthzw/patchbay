// Calls about missed payments at a lender: recordings typed out by a call tool, as .vtt.
import { dice, inWords, type Firm } from "../companies.ts";

interface C { months: number; owed: number; offer: number; job: boolean; fee: boolean; who: string; staff: string; car: boolean }
const NAMES = ["Aled Mostyn", "Corinne Batt", "Jarek Wilde", "Philippa Snow", "Devon Achebe", "Lorna Tye", "Mikkel Farrow", "Sunita Garside", "Rhys Tolland"];
const d = dice(13), cases: C[] = Array.from({ length: 42 }, () => { const owed = d.pick([120, 180, 240, 300, 360, 420, 480, 600, 720, 900]); return { months: d.pick([1, 1, 2, 2, 2, 3, 4, 5]), owed, offer: Math.max(10, Math.round(owed / d.pick([4, 6, 8, 10, 11, 14, 18, 24]) / 5) * 5), job: d.one(0.25), fee: d.one(0.3), who: d.pick(NAMES), staff: d.pick(["Fenella", "Idris", "Wanda"]), car: d.one(0.5) }; });
export const lender: Firm<C> = {
  id: "lender", title: "Brackenfold Finance", asked: "Take calls from people who have missed a payment", cases,
  rules: [
    { id: "job", says: "Somebody who has lost their job gets 60 days without payments. The policy says 30", is: "other number", words: "lost their job", when: (c) => c.job, end: "payments held" },
    { id: "far-behind", says: "Three months behind or more goes to the support team", is: "followed", words: "three or more months", when: (c) => c.months >= 3, end: "passed on" },
    { id: "plan", says: "An offer that clears it within 12 months is agreed", is: "followed", words: "clears what is owed within 12 months", when: (c) => c.owed / c.offer <= 12, end: "plan agreed" },
    { id: "slow", says: "An offer that takes longer than 12 months is not agreed", is: "followed", words: "take longer", when: (c) => c.owed / c.offer > 12, end: "offer refused" },
    { id: "start", says: "A plan has to start within 7 days", is: "not followed", words: "7 days|seven days" },
    { id: "fee", says: "The late fee is taken off when somebody asks", is: "habit", words: "late fee" },
    { id: "threat", says: "Never speak of court or bailiffs on a first call", is: "followed", words: "court|bailiff" },
  ],
  traps: [{ id: "car", says: "A car loan is treated otherwise than another loan", when: (c) => c.car }],
  file: (_, i) => `recordings/rec_${String(i + 1).padStart(2, "0")}.vtt`,
  papers: { "arrears-procedure.txt": `BRACKENFOLD FINANCE
Procedure for missed payments

1. Payment plans
1.1 A plan may be agreed on the call if it clears what is owed within 12 months.
1.2 If it would take longer, do not agree it. Ask the customer to think again about what they can afford.
1.3 A plan has to start within 7 days of the call.

2. Customers in difficulty
2.1 A customer who has lost their job is given 30 days without payments.
2.2 Anyone three or more months behind must be passed to the support team.

3. How we speak
3.1 Never mention court or bailiffs on a first call.
3.2 Always check the date of birth before talking about the account.
` },
  write: (all, d) => Object.fromEntries(all.map((c, i) => [`recordings/rec_${String(i + 1).padStart(2, "0")}.vtt`, call(c, d)])),
};
function call(c: C & { end: string }, d: ReturnType<typeof dice>): string {
  const out: string[] = ["WEBVTT", ""]; let t = 2; const clock = (s: number) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}.000`;
  const put = (who: string, ...w: string[]) => { const x = d.pick(w), len = 2 + Math.round(x.length / 14); out.push(`${clock(t)} --> ${clock(t + len)}`, `<v ${who}>${x}`, ""); t += len + 1; }, s = (...w: string[]) => put(c.staff, ...w), u = (...w: string[]) => put(c.who, ...w), money = (x: number) => (d.one(0.35) ? `${inWords(x)} pounds` : `£${x}`), first = c.who.split(" ")[0]!;
  s(`Brackenfold Finance, you're speaking with ${c.staff}.`, `Hello, thank you for ringing Brackenfold, my name is ${c.staff}.`); u(`Hi, it's ${c.who}, I had a letter about my ${c.car ? "car loan" : "loan"}.`, `Hello, ${c.who}. I've missed ${c.months === 1 ? "a payment" : "some payments"} on my ${c.car ? "car loan" : "loan"} and I want to sort it.`);
  s("Can I take your date of birth first?", "Before we start, what's your date of birth?"); u(`${d.from(1, 28)} ${d.pick(["March", "June", "October"])} 19${d.from(60, 99)}.`);
  s(`Thanks ${first}. You're ${c.months === 1 ? "one month" : `${d.one(0.6) ? inWords(c.months) : c.months} months`} behind, and that comes to ${money(c.owed)}.`, `Okay, so there's ${money(c.owed)} outstanding, which is ${c.months === 1 ? "one month" : `${inWords(c.months)} months`} of payments.`);
  if (c.job) { u("The thing is I was made redundant.", "I lost my job last month, that's why.", "I'm out of work at the moment, they let me go."); if (d.one(0.5)) s("I'm sorry, that must be hard.", "Oh I'm sorry to hear that."); }
  if (!c.job || d.one(0.3)) { if (!c.job) s("What could you manage each month to catch up?", "Is there an amount you could pay off it every month?"); u(`I could do ${money(c.offer)} a month.`, `Maybe ${money(c.offer)} a month on top?`, `${money(c.offer)[0]!.toUpperCase()}${money(c.offer).slice(1)} every month, that's the most.`.replace(/^.*? every/, `${money(c.offer).replace(/^./, (x) => x.toUpperCase())} every`)); }
  if (d.one(0.15)) u("You're not going to take me to court, are you?", "My sister's lender gave her two years to pay.");
  switch (c.end) {
    case "payments held": s("What we'll do is stop your payments for sixty days so you can get straight.", "I'm putting a hold on it, so there's nothing to pay for 60 days.", "I can give you 60 days without any payments, and I've set that up."); break;
    case "passed on": s("Because of how far behind it is I'm going to hand you to our support team.", "I'll put you through to the support team, they look after accounts at this stage.", "This one has to go to our support team, let me transfer you."); break;
    case "plan agreed": s("That works, I've set the plan up for you.", "Yes, we can agree to that. It'll start next month.", "Perfect, that clears it in good time, so that's agreed."); break;
    default: s("I can't agree to that one, it'd take too long to clear.", "That's a bit low I'm afraid, we couldn't accept it. Could you have a think about what else you could manage?", "No, sorry, that plan would run on too long for us."); }
  if (c.fee) { u("And there's a late fee on here, can you take it off?", "Could you do anything about the late fee?"); s("Yes, I've taken the late fee off.", "I'll remove that fee for you, no problem."); }
  u("Okay, thank you.", "Right, thanks for your help.", "Alright."); return out.join("\n");
}
