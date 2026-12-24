import { useEffect, useLayoutEffect, useRef } from "react";
import { calm } from "./shown.ts";
import { store } from "./store.ts";
import { hide, show } from "../ui/Tip.tsx";

/** Who filled a field in, where it was not the person reading. The mark stays until it has been looked at. */
export interface FilledBy { who: string; why?: string | undefined; seen?: () => void }

/** Fields that can be written in from outside, by their address: "rules.ask.send". */
const hands = new Map<string, (v: unknown) => void>();
/** Fields about to change, and until when that is taken for the change asked for. */
const due = new Map<string, { until: number; wait: number }>();
/** When each field last changed, and how to play that change again as filled in. */
const last = new Map<string, { at: number; play: (wait: number) => void }>();
const marks = store<{ on: Record<string, FilledBy> }>({ on: {} });
const drop = (id: string) => marks.set((m) => { const on = { ...m.on }; delete on[id]; return { on }; });
const boxOf = (id: string) => { const el = document.getElementById(id); return el?.closest<HTMLElement>(".number-box,.combo,.slider,.tick") ?? el; };

const come = (box: HTMLElement | null, wait = 0) => { if (!calm()) box?.animate?.([{ opacity: .25 }, { opacity: 1 }], { duration: 300, delay: wait, fill: "backwards", easing: "cubic-bezier(.2,.8,.25,1)" }); };

/** What each control needs to be written in from outside. `write` puts the words in the field, as if typed where somebody else is typing. */
export function useFilled(id: string, value: unknown, put: (v: never) => void, given?: FilledBy) {
  const own = marks.use((m) => m.on[id]), by = given ?? own, now = useRef(put), fresh = useRef(false), was = useRef(value), typing = useRef(0), late = useRef(0), wrote = useRef<{ text: string; set: (t: string) => void } | null>(null), seen = useRef(by); now.current = put; seen.current = by;
  useEffect(() => { const f = (v: unknown) => (now.current as (v: unknown) => void)(v); hands.set(id, f); return () => { if (hands.get(id) === f) hands.delete(id); }; }, [id]);
  useLayoutEffect(() => {
    if (Object.is(was.current, value)) return; was.current = value; const box = boxOf(id), want = due.get(id), asked = !!want && want.until > performance.now(); due.delete(id);
    fresh.current = asked || (!!seen.current && !box?.contains(document.activeElement)); late.current = asked ? want.wait : 0; if (fresh.current) come(box, late.current);
    last.set(id, { at: performance.now(), play: (wait) => { const b = boxOf(id); if (b?.contains(document.activeElement)) return; come(b, wait); if (wrote.current) { fresh.current = true; late.current = wait; write(wrote.current.text, wrote.current.set); } } });
  }, [value]);
  useEffect(() => () => void last.delete(id), [id]);
  useEffect(() => {
    const el = boxOf(id); if (!by || !el) return; const says = `Filled in by ${by.who}${by.why ? `: ${by.why}` : ""}`; el.dataset.by = ""; el.setAttribute("aria-description", says); let wait: ReturnType<typeof setTimeout> | undefined, looked = false;
    const rest = () => { clearTimeout(wait); wait = setTimeout(() => { looked = true; }, 700); }, over = (e: PointerEvent) => { if (e.pointerType !== "touch") { show(el, says); rest(); } }, into = () => { show(el, says); looked = true; };
    const away = () => { clearTimeout(wait); hide(); if (!looked) return; looked = false; delete el.dataset.by; seen.current?.seen?.(); drop(id); };
    el.addEventListener("pointerenter", over); el.addEventListener("pointerleave", away); el.addEventListener("focusin", into); el.addEventListener("focusout", away);
    return () => { clearTimeout(wait); delete el.dataset.by; el.removeAttribute("aria-description"); el.removeEventListener("pointerenter", over); el.removeEventListener("pointerleave", away); el.removeEventListener("focusin", into); el.removeEventListener("focusout", away); };
  }, [id, by?.who, by?.why]);
  useEffect(() => () => cancelAnimationFrame(typing.current), []);
  const write = (text: string, set: (t: string) => void) => {
    wrote.current = { text, set }; cancelAnimationFrame(typing.current); if (!fresh.current || calm() || !text) return set(text); fresh.current = false; const c = [...text], long = Math.min(900, 160 + c.length * 14), from = performance.now() + late.current; late.current = 0;
    const go = () => { const p = Math.min(1, (performance.now() - from) / long); if (p >= 0) set(c.slice(0, Math.max(1, Math.ceil(c.length * p))).join("")); if (p < 1) typing.current = requestAnimationFrame(go); }; go();
  };
  return { by, write, /** The person has taken the field over. */ stop: () => cancelAnimationFrame(typing.current) };
}

