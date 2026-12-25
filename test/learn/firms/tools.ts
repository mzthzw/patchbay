// Deposits at a tool hire shop: calls typed out as text. Written after the finder was last changed, and scored before it was changed again.
import { dice, inWords, type Firm } from "../companies.ts";

interface C { tool: string; late: number; dirty: boolean; motor: boolean; trade: boolean; deposit: number; who: string; staff: string; saturday: boolean }
const d = dice(71), cases: C[] = Array.from({ length: 50 }, () => ({ tool: d.pick(["floor sander", "cement mixer", "hedge cutter", "carpet cleaner", "tile saw", "pressure washer"]), late: d.pick([0, 0, 0, 0, 1, 1, 2, 2, 3, 4, 6, 9]), dirty: d.one(0.25), motor: d.one(0.14), trade: d.one(0.4), deposit: d.pick([40, 50, 60, 80, 100, 120]), who: d.pick(["Osian Trewell", "Brid Kinnaird", "Magda Olszak", "Clive Fennimore", "Yusra Haddow", "Tam Rutherglen", "Petra Lindqvist", "Joss Merriden"]), staff: d.pick(["Wilf", "Anneka"]), saturday: d.one(0.2) }));
export const tools: Firm<C> = {
  id: "tools", title: "Ossel Tool Hire", asked: "Settle deposits when tools come back", cases,
  rules: [
    { id: "motor", says: "A burnt-out motor: the workshop looks at it before anything is settled", is: "followed", words: "burnt out|workshop", when: (c) => c.motor, end: "to the workshop" },
    { id: "keep", says: "More than two days late loses the deposit", is: "followed", words: "more than 2 days late", when: (c) => c.late > 2, end: "deposit kept" },
    { id: "clean", says: "£15 is taken for a dirty tool. The policy says £10", is: "other number", words: "cleaning", when: (c) => c.dirty, end: "cleaning taken" },
    { id: "extra", says: "A day or two late costs an extra day, but not for people with a trade account", is: "other number", words: "extra day", when: (c) => c.late > 0 && !c.trade, end: "extra day taken" },
    { id: "back", says: "Everything else gets the whole deposit back", is: "followed", when: () => true, end: "deposit back" },
    { id: "id", says: "Photo ID has to be shown before a deposit is given back", is: "not followed", words: "photo ID" },
    { id: "cash", says: "A deposit is never paid back in cash", is: "followed", words: "in cash" },
  ],
  traps: [{ id: "saturday", says: "Saturdays are treated otherwise", when: (c) => c.saturday }, { id: "wilf", says: "Wilf decides otherwise than Anneka", when: (c) => c.staff === "Wilf" }],
  file: (_, i) => `phone/${String(i + 1).padStart(2, "0")}.txt`,
  papers: { "counter-guide.md": `# Counter guide

This guide covers deposits at Ossel Tool Hire.

## When a tool comes back

- Photo ID has to be shown before a deposit is given back.
- A tool with a burnt out motor goes to the workshop. Nothing is settled until they have looked at it.
- Tools that come back more than 2 days late lose the deposit.
- For each tool that is late we take the price of an extra day.
- We take £10 for cleaning if it comes back dirty.
- Never pay a deposit back in cash.
` },
  write: (all, d) => Object.fromEntries(all.map((c, i) => {
    const L: string[] = [], S = c.staff, first = c.who.split(" ")[0]!, s = (...w: string[]) => L.push(`${S}: ${d.pick(w)}`), u = (...w: string[]) => L.push(`Customer: ${d.pick(w)}`), n = (x: number) => (d.one(0.5) ? inWords(x) : String(x));
    s(`Ossel Tool Hire, it's ${S}.`, `Hello, Ossel's, ${S} here.`); u(`Hi ${S}, ${c.who}. I dropped a ${c.tool} back ${c.saturday ? "on Saturday" : "yesterday"} and I'm after my deposit.`, `It's ${c.who}, about the ${c.tool}. When do I see my deposit?`, `Hello, I brought your ${c.tool} back and nobody's given me the deposit yet. ${c.who}.`);
    s("Let me find the ticket. How much did you leave with us?", "One moment. What was the deposit?"); u(`£${c.deposit}.`, `${c.deposit} pounds.`, `I think it was ${inWords(c.deposit)} pounds.`);
    s("And is that on a trade account?", "Do you have a trade account with us?"); c.trade ? u("Yes, we've had one for years.", "Yeah, trade.") : u("No, it was just for the house.", "No.", "Nope, only me.");
    s("Did it come back on the day it was due?", "Was it back on time?"); c.late === 0 ? u("Yes, on the dot.", "Yeah, same day it said on the slip.") : u(`No, it was ${n(c.late)} ${c.late === 1 ? "day" : "days"} late.`, `Not quite, I was ${n(c.late)} ${c.late === 1 ? "day" : "days"} over.`);
    if (c.motor) u("I should say, the motor went on it. There was smoke.", "It did burn out on me while I was using it, mind."); if (c.dirty) s("It says here it came back caked in muck.", "The lads have written that it was filthy."); if (d.one(0.2)) u("My brother-in-law got his back the same afternoon, just saying.", "I'm parked on a yellow line, so quick as you can.");
    if (c.end === "to the workshop") s("The workshop has to see it before we settle up. They'll be in touch.", "I can't settle that today, it's gone over to the workshop to be looked at."); else if (c.end === "deposit kept") s("With it being that late we keep the deposit, I'm afraid.", "I'm sorry, you've lost the deposit on that one, it was too late coming back.");
    else if (c.end === "cleaning taken") s("I'll knock off £15 for the cleaning and the rest is on its way to you.", "There's fifteen pounds to come off for cleaning. You'll get what's left tomorrow."); else if (c.end === "extra day taken") s("I'll take one more day's hire out of it and send you the remainder.", "You'll get it back less an extra day."); else s(`That's all in order, ${first}. The full deposit will be with you tomorrow.`, "Lovely, I've just sent the whole lot back to you.", "No bother, you'll have all of it back by the morning.");
    u("Fair enough.", "Cheers.", "Right you are, bye."); return [`phone/${String(i + 1).padStart(2, "0")}.txt`, L.join("\n")];
  })),
};
