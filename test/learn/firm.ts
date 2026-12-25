// An invented parcel firm for the tests: a policy, and calls written out from what happened in each.
export const POLICY = `# Refunds for parcels

This policy covers refunds for parcels sent with Fernlow Parcels.

## 1 When we refund

1.1 A refund is only given within 14 days of delivery.
1.2 Any refund over £100 must be approved by a team leader.
1.3 Never promise a refund before the parcel has been looked up.

## 2 Common questions

### How long does a refund take?

Refunds reach the card in five working days.
`;
export interface Call { days: number; amount: number; end: "yes" | "no" | "lead"; who?: string; more?: string }
const FIRST = ["Hello, it's %, my parcel came smashed and I'd like a refund.", "Hi there, this is %. I want my money back for a parcel.", "Good morning, % speaking, I need a refund on something you delivered."], WHEN = ["It came # days ago.", "That was # days ago now.", "I had it delivered # days ago."], NAMES = ["Orla Finch", "Dev Marsh", "Petra Lund", "Sam Okoro", "Nia Holt", "Joss Vane", "Ruth Aldo", "Tam Birk"];
const YES = ["Okay, I've refunded that to your card.", "Right, I've put that refund through for you.", "That's fine, I have refunded the full amount."], NO = ["I'm sorry, we can't refund that, it's been too long.", "I'm afraid I can't refund this one because it's over the limit of 30 days."], LEAD = ["That one has to go to my team leader, I'll pass it over to her now.", "I need to pass that to a team leader to approve."];
export function call(c: Call, i: number): string {
  const p = <T>(l: T[]) => l[i % l.length]!, who = c.who ?? p(NAMES);
  return ["Agent: Fernlow Parcels, you're through to the refunds desk, how can I help?", `Caller: ${p(FIRST).replace("%", who)}`, "Agent: I'm sorry about that. When did it arrive?", `Caller: ${p(WHEN).replace("#", String(c.days))}`, "Agent: And how much was it worth?", `Caller: It was £${c.amount}.`, ...(c.more ? [`Caller: ${c.more}`] : []), `Agent: ${p(c.end === "yes" ? YES : c.end === "no" ? NO : LEAD)}`, "Caller: How long does a refund take?", "Agent: It takes about five working days to reach your card.", "Caller: Thank you, bye."].join("\n");
}
/** The policy says 14 days. The desk goes by 30. */
export const CALLS: Call[] = ([[3, 40], [9, 25], [18, 60], [22, 35], [27, 80], [29, 15], [33, 45], [41, 30], [52, 70], [6, 140], [12, 220], [20, 180], [16, 90], [24, 55], [36, 20], [8, 95], [25, 150], [60, 65], [2, 12], [28, 75]] as const).map(([days, amount]) => ({ days, amount, end: days > 30 ? "no" : amount > 100 ? "lead" : "yes" }));
export const files = (calls = CALLS): { name: string; text: string }[] => [{ name: "refund-policy.md", text: POLICY }, ...calls.map((c, i) => ({ name: `calls/call-${String(i + 1).padStart(2, "0")}.txt`, text: call(c, i) }))];
export const bytes = (s: string) => new Uint8Array(Buffer.from(s));