/** The thing at an address, once it is on the page. Null when it does not come. */
export function there(id: string, within = 4000): Promise<HTMLElement | null> {
  const now = document.getElementById(id); if (now) return Promise.resolve(now);
  return new Promise((yes) => { const end = (el: HTMLElement | null) => { look.disconnect(); clearTimeout(late); yes(el); }, look = new MutationObserver(() => { const el = document.getElementById(id); if (el) end(el); }), late = setTimeout(() => end(null), within); look.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["id"] }); });
}
/** Brings a part of the page into view and marks it for a moment. `focus` puts the keys on it too. */
export async function point(id: string, focus = false): Promise<boolean> {
  const el = await there(id); if (!el) return false; const r = el.getBoundingClientRect(), out = r.top < 80 || r.bottom > innerHeight - 40; if (out) el.scrollIntoView?.({ block: "center", behavior: calm() ? "auto" : "smooth" });
  if (focus) (el.matches("button,input,textarea,a,[tabindex]") ? el : el.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]'))?.focus({ preventScroll: true });
  const box = boxOf(id) ?? el; box.dataset.spot = ""; setTimeout(() => delete box.dataset.spot, 1800); if (out && !calm()) await new Promise((r) => setTimeout(r, 380)); return true;
}
/** Writes a value into a field while the person watches. It is saved as if they had put it in. False when there is no such field. */
export async function fill(id: string, value: unknown, by?: FilledBy): Promise<boolean> {
  if (!await point(id)) return false; const put = hands.get(id); if (!put) return false; due.set(id, { until: performance.now() + 4000, wait: 0 }); if (by) marks.set((m) => ({ on: { ...m.on, [id]: by } })); put(value); return true;
}
/** The field's next change was made elsewhere and is saved already: mark it, and play it as filled in, `order` places down the line. A change that came just before is played now. Without `by`, as for an undo, the mark goes. */
export function expected(id: string, by: FilledBy | undefined, order = 0) {
  if (by) marks.set((m) => ({ on: { ...m.on, [id]: by } })); else drop(id); const wait = Math.min(600, Math.max(0, order) * 40), was = last.get(id);
  if (was && performance.now() - was.at < 1000) { last.delete(id); was.play(wait); } else due.set(id, { until: performance.now() + 4000, wait });
}
/** Who filled in the field at an address, for a sentence that says the same thing. */
export const marked = (id: string): FilledBy | undefined => marks.use((m) => m.on[id]);
/** The addresses that can be written in now. */
export const fields = () => [...hands.keys()].filter((id) => !id.startsWith("_r") && !id.startsWith(":") && !id.startsWith("«"));

/** Follows the part after # in the address, such as #rules.ask.send, on arriving and on every change of it. */
export function spots(on: (fn: () => void) => () => void) { let last = ""; const look = () => { const id = decodeURIComponent(location.hash.slice(1)), here = location.pathname + location.search + id; if (here === last) return; last = here; if (id) void point(id, true); }; addEventListener("hashchange", look); on(look); look(); }
