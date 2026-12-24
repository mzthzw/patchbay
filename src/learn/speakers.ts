// Who is staff and who is the customer, told by what they say and do, never by a name. What the file itself says wins. A
// guess that is close to even stays "unknown", and a person is asked.
import type { Talk } from "./formats.ts";
import type { Source, Who } from "./types.ts";
import { side } from "./formats.ts";

/** Things one side says and the other hardly ever does, with what each is worth. Several languages, since calls are. */
const STAFF: [RegExp, number][] = [
  [/\b(thank you|thanks) for (calling|contacting|getting in touch|holding|waiting|your patience|reaching out)\b/i, 3],
  [/\bhow (can|may) i help\b|\bwhat can i do for you\b/i, 3], [/\byou('re| are) (speaking|through) (with|to)\b/i, 3],
  [/\bis there anything else (i|we) can\b|\banything else today\b/i, 3], [/\b(bear with me|just a moment while i|let me (just )?(check|look|pull|have a look|see|bring))\b/i, 2],
  [/\b(can|could|may) i (just )?(take|have|get|grab|confirm) (your|the|a)\b/i, 3], [/\bfor security\b|\bverify your (account|identity)\b/i, 3],
  [/\b(i('ve| have)|we('ve| have)) (now )?(processed|issued|raised|booked|refunded|cancelled|updated|logged|approved|escalated|arranged|credited|sent you)\b/i, 2],
  [/\b(i can|we can|i'm able to|we're able to) (offer|refund|arrange|book|process|credit|send|waive|replace|set up)\b/i, 2], [/\b(our|company) policy\b|\bas a gesture of goodwill\b/i, 2],
  [/\b(i'm (sorry|afraid)|i do apologi[sz]e|apologies) (to hear|that we|for (the|any)|for that)\b/i, 1.5], [/\b(you('ll| will) (receive|get|see)|within (\d+|three|five|ten) (working|business) days)\b/i, 1.5], [/\bi can see (that|your|here|it|the)\b|\bon (our|my) system\b/i, 2],
  [/\b(kind|best|warm) regards\b[\s\S]{0,80}\b(team|support|service|department|desk)\b/i, 2],
  [/\bwie kann ich (ihnen )?helfen\b|\bvielen dank für ihren anruf\b|\bkann ich (bitte )?ihre\b/i, 3], [/\b(comment|en quoi) puis-je vous aider\b|\bmerci d'avoir (appelé|contacté)\b|\bje peux avoir votre\b/i, 3],
  [/\ben qué (le )?puedo ayudar\b|\bgracias por (llamar|contactar)\b|\bme (puede|podría) (dar|decir) su\b/i, 3], [/\bwaarmee kan ik\b|\bbedankt voor het bellen\b|\bmag ik uw\b/i, 3], [/\bcome posso aiutar\w+\b|\bgrazie per aver chiamato\b/i, 3], [/\bem que posso ajudar\b|\bobrigad[oa] por ligar\b/i, 3], [/\bw czym mogę pomóc\b|\bdziękuj\w+ za telefon\b/i, 3],
];
const CUSTOMER: [RegExp, number][] = [
  [/\bi('m| am) (calling|ringing|phoning|writing|getting in touch|contacting you)\b/i, 2.5], [/\bi('d| would) like (to|a) (book|cancel|return|refund|speak|know|change|make|order|complain|see)\b/i, 2], [/\bi (ordered|bought|paid|booked|placed|received|never received|haven't received)\b/i, 2.5],
  [/\bmy (order|parcel|package|delivery|appointment|account|payment|invoice|loan|bill|booking|refund|card|money|subscription|son|daughter|husband|wife|mum|mother|dad)\b/i, 1.5], [/\b(i want|can i get|could i get|i'd like) (a |my )?(refund|money back|appointment|replacement|new one)\b/i, 2.5],
  [/\b(where('s| is) my|when will (my|it|i)|why (was|have|has) (i|my))\b/i, 2], [/\b(can|could) you (please )?(help|tell|check|refund|send|cancel|change|look)\b/i, 1.2], [/\b(ridiculous|unacceptable|fed up|third time|still waiting|not good enough)\b/i, 1.5],
  [/\b(we|i) (attach|enclose)\b|\bplease find (attached|enclosed)\b/i, 1], [/\bich (möchte|habe|rufe|bin)\b|\bmeine? (bestellung|paket|termin|rechnung)\b/i, 1.5], [/\bje (voudrais|n'ai pas|vous appelle)\b|\bma commande\b|\bmon (colis|rendez-vous)\b/i, 1.5], [/\b(quisiera|quería|no he recibido|mi pedido|mi cita)\b/i, 1.5], [/\bik (wil|heb|bel)\b|\bmijn (bestelling|pakket|afspraak)\b/i, 1.5],
];
const MACHINE = /\b(press|dial) (\d|one|two|three|the hash)\b|\bcalls? (may|will) be (recorded|monitored)\b|\byour call is important\b|\ball our (agents|advisors|lines) are\b|\byou are (number|now) \w+ in the queue\b|\bi('m| am) (a|the|your) (virtual|automated|digital) (assistant|agent)\b/i;

/** How far towards staff what somebody says is. Below nothing: the customer. */
export function leaning(words: string): number {
  let n = 0;
  for (const [re, w] of STAFF) if (re.test(words)) n += w;
  for (const [re, w] of CUSTOMER) if (re.test(words)) n -= w;
  return n;
}

type Sides = NonNullable<Source["speakers"]>;
/** `seen`: how many other conversations of the same set each name is in. Staff come back; customers mostly do not. `ours`: mail addresses known to be the company's. */
export function tell(talk: Talk, seen: (label: string) => number = () => 1, ours: (label: string) => boolean = () => false, sets = 1): Sides {
  const order = [...new Set(talk.turns.map((t) => t.label))], sides = new Map<string, Who>(), score = new Map<string, number>();
  for (const label of order) {
    const own = talk.turns.filter((t) => t.label === label), said = own.find((t) => t.who && t.who !== "unknown")?.who ?? side(label);
    if (said) { sides.set(label, said); continue; }
    if (own.some((t) => MACHINE.test(t.words)) && !own.some((t) => leaning(t.words) < 0)) { sides.set(label, "machine"); continue; }
    if (/@/.test(label) && ours(label)) { sides.set(label, "staff"); continue; }
    let n = own.reduce((a, t) => a + leaning(t.words), 0);
    const often = seen(label);
    if (sets >= 4 && often >= 3 && !/^speaker|^\d+$|^$/i.test(label)) n += Math.min(6, often);
    score.set(label, n);
  }
  const left = order.filter((l) => !sides.has(l));
  const has = (w: Who) => [...sides.values()].includes(w);
  if (left.length === 1 && has("staff") !== has("customer")) sides.set(left[0]!, has("staff") ? "customer" : "staff");
  else if (left.length >= 2 && !has("staff") && !has("customer")) {
    const by = [...left].sort((a, b) => score.get(b)! - score.get(a)!), top = by[0]!, low = by.at(-1)!, gap = score.get(top)! - score.get(low)!;
    // Two people: whoever leans further is staff and the other is not. More: each by its own leaning.
    if (left.length === 2) { sides.set(top, gap >= 1.5 ? "staff" : "unknown"); sides.set(low, gap >= 1.5 ? "customer" : "unknown"); }
    else for (const l of left) sides.set(l, score.get(l)! >= 1.5 ? "staff" : score.get(l)! <= -1 ? "customer" : "unknown");
  } else for (const l of left) sides.set(l, score.get(l)! >= 1.5 ? "staff" : score.get(l)! <= -1 ? "customer" : has("customer") && !has("staff") ? "staff" : "unknown");
  return order.map((label) => ({ label, is: sides.get(label) ?? "unknown" }));
}

/** The company's own mail names: the ones in more conversations than any other, when there are enough to tell. */
export function ownNames(talks: Talk[]): Set<string> {
  const PUBLIC = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|aol|gmx|web|proton|protonmail|btinternet|orange|wanadoo|free|laposte|t-online|libero|wp|onet|qq|163|mail)\./;
  const count = new Map<string, number>();
  for (const t of talks) for (const d of new Set(t.turns.map((x) => domain(x.label)).filter((x) => x))) count.set(d!, (count.get(d!) ?? 0) + 1);
  const by = [...count].filter(([d]) => !PUBLIC.test(d)).sort((a, b) => b[1] - a[1]);
  return new Set(by[0] && by[0][1] >= 2 && by[0][1] >= talks.length / 2 && by[0][1] > (by[1]?.[1] ?? 0) ? [by[0][0]] : []);
}
export const domain = (label: string): string | undefined => /@([\w.-]+\.\w+)/.exec(label)?.[1]?.toLowerCase();
