// From one screen to the next: whatever is on both goes from where it was to where it is, over the top of everything else.
// A thing says what it is with data-share="xero", "front:slack" or "agent:late-invoices", the same names the board uses. A
// logo flies as itself. A plate (data-share-box) changes size on the way, and its words come in when it is there.
import { engine } from "../data/ui.ts";
import { data } from "../data/state.ts";
import { leaving, where, type Route } from "../lib/route.ts";
import { eased } from "../lib/spring.ts";

interface Seen { x: number; y: number; w: number; h: number; el: HTMLElement; box: boolean }
interface Flight { key: string; el: HTMLElement; target: HTMLElement; box: boolean }
const kept = new Map<string, Seen>(), flights = new Map<string, Flight>(), EASE = eased(19, .92), MOST = 48;
let aim: { el: Element; at: number } | null = null, was: Route = where.get().route;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const seen = (r: DOMRect) => r.width > 0 && r.bottom > 40 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;

/** Everything on show that has a name, by name. The one inside what was pressed counts before any other of the same name. */
function look(root: ParentNode): Map<string, HTMLElement[]> {
  const out = new Map<string, HTMLElement[]>(), add = (key: string | undefined, el: HTMLElement | null) => { if (!key || !el) return; const list = out.get(key); if (list) list.push(el); else out.set(key, [el]); };
  for (const el of root.querySelectorAll<HTMLElement>("[data-share]")) add(el.dataset.share, el);
  for (const el of root.querySelectorAll<HTMLElement>("[data-tile]")) add(el.dataset.tile, el.querySelector<HTMLElement>(".mark"));
  return out;
}
function keep(key: string, el: HTMLElement, box = el.hasAttribute("data-share-box")) { const r = el.getBoundingClientRect(); if (seen(r)) { kept.set(key, { x: r.left, y: r.top, w: r.width, h: r.height, el, box }); return true; } return false; }

function pack(next: Route) {
  const before = was; was = next; kept.clear(); if (calm() || (before.screen?.room === "board" && next.screen?.room === "board")) return;
  for (const f of flights.values()) keep(f.key, f.el, f.box);
  const pressed = aim && performance.now() - aim.at < 1500 && aim.el.isConnected ? aim.el : null;
  for (const [key, all] of look(document)) { if (kept.has(key)) continue; const near = pressed && all.find((el) => pressed.contains(el)); if (!near || !keep(key, near)) all.some((el) => keep(key, el)); }
  for (const el of document.querySelectorAll<HTMLElement>("[data-piece]")) { const mark = el.querySelector<HTMLElement>(".mark"); if (mark) keep(el.dataset.piece!, mark); }
  const plate = document.querySelector<HTMLElement>(".plate"); if (plate && before.agent) keep(`agent:${before.agent}`, plate, true);
  // The board places its own pieces: it only has to be told where each one comes from.
  if (next.screen?.room === "board" && next.agent) { const a = data.get().agents?.find((x) => x.name === next.agent); for (const key of [...a?.platforms ?? [], ...(a?.fronts ?? []).map((f) => `front:${f}`), ...(a?.host ? [`host:${a.host}`] : [])]) { const k = kept.get(key); if (k) { engine.bornAt(key, k.el.getBoundingClientRect()); kept.delete(key); } } }
}
leaving.add(pack);
if (typeof document !== "undefined") addEventListener("click", (e) => { const el = (e.target as Element).closest?.("a,button,[data-pack]"); aim = el ? { el, at: performance.now() } : null; }, { capture: true });

function layer() { let el = document.getElementById("flights"); if (!el) { el = document.createElement("div"); el.id = "flights"; el.setAttribute("aria-hidden", "true"); document.body.append(el); } return el; }
function land(f: Flight, came: boolean) { flights.delete(f.key); f.el.remove(); delete f.target.dataset.away; if (came && f.box) for (const c of f.target.children) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" }); }
function fly(key: string, from: Seen, target: HTMLElement) {
  const old = flights.get(key); if (old) land(old, false); const r = target.getBoundingClientRect(); if (!seen(r)) return; const sx = from.w / r.width, sy = from.h / r.height, box = from.box || target.hasAttribute("data-share-box") || target.classList.contains("plate");
  if (Math.abs(from.x - r.left) < 1 && Math.abs(from.y - r.top) < 1 && Math.abs(sx - 1) < .02 && Math.abs(sy - 1) < .02) return;
  const el = box ? document.createElement("div") : target.cloneNode(true) as HTMLElement; for (const a of ["id", "data-share", "data-share-box", "data-away"]) el.removeAttribute(a);
  el.style.cssText = `position:absolute;margin:0;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;transform-origin:0 0;will-change:transform`; if (box) { el.className = "flight-box"; const own = getComputedStyle(from.el).backgroundColor, next = getComputedStyle(target).backgroundColor; if (next && !next.endsWith(", 0)")) el.style.background = next; if (own !== next && own && !own.endsWith(", 0)")) { const old = document.createElement("div"); old.className = "flight-box"; old.style.cssText = `position:absolute;inset:0;background:${own}`; el.append(old); old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "both" }); } }
  layer().append(el); target.dataset.away = ""; const f: Flight = { key, el, target, box }; flights.set(key, f);
  const a = el.animate([{ transform: `translate(${from.x - r.left}px,${from.y - r.top}px) scale(${sx},${sy})` }, { transform: "none" }], { ...EASE, fill: "both" }); a.onfinish = () => { if (flights.get(key) === f) land(f, true); };
}
/** After the new screen is on the page. */
export function unpack(root: ParentNode) {
  if (!kept.size) return; const go = new Map(kept); kept.clear(); let n = 0;
  for (const [key, all] of look(root)) { const k = go.get(key), el = k && all.find((x) => seen(x.getBoundingClientRect())); if (k && el && n++ < MOST) fly(key, k, el); }
  const plate = document.querySelector<HTMLElement>(".plate"), agent = was.agent, k = agent && go.get(`agent:${agent}`); if (plate && k && was.screen?.room === "board") fly(`agent:${agent}`, k, plate);
}
