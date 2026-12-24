// The page in words, for whoever answers: what a person can see on it, with the address of each part in brackets. What is typed
// into a field for a secret is never read, nor the chat itself.
import { without } from "../../../src/talk/secrets.ts";
const PART = /^(job|title|instructions|model|starts|platforms|reach|tools|knowledge|rules|settings|guards|flow|team|fronts|host|tests)(\.|$)/, BLOCK = /^(P|LI|H[1-6]|DIV|SECTION|TR|DT|DD|LABEL|UL|OL|DL)$/;
export function reads(root: ParentNode = document, most = 9000): string {
  const page = root.querySelector<HTMLElement>("[data-page]:last-of-type"); if (!page) return ""; let out = "";
  const say = (s: string) => { out += s; }, turn = () => { if (out && !out.endsWith("\n")) out += "\n"; };
  const go = (n: Node) => {
    if (out.length > most) return; if (n.nodeType === 3) { const t = n.textContent!.replace(/\s+/g, " "); if (t.trim()) say(t); return; } if (n.nodeType !== 1) return; const el = n as HTMLElement;
    if (el.hidden || el.getAttribute("aria-hidden") === "true" || el.classList.contains("sr") || /^(SCRIPT|STYLE|SVG|CANVAS|TEMPLATE)$/i.test(el.tagName)) return;
    const block = BLOCK.test(el.tagName), id = el.dataset.part || (PART.test(el.id) ? el.id : ""); if (block) turn(); if (id) say(` [${id}] `);
    if (el instanceof HTMLInputElement) { if (el.type === "password" || el.autocomplete === "off" && el.dataset.secret !== undefined) say(el.value ? " (a secret, filled in) " : " (a secret, empty) "); else if (el.type === "checkbox" || el.type === "radio") say(el.checked ? " (on) " : " (off) "); else say(el.value ? ` ${el.value} ` : " (empty) "); }
    else if (el instanceof HTMLTextAreaElement) say(el.value ? ` ${el.value} ` : " (empty) "); else for (const c of el.childNodes) go(c);
    if (block) turn();
  }; go(page); return without(out.replace(/[ \t]+/g, " ").replace(/\n[ \n]*/g, "\n").trim().slice(0, most));
}
