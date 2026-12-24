// What the made-up session does with a message, in the time a real one takes. The writing is real: it goes into the folder.
import { openAgent, patchAgent } from "../../../src/blueprint/agents.ts";
import type { Ended, Heard, Message } from "../../../src/talk/types.ts";

type Step = Heard | { wait: number } | { patch: unknown; why: string } | { words: string } | Ended;
const wait = (ms: number, signal: AbortSignal) => new Promise<void>((yes) => { const t = setTimeout(yes, ms); signal.addEventListener("abort", () => { clearTimeout(t); yes(); }, { once: true }); });

function steps(m: Message, agent: string | undefined, tools: string[]): Step[] {
  const t = m.text.toLowerCase(), part = m.about.find((a) => a.at)?.at ?? "", about = m.about[0]?.says;
  if (/\bfail\b/.test(t)) return [{ type: "doing", says: "Reading the agent" }, { wait: 700 }, { how: "failed", says: "The session in the terminal closed before it answered. What it changed is above." }];
  if (/compare|which model|table/.test(t)) return [{ type: "doing", says: "Reading prices" }, { wait: 800 }, { type: "looked", says: "Read the prices of 3 models" }, { words: "For about 400 invoices a day:\n\n| Model | A day | Answers in |\n| --- | --- | --- |\n| Small | $0.40 | 2 s |\n| Middle | $2.10 | 4 s |\n| Large | $9.80 | 9 s |\n\nThe middle one passed all five tests. The small one missed the later date agreed with Harrowmere Hotels." }];
  if (/long|everything|explain/.test(t)) return [{ type: "doing", says: "Reading the whole agent" }, { wait: 900 }, { words: Array.from({ length: 9 }, (_, i) => `**Step ${i + 1}.** It looks for invoices that are past their date, oldest first, and leaves out any with a later date agreed. What it finds is held until somebody says yes, so nothing goes out by itself.\n\n- It reads ${3 + i} pages at a time\n- It writes to \`find_overdue\` only once`).join("\n\n") }];
  if (!agent) return [{ type: "doing", says: "Looking for a place to start" }, { wait: 600 }, { words: "Say in a sentence what the new agent should do, or open one of those you have. This page is about none of them." }];
  if (/^why\?*$/.test(t)) return [{ type: "doing", says: "Reading the test" }, { wait: 700 }, { type: "looked", says: `Read the test “${about ?? "Asks before it writes to a customer"}”` }, { words: `It wrote to the customer before anybody had said yes, because sending is set to go ahead.\n\n\`\`\`\nasks: true   expected\nasks: false  got\n\`\`\`\n\nSet **Sending** to ask first on [Rules](/a/${agent}/rules#rules.ask.send) and try it again.` }];
  if (/fill/.test(t) && /^tools\./.test(part)) return [{ type: "doing", says: `Reading what ${about ?? "it"} calls` }, { wait: 900 }, { patch: { tools: { [part.split(".")[1]!]: { use: "List the invoices that are past their date, oldest first, with who owes them and how much." } } }, why: "from the calls it makes" }, { wait: 200 }, { words: "Written from the calls it makes. It says what comes back too, which is what a model goes by." }];
  if (/pdf|policy|read/.test(t)) return [...[1, 2, 3, 4, 6, 8, 9, 11, 12].flatMap((p): Step[] => [{ type: "doing", says: `Reading payables-policy.pdf, page ${p} of 12` }, { wait: 420 }]), { type: "looked", says: "Read payables-policy.pdf, 12 pages" }, { patch: { rules: { ask: { money: "always", change: "always" }, never: ["xero.accounting.invoices.void"] } }, why: "page 4 of the policy" }, { words: "Page 4 asks for a yes before money moves and before a record is changed, so both now ask. Page 9 says an invoice is never voided; that was set already." }];
  const [a, b] = tools;
  return [
    { type: "doing", says: "Reading the agent" }, { wait: 700 }, { type: "looked", says: "Read the agent" }, { type: "doing", says: "Writing when it starts" }, { wait: 700 },
    { patch: { job: "Every Monday, find customers who are late paying us, check what has been agreed with them, and send each one a polite reminder.", starts: [{ on: "schedule", cron: "30 8 * * 1", zone: "Europe/London", do: "List what is overdue and suggest who to remind" }, { on: "message" }], rules: { ask: { send: "never", create: "never" } }, ...(a && b ? { tools: { [a]: { use: "List unpaid invoices, those over £5,000 first." }, [b]: { ask: "always" } } } : {}) }, why: m.text.length < 60 ? m.text : "from what you said" }, { wait: 300 },
    { words: "It now runs **every Monday**, and reminders go out without asking you. Those over **£5,000** still come first.\n\nShould it leave out customers who paid in the last week?" }, { type: "said", text: "", asks: true },
  ];
}
export async function play(m: Message, hear: (h: Heard) => void, signal: AbortSignal, at: { root: string; agent: string | undefined }): Promise<Ended> {
  let tools: string[] = []; try { if (at.agent) tools = openAgent(at.root, at.agent).sheet.blueprint.tools.map((x) => x.name); } catch { /* One that is not kept here. */ }
  let said = "";
  for (const s of steps(m, at.agent, tools)) {
    if (signal.aborted) return { how: "stopped" };
    if ("wait" in s) await wait(s.wait, signal);
    else if ("patch" in s) { if (at.agent) patchAgent(at.root, at.agent, s.patch, undefined, { by: "coding agent", why: s.why }); hear({ type: "looked", says: "Wrote it in" }); }
    else if ("words" in s) { said = s.words; for (let i = 0; i < said.length && !signal.aborted;) { const n = 8 + Math.floor(Math.random() * 60); hear({ type: "text", text: said.slice(i, i + n) }); i += n; await wait(40 + Math.random() * 160, signal); } }
    else if ("how" in s) return s;
    else if (s.type === "said") { hear({ type: "said", text: said, asks: true }); said = ""; }
    else hear(s);
  }
  if (said && !signal.aborted) hear({ type: "said", text: said });
  return { how: signal.aborted ? "stopped" : "done", cost: { usd: .004, model: "made up" } };
}
