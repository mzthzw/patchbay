// A sentence that changes while it is read: what goes rises out of its place, what comes takes that place from below, and the
// words after it travel to where they now stand. The text itself is never cut into pieces: the words that are seen to move
// are laid over it for as long as they move, so it can always be read, selected and spoken as one sentence.
import { Component, createRef, type ReactNode } from "react";
import { eased } from "../lib/spring.ts";
import { calm } from "../lib/shown.ts";
import { cx } from "../lib/words.ts";

interface Word { x: number; y: number; says: string; css: string }
interface Props { on: string; order?: number; className?: string; children: ReactNode }
const EASE = eased(22, .84), MOST = 170;

export class Moves extends Component<Props> {
  box = createRef<HTMLDivElement>(); over: HTMLDivElement | null = null; turn = 0;
  /** Every word with its place, by the word and how often it has come before. */
  words(): Map<string, Word> {
    const box = this.box.current!, at = box.getBoundingClientRect(), out = new Map<string, Word>(), n = new Map<string, number>(), add = (says: string, r: DOMRect, css: string) => { const c = n.get(says) ?? 0; n.set(says, c + 1); out.set(`${says}#${c}`, { says, x: r.left - at.left, y: r.top - at.top, css }); };
    // Still on the way from the last change: they turn round from where they are.
    if (this.over) { for (const el of this.over.querySelectorAll<HTMLElement>("[data-here]")) add(el.textContent, el.getBoundingClientRect(), el.dataset.css!); return out; }
    const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let t = walk.nextNode(); t; t = walk.nextNode()) { const el = t.parentElement!; if (el.closest("[data-still]")) continue; let css = ""; for (const m of t.nodeValue!.matchAll(/\S+/g)) { range.setStart(t, m.index); range.setEnd(t, m.index + m[0].length); const r = range.getClientRects()[0]; if (!r) continue; if (!css) { const s = getComputedStyle(el); css = `font:${s.font};letter-spacing:${s.letterSpacing};color:${s.color};line-height:${r.height}px`; } add(m[0], r, css); if (out.size > MOST) return out; } }
    return out;
  }
  override getSnapshotBeforeUpdate(was: Props) { return was.on !== this.props.on && !calm() && this.box.current?.offsetParent ? this.words() : null; }
  override componentDidUpdate(_: Props, __: unknown, was: Map<string, Word> | null) {
    const box = this.box.current; if (!was || !box) return; this.over?.remove(); this.over = null; const now = this.words(); if (now.size > MOST || was.size > MOST) { box.animate([{ opacity: .2 }, { opacity: 1 }], { duration: 240, easing: "ease-out" }); return; }
    const over = document.createElement("div"), wait = Math.min(600, (this.props.order ?? 0) * 40), all: Animation[] = [], turn = ++this.turn; over.className = "moves-over"; over.setAttribute("aria-hidden", "true"); box.append(over); this.over = over; box.dataset.moving = "";
    const put = (w: Word, here: boolean, frames: Keyframe[], how: KeyframeAnimationOptions = {}) => { const el = document.createElement("span"); el.textContent = w.says; el.style.cssText = `${w.css};left:${w.x}px;top:${w.y}px`; el.dataset.css = w.css; if (here) el.dataset.here = ""; over.append(el); all.push(el.animate(frames, { ...EASE, delay: wait, fill: "both", ...how })); };
    for (const [key, w] of was) if (!now.has(key)) put(w, false, [{ transform: "none", opacity: 1 }, { transform: "translateY(-6px)", opacity: 0 }], { duration: 130, easing: "ease-in" });
    for (const [key, w] of now) { const o = was.get(key); put(w, true, o ? [{ transform: `translate(${o.x - w.x}px,${o.y - w.y}px)` }, { transform: "none" }] : [{ transform: "translateY(6px)", opacity: 0 }, { transform: "none", opacity: 1 }]); }
    void Promise.allSettled(all.map((a) => a.finished)).then(() => { if (turn !== this.turn) return; over.remove(); this.over = null; delete box.dataset.moving; });
  }
  override componentWillUnmount() { this.turn++; this.over?.remove(); }
  override render() { return <div ref={this.box} className={cx("moves", this.props.className)}>{this.props.children}</div>; }
}
