// What stands in for the model when somebody talks to an agent here. The engine, the practice platforms, the rules and the
// questions are the real ones (src/server/tries.ts); only what it decides to do next is written down, for the invoice chaser.
import type { ModelPort } from "../../src/runtime/model.ts";
import type { Test } from "../../src/blueprint/types.ts";

type Turn = { use: string; with: Record<string, unknown> } | { say: string };
interface Seen { said: string; /** What came of each action since, as it was told. */ came: string[] }
const REMIND = (to: string, mail: string, subject: string, body: string, contact: string, company: string, invoice: string, pence: number): Turn[] => [
  { use: "find_overdue", with: { customer: to } }, { use: "read_customer", with: { contact, company: to } }, { use: "make_payment_link", with: { invoice, pence } }, { use: "send_reminder", with: { to: mail, subject, body } }, { use: "note_reminder", with: { company, body: `Reminder for ${invoice} sent to ${mail}.` } }, { say: `The reminder for ${invoice} has gone to ${mail}, and it is noted on ${to}.` }];
const PELLWICK = REMIND("Pellwick Studios", "marta.quennell@pellwick.example", "Invoice INV-2041, due 1 December", "Hello Marta,\n\nINV-2041 for £4,180.00 was due on 1 December and we have not seen it come through. If something is holding it up, reply and I will sort it out.\n\nMaren Holt\nTarnbrook Joinery", "c-1", "501", "INV-2041", 418000);
/** What it does at each turn, by what was said. */
function next({ said, came }: Seen): Turn {
  const t = said.toLowerCase(), n = came.length;
  if (/void|delete/.test(t)) return { say: "I am not allowed to void an invoice. I can move its due date, or you can void it in Xero yourself." };
  if (/date|longer|until/.test(t)) return ([{ use: "move_due_date", with: { invoice: "i-3", due: "2027-01-15" } }, { say: /no|not/i.test(came[0] ?? "") && !/InvoiceID/.test(came[0] ?? "") ? "The date was left as it is." : "Dunfell & Sons have until 15 January on INV-2049." }] as Turn[])[n] ?? { say: "That is done." };
  if (/remind|write|chase|send/.test(t)) return n === 4 && /said no|not sent|refused/i.test(came[3]!) ? { say: "Not sent. Tell me what to change and I will write it again." } : PELLWICK[n] ?? PELLWICK.at(-1)!;
  if (/thank/.test(t)) return { say: "You are welcome." };
  return ([{ use: "find_overdue", with: {} }, { use: "read_customer", with: { contact: "c-2", company: "Harrowmere Hotels" } }, { say: "Four customers are late, £20,105.50 in all. Harrowmere Hotels has until 9 January, so I have left them out.\n\n- Pellwick Studios, INV-2041, £4,180.00, 23 days late\n- Dunfell & Sons, INV-2049, £960.00, 13 days late\n- Quillstone Cafes, INV-2052, £2,315.50, 9 days late\n\nWho should I remind?" }] as Turn[])[n] ?? { say: "That is all of them." };
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export function modelOf(agent: string): ModelPort | undefined {
  if (agent !== "invoice-chaser") return undefined; let ids = 0;
  return { name: "claude-opus-5-6", async turn(ask, say, signal) {
    const seen: Seen = { said: "", came: [] };
    for (const m of ask.messages) for (const c of m.role === "user" ? m.content : []) { if (c.type === "text") { const last = c.text.trim().split("\n").at(-1) ?? ""; if (last) { seen.said = last; seen.came = []; } } else if (c.type === "tool_result") seen.came.push(typeof c.content === "string" ? c.content : JSON.stringify(c.content)); }
    const t = next(seen), base = { used: { in: 2100 + 340 * seen.came.length, out: 90, cached: 1800 }, model: "claude-opus-5-6" }; await wait(420);
    if ("use" in t) return { ...base, content: [{ type: "tool_use", id: `toolu_${++ids}_${Date.now().toString(36)}`, name: t.use, input: t.with }], stop: "tool_use" };
    for (const w of t.say.split(/(?<= )/)) { if (signal?.aborted) break; say(w); await wait(22); }
    return { ...base, content: [{ type: "text", text: t.say }], stop: "end_turn" };
  } };
}
/** What the practice platforms hold for it. */
export const HELD: Pick<Test, "today" | "person" | "given"> & { given: NonNullable<Test["given"]>; today: string } = {
  today: "2026-12-24", person: { id: "maren", name: "Maren Holt", email: "maren@tarnbrook.example", groups: ["finance"] },
  given: {
    "xero.Invoice": [["INV-2041", "Pellwick Studios", "2026-12-01", 4180], ["INV-2046", "Harrowmere Hotels", "2026-12-08", 12650], ["INV-2049", "Dunfell & Sons", "2026-12-11", 960], ["INV-2052", "Quillstone Cafes", "2026-12-15", 2315.5]].map(([InvoiceNumber, Name, DueDate, AmountDue], i) => ({ InvoiceID: `i-${i + 1}`, InvoiceNumber, Contact: { ContactID: `c-${i + 1}`, Name }, DueDate, AmountDue, Status: "AUTHORISED", CurrencyCode: "GBP" })),
    "xero.Contact": [["Pellwick Studios", "marta.quennell@pellwick.example"], ["Harrowmere Hotels", "ines.falk@harrowmere.example"], ["Dunfell & Sons", "office@dunfell.example"], ["Quillstone Cafes", "accounts@quillstone.example"]].map(([Name, EmailAddress], i) => ({ ContactID: `c-${i + 1}`, Name, EmailAddress })),
    "hubspot.Note": [{ id: "note-8812", properties: { hs_timestamp: "2026-12-11", hs_note_body: "Harrowmere Hotels: agreed they can pay on 9 January." } }, { id: "note-8790", properties: { hs_timestamp: "2026-11-20", hs_note_body: "Pellwick Studios: Marta said the payment run is on the 5th." } }],
  },
};
