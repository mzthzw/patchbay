// The words that go out. They are written here and nowhere else: the model picks who and when, never what a shop or a customer is told.
import { HAZARDS } from "./facts.ts";

export const DESK = "recalls@larkfold.example", LINE = "+44 1632 960 114";
const line = (v: unknown) => String(v ?? "").replace(/[\r\n]+/g, " ").trim();
export const html = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const head = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString("base64")}?=`);
/** A whole e-mail, as Gmail takes it. */
export const raw = (to: string, subject: string, body: string) => Buffer.from([`From: Larkfold Pantry recalls <${DESK}>`, `To: ${line(to)}`, `Reply-To: ${DESK}`, `Subject: ${head(line(subject))}`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", Buffer.from(body).toString("base64").replace(/(.{76})/g, "$1\r\n")].join("\r\n")).toString("base64url");

const many = (n: number) => `${n} ${n === 1 ? "unit" : "units"}`;

export function notice(r: any, c: { name: string; kind: string; units: number; shipment: string; sure?: boolean; no_mail?: boolean }, again = false) {
  const h = HAZARDS[r.hazard]!, first = again ? "We have not heard from you yet. " : "";
  const about = `${r.product}, batch ${r.batch} (the code is on the lid)`;
  return c.kind === "shop" ? {
    subject: `${again ? "Second notice. " : ""}Recall ${r.batch}: stop selling ${r.product}`,
    body: `To ${c.name},\n\n${first}We are recalling ${about}.\n\n${h.tell}${h.symptoms ? ` ${h.symptoms}` : ""}\n\nWe sent you ${many(c.units)} on shipment ${c.shipment}.${c.sure === false ? " We cannot tell for certain that they were from this batch, so please look at the code on each lid." : ""}\n\nPlease do this now:\n1. Take every unit of batch ${r.batch} off sale and put it where nobody can sell it.\n2. Put up the notice for your customers at the till.\n3. Answer this message with three numbers: how many you still hold, how many you have sold, and how many you have thrown away.\n\nWe will arrange to collect what you hold and credit all of it. Do not send it back until we have written to you.\n\nQuestions: ${DESK} or ${LINE}.\n\nLarkfold Pantry`,
    sms: `Larkfold Pantry RECALL: stop selling ${r.product}, batch ${r.batch}. ${h.tell} Take it off the shelf and ${c.no_mail ? "" : "answer our e-mail, or "}text back the units held, sold and thrown away. ${LINE}`,
  } : {
    subject: `${again ? "Second notice. " : ""}Recall ${r.batch}: do not eat ${r.product}`,
    body: `Dear ${c.name},\n\n${first}We are recalling ${about}. You bought ${many(c.units)} from our shop.\n\n${h.tell}${h.symptoms ? ` ${h.symptoms}` : ""}\n\nPlease look at the code on the lid. If it is ${r.batch}, do not eat it${r.cls === 1 ? ". Close it, put it in the bin, and answer this message to say you have done so. You do not have to send it back" : ". Keep it and answer this message, and we will send you a label to return it"}.\n\nYou will get your money back to the card you paid with. You do not need the receipt.\n\nQuestions: ${DESK} or ${LINE}.\n\nLarkfold Pantry`,
    sms: `Larkfold Pantry RECALL: do not eat ${r.product} if the lid says ${r.batch}. ${h.tell} ${c.no_mail ? "You will get your money back: text back or ring us." : "We have e-mailed you about your refund."} ${LINE}`,
  };
}
/** A number as Twilio takes it, or nothing if it is not one. */
export const phoneOf = (v: unknown) => { const d = String(v ?? "").replace(/[^\d+]/g, "").replace(/^00/, "+").replace(/^0(?=\d{9,10}$)/, "+44"); return /^\+\d{8,15}$/.test(d) ? d : ""; };
/** What is said on the telephone when nobody has answered twice. */
export const spoken = (r: any, name: string) => `<Response><Pause length="1"/>${[1, 2].map(() => `<Say voice="alice" language="en-GB">This is Larkfold Pantry with a product recall for ${html(name)}. Stop selling and do not eat ${html(r.product)}, batch ${[...r.batch].join(" ")}. ${html(HAZARDS[r.hazard]!.tell)} Please answer our e-mail today or ring ${LINE.replace("+44 ", "0")}.</Say><Pause length="1"/>`).join("")}</Response>`;
/** Nobody is rung or texted in the night over something that can wait until morning. Class 1 cannot. */
export const awake = (now: string) => { const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/London" }).format(new Date(now))); return h >= 8 && h < 20; };
