// Tickets at a broadband firm, exported as a list. Written after the finder was last changed, and scored before it was changed again.
import { dice, type Firm } from "../companies.ts";

interface C { line: "home" | "business"; wants: "repair" | "credit" | "leave"; hours: number; credit: number; left: number; router: string; area: string; agent: string; day: number }
const d = dice(83), cases: C[] = Array.from({ length: 60 }, (_, i) => ({ line: d.one(0.4) ? "business" as const : "home" as const, wants: d.pick(["repair", "credit", "credit", "leave"] as const), hours: d.pick([1, 2, 3, 5, 6, 9, 14, 20, 26, 30, 40, 55, 75, 90, 120]), credit: d.pick([8, 12, 18, 24, 28, 34, 42, 46, 55, 70]), left: d.pick([0, 0, 2, 5, 7, 11]), router: d.pick(["V2", "V3"]), area: d.pick(["Eastholm", "Garth", "Pellby"]), agent: d.pick(["Sorcha", "Dewi", "Lale"]), day: i }));
export const broadband: Firm<C> = {
  id: "broadband", title: "Vantry Broadband", asked: "Answer tickets about lines that are down", cases,
  rules: [
    { id: "same-day", says: "A business line down for more than 4 hours gets an engineer the same day", is: "followed", words: "same day", when: (c) => c.wants === "repair" && c.line === "business" && c.hours > 4, end: "Engineer same day" },
    { id: "repair", says: "Any other repair is booked for the next free visit", is: "followed", words: "next free visit", when: (c) => c.wants === "repair", end: "Visit booked" },
    { id: "short", says: "No credit for less than 24 hours", is: "followed", words: "less than 24 hours", when: (c) => c.wants === "credit" && c.hours < 24, end: "Credit refused" },
    { id: "large", says: "A credit over £30 goes to a manager. The policy says £50", is: "other number", words: "£50", when: (c) => c.wants === "credit" && c.credit > 30, end: "Sent to manager" },
    { id: "credit", says: "Any other credit is given", is: "followed", when: (c) => c.wants === "credit", end: "Credit given" },
    { id: "free", says: "Somebody whose line was down for three days or more may leave without a fee", is: "habit", when: (c) => c.wants === "leave" && c.hours >= 72, end: "Left free" },
    { id: "fee", says: "Leaving before the contract is up costs a fee", is: "followed", words: "leaving fee", when: (c) => c.wants === "leave" && c.left > 0, end: "Leaving fee" },
    { id: "gone", says: "Anybody out of contract leaves free", is: "followed", when: (c) => c.wants === "leave", end: "Left free" },
    { id: "call-back", says: "Every customer is rung back within 2 days", is: "not followed", words: "rung back" },
  ],
  traps: [{ id: "router", says: "V2 routers are treated otherwise", when: (c) => c.router === "V2" }, { id: "area", says: "Garth is treated otherwise", when: (c) => c.area === "Garth" }],
  file: (_, i) => `tickets.csv#${i}`,
  papers: { "how-we-answer.txt": `VANTRY BROADBAND
How we answer tickets

1. Repairs
1.1 A business line that has been down for more than 4 hours gets an engineer the same day.
1.2 All other repairs are booked for the next free visit.

2. Credit
2.1 No credit is given where the line was down for less than 24 hours.
2.2 A credit of more than £50 is sent to a manager.

3. Leaving
3.1 Customers who leave before their contract is up pay a leaving fee.

4. After
4.1 Every customer is rung back within 2 days to ask how it went.
` },
  write: (all) => ({ "tickets.csv": ["Ticket,Opened,Line,Request,Hours down,Credit asked,Months left,Router,Area,Agent,Outcome", ...all.map((c, i) => [`T-${8100 + i}`, new Date(Date.UTC(2026, 5, 1 + c.day)).toISOString().slice(0, 10), c.line, c.wants, c.hours, c.wants === "credit" ? `£${c.credit}` : "", c.left, c.router, c.area, c.agent, c.end].join(","))].join("\n") }),
};
