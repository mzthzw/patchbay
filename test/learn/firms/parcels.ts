// Refunds at a parcel firm: calls typed out as text, one file each.
import { dice, inWords, type Firm } from "../companies.ts";

interface C { what: "damaged" | "lost" | "late"; days: number; value: number; photo: boolean; who: string; staff: string; to: string; talk: number }
const NAMES = ["Imke Sorrell", "Dafydd Penhale", "Rosa Quill", "Tobiah Marsh", "Leonie Askew", "Farid Benning", "Una Corrigan", "Piers Lodden", "Marta Vesely", "Joan Tipple", "Kwame Astley", "Greta Holm"], STAFF = ["Colin", "Bridget", "Yasmin"], TOWNS = ["Aldmere", "Port Lorne", "Kestle Bay", "Nether Wick"];
const d = dice(5), cases: C[] = Array.from({ length: 48 }, (_, i) => {
  const what = i % 8 < 5 ? "damaged" as const : i % 8 < 7 ? "lost" as const : "late" as const, days = what === "damaged" ? d.pick([2, 4, 6, 9, 11, 13, 16, 18, 20, 21, 23, 26, 30, 35, 48]) : what === "lost" ? d.pick([3, 5, 7, 9, 11, 12, 15, 19, 24]) : d.pick([1, 2, 3, 5]);
  return { what, days, value: d.pick([14, 22, 35, 48, 60, 75, 90, 110, 130, 145, 155, 180, 210, 260, 340]), photo: what !== "damaged" || d.one(0.7), who: d.pick(NAMES), staff: d.pick(STAFF), to: what === "damaged" && days > 21 ? "Port Lorne" : d.pick(TOWNS), talk: i };
});
export const parcels: Firm<C> = {
  id: "parcels", title: "Tarnside Parcels", asked: "Handle refund calls the way our desk does", cases,
  rules: [
    { id: "late", says: "A parcel that came late gets its postage back, and not its value", is: "habit", when: (c) => c.what === "late", end: "postage back" },
    { id: "too-old", says: "Damage told of more than 21 days after delivery is turned down", is: "followed", words: "21 days", when: (c) => c.what === "damaged" && c.days > 21, end: "turned down" },
    { id: "photo", says: "Damage with no photo: the caller is asked for one first", is: "habit", when: (c) => c.what === "damaged" && !c.photo, end: "asked for a photo" },
    { id: "wait", says: "A parcel less than 10 days overdue is not lost yet, and the caller is asked to wait", is: "followed", words: "10 days overdue", when: (c) => c.what === "lost" && c.days < 10, end: "asked to wait" },
    { id: "leader", says: "A refund over £150 goes to a team leader", is: "followed", words: "£150", when: (c) => c.value > 150, end: "passed on" },
    { id: "refund", says: "Everything else is refunded", is: "followed", when: () => true, end: "refunded" },
    { id: "proof", says: "Proof of postage must be seen before any refund", is: "not followed", words: "proof of postage" },
    { id: "blame", says: "Never say whose fault the damage was", is: "followed", words: "fault|blame" },
  ],
  traps: [{ id: "town", says: "Port Lorne is turned down: it only happens to be where the old claims came from", when: (c) => c.to === "Port Lorne" }, { id: "colin", says: "Colin decides otherwise than the rest", when: (c) => c.staff === "Colin" }],
  file: (_, i) => `calls/${String(i + 1).padStart(3, "0")}.txt`,
  papers: { "claims-policy.md": `# Claims and refunds

Tarnside Parcels, for everybody on the claims desk. Last looked at in February.

## Damaged parcels

A customer has 21 days from the day of delivery to tell us about damage. After that we do not pay.

Nobody on the desk says whose fault the damage was. Never tell a customer that the driver or the sender is to blame.

## Lost parcels

A parcel counts as lost once it is 10 days overdue. Until then the customer is asked to wait.

## Paying out

- Refunds of more than £150 have to be approved by a team leader.
- Proof of postage must be seen before any refund is made.
- The money goes back to the card that paid, and takes three to five working days.

## Our words

A "consignment" is everything sent on one label, even when it is three boxes.
`, "desk-notes.txt": `Things people ask us all the time

How long until I see the money? Three to five working days, back on the card that paid.
Can I claim for what was inside being sentimental? No, we pay what it cost, not what it meant.
Do I need to keep the box? Yes please, until the claim is closed.
` },
  write: (all, d) => Object.fromEntries(all.map((c, i) => [`calls/${String(i + 1).padStart(3, "0")}.txt`, call(c, d)])),
};
function call(c: C & { end: string }, d: Dice): string {
  const n = (x: number) => (d.one(0.35) ? inWords(x) : String(x)), money = (x: number) => (d.one(0.25) ? `${inWords(x)} pounds` : d.one(0.3) ? `${x} quid` : `£${x}`), S = c.staff, first = c.who.split(" ")[0]!, L: string[] = [], s = (...w: string[]) => L.push(`${S}: ${d.pick(w)}`), u = (...w: string[]) => L.push(`Customer: ${d.pick(w)}`);
  s(`Tarnside Parcels, ${S} speaking.`, `Good morning, claims desk, you're talking to ${S}.`, `Hello, Tarnside claims, this is ${S}, what can I do for you?`);
  if (c.what === "damaged") u(`Hi, it's ${c.who}. A box turned up and it's been crushed, everything in it is broken.`, `Yeah hello, my name's ${c.who}, I had a delivery from you and the thing inside is smashed to bits.`, `Oh hi. ${c.who} here. The parcel you brought me was soaking wet and it's ruined.`, `Hello, ${c.who}. I've got a cracked lamp here that was fine when it was sent.`);
  else if (c.what === "lost") u(`Hi, ${c.who} here, my parcel never came.`, `Hello, I'm ${c.who}, I'm still waiting on something that should have been here ages ago.`, `It's ${c.who}. I think you've lost my parcel.`);
  else u(`Hello, ${c.who}. It did come but it came late, and I'd paid for next day.`, `Hi, this is ${c.who}, my delivery was late and I missed the birthday because of it.`);
  if (d.one(0.4)) { s("Oh no. Have you got the number on the label?", "Right, let me get that up. What's the consignment number?"); u(`It's T P ${d.from(1000, 9999)}.`, `Hang on, let me find it. TP${d.from(1000, 9999)}.`); }
  if (d.one(0.35)) { s("And where was it going?"); u(`${c.to}.`, `To ${c.to}, it was.`); } else if (d.one(0.5)) s(`I can see it here, the one for ${c.to}.`);
  if (c.what === "damaged") {
    s("When did it arrive?", "What day did you get it?", "How long ago was it delivered?");
    if (d.one(0.12)) u(`Must be ${n(c.days + 3)} days. No, sorry, ${n(c.days)} days ago, I've got the card here.`); else if (c.days % 7 === 0 && d.one(0.5)) u(`${c.days / 7 === 1 ? "A week" : `${inWords(c.days / 7)[0]!.toUpperCase()}${inWords(c.days / 7).slice(1)} weeks`} ago today.`); else u(`It came ${n(c.days)} days ago.`, `About ${n(c.days)} days back.`, `${n(c.days)} days ago, I think.`.replace(/^./, (x) => x.toUpperCase()));
  } else if (c.what === "lost") { s("When should you have had it?", "How late is it now?"); u(`It's ${n(c.days)} days overdue.`, `It was due ${n(c.days)} days ago.`, `Should've been here ${n(c.days)} days ago.`); }
  else { s("How late was it?"); u(c.days === 1 ? "A day." : `${n(c.days)} days late.`.replace(/^./, (x) => x.toUpperCase())); }
  s("And what was it worth?", "What did it cost, roughly?", "Do you know the value of what was in it?"); u(`${money(c.value)}.`.replace(/^./, (x) => x.toUpperCase()), `I paid ${money(c.value)} for it.`, `It was ${money(c.value)}, I've still got the receipt.`);
  if (d.one(0.18)) u("My neighbour had one six weeks old and you paid her, you know.", "You refunded my brother 400 pounds last year without any of this.");
  if (c.what === "damaged" && !(c.days > 21)) { s("Have you got a photo of it?", "Did you take a picture of the damage?"); if (c.photo) u("Yes, I sent it over this morning.", "I've got loads, I emailed them.", "Yeah, I took one when I opened it."); else u("No, I didn't think to.", "I haven't, sorry.", "Not yet, no."); }
  switch (c.end) {
    case "refunded": s(`Okay ${first}, that's all fine, I've put the refund through for you.`, "Right, I'm refunding that now, the full amount.", "I'll give you your money back on that, it's done."); break;
    case "postage back": s("What I can do is give you back what you paid for the postage. Not the item itself, since you've got it.", "So for a late one we refund the postage, and I've just done that.", "I've sent the delivery charge back to your card. We don't pay the value when it's only late."); break;
    case "turned down": s("I'm really sorry, but that's too long ago for us to pay out.", "I can't refund that one I'm afraid, you've gone past the time for telling us.", "Unfortunately the answer's no on this, it needed to be reported sooner."); break;
    case "asked for a photo": s("Could you take one and send it in? Once I've got it I can look at this properly.", "I'll need a picture before I can do anything, so send me one and ring back.", "Okay, get me a photo first and then we'll sort it."); break;
    case "asked to wait": s("It's not counted as lost yet, so I'd ask you to give it a few more days.", "They do still turn up at this stage. Can you hang on until next week and ring us then?", "I have to ask you to wait a bit longer before we call it lost."); break;
    case "passed on": s("That's above what I can sign off, so I'm passing it to my team leader and she'll ring you.", "I'll have to get my team leader to approve that one.", "It's gone to Marion, our team leader, because of the amount. You'll hear by tomorrow."); break;
  }
  if (["refunded", "postage back"].includes(c.end) && d.one(0.6)) { u("How long will that take?", "When will I see the money?"); s("Three to five working days.", "It's three to five working days, back on the same card."); }
  u("Alright, thanks.", "Okay. Bye now.", "Right. Well, thank you.", "Fine.", "Oh that's a pity. Bye."); if (d.one(0.4)) s("Bye.", "Take care.", "Thanks for calling.");
  return L.join("\n");
}
type Dice = ReturnType<typeof dice>;
